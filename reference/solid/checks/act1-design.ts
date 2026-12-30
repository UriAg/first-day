/**
 * What the reviewer looks at in Act 1. Each probe changes one thing in the player's own code, as
 * the next request would, and looks at what else moved. No solution is compared with another.
 */
import ts from 'typescript';
import {
  ANA_CART,
  api,
  discountIn,
  discountsOf,
  ORDERS,
  type Cart,
  type Discounts,
} from './act1-store.ts';
import {
  readSource,
  rewrite,
  type Declaration,
  type Piece,
  type Source,
  type Spot,
} from './source.ts';
import type { Project, Remark } from './types.ts';

/** What the monorepo adds to the paths of the project. */
export const shownPath = (file: string) => `api/${file}`;

export const RAISED_CAP = 8000;
const CAP = 5000;
/** 5.000 becomes 8.000, and any other number changes too. */
const CHANGE = RAISED_CAP / CAP;

/** With one cart the cap decides, and with the other one the percentage. */
const CARTS: Cart[] = [
  ANA_CART,
  { ...ANA_CART, lines: [{ name: 'Taza', price: 5000, quantity: 2 }] },
];

const attempt = <T>(job: () => T): T | undefined => {
  try {
    return job();
  } catch {
    return undefined; // a change that breaks the code says nothing about its design
  }
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A change of one piece of the rule, and who noticed. */
interface Change {
  spot: Spot;
  /** With Ana's cart, it was the cap. */
  isCap: boolean;
  moved: Set<keyof Discounts>;
}

interface Edit {
  piece: Piece;
  text: string;
}

const isNumber = (node: ts.Node): node is ts.NumericLiteral => ts.isNumericLiteral(node);

const numbers = (source: Source): Edit[] =>
  source
    .find(isNumber)
    .map((piece) => ({ piece, value: Number(piece.node.text) }))
    .filter(({ value }) => value !== 0)
    .map(({ piece, value }) => ({ piece, text: String(value * CHANGE) }));

const FLIPPED: Partial<Record<ts.SyntaxKind, string>> = {
  [ts.SyntaxKind.GreaterThanToken]: '<',
  [ts.SyntaxKind.GreaterThanEqualsToken]: '<',
  [ts.SyntaxKind.LessThanToken]: '>',
  [ts.SyntaxKind.LessThanEqualsToken]: '>',
};

/** Where the cap is applied: a `Math.min` or a comparison that names it. */
function applications(source: Source, project: Project, caps: Edit[]): Edit[] {
  const starts = new Set(caps.map(({ piece }) => `${piece.file}:${piece.start}`));
  const names = new Set(caps.flatMap(({ piece }) => nameAround(piece.node)));
  const mentions = (file: string, node: ts.Node): boolean =>
    (ts.isIdentifier(node) && names.has(node.text)) ||
    starts.has(`${file}:${node.getStart()}`) ||
    node.getChildren().some((child) => mentions(file, child));
  const edits: Edit[] = [];
  for (const piece of source.find(ts.isCallExpression)) {
    const { expression: callee, arguments: values } = piece.node;
    const which = /^Math\.(min|max)$/.exec(callee.getText())?.[1];
    if (!which || !values.some((value) => mentions(piece.file, value))) continue;
    const end = piece.start + callee.getText().length;
    const text = which === 'min' ? 'Math.max' : 'Math.min';
    edits.push({ piece: { ...piece, end }, text });
  }
  for (const piece of source.find(ts.isBinaryExpression)) {
    const { left, right, operatorToken } = piece.node;
    const flipped = FLIPPED[operatorToken.kind];
    if (!flipped || ![left, right].some((side) => mentions(piece.file, side))) continue;
    const text = project.files[piece.file] ?? '';
    const at = [text.slice(piece.start, left.getEnd()), text.slice(right.getStart(), piece.end)];
    edits.push({ piece, text: at.join(` ${flipped} `) });
  }
  return edits;
}

/** `MAX` of `const MAX = 5000`, or `maxDiscount` of `{ maxDiscount: 5000 }`. */
function nameAround(node: ts.Node): string[] {
  for (let up = node.parent; up && !ts.isStatement(up); up = up.parent) {
    if (
      (ts.isVariableDeclaration(up) || ts.isPropertyAssignment(up) || ts.isParameter(up)) &&
      ts.isIdentifier(up.name)
    )
      return [up.name.text];
  }
  return [];
}

function changesIn(project: Project, source: Source): Change[] {
  const before = CARTS.map((cart) => discountsOf(project, cart));
  const make = ({ piece, text }: Edit): Change | undefined =>
    attempt(() => {
      const changed = project.with(rewrite(project.files, piece, text));
      const after = CARTS.map((cart) => discountsOf(changed, cart));
      const moved = new Set<keyof Discounts>();
      after.forEach((discounts, index) => {
        for (const key of Object.keys(discounts) as (keyof Discounts)[])
          if (discounts[key] !== before[index]?.[key]) moved.add(key);
      });
      const isCap = Object.values(after[0] ?? {}).includes(RAISED_CAP);
      return { spot: { file: piece.file, line: piece.line }, isCap, moved };
    });
  const tried = numbers(source).map((edit) => ({ edit, change: make(edit) }));
  const caps = tried.flatMap(({ edit, change }) => (change?.isCap ? [edit] : []));
  return [
    ...tried.map(({ change }) => change),
    ...applications(source, project, caps).map((edit) => {
      const change = make(edit);
      return change && { ...change, isCap: false };
    }),
  ].filter((change) => change !== undefined && change.moved.size > 0) as Change[];
}

const ENTRY_OF: Record<keyof Discounts, string> = {
  cart: 'viewCart',
  charge: 'placeOrder',
  email: 'confirmationFor',
  invoice: 'invoiceFor',
};
const PLACES = Object.keys(ENTRY_OF) as (keyof Discounts)[];

const isArithmetic = (node: ts.Node): node is ts.BinaryExpression =>
  ts.isBinaryExpression(node) &&
  [
    ts.SyntaxKind.AsteriskToken,
    ts.SyntaxKind.SlashToken,
    ts.SyntaxKind.PlusToken,
    ts.SyntaxKind.MinusToken,
  ].includes(node.operatorToken.kind) &&
  names(node, 'percent');

const names = (node: ts.Node, name: string): boolean =>
  (ts.isIdentifier(node) && node.text === name) ||
  node.getChildren().some((child) => names(child, name));

interface Sum extends Spot {
  declaration: Declaration;
}

/** The functions that work out a percentage, with the line where each one does it. */
function sums(source: Source): Sum[] {
  return [...source.declarations.values()].flatMap((declaration) => {
    const [first] = source.find(isArithmetic, declaration.id);
    return first ? [{ file: first.file, line: first.line, declaration }] : [];
  });
}

/** The rule of the coupon is in one place: whatever changes there, cart and charge change together. */
export function ruleInOnePlace(project: Project): Remark | null {
  const source = readSource(project.files);
  const apart = changesIn(project, source).filter(({ moved }) => moved.size < PLACES.length);
  // The copy is the one that the charge does not see.
  const copies = apart.filter(({ moved }) => !moved.has('charge'));
  const kept = apart.filter(({ moved }) => moved.has('charge'));
  const caps = copies.filter(({ isCap }) => isCap);
  const other = kept.find(({ isCap }) => isCap);
  const [cap] = caps;
  if (cap && other)
    return remark('cap-twice', cap.spot, { otro: otherPlace(cap.spot, other.spot) });

  const reached = PLACES.map((place) => source.reachedFrom(ENTRY_OF[place]));
  const usedBy = ({ declaration }: Sum) => reached.map((ids) => ids.has(declaration.id));
  const used = sums(source).filter((sum) => usedBy(sum).includes(true));
  const paid = used.find((sum) => usedBy(sum)[PLACES.indexOf('charge')]);
  const second = used.find(
    (sum) => sum !== paid && paid !== undefined && !same(usedBy(sum), usedBy(paid)),
  );
  const spot = copies[0]?.spot ?? second ?? kept[0]?.spot;
  if (!spot) return null;
  const pair = [paid, kept[0]?.spot, second].find(
    (at) => at && !(at.file === spot.file && at.line === spot.line),
  );
  return remark('sum-twice', spot, { otro: otherPlace(spot, pair ?? spot) });
}

/** As a sentence names it, seen from the line where the comment is. */
const otherPlace = (here: Spot, there: Spot) =>
  here.file === there.file
    ? `la línea ${there.line + 1} de este archivo`
    : `\`${shownPath(there.file)}\``;

const remark = (reason: string, { file, line }: Spot, names: Remark['names'] = {}): Remark => ({
  reason,
  file,
  line,
  names,
});

/** Where the rule lives, and what was left behind with nobody using it. */
export function ruleApproved(project: Project): Remark[] {
  const source = readSource(project.files);
  const reached = new Set(PLACES.flatMap((place) => [...source.reachedFrom(ENTRY_OF[place])]));
  const [home] = sums(source).filter(({ declaration }) => reached.has(declaration.id));
  const [left] = sums(source).filter(({ declaration }) => !reached.has(declaration.id));
  return [
    home
      ? remark('rule-approved', home.declaration, { función: home.declaration.name })
      : remark('approved', { file: 'src/cart/cart-summary.ts', line: 0 }),
    ...(left ? [remark('left-behind', left.declaration, { función: left.declaration.name })] : []),
  ];
}

// --- Mission 2 ---

const SALES = /ahorr/i;
const ACCOUNTS = /descuento/i;

const isText = (node: ts.Node): node is ts.StringLiteralLike | ts.TemplateLiteralLikeNode =>
  ts.isStringLiteralLike(node) ||
  ts.isTemplateHead(node) ||
  ts.isTemplateMiddleOrTemplateTail(node);

/** What the email and the invoice both go through, and that says one of the two texts. */
export function eachTextApart(project: Project): Remark | null {
  const source = readSource(project.files);
  const [email, invoice] = [
    source.reachedFrom('confirmationFor'),
    source.reachedFrom('invoiceFor'),
  ];
  const shared = new Set([...email].filter((id) => invoice.has(id)));
  const saying = (id: string, text: RegExp) =>
    source.find(isText, id).find(({ node }) => text.test(node.text));
  const sales = [...shared].filter((id) => saying(id, SALES));
  const accounts = [...shared].filter((id) => saying(id, ACCOUNTS));
  if (sales.length + accounts.length === 0) return null;

  // The way in: the shared function that somebody calls from only one of the two sides.
  const reaches = (id: string, seen = new Set<string>()): boolean => {
    if (sales.includes(id) || accounts.includes(id)) return true;
    seen.add(id);
    return [...source.uses(id)].some((next) => !seen.has(next) && reaches(next, seen));
  };
  const door = [...shared].find(
    (id) =>
      reaches(id) &&
      [...email, ...invoice].some((other) => !shared.has(other) && source.uses(other).has(id)),
  );
  const [holder] = [...accounts, ...sales];
  const inside = saying(holder ?? '', accounts.length > 0 ? ACCOUNTS : SALES);
  const nameOf = (id = '') => source.declarations.get(id)?.name ?? '';
  if (!inside) return null;
  if (sales.length > 0 && accounts.length > 0)
    return remark('two-texts', inside, { función: nameOf(door) });
  return remark('one-text', inside, {
    función: nameOf(holder),
    ...(sales.length > 0
      ? { dueño: 'Ventas', otro: 'la factura' }
      : { dueño: 'Administración', otro: 'el mail' }),
  });
}

export function textsApproved(project: Project): Remark[] {
  const source = readSource(project.files);
  const [email, invoice] = [
    source.reachedFrom('confirmationFor'),
    source.reachedFrom('invoiceFor'),
  ];
  const says = (id: string, text: RegExp) =>
    source.find(isText, id).find(({ node }) => text.test(node.text));
  const own = [...invoice].map((id) => says(id, ACCOUNTS)).find(Boolean);
  const at = own ?? { file: 'src/invoices/invoice.ts', line: 0 };
  const total = [...email].find((id) => invoice.has(id) && says(id, /^\s*Total/));
  const common = total && source.declarations.get(total)?.name;
  return [
    common
      ? remark('texts-approved-common', at, { función: common })
      : remark('texts-approved', at),
  ];
}

// --- Challenge ---

const isCode = (node: ts.Node): node is ts.StringLiteralLike =>
  ts.isStringLiteralLike(node) && node.text === ANA_CART.couponCode;

/** An order already paid says the same, whatever Sales changes today. */
export function invoiceRemembers(project: Project): Remark | null {
  const source = readSource(project.files);
  const told = (of: Project) =>
    [ORDERS.ana, ORDERS.november].map((order) => discountIn(api(of).invoiceFor(order)));
  const before = told(project);
  const edits: Edit[] = [
    ...numbers(source),
    ...source.find(isCode).map((piece) => ({ piece, text: "'OTRO'" })),
  ];
  const moved = edits.flatMap(({ piece, text }) => {
    const after = attempt(() => told(project.with(rewrite(project.files, piece, text))));
    return after && !same(after, before) ? [{ piece, now: after[0] ?? 0 }] : [];
  });
  if (moved.length === 0) return null;

  const invoice = source.reachedFrom('invoiceFor');
  const charge = source.reachedFrom('placeOrder');
  const rule = new Set(sums(source).map(({ declaration }) => declaration.id));
  const leads = (id: string, seen = new Set<string>()): boolean => {
    if (rule.has(id)) return true;
    seen.add(id);
    return [...source.uses(id)].some((next) => !seen.has(next) && leads(next, seen));
  };
  /** Where the invoice, on its own, sends for the rule. */
  const call = [...invoice]
    .filter((id) => !charge.has(id))
    .flatMap((id) => [...source.uses(id)].map((used) => ({ id, used })))
    .find(({ used }) => charge.has(used) && leads(used));
  const date = [...invoice].flatMap((id) => source.find(isDateChoice, id))[0];
  const local = moved.find(
    ({ piece }) =>
      piece.file !== 'src/coupons/coupons.ts' && ![...charge].some(within(source, piece)),
  )?.piece;
  const spot =
    date ??
    local ??
    (call && source.useOf(call.id, call.used)) ??
    (moved[0] as { piece: Piece }).piece;
  const raised = moved.find(({ now }) => now === RAISED_CAP);
  return raised
    ? remark(date ? 'date-chooses' : 'today-rules', spot, { monto: '$ 8.000' })
    : remark('old-rule-kept', spot);
}

const within = (source: Source, piece: Piece) => (id: string) => {
  const found = source.declarations.get(id);
  return (
    found?.file === piece.file &&
    found.node.getStart() <= piece.start &&
    piece.end <= found.node.getEnd()
  );
};

/** `if (order.placedAt < '2026-12-09')`, with any way of asking. */
const isDateChoice = (node: ts.Node): node is ts.Expression | ts.IfStatement =>
  (ts.isIfStatement(node) && names(node.expression, 'placedAt')) ||
  (ts.isConditionalExpression(node) && names(node.condition, 'placedAt')) ||
  (ts.isBinaryExpression(node) && node.operatorToken.kind in FLIPPED && names(node, 'placedAt'));

export function invoiceApproved(project: Project): Remark[] {
  const source = readSource(project.files);
  const invoice = [...source.reachedFrom('invoiceFor')];
  const isStored = (node: ts.Node): node is ts.PropertyAccessExpression =>
    ts.isPropertyAccessExpression(node) && ['discount', 'total'].includes(node.name.text);
  const reads = invoice.flatMap((id) => source.find(isStored, id));
  const stored = reads.find(({ node }) => node.name.text === 'discount');
  if (stored) return [remark('invoice-reads-it', stored)];
  const worked = reads.find(({ node }) => ts.isBinaryExpression(node.parent)) ?? reads[0];
  return [remark('invoice-works-it-out', worked ?? { file: 'src/invoices/invoice.ts', line: 0 })];
}

// --- What would have happened ---

export interface RaisedCap extends Spot {
  /** With that line changed, what Ana's cart says and what she is charged. */
  cart: number;
  charge: number;
  /** The invoice of what she already paid. */
  invoice: number;
  /** The line, as it was and as it is left. */
  before: string;
  after: string;
}

/** Sales raises the cap to $ 8.000: one answer for each line where somebody could change it. */
export function raiseTheCap(project: Project): RaisedCap[] {
  return numbers(readSource(project.files)).flatMap(({ piece, text }) => {
    const found = attempt((): RaisedCap => {
      const files = rewrite(project.files, piece, text);
      const changed = project.with(files);
      const lineIn = (all: Project['files']) =>
        all[piece.file]?.split('\n')[piece.line]?.trim() ?? '';
      return {
        file: piece.file,
        line: piece.line,
        before: lineIn(project.files),
        after: lineIn(files),
        cart: api(changed).viewCart(ANA_CART).total,
        charge: api(changed).placeOrder(1, ANA_CART, '2027-02-01').total,
        invoice: discountIn(api(changed).invoiceFor(ORDERS.ana)),
      };
    });
    const raised = 50000 - RAISED_CAP;
    return found && (found.cart === raised || found.charge === raised) ? [found] : [];
  });
}
