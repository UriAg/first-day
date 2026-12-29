import { plant, PLANTED } from '../../../../reference/solid/checks/planted-type.ts';
import type { Bench, Diagnostic, Project } from '../../../simulators/typescript';
import type { ShippingWatch } from './types';

const KIND = /(['"])(home|postOffice|storePickup|express)\1|\b(home|postOffice|storePickup)\s*:/;
const DECLARATION = /type ShippingKind\s*=/;

/** Adds a shipping type behind the player's back, and sees where the compiler complains. */
export function watchShipping(bench: Bench, files: Project): ShippingWatch | null {
  const declared = Object.keys(files).some((path) => DECLARATION.test(files[path] ?? ''));
  if (!declared) return null;
  bench.at('shipping');
  const already = new Set(bench.check(files).diagnostics.map(keyOf));
  const watched = bench
    .check({ ...files, ...plant(files) })
    .diagnostics.filter((error) => error.file && !already.has(keyOf(error)))
    .map(({ file = '', line }) => ({ file, line }));
  const silent = Object.keys(files).filter(
    (path) =>
      !/\.(test|d)\.ts$/.test(path) &&
      path !== 'src/orders/samples.ts' &&
      KIND.test((files[path] ?? '').replace(/type ShippingKind\s*=[^;]*/, '')) &&
      !watched.some(({ file }) => file === path),
  );
  return { watched, silent };
}

const keyOf = ({ file, line, code, message }: Diagnostic) =>
  `${file}:${line}:${code}:${message.replace(PLANTED, '')}`;
