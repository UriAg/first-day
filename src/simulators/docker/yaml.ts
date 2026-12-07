/**
 * The small YAML reader of compose files: block maps, block lists, flow lists and quoted strings,
 * and nothing else is needed here.
 */
export type Yaml = string | number | null | Yaml[] | { [key: string]: Yaml };
export type YamlMap = { [key: string]: Yaml };

interface YamlLine {
  indent: number;
  text: string;
}

export function unquote(text: string): string {
  const t = text.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"'))
    return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  if (t.length >= 2 && t.startsWith("'") && t.endsWith("'"))
    return t.slice(1, -1).replace(/''/g, "'");
  return t;
}

/** A comment starts at a `#` after a space, outside quotes. */
function stripComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '#' && (i === 0 || line[i - 1] === ' ')) return line.slice(0, i);
  }
  return line;
}

function scalar(text: string): Yaml {
  const t = text.trim();
  if (t === '' || t === '~' || t === 'null') return null;
  if (t.startsWith('[') && t.endsWith(']')) {
    const inner = t.slice(1, -1).trim();
    if (!inner) return [];
    const items: string[] = [];
    let quote: string | null = null;
    let current = '';
    for (const ch of inner) {
      if (quote) {
        if (ch === quote) quote = null;
        current += ch;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        current += ch;
      } else if (ch === ',') {
        items.push(current);
        current = '';
      } else current += ch;
    }
    items.push(current);
    return items.map(unquote);
  }
  if (t === '{}') return {};
  return unquote(t);
}

/** Splits `key: value` at the first `:` followed by a space or the end, outside quotes. */
function splitKey(text: string): [string, string] | null {
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ':' && (i === text.length - 1 || text[i + 1] === ' '))
      return [unquote(text.slice(0, i)), text.slice(i + 1)];
  }
  return null;
}

function parseBlock(lines: YamlLine[], start: number, indent: number): [Yaml, number] {
  const first = lines[start];
  if (!first) return [null, start];
  if (first.text.startsWith('- ') || first.text === '-') {
    const list: Yaml[] = [];
    let i = start;
    while (i < lines.length && lines[i]?.indent === indent && lines[i]?.text.startsWith('-')) {
      const rest = (lines[i]?.text ?? '').slice(1).trim();
      const pair = splitKey(rest);
      if (pair) {
        // `- key: value` starts a map inside the list.
        const nested: YamlLine[] = [{ indent: indent + 2, text: rest }];
        let j = i + 1;
        while (j < lines.length && (lines[j]?.indent ?? 0) > indent)
          nested.push(lines[j++] as YamlLine);
        const [value] = parseBlock(nested, 0, indent + 2);
        list.push(value);
        i = j;
      } else {
        list.push(scalar(rest));
        i++;
      }
    }
    return [list, i];
  }
  const map: YamlMap = {};
  let i = start;
  while (i < lines.length && lines[i]?.indent === indent) {
    const pair = splitKey(lines[i]?.text ?? '');
    if (!pair) {
      i++;
      continue;
    }
    const [key, rest] = pair;
    const next = lines[i + 1];
    if (rest.trim() === '' && next && next.indent > indent) {
      const [value, after] = parseBlock(lines, i + 1, next.indent);
      map[key] = value;
      i = after;
    } else if (rest.trim() === '' && next && next.indent === indent && next.text.startsWith('-')) {
      // A list at the same indentation as its key.
      const [value, after] = parseBlock(lines, i + 1, indent);
      map[key] = value;
      i = after;
    } else {
      map[key] = scalar(rest);
      i++;
    }
  }
  return [map, i];
}

export function parseYaml(text: string): Yaml {
  const lines: YamlLine[] = [];
  for (const raw of text.split('\n')) {
    const line = stripComment(raw).replace(/\s+$/, '');
    if (!line.trim() || line.trim() === '---') continue;
    lines.push({ indent: line.length - line.trimStart().length, text: line.trim() });
  }
  return parseBlock(lines, 0, lines[0]?.indent ?? 0)[0];
}

export const asMap = (value: Yaml | undefined): YamlMap =>
  value && typeof value === 'object' && !Array.isArray(value) ? value : {};
export const asList = (value: Yaml | undefined): Yaml[] => (Array.isArray(value) ? value : []);

/** The names of the services a compose file declares, in the file's order. */
export function serviceNames(content: string): string[] {
  return Object.keys(asMap(asMap(parseYaml(content)).services));
}
