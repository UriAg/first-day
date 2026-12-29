// @vitest-environment jsdom
import { EditorView } from '@codemirror/view';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JudgeRequest, Judgement, LumenProjectEvent, SolidJudge } from '../chapters/solid';
import { fixture } from '../chapters/solid/tests/fixture';
import { loadProgress } from '../engine';
import { jumpToAct } from './jumpToAct';
import { ClockContext, createSimClock } from './simClock';
import { loadWorkspace, type SavedWorkspace } from './solid/savedWorkspace';
import { solidLost } from './solid/solidLost';
import { SolidDesktop, type SolidDesktopProps } from './SolidDesktop';

/*
 * The desktop with a chapter of its own (tests/fixture.ts) and a judge that answers at once: what
 * the real one says is in the chapter's tests, and both together, in the browser (e2e).
 */

const CART = 'src/cart/cart-summary.ts';
const NOTHING = { modules: [], edges: [] };

/** Right when the cart says so, or when the shared rule of the team is there. */
function answerTo({ files, step, orders }: JudgeRequest): Judgement {
  const text = files[CART] ?? '';
  const right = text.includes('RIGHT') || 'src/coupons/discount.ts' in files;
  const errors = text.includes('BROKEN')
    ? [
        {
          file: CART,
          line: 1,
          column: 1,
          endLine: 1,
          endColumn: 3,
          code: 2304,
          message: "Cannot find name 'x'.",
        },
      ]
    : [];
  const total = right ? 45000 : 40000;
  const row = { lines: [], emails: [], mismatches: [] };
  return {
    step,
    works: errors.length === 0,
    passes: step !== null && right && errors.length === 0,
    errors,
    escapes: text.includes(' as ')
      ? [{ kind: 'as', file: CART, line: 1, column: 1, text: 'x as Cart' }]
      : [],
    tests: {
      status: 'done',
      ok: true,
      // Only the versions of a pull request, which are tried with no orders.
      files:
        orders.length === 0
          ? [
              {
                file: 'src/a.test.ts',
                errors: [],
                tests: ['one', 'two'].map((name) => ({ name: [name], status: 'passed' as const })),
              },
            ]
          : [],
      calls: [],
      attempts: [],
      console: [],
      unhandled: [],
    },
    checks:
      step === null
        ? []
        : [
            {
              id: 'cart-equals-charge',
              level: 'required',
              passed: right,
              reason: right ? null : 'cart against charge: expected 45000, got 40000',
            },
          ],
    orders: [
      {
        id: 'ana-cart',
        now: '',
        shipping: 'home',
        gift: false,
        customer: { name: 'Ana', kind: 'person' },
        rows: [{ id: 'cart', facts: { total }, ...row }],
      },
    ],
    cost: { files: 1, places: 2, added: 1, touched: 1, tests: 0 },
    shape: { graph: NOTHING, outside: [] },
    shapeBefore: { graph: NOTHING, outside: [] },
    shipping: null,
  };
}

let asked: JudgeRequest[] = [];
let load: () => Promise<void>;
/** Holds the answers back until it is called. */
let hold: Promise<void> | null = null;

const createJudge = (): SolidJudge => {
  let live = true;
  return {
    load: () => load(),
    check: () => Promise.resolve(null),
    async ask(request) {
      await load();
      asked.push(request);
      if (hold && request.step) await hold;
      if (!live) return null;
      if (request.files[CART]?.includes('LOOP')) return { status: 'timeout', at: 'tests' };
      return { status: 'done', answer: answerTo(request) };
    },
    dispose() {
      live = false;
    },
  };
};

const START = Date.UTC(2027, 0, 14, 9, 5);
const show = (props: Partial<SolidDesktopProps> = {}) =>
  render(
    <ClockContext value={createSimClock(START)}>
      <SolidDesktop
        onLogout={() => undefined}
        restartOnOpen={false}
        fromOtherTab={false}
        content={fixture}
        createJudge={createJudge}
        {...props}
      />
    </ClockContext>,
  );

/** Time goes on, with what was promised meanwhile. */
async function wait(ms = 50) {
  for (let left = ms; left > 0; left -= 250) {
    await act(() => vi.advanceTimersByTimeAsync(Math.min(left, 250)));
  }
}
async function reload(props?: Partial<SolidDesktopProps>) {
  cleanup();
  show(props);
  await wait();
}

