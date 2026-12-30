import { describe, expect, it } from 'vitest';
import {
  costOf,
  judgeSource,
  manualEntry,
  solidContent,
  solidPlayground,
  type JudgeRequest,
  type Judgement,
} from '..';
import { createNodeJudge } from '../../../simulators/typescript/node';
import {
  closes,
  decide,
  expectPlaces,
  getsOnly,
  lastHint,
  playFrom,
  stateOf,
  applyTeam,
  verdict,
  write,
} from './acts';

const SLIP = 'src/warehouse/packing-slip.ts';
const SHARED = 'src/documents/render-document.ts';
const CLOSING = 'src/invoices/invoice-closing.ts';
const REMINDER = 'src/emails/abandoned-cart.ts';
const TEAM = 'slip-taken-out';

const atM51 = () => () => Promise.resolve(playFrom(5));
const atM52 =
  (from = '') =>
  async () => {
    const play = playFrom(5);
    await write(play, `act5/gift/${from || TEAM}`);
    expect(play.mission).toBe('M5.2');
    return play;
  };
const atM53 =
  (from = '') =>
  async () => {
    const [gift = TEAM, footer = 'invoice-taken-out'] = from ? from.split(' ') : [];
    const play = await atM52(gift)();
    await write(play, `act5/footer/${footer}`);
    expect(play.mission).toBe('M5.3');
    return play;
  };
const atChallenge =
  (from = '') =>
  async () => {
    const play = await atM53(from)();
    decide(play, 'act5/pr', ['m53-predict', 'none'], 'closed');
    expect(play.mission).toBe('M5.challenge');
    return play;
  };

describe('M5.1', () => {
  it('opens the act on its own, and is silent until something changes', async () => {
    const play = playFrom(5);
    expect(play.chat.slice(-2)).toEqual([
      expect.stringMatching(/^caro: Una clienta mandó un regalo/),
      expect.stringMatching(/^nico: El mail, la factura y ese papel salen/),
    ]);
    expect(play.state.manual).toEqual(expect.arrayContaining(['isp', 'lsp', 'ocp']));
    expect(await play.save()).toEqual([]);
    play.write(SLIP, (text) => text.replace('para preparar', 'para armar'));
    expect(await play.save()).toEqual([
      'caro: El papel del regalo todavía dice «2 x Lámpara: $ 50.000».',
    ]);
  });

  it('closes by whether the packing slip left the shared function', async () => {
    await closes(atM51, 'act5/gift', [
      ['sixth-option', /^nico: Quedó, con una cosa más adentro/],
      ['optional-option', /^nico: Quedó, con una cosa más adentro/],
      ['slip-taken-out', /^nico: Ese papel ya no depende/],
      ['three-documents', /^nico: Ese papel ya no depende/],
    ]);
  });

  it('says one thing of each mistake', async () => {
    await getsOnly(atM51, 'act5/gift', [
      ['gift-inside-the-function', /^vera: La factura de un regalo salió distinta/],
      ['products-hidden', /^caro: Del depósito preguntan qué va en el paquete/],
    ]);
    const play = playFrom(5);
    play.write(SHARED, (text) => text.replace("'Tu pedido llega a tu domicilio.'", "'Llega.'"));
    expect(await play.save()).toEqual([
      expect.stringMatching(/^caro: Cambió el mail de confirmación/),
    ]);
  });
});

describe('M5.2', () => {
  it('closes by where the last line went', async () => {
    await closes(atM52, 'act5/footer', [
      [
        'on-sixth-option',
        /^nico: Anda\. `renderDocument` ya va por siete opciones/,
        'sixth-option',
      ],
      [
        'on-optional-option',
        /^nico: Anda\. `renderDocument` ya va por siete opciones/,
        'optional-option',
      ],
      ['on-slip-taken-out', /^nico: Anda\. `renderDocument` ya va por seis opciones/],
      ['on-three-documents', /^nico: Quedó todo en facturas/, 'three-documents'],
      ['invoice-taken-out', /^nico: Quedó todo en facturas/],
      ['last-line-replaced', /^nico: Anda\. Ahora la factura pisa la última línea/, 'sixth-option'],
    ]);
  });

  it('says one thing of each mistake', async () => {
    await getsOnly(atM52, 'act5/footer', [
      [
        'every-document',
        /^caro: .* el mail le dice «Cambios: 30 días con el ticket de regalo»\. Eso/,
      ],
      ['added-at-the-end', /^vera: Quedaron las dos líneas/],
      ['gift-first', /^vera: Una empresa que retira en el local tiene/],
      [
        'slip-too',
        /^caro: Del depósito me mandan un papel que dice «Se suma a la cuenta/,
        'sixth-option',
      ],
    ]);
    const play = await atM52()();
    const { files } = stateOf('act5/footer/invoice-taken-out');
    play.bring(files);
    play.write(CLOSING, (text) => text.replace('if (order.gift)', 'if (false)'));
    expect(await play.save()).toEqual([
      'vera: Falta alguno de los tres casos: empresa, retiro o regalo.',
    ]);
    play.bring(files);
    play.write(CLOSING, (text) => text.replace('Se suma a la cuenta', 'Va a la cuenta'));
    expect(await play.save()).toEqual([
      'vera: Una factura termina con «Va a la cuenta de tu empresa». Tiene que ir con las palabras que te pasé.',
    ]);
    play.bring(files);
    play.write(SLIP, (text) => text.replace('${line.name}', '${line.name}: $ ${line.price}'));
    expect(await play.save()).toEqual([
      'caro: La factura salió bien, y se rompió el papel del paquete.',
    ]);
    play.bring(files);
    play.write('src/invoices/invoice.ts', (text) => text.replace('IVA incluido', 'IVA'));
    expect(await play.save()).toEqual([
      'vera: Cambió algo más en la factura. Solo tenía que cambiar la última línea.',
    ]);
  });
});

