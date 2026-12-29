import { PlacedError } from './errors';
import type { CompiledProject } from './protocol';

type Exports = Record<string, unknown>;

interface Loaded {
  exports: Exports;
  failure?: { error: unknown };
}

/** Loads the project's modules once each, as Vitest does: a cycle sees `undefined` until it ends. */
export class Modules {
  private readonly loaded = new Map<string, Loaded>();

  constructor(
    private readonly project: CompiledProject,
    private readonly builtins: Record<string, Exports>,
  ) {}

  load(path: string): Exports {
    const known = this.loaded.get(path);
    if (known) {
      if (known.failure) throw known.failure.error;
      return known.exports;
    }
    const compiled = Object.hasOwn(this.project, path) ? this.project[path] : undefined;
    if (!compiled) throw new Error(`Cannot find module '${path}'`);
    const module: Loaded = { exports: {} };
    this.loaded.set(path, module);
    try {
      if (compiled.syntaxError) {
        const { message, line, column } = compiled.syntaxError;
        throw new PlacedError(
          `Transform failed with 1 error:\n\n${path}:${line}:${column}: ${message}`,
          { file: path, line, column },
        );
      }
      // Same first line as the emitted code, so that the source map still fits.
      const evaluate = (0, eval)(
        `(function (require, exports, module) {${compiled.code}\n})\n//# sourceURL=${path}`,
      ) as (require: (name: string) => Exports, exports: Exports, module: Loaded) => void;
      evaluate((specifier) => this.require(specifier, path), module.exports, module);
    } catch (error) {
      module.failure = { error };
      throw error;
    }
    return module.exports;
  }

  private require(specifier: string, from: string): Exports {
    const builtin = Object.hasOwn(this.builtins, specifier) ? this.builtins[specifier] : undefined;
    if (builtin) return builtin;
    const imports = this.project[from]?.imports ?? {};
    const target = Object.hasOwn(imports, specifier) ? imports[specifier] : null;
    if (!target) throw new Error(`Cannot find module '${specifier}' imported from ${from}`);
    return this.load(target);
  }
}
