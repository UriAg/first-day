/**
 * Engine capabilities added for Act 3: options built from the moment, answers whose correctness
 * is computed, questions asked as a reaction (`askWhen`), world effects of a correct option,
 * triggers and hints that depend on what happened, an act's epilogue, and restoring a save of an
 * act finished with its epilogue.
 */
import { describe, expect, it } from 'vitest';
import { happened, world } from './conditions';
import {
  answer,
  createEngine,
  currentMission,
  isCorrect,
  observe,
  optionsOf,
  pendingQuestion,
  requestHint,
  shownHints,
  context,
  type EngineState,
} from './engine';
import { restoreEngine } from './progress';
import type { Chapter, ChatMessage } from './types';

interface Box {
  value: number;
}
type BoxEvent = { type: 'typed'; line: string };

const lu = (text: string): ChatMessage => ({ from: 'lu', text });
const typed = (line: string): BoxEvent => ({ type: 'typed', line });
const typedThat = (line: string) =>
  happened<Box, BoxEvent>((e) => e.type === 'typed' && e.line === line, 'mission');

const chapter: Chapter<Box, BoxEvent> = {
  slug: 'box',
  title: 'Box',
  acts: [
    {
      id: 'act',
      title: 'Acto',
      initialState: () => ({ value: 3 }),
      transition: [],
      missions: [
        {
          id: 'Q',
          title: 'Preguntas',
          type: 'answer',
          // The trigger reads the world it starts in.
          trigger: (ctx) => [lu(`arrancamos con ${ctx.world.value}`)],
          goal: 'contestar',
          questions: [
            {
              id: 'q-value',
              ask: [lu('¿cuánto vale?')],
              // Built from the moment; the right one is computed from the world.
              options: (ctx) => [
                {
                  id: 'even',
                  text: `par (${ctx.world.value})`,
                  correct: world((w) => w.value % 2 === 0),
                  reply: [lu('anotado')],
                },
                {
                  id: 'odd',
                  text: 'impar',
                  correct: world((w) => w.value % 2 === 1),
                  effects: ['wiki.odd'],
                  reply: [lu('impar, anotado')],
                },
              ],
            },
            {
              id: 'q-react',
              // Asked only once something happened; the options wait for the gate.
              ask: [lu('¿qué pasó?')],
              askWhen: typedThat('boom'),
              gate: typedThat('look'),
              options: [{ id: 'boom', text: 'explotó', correct: true, reply: [lu('sí')] }],
            },
          ],
          hints: [(ctx) => (ctx.world.value > 10 ? 'grande' : 'chico'), 'fijo'],
          closing: [],
        },
      ],
      epilogue: {
        id: 'E',
        title: 'Cierre',
        type: 'answer',
        trigger: [lu('una última')],
        goal: 'cerrar',
        questions: [
          {
            id: 'q-last',
            ask: [lu('¿listo?')],
            options: [{ id: 'yes', text: 'sí', correct: true, reply: [lu('listo')] }],
          },
        ],
        hints: [],
        closing: [lu('chau')],
      },
      closing: [lu('fin del acto')],
      estimatedMinutes: 1,
    },
  ],
};

const said = (s: EngineState<Box, BoxEvent>) =>
  s.transcript.flatMap((e) => (e.kind === 'message' ? [e.text] : []));

describe('a question the user already answered by doing', () => {
  it('is withdrawn when `skip` holds, even once asked, and leaves no answer', () => {
    const act = chapter.acts[0];
    const first = act?.missions[0];
    if (!act || !first?.questions) throw new Error('no mission');
    const [value, ...rest] = first.questions;
    if (!value) throw new Error('no question');
    const skippable = { ...value, skip: typedThat('deploy') };
    const doing = {
      ...chapter,
      acts: [{ ...act, missions: [{ ...first, questions: [skippable, ...rest] }] }],
    };
    let s = createEngine(doing);
    const box = { value: 3 };
    expect(said(s)).toContain('¿cuánto vale?');
    s = observe(doing, s, box, [typed('deploy')]);
    expect(pendingQuestion(doing, s, box)?.question.id).toBe('q-react');
    expect(s.answers).toEqual({});
    expect(answer(doing, s, box, 'q-value', 'odd')).toBe(s);
  });
});

describe('questions built from the moment', () => {
  it('the trigger reads the world, and the options and correctness come from it', () => {
    const s = createEngine(chapter);
    expect(said(s)).toContain('arrancamos con 3');
    const box = { value: 3 };
    const pending = pendingQuestion(chapter, s, box);
    if (!pending) throw new Error('no pending question');
    expect(pending.options.map((o) => o.text)).toEqual(['par (3)', 'impar']);
    const ctx = context(s, box);
    const options = optionsOf(pending.question, ctx);
    expect(options.map((o) => isCorrect(o, ctx))).toEqual([false, true]);
    // With another world, the other one is right.
    const other = context(s, { value: 4 });
    expect(optionsOf(pending.question, other).map((o) => isCorrect(o, other))).toEqual([
      true,
      false,
    ]);
  });

  it('a correct option records its effects before its reply; a wrong one records none', () => {
    let s = createEngine(chapter);
    s = answer(chapter, s, { value: 4 }, 'q-value', 'odd');
    expect(s.transcript.some((e) => e.kind === 'effect')).toBe(false);
    s = answer(chapter, s, { value: 3 }, 'q-value', 'odd');
    const kinds = s.transcript.slice(-3).map((e) => (e.kind === 'effect' ? e.effect : e.kind));
    expect(kinds).toEqual(['answer', 'wiki.odd', 'message']);
  });

  it('askWhen: not asked until it holds; then the gate decides the options', () => {
    let s = answer(chapter, createEngine(chapter), { value: 3 }, 'q-value', 'odd');
    const box = { value: 3 };
    expect(pendingQuestion(chapter, s, box)?.asked).toBe(false);
    // Not asked yet: answering is ignored.
    expect(answer(chapter, s, box, 'q-react', 'boom')).toBe(s);
    s = observe(chapter, s, box, [typed('boom')]);
    expect(said(s).at(-1)).toBe('¿qué pasó?');
    expect(pendingQuestion(chapter, s, box)?.open).toBe(false);
    s = observe(chapter, s, box, [typed('look')]);
    expect(pendingQuestion(chapter, s, box)?.open).toBe(true);
  });

  it('hints may depend on the world they are shown in', () => {
    const s = requestHint(chapter, createEngine(chapter));
    expect(shownHints(chapter, s, { value: 3 })).toEqual(['chico']);
    expect(shownHints(chapter, s, { value: 30 })).toEqual(['grande']);
  });
});

describe('epilogue', () => {
  function finished(): EngineState<Box, BoxEvent> {
    const box = { value: 3 };
    let s = answer(chapter, createEngine(chapter), box, 'q-value', 'odd');
    s = observe(chapter, s, box, [typed('boom'), typed('look')]);
    return answer(chapter, s, box, 'q-react', 'boom');
  }

  it('comes after the missions, and the act closes after it', () => {
    let s = finished();
    expect(currentMission(chapter, s)?.id).toBe('E');
    expect(s.actDone).toBe(false);
    s = answer(chapter, s, { value: 3 }, 'q-last', 'yes');
    expect(s.actDone).toBe(true);
    expect(said(s).slice(-3)).toEqual(['listo', 'chau', 'fin del acto']);
  });

  it('a save of an act finished with its epilogue restores', () => {
    const s = answer(chapter, finished(), { value: 3 }, 'q-last', 'yes');
    expect(restoreEngine(chapter, s)).toEqual(s);
  });
});
