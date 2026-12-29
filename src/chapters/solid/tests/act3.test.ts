import { describe, expect, it } from 'vitest';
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

const PRICE = 'src/shipping/shipping-price.ts';
const LABEL = 'src/shipping/shipping-label.ts';
const KIND = 'src/shipping/shipping-kind.ts';
const EMAIL = 'src/emails/order-confirmed.ts';
const API = 'src/orders-api.ts';

const atM31 = () => () => Promise.resolve(playFrom(3));
const atM32 =
  (from = 'every-place') =>
  async () => {
    const play = playFrom(3);
    await write(play, `act3/pickup/${from || 'every-place'}`);
    expect(play.mission).toBe('M3.2');
    return play;
  };
const atM33 =
  (from = '') =>
  async () => {
    const play = await atM32()();
    await write(play, `act3/guard/${from || 'table-per-operation'}`);
    expect(play.mission).toBe('M3.3');
    return play;
  };
/** With any other shape: the pull request is about the team's code, and never about the player's. */
const atM34 =
  (from = '') =>
  async () => {
    const shape = from || 'table-per-operation';
    const play = await atM33(shape)();
    await write(play, `act3/express/on-${shape}`);
    expect(play.mission).toBe('M3.4');
    return play;
  };
const atChallenge =
  (from = '') =>
  async () => {
    const play = await atM34(from)();
    decide(play, 'act3/pr', ['m34-predict', 'without'], 'closed');
    expect(play.mission).toBe('M3.challenge');
    return play;
  };

describe('M3.1', () => {
  it('opens the act on its own', () => {
    const play = playFrom(3);
    expect(play.chat.slice(-2)).toEqual([
      expect.stringMatching(/^caro: Abrimos el local/),
      expect.stringMatching(/^nico: La web lo manda como `storePickup`/),
    ]);
    expect(play.state.manual).toEqual(expect.arrayContaining(['srp', 'dip', 'unions']));
    expect(play.state.manual).not.toContain('silent-default');
  });

  it('closes by what is written for the customer, that nothing marks as wrong', async () => {
    await closes(atM31, 'act3/pickup', [
      ['every-place', /^nico: Lo tenés en los cuatro lugares\. El compilador te marcó/],
      ['zero-by-default', /^nico: Lo tenés en los cuatro lugares\.$/],
      ['email-missed', /^nico: Compila y cobra bien\. Lo subo\.$/],
      ['only-the-compiler', /^nico: Compila y cobra bien\. Lo subo\.$/],
    ]);
  });

  it('says what was really charged', async () => {
    await getsOnly(atM31, 'act3/pickup', [
      ['price-wrong', /^caro: A un cliente .* le cobramos \$ 3\.000 de envío\. Ahí es gratis\.$/],
      ['compiler-silenced', /le cobramos \$ 4\.500 de envío/],
    ]);
  });

  it('nobody writes when nothing changed, nor when it does not compile', async () => {
    const play = playFrom(3);
    expect(await play.save()).toEqual([]);
    play.write(KIND, (text) => text.replace(';', " | 'storePickup';"));
    expect(await play.save()).toEqual([]);
    expect(play.state.events.at(-1)).toMatchObject({ errors: [2366] });
  });

  it('the prices of always have to stay', async () => {
    const play = playFrom(3);
    play.bring(stateOf('act3/pickup/every-place').files);
    play.write(PRICE, (text) => text.replace('4500', '4600'));
    expect(await play.save()).toEqual([
      'caro: Cambió algo en los envíos de siempre. Los de domicilio y correo tienen que quedar igual.',
    ]);
  });
});

