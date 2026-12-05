export const HOME = 'about:inicio';

/** Hosts a browser reaches over plain HTTP when no scheme is typed (servers inside a network). */
const PLAIN_HTTP_HOST = /^(localhost|127\.0\.0\.1|prod-01(\.lumen\.example)?)$/i;

/**
 * Normalizes what is typed in the bar: adds a scheme and strips the trailing slash. Like a
 * browser that tries HTTPS first and falls back to HTTP, an address with a port or an internal
 * host gets `http://`; the company's sites get `https://`.
 */
export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (trimmed === '' || trimmed === HOME) return HOME;
  let withScheme = trimmed;
  if (!/^[a-z]+:\/\//i.test(trimmed)) {
    const [, host = '', port] = /^([^/:?#]*)(:\d+)?/.exec(trimmed) ?? [];
    withScheme = `${port || PLAIN_HTTP_HOST.test(host) ? 'http' : 'https'}://${trimmed}`;
  }
  return withScheme.replace(/\/+$/, '');
}
