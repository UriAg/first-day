import ts from 'typescript';
import type { ImportEdge } from '../graph';
import { hasFile, readFile, type Project } from '../project';
import type { CompiledModule } from '../runtime/protocol';
import { addedEscapes, findEscapes } from './escapes';
import { ENV_FILES, LIB_DIR, LIB_FILES, RUNTIME_FILES } from './libs';
import { COMPILER_OPTIONS } from './options';
import type { Compiled, Compiler, CheckResult, Diagnostic } from './types';

/** Where the project lives for the compiler, apart from its own files. */
const ROOT = '/project/';

const { options: OPTIONS } = ts.convertCompilerOptionsFromJson(COMPILER_OPTIONS, ROOT);

const isSource = (path: string) => path.endsWith('.ts');

/** The TypeScript compiler over files in memory. It keeps what it parsed, so checks after the first are fast. */
export function createCompiler(): Compiler {
  const parsed = new Map<string, { text: string; source: ts.SourceFile }>();
  const emitted = new Map<string, { text: string; module: Omit<CompiledModule, 'imports'> }>();
  let previous: ts.Program | undefined;
  let runtime: string | undefined;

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
    const old = Object.keys(baseline)
      .filter(isSource)
      .flatMap((path) => {
        const text = baseline[path] ?? '';
        const same = readFile(project, path) === text;
        const source = same
          ? parse(ROOT + path, text)
          : ts.createSourceFile(path, text, ts.ScriptTarget.ES2022, true);
        return findEscapes(path, source);
      });
    return {
      ok: diagnostics.length === 0,
      diagnostics,
      escapes: addedEscapes(
        old,
        files.flatMap(({ path, source }) => findEscapes(path, source)),
      ),
      graph: { modules: files.map(({ path }) => path), edges: importsOf(project) },
    };
  };

  const compile = (project: Project): Compiled => {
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
    runtime ??= bundleRuntime();
    return { project: Object.fromEntries(modules), runtime };
  };

  return {
    check: async (project, baseline) => check(project, baseline),
    compile: async (project) => compile(project),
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

/** One expression with the whole runtime in it: `main.ts`'s exports. */
function bundleRuntime(): string {
  const modules = Object.entries(RUNTIME_FILES).map(([path, text]) => {
    const name = path.split('/').at(-1)?.replace(/\.ts$/, '') ?? '';
    const { outputText } = ts.transpileModule(text, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        removeComments: true,
      },
    });
    return `${JSON.stringify(`./${name}`)}: function (require, exports) {${outputText}\n}`;
  });
  return `(function () {
const sources = {${modules.join(',\n')}};
const loaded = {};
const load = (name) => {
  if (!loaded[name]) sources[name](load, (loaded[name] = {}));
  return loaded[name];
};
return load('./main');
})()`;
}