describe('M3.2', () => {
  it('begins by what the customer read', async () => {
    for (const from of ['email-missed', 'only-the-compiler'])
      expect((await atM32(from)()).chat.slice(-2)).toEqual([
        expect.stringMatching(/^caro: Un cliente eligió retirar en el local/),
        expect.stringMatching(/^nico: Compilaba, y por eso lo subí/),
      ]);
    expect((await atM32()()).chat.slice(-2)).toEqual([
      expect.stringMatching(/^nico: Te lo digo porque a mí, con el correo/),
      expect.stringMatching(/^nico: Voy a agregar un envío inventado/),
    ]);
    // Wrong, but nobody was told to wait at home.
    const play = playFrom(3);
    play.bring(stateOf('act3/pickup/every-place').files);
    play.write(EMAIL, (text) => text.replace('en el local.', 'por la tienda.'));
    await play.save();
    expect(play.chat.at(-2)).toMatch(/^nico: Te lo digo porque a mí/);
    play.write(PRICE, (text) => `${text}\n`);
    expect(await play.save()).toEqual([
      'caro: El mail del retiro tiene que decir que es en el local, y nada de domicilio ni de correo.',
    ]);
  });

  it('takes every shape that the compiler watches', async () => {
    await closes(
      atM32,
      'act3/guard',
      [
        'complete-switch',
        'assert-never',
        'never-with-fallback',
        'const-never',
        'table-per-operation',
        'one-table',
        'type-from-the-table',
      ].map((name) => [name, /^nico: Agregué `drone` y ahora no compila/] as const),
    );
  });

  it('says one thing of each mistake', async () => {
    await getsOnly(atM32, 'act3/guard', [
      ['pickup-email-still-wrong', /^caro: Probé el retiro en el local y todavía/, 'email-missed'],
      ['throwing-default', /^nico: Agregué `drone` y compiló\. El error saltó recién/],
      ['list-with-find', /^nico: .* encuentra `undefined`\.$/],
      ['type-left-out', /^nico: .* encuentra `undefined`\.$/],
      ['label-forgotten', /En el papel del paquete dice «Entrega: Envío a domicilio»\.$/],
      ['partial-table', /El mail le dice al cliente «Hola Ana Ríos\..* a tu domicilio»\.$/],
      ['price-default-left', /^nico: .* Le inventó un precio/, 'zero-by-default'],
    ]);
  });

  it('its hints are about the price while its `default` answers for everybody', async () => {
    const play = await atM32('zero-by-default')();
    expectPlaces(play);
    expect(play.hint()[0]).toMatch(/^En `shipping-price.ts` hay un `default`/);
    play.write(PRICE, stateOf('act3/pickup/every-place').files[PRICE] ?? '');
    await play.save();
    expect(play.hint()).toEqual([expect.stringMatching(/^El precio ya avisa/)]);
    expectPlaces(play);
  });
});

describe('M3.3', () => {
  it('closes by how many files it took', async () => {
    await closes(atM33, 'act3/express', [
      ['on-complete-switch', /^nico: 4 archivos, y no tuviste/, 'complete-switch'],
      ['on-assert-never', /^nico: 4 archivos/, 'assert-never'],
      ['on-table-per-operation', /^nico: 4 archivos/],
      ['on-one-table', /^nico: Una fila nueva/, 'one-table'],
      ['on-type-from-the-table', /^nico: Una fila nueva/, 'type-from-the-table'],
    ]);
  });

  it('says one thing of each mistake', async () => {
    await getsOnly(atM33, 'act3/express', [
      ['email-without-hours', /^caro: El que pagó express recibió un mail/],
      ['email-copied-from-home', /^caro: El que pagó express recibió un mail/, 'complete-switch'],
      ['back-to-default', /^nico: Compila, pero volví a probar con `drone`/, 'complete-switch'],
    ]);
  });

  it('is silent before express is there, and quotes what the code gives', async () => {
    const play = await atM33()();
    play.write(API, (text) => `${text}\n`);
    expect(await play.save()).toEqual([]);
    const { files } = stateOf('act3/express/on-table-per-operation');
    const change = (path: string, from: string, to: string) => {
      const text = files[path] ?? '';
      expect(text).toContain(from);
      play.bring({ ...files, [path]: text.replace(from, to) });
      return play.save();
    };
    expect(await change(PRICE, '9000', '900')).toEqual([
      'caro: El express sale $ 9.000, y en el carrito aparece $ 900.',
    ]);
    expect(await change(LABEL, "'Envío express'", "'Express'")).toEqual([
      'caro: En el depósito el papel dice «Entrega: Express», y ese paquete era express.',
    ]);
    expect(await change(PRICE, '3000', '3500')).toEqual([
      'caro: El express anda, pero se cambió algo en los otros envíos.',
    ]);
    expect((await change(EMAIL, '24 horas', '24 hs'))[0]).toMatch(/^nico: 4 archivos/);
  });
});

