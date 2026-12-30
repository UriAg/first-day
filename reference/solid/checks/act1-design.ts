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
  TODAY,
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

/** The email still works the discount out, with the rule of the day when it is written. */
function emailAsksTheRule(project: Project): Remark | null {
  const source = readSource(project.files);
  const told = (of: Project) => discountIn(api(of).confirmationFor(ORDERS.ana).body.split('\n'));
  const before = told(project);
  const moves = numbers(source).some(({ piece, text }) => {
    const after = attempt(() => told(project.with(rewrite(project.files, piece, text))));
    return after !== undefined && after !== before;
  });
  if (!moves) return null;
  const charge = source.reachedFrom('placeOrder');
  const text = [...source.reachedFrom('confirmationFor')]
    .flatMap((id) => source.find(isText, id))
    .find(({ node }) => SALES.test(node.text));
  const call = [...source.reachedFrom('confirmationFor')]
    .filter((id) => !charge.has(id))
    .flatMap((id) => [...source.uses(id)].map((used) => ({ id, used })))
    .find(
      ({ used }) => charge.has(used) && sums(source).some((sum) => reachesSum(source, used, sum)),
    );
  const spot = (call && source.useOf(call.id, call.used)) ?? text;
  return spot ? remark('email-asks-the-rule', spot) : null;
}

const reachesSum = (source: Source, from: string, { declaration }: Sum): boolean => {
  const seen = new Set([from]);
  for (const id of seen) for (const used of source.uses(id)) seen.add(used);
  return seen.has(declaration.id);
};

export function invoiceApproved(project: Project): Remark[] {
  const email = emailAsksTheRule(project);
  return [invoiceSource(project), ...(email ? [email] : [])];
}

function invoiceSource(project: Project): Remark {
  const source = readSource(project.files);
  const invoice = [...source.reachedFrom('invoiceFor')];
  const isStored = (node: ts.Node): node is ts.PropertyAccessExpression =>
    ts.isPropertyAccessExpression(node) && ['discount', 'total'].includes(node.name.text);
  const reads = invoice.flatMap((id) => source.find(isStored, id));
  const stored = reads.find(({ node }) => node.name.text === 'discount');
  if (stored) return remark('invoice-reads-it', stored);
  const worked = reads.find(({ node }) => ts.isBinaryExpression(node.parent)) ?? reads[0];
  return remark('invoice-works-it-out', worked ?? { file: 'src/invoices/invoice.ts', line: 0 });
}

// --- What would have happened ---

/** A line that somebody changes, as it was and as it is left. */
export interface LineEdit extends Spot {
  /** Empty when the line is new. */
  before: string;
  after: string;
}

export interface RaisedCap {
  /** Every line that has to change for the charge to be right, and no other. */
  edits: LineEdit[];
  /** What Ana's cart says then, and what she is charged. */
  cart: number;
  charge: number;
  /** The discount in the invoice of what she already paid. */
  invoice: number;
}

/** What is charged once the cap is $ 8.000: over it, between both caps, under them, another coupon. */
const RAISED: [Cart, number][] = (
  [
    ['VERANO20', 50000, 8000],
    ['VERANO20', 30000, 6000],
    ['VERANO20', 10000, 2000],
    ['BIENVENIDA10', 100000, 8000],
  ] as const
).map(([couponCode, price, discount]) => [
  { ...ANA_CART, couponCode, lines: [{ name: 'Mesa', price, quantity: 1 }] },
  discount,
]);

const isCapDigit = ({ piece }: Edit) => {
  const value = Number((piece.node as ts.NumericLiteral).text);
  return /^50*$/.test(String(value));
};

function* subsets<T>(all: T[], size: number, from = 0): Generator<T[]> {
  if (size === 0) return yield [];
  for (let i = from; i < all.length; i++)
    for (const rest of subsets(all, size - 1, i + 1)) yield [all[i] as T, ...rest];
}