const project = () => screen.getByRole('dialog', { name: 'Proyecto' });
const orders = () => screen.getByRole('dialog', { name: 'Pedidos' });
const openApp = (name: string) =>
  fireEvent.doubleClick(
    within(screen.getByRole('list', { name: 'Escritorio' })).getByRole('button', { name }),
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = async (name: string | RegExp) => {
  fireEvent.click(button(name));
  await wait();
};
const closePull = async () => {
  fireEvent.click(document.querySelector('.pull__choice button:last-child') as Element);
  await wait();
};
const editor = () => {
  const view = EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement);
  if (!view) throw new Error('No editor');
  return view;
};
const openCart = () =>
  fireEvent.click(screen.getByRole('treeitem', { name: /^cart-summary/ }).firstChild as Element);
const type = (text: string) =>
  act(() => editor().dispatch({ changes: { from: 0, insert: text }, userEvent: 'input' }));
const code = () => editor().state.doc.toString();
const save = () => click('Guardar y probar');
const saved = (): SavedWorkspace => {
  const found = loadWorkspace('solid', 'act1', Infinity);
  if (!found) throw new Error('Nothing saved');
  return found;
};
const goal = () => {
  openApp('Primer Día');
  return screen.getByRole('dialog', { name: 'Primer Día' });
};

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  asked = [];
  hold = null;
  load = () => Promise.resolve();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('writing and saving', () => {
  it('shows the orders before anything is saved, and the engine does not hear of it', async () => {
    show();
    await wait();
    expect(orders()).toHaveTextContent('El carrito dice$ 40.000');
    expect(asked.map(({ step }) => step)).toEqual([null]);
    expect(within(project()).queryByText('Sin guardar')).toBeNull();
  });

  it('tries the code, tells what is missing, and goes on when it is right', async () => {
    show();
    await wait();
    openCart();
    type('// mine\n');
    expect(project()).toHaveTextContent('Sin guardar');
    await save();
    expect(project()).toHaveTextContent('Todavía no. Mirá qué falta en Tests');
    expect(button('Falta 1')).toBeInTheDocument();
    expect(project()).toHaveTextContent('Esperábamos $ 45.000 y da $ 40.000.');
    type('// RIGHT\n');
    fireEvent.keyDown(screen.getByRole('tree'), { key: 's', ctrlKey: true });
    await wait();
    expect(project()).toHaveTextContent(
      'Anda: compila y pasa lo que se revisa acá. Este cambio: 1 archivo, 2 lugares. Con otra: 9 archivos, 9 lugares.',
    );
    expect(orders()).toHaveTextContent('$ 45.000antes $ 40.000');
    expect(goal()).toHaveTextContent('La PR de Nico');
    // The next mission counts from here.
    expect(saved().world).toMatchObject({ step: null, judged: null });
    expect(saved().world.before[CART]).toMatch(/^\/\/ RIGHT/);
  });

  it('says it is trying, keeps what is typed meanwhile, and lists what will be asked', async () => {
    show();
    await wait();
    fireEvent.click(within(project()).getByRole('button', { name: /^Tests/ }));
    expect(project()).toHaveTextContent('Sin probar: El carrito dice lo que se cobra');
    openCart();
    let go = () => {};
    hold = new Promise((resolve) => (go = resolve));
    type('// one\n');
    await save();
    expect(project()).toHaveTextContent('Probando…');
    expect(orders()).toHaveTextContent('Probando tu código…');
    type('// two\n');
    go();
    await wait();
    expect(project()).toHaveTextContent('Sin guardar');
    expect(code()).toMatch(/^\/\/ two\n\/\/ one\n/);
    expect(saved().world.files[CART]).toMatch(/^\/\/ one/);
  });

  it('explains a compiler error, and a silenced one is a note', async () => {
    show();
    await wait();
    openCart();
    type('BROKEN as ');
    await save();
    expect(project()).toHaveTextContent('No compila: 1 problema.');
    expect(project()).toHaveTextContent('Este archivo no conoce ese nombre.');
    expect(project()).toHaveTextContent(
      'Le pediste al compilador que no mire 1 línea. No es un error.',
    );
    expect(orders()).toHaveTextContent('Tu código no compila');
  });

  it('what the mission asks besides the checks is one more line, and it blocks', async () => {
    show();
    await wait();
    openCart();
    type('// RIGHT as \n');
    await save();
    expect(project()).toHaveTextContent('Falta: El compilador mira todo');
    expect(project()).toHaveTextContent('Todavía no.');
    expect(goal()).toHaveTextContent('Que digan lo mismo');
  });

  it('tells a loop, in the window and in the chat', async () => {
    show();
    await wait();
    openCart();
    type('// LOOP\n');
    await save();
    expect(button('El código no terminaba')).toBeInTheDocument();
    expect(project()).toHaveTextContent('así que lo frenamos');
    expect(orders()).toHaveTextContent('Tu código no terminaba: esto es lo que daba antes.');
    openApp('Charla');
    await wait(12_000);
    expect(screen.getByRole('dialog', { name: 'Charla' })).toHaveTextContent(
      'Tu código no terminaba nunca y lo corté.',
    );
  });

  it('a file created and one deleted are part of what is saved', async () => {
    show();
    await wait();
    openCart();
    await click('Borrar cart-summary.ts');
    await click('Borrar');
    expect(project()).toHaveTextContent('Sin guardar');
    await click('Nuevo archivo');
    fireEvent.change(screen.getByRole('textbox', { name: /Nuevo archivo/ }), {
      target: { value: 'src/coupons/discount' },
    });
    await click('Crear');
    await save();
    const { files } = asked.at(-1) as JudgeRequest;
    expect(files).toHaveProperty(['src/coupons/discount.ts'], '');
    expect(files).not.toHaveProperty([CART]);
  });
});