describe('M3.4', () => {
  it('both decisions go on, over any design, and none touches the code', async () => {
    for (const [decision, says, from] of [
      ['merged', /^nico: Bien\. La subo cuando termines/, ''],
      ['closed', /^nico: Mirá los números: cuatro líneas contra una/, 'one-table'],
    ] as const) {
      const play = await atM34(from)();
      const { files } = play.world;
      expect(play.openPullRequest('act3/pr')).toEqual([
        'nico: Antes de decidir: el número de Vera, ¿en qué versión es menos trabajo?',
      ]);
      expect(play.answer('m34-predict', 'same')).toEqual(['nico: Anotado. Decidí.']);
      expect(play.decide('act3/pr', decision)).toEqual([]);
      play.reload();
      expect(play.compare('act3/pr')).toEqual([
        expect.stringMatching(says),
        expect.stringMatching(/^caro: Todos preguntan cuánto tarda/),
        expect.stringMatching(/^nico: La web va a llamar a `deliveryTimeFor/),
      ]);
      expect(play.world.files).toEqual(files);
    }
  });
});

describe('the challenge of Act 3', () => {
  it('tells something new from a column in what was there', async () => {
    for (const [name, says, from] of [
      ['new-table', /^nico: Agregaste algo nuevo/, ''],
      ['new-switch', /^nico: Agregaste algo nuevo/, 'complete-switch'],
      ['column-in-one-table', /tabla: 11 líneas en 7 lugares\./, 'one-table'],
      ['column-in-type-table', /tabla: 11 líneas en 7 lugares\./, 'type-from-the-table'],
    ] as const) {
      const { said, play } = await verdict(atChallenge(from), `act3/challenge/${name}`);
      expect
        .soft(said, name)
        .toEqual([
          expect.stringMatching(says),
          expect.stringMatching(/^nico: Para sumar el express convenía/),
          expect.stringMatching(/^nico: Acá aparecen más envíos que preguntas/),
        ]);
      expect.soft(play.state.actDone, name).toBe(true);
    }
  });

  it('says one thing of each mistake', async () => {
    await getsOnly(atChallenge, 'act3/challenge', [
      ['pickup-with-days', /^caro: En «Retiro en el local» dice «3 a 5 días», y no es/],
      ['time-with-default', /^nico: Probé `drone` otra vez\. .* promete «3 a 5 días»\.$/],
    ]);
    const play = await atChallenge()();
    const TIMES = 'src/shipping/delivery-time.ts';
    play.write(TIMES, stateOf('act3/challenge/new-table').files[TIMES] ?? '');
    expect(await play.save()).toEqual([
      'nico: La web llama a `deliveryTimeFor` y no la encuentra. ¿Está en `orders-api.ts`?',
    ]);
  });
});

it('the last hint of every mission of Act 3 has a way on', async () => {
  const play = playFrom(3);
  for (const next of ['M3.2', 'M3.3', 'M3.4']) {
    expectPlaces(play);
    expect(lastHint(play)).not.toBe('');
    await applyTeam(play);
    expect(play.mission).toBe(next);
  }
  expect(lastHint(play)).toMatch(/^Conviene mergearla/);
  decide(play, 'act3/pr', ['m34-predict', 'with'], 'merged');
  expectPlaces(play);
  expect(lastHint(play)).toMatch(/^Una posible/);
  await applyTeam(play);
  expect(play.state.actDone).toBe(true);
});