describe('M5.3', () => {
  it('Lucía compares it with the documents only if one left', async () => {
    expect((await atM53()()).chat.at(-1)).toMatch(/más directo, como lo que hiciste con los/);
    expect((await atM53('sixth-option on-sixth-option')()).chat.at(-1)).toMatch(
      /Es más directo\.$/,
    );
  });

  it('Vera writes when the card opens, before the question, and both decisions go on', async () => {
    for (const [decision, says] of [
      ['closed', /^lucia: Listo, cerrada\./],
      ['merged', /^lucia: Uh, el reintento le dice «rechazada»/],
    ] as const) {
      const play = await atM53()();
      const { files } = play.world;
      expect(play.world.orders).toEqual(['normal']);
      expect(play.openPullRequest('act5/pr')).toEqual([
        expect.stringMatching(/^vera: Otra cosa\. El banco ahora deja algunas tarjetas/),
        expect.stringMatching(/^nico: Antes de decidir: cuando una tarjeta quede/),
      ]);
      expect(play.world.orders).toEqual(['card-in-review', 'normal']);
      expect(play.answer('m53-predict', 'with')).toEqual(['nico: Anotado. Decidí y lo vemos.']);
      play.decide('act5/pr', decision);
      play.reload();
      expect(play.compare('act5/pr')).toEqual([
        expect.stringMatching(says),
        expect.stringMatching(/^caro: Los mayoristas pasan a tener 15 % menos/),
        expect.stringMatching(/^vera: En sus facturas/),
      ]);
      expect(play.world.files).toEqual(files);
    }
  });

  it('its table says what each version really does', async () => {
    const judge = createNodeJudge<JudgeRequest, Judgement>(judgeSource);
    const table = solidContent.desks['M5.3']?.pullRequest?.conclusion ?? '';
    const cells = (row: string) =>
      (table.split('\n').find((line) => line.startsWith(`| ${row} `)) ?? '')
        .split('|')
        .slice(2, -1)
        .map((cell) => cell.replaceAll('*', '').trim());
    const words: Record<string, string> = { pending: 'Espera', rejected: 'Rechazada' };
    for (const [at, name] of ['on-closed', 'on-merged-one-forgotten', 'on-merged'].entries()) {
      const { before, files } = stateOf(`act5/pr-next/${name}`);
      const asked = { act: 'act5', step: null, red: null, orders: ['card-in-review'] } as const;
      const result = await judge.ask({ ...asked, files, before });
      if (result?.status !== 'done') throw new Error(name);
      const { errors, tests, cost, orders } = result.answer;
      const all = tests.files.flatMap((file) => file.tests);
      const passed = all.filter(({ status }) => status === 'passed').length;
      const says = (row: string) =>
        words[String(orders[0]?.rows.find(({ id }) => id === row)?.facts['payment'])];
      expect.soft(errors, name).toEqual([]);
      expect.soft(cells('Tests')[at], name).toBe(`${passed} de ${all.length}`);
      expect.soft(cells('Cambios')[at], name).toMatch(new RegExp(`^${cost.files}: `));
      expect.soft(cells('Al pagar')[at], name).toBe(says('payment'));
      expect.soft(cells('Al reintentar')[at], name).toBe(says('retry'));
    }
    judge.dispose();
  });
});

