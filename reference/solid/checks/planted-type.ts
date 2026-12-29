import type { CompilerError, Files, Project } from './types.ts';

/** We add this shipping type behind the player's back. */
export const PLANTED = 'drone';
const MARK = 'the compiler was watching';

/** Adds the type where `ShippingKind` is declared: a list of names, or the keys of a table. */
export function plant(files: Files): Files {
  for (const [path, text] of Object.entries(files)) {
    const keysOf = /type ShippingKind\s*=\s*keyof typeof (\w+)/.exec(text)?.[1];
    if (keysOf) {
      const table = new RegExp(`(const ${keysOf}\\b[^{]*\\{)`);
      const home = Object.keys(files).find((file) => table.test(files[file] ?? '')) ?? path;
      return { [home]: (files[home] ?? '').replace(table, `$1 ${PLANTED}: {},`) };
    }
    if (/type ShippingKind\s*=/.test(text)) {
      return { [path]: text.replace(/(type ShippingKind\s*=[^;]*)/, `$1 | '${PLANTED}'`) };
    }
  }
  throw new Error('the type ShippingKind is not declared anywhere');
}

/** Makes the line of each "not assignable to never" throw, to know if an answer goes through it. */
function mark(files: Files, errors: CompilerError[]): Files {
  const marked: Files = {};
  const watched = errors.filter((error) => error.message.includes("'never'"));
  for (const { file, line } of watched.toSorted((a, b) => b.line - a.line)) {
    const lines = (marked[file] ?? files[file] ?? '').split('\n');
    lines[line] = (lines[line] ?? '').replace(
      /^(\s*(?:default:|case .*?:)?)/,
      `$1 throw new Error('${MARK}');`,
    );
    marked[file] = lines.join('\n');
  }
  return marked;
}

const isNothing = (answer: unknown) =>
  answer === undefined || Number.isNaN(answer) || String(answer).includes('undefined');

/**
 * Does the compiler ask for the new type in this operation? `ask` gets its answer for a type, and
 * `known` is a piece of the answer for a type that already exists.
 */
export function watched(
  project: Project,
  ask: (project: Project, kind: string) => unknown,
  known: string,
): string | null {
  const planted = project.with(plant(project.files));
  if (planted.errors.length === 0) return 'with a new type it still compiles';
  const inspected = planted.with(mark(planted.files, planted.errors));
  let answer: unknown;
  try {
    answer = ask(inspected, PLANTED);
  } catch (error) {
    if (String(error).includes(MARK)) return null;
    if (!(error instanceof TypeError)) return `it compiles, and then it breaks: ${String(error)}`;
  }
  if (!isNothing(answer)) return `it compiles, and it answers "${String(answer)}"`;
  const home = Object.keys(project.files).filter((file) => project.files[file]?.includes(known));
  const asked = home.length === 0 || planted.errors.some((error) => home.includes(error.file));
  return asked ? null : 'it compiles, and it answers "undefined"';
}
