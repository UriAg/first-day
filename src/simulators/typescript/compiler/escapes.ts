import ts from 'typescript';
import type { TypeEscape } from './types';

/** What the parser keeps about `// @ts-…` comments. Internal, stable in the pinned version. */
interface WithDirectives {
  commentDirectives?: { range: ts.TextRange }[];
  checkJsDirective?: { enabled: boolean; pos: number };
}

/** Every `any`, assertion (`x as T`, `<T>x`, not `as const`) and `@ts-…` comment of a file. */
export function findEscapes(file: string, source: ts.SourceFile): TypeEscape[] {
  const found: TypeEscape[] = [];
  const add = (kind: TypeEscape['kind'], position: number) => {
    const { line, character } = source.getLineAndCharacterOfPosition(position);
    const text = source.text.split(/\r?\n/)[line]?.trim() ?? '';
    found.push({ kind, file, line: line + 1, column: character + 1, text });
  };
  const visit = (node: ts.Node): void => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) add('any', node.getStart(source));
    if (ts.isAsExpression(node) && !ts.isConstTypeReference(node.type)) {
      add('as', node.type.getFullStart() - 'as'.length);
    }
    if (ts.isTypeAssertionExpression(node) && !ts.isConstTypeReference(node.type)) {
      add('as', node.getStart(source));
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const { commentDirectives = [], checkJsDirective } = source as WithDirectives;
  for (const { range } of commentDirectives) add('ts-ignore', range.pos);
  if (checkJsDirective?.enabled === false) add('ts-ignore', checkJsDirective.pos);
  return found.sort((a, b) => a.line - b.line || a.column - b.column);
}

/**
 * What is new. A line that moved, even to another file, is not; after that, each one that was there
 * accounts for one of its kind, so changing the line that had an `any` does not add one.
 */
export function addedEscapes(before: TypeEscape[], after: TypeEscape[]): TypeEscape[] {
  const left = [...before];
  const without = (items: TypeEscape[], same: (a: TypeEscape, b: TypeEscape) => boolean) =>
    items.filter((item) => {
      const index = left.findIndex((old) => old.kind === item.kind && same(old, item));
      if (index >= 0) left.splice(index, 1);
      return index < 0;
    });
  const steps: ((a: TypeEscape, b: TypeEscape) => boolean)[] = [
    (a, b) => a.file === b.file && a.text === b.text,
    (a, b) => a.text === b.text,
    (a, b) => a.file === b.file,
    () => true,
  ];
  return steps.reduce(without, after);
}