describe('what the save that closes a mission gave', () => {
  const solve = async () => {
    show();
    await wait();
    openCart();
    type('// RIGHT\n');
    await save();
  };
  const SOLVED = 'Pasa lo que se revisa acá.';

  it('stays until the player asks for the next orders', async () => {
    await solve();
    expect(orders()).toHaveTextContent(SOLVED);
    expect(orders()).toHaveTextContent('$ 45.000antes $ 40.000');
    await click('Ver los pedidos de lo que sigue');
    expect(orders()).not.toHaveTextContent(SOLVED);
  });

  it('or until the next request is read, in the chat', async () => {
    await solve();
    await wait(5_000);
    expect(orders()).toHaveTextContent(SOLVED);
    openApp('Charla');
    await wait(500);
    expect(orders()).toHaveTextContent(SOLVED);
    await wait(15_000);
    expect(orders()).not.toHaveTextContent(SOLVED);
  });

  it('or as the goal in Primer Día', async () => {
    await solve();
    goal();
    expect(orders()).not.toHaveTextContent(SOLVED);
  });
});

it('going to a window that was already in front counts, by its launcher or by itself', async () => {
  const opened = () => {
    const loaded = loadProgress<LumenProjectEvent>(localStorage, 'solid');
    const events = loaded.status === 'ok' ? loaded.progress.engine.events : [];
    return events.flatMap((event) => (event.type === 'app.opened' ? [event.app] : []));
  };
  show();
  await wait();
  expect(opened()).toEqual([]);
  await click('Abrir Proyecto');
  expect(opened()).toEqual(['proyecto']);
  fireEvent.pointerDown(within(orders()).getByRole('heading', { name: /Carrito de Ana/ }));
  await wait();
  expect(opened()).toEqual(['proyecto', 'pedidos']);
});

describe('the judge', () => {
  it('says when it could not come, and tries again with what was waiting', async () => {
    load = () => Promise.reject(new Error('offline'));
    show();
    await wait();
    expect(project()).toHaveTextContent('No pudimos traer el compilador');
    expect(orders()).toHaveTextContent('no hay pedidos para mostrar');
    openCart();
    type('// RIGHT\n');
    await save();
    expect(goal()).toHaveTextContent('Que digan lo mismo');
    load = () => Promise.resolve();
    fireEvent.click(within(project()).getByRole('button', { name: 'Reintentar' }));
    await wait();
    expect(goal()).toHaveTextContent('La PR de Nico');
    expect(project()).not.toHaveTextContent('No pudimos traer');
  });

  it('says that it is coming', async () => {
    load = () => new Promise(() => {});
    show();
    await wait();
    expect(project()).toHaveTextContent('Preparando el compilador');
    expect(orders()).toHaveTextContent('Armando los pedidos');
    // There is something to do meanwhile.
    expect(orders()).toHaveTextContent('Carrito de Ana Ríos');
    await click('Leer la bienvenida del equipo');
    expect(screen.getByRole('dialog', { name: 'Navegador web' })).toBeInTheDocument();
  });
});

