import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { MONDAY, normalNetwork } from '../checks/lumen.ts';
import type { CompilerError, Env, Files, Project } from '../checks/types.ts';

const here = dirname(fileURLToPath(import.meta.url));
const SUBSET = 'vitest-subset.d.ts';
const subset = readFileSync(join(here, SUBSET), 'utf8');

/** Plain strict mode: nothing about unused names, which would only bother a beginner. */
export const OPTIONS: ts.CompilerOptions = {
  strict: true,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ['lib.es2023.d.ts'],
  types: [],
  noEmit: true,
};

const parsed = new Map<string, ts.SourceFile>();
const parse = (name: string, text: string) => {
  const key = `${name}\n${text}`;
  const file = parsed.get(key) ?? ts.createSourceFile(name, text, ts.ScriptTarget.ES2022, true);
  parsed.set(key, file);
  return file;
};

function typeCheck(files: Files): CompilerError[] {
  const all: Files = { ...files, [SUBSET]: subset };
  const read = (name: string) =>
    all[name.replace(/^\//, '')] ?? (name.includes('/lib.') ? ts.sys.readFile(name) : undefined);
  const host: ts.CompilerHost = {
    fileExists: (name) => read(name) !== undefined,
    readFile: read,
    getSourceFile(name) {
      const text = read(name);
      return text === undefined ? undefined : parse(name, text);
    },
    getDefaultLibFileName: () => ts.getDefaultLibFilePath(OPTIONS),
    getDefaultLibLocation: () => dirname(ts.getDefaultLibFilePath(OPTIONS)),
    getCurrentDirectory: () => '/',
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    writeFile: () => undefined,
  };
  const roots = Object.keys(all).map((name) => `/${name}`);
  const program = ts.createProgram(roots, OPTIONS, host);
  return ts.getPreEmitDiagnostics(program).map((found) => ({
    file: found.file?.fileName.slice(1) ?? '',
    line: found.file ? found.file.getLineAndCharacterOfPosition(found.start ?? 0).line : 0,
    code: found.code,
    message: ts.flattenDiagnosticMessageText(found.messageText, '\n'),
  }));
}

const compiled = new Map<string, string>();
function toJavaScript(text: string): string {
  const js =
    compiled.get(text) ??
    ts.transpileModule(text, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
  compiled.set(text, js);
  return js;
}

function clockAt(now: string): DateConstructor {
  const fixed = new Date(now).getTime();
  return class extends Date {
    constructor(...args: [] | [number | string]) {
      super(...((args.length === 0 ? [fixed] : args) as [number]));
    }
    static override now() {
      return fixed;
    }
  } as unknown as DateConstructor;
}

type Module = Record<string, (...args: never[]) => unknown>;

function run(files: Files, entry: string, env: Partial<Env>): Module {
  const { now = MONDAY, network = normalNetwork } = env;
  const clock = clockAt(now);
  const loaded = new Map<string, Module>();
  const load = (path: string): Module => {
    const done = loaded.get(path);
    if (done) return done;
    const source = files[`${path}.ts`];
    if (source === undefined) throw new Error(`Cannot find module '${path}'`);
    const module = { exports: {} as Module };
    loaded.set(path, module.exports);
    const need = (name: string) => load(posix.join(posix.dirname(path), name));
    const body = new Function(
      'module',
      'exports',
      'require',
      'Date',
      'httpPost',
      toJavaScript(source),
    );
    body(module, module.exports, need, clock, network);
    return module.exports;
  };
  return load(entry);
}

export function createProject(files: Files): Project {
  let errors: CompilerError[] | undefined;
  return {
    files,
    get errors() {
      errors ??= typeCheck(files);
      return errors;
    },
    load: (path, env = {}) => run(files, path, env),
    with: (changes) => createProject({ ...files, ...changes }),
  };
}
