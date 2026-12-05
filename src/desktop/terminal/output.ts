/** Helpers for what the Terminal writes. */
/**
 * Whether the output already left the cursor on a new line. Trailing control sequences (Compose
 * shows the cursor again after its last line) do not count as text.
 */
export const endsLine = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/(\x1b\[[0-9;?]*[A-Za-z])+$/, '').endsWith('\n');