describe('the challenge of Act 5', () => {
  it('closes by where the discount went', async () => {
    for (const [name, says, from] of [
      ['rule-apart', /^nico: El 15 vive en su archivo/, ''],
      ['inside-the-coupon', /^nico: Anda, y son tres líneas/, ''],
      ['chooser', /^nico: Tocaste 7 archivos y cada función/, ''],
      ['on-sixth-option', /^nico: El 15 vive en su archivo/, 'sixth-option on-sixth-option'],
      ['copied-in-four-places', /^nico: Anda\. El 15 % quedó escrito en 4 archivos/, ''],
    ] as const) {
      const { said, play } = await verdict(atChallenge(from), `act5/challenge/${name}`);
      expect
        .soft(said, name)
        .toEqual([
          expect.stringMatching(says),
          expect.stringMatching(/^nico: Con esto cerramos el mes/),
          expect.stringMatching(/^caro: Probé carrito, cobro, mail y panel/),
        ]);
      expect.soft(play.state.finished, name).toBe(true);
    }
  });

  it('says one thing of each mistake', async () => {
    await getsOnly(atChallenge, 'act5/challenge', [
      ['under-the-cap', /^caro: A un mayorista con \$ 50\.000 en lámparas/],
      ['only-the-charge', /^caro: .* y le cobramos otro\. Esto ya lo viví\.$/],
      ['recalculated-in-the-invoice', /^vera: Una factura de diciembre dice \$ 7\.500 de/],
      ['panel-left-out', /^caro: En Ventas abrieron el panel .* dice \$ 50\.000\./],
      ['invoice-not-told', /^vera: El monto está bien\. La línea dice «Descuento» a secas/],
    ]);
  });

  it('also of the ones that only a player would make', async () => {
    const play = await atChallenge()();
    const { files } = stateOf('act5/challenge/chooser');
    const RULE = 'src/cart/cart-discount.ts';
    const INVOICE = 'src/invoices/invoice.ts';
    const change = async (path: string, change: (text: string) => string) => {
      const text = files[path] ?? '';
      expect(change(text)).not.toBe(text);
      play.bring({ ...files, [path]: change(text) });
      return play.save();
    };
    expect(await change(REMINDER, () => stateOf('act5').files[REMINDER] ?? '')).toEqual([
      expect.stringMatching(/y el mail del carrito que dejó a medias, otro/),
    ]);
    const both = 'Math.max(wholesaleDiscount(cart), 0) + couponDiscount(cart, now)';
    expect(
      await change(RULE, (text) => text.replace('wholesaleDiscount(cart) :', `${both} :`)),
    ).toEqual([expect.stringMatching(/^caro: Un mayorista puso BIENVENIDA10/)]);
    expect(await change(RULE, (text) => text.replace('cart.customer.wholesale', 'true'))).toEqual([
      expect.stringMatching(/^caro: Una clienta común pagó distinto/),
    ]);
    expect(
      await change(INVOICE, (text) => text.replace('order.customer.wholesale', 'true')),
    ).toEqual([expect.stringMatching(/^vera: Ahora todas las facturas/)]);
  });
});

it('the last hint of every mission of Act 5 has a way on', async () => {
  const play = playFrom(5);
  for (const next of ['M5.2', 'M5.3']) {
    expectPlaces(play);
    expect(lastHint(play)).toMatch(/^Una posible/);
    await applyTeam(play);
    expect(play.mission).toBe(next);
  }
  expect(lastHint(play)).toMatch(/^Conviene cerrarla/);
  decide(play, 'act5/pr', ['m53-predict', 'none'], 'closed');
  expectPlaces(play);
  expect(lastHint(play)).toMatch(/^Una posible/);
  await applyTeam(play);
  expect(play.state.finished).toBe(true);
});

it('the Playground is the project as the course left it, with every order right', async () => {
  const judge = createNodeJudge<JudgeRequest, Judgement>(judgeSource);
  const { files, act, orders } = solidPlayground.initialState();
  expect(files).toEqual(stateOf('act5/challenge/rule-apart').files);
  const result = await judge.ask({ files, before: files, act, step: null, red: null, orders });
  judge.dispose();
  if (result?.status !== 'done') throw new Error('stopped');
  expect(result.answer.works).toBe(true);
  expect(result.answer.orders.flatMap(({ rows }) => rows.filter(({ error }) => error))).toEqual([]);
});

it('the Manual says what each way of Act 5 costs', () => {
  const lines = (id: string) => {
    const { before, files } = stateOf(id);
    const { files: count, added } = costOf(before, files);
    return `${count} ${count === 1 ? 'archivo' : 'archivos'}, ${added} líneas`;
  };
  const table = manualEntry('undo-abstraction')?.body ?? '';
  for (const [title, gift, footer] of [
    ['Sexta opción para todos', 'sixth-option', 'on-sixth-option'],
    ['Sexta opción que se puede omitir', 'optional-option', 'on-optional-option'],
    ['Sacar el papel', 'slip-taken-out', 'on-slip-taken-out'],
    ['Sacar el papel y después la factura', 'slip-taken-out', 'invoice-taken-out'],
    ['Los tres documentos por separado', 'three-documents', 'on-three-documents'],
  ] as const) {
    const cells = table.split('\n').find((line) => line.startsWith(`| ${title} `)) ?? '';
    expect
      .soft(
        cells
          .split('|')
          .slice(2, 4)
          .map((cell) => cell.trim()),
      )
      .toEqual([lines(`act5/gift/${gift}`), lines(`act5/footer/${footer}`)]);
  }
});
