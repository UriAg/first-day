import { latestOnly, wait, type CheckOptions } from '../client';
import type { CheckResult } from '../compiler/types';
import type { Project } from '../project';
import { DEFAULT_TIME_LIMIT, START_LIMIT, type OpenSandbox, type Sandbox } from '../runner';
import type { JudgeNews, JudgeOrder } from './inside';

export type JudgeResult<Answer> =
  | { status: 'done'; answer: Answer }
  /** The code never came back (a loop), or it took the sandbox with it (no memory left). */
  | { status: 'timeout' | 'crashed'; at: string; reason?: string };

export interface Judge<Request, Answer> {
  /** Gets everything ready before it is needed: the first question will not wait for it. */
  load(): Promise<void>;
  /** The compiler alone, for what the player is typing. As in `ProjectClient`. */
  check(project: Project, options?: CheckOptions): Promise<CheckResult | null>;
  /**
   * Asks the course. Questions wait for each other. With a `replaces`, one that has not started
   * yet gives way to a later one with the same word, and resolves to null.
   */
  ask(request: Request, options?: { replaces?: string }): Promise<JudgeResult<Answer> | null>;
  dispose(): void;
}

export interface JudgeParts {
  sandbox: Sandbox;
  /** The code of the sandbox (see `vite-plugin.ts`). It is asked for once. */
  source: () => Promise<string>;
  /** Real ms the player's code may take between two places that the course names. */
  timeLimit?: number;
  debounceMs?: number;
}

interface Job {
  order: JudgeOrder;
  replaces: string | undefined;
  settle(result: JudgeResult<unknown> | null): void;
  reject(error: Error): void;
}

export function connectJudge<Request, Answer>({
  sandbox,
  source,
  timeLimit = DEFAULT_TIME_LIMIT,
  debounceMs = 150,
}: JudgeParts): Judge<Request, Answer> {
  let code: Promise<string> | undefined;
  let opened: { box: OpenSandbox; ready: Promise<void> } | undefined;
  let queue: Job[] = [];
  let current: { job: Job; at: string } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let nextId = 0;
  let disposed = false;
  const checks = latestOnly();

  const readCode = () => {
    code ??= source().catch((error: unknown) => {
      code = undefined; // the network may come back
      throw error;
    });
    return code;
  };

  const close = () => {
    clearTimeout(timer);
    opened?.box.kill();
    opened = undefined;
  };

  const finish = (settle: (job: Job) => void) => {
    clearTimeout(timer);
    const job = current?.job;
    current = undefined;
    if (job) settle(job);
    next();
  };

  /** Throws the sandbox away. Another one starts now, so that the next save does not wait. */
  const stop = (status: 'timeout' | 'crashed', reason?: string) => {
    const at = current?.at ?? '';
    close();
    if (current) open();
    finish((job) => {
      job.settle({ status, at, ...(reason === undefined ? {} : { reason }) });
    });
  };

  const limit = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      stop('timeout');
    }, ms);
  };

  const hear = (news: JudgeNews) => {
    if (!current) return;
    if (news.type === 'phase') {
      current.at = news.at;
      limit(news.whose === 'ours' ? START_LIMIT : timeLimit);
    } else if (news.type === 'answer' && news.id === current.job.order.id) {
      if (!news.clean) {
        close();
        open();
      }
      finish((job) => {
        job.settle({ status: 'done', answer: news.value });
      });
    } else if (news.type === 'failed' && news.id === current.job.order.id) {
      finish((job) => {
        job.reject(new Error(news.error));
      });
    }
  };

  const open = () => {
    if (opened) return opened;
    let box: OpenSandbox | undefined;
    let killed = false;
    const mine: OpenSandbox = {
      send: (text) => box?.send(text),
      kill() {
        killed = true;
        box?.kill();
      },
    };
    const ready = readCode().then(
      (runtime) =>
        new Promise<void>((resolve, reject) => {
          if (killed) return;
          const slow = setTimeout(() => {
            reject(new Error('The sandbox did not start'));
          }, START_LIMIT);
          const fail = (reason: string) => {
            clearTimeout(slow);
            reject(new Error(reason));
            if (opened?.box === mine) stop('crashed', reason);
          };
          box = sandbox.open(
            { runtime, input: '' },
            (text) => {
              if (killed) return;
              const news = JSON.parse(text) as JudgeNews;
              if (news.type === 'ready') {
                clearTimeout(slow);
                resolve();
              } else if (news.type === 'crash') fail(news.message);
              else hear(news);
            },
            fail,
          );
        }),
    );
    ready.catch(() => {
      if (opened?.box === mine) close(); // the next question starts another one
    });
    opened = { box: mine, ready };
    return opened;
  };

  const next = () => {
    if (current || disposed) return;
    const job = queue.shift();
    if (!job) return;
    current = { job, at: '' };
    const { box, ready } = open();
    ready.then(
      () => {
        if (current?.job !== job) return;
        limit(START_LIMIT);
        box.send(JSON.stringify(job.order));
      },
      (error: unknown) => {
        if (current?.job !== job) return;
        finish(({ reject }) => {
          reject(error as Error);
        });
      },
    );
  };

  const push = (order: JudgeOrder, replaces?: string) =>
    new Promise<JudgeResult<unknown> | null>((settle, reject) => {
      if (disposed) {
        reject(new Error('The project was closed'));
        return;
      }
      if (replaces !== undefined) {
        for (const job of queue) if (job.replaces === replaces) job.settle(null);
        queue = queue.filter((job) => job.replaces !== replaces);
      }
      queue.push({ order, replaces, settle, reject });
      next();
    });

  const check = async (project: Project, baseline?: Project): Promise<CheckResult> => {
    const result = await push({
      id: nextId++,
      kind: 'check',
      project,
      ...(baseline ? { baseline } : {}),
    });
    if (result?.status !== 'done') throw new Error(`The compiler stopped: ${result?.status}`);
    return result.answer as CheckResult;
  };

  return {
    load: () => open().ready,
    check: (project, options = {}) =>
      checks.run(async (signal) => {
        await wait(options.debounceMs ?? debounceMs, signal);
        return check(project, options.baseline);
      }),
    ask: async (request, { replaces } = {}) =>
      (await push({ id: nextId++, kind: 'ask', request }, replaces)) as JudgeResult<Answer> | null,
    dispose() {
      disposed = true;
      checks.cancel();
      const left = [...(current ? [current.job] : []), ...queue];
      queue = [];
      current = undefined;
      close();
      for (const { settle } of left) settle(null);
    },
  };
}
