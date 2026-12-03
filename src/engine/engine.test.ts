import { describe, expect, it } from 'vitest';
import { all, answered, happened, world } from './conditions';
import {
  answer,
  blocked,
  createEngine,
  currentMission,
  guard,
  nextAct,
  observe,
  pendingQuestion,
  requestHint,
  restartAct,
  shownHints,
  type EngineState,
} from './engine';
import { clearProgress, loadProgress, restoreEngine, saveProgress, PROGRESS_KEY } from './progress';
import type { Chapter, ChatMessage } from './types';

// A toy world: a counter, and events of commands typed.
interface Toy {
  count: number;
}
type ToyEvent = { type: 'typed'; line: string } | { type: 'opened'; app: string };

const lu = (text: string): ChatMessage => ({ from: 'lu', text });
const typed = (line: string): ToyEvent => ({ type: 'typed', line });
const ran = (re: RegExp) => happened<Toy, ToyEvent>((e) => e.type === 'typed' && re.test(e.line));

const chapter: Chapter<Toy, ToyEvent> = {
  slug: 'toy',
  title: 'Toy',
  acts: [
    {
      id: 'prologue',
      title: 'Prólogo',
      initialState: () => ({ count: 0 }),
      transition: [lu('hola')],
      missions: [
        {
          id: 'P',
          title: 'Recorrido',
          type: 'tour',
          trigger: [lu('abrí las apps')],
          goal: 'abrir',
          steps: [
            {
              id: 'term',
              label: 'Abrí la terminal',
              done: happened((e) => e.type === 'opened' && e.app === 'terminal'),
            },
            { id: 'help', label: 'help', done: ran(/^help$/) },
          ],
          hints: ['h1'],
          closing: [lu('listo el prólogo')],
          manual: ['what-is-x'],
        },
      ],
      closing: [],
      estimatedMinutes: 3,
    },
    {
      id: 'act1',
      title: 'Acto 1',
      initialState: () => ({ count: 5 }),
      transition: [lu('arrancamos')],
      missions: [
        {
          id: 'M1.1',
          title: '¿Cuántos?',
          type: 'answer',
          trigger: [lu('mirá cuántos hay')],
          goal: 'contar',
          questions: [
            {
              id: 'q-count',
              ask: [lu('¿cuántos?')],
              gate: ran(/^count/),
              options: [
                { id: 'four', text: '4', reply: [lu('contá de nuevo')] },
                { id: 'five', text: '5', correct: true, reply: [lu('¡eso!')] },
              ],
            },
          ],
          hints: ['concepto', 'comando', 'solución'],
          reactions: [
            {
              id: 'wrong-place',
              when: (e) => e.type === 'typed' && e.line === 'kount',
              say: [lu('¿kount?')],
            },
          ],
          guards: [{ id: 'nuke', matches: (line) => line === 'nuke', say: [lu('¡Pará!')] }],
          closing: [lu('bien')],
        },
        {
          id: 'M1.2',
          title: 'Subilo',
          type: 'repair',
          trigger: [lu('llevalo a 6')],
          goal: 'seis',
          complete: all(
            world((w) => w.count === 6),
            answered('q-count', 'five'),
          ),
          hints: ['a', 'b', 'c'],
          closing: [lu('perfecto')],
        },
      ],
      challenge: {
        id: 'D1',
        title: 'Desafío',
        type: 'challenge',
        trigger: [lu('última')],
        goal: 'q',
        questions: [
          {
            id: 'q-a',
            ask: [lu('¿a?')],
            options: [{ id: 'y', text: 'sí', correct: true, reply: [] }],
          },
          {
            id: 'q-b',
            ask: [lu('¿b?')],
            options: [{ id: 'y', text: 'sí', correct: true, reply: [] }],
          },
        ],
        hints: ['solo el concepto'],
        closing: [lu('fin del desafío')],
      },
      closing: [lu('mañana más')],
      estimatedMinutes: 20,
    },
  ],
};

const said = (s: EngineState<Toy, ToyEvent>) =>
  s.transcript.flatMap((e) => (e.kind === 'message' ? [e.text] : []));

/** Plays the prologue to the end and starts act 1. */
function inAct1(): EngineState<Toy, ToyEvent> {
  let s = createEngine(chapter);
  s = observe(chapter, s, { count: 0 }, [{ type: 'opened', app: 'terminal' }, typed('help')]);
  return nextAct(chapter, s);
}

describe('engine lifecycle', () => {
  it('starts the first act: transition, trigger and the Manual entries of the mission', () => {
    const s = createEngine(chapter);
    expect(said(s)).toEqual(['hola', 'abrí las apps']);
    expect(currentMission(chapter, s)?.id).toBe('P');
    expect(s.manual).toEqual(['what-is-x']);
  });

  it('a checklist mission closes when every step is done; the act closes after it', () => {
    let s = createEngine(chapter);
    s = observe(chapter, s, { count: 0 }, [{ type: 'opened', app: 'terminal' }]);
    expect(s.completed).toEqual([]);
    s = observe(chapter, s, { count: 0 }, [typed('help')]);
    expect(s.completed).toEqual(['P']);
    expect(said(s).at(-1)).toBe('listo el prólogo');
    expect(s.actDone).toBe(true);
    expect(s.transcript.at(-1)).toMatchObject({ kind: 'act.completed', actId: 'prologue' });
    expect(observe(chapter, s, { count: 0 }, [typed('x')])).toBe(s);
  });

  it('the next act starts from its snapshot with clean events', () => {
    const s = inAct1();
    expect(s.act).toBe(1);
    expect(s.initial).toEqual({ count: 5 });
    expect(s.events).toEqual([]);
    expect(said(s).slice(-3)).toEqual(['arrancamos', 'mirá cuántos hay', '¿cuántos?']);
  });
});

