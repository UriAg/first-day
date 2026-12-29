import { judgeWith } from './inside';
import type { LoadedModule, Surroundings } from './bench';
import type { Project } from '../project';

/** A small course for the tests of the judge: it loads a module and calls what it is told to. */
export interface FixtureRequest {
  project: Project;
  now?: string;
  calls?: { name: string; args?: unknown[] }[];
  /** Each call gets a module of its own. */
  apart?: boolean;
  tests?: boolean;
}

export interface FixtureAnswer {
  answers: unknown[];
  tests: { name: string; status: string; message?: string | undefined }[];
}

export const start = judgeWith<FixtureRequest, FixtureAnswer>(async (bench, request) => {
  const { project, now = '2027-01-18T13:00:00Z', calls = [], apart, tests } = request;
  const surroundings: Surroundings = { now, globals: { ping: () => 'pong' } };
  const answers: unknown[] = [];
  let loaded: LoadedModule | undefined;
  const cart = { lines: [1, 2] };
  for (const { name, args = [cart] } of calls) {
    bench.at(name);
    try {
      if (apart || !loaded) loaded = bench.load(project, 'src/a.ts', surroundings);
      answers.push(loaded[name]?.(...(args as never[])));
    } catch (error) {
      const { message, at } = bench.explain(error, project);
      answers.push({ message, at });
    }
  }
  const ran = tests ? await bench.runTests(project, surroundings) : undefined;
  return {
    answers,
    tests: (ran?.files ?? []).flatMap((file) =>
      file.tests.map(({ name, status, error }) => ({
        name: name.join(' '),
        status,
        message: error?.message,
      })),
    ),
  };
});
