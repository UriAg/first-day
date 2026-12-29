import type { ReactNode } from 'react';

/** Markdown parsing and rendering helpers; the component is in Markdown.tsx. */

type Block =
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'code'; text: string }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'rule' };

/** A table row's cells; `\|` is a pipe inside a cell, as in GFM (playtest 2026-12-19). */
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.trim().replace(/\\\|/g, '|'));

/** A message as plain text, for one-line previews (playtest 2026-12-19: backticks showed). */
export const plainText = (text: string): string =>
  text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`` ?([^]+?) ?``/g, '$1')
    .replace(/`([^`]*)`/g, '$1');

export function parse(source: string): Block[] {
  const lines = source.split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i++;
      continue;
    }
    if (line.startsWith('```')) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? '').startsWith('```')) body.push(lines[i++] ?? '');
      i++;
      out.push({ kind: 'code', text: body.join('\n') });
      continue;
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      out.push({ kind: 'heading', level: heading[1]?.length ?? 1, text: heading[2] ?? '' });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
      out.push({ kind: 'rule' });
      i++;
      continue;
    }
    if (line.trim().startsWith('|') && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|'))
        rows.push(cells(lines[i++] ?? ''));
      out.push({ kind: 'table', head, rows });
      continue;
    }
    const item = /^(\s*)([-*]|\d+\.)\s+(.*)$/.exec(line);
    if (item) {
      const ordered = /\d/.test(item[2] ?? '');
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^\s*([-*]|\d+\.)\s+(.*)$/.exec(lines[i] ?? '');
        if (m) {
          items.push(m[2] ?? '');
        } else if (/^\s{2,}\S/.test(lines[i] ?? '') && items.length > 0) {
          items[items.length - 1] += ' ' + (lines[i] ?? '').trim();
        } else break;
        i++;
      }
      out.push({ kind: 'list', ordered, items });
      continue;
    }
    if (line.startsWith('>')) {
      const body: string[] = [];
      while (i < lines.length && (lines[i] ?? '').startsWith('>'))
        body.push((lines[i++] ?? '').replace(/^>\s?/, ''));
      out.push({ kind: 'quote', text: body.join(' ') });
      continue;
    }
    const body: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^(#|```|>|\s*([-*]|\d+\.)\s|\s*\|)/.test(lines[i] ?? '')
    )
      body.push((lines[i++] ?? '').trim());
    if (body.length === 0) {
      body.push(line.trim());
      i++;
    }
    out.push({ kind: 'paragraph', text: body.join(' ') });
  }
  return out;
}

export function blocks(source: string, onOpenLink?: (url: string) => void): ReactNode[] {
  const inl = (text: string) => inline(text, onOpenLink);
  return parse(source).map((b, key) => {
    switch (b.kind) {
      case 'heading': {
        const Tag = `h${Math.min(b.level + 1, 6)}` as 'h2';
        return <Tag key={key}>{inl(b.text)}</Tag>;
      }
      case 'paragraph':
        return <p key={key}>{inl(b.text)}</p>;
      case 'quote':
        return <blockquote key={key}>{inl(b.text)}</blockquote>;
      case 'rule':
        return <hr key={key} />;
      case 'code':
        return (
          <pre key={key}>
            <code>{b.text}</code>
          </pre>
        );
      case 'list': {
        const items = b.items.map((it, j) => <li key={j}>{inl(it)}</li>);
        return b.ordered ? <ol key={key}>{items}</ol> : <ul key={key}>{items}</ul>;
      }
      case 'table':
        return (
          <table key={key}>
            <thead>
              <tr>
                {b.head.map((h, j) => (
                  <th key={j}>{inl(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, j) => (
                <tr key={j}>
                  {row.map((c, k) => (
                    <td key={k}>{inl(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        );
    }
  });
}

const INLINE =
  /(``[^]+?``|`[^`]+`|\*\*[^*]+\*\*|(?<![\w])_[^_]+_(?![\w])|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+)/g;

/** Inline marks. Text inside `code` is left as is. */
export function inline(text: string, onOpenLink?: (url: string) => void): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (i % 2 === 0) return part;
    // Two of them around code that has its own: `` `Total: ${x}` ``.
    if (part.startsWith('``')) return <code key={i}>{part.slice(2, -2).trim()}</code>;
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**'))
      return <strong key={i}>{inline(part.slice(2, -2), onOpenLink)}</strong>;
    if (part.startsWith('_')) return <em key={i}>{inline(part.slice(1, -1), onOpenLink)}</em>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    const label = link ? (link[1] ?? '') : part;
    const url = link ? (link[2] ?? '') : part;
    return (
      <a
        key={i}
        href={url}
        onClick={(e) => {
          e.preventDefault();
          onOpenLink?.(url);
        }}
      >
        {label}
      </a>
    );
  });
}