describe('questions with options', () => {
  it('options stay closed until the gate holds; answers out of turn are ignored', () => {
    const s = inAct1();
    expect(pendingQuestion(chapter, s, { count: 5 })).toMatchObject({ open: false });
    expect(answer(chapter, s, { count: 5 }, 'q-count', 'five')).toBe(s);
    const after = observe(chapter, s, { count: 5 }, [typed('count')]);
    expect(pendingQuestion(chapter, after, { count: 5 })).toMatchObject({ open: true });
    expect(answer(chapter, after, { count: 5 }, 'other', 'five')).toBe(after);
  });

  it('a wrong option gets its reply and stays pending; the right one closes the mission', () => {
    let s = observe(chapter, inAct1(), { count: 5 }, [typed('count')]);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'four');
    expect(said(s).at(-1)).toBe('contá de nuevo');
    expect(pendingQuestion(chapter, s, { count: 5 })?.tried).toEqual(['four']);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'five');
    expect(s.transcript.filter((e) => e.kind === 'answer').map((e) => e.text)).toEqual(['4', '5']);
    expect(said(s).slice(-3)).toEqual(['¡eso!', 'bien', 'llevalo a 6']);
    expect(currentMission(chapter, s)?.id).toBe('M1.2');
  });

  it('a mission validated by state closes on the tick where the world gets there', () => {
    let s = observe(chapter, inAct1(), { count: 5 }, [typed('count')]);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'five');
    s = observe(chapter, s, { count: 5 }, []);
    expect(currentMission(chapter, s)?.id).toBe('M1.2');
    s = observe(chapter, s, { count: 6 }, []);
    expect(currentMission(chapter, s)?.id).toBe('D1');
  });

  it('questions of a mission come one after the other; the last one closes the act', () => {
    let s = observe(chapter, inAct1(), { count: 5 }, [typed('count')]);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'five');
    s = observe(chapter, s, { count: 6 }, []);
    s = answer(chapter, s, { count: 6 }, 'q-a', 'y');
    expect(said(s).at(-1)).toBe('¿b?');
    s = answer(chapter, s, { count: 6 }, 'q-b', 'y');
    expect(said(s).slice(-2)).toEqual(['fin del desafío', 'mañana más']);
    expect(s.finished).toBe(true);
    expect(s.completed).toEqual(['P', 'M1.1', 'M1.2', 'D1']);
  });
});

describe('reactions, guards and hints', () => {
  it('a reaction fires once per act', () => {
    let s = inAct1();
    s = observe(chapter, s, { count: 5 }, [typed('kount'), typed('kount')]);
    expect(said(s).filter((t) => t === '¿kount?')).toHaveLength(1);
  });

  it('a guard stops the line and its message goes to the chat', () => {
    const s = inAct1();
    expect(guard(chapter, s, { count: 5 }, 'ls')).toBeNull();
    const stop = guard(chapter, s, { count: 5 }, 'nuke');
    expect(stop).toEqual([lu('¡Pará!')]);
    expect(said(blocked(s, stop ?? [])).at(-1)).toBe('¡Pará!');
  });

  it('help escalates one level at a time and never past the last one', () => {
    let s = inAct1();
    expect(shownHints(chapter, s)).toEqual([]);
    for (let i = 0; i < 5; i++) s = requestHint(chapter, s);
    expect(shownHints(chapter, s)).toEqual(['concepto', 'comando', 'solución']);
  });

  it('restarting the act goes back to its start and forgets its missions', () => {
    let s = observe(chapter, inAct1(), { count: 5 }, [typed('count')]);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'five');
    s = restartAct(chapter, s);
    expect(currentMission(chapter, s)?.id).toBe('M1.1');
    expect(s.completed).toEqual(['P']);
    expect(s.answers).toEqual({});
  });
});

describe('progress', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
  };

  it('saves and restores the engine with its act snapshot', () => {
    const storage = memory();
    const s = observe(chapter, inAct1(), { count: 5 }, [typed('count')]);
    saveProgress(storage, 'toy', s, ['count'], 1234);
    const loaded = loadProgress<ToyEvent>(storage, 'toy');
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') return;
    expect(loaded.progress.replay).toEqual(['count']);
    expect(loaded.progress.now).toBe(1234);
    const restored = restoreEngine(chapter, loaded.progress.engine);
    expect(restored).toEqual(s);
  });

  it('another schema version is discarded with a notice; clearing removes the chapter', () => {
    const storage = memory();
    storage.setItem(PROGRESS_KEY, JSON.stringify({ version: 0, chapters: {} }));
    expect(loadProgress(storage, 'toy')).toEqual({ status: 'reset' });
    expect(loadProgress(storage, 'toy')).toEqual({ status: 'none' });
    saveProgress(storage, 'toy', inAct1(), [], 0);
    clearProgress(storage, 'toy');
    expect(loadProgress(storage, 'toy')).toEqual({ status: 'none' });
    storage.setItem(PROGRESS_KEY, '{nope');
    expect(loadProgress(storage, 'toy')).toEqual({ status: 'reset' });
  });

  it('a saved act that no longer exists is not restored', () => {
    const saved = { ...inAct1(), act: 7 };
    expect(restoreEngine(chapter, saved)).toBeNull();
  });
});