describe('a reload', () => {
  it('keeps what is typed and not saved, with its file open', async () => {
    show();
    await wait();
    openCart();
    type('// mine\n');
    // Not yet: a reload tells before it goes.
    window.dispatchEvent(new Event('pagehide'));
    await reload();
    expect(code()).toMatch(/^\/\/ mine/);
    expect(project()).toHaveTextContent('Sin guardar');
  });

  it('in the middle of a save, asks again and the mission goes on once', async () => {
    show();
    await wait();
    openCart();
    type('// RIGHT\n');
    hold = new Promise(() => {});
    await save();
    hold = null;
    await reload();
    expect(goal()).toHaveTextContent('La PR de Nico');
    const after = saved();
    await reload();
    expect(saved().effectSeq).toBe(after.effectSeq);
    expect(saved().world.before).toEqual(after.world.before);
    expect(goal()).toHaveTextContent('La PR de Nico');
  });

  it('with the progress ahead of the project, applies the effects that are missing', async () => {
    show();
    await wait();
    const before = localStorage.getItem('primer-dia.project.solid') ?? '';
    openCart();
    type('// RIGHT\n');
    await save();
    const { version, ...old } = JSON.parse(before) as SavedWorkspace & { version: number };
    const files = { ...old.world.files, [CART]: '// RIGHT' };
    cleanup();
    localStorage.setItem(
      'primer-dia.project.solid',
      JSON.stringify({ version, ...old, world: { ...old.world, files } }),
    );
    show();
    await wait();
    expect(saved().world).toMatchObject({ step: null, before: { [CART]: '// RIGHT' } });
  });

  it('knows when the code is gone, and restarts the act', async () => {
    show();
    await wait();
    openCart();
    type('// mine\n');
    await save();
    cleanup();
    expect(solidLost(fixture.chapter)).toBe(false);
    localStorage.removeItem('primer-dia.project.solid');
    expect(solidLost(fixture.chapter)).toBe(true);
    show({ restartOnOpen: true });
    await wait();
    openCart();
    expect(code()).toMatch(/^import/);
    expect(saved().world.step).toBe('act1/incident');
  });

  it('with no room, it says so and the game goes on', async () => {
    show();
    await wait();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    openCart();
    type('// mine\n');
    await wait(1_000);
    expect(project()).toHaveTextContent('no tiene lugar para guardar tu código');
    await save();
    expect(project()).toHaveTextContent('Todavía no.');
    setItem.mockRestore();
    type('// more\n');
    await wait(1_000);
    expect(project()).not.toHaveTextContent('no tiene lugar');
    expect(saved().world.drafts[CART]).toMatch(/^\/\/ more/);
  });
});

it('a reload after a loop does not run it again', async () => {
  show();
  await wait();
  openCart();
  type('// LOOP\n');
  await save();
  const before = asked.length;
  await reload();
  expect(orders()).toHaveTextContent('no hay pedidos para mostrar');
  expect(asked).toHaveLength(before);
});

it('the Playground has every order and no missions, and goes back to its code', async () => {
  show({ playground: true });
  await wait();
  expect(asked[0]?.orders.length).toBeGreaterThan(30);
  openCart();
  type('// mine\n');
  await save();
  expect(goal()).toHaveTextContent('un tercer proveedor de pagos');
  await click('Volver al código del final');
  await click('Sí, reiniciar');
  expect(code()).toMatch(/^import/);
  expect(loadWorkspace('solid', 'act5', Infinity)).toBeNull();
});

