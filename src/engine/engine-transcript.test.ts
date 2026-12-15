import { describe, expect, it } from 'vitest';
import { answered } from './conditions';
import { REASK_AFTER, answer, createEngine, observe, pendingQuestion, startAct } from './engine';
import type { Chapter, ChatMessage, Ctx } from './types';

interface Toy {
  n: number;
}
type ToyEvent = { type: 'typed'; line: string };

const lu = (text: string): ChatMessage => ({ from: 'lu', text });
const ni = (text: string): ChatMessage => ({ from: 'ni', text });

/** Whether `ni` already wrote anything in the transcript (any act). */
const niWrote = (ctx: Ctx<Toy, ToyEvent>) =>
  (ctx.transcript ?? []).some((e) => e.kind === 'message' && e.from === 'ni');

const chapter: Chapter<Toy, ToyEvent> = {
  slug: 'toy',
  title: 'Toy',
  acts: [
    {
      id: 'a',
      title: 'A',
      initialState: () => ({ n: 0 }),
      transition: [],
      missions: [
        {
          id: 'A.1',
          title: 'one',
          type: 'answer',
          trigger: (ctx) => [ni(niWrote(ctx) ? 'otra vez' : '¡Hola! Soy Ni')],
          goal: 'g',
          manualOnOpen: ['early-entry'],
          questions: [
            {
              id: 'q',
              ask: [lu('¿listo?')],
              options: [{ id: 'yes', text: 'sí', correct: true, reply: [] }],
            },
          ],
          hints: [],
          closing: [],
          manual: ['late-entry'],
        },
      ],
      closing: [],
      estimatedMinutes: 1,
    },
    {
      id: 'b',
      title: 'B',
      initialState: () => ({ n: 1 }),
      transition: [],
      missions: [
        {
          id: 'B.1',
          title: 'two',
          type: 'answer',
          trigger: (ctx) => [ni(niWrote(ctx) ? 'otra vez' : '¡Hola! Soy Ni')],
          goal: 'g',
          complete: answered('never'),
          hints: [],
          closing: [],
        },
      ],
      closing: [],
      estimatedMinutes: 1,
    },
  ],
};

const texts = (s: ReturnType<typeof createEngine<Toy, ToyEvent>>) =>
  s.transcript.flatMap((e) => (e.kind === 'message' ? [e.text] : []));

describe('engine: what an act can know from the transcript', () => {
  it('unlocks the entries of manualOnOpen when the mission opens, before it closes', () => {
    const s = createEngine(chapter);
    expect(s.manual).toContain('early-entry');
    expect(s.manual).not.toContain('late-entry');
    const done = answer(chapter, s, { n: 0 }, 'q', 'yes');
    expect(done.manual).toEqual(expect.arrayContaining(['early-entry', 'late-entry']));
  });

  it('gives conditions the transcript: a first line changes when the person already wrote', () => {
    // Played through: Ni introduced themselves in act A, so act B's line does not.
    let s = createEngine(chapter);
    s = answer(chapter, s, { n: 0 }, 'q', 'yes');
    s = startAct(chapter, s, 1);
    expect(texts(s)).toEqual(['¡Hola! Soy Ni', '¿listo?', 'otra vez']);
    // Jumped straight to act B, with an empty chat: the introduction is there.
    const jumped = startAct(chapter, { ...createEngine(chapter), transcript: [] }, 1);
    expect(texts(jumped)).toEqual(['¡Hola! Soy Ni']);
    expect(observe(chapter, jumped, { n: 1 }, []).transcript).toHaveLength(1);
  });
});

