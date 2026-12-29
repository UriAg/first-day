import { afterAll, expect, it } from 'vitest';
import { createNodeJudge } from '../../../simulators/typescript/node';
import { judgeSource, type JudgeRequest, type Judgement } from '../judge';
import { ALL_CASES, capturedReport, idOf, reportOf, requestFor } from './reference';

const judge = createNodeJudge<JudgeRequest, Judgement>(judgeSource);
afterAll(() => {
  judge.dispose();
});

it('gives every solution the verdict, the failed checks and the reasons of the capture', async () => {
  expect(ALL_CASES).toHaveLength(142);
  for (const info of ALL_CASES) {
    const result = await judge.ask(requestFor(info));
    if (result?.status !== 'done') throw new Error(`${idOf(info)}: ${JSON.stringify(result)}`);
    expect.soft(reportOf(info, result.answer), idOf(info)).toBe(capturedReport(info));
  }
}, 180_000);
