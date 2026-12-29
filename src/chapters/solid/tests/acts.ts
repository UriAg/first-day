/** For the tests of each act: the judge, and how to reach the start of a mission. */
import { afterAll, expect } from 'vitest';
import { createNodeJudge } from '../../../simulators/typescript/node';
import { judgeSource, solidChapter, type JudgeRequest, type Judgement } from '..';
import { playChapter } from './harness';
import { STATES } from './reference';

const judge = createNodeJudge<JudgeRequest, Judgement>(judgeSource);
afterAll(() => {
  judge.dispose();
});

export type Play = ReturnType<typeof playChapter>;

/** The course from an act: 0, the Prologue. */
export const playFrom = (act = 0): Play => playChapter(solidChapter, { judge, act });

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
