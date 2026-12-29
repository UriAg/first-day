export function assertNever(value: never): never {
  throw new Error(`Nobody handles ${String(value)}`);
}