describe('engine: a disabled text that depends on the moment', () => {
  const gated: Chapter<Toy, ToyEvent> = {
    slug: 'gated',
    title: 'Gated',
    acts: [
      {
        id: 'g',
        title: 'G',
        initialState: () => ({ n: 0 }),
        transition: [],
        missions: [
          {
            id: 'G.1',
            title: 'g',
            type: 'answer',
            trigger: [],
            goal: 'g',
            questions: [
              {
                id: 'q',
                ask: [lu('¿?')],
                gate: (ctx) => ctx.world.n >= 2,
                disabledText: (ctx) => (ctx.world.n === 1 ? 'falta uno' : undefined),
                options: [{ id: 'a', text: 'a', correct: true, reply: [] }],
              },
            ],
            hints: [],
            closing: [],
          },
        ],
        closing: [],
        estimatedMinutes: 1,
      },
    ],
  };

  it('resolves a function: a text only while something specific is missing', () => {
    const s = createEngine(gated);
    expect(pendingQuestion(gated, s, { n: 0 })?.disabledText).toBeUndefined();
    expect(pendingQuestion(gated, s, { n: 1 })?.disabledText).toBe('falta uno');
    expect(pendingQuestion(gated, s, { n: 2 })?.open).toBe(true);
  });
});

describe('engine: a gated question is asked again when its gate opens', () => {
  const reasked: Chapter<Toy, ToyEvent> = {
    slug: 'reasked',
    title: 'Reasked',
    acts: [
      {
        id: 'r',
        title: 'R',
        initialState: () => ({ n: 0 }),
        transition: [],
        missions: [
          {
            id: 'R.1',
            title: 'r',
            type: 'answer',
            trigger: [],
            goal: 'g',
            questions: [
              {
                id: 'q',
                ask: [lu('Mirá esto.'), lu('¿Por qué?')],
                gate: (ctx) => ctx.world.n >= 2,
                options: [{ id: 'a', text: 'a', correct: true, reply: [] }],
              },
            ],
            reactions: [
              {
                id: 'oops',
                once: false,
                when: (e) => e.type === 'typed' && e.line === 'oops',
                say: [lu('Uy, así no.')],
              },
            ],
            hints: [],
            closing: [],
          },
        ],
        closing: [],
        estimatedMinutes: 1,
      },
    ],
  };
  const texts = (s: ReturnType<typeof createEngine<Toy, ToyEvent>>) =>
    s.transcript.flatMap((e) => (e.kind === 'message' ? [e.text] : []));

  it('buried under REASK_AFTER lines: its last line again, once', () => {
    let s = createEngine(reasked);
    for (let i = 0; i < REASK_AFTER; i++)
      s = observe(reasked, s, { n: 0 }, [{ type: 'typed', line: 'oops' }]);
    s = observe(reasked, s, { n: 2 }, [{ type: 'typed', line: 'ok' }]);
    s = observe(reasked, s, { n: 2 }, [{ type: 'typed', line: 'ok' }]);
    expect(texts(s)).toEqual([
      'Mirá esto.',
      '¿Por qué?',
      ...Array<string>(REASK_AFTER).fill('Uy, así no.'),
      '¿Por qué?',
    ]);
  });

  it('fewer lines after it: still in view, not repeated (Uri, 2026-12-15)', () => {
    let s = createEngine(reasked);
    s = observe(reasked, s, { n: 0 }, [{ type: 'typed', line: 'oops' }]);
    s = observe(reasked, s, { n: 2 }, [{ type: 'typed', line: 'ok' }]);
    expect(texts(s)).toEqual(['Mirá esto.', '¿Por qué?', 'Uy, así no.']);
  });

  it('nothing came after it: not repeated', () => {
    let s = createEngine(reasked);
    s = observe(reasked, s, { n: 0 }, [{ type: 'typed', line: 'x' }]);
    s = observe(reasked, s, { n: 2 }, [{ type: 'typed', line: 'ok' }]);
    expect(texts(s)).toEqual(['Mirá esto.', '¿Por qué?']);
  });

  it('a gate open from the start: never repeated', () => {
    let s = createEngine(reasked);
    s = observe(reasked, s, { n: 2 }, [{ type: 'typed', line: 'oops' }]);
    s = observe(reasked, s, { n: 2 }, [{ type: 'typed', line: 'ok' }]);
    expect(texts(s)).toEqual(['Mirá esto.', '¿Por qué?', 'Uy, así no.']);
  });
});
