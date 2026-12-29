import { typescriptLanguage } from '@codemirror/lang-javascript';
import { highlightCode, tagHighlighter, tags } from '@lezer/highlight';

/** The same classes in the editor and in the diffs; their colors are in project.css. */
export const codeHighlighter = tagHighlighter([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword], class: 'tok-keyword' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], class: 'tok-string' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], class: 'tok-literal' },
  { tag: [tags.typeName, tags.className, tags.namespace], class: 'tok-type' },
  {
    tag: [
      tags.function(tags.variableName),
      tags.function(tags.propertyName),
      tags.function(tags.definition(tags.variableName)),
    ],
    class: 'tok-function',
  },
  { tag: tags.propertyName, class: 'tok-property' },
  { tag: tags.comment, class: 'tok-comment' },
]);

export interface Token {
  text: string;
  className: string;
}

/** The colored pieces of each line of a TypeScript text. */
export function highlightLines(code: string): Token[][] {
  const lines: Token[][] = [[]];
  highlightCode(
    code,
    typescriptLanguage.parser.parse(code),
    codeHighlighter,
    (text, className) => lines.at(-1)?.push({ text, className }),
    () => lines.push([]),
  );
  return lines;
}