describe('ways out', () => {
  it('goes back to the start of the mission, or to what worked, and takes it back', async () => {
    show();
    await wait();
    openCart();
    type('// mine\n');
    await save();
    await click('Volver atrás');
    await click(/^Deshacer todo/);
    await click('Deshacer todo');
    expect(code()).toMatch(/^import/);
    expect(project()).toHaveTextContent('El código volvió a como estaba al empezar esto.');
    await click('Deshacer');
    expect(code()).toMatch(/^\/\/ mine/);
  });

  it('the last hint puts the team’s version, after asking, and there is no way back once it closes', async () => {
    show();
    await wait();
    openCart();
    type('// mine\n');
    const guide = goal();
    await click('Pedir ayuda');
    expect(within(guide).queryByRole('button', { name: /^Abrir/ })).toBeNull();
    await click('Pedir ayuda');
    await click('Abrir create-order.ts, línea 24');
    expect(editor().state.doc.lineAt(editor().state.selection.main.head).number).toBe(24);
    goal();
    await click('Pedir ayuda');
    await click('Aplicar esta solución');
    expect(goal()).toHaveTextContent('Reemplaza tu proyecto por el del equipo.');
    await click('Sí, reemplazarlo');
    expect(goal()).toHaveTextContent('La PR de Nico');
    expect(screen.getByRole('treeitem', { name: /^discount\.ts/ })).toBeInTheDocument();
    // The mission closed with it: the player's old code would break the next one.
    expect(project()).toHaveTextContent('Pusimos la versión del equipo. La historia sigue');
    expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull();
  });

  it('restarting the act brings its project back, also with a save on its way', async () => {
    show();
    await wait();
    openCart();
    type('// RIGHT\n');
    let go = () => {};
    hold = new Promise((resolve) => (go = resolve));
    await save();
    goal();
    await click('Reiniciar acto');
    await click('Sí, reiniciar');
    go();
    await wait();
    expect(goal()).toHaveTextContent('Que digan lo mismo');
    expect(code()).toMatch(/^import/);
    expect(saved().world.step).toBe('act1/incident');
    expect(orders()).toHaveTextContent('El carrito dice$ 40.000');
  });
});

describe('a pull request', () => {
  const toPull = async () => {
    show();
    await wait();
    openCart();
    type('// RIGHT\n');
    await save();
    fireEvent.click(screen.getByRole('tab', { name: /Pull request de Nico/ }));
    await wait();
  };

  it('is read, predicted, decided and compared, and stays after its mission', async () => {
    await toPull();
    expect(project()).toHaveTextContent('Nico propone cambiar 4 archivos');
    fireEvent.click(screen.getByRole('radio', { name: 'En la que tiene la PR' }));
    await click('Es lo que creo');
    await closePull();
    expect(project()).toHaveTextContent('Dijiste: «En la que tiene la PR». Mirá qué pasó.');
    expect(screen.getByRole('region', { name: 'Con la pull request' })).toHaveTextContent(
      /3 archivos5 lugares.*Pasan los 2 tests/,
    );
    expect(screen.getByRole('region', { name: 'Sin la pull request' })).toHaveTextContent(
      '2 archivos3 lugares',
    );
    expect(goal()).toHaveTextContent('La factura');
    // The player's project is not touched.
    expect(saved().world.files[CART]).toMatch(/^\/\/ RIGHT/);
  });

  it('a reload after deciding goes on with the comparison', async () => {
    await toPull();
    fireEvent.click(screen.getByRole('radio', { name: 'En la que tiene la PR' }));
    await click('Es lo que creo');
    load = () => new Promise(() => {});
    fireEvent.click(button('Mergear'));
    load = () => Promise.resolve();
    await reload();
    expect(goal()).toHaveTextContent('La factura');
  });
});

describe('from act to act', () => {
  it('the next one brings its own project, and a jump too', async () => {
    show();
    await wait();
    openCart();
    type('// RIGHT\n');
    await save();
    fireEvent.click(screen.getByRole('tab', { name: /Pull request/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'En la que tiene la PR' }));
    await click('Es lo que creo');
    await closePull();
    fireEvent.click(screen.getByRole('tab', { name: 'Código' }));
    type('// RIGHT\n');
    await save();
    goal();
    await click(/^Seguir: Acto 2/);
    expect(loadWorkspace('solid', 'act2', Infinity)?.world).toMatchObject({
      step: 'act2/incident',
      orders: ['sunday-22-00'],
      pullRequests: {},
    });
    expect(screen.queryByRole('tab', { name: /Pull request/ })).toBeNull();

    cleanup();
    jumpToAct(fixture.chapter, 1, () => localStorage.removeItem('primer-dia.project.solid'));
    show();
    await wait();
    expect(goal()).toHaveTextContent('A las nueve');
    // Its solution has two halves: the test that fails, and the rest.
    await click('Pedir ayuda');
    await click('Aplicar primero el test que falla');
    await click('Sí, reemplazarlo');
    expect(saved2().world.files['src/coupons/discount.test.ts']).toBeDefined();
  });
});
const saved2 = () => loadWorkspace('solid', 'act2', Infinity) as SavedWorkspace;
