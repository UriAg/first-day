import { createSyncCompiler } from '../compiler/compile';
import { addedEscapes } from '../compiler/escapes';
import type { OutsideUse } from '../compiler/outside';
import type { CheckResult, TypeEscape } from '../compiler/types';
import type { ImportGraph } from '../graph';
import { readFile, type Project } from '../project';
import { createRecorder, type RunResult } from '../runner';
import { Modules } from '../runtime/modules';
import { createRuntime } from '../runtime/main';
import type { CompiledProject, Host, RunError, RunEvent } from '../runtime/protocol';
import { put } from '../runtime/realm';
import { keepPristine } from './pristine';

/** What surrounds the code in a run. */
export interface Surroundings {
  /** The moment every `new Date()` returns, in ms or ISO. */
  now: number | string;
  /** What the platform of the project gives, by its global name. */
  globals?: Readonly<Record<string, unknown>>;
}

export interface TestSurroundings extends Surroundings {
  /** Default: every `*.test.ts`. */
  files?: string[];
  /** After each test. If it throws, the test fails. */
  afterEach?: () => void;
}

export type LoadedModule = Record<string, (...args: never[]) => unknown>;

/**
 * What a course has at hand to judge a project. It all happens in one place, so it answers at
 * once: only the tests, which may wait, return a promise.
 */
export interface Bench {
  check(project: Project, baseline?: Project): CheckResult;
  graph(project: Project): ImportGraph;
  /** Where the code reaches for the clock or for one of these globals. */
  outsideUses(project: Project, globals: readonly string[]): OutsideUse[];
  /**
   * Loads a module and what it imports, new every time. Its functions see their own surroundings
   * whenever they are called, and copies of their arguments: what the code changes in them stays
   * changed for this load, and for no other.
   */
  load(project: Project, path: string, surroundings: Surroundings): LoadedModule;
  runTests(project: Project, surroundings: TestSurroundings): Promise<RunResult>;
  /** What went wrong, and in which line of the project. */
  explain(error: unknown, project: Project): RunError;
  /**
   * Says what comes next. The time limit starts again, and if the code never comes back, this is
   * where it was. It also undoes what the code before did to the language.
   */
  at(what: string): void;
}

/** What the outside hears while the bench works. `ours`: compiling, which is no fault of the code. */
export type Phase = { type: 'phase'; whose: 'ours' | 'code'; at: string };

