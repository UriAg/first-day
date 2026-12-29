import ts from 'typescript';
import type { ImportEdge, ImportGraph } from '../graph';
import { hasFile, readFile, type Project } from '../project';
import type { CompiledModule, CompiledProject } from '../runtime/protocol';
import { addedEscapes, findEscapes } from './escapes';
import { ENV_FILES, LIB_DIR, LIB_FILES } from './libs';
import { COMPILER_OPTIONS } from './options';
import { findOutsideUses, type OutsideUse } from './outside';
import { bundleRuntime } from './runtime-text';
import type { Compiler, CheckResult, Diagnostic, TypeEscape } from './types';

/** Where the project lives for the compiler, apart from its own files. */
const ROOT = '/project/';

const { options: OPTIONS } = ts.convertCompilerOptionsFromJson(COMPILER_OPTIONS, ROOT);

const isSource = (path: string) => path.endsWith('.ts');

/** What the compiler does, at once: for whoever already is in a thread that may wait. */
export interface SyncCompiler {
  check(project: Project, baseline?: Project): CheckResult;
  /** The project as JavaScript, file by file. */
  emit(project: Project): CompiledProject;
  graph(project: Project): ImportGraph;
  /** Every `any`, `as` and `@ts-ignore`. */
  escapes(project: Project): TypeEscape[];
  /** Where the code reads the clock or one of these globals. */
  outsideUses(project: Project, globals: readonly string[]): OutsideUse[];
}

/** The TypeScript compiler over files in memory. It keeps what it parsed, so checks after the first are fast. */
export function createSyncCompiler(): SyncCompiler {
  const parsed = new Map<string, { text: string; source: ts.SourceFile }>();
  const emitted = new Map<string, { text: string; module: Omit<CompiledModule, 'imports'> }>();
  let previous: ts.Program | undefined;

  const parse = (path: string, text: string): ts.SourceFile => {
    const known = parsed.get(path);
    if (known?.text === text) return known.source;
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true);
    parsed.set(path, { text, source });
    return source;
  };

  const forget = (project: Project) => {
    for (const cache of [parsed, emitted]) {
      for (const path of cache.keys()) {
        if (path.startsWith(ROOT) && !hasFile(project, path.slice(ROOT.length))) cache.delete(path);
      }
    }
  };

  const textOf = (project: Project, path: string): string | undefined =>
    path.startsWith(ROOT)
      ? readFile(project, path.slice(ROOT.length))
      : (LIB_FILES[path] ?? ENV_FILES[path]);

  const createHost = (project: Project): ts.CompilerHost => ({
    getSourceFile: (path) => {
      const text = textOf(project, path);
      return text === undefined ? undefined : parse(path, text);
    },
    getDefaultLibFileName: () => `${LIB_DIR}/lib.es2022.d.ts`,
    getDefaultLibLocation: () => LIB_DIR,
    writeFile: () => undefined,
    getCurrentDirectory: () => ROOT,
    getCanonicalFileName: (path) => path,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (path) => textOf(project, path) !== undefined,
    readFile: (path) => textOf(project, path),
  });

  const sources = (project: Project) =>
    Object.keys(project)
      .filter(isSource)
      .sort()
      .map((path) => ({ path, source: parse(ROOT + path, project[path] ?? '') }));

  const importsOf = (project: Project): ImportEdge[] => {
    const host = createHost(project);
    return sources(project).flatMap(({ path, source }) =>
      readImports(source).map((found) => {
        const target = ts.resolveModuleName(found.specifier, ROOT + path, OPTIONS, host)
          .resolvedModule?.resolvedFileName;
        const to = target?.startsWith(ROOT) ? target.slice(ROOT.length) : null;
        return { from: path, to, ...found };
      }),
    );
  };

  const graph = (project: Project): ImportGraph => ({
    modules: sources(project).map(({ path }) => path),
    edges: importsOf(project),
  });

  /** Apart from the files kept in memory: it is asked for the project as it was. */
  const escapes = (project: Project): TypeEscape[] =>
    Object.keys(project)
      .filter(isSource)
      .flatMap((path) => {
        const text = project[path] ?? '';
        const known = parsed.get(ROOT + path);
        const source =
          known?.text === text
            ? known.source
            : ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true);
        return findEscapes(path, source);
      });

  const check = (project: Project, baseline: Project = {}): CheckResult => {
    forget(project);
    const files = sources(project);
    const program = ts.createProgram({
      rootNames: [...Object.keys(ENV_FILES), ...files.map(({ path }) => ROOT + path)],
      options: OPTIONS,
      host: createHost(project),
      ...(previous ? { oldProgram: previous } : {}),
    });
    previous = program;
    const diagnostics = ts
      .getPreEmitDiagnostics(program)
      .filter((found) => found.category === ts.DiagnosticCategory.Error)
      .map(toDiagnostic);
    return {
      ok: diagnostics.length === 0,
      diagnostics,
      escapes: addedEscapes(
        escapes(baseline),
        files.flatMap(({ path, source }) => findEscapes(path, source)),
      ),
      graph: graph(project),
    };
  };

  const emitAll = (project: Project): CompiledProject => {
    forget(project);
    const edges = importsOf(project);
    const modules = Object.keys(project)
      .filter((path) => isSource(path) && !path.endsWith('.d.ts'))
      .map((path): [string, CompiledModule] => {
        const text = project[path] ?? '';
        const known = emitted.get(ROOT + path);
        const module = known?.text === text ? known.module : emit(path, text);
        emitted.set(ROOT + path, { text, module });
        const imports = edges
          .filter((edge) => edge.from === path)
          .map((edge) => [edge.specifier, edge.to]);
        return [path, { ...module, imports: Object.fromEntries(imports) }];
      });
    return Object.fromEntries(modules);
  };

  return {
    check,
    emit: emitAll,
    graph,
    escapes,
    outsideUses: (project, globals) =>
      sources(project).flatMap(({ path, source }) => findOutsideUses(path, source, globals)),
  };
}

