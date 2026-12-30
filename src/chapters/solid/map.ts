/** The map of the project, as data: `ProjectMap` draws it. */
import type { ImportGraph, Project } from '../../simulators/typescript';
import type { Shape } from './judge/types';
import type { Judged, SolidWorld } from './world';
import { touchedFiles } from './world';
import { isNotWritten } from './orderTexts';

export interface MapModule {
  id: string;
  /** Who asks for its changes, from its folder. */
  owner?: string;
  /** Added or changed since the mission began. */
  touched: boolean;
  /** The compiler finds an error in it, or the code broke there. */
  broken: boolean;
  /** Something imports it, and it is not there. */
  missing: boolean;
  /**
   * What a new shipping type would find here: the compiler complains (`true`), or it says nothing
   * (`false`). Missing when the module does not depend on it.
   */
  watched?: boolean;
  tags: string[];
}

export interface MapImport {
  from: string;
  to: string;
  typeOnly: boolean;
  /** Since the mission began. */
  change?: 'added' | 'removed';
  /** Each end changes when somebody different asks. */
  otherOwner: boolean;
  /** What is worth saying of it: how the rule knows what time it is. */
  label?: string;
}

export interface MapOutside {
  id: 'clock' | 'cards' | 'qr' | 'network';
  label: string;
  kind: 'clock' | 'provider';
}

export interface MapData {
  modules: MapModule[];
  outside: MapOutside[];
  /** Also the arrows to what is outside. */
  imports: MapImport[];
}

/** A business function is a reason to change. A folder that is not here belongs to no one. */
const OWNERS: Record<string, string> = {
  cart: 'Ventas',
  checkout: 'Ventas',
  coupons: 'Ventas',
  customers: 'Ventas',
  emails: 'Ventas',
  sales: 'Ventas',
  shipping: 'Ventas',
  invoices: 'Administración',
};

const OUTSIDE: Record<MapOutside['id'], MapOutside> = {
  clock: { id: 'clock', label: 'el reloj', kind: 'clock' },
  cards: { id: 'cards', label: 'el proveedor de tarjetas', kind: 'provider' },
  qr: { id: 'qr', label: 'el proveedor de QR', kind: 'provider' },
  network: { id: 'network', label: 'la red', kind: 'provider' },
};

const RULE = 'regla del cupón';

export const ownerOf = (path: string): string | undefined => OWNERS[path.split('/')[1] ?? ''];

const isTest = (path: string) => path.endsWith('.test.ts');

/**
 * The files that do the sum of the coupon. It reads the text: whoever names `percent`, apart from
 * the list of coupons and the tests. It chooses what is drawn and said, and never blocks.
 */
export const rulePlaces = (files: Project): string[] =>
  Object.keys(files).filter(
    (path) =>
      path !== 'src/coupons/coupons.ts' && !isTest(path) && /\bpercent\b/.test(files[path] ?? ''),
  );

/** Null until the project is judged: the graph comes from the compiler. */
export function projectMap(world: SolidWorld): MapData | null {
  const { judged, files, before } = world;
  if (judged?.status !== 'done') return null;
  const { shape, shapeBefore, shipping } = judged;
  const now = arrows(shape, files);
  const old = arrows(shapeBefore, before);
  const key = ({ from, to }: Arrow) => `${from} ${to}`;
  const [nowKeys, oldKeys] = [new Set(now.map(key)), new Set(old.map(key))];
  const imports: MapImport[] = [
    ...now.map((arrow) => ({
      ...arrow,
      ...(oldKeys.has(key(arrow)) ? {} : { change: 'added' as const }),
    })),
    ...old
      .filter((arrow) => !nowKeys.has(key(arrow)))
      .map((arrow) => ({ ...arrow, change: 'removed' as const })),
  ].map((arrow) => {
    const label = arrow.to === 'clock' ? howItReadsTheClock(arrow.from, shape, files) : undefined;
    return { ...arrow, otherOwner: haveOtherOwners(arrow), ...(label ? { label } : {}) };
  });

  const touched = new Set(touchedFiles(world));
  const broken = brokenModules(judged);
  const rule = new Set(rulePlaces(files));
  const watched = new Set(shipping?.watched.map(({ file }) => file));
  const module = (id: string, missing: boolean): MapModule => {
    const owner = ownerOf(id);
    return {
      id,
      ...(owner ? { owner } : {}),
      touched: touched.has(id),
      broken: broken.has(id),
      missing,
      ...(watched.has(id) ? { watched: true } : {}),
      ...(shipping?.silent.includes(id) ? { watched: false } : {}),
      tags: rule.has(id) ? [RULE] : [],
    };
  };
  const known = shape.graph.modules.filter((path) => !path.endsWith('.d.ts'));
  const targets = new Set(imports.filter(({ change }) => change !== 'removed').map(({ to }) => to));
  const missing = [...targets].filter((to) => !(to in OUTSIDE) && files[to] === undefined);
  const drawn = new Set([...known, ...missing, ...Object.keys(OUTSIDE)]);
  return {
    modules: [...known.map((id) => module(id, false)), ...missing.map((id) => module(id, true))],
    outside: Object.values(OUTSIDE).filter(({ id }) => imports.some(({ to }) => to === id)),
    // An arrow that is gone is drawn only while both of its ends are there.
    imports: imports.filter(({ from, to }) => drawn.has(from) && drawn.has(to)),
  };
}

