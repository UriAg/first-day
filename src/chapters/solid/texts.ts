/**
 * The words of the course that are tables: the Manual, what each compiler error means and the
 * labels of the checks. They are read from the script, their source of truth, so they never drift.
 */
import script from '../../../chapters/solid/script.md?raw';
import { isNotWritten } from './orderTexts';

export interface ManualEntry {
  id: string;
  title: string;
  /** The act that unlocks it, by its place in the chapter: 0 for the Prologue, 1 for Act 1… */
  act: number;
  /** Markdown. */
  body: string;
}

/** The part of the script under a heading, up to the next one of its level or over. */
function section(source: string, heading: string): string[] {
  const lines = source.split('\n');
  const from = lines.indexOf(heading);
  if (from < 0) throw new Error(`The script has no "${heading}"`);
  const level = heading.indexOf(' ');
  const end = lines.findIndex(
    (line, i) => i > from && /^#+ /.test(line) && line.indexOf(' ') <= level,
  );
  return lines.slice(from + 1, end < 0 ? undefined : end);
}

/** The cells of a table's rows, without its head. */
function rows(lines: string[]): string[][] {
  return lines
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
}

/** What is between «»: some texts have others inside. */
const said = (cell = '') => cell.slice(cell.indexOf('«') + 1, cell.lastIndexOf('»'));

// --- Compiler errors ---

const ERRORS = rows(section(script, '### Compiler errors')).map(
  ([codes = '', message = '', text]) => ({
    codes: codes.split(', '),
    message,
    text: said(text),
  }),
);

/** By number: 2322 for TS2322. */
export const EXPLANATIONS: Readonly<Record<number, string>> = Object.fromEntries(
  ERRORS.flatMap(({ codes, text }) => codes.map((code) => [Number(code.slice(2)), text])),
);

const NOT_EXPLAINED = 'Este no lo tenemos explicado. Leé el archivo y la línea: suele alcanzar.';

/** What Vitest has and this one does not: whoever knows it will try it. */
const NOT_HERE = /^Property '(\w+)' does not exist on type 'Vi'/;

export function explain(code: number, message = ''): string {
  const [, missing] = NOT_HERE.exec(message) ?? [];
  if (missing)
    return `Este Vitest no tiene \`vi.${missing}\`. Para elegir qué contesta algo de afuera, pasáselo a la función como parámetro. Para la hora, está \`vi.setSystemTime\`.`;
  return EXPLANATIONS[code] ?? NOT_EXPLAINED;
}

// --- Checks ---

/**
 * A row can name several checks: they share its label, or each one takes its own: «Nombre»,
 * «Precio» or «Express: nombre / precio».
 */
function labelsOf(cell: string): (at: number) => string {
  const texts = [...cell.matchAll(/«([^«»]*(?:«[^«»]*»[^«»]*)*)»/g)].map((match) => match[1] ?? '');
  const [only = ''] = texts;
  if (texts.length > 1) return (at) => texts[at] ?? only;
  const [, start = '', list] = /^(.+: )(.+ \/ .+)$/.exec(only) ?? [];
  return list === undefined ? () => only : (at) => start + (list.split(' / ')[at] ?? '');
}

/** What the test panel says of each check, by its id. A check that is only shown has none. */
export const CHECK_LABELS: Readonly<Record<string, string>> = Object.fromEntries(
  rows(section(script, '### Labels of the checks')).flatMap(([ids = '', cell = '']) => {
    const label = labelsOf(cell);
    return [...ids.matchAll(/`([\w-]+)`/g)].map((match, at) => [match[1] ?? '', label(at)]);
  }),
);

/** The checks that plant a shipping type go in a block of their own. */
export const checkGroup = (id: string): string | undefined =>
  id.endsWith('-is-watched') ? 'Si aparece un envío nuevo (`drone`)' : undefined;

export function pesos(amount: number): string {
  return `$ ${String(amount).replace(/\B(?=(\d{3})+$)/g, '.')}`;
}