export function createCompiler(): Compiler {
  const compiler = createSyncCompiler();
  let runtime: string | undefined;
  return {
    check: async (project, baseline) => compiler.check(project, baseline),
    compile: async (project) => {
      runtime ??= bundleRuntime();
      return { project: compiler.emit(project), runtime };
    },
  };
}

/** Each file on its own, without types, as Vitest does. */
function emit(path: string, text: string): Omit<CompiledModule, 'imports'> {
  const output = ts.transpileModule(text, {
    fileName: path,
    reportDiagnostics: true,
    compilerOptions: {
      ...OPTIONS,
      noEmit: false,
      module: ts.ModuleKind.CommonJS,
      sourceMap: true,
      allowImportingTsExtensions: false,
    },
  });
  const map = JSON.parse(output.sourceMapText ?? '{"mappings":""}') as { mappings: string };
  const [error] = (output.diagnostics ?? [])
    .filter((found) => found.category === ts.DiagnosticCategory.Error)
    .map(toDiagnostic);
  return {
    code: output.outputText.replace(/\n\/\/# sourceMappingURL=.*\s*$/, ''),
    mappings: map.mappings,
    ...(error
      ? { syntaxError: { message: error.message, line: error.line, column: error.column } }
      : {}),
  };
}

function toDiagnostic(found: ts.Diagnostic): Diagnostic {
  const message = ts.flattenDiagnosticMessageText(found.messageText, '\n').replaceAll(ROOT, '');
  const start = found.start ?? 0;
  const from = found.file?.getLineAndCharacterOfPosition(start) ?? { line: 0, character: 0 };
  const to = found.file?.getLineAndCharacterOfPosition(start + (found.length ?? 0)) ?? from;
  return {
    ...(found.file ? { file: found.file.fileName.replace(ROOT, '') } : {}),
    line: from.line + 1,
    column: from.character + 1,
    endLine: to.line + 1,
    endColumn: to.character + 1,
    code: found.code,
    message,
  };
}

function readImports(source: ts.SourceFile): Omit<ImportEdge, 'from' | 'to'>[] {
  const found: Omit<ImportEdge, 'from' | 'to'>[] = [];
  const add = (node: ts.Node, name: ts.Node, kind: ImportEdge['kind'], typeOnly: boolean) => {
    if (!ts.isStringLiteralLike(name)) return;
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    found.push({ specifier: name.text, line, kind, typeOnly });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      add(node, node.moduleSpecifier, 'import', importsOnlyTypes(node.importClause));
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const names =
        node.exportClause && ts.isNamedExports(node.exportClause)
          ? node.exportClause.elements
          : undefined;
      const onlyTypes =
        node.isTypeOnly || (!!names?.length && names.every((name) => name.isTypeOnly));
      add(node, node.moduleSpecifier, 'export', onlyTypes);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [name] = node.arguments;
      if (name) add(node, name, 'dynamic', false);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node, node.argument.literal, 'import', true);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function importsOnlyTypes(clause: ts.ImportClause | undefined): boolean {
  if (!clause) return false;
  if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return true;
  const names = clause.namedBindings;
  return (
    !clause.name &&
    !!names &&
    ts.isNamedImports(names) &&
    names.elements.length > 0 &&
    names.elements.every((name) => name.isTypeOnly)
  );
}
