import { blocks } from './markdownText';

/**
 * A small Markdown renderer for the content written in the repo (the Wiki, the Manual):
 * headings, paragraphs, lists, tables, code blocks, quotes and inline `code`, **bold**,
 * _italics_ and links. HTML comments (design notes) are dropped. It is not a general parser:
 * it covers what our content uses, and never injects HTML.
 */
export function Markdown({
  source,
  onOpenLink,
}: {
  source: string;
  onOpenLink?: (url: string) => void;
}) {
  return <>{blocks(source.replace(/<!--[\s\S]*?-->/g, '').trim(), onOpenLink)}</>;
}
