import type { Project } from '../project';
import type { Host } from '../runtime/protocol';
import { createBench, type Bench, type Phase } from './bench';

/** What a course does with a project. It runs inside the sandbox; both sides travel as JSON. */
export type JudgeCourse<Request, Answer> = (
  bench: Bench,
  request: Request,
) => Answer | Promise<Answer>;

/** What goes in. Everything travels as JSON text. */
export type JudgeOrder =
  | { id: number; kind: 'check'; project: Project; baseline?: Project }
  | { id: number; kind: 'ask'; request: unknown };

/** What comes out. */
export type JudgeNews =
  | { type: 'ready' }
  | Phase
  /** `clean`: the sandbox can be used again. */
  | { type: 'answer'; id: number; value: unknown; clean: boolean }
  /** The course itself failed: a bug of ours. */
  | { type: 'failed'; id: number; error: string }
  | { type: 'crash'; message: string };

/** The `start` that a course's entry for the sandbox exports. */
export function judgeWith<Request, Answer>(course: JudgeCourse<Request, Answer>) {
  return async function start(host: Host): Promise<void> {
    const { stringify, parse } = JSON;
    const tell = (news: JudgeNews) => {
      host.post(stringify(news));
    };
    const { bench, finish } = createBench(host, tell);
    // One at a time: whoever asks waits for the answer before the next one.
    host.onMessage((text) => {
      const order = parse(text) as JudgeOrder;
      const answer = async () => {
        const value =
          order.kind === 'check'
            ? bench.check(order.project, order.baseline)
            : await course(bench, order.request as Request);
        const clean = finish();
        tell({ type: 'answer', id: order.id, value, clean });
      };
      answer().catch((error: unknown) => {
        finish();
        const { stack = '' } = error instanceof Error ? error : {};
        tell({ type: 'failed', id: order.id, error: `${String(error)}\n${stack}` });
      });
    });
    bench.check({}); // the first check reads the types of the language, which is most of the wait
    finish();
    tell({ type: 'ready' });
  };
}