/** Several edits at once, from the end of each file so that the places do not move. */
const rewriteAll = (files: Project['files'], edits: Edit[]): Project['files'] =>
  [...edits]
    .sort((a, b) => b.piece.start - a.piece.start)
    .reduce((now, { piece, text }) => ({ ...now, ...rewrite(now, piece, text) }), files);

const lineOf = (files: Project['files'], { file, line }: Spot) =>
  files[file]?.split('\n')[line]?.trim() ?? '';

/**
 * Sales raises the cap to $ 8.000, and somebody changes the fewest lines that make the charge right
 * for any purchase. Null when that takes something else than a few numbers.
 */
export function raiseTheCap(project: Project): RaisedCap | null {
  const all = numbers(readSource(project.files)).filter(isCapDigit).slice(0, 8);
  for (let size = 1; size <= Math.min(4, all.length); size++) {
    for (const chosen of subsets(all, size)) {
      const files = rewriteAll(project.files, chosen);
      const found = attempt((): RaisedCap | null => {
        const lumen = api(project.with(files));
        if (RAISED.some(([cart, is]) => lumen.placeOrder(1, cart, TODAY).discount !== is))
          return null;
        const spots = chosen
          .map(({ piece: { file, line } }) => ({ file, line }))
          .filter((a, i, list) => list.findIndex((b) => same(a, b)) === i);
        return {
          edits: spots.map((spot) => ({
            ...spot,
            before: lineOf(project.files, spot),
            after: lineOf(files, spot),
          })),
          cart: lumen.viewCart(ANA_CART).total,
          charge: lumen.placeOrder(1, ANA_CART, TODAY).total,
          invoice: discountIn(lumen.invoiceFor(ORDERS.ana)),
        };
      });
      if (found) return found;
    }
  }
  return null;
}

export const SALES_LINE = 'Invitá a alguien y ganan los dos.';

export interface SalesLine {
  edits: LineEdit[];
  inEmail: boolean;
  inInvoice: boolean;
}

/**
 * Sales asks for one more line under «¡Ahorraste…!», and somebody writes it next to the other one,
 * with nothing else: another `push`, or the same text with one more line.
 */
export function addASalesLine(project: Project): SalesLine | null {
  const source = readSource(project.files);
  const [text] = source.find(isText).filter(({ node }) => SALES.test(node.text));
  if (!text) return null;
  const code = project.files[text.file] ?? '';
  let push: ts.CallExpression | undefined;
  for (let up: ts.Node = text.node; up; up = up.parent) {
    if (ts.isBlock(up) || ts.isSourceFile(up) || ts.isArrowFunction(up)) break;
    if (ts.isExpressionStatement(up) && ts.isCallExpression(up.expression)) {
      const { expression: callee } = up.expression;
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === 'push')
        push = up.expression;
    }
  }
  const change = (): { files: Project['files']; edit: LineEdit } => {
    if (push) {
      const at = push.parent.getEnd();
      const added = `${push.expression.getText()}('${SALES_LINE}');`;
      const line = code.slice(0, at).split('\n').length;
      return {
        files: { [text.file]: `${code.slice(0, at)}\n${added}${code.slice(at)}` },
        edit: { file: text.file, line, before: '', after: added },
      };
    }
    // The last piece of the text, up to its closing quote.
    const whole = ts.isTemplateExpression(text.node.parent) ? text.node.parent : text.node;
    const at = whole.getEnd() - 1;
    const files = { [text.file]: `${code.slice(0, at)}\\n${SALES_LINE}${code.slice(at)}` };
    const spot = { file: text.file, line: text.line };
    return {
      files,
      edit: { ...spot, before: lineOf(project.files, spot), after: lineOf(files, spot) },
    };
  };
  const { files, edit } = change();
  return (
    attempt(() => {
      const lumen = api(project.with(files));
      const says = (lines: string[]) => lines.some((line) => line.includes(SALES_LINE));
      return {
        edits: [edit],
        inEmail: says(lumen.confirmationFor(ORDERS.studio).body.split('\n')),
        inInvoice: says(lumen.invoiceFor(ORDERS.studio)),
      };
    }) ?? null
  );
}