/** «1 Taza», «2 Lámparas»: the names of the store end in a vowel. */
export const plural = (count: number, name: string): string =>
  `${count} ${name}${count === 1 ? '' : 's'}`;

/** «1 archivo», «4 archivos». */
export const files = (count: number): string => `${count} ${count === 1 ? 'archivo' : 'archivos'}`;

/** To quote a line inside a sentence, which has its own period. */
export const withoutPeriod = (line: string): string => line.replace(/\.$/, '');

/** A value of a reason, as the player reads it. Null for what only means something to us. */
function readable(text: string): string | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const one = (item: unknown): string | null =>
    typeof item === 'number' ? pesos(item) : typeof item === 'string' ? `«${item}»` : null;
  if (!Array.isArray(value)) return one(value);
  const items = value.map(one);
  return items.length === 0 || items.length > 3 || items.includes(null) ? null : items.join(' y ');
}

/** Of two lists that go together, the pairs that differ, each one once: an amount is said once. */
function onlyWhatDiffers(expected: string, got: string): [string, string] {
  try {
    const [right, wrong] = [JSON.parse(expected), JSON.parse(got)] as unknown[];
    if (!Array.isArray(right) || !Array.isArray(wrong) || right.length !== wrong.length)
      return [expected, got];
    const pairs = right.map((one, i) => [one, wrong[i]].map((value) => JSON.stringify(value)));
    const told = pairs.filter(
      ([a, b], i) => a !== b && pairs.findIndex(([c, d]) => a === c && b === d) === i,
    );
    const side = (at: 0 | 1) => `[${told.map((pair) => pair[at]).join()}]`;
    return [side(0), side(1)];
  } catch {
    return [expected, got];
  }
}

/** Where the values of a reason are, by how it calls it. */
const PLACES: Readonly<Record<string, string>> = {
  'the cart': 'En el carrito',
  'the charge': 'En el cobro',
  charge: 'En el cobro',
  'the price in the email': 'En el mail del carrito abandonado',
  'the packing slip': 'En el papel del paquete',
  'total and VAT': 'En la factura',
  total: 'En la factura',
  discount: 'En la factura de diciembre',
  person: 'En la factura de una persona',
  company: 'En la factura de una empresa',
  panel: 'En el panel de Ventas',
  Friday: 'Para el viernes',
  Thursday: 'Para el jueves a las 22',
  today: 'Para hoy',
  Sunday: 'El domingo a las 22',
  Monday: 'El lunes a las 10',
  BIENVENIDA10: 'Con BIENVENIDA10',
  'no coupon': 'Sin cupón',
  coupon: 'Con BIENVENIDA10',
};

/** `2 Lámpara, VERANO20`, as the checks list a cart. */
const inPlural = (cart: string) =>
  cart.replace(/(\d+) (\p{Lu}\p{Ll}+)/gu, (_, count: string, name: string) =>
    plural(Number(count), name),
  );

/** `the cart (2 Lámpara, VERANO20)`, `the charge of express`, `21:00`. */
function placeOf(what: string): string | undefined {
  const [, document, order] = /^the discount in the (invoice|email) of (\d+)$/.exec(what) ?? [];
  if (order) return `En ${document === 'email' ? 'el mail de la compra' : 'la factura'} ${order}`;
  const [, name = what, cart] = /^(.*?) \((.+)\)$/.exec(what) ?? [];
  const [, start, kind] = /^(the c(?:art|harge)) of (\w+)$/.exec(name) ?? [];
  if (start && kind) return `${PLACES[start]} con \`${kind}\``;
  if (/^\d\d:\d\d(?::\d\d)?$/.test(name)) return `El domingo a las ${name}`;
  const place = PLACES[name];
  return place && cart ? `${place} de ${inPlural(cart)}` : place;
}

/** A function that the checks call and is not there: the engine names our own code. */
const whatBroke = (thrown: string): string => {
  const [, missing] = /^TypeError: .*\)\.(\w+) is not a function$/.exec(thrown) ?? [];
  return missing ? `no está \`${missing}\`, y el resto de Lumen la llama` : thrown;
};

