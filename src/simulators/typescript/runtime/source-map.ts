import type { CompiledProject, Place } from './protocol';

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** From a place in the JavaScript (from 1) to the one in the TypeScript, or undefined. */
export function originalPosition(
  mappings: string,
  line: number,
  column: number,
): { line: number; column: number } | undefined {
  let sourceLine = 0;
  let sourceColumn = 0;
  let found: { line: number; column: number } | undefined;
  for (const [index, row] of mappings.split(';').entries()) {
    if (index >= line) break;
    let generated = 0;
    for (const segment of row.split(',')) {
      const [step = 0, , lineStep, columnStep] = decodeSegment(segment);
      generated += step;
      if (lineStep === undefined || columnStep === undefined) continue;
      sourceLine += lineStep;
      sourceColumn += columnStep;
      if (index === line - 1 && generated < column) {
        found = { line: sourceLine + 1, column: sourceColumn + 1 };
      }
    }
  }
  return found;
}

function decodeSegment(segment: string): number[] {
  const values: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of segment) {
    const digit = DIGITS.indexOf(char);
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
      continue;
    }
    values.push(value & 1 ? -(value >> 1) : value >> 1);
    value = 0;
    shift = 0;
  }
  return values;
}

/** The lines of a stack that belong to the project. Reads the formats of Chrome, Firefox, Safari. */
export function projectStack(stack: string, project: CompiledProject): Place[] {
  const places: Place[] = [];
  for (const row of stack.split('\n')) {
    const match = /^(.*?):(\d+):(\d+)\)?$/.exec(row.trim());
    if (!match) continue;
    const [, before = '', line, column] = match;
    const file = Object.keys(project)
      .filter((path) => before.endsWith(path) && /^$|[\s(@]$/.test(before.slice(0, -path.length)))
      .sort((a, b) => b.length - a.length)[0];
    const compiled = file === undefined ? undefined : project[file];
    if (file === undefined || !compiled) continue;
    const place = originalPosition(compiled.mappings, Number(line), Number(column));
    if (place) places.push({ file, ...place });
  }
  return places;
}
