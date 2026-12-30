/**
 * Reads the player's code to find where something is written and who uses it. It never compares it
 * with a solution. Only the sandbox and the capture load this file: it needs the compiler.
 */
import ts from 'typescript';
import type { Files } from './types.ts';

export interface Spot {
  file: string;
  /** From 0. */
  line: number;
}

/** A piece of text of a file. */
export interface Piece extends Spot {
  start: number;
  end: number;
  node: ts.Node;
}

/** A function, a class or a constant of the first level of a file. */
export interface Declaration extends Spot {
  id: string;
  name: string;
  node: ts.Node;
}

export interface Source {
  declarations: ReadonlyMap<string, Declaration>;
  /** What the project's entry points use, directly or not, by id. Itself included. */
  reachedFrom(entry: string): ReadonlySet<string>;
  /** The declarations that one names. */
  uses(id: string): ReadonlySet<string>;
  /** Where a declaration names another one. */
  useOf(id: string, used: string): Spot | undefined;
  /** Every node of the code, or of one declaration, that is of a kind. */
  find<Node extends ts.Node>(is: (node: ts.Node) => node is Node, id?: string): Found<Node>[];
}

export type Found<Node extends ts.Node> = Piece & { node: Node };

const isCode = (path: string) => path.endsWith('.ts') && !/\.(test|d)\.ts$/.test(path);

const parsed = new Map<string, ts.SourceFile>();
function parse(file: string, text: string): ts.SourceFile {
  const known = parsed.get(file);
  if (known?.text === text) return known;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
  parsed.set(file, source);
  return source;
}

const ENTRIES = 'src/orders-api.ts';

export function readSource(files: Files): Source {
  const sources = new Map(
    Object.keys(files)
      .filter(isCode)
      .map((file) => [file, parse(file, files[file] ?? '')]),
  );
  const declarations = new Map<string, Declaration>();
  /** By file and name, where a name comes from: its own declaration, or another file's export. */
  const locals = new Map<string, Map<string, Origin>>();
  const exported = new Map<string, Map<string, Origin>>();
  const everything = new Map<string, string[]>();
  for (const [file, source] of sources) {
    const [own, out, stars]: [Map<string, Origin>, Map<string, Origin>, string[]] = [
      new Map(),
      new Map(),
      [],
    ];
    locals.set(file, own);
    exported.set(file, out);
    everything.set(file, stars);
    const from = (specifier: ts.Expression) => fileOf(sources, file, specifier);
    for (const statement of source.statements) {
      if (ts.isImportDeclaration(statement)) {
        const target = from(statement.moduleSpecifier);
        const { name, namedBindings } = statement.importClause ?? {};
        if (!target) continue;
        if (name) own.set(name.text, { file: target, name: 'default' });
        if (namedBindings && ts.isNamespaceImport(namedBindings))
          own.set(namedBindings.name.text, { file: target, name: '*' });
        if (namedBindings && ts.isNamedImports(namedBindings))
          for (const { name, propertyName } of namedBindings.elements)
            own.set(name.text, { file: target, name: (propertyName ?? name).text });
        continue;
      }
      if (ts.isExportDeclaration(statement)) {
        const target = statement.moduleSpecifier ? from(statement.moduleSpecifier) : undefined;
        if (statement.moduleSpecifier && !target) continue;
        if (!statement.exportClause) stars.push(target ?? '');
        else if (ts.isNamedExports(statement.exportClause))
          for (const { name, propertyName } of statement.exportClause.elements) {
            const inside = (propertyName ?? name).text;
            out.set(name.text, target ? { file: target, name: inside } : { local: inside });
          }
        continue;
      }
      const add = (name: string, node: ts.Node, at: ts.Node) => {
        const id = `${file}#${name}`;
        declarations.set(id, { id, name, node, file, line: lineOf(source, at) });
        own.set(name, { id });
        const flags = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
        const has = (kind: ts.SyntaxKind) => flags?.some((flag) => flag.kind === kind);
        if (has(ts.SyntaxKind.ExportKeyword))
          out.set(has(ts.SyntaxKind.DefaultKeyword) ? 'default' : name, { id });
      };
      if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement))
        add(statement.name?.text ?? 'default', statement, statement.name ?? statement);
      if (ts.isExportAssignment(statement)) {
        add('default', statement, statement);
        out.set('default', { id: `${file}#default` });
      }
      if (ts.isVariableStatement(statement))
        for (const declaration of statement.declarationList.declarations)
          for (const name of namesOf(declaration.name)) add(name.text, declaration, name);
    }
  }

  const exportOf = (file: string, name: string, seen: string[] = []): string | undefined => {
    if (seen.includes(file)) return undefined;
    const origin = exported.get(file)?.get(name);
    if (origin) return idOf(file, origin, [...seen, file]);
    for (const star of everything.get(file) ?? []) {
      const found = exportOf(star, name, [...seen, file]);
      if (found) return found;
    }
    return undefined;
  };
  const idOf = (file: string, origin: Origin, seen: string[] = []): string | undefined => {
    if ('id' in origin) return origin.id;
    if ('local' in origin) {
      const own = locals.get(file)?.get(origin.local);
      return own && idOf(file, own, seen);
    }
    return exportOf(origin.file, origin.name, seen);
  };

  /** What a declaration names, with the first place. */
  const named = new Map<string, Map<string, Spot>>();
  const namedBy = (id: string): Map<string, Spot> => {
    const known = named.get(id);
    if (known) return known;
    const found = new Map<string, Spot>();
    named.set(id, found);
    const declaration = declarations.get(id);
    const source = declaration && sources.get(declaration.file);
    if (!declaration || !source) return found;
    const { file, node: root } = declaration;
    const own = locals.get(file);
    const visit = (node: ts.Node): void => {
      if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node)) return;
      if (ts.isIdentifier(node) && !isOnlyAName(node)) {
        const origin = own?.get(node.text);
        const { parent } = node;
        const space = origin && 'file' in origin && origin.name === '*' ? origin.file : undefined;
        const used = space
          ? ts.isPropertyAccessExpression(parent)
            ? exportOf(space, parent.name.text)
            : undefined
          : origin && idOf(file, origin);
        if (used && used !== id && !found.has(used))
          found.set(used, { file, line: lineOf(source, node) });
      }
      ts.forEachChild(node, visit);
    };
    visit(root);
    return found;
  };

  return {
    declarations,
    uses: (id) => new Set(namedBy(id).keys()),
    useOf: (id, used) => namedBy(id).get(used),
    reachedFrom(entry) {
      const start = exportOf(ENTRIES, entry);
      const reached = new Set(start ? [start] : []);
      for (const id of reached) for (const used of namedBy(id).keys()) reached.add(used);
      return reached;
    },
    find<Node extends ts.Node>(is: (node: ts.Node) => node is Node, id?: string) {
      const found: Found<Node>[] = [];
      const visit = (file: string, source: ts.SourceFile, node: ts.Node): void => {
        if (is(node)) {
          const [start, end] = [node.getStart(source), node.getEnd()];
          found.push({ file, line: lineOf(source, node), start, end, node });
        }
        ts.forEachChild(node, (child) => visit(file, source, child));
      };
      const only = id === undefined ? undefined : declarations.get(id);
      for (const [file, source] of sources) {
        if (id === undefined) visit(file, source, source);
        else if (only?.file === file) visit(file, source, only.node);
      }
      return found;
    },
  };
}

