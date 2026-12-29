import type { Files } from '../checks/types.ts';

export interface Cost {
  files: number;
  /** Groups of lines that changed together. */
  places: number;
  added: number;
  /** Lines that existed and were changed or removed. */
  touched: number;
  /** The same count for test files. */
  tests: number;
}

/** Lines kept, by the longest common subsequence. */
function diff(before: string[], after: string[]) {
  const size = after.length + 1;
  const table = new Uint16Array((before.length + 1) * size);
  const at = (i: number, j: number) => table[i * size + j] ?? 0;
  for (let i = before.length - 1; i >= 0; i--) {
    for (let j = after.length - 1; j >= 0; j--) {
      table[i * size + j] =
        before[i] === after[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  let [i, j, added, removed, places, inPlace] = [0, 0, 0, 0, 0, false];
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      i++;
      j++;
      inPlace = false;
      continue;
    }
    if (!inPlace) places++;
    inPlace = true;
    if (j < after.length && (i === before.length || at(i, j + 1) >= at(i + 1, j))) {
      j++;
      added++;
    } else {
      i++;
      removed++;
    }
  }
  return { added, removed, places };
}

const linesOf = (text = '') => (text === '' ? [] : text.trimEnd().split('\n'));

export function costOf(before: Files, after: Files): Cost {
  const cost: Cost = { files: 0, places: 0, added: 0, touched: 0, tests: 0 };
  for (const path of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[path] === after[path]) continue;
    const { added, removed, places } = diff(linesOf(before[path]), linesOf(after[path]));
    if (/test(s|\.ts$)|tests\.ts$/.test(path)) {
      cost.tests += added + removed;
      continue;
    }
    cost.files++;
    cost.places += places;
    cost.added += added;
    cost.touched += removed;
  }
  return cost;
}
