export const HOME = 'about:inicio';

/** Normaliza lo que se escribe en la barra: agrega https:// y saca la barra final. */
export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (trimmed === '' || trimmed === HOME) return HOME;
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}
