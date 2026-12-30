import ts from 'typescript';

/** A place where the code reaches for something it was not given: the clock, or a global. */
export interface OutsideUse {
  file: string;
  /** From 1. */
  line: number;
  /** `clock` for `new Date()`, `Date()` and `Date.now()`; the name, for a global. */
  what: string;
}

/**
 * Uses in values: naming a global in a type (`typeof httpPost`) reaches nothing. A parameter or a
 * variable of the same name hides the global only for its own file, which is enough here.
 */
export function findOutsideUses(
  file: string,
  source: ts.SourceFile,
  globals: readonly string[],
): OutsideUse[] {
  const found: OutsideUse[] = [];
  const own = new Set<string>();
  const add = (node: ts.Node, what: string) => {
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    found.push({ file, line: line + 1, what });
  };
  const isDate = (node: ts.Node) => ts.isIdentifier(node) && node.text === 'Date';
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node)) return;
    if (ts.isNewExpression(node) && isDate(node.expression) && !node.arguments?.length) {
      add(node, 'clock');
    }
    if (ts.isCallExpression(node)) {
      const { expression: callee } = node;
      const isNow =
        ts.isPropertyAccessExpression(callee) &&
        isDate(callee.expression) &&
        callee.name.text === 'now';
      if (isDate(callee) || isNow) add(node, 'clock');
    }
    if (ts.isIdentifier(node) && globals.includes(node.text)) {
      const { parent } = node;
      const names =
        (ts.isParameter(parent) ||
          ts.isVariableDeclaration(parent) ||
          ts.isFunctionDeclaration(parent) ||
          ts.isImportSpecifier(parent) ||
          ts.isBindingElement(parent)) &&
        parent.name === node;
      const isProperty =
        (ts.isPropertyAccessExpression(parent) &&
          parent.name === node &&
          !(ts.isIdentifier(parent.expression) && parent.expression.text === 'globalThis')) ||
        ((ts.isPropertyAssignment(parent) ||
          ts.isPropertySignature(parent) ||
          ts.isMethodDeclaration(parent)) &&
          parent.name === node);
      if (names) own.add(node.text);
      else if (!isProperty) add(node, node.text);
    }
    ts.forEachChild(node, visit);
  };
  if (!source.isDeclarationFile) visit(source);
  return found.filter(({ what }) => !own.has(what));
}