type Origin = { id: string } | { local: string } | { file: string; name: string };

const lineOf = (source: ts.SourceFile, node: ts.Node) =>
  source.getLineAndCharacterOfPosition(node.getStart(source)).line;

const namesOf = (name: ts.BindingName): ts.Identifier[] =>
  ts.isIdentifier(name)
    ? [name]
    : name.elements.flatMap((element) =>
        ts.isBindingElement(element) ? namesOf(element.name) : [],
      );

/** The `total` of `order.total`, of `{ total: 1 }` or of a parameter: it reads no variable. */
function isOnlyAName(node: ts.Identifier): boolean {
  const { parent } = node;
  if (ts.isPropertyAccessExpression(parent)) return parent.name === node;
  if (ts.isBindingElement(parent)) return parent.propertyName === node || parent.name === node;
  return (
    (ts.isPropertyAssignment(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isParameter(parent) ||
      ts.isVariableDeclaration(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isClassDeclaration(parent)) &&
    parent.name === node
  );
}

/** The file of `../orders/types`, seen from another one. */
function fileOf(
  sources: ReadonlyMap<string, unknown>,
  from: string,
  specifier: ts.Expression,
): string | undefined {
  if (!ts.isStringLiteral(specifier) || !specifier.text.startsWith('.')) return undefined;
  const parts = from.split('/').slice(0, -1);
  for (const part of specifier.text.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  const path = parts.join('/');
  return [`${path}.ts`, `${path}/index.ts`, path, path.replace(/\.js$/, '.ts')].find((file) =>
    sources.has(file),
  );
}

/** The same files with another text in the place of a piece. */
export const rewrite = (files: Files, { file, start, end }: Piece, text: string): Files => ({
  [file]: (files[file] ?? '').slice(0, start) + text + (files[file] ?? '').slice(end),
});
