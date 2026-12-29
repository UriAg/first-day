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
  revealed,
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
      manual: ['from-start'],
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
      reactions: [
        {
          id: 'notebook',
          once: 'mission',
          when: (e) => e.type === 'typed' && e.line === 'local',
          say: [lu('estás en tu notebook')],
        },
        {
          id: 'connected',
          when: (e) => e.type === 'typed' && e.line === 'connect',
          say: [],
          unlocks: ['connections'],
        },
      ],
      guards: [{ id: 'read-only', matches: (line) => line === 'rm', say: [lu('hoy no se toca')] }],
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
  it('starts the first act: its Manual entries, transition and trigger', () => {
    const s = createEngine(chapter);
    expect(said(s)).toEqual(['hola', 'abrí las apps']);
    expect(currentMission(chapter, s)?.id).toBe('P');
    expect(s.manual).toEqual(['from-start']);
  });

  it("a mission's Manual entries unlock when it closes", () => {
    let s = createEngine(chapter);
    s = observe(chapter, s, { count: 0 }, [{ type: 'opened', app: 'terminal' }, typed('help')]);
    expect(s.manual).toEqual(['from-start', 'what-is-x']);
  });

  it('an act that flows into the next starts it at once, keeping the world', () => {
    const [prologue, act1] = chapter.acts;
    if (!prologue || !act1) throw new Error('fixture');
    const flowing = { ...chapter, acts: [{ ...prologue, flowsIntoNext: true }, act1] };
    let s = createEngine(flowing);
    s = observe(flowing, s, { count: 3 }, [{ type: 'opened', app: 'terminal' }, typed('help')]);
    expect(s.act).toBe(1);
    expect(s.actDone).toBe(false);
    expect(s.initial).toEqual({ count: 3 });
    expect(currentMission(flowing, s)?.id).toBe('M1.1');
    // What the user did before it still counts (D238): the terminal's history does not reset.
    expect(s.events).toHaveLength(2);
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

  it('askWhenOpen: the question is sent when its gate opens, once', () => {
    // The same chapter, with M1.1's question waiting for its gate before asking.
    const [prologue, act1] = chapter.acts;
    const [m11, ...rest] = act1?.missions ?? [];
    const question = m11?.questions?.[0];
    if (!prologue || !act1 || !m11 || !question) throw new Error('fixture');
    const waiting: Chapter<Toy, ToyEvent> = {
      ...chapter,
      acts: [
        prologue,
        {
          ...act1,
          missions: [{ ...m11, questions: [{ ...question, askWhenOpen: true }] }, ...rest],
        },
      ],
    };
    let s = createEngine(waiting);
    s = observe(waiting, s, { count: 0 }, [{ type: 'opened', app: 'terminal' }, typed('help')]);
    s = nextAct(waiting, s);
    expect(said(s).at(-1)).toBe('mirá cuántos hay');
    s = observe(waiting, s, { count: 5 }, [typed('count')]);
    expect(said(s).at(-1)).toBe('¿cuántos?');
    s = observe(waiting, s, { count: 5 }, [typed('count')]);
    expect(said(s).filter((t) => t === '¿cuántos?')).toHaveLength(1);
  });

  it('a wrong option gets its reply and stays pending; the right one closes the mission', () => {
    let s = observe(chapter, inAct1(), { count: 5 }, [typed('count')]);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'four');
    expect(said(s).at(-1)).toBe('contá de nuevo');
    expect(pendingQuestion(chapter, s, { count: 5 })?.tried).toEqual(['four']);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'five');
    expect(s.transcript.filter((e) => e.kind === 'answer').map((e) => e.text)).toEqual(['4', '5']);
    // An answer goes to the conversation of whoever asked.
    expect(s.transcript.filter((e) => e.kind === 'answer').map((e) => e.to)).toEqual(['lu', 'lu']);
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

  it('act-wide reactions: once per mission, and they can unlock Manual entries', () => {
    let s = observe(chapter, inAct1(), { count: 5 }, [
      typed('local'),
      typed('local'),
      typed('connect'),
    ]);
    expect(said(s).filter((t) => t === 'estás en tu notebook')).toHaveLength(1);
    expect(s.manual).toContain('connections');
    s = observe(chapter, s, { count: 5 }, [typed('count')]);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'five');
    s = observe(chapter, s, { count: 5 }, [typed('local')]);
    expect(said(s).filter((t) => t === 'estás en tu notebook')).toHaveLength(2);
  });

  it('act-wide guards apply in every mission', () => {
    expect(guard(chapter, inAct1(), { count: 5 }, 'rm')?.say).toEqual([lu('hoy no se toca')]);
  });

  it('a guard stops the line and its message goes to the chat', () => {
    const s = inAct1();
    expect(guard(chapter, s, { count: 5 }, 'ls')).toBeNull();
    const stop = guard(chapter, s, { count: 5 }, 'nuke');
    expect(stop?.say).toEqual([lu('¡Pará!')]);
    expect(said(blocked(s, stop?.say ?? [])).at(-1)).toBe('¡Pará!');
  });

  it('a guard whose text depends on the line or the moment says it as it stops', () => {
    const act = chapter.acts[1];
    if (!act) throw new Error('no act');
    const depends: typeof chapter = {
      ...chapter,
      acts: chapter.acts.map((a) =>
        a !== act
          ? a
          : {
              ...a,
              guards: [
                {
                  id: 'depends',
                  matches: (line) => line.startsWith('rm'),
                  say: [],
                  saying: (line) => [lu(`no: ${line}`)],
                },
              ],
            },
      ),
    };
    expect(guard(depends, inAct1(), { count: 5 }, 'rm x')?.say).toEqual([lu('no: rm x')]);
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

  it('restarting the act forgets what was said in it, and not what came before', () => {
    const start = inAct1();
    const texts = (of: EngineState<Toy, ToyEvent>) =>
      of.transcript.flatMap((e) => (e.kind === 'message' ? [e.text] : []));
    let s = observe(chapter, start, { count: 5 }, [typed('count')]);
    s = answer(chapter, s, { count: 5 }, 'q-count', 'five');
    expect(texts(s).length).toBeGreaterThan(texts(start).length);
    s = restartAct(chapter, s);
    expect(texts(s)).toEqual(texts(start));
    // The numbers go on: whoever kept the last one read knows that these are new.
    expect(s.seq).toBeGreaterThan(start.seq);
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

// --- Features for branching and timed missions -----------------------------------------------

interface Clocked {
  now: number;
  fixed: boolean;
}

const clocked = (now: number, fixed = false): Clocked => ({ now, fixed });
const typedOk = (line: string): ToyEvent => ({ type: 'typed', line });
const saidT = (s: EngineState<Clocked, ToyEvent>) =>
  s.transcript.flatMap((e) => (e.kind === 'message' ? [e.text] : []));

const timed: Chapter<Clocked, ToyEvent> = {
  slug: 'timed',
  title: 'Timed',
  clock: (w) => w.now,
  acts: [
    {
      id: 'act',
      title: 'Acto',
      initialState: () => clocked(0),
      transition: [],
      mapStart: ['earlier'],
      missions: [
        {
          id: 'A',
          title: 'Arreglalo',
          type: 'repair',
          effects: ['edit-file'],
          trigger: [lu('ya edité el archivo')],
          goal: 'arreglar',
          complete: world((w) => w.fixed),
          questions: [
            {
              id: 'q-follow',
              ask: [lu('¿hubiera andado con restart?')],
              askWhenOpen: true,
              gate: world((w) => w.fixed),
              // Taking the trap first makes the follow-up moot.
              skip: happened((e) => e.type === 'typed' && e.line === 'restart', 'mission'),
              options: [
                {
                  id: 'no',
                  text: 'no',
                  correct: true,
                  reply: (ctx) => [lu(`no (${ctx.events.length} eventos)`)],
                },
              ],
            },
          ],
          hints: ['h'],
          reactions: [
            {
              id: 'silence',
              holds: happened((e) => e.type === 'typed' && e.line === 'restart', 'mission'),
              for: 45_000,
              say: [lu('¿y? ¿ya anda?')],
            },
            {
              id: 'saved',
              holds: happened((e) => e.type === 'typed' && e.line === 'save', 'mission'),
              since: (ctx) =>
                ctx.events.findLastIndex((e) => e.type === 'typed' && e.line === 'save'),
              for: 30_000,
              say: [lu('¿y el contenedor?')],
            },
            {
              id: 'seen',
              when: (e) => e.type === 'typed' && e.line === 'look',
              say: [],
            },
            {
              id: 'wipe',
              holds: happened((e) => e.type === 'typed' && e.line === 'backup', 'mission'),
              for: 20_000,
              effects: ['wipe-staging'],
              say: [lu('listo, borrado')],
            },
          ],
          closing: (ctx) =>
            ctx.fired.includes('seen') ? [lu('listo, y lo viste')] : [lu('listo, sin mirar')],
        },
      ],
      closing: [],
      estimatedMinutes: 1,
    },
  ],
};

describe('branches, state reactions and world effects', () => {
  it('a mission records its world effects before its trigger', () => {
    const s = createEngine(timed);
    const kinds = s.transcript.map((e) => (e.kind === 'effect' ? `effect:${e.effect}` : e.kind));
    expect(kinds).toEqual(['effect:edit-file', 'message']);
  });

  it('the wait starts over when `since` changes', () => {
    const line = '¿y el contenedor?';
    let s = observe(timed, createEngine(timed), clocked(1_000), [typedOk('save')]);
    s = observe(timed, s, clocked(20_000), [typedOk('save')]);
    s = observe(timed, s, clocked(45_000), []);
    expect(saidT(s)).not.toContain(line);
    s = observe(timed, s, clocked(50_000), []);
    expect(saidT(s).filter((t) => t === line)).toHaveLength(1);
    s = observe(timed, s, clocked(120_000), [typedOk('save')]);
    expect(saidT(s).filter((t) => t === line)).toHaveLength(1);
    expect(Object.keys(s.holding ?? {}).filter((k) => k.startsWith('saved'))).toEqual([]);
  });

  it('a state reaction with `for` fires once it held that long in a row', () => {
    let s = observe(timed, createEngine(timed), clocked(1_000), [typedOk('restart')]);
    s = observe(timed, s, clocked(30_000), []);
    expect(saidT(s)).not.toContain('¿y? ¿ya anda?');
    s = observe(timed, s, clocked(46_000), []);
    expect(saidT(s)).toContain('¿y? ¿ya anda?');
    s = observe(timed, s, clocked(99_000), []);
    expect(saidT(s).filter((t) => t === '¿y? ¿ya anda?')).toHaveLength(1);
  });

  it('a reaction records its world effects before its lines', () => {
    let s = observe(timed, createEngine(timed), clocked(1_000), [typedOk('backup')]);
    s = observe(timed, s, clocked(22_000), []);
    const tail = s.transcript
      .slice(-2)
      .map((e) =>
        e.kind === 'effect' ? `effect:${e.effect}` : e.kind === 'message' ? e.text : '',
      );
    expect(tail).toEqual(['effect:wipe-staging', 'listo, borrado']);
  });

  it('a moot question is skipped and never asked; closings can depend on what happened', () => {
    let s = observe(timed, createEngine(timed), clocked(1_000), [typedOk('restart')]);
    expect(pendingQuestion(timed, s, clocked(1_000))).toBeUndefined();
    s = observe(timed, s, clocked(2_000, true), []);
    expect(s.completed).toEqual(['A']);
    expect(saidT(s)).not.toContain('¿hubiera andado con restart?');
    expect(saidT(s).at(-1)).toBe('listo, sin mirar');
  });

  it('otherwise the follow-up is asked when its gate opens; replies can be computed', () => {
    let s = observe(timed, createEngine(timed), clocked(1_000), [typedOk('look')]);
    expect(pendingQuestion(timed, s, clocked(1_000))).toMatchObject({ open: false, asked: false });
    s = observe(timed, s, clocked(2_000, true), []);
    expect(saidT(s).at(-1)).toBe('¿hubiera andado con restart?');
    expect(pendingQuestion(timed, s, clocked(2_000, true))?.asked).toBe(true);
    s = answer(timed, s, clocked(2_000, true), 'q-follow', 'no');
    expect(saidT(s).slice(-2)).toEqual(['no (1 eventos)', 'listo, y lo viste']);
  });

  it('an act can start with map layers already revealed', () => {
    expect([...revealed(timed, createEngine(timed))]).toEqual(['earlier']);
  });

  it("the mission's guards are checked before the act's", () => {
    const both: Chapter<Toy, ToyEvent> = {
      ...chapter,
      acts: chapter.acts.map((a) =>
        a.id !== 'act1'
          ? a
          : {
              ...a,
              missions: a.missions.map((m) =>
                m.id === 'M1.1'
                  ? {
                      ...m,
                      guards: [{ id: 'rm-here', matches: (l) => l === 'rm', say: [lu('acá no')] }],
                    }
                  : m,
              ),
            },
      ),
    };
    let s = createEngine(both);
    s = observe(both, s, { count: 0 }, [{ type: 'opened', app: 'terminal' }, typed('help')]);
    s = nextAct(both, s);
    expect(guard(both, s, { count: 5 }, 'rm')?.id).toBe('rm-here');
  });
});
