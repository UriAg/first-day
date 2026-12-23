/**
 * Engine capabilities added for Act 8 v0.15 (chapters/docker/script.md, section 7, "Added in
 * v0.15"): a question whose asking line depends on the moment (`asking`: the end of a reply and
 * the question in one message), a buried question found again at the end of a longer line, and
 * hints by stage whose ladder starts over when the stage changes (`hintStage`).
 */
import { describe, expect, it } from 'vitest';
import { inChannel } from './channel';
import { happened } from './conditions';
import {
  answer,
  createEngine,
  observe,
  pendingQuestion,
  requestHint,
  moreHints,
  shownHints,
  type EngineState,
} from './engine';
import type { Chapter, ChatMessage, Mission } from './types';

interface Box {
  value: number;
}
type BoxEvent = { type: 'typed'; line: string };

const lu = (text: string): ChatMessage => ({ from: 'lu', text });
const typed = (line: string): BoxEvent => ({ type: 'typed', line });
const typedThat = (line: string) =>
  happened<Box, BoxEvent>((e) => e.type === 'typed' && e.line === line, 'act');

const mission: Mission<Box, BoxEvent> = {
  id: 'S',
  title: 'Etapas',
  type: 'answer',
  trigger: [lu('arrancamos')],
  goal: 'contestar',
  questions: [
    {
      id: 'q-first',
      ask: [lu('¿qué viste?')],
      options: [{ id: 'ok', text: 'algo', correct: true, reply: [] }],
    },
    {
      id: 'q-second',
      // The previous reply and the question in one message, by what the user saw.
      ask: [lu('¿de cuál es?')],
      asking: (ctx) => [
        lu(
          ctx.events.some((e) => e.line === 'log')
            ? 'Es un log. ¿de cuál es?'
            : 'Es una carpeta. ¿de cuál es?',
        ),
      ],
      gate: typedThat('ps'),
      options: [{ id: 'api', text: 'la API', correct: true, reply: [lu('sí')] }],
    },
  ],
  hints: [
    (ctx) => (ctx.events.some((e) => e.line === 'stage-b') ? 'b1' : 'a1'),
    (ctx) => (ctx.events.some((e) => e.line === 'stage-b') ? 'b2' : 'a2'),
  ],
  hintStage: (ctx) => (ctx.events.some((e) => e.line === 'stage-b') ? 'b' : 'a'),
  closing: [lu('listo')],
};

const chapterWith = (m: Mission<Box, BoxEvent>): Chapter<Box, BoxEvent> => ({
  slug: 'box',
  title: 'Box',
  acts: [
    {
      id: 'act',
      title: 'Acto',
      initialState: () => ({ value: 0 }),
      transition: [],
      missions: [m],
      closing: [],
      estimatedMinutes: 1,
    },
  ],
});
const chapter = chapterWith(mission);
const box = { value: 0 };

const said = (s: EngineState<Box, BoxEvent>) =>
  s.transcript.flatMap((e) => (e.kind === 'message' ? [e.text] : []));

describe('asking: the line said depends on the moment', () => {
  it('a question asked at once says its `asking`, read when it is asked', () => {
    let s = observe(chapter, createEngine(chapter), box, [typed('log')]);
    s = answer(chapter, s, box, 'q-first', 'ok');
    expect(said(s).at(-1)).toBe('Es un log. ¿de cuál es?');
    const other = answer(chapter, createEngine(chapter), box, 'q-first', 'ok');
    expect(said(other).at(-1)).toBe('Es una carpeta. ¿de cuál es?');
  });

  it('in a channel, the asking line goes to the channel too', () => {
    const team = chapterWith(inChannel('devs', mission));
    const s = answer(team, createEngine(team), box, 'q-first', 'ok');
    const last = s.transcript.at(-1);
    expect(last).toMatchObject({
      kind: 'message',
      to: 'devs',
      text: 'Es una carpeta. ¿de cuál es?',
    });
  });

  it('a buried question is found at the end of its asking line: not repeated while in view', () => {
    let s = answer(chapter, createEngine(chapter), box, 'q-first', 'ok');
    s = observe(chapter, s, box, [typed('x')]);
    s = observe(chapter, s, box, [typed('ps')]);
    expect(pendingQuestion(chapter, s, box)?.open).toBe(true);
    expect(said(s).filter((t) => t.endsWith('¿de cuál es?'))).toHaveLength(1);
  });
});

describe('hintStage: the ladder starts over at each stage', () => {
  it('hints given in one stage are not carried to the next', () => {
    let s = requestHint(chapter, requestHint(chapter, createEngine(chapter)));
    expect(shownHints(chapter, s, box)).toEqual(['a1', 'a2']);
    s = observe(chapter, s, box, [typed('stage-b')]);
    expect(shownHints(chapter, s, box)).toEqual([]);
    s = requestHint(chapter, s);
    expect(shownHints(chapter, s, box)).toEqual(['b1']);
    // The same stage again does not reset it.
    s = observe(chapter, s, box, [typed('stage-b')]);
    expect(shownHints(chapter, s, box)).toEqual(['b1']);
  });

  it('a stage with a shorter ladder: nothing more to ask for, no blank hint', () => {
    const short: typeof chapter = {
      ...chapter,
      acts: chapter.acts.map((a) => ({
        ...a,
        missions: a.missions.map((m) => ({ ...m, hints: ['a1', () => '', () => ''] })),
      })),
    };
    let s = createEngine(short);
    expect(moreHints(short, s, box)).toBe(true);
    s = requestHint(short, s);
    expect(moreHints(short, s, box)).toBe(false);
    expect(shownHints(short, requestHint(short, s), box)).toEqual(['a1']);
  });
});
