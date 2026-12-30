/** For the tests of Act 1: how to reach the start of each mission, played for real. */
import { expect } from 'vitest';
import { playFrom, stateOf, type Play } from './acts';
import { ALL_CASES, idOf } from './reference';

export const WHY: Readonly<Record<string, string>> = { 'M1.1': 'two-files', 'M1.2': 'two-owners' };
export const WELCOME = 'https://wiki.lumen.example/api/bienvenida';

export const last = (play: Play) => play.pull?.reviews.at(-1);
export const bring = (play: Play, id: string) => play.bring(stateOf(id).files);

export function atM11(): Play {
  const play = playFrom();
  play.emit(
    { type: 'chat.caughtUp' },
    { type: 'wiki.opened', url: WELCOME },
    { type: 'app.opened', app: 'proyecto' },
  );
  expect(play.mission).toBe('P.2');
  play.answer('p-ready', 'yes');
  expect(play.mission).toBe('M1.1');
  return play;
}

/** Sends that version, answers what she asks, and merges it. What is said once it is deployed. */
export async function ship(play: Play, id: string): Promise<string[]> {
  const mission = play.mission ?? '';
  bring(play, id);
  await play.publish(`api: ${mission}`);
  if (last(play)?.kind === 'question') play.answerReview(WHY[mission] ?? '');
  expect(last(play)?.kind, id).toBe('approved');
  return play.merge();
}

/** The start of the mission of a step, with the code that the solution changes, played for real. */
const starts = new Map<string, Promise<string>>();
function startOf(from: string): Promise<string> {
  const known = starts.get(from);
  if (known) return known;
  const start = (async () => {
    if (from === 'act1') {
      const play = atM11();
      play.local();
      return play.keep();
    }
    const play = playFrom();
    play.goBack(await startOf(ALL_CASES.find((info) => idOf(info) === from)?.from ?? ''));
    await ship(play, from);
    return play.keep();
  })();
  starts.set(from, start);
  return start;
}
export async function playOn(from: string): Promise<Play> {
  const play = playFrom();
  play.goBack(await startOf(from));
  return play;
}
