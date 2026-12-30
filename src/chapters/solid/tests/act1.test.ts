import { describe, expect, it } from 'vitest';
import { commentFor, CHANGES, NOT_YET } from '../../../../reference/solid/checks/comments.ts';
import { STEPS } from '../../../../reference/solid/checks/index.ts';
import type { CaseInfo } from '../../../../reference/solid/checks/types.ts';
import { allActs, buy, purchaseOf, shopView, solidContent, wikiPages } from '..';
import { applyTeam, expectPlaces, lastHint, playFrom, stateOf, type Play } from './acts';
import { atM11, bring, last, playOn, ship, WELCOME, WHY } from './act1';
import { ALL_CASES, idOf } from './reference';

/*
 * The Prologue and Act 1, as the script has them (sections 2 and 3): each mission closes with a
 * change in production, that the reviewer read by the principle.
 */

const CART = 'src/cart/cart-summary.ts';
const INVOICE = 'src/invoices/invoice.ts';
const RIGHT = 'act1/cart/exported-from-the-checkout';
const COPIED = 'act1/cart/copied-cap';

describe('the Prologue', () => {
  it('begins with who she is, what the team does and one thing to read, and then the ticket', () => {
    const play = playFrom();
    expect(play.chat).toHaveLength(3);
    expect(play.chat[0]).toMatch(/^marina: ¡Hola! Soy Marina, la tech lead del equipo API/);
    expect(play.chat[2]).toContain(WELCOME);
    expect(play.map).toBeNull();
    // Nobody is asked before they looked around.
    expect(play.question).toBeUndefined();
    play.emit({ type: 'chat.caughtUp' }, { type: 'app.opened', app: 'proyecto' });
    expect(play.mission).toBe('P.1');
    expect(play.emit({ type: 'wiki.opened', url: WELCOME })).toEqual([
      'marina: ¿Cómo vas? ¿Pudiste leer la Wiki y abrir el proyecto?',
    ]);
    const said = play.answer('p-ready', 'yes');
    expect(said[0]).toMatch(/^marina: ¡Genial!/);
    expect(said[2]).toMatch(/^caro: Ticket #1187/);
    // The whole request, with where to try it: nothing of it waits for a window to be open.
    expect(said[5]).toContain('`npm run dev`');
    expect(said[6]).toContain('«Cómo llega un cambio a producción»');
    expect(
      play.state.transcript.filter((entry) => 'to' in entry && entry.to === 'tickets'),
    ).toMatchObject([{ from: 'caro', attachment: 'ana-cart' }, { from: 'marina' }]);
    expect(solidContent.attachments['ana-cart']?.view).toMatchObject({ total: 40000 });
  });

  it('the Wiki tells the cap once the first ticket closes, and not before', () => {
    const page = (done: string[]) => wikiPages({ act: 1, mission: 'M1.1', done })[0]?.source ?? '';
    expect(page([])).toContain('hace 2 semanas');
    expect(page([])).toContain('`confirmationFor(order)`');
    expect(page([])).not.toMatch(/tope|remindCart/);
    expect(page(['M1.1'])).toMatch(/Última edición: hoy[^]*con un tope de \$ 5\.000/);
  });
});

describe('every solution of the reference, in its pull request', () => {
  const cases = ALL_CASES.filter(({ step }) => step.startsWith('act1/'));
  const MISSION: Record<string, string> = {
    'act1/cart': 'M1.1',
    'act1/invoice': 'M1.2',
    'act1/challenge': 'M1.challenge',
  };

  async function check(info: CaseInfo) {
    const id = idOf(info);
    const play = await playOn(info.from);
    const mission = MISSION[info.step] ?? '';
    expect(play.mission, id).toBe(mission);
    // Nothing to change: it has its own test.
    if (info.name === 'already-done') return;
    bring(play, id);
    await play.publish();
    const verdict = last(play);
    if (info.failsOn?.includes('tests-pass')) {
      expect.soft(play.pull?.runs.at(-1), id).toMatchObject({ result: 'failed', current: 1 });
      expect.soft(verdict, id).toBeUndefined();
      return;
    }
    if (info.failsOn) {
      expect.soft(verdict?.kind, id).toBe('changes');
      const [reason] = info.remarks ?? [];
      if (reason) {
        expect.soft(verdict?.summary, id).toBe('Te dejé un comentario en la línea.');
        expect.soft(verdict?.notes, id).toHaveLength(1);
        const [note] = verdict?.notes ?? [];
        expect.soft(note?.id, id).toBe(reason);
        // The words are the script's: only what is between braces is of this code.
        const [start = ''] = CHANGES[reason]?.[0][0]?.split('{') ?? [];
        expect.soft(note?.text.startsWith(start), id).toBe(true);
        expect.soft(note?.text, id).not.toMatch(/[{}]/);
      } else {
        const order = STEPS.find((step) => step.id === info.step)?.checks.map((one) => one.id);
        const first = order?.find((one) => info.failsOn?.includes(one)) ?? '';
        expect.soft(verdict?.notes, id).toEqual([]);
        expect.soft(verdict?.summary.split('\n\n')[0], id).toBe(NOT_YET[first]);
      }
      expect.soft(play.mission, id).toBe(mission);
      return;
    }
    if (mission !== 'M1.challenge') {
      expect.soft(verdict?.kind, id).toBe('question');
      play.answerReview(WHY[mission] ?? '');
    }
    const approval = last(play);
    // What is put beside it was run, and says what happened.
    const [own, other] = play.world.whatIfs[play.pull?.number ?? 0]?.columns ?? [];
    expect.soft(own?.isRight, id).toBe(true);
    expect.soft(other?.isRight, id).toBe(false);
    expect.soft(own?.says, id).not.toEqual(other?.says);
    if (info.step === 'act1/cart') {
      expect
        .soft(
          own?.says.map(({ value }) => value),
          id,
        )
        .toEqual(['$ 42.000', '$ 42.000']);
      expect
        .soft(
          other?.says.map(({ value }) => value),
          id,
        )
        .toEqual(['$ 45.000', '$ 42.000']);
    }
    if (info.step === 'act1/challenge') {
      expect.soft(own?.says[0]?.value, id).toBe('$ 5.000');
      expect.soft(other?.title, id).toBe('Como estaba antes de este ticket');
    }
    // Nobody is sent to a file that is not in their project.
    for (const { file } of [
      ...(own?.edits ?? []),
      ...(info.step === 'act1/challenge' ? (other?.edits ?? []) : []),
    ])
      expect.soft(Object.keys(play.pull?.head ?? {}), id).toContain(file);
    expect.soft(approval, id).toMatchObject({
      kind: 'approved',
      summary: 'Aprobada 👏 Mergeala cuando quieras.',
    });
    expect
      .soft(
        approval?.notes.map((note) => note.id),
        id,
      )
      .toEqual(info.remarks);
    // It waits for the player, and the story too.
    expect.soft(play.mission, id).toBe(mission);
    play.merge();
    expect.soft(play.mission, id).not.toBe(mission);
    expect.soft(play.world.release.production.files, id).toEqual(play.world.release.main);
  }

  for (const step of Object.keys(MISSION))
    it(
      step,
      async () => {
        for (const info of cases.filter((one) => one.step === step)) await check(info);
      },
      180_000,
    );
});

describe('M1.1', () => {
  it('saving changes nothing in production, and closes nothing', async () => {
    const play = atM11();
    bring(play, RIGHT);
    expect(await play.save()).toEqual([]);
    expect(play.world.judged).toMatchObject({ passes: true });
    expect(play.mission).toBe('M1.1');
    expect(play.world.release.production.files).toBe(play.world.release.main);
  });

  it('three copies in a row get more detail each time, and another mistake starts again', async () => {
    const play = atM11();
    play.local();
    const heard: string[] = [];
    for (const id of [COPIED, 'act1/cart/copied-function', 'act1/cart/copied-with-if']) {
      bring(play, id);
      await play.publish();
      heard.push(last(play)?.summary ?? '');
      const [note] = last(play)?.notes ?? [];
      expect(note?.text).toBe(
        commentFor(
          {
            reason: 'cap-twice',
            file: '',
            line: 0,
            names: { otro: '`api/src/checkout/create-order.ts`' },
          },
          heard.length - 1,
        ).join('\n\n'),
      );
      expect(note?.lines.at(-1)?.number).toBe(note?.line);
    }
    expect(heard).toEqual([
      'Te dejé un comentario en la línea.',
      'Cerca. Mirá el comentario.',
      'Vamos de nuevo, con más detalle.',
    ]);
    // The entry that the third one names is there from the first.
    expect(play.state.manual).toContain('one-rule-many-copies');
    bring(play, 'act1/cart/shared-cap-copied-sum');
    await play.publish();
    expect(last(play)).toMatchObject({
      summary: 'Te dejé un comentario en la línea.',
      notes: [{ id: 'sum-twice' }],
    });
    // Whoever lived it is not asked.
    bring(play, RIGHT);
    await play.publish();
    expect(last(play)?.kind).toBe('approved');
    expect(play.pull?.reviews.map(({ kind }) => kind)).not.toContain('question');
  }, 60_000);

  it('both ways end with the same lesson: one change against a cart that nobody remembered', async () => {
    const copied = atM11();
    copied.local();
    bring(copied, COPIED);
    await copied.publish();
    expect(Object.keys(copied.world.whatIfs)).toEqual([]);
    const said = await ship(copied, RIGHT);
    const right = atM11();
    right.local();
    const same = await ship(right, RIGHT);

    expect(said).toEqual(same);
    expect(said[0]).toMatch(/^caro: ¡Ya lo veo bien!/);
    expect(said[1]).toMatch(/^nico: El tope lo puse yo/);
    const whatIfOf = (play: Play) => play.world.whatIfs[318];
    expect(whatIfOf(copied)?.columns.map(({ title }) => title)).toEqual([
      'Tu versión',
      'Tu primera versión',
    ]);
    expect(whatIfOf(right)?.columns).toEqual([
      expect.objectContaining({
        title: 'Tu versión',
        edits: [
          {
            file: 'api/src/checkout/create-order.ts',
            line: 5,
            before: 'const MAX_COUPON_DISCOUNT = 5000;',
            after: 'const MAX_COUPON_DISCOUNT = 8000;',
          },
        ],
        says: [
          { label: 'El carrito dice', value: '$ 42.000' },
          { label: 'Se cobran', value: '$ 42.000' },
        ],
      }),
      expect.objectContaining({
        title: 'Con el tope copiado en el carrito',
        says: [
          { label: 'El carrito dice', value: '$ 45.000' },
          { label: 'Se cobran', value: '$ 42.000' },
        ],
      }),
    ]);
  }, 60_000);

  it('asks why until it is right, and a change after answering is not asked again', async () => {
    const play = atM11();
    bring(play, RIGHT);
    await play.publish();
    play.answerReview('always-join');
    expect(last(play)?.question).toMatchObject({ answered: false, tried: ['always-join'] });
    play.answerReview('two-files');
    expect(last(play)?.kind).toBe('approved');
    play.write(CART, (text) => `${text}// una nota\n`);
    await play.publish();
    expect(last(play)?.kind).toBe('approved');
    expect(play.pull?.canMerge).toBe(true);
  });

  it('tells what a change does wrong with its numbers, and a red CI is nobody’s to read', async () => {
    const play = atM11();
    play.local();
    play.write(CART, (text) => `${text}\n`);
    await play.publish();
    expect(last(play)?.summary).toBe(
      `${NOT_YET['cart-equals-charge']}\n\nCon 2 Lámparas, VERANO20: el carrito dice $ 40.000 y se cobran $ 45.000.`,
    );
    play.write(CART, (text) => text.replace('findCoupon(', 'findCupon('));
    await play.publish();
    expect(play.pull?.runs.at(-1)?.result).toBe('failed');
    expect(play.pull?.runs.at(-1)?.steps[0]?.log).toContain('api/src/cart/cart-summary.ts(');
    expect(play.pull?.reviews).toHaveLength(1);
  });

  it('ticks its steps by what happens, in any order', async () => {
    const play = atM11();
    const done = () => {
      const { missions } = allActs.acts[1] ?? { missions: [] };
      const ctx = {
        world: play.world,
        events: play.state.events,
        missionEvents: play.state.events.slice(play.state.missionStart),
      } as never;
      return (missions[0]?.steps ?? []).filter((one) => one.done(ctx)).map(({ id }) => id);
    };
    expect(done()).toEqual([]);
    play.visit('/carrito/7f3k', 'local');
    bring(play, COPIED);
    await play.save();
    expect(done()).toEqual([]);
    play.visit('/carrito/7f3k', 'local');
    expect(done()).toEqual(['fix']);
    play.local();
    await play.publish();
    expect(done()).toEqual(['local', 'fix', 'pull']);
    bring(play, RIGHT);
    await play.publish();
    expect(done()).toEqual(['local', 'fix', 'pull', 'review']);
  });

  it('a nudge for whoever looks at production, never runs the store or never sends it', async () => {
    const play = atM11();
    play.visit('/carrito/7f3k');
    bring(play, RIGHT);
    await play.save();
    expect(play.visit('/carrito/7f3k')).toEqual([
      expect.stringMatching(/^marina: En producción sigue lo de antes/),
    ]);
    expect(play.visit('/carrito/7f3k')).toEqual([]);
    expect(play.wait(95_000)).toEqual([expect.stringMatching(/^marina: ¿Lo viste andando\?/)]);
    expect(play.wait(95_000)).toEqual([expect.stringMatching(/^marina: Si ya te cierra/)]);
    expect(play.wait(300_000)).toEqual([]);

    const other = atM11();
    other.local();
    bring(other, RIGHT);
    await other.save();
    expect(other.wait(95_000)).toEqual([expect.stringMatching(/^marina: Si ya te cierra/)]);
  });

  it('three hints with their places, and the solution stays in the notebook', async () => {
    const play = atM11();
    expectPlaces(play);
    expect(lastHint(play)).toContain('const discount = couponDiscount(cart)');
    bring(play, COPIED);
    await play.save();
    expect(await applyTeam(play)).toEqual([]);
    expect(play.world.files).toEqual(stateOf(RIGHT).files);
    expect(play.world.release).toMatchObject({ branch: null, pulls: [] });
    expect(play.mission).toBe('M1.1');
  });

  it('in the notebook, purchases pile up with what the code charges, until the store goes down', async () => {
    const play = atM11();
    play.local();
    bring(play, COPIED);
    play.write(CART, (text) => text.replaceAll('5000', '8000'));
    await play.save();
    const orders = play.world.judged?.status === 'done' ? play.world.judged.orders : [];
    const purchase = purchaseOf('ana-cart', orders);
    expect(purchase).toMatchObject({ discount: 5000, total: 45000 });
    if (!purchase) return;
    const first = buy(play.world, purchase);
    const second = buy(first.world, purchase);
    expect([first.id, second.id]).toEqual([2072, 2073]);
    expect(second.world.placed.map(({ placedAt }) => placedAt)).toEqual([
      '2027-01-14',
      '2027-01-14',
    ]);
    expect(shopView({ kind: 'invoices' }, [], second.world.placed)).toMatchObject({
      rows: [
        { number: 2073 },
        { number: 2072 },
        { number: 2071, total: 45000 },
        {},
        {},
        {},
        {},
        {},
      ],
    });
    expect(
      shopView({ kind: 'order', sample: 'order-2072' }, [], second.world.placed),
    ).toMatchObject({ number: 2072, total: 45000, day: '2027-01-14' });
  });
});

describe('M1.2', () => {
  it('after three saves that change both, she says where to look', async () => {
    const play = await playOn('act1/cart/shared-rule');
    bring(play, 'act1/invoice/both-changed');
    expect(await play.save()).toEqual([]);
    expect(await play.save()).toEqual([]);
    expect(await play.save()).toEqual([expect.stringMatching(/pero mirá el mail en local/)]);
    expect(await play.save()).toEqual([]);
  });

  it('its solution goes on from where the player left the rule, and closes with the name', async () => {
    for (const from of [RIGHT, 'act1/cart/shared-rule']) {
      const play = await playOn(from);
      expectPlaces(play);
      expect(lastHint(play)).toContain('order-summary.ts');
      await applyTeam(play);
      const touched = Object.keys(play.world.files).filter(
        (path) => play.world.files[path] !== play.world.before[path],
      );
      expect(touched, from).toHaveLength(3);
      await play.publish();
      play.answerReview('two-owners');
      const said = play.merge();
      expect(said[2]).toContain('tiene nombre: SRP');
      expect(play.state.manual).toContain('srp');
      expect(play.mission).toBe('M1.challenge');
    }
  }, 60_000);
});

describe('the challenge', () => {
  it('names no cause, and compares with how it was once it is approved', async () => {
    const play = await playOn('act1/invoice/on-exported-from-the-checkout');
    expect(play.chat.slice(-3)).toEqual([
      expect.stringMatching(/^vera: Ticket #1195/),
      expect.stringContaining('/admin/facturas'),
      expect.stringMatching(/^marina: Este miralo vos/),
    ]);
    expect(play.chat.slice(-3).join()).not.toMatch(/regla|tope|diciembre/);
    expect(play.question?.asked).toBeFalsy();
    expectPlaces(play);
    await applyTeam(play);
    await play.publish();
    expect(last(play)?.kind).toBe('approved');
    expect(
      play.world.whatIfs[320]?.columns.map(({ title, says }) => [title, says[0]?.value]),
    ).toEqual([
      ['Tu versión', '$ 5.000'],
      ['Como estaba antes de este ticket', '$ 8.000'],
    ]);
    const said = play.merge();
    expect(said.map((line) => line.split(':')[0])).toEqual(['vera', 'nico', 'marina', 'marina']);
    expect(play.state).toMatchObject({ actDone: true, finished: false });
    expect(play.state.manual).toContain('stored-or-worked-out');
  });

  it('a condition by date is sent back with what it does when the cap changes', async () => {
    const play = await playOn('act1/invoice/discount-apart');
    bring(play, 'act1/challenge/date-condition');
    await play.publish();
    expect(last(play)?.notes[0]).toMatchObject({ id: 'date-chooses', file: `api/${INVOICE}` });
    expect(last(play)?.notes[0]?.text).toContain('$ 8.000');
  });

  it('is another one for whoever fixed it before: why it adds up now', async () => {
    const play = await playOn('act1/invoice/reads-the-order-already');
    expect(play.chat.slice(-3)).toEqual([
      expect.stringMatching(/tiene nombre: SRP/),
      expect.stringMatching(/^vera: Estoy cerrando noviembre y tengo una duda/),
      expect.stringMatching(/^marina: Que ahora cierre es por tu cambio en la factura/),
    ]);
    expect(play.goal).toMatch(/^Comprobá/);
    // First they look, and then they are asked.
    for (const id of [1893, 1907, 2071]) expect(play.visit(`/admin/facturas/${id}`)).toEqual([]);
    expect(play.visit('/admin/facturas/1931')).toEqual([
      expect.stringMatching(/^marina: ¿Viste\? Cierran todas/),
    ]);
    expect(play.hint()[0]).toMatch(/^Los datos del pedido no cambiaron/);
    play.reload();
    expect(play.answer('m1c-why', 'database')).toEqual([expect.stringMatching(/La copia vive/)]);
    const said = play.answer('m1c-why', 'stored');
    expect(said[0]).toMatch(/^marina: Exacto: la factura lee/);
    expect(said[1]).toMatch(/^vera: Ahora entiendo/);
    expect(play.state.actDone).toBe(true);
  });
});

describe('what she says is true of that code', () => {
  it('the cap in each coupon takes two lines, and both are there', async () => {
    const play = await playOn('act1');
    bring(play, 'act1/cart/cap-in-each-coupon');
    await play.publish();
    play.answerReview('two-files');
    const { about, columns } = play.world.whatIfs[318] ?? {};
    expect(about).toContain('las líneas que hacían falta');
    expect(columns?.[0]?.edits.map(({ after }) => after)).toEqual([
      "{ code: 'VERANO20', percent: 20, maxDiscount: 8000 },",
      "{ code: 'BIENVENIDA10', percent: 10, maxDiscount: 8000 },",
    ]);
    expect(
      last(play)
        ?.notes.map(({ text }) => text)
        .join(),
    ).not.toMatch(/una línea/);
  });

  it('a version that got worse later is not called the first one', async () => {
    const play = await playOn('act1');
    bring(play, RIGHT);
    await play.publish();
    play.answerReview('two-files');
    bring(play, COPIED);
    await play.publish();
    bring(play, RIGHT);
    await play.publish();
    expect(play.world.whatIfs[318]?.columns[1]?.title).toBe('Una versión tuya de antes');
  });

  it('of a table of caps by date, what happens if somebody writes over a row', async () => {
    const play = await playOn('act1/invoice/discount-apart');
    bring(play, 'act1/challenge/caps-by-date');
    await play.publish();
    expect(last(play)?.notes[0]?.text).toContain('Si alguien cambia el número del tope');
    bring(play, 'act1/challenge/stored-discount');
    await play.publish();
    const other = play.world.whatIfs[320]?.columns[1];
    expect(other).toMatchObject({ title: 'Tu primera versión', note: 'Otra factura que no suma.' });
    expect(other?.edits[0]?.before).toBe("{ from: '2026-12-09', max: 5000 },");
  });

  it('of the invoice, what one more line for the email does: theirs, and an `if`', async () => {
    const play = await playOn('act1/cart/shared-rule');
    bring(play, 'act1/invoice/flag');
    await play.publish();
    bring(play, 'act1/invoice/discount-apart');
    await play.publish();
    const columns = play.world.whatIfs[319]?.columns;
    expect(columns?.map(({ title, says }) => [title, ...says.map(({ value }) => value)])).toEqual([
      ['Tu versión', 'La dice', 'Sigue igual'],
      ['Tu primera versión', 'La dice', 'También la dice'],
    ]);
  });

  it('asks once if they saw it running, and once how they tried it, and stops nothing', async () => {
    const play = atM11();
    const EMPTY = '**Ticket:** #1187\n\n**Qué cambia:** \n\n**Cómo lo probé:**';
    bring(play, COPIED);
    await play.publish('api: uno', EMPTY);
    expect(last(play)?.summary).toContain('¿La viste andando en local?');
    bring(play, 'act1/cart/copied-function');
    await play.publish();
    expect(last(play)?.summary).toContain('En «Cómo lo probé» no pusiste nada');
    bring(play, RIGHT);
    await play.publish();
    expect(last(play)).toMatchObject({
      kind: 'approved',
      summary: 'Aprobada 👏 Mergeala cuando quieras.',
    });
  });
});

describe('reloads and ways back', () => {
  it('goes on in the middle of the CI, of the review and of the question', async () => {
    const play = atM11();
    bring(play, RIGHT);
    await play.push();
    expect(play.pull?.runs[0]?.result).toBe('running');
    play.reload();
    play.wait(9_000);
    expect(play.pull).toMatchObject({ runs: [{ result: 'passed' }], reviews: [] });
    play.reload();
    play.wait(9_000);
    expect(last(play)?.kind).toBe('question');
    play.reload();
    play.answerReview('two-files');
    play.reload();
    play.merge();
    expect(play.mission).toBe('M1.2');
  });

  it('going back to the start of the mission closes what was sent, and it can be sent again', async () => {
    const play = atM11();
    bring(play, COPIED);
    await play.publish();
    await play.restart();
    expect(play.world.files).toEqual(stateOf('act1').files);
    expect(play.pull?.status).toBe('closed');
    await ship(play, RIGHT);
    expect(play.mission).toBe('M1.2');
    expect(play.pull?.number).toBe(319);
  });
});
