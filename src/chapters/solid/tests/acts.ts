/** For the tests of each act: the judge, and how to reach the start of a mission. */
import { afterAll, expect, vi } from 'vitest';
import { createNodeJudge } from '../../../simulators/typescript/node';
import { allActs, judgeSource, solidContent, type JudgeRequest, type Judgement } from '..';
import { playChapter } from './harness';
import { STATES } from './reference';

// The first save of a file brings the compiler, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

const judge = createNodeJudge<JudgeRequest, Judgement>(judgeSource);
afterAll(() => {
  judge.dispose();
});

export type Play = ReturnType<typeof playChapter>;

/** Every act there is, offered or not. `act`: 0, the Prologue. */
export const playFrom = (act = 0): Play =>
  playChapter(allActs, { judge, act, reviewers: solidContent.desks });

export const stateOf = (id: string) => {
  const found = STATES[id];
  if (!found) throw new Error(id);
  return found;
};

/** Writes a solution of `reference/solid` as a player would, its failing test first if it has one. */
export async function write(play: Play, id: string): Promise<string[]> {
  const { red, files } = stateOf(id);
  const said: string[] = [];
  if (red) {
    play.bring(red);
    said.push(...(await play.save()));
  }
  play.bring(files);
  return [...said, ...(await play.save())];
}

/** What a mission says of a solution, when it is the player's first try. */
export async function verdict(start: () => Promise<Play>, id: string) {
  const play = await start();
  const { mission } = play;
  // The mission begins from the code that the solution changes.
  expect(play.world.files, `${id} starts from other code`).toEqual(stateOf(id).before);
  const said = await write(play, id);
  return { said, closed: play.mission !== mission, play };
}

export type Said = readonly [name: string, says: RegExp, from?: string];

/** Each solution closes its mission as the player's first try, and what is said first. */
export async function closes(
  start: (from: string) => () => Promise<Play>,
  step: string,
  cases: readonly Said[],
) {
  for (const [name, says, from = ''] of cases) {
    const { said, closed } = await verdict(start(from), `${step}/${name}`);
    expect.soft(said[0], name).toMatch(says);
    expect.soft(closed, name).toBe(true);
  }
}

/** Each one gets this line, no other one, and the mission goes on. */
export async function getsOnly(
  start: (from: string) => () => Promise<Play>,
  step: string,
  cases: readonly Said[],
) {
  for (const [name, says, from = ''] of cases) {
    const { said, closed } = await verdict(start(from), `${step}/${name}`);
    expect.soft(said, name).toEqual([expect.stringMatching(says)]);
    expect.soft(closed, name).toBe(false);
  }
}

/** Asks for every hint of the mission, and gives the last one. */
export function lastHint(play: Play): string {
  play.hint();
  play.hint();
  return play.hint()[2] ?? '';
}

/** The button of the last hint. */
export async function applyTeam(play: Play): Promise<string[]> {
  const { solution } = solidContent.desks[play.mission ?? ''] ?? {};
  const team = typeof solution === 'function' ? solution(play.world) : solution;
  if (!team) throw new Error(`${play.mission} has no solution`);
  if (team.redFirst) await play.red(team.id);
  return play.solution(team.id);
}

/** Opens a pull request, predicts, decides and sees what came of it. */
export function decide(
  play: Play,
  id: string,
  [question, option]: readonly [string, string],
  decision: 'merged' | 'closed',
): string[] {
  play.openPullRequest(id);
  play.answer(question, option);
  play.decide(id, decision);
  return play.compare(id);
}

/** Every place that a hint opens has its text in the code that the mission begins with. */
export function expectPlaces(play: Play) {
  const { places = [] } = solidContent.desks[play.mission ?? ''] ?? {};
  for (const { file, find = '' } of typeof places === 'function' ? places(play.world) : places)
    expect.soft(play.world.files[file], `${play.mission}: ${file}`).toContain(find);
}