export function createBench(host: Host, tell: (phase: Phase) => void) {
  const compiler = createSyncCompiler();
  let listener: ((event: RunEvent) => void) | undefined;
  const runtime = createRuntime(host, (event) => listener?.(event));
  const pristine = keepPristine(globalThis);
  const known = createMemory<Known>(KEPT_PROJECTS, () => ({}));
  let active: Surroundings | undefined;
  let place = '';
  let clean = true;

  const compiling = <T>(job: () => T): T => {
    if (!pristine.restore()) clean = false;
    active = undefined;
    tell({ type: 'phase', whose: 'ours', at: place });
    const result = job();
    tell({ type: 'phase', whose: 'code', at: place });
    return result;
  };
  const emit = (project: Project): CompiledProject =>
    (known(project).emitted ??= compiling(() => compiler.emit(project)));
  const check = (project: Project): CheckResult =>
    (known(project).checked ??= compiling(() => compiler.check(project)));
  const escapesOf = (project: Project): TypeEscape[] =>
    (known(project).escapes ??= compiling(() => compiler.escapes(project)));
  const at = (what: string) => {
    place = what;
    if (!pristine.restore()) clean = false;
    active = undefined;
    tell({ type: 'phase', whose: 'code', at: place });
  };
  const surround = (project: CompiledProject, surroundings: Surroundings) => {
    if (active === surroundings) return;
    for (const name of Object.keys(active?.globals ?? {})) Reflect.deleteProperty(globalThis, name);
    active = surroundings;
    runtime.use(project, new Date(surroundings.now).getTime());
    for (const [name, value] of Object.entries(surroundings.globals ?? {})) {
      put(globalThis, name, value);
    }
  };

  const bench: Bench = {
    at,
    check(project, baseline) {
      const result = check(project);
      if (!baseline) return result;
      return { ...result, escapes: addedEscapes(escapesOf(baseline), result.escapes) };
    },
    graph: (project) => (known(project).graph ??= compiling(() => compiler.graph(project))),
    outsideUses: (project, globals) => compiling(() => compiler.outsideUses(project, globals)),
    explain: (error, project) => runtime.fail(error, emit(project)),
    load(project, path, given) {
      const compiled = emit(project);
      const surroundings = { ...given }; // one of its own: two loads never share a clock
      surround(compiled, surroundings);
      const loaded = new Modules(compiled, {}).load(path);
      const copy = copier();
      const functions = Object.entries(loaded).map(([name, value]) => [
        name,
        typeof value === 'function'
          ? (...args: unknown[]) => {
              surround(compiled, surroundings);
              return (value as (...a: unknown[]) => unknown)(...args.map(copy));
            }
          : value,
      ]);
      return Object.fromEntries(functions) as LoadedModule;
    },
    async runTests(project, given) {
      const compiled = emit(project);
      const files = given.files ?? testFiles(project);
      const recorder = createRecorder({ kind: 'tests' });
      const before = place;
      listener = (event) => {
        if (event.type === 'test-start') {
          tell({ type: 'phase', whose: 'code', at: [event.file, ...event.name].join(' > ') });
        }
        recorder.add(event);
      };
      try {
        for (const file of files) {
          at(file);
          surround(compiled, { ...given });
          await runtime.runTestFile(file, given.afterEach);
        }
        await runtime.settleRejections();
      } finally {
        listener = undefined;
        at(before);
      }
      return recorder.result('done');
    },
  };

  return {
    bench,
    /** Puts the language back. False when this place cannot be used again. */
    finish(): boolean {
      if (!pristine.restore()) clean = false;
      active = undefined;
      return clean;
    },
  };
}

export const testFiles = (project: Project): string[] =>
  Object.keys(project)
    .filter((path) => path.endsWith('.test.ts') && readFile(project, path) !== undefined)
    .sort();

/** A few variants of one project, over and over: the player's, the one before, a planted type. */
const KEPT_PROJECTS = 12;

interface Known {
  emitted?: CompiledProject;
  checked?: CheckResult;
  graph?: ImportGraph;
  escapes?: TypeEscape[];
}

/** Remembers something about the last projects seen. Two with the same files are the same one. */
function createMemory<Value>(size: number, create: () => Value) {
  const keys = new WeakMap<Project, string>();
  const values = new Map<string, Value>();
  return (project: Project): Value => {
    const key = keys.get(project) ?? JSON.stringify(project);
    keys.set(project, key);
    const value = values.get(key) ?? create();
    values.delete(key);
    values.set(key, value);
    for (const old of values.keys()) {
      if (values.size <= size) break;
      values.delete(old);
    }
    return value;
  };
}

/** Copies plain data. The same object gives the same copy, so what is shared stays shared. */
function copier() {
  const copies = new WeakMap<object, unknown>();
  const copy = (value: unknown): unknown => {
    if (typeof value !== 'object' || value === null) return value;
    const known = copies.get(value);
    if (known) return known;
    if (value instanceof Date) {
      const date = new Date(value.getTime());
      copies.set(value, date);
      return date;
    }
    if (Array.isArray(value)) {
      const list: unknown[] = [];
      copies.set(value, list);
      for (const item of value) list.push(copy(item));
      return list;
    }
    if (Object.getPrototypeOf(value) !== Object.prototype) return value;
    const object: Record<string, unknown> = {};
    copies.set(value, object);
    for (const [key, item] of Object.entries(value)) object[key] = copy(item);
    return object;
  };
  return copy;
}
