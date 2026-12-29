import type { Project } from '../project';
import type { CheckResult, Compiled, Compiler } from './types';

export interface CompilerRequest {
  id: number;
  method: 'check' | 'compile';
  project: Project;
  baseline?: Project;
}

export type CompilerResponse =
  { id: number; value: CheckResult | Compiled } | { id: number; error: string };

interface Waiting {
  resolve: (value: never) => void;
  reject: (error: Error) => void;
}

/** The compiler in its own worker. Its chunk (compiler and type files) loads with the first use. */
export function createWorkerCompiler(): Compiler & { dispose(): void } {
  let worker: Worker | undefined;
  let nextId = 0;
  const waiting = new Map<number, Waiting>();

  const drop = (reason: string) => {
    worker?.terminate();
    worker = undefined;
    for (const { reject } of waiting.values()) reject(new Error(reason));
    waiting.clear();
  };

  const open = (): Worker => {
    if (worker) return worker;
    const opened = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    opened.onmessage = ({ data }: MessageEvent<CompilerResponse>) => {
      const request = waiting.get(data.id);
      waiting.delete(data.id);
      if ('error' in data) request?.reject(new Error(data.error));
      else request?.resolve(data.value as never);
    };
    // The chunk could not be downloaded, or the compiler broke: the next request starts another.
    opened.onerror = (event) => {
      drop(`The compiler could not run: ${event.message || 'its file did not load'}`);
    };
    worker = opened;
    return opened;
  };

  const ask = <T>(request: Omit<CompilerRequest, 'id'>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve: resolve as Waiting['resolve'], reject });
      open().postMessage({ ...request, id } satisfies CompilerRequest);
    });

  return {
    check: (project, baseline) =>
      ask({ method: 'check', project, ...(baseline ? { baseline } : {}) }),
    compile: (project) => ask({ method: 'compile', project }),
    dispose: () => {
      drop('The project was closed');
    },
  };
}
