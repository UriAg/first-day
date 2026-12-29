/** "Acto 3 — Una noche movida" or "Acto 1: Decía 40.000": its number, and its name if it has one. */
export function actParts(title: string): { short: string; name?: string } {
  const [, short, name] = /^(.+?)(?: — |: )(.+)$/.exec(title) ?? [];
  return short && name ? { short, name } : { short: title };
}
