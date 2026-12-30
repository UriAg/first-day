export interface LineOp {
  kind: 'same' | 'removed' | 'added';
  text: string;
}

/** The lines of a text; the last newline does not start another line. */
export function splitLines(text: string): string[] {
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  return lines;
}

/** Shortest line diff. In each block of changes, what was removed goes first. */
export function lineDiff(before: readonly string[], after: readonly string[]): LineOp[] {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let endA = before.length;
  let endB = after.length;
  while (endA > start && endB > start && before[endA - 1] === after[endB - 1]) {
    endA--;
    endB--;
  }
  const a = before.slice(start, endA);
  const b = after.slice(start, endB);
  // common[i][j]: longest common subsequence of a from i and b from j.
  const width = b.length + 1;
  const common = new Uint32Array((a.length + 1) * width);
  const at = (i: number, j: number) => common[i * width + j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i * width + j] =
        a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const middle: LineOp[] = [];
  let added: LineOp[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      middle.push(...added, { kind: 'same', text: b[j] ?? '' });
      added = [];
      i++;
      j++;
    } else if (j >= b.length || (i < a.length && at(i + 1, j) >= at(i, j + 1))) {
      middle.push({ kind: 'removed', text: a[i++] ?? '' });
    } else {
      added.push({ kind: 'added', text: b[j++] ?? '' });
    }
  }
  const same = (text: string): LineOp => ({ kind: 'same', text });
  return [
    ...before.slice(0, start).map(same),
    ...middle,
    ...added,
    ...before.slice(endA).map(same),
  ];
}

export function countChanges(ops: readonly LineOp[]): { added: number; removed: number } {
  return {
    added: ops.filter((op) => op.kind === 'added').length,
    removed: ops.filter((op) => op.kind === 'removed').length,
  };
}