/** What a document of an order says, or does not. */
function inDocument(reason: string): string | undefined {
  const [, kind, order, rest = ''] =
    /^the (invoice|email) of (\d+)(?:: | )(.+)$/s.exec(reason) ?? [];
  if (!order) return undefined;
  const which = kind === 'email' ? `El mail de la compra ${order}` : `La factura ${order}`;
  const [, text = ''] = /"(.+)"/s.exec(rest) ?? [];
  if (rest.startsWith('still says')) return `${which} todavía dice «${text}».`;
  if (rest.startsWith('has no line')) return `${which} no tiene la línea del descuento.`;
  if (rest.startsWith('does not say')) return `${which} no dice «${text}».`;
  return rest.endsWith('is missing') ? `${which} ya no dice «${text}».` : undefined;
}

/**
 * Why a check does not pass, from the reason that the check gives, which is for us: in English and
 * with values. Nothing when the reason has nothing to add to the label.
 */
export function explainReason(reason: string): string | undefined {
  if (isNotWritten(reason)) return 'Todavía no está escrita.';
  const document = inDocument(reason);
  if (document) return document;
  const [, thrown] = /it breaks: (?:Error: )?(.+)/.exec(reason) ?? [];
  if (thrown) return `Tu código se cortó: ${whatBroke(thrown)}`;
  const [, answer] = /it compiles, and it answers "(.*)"$/s.exec(reason) ?? [];
  if (answer !== undefined) return `Compila, y responde «${withoutPeriod(answer)}».`;
  const [, late] = /it compiles, and then it breaks: (?:Error: )?(.+)/.exec(reason) ?? [];
  if (late) return `Compila, y se corta cuando llega un pedido: ${late}`;
  const [, before = '', expected = '', got = ''] =
    /^(.*?)expected (.+), got (.+)$/s.exec(reason) ?? [];
  const [right, wrong] = onlyWhatDiffers(expected, got).map(readable);
  if (!right || !wrong || right === wrong) return undefined;
  const what = before.replace(/: $/, '');
  const [, listed] = /^cart against charge \((.+)\)$/.exec(what) ?? [];
  const cart = listed && inPlural(listed);
  if (cart) return `Con ${cart}: el carrito dice ${wrong} y se cobran ${right}.`;
  const place = placeOf(what);
  return `${place ? `${place}, esperábamos` : 'Esperábamos'} ${right} y da ${wrong}.`;
}

// --- The Manual ---

const HEADING = /^#### `([a-z0-9-]+)`: «(.+)»(?: \((.+)\))?$/;

/** "M2.3" and "Act 2 challenge" are of Act 2. The rest is there from the Prologue. */
const actOf = (where = '') =>
  Number(/\bM(\d+)\.|\bAct (\d+)\b/.exec(where)?.slice(1).find(Boolean) ?? 0);

function manual(): ManualEntry[] {
  const entries: (ManualEntry & { lines: string[] })[] = [];
  for (const line of section(script, '### Manual entries')) {
    const [heading, id = '', title = '', where] = HEADING.exec(line) ?? [];
    if (heading) entries.push({ id, title, act: actOf(where), body: '', lines: [] });
    else if (line.startsWith('>')) entries.at(-1)?.lines.push(line.replace(/^>\s?/, ''));
  }
  const table = [
    '| Código | Cómo empieza | Qué quiere decir |',
    '| --- | --- | --- |',
    ...ERRORS.map(({ codes, message, text }) => `| ${codes.join(', ')} | ${message} | ${text} |`),
  ];
  return entries.map(({ lines, ...entry }) => ({
    ...entry,
    body: [...lines, ...(entry.id === 'compiler-errors' ? ['', ...table] : [])].join('\n').trim(),
  }));
}

export const MANUAL: readonly ManualEntry[] = manual();

export const manualEntry = (id: string): ManualEntry | undefined =>
  MANUAL.find((entry) => entry.id === id);

/** What the acts before this one unlocked: an act can be entered directly (script, section 1). */
export const manualBefore = (act: number): string[] =>
  MANUAL.filter((entry) => entry.act < act).map(({ id }) => id);
