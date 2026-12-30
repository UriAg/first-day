import type { FileChange, ProjectDiff } from '../../simulators/typescript/project';
import type { LineOp } from '../../simulators/typescript/runtime/line-diff';
import { highlightLines, type Token } from './highlight';

export interface DiffRow {
  kind: LineOp['kind'];
  tokens: Token[];
  /** Line numbers before and after. */
  before?: number;
  after?: number;
}

/** A run of lines to show, or how many equal ones were left out. */
export type DiffPart = { rows: DiffRow[] } | { skipped: number };

const CONTEXT = 3;

/**
 * The lines of a file's change, with a few equal ones around each place, and around the ones in
 * `also` (numbers after the change).
 */
export function diffParts(
  { lines }: Pick<FileChange, 'lines'>,
  also: readonly number[] = [],
): DiffPart[] {
  const textOf = (without: LineOp['kind']) =>
    highlightLines(
      lines
        .filter((op) => op.kind !== without)
        .map((op) => op.text)
        .join('\n'),
    );
  const old = textOf('added');
  const current = textOf('removed');
  let before = 0;
  let after = 0;
  const rows = lines.map(({ kind }): DiffRow => {
    if (kind !== 'added') before++;
    if (kind !== 'removed') after++;
    return {
      kind,
      tokens: (kind === 'removed' ? old[before - 1] : current[after - 1]) ?? [],
      ...(kind === 'added' ? {} : { before }),
      ...(kind === 'removed' ? {} : { after }),
    };
  });

  const near = rows.map((_, i) =>
    rows
      .slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1)
      .some((row) => row.kind !== 'same' || (row.after !== undefined && also.includes(row.after))),
  );
  const parts: DiffPart[] = [];
  for (const [i, row] of rows.entries()) {
    const last = parts.at(-1);
    if (near[i]) {
      if (last && 'rows' in last) last.rows.push(row);
      else parts.push({ rows: [row] });
    } else if (last && 'skipped' in last) last.skipped++;
    else parts.push({ skipped: 1 });
  }
  return parts;
}

export interface ChangeCost {
  files: number;
  /** Separate blocks of changed lines: the places someone had to go to. */
  places: number;
  lines: number;
}

export function costOf(diff: ProjectDiff): ChangeCost {
  const blocks = (lines: readonly LineOp[]) =>
    lines.filter((op, i) => op.kind !== 'same' && (i === 0 || lines[i - 1]?.kind === 'same'))
      .length;
  return {
    files: diff.files.length,
    // A renamed file has no changed lines, but someone had to go there.
    places: diff.files.reduce((sum, file) => sum + Math.max(1, blocks(file.lines)), 0),
    lines: diff.added + diff.removed,
  };
}
