export const HOME = 'about:inicio';

/** Normalizes what is typed in the bar: adds https:// and strips the trailing slash. */
export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (trimmed === '' || trimmed === HOME) return HOME;
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}