type Arrow = Pick<MapImport, 'from' | 'to' | 'typeOnly'>;

function arrows({ graph, outside }: Shape, files: Project): Arrow[] {
  const found = new Map<string, Arrow>();
  const add = (arrow: Arrow) => {
    const key = `${arrow.from} ${arrow.to}`;
    const known = found.get(key);
    // Two imports of the same module: it is only types when both are.
    found.set(key, known ? { ...arrow, typeOnly: known.typeOnly && arrow.typeOnly } : arrow);
  };
  for (const edge of graph.edges) {
    const to = edge.to ?? unresolved(edge);
    if (to) add({ from: edge.from, to, typeOnly: edge.typeOnly });
  }
  for (const { file, what } of outside) {
    if (what === 'clock') add({ from: file, to: 'clock', typeOnly: false });
  }
  // The one who speaks to a provider is the one who writes its address, not the one who passes the
  // function that reaches it.
  for (const path of graph.modules) {
    if (isTest(path)) continue;
    const text = files[path] ?? '';
    const providers = (['cards', 'qr'] as const).filter((id) => text.includes(`//${id}.example`));
    for (const to of providers) add({ from: path, to, typeOnly: false });
    if (
      providers.length === 0 &&
      outside.some((use) => use.file === path && use.what === 'fetch')
    ) {
      add({ from: path, to: 'network', typeOnly: false });
    }
  }
  return [...found.values()];
}

/** The path that an import to nowhere would have. Null for a package. */
function unresolved({ from, specifier }: ImportGraph['edges'][number]): string | null {
  if (!specifier.startsWith('.')) return null;
  const parts = from.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  return `${parts.join('/').replace(/\.ts$/, '')}.ts`;
}

/** Only of the rule of the coupon: by itself, or as the value of a parameter that nobody gave. */
function howItReadsTheClock(from: string, { outside }: Shape, files: Project): string | undefined {
  const code = files[from] ?? '';
  if (isTest(from) || !rulePlaces({ [from]: code }).length) return undefined;
  const lines = code.split('\n');
  const uses = outside.filter(({ file, what }) => file === from && what === 'clock');
  const byDefault = uses.every(({ line }) => {
    const [found, before = ''] =
      /^(.*?)=\s*(?:\(\)\s*=>\s*)?(?:new Date\b|Date\.now\b)/.exec(lines[line - 1] ?? '') ?? [];
    return found !== undefined && !/\b(?:const|let|var)\s+\w+\s*(?::[^=]*)?$/.test(before);
  });
  return byDefault ? 'si nadie le dice otra cosa' : 'lo lee sola';
}

function haveOtherOwners({ from, to }: Arrow): boolean {
  const [a, b] = [ownerOf(from), ownerOf(to)];
  return a !== undefined && b !== undefined && a !== b;
}

function brokenModules(judged: Extract<Judged, { status: 'done' }>): Set<string> {
  return new Set([
    ...judged.errors.flatMap(({ file }) => file ?? []),
    ...judged.orders.flatMap(({ rows }) =>
      rows.flatMap(({ error }) =>
        error && !isNotWritten(error.message) ? (error.at?.file ?? []) : [],
      ),
    ),
  ]);
}
