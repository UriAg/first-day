import { describe, expect, it } from 'vitest';
import { solidContent } from '..';
import {
  closes,
  expectPlaces,
  getsOnly,
  lastHint,
  playFrom,
  stateOf,
  applyTeam,
  verdict,
  write,
} from './acts';

const CONTRACT = 'src/payments/payment.ts';
const CARDS = 'src/payments/card-provider.ts';
const PAY = 'src/checkout/pay-order.ts';
const CANCEL = 'src/checkout/cancel-order.ts';
const SHARED = 'src/payments/provider-tests.ts';
const PROVIDERS = 'src/payments/providers.test.ts';

const ASKED = /^nico: Si con el QR sin pagar hubiéramos contestado `paid`/;

const atM41 = () => () => Promise.resolve(playFrom(4));
const atM42 = () => async () => {
  const play = playFrom(4);
  await write(play, 'act4/pending/third-answer');
  play.answer('m41-who', 'vera');
  expect(play.mission).toBe('M4.2');
  return play;
};
const atChallenge = () => async () => {
  const play = await atM42()();
  await write(play, 'act4/shared-tests/conditional-test');
  expect(play.mission).toBe('M4.challenge');
  return play;
};

describe('M4.1', () => {
  it('opens the act on its own, with a provider that nobody reads', async () => {
    const play = playFrom(4);
    expect(play.chat.slice(-2)).toEqual([
      expect.stringMatching(/^nico: Desde hoy se paga también con QR/),
      'nico: Lo que contesta está en la Wiki, en «Proveedores de pago».',
    ]);
    expect(play.state.manual).toEqual(expect.arrayContaining(['ocp', 'contract']));
    // Its two tests fail from the start: nobody broke them.
    expect(await play.save()).toEqual([]);
    expect(play.state.events.at(-1)).toMatchObject({
      failedTests: [expect.stringContaining('QR'), expect.stringContaining('QR')],
    });
  });

  it('takes any design that waits, and then asks who would have noticed', async () => {
    for (const name of ['third-answer', 'switch-both-sides', 'tables']) {
      const { said, closed, play } = await verdict(atM41(), `act4/pending/${name}`);
      expect.soft(said, name).toEqual([expect.stringMatching(ASKED)]);
      expect.soft(closed, name).toBe(false);
      expect(play.answer('m41-who', 'compiler')).toEqual([
        expect.stringMatching(/^nico: `paid` está en el tipo/),
      ]);
      expect(play.answer('m41-who', 'tests')).toEqual([
        expect.stringMatching(/^nico: Abrí `provider-tests.ts`/),
      ]);
      expect(play.answer('m41-who', 'vera')).toEqual([
        expect.stringMatching(/^nico: Sí, y ya con el paquete en la calle/),
        expect.stringMatching(/^nico: `src\/payments\/provider-tests.ts` les hace/),
        expect.stringMatching(/^nico: Cuando la tengas/),
      ]);
      expect(play.mission).toBe('M4.2');
    }
  });

  it('says one thing of each mistake', async () => {
    await getsOnly(atM41, 'act4/pending', [
      ['pending-as-paid', /^vera: Salió el paquete de un pedido con QR/],
      ['pending-as-rejected', /^caro: Un cliente pagó el QR a los diez minutos/],
      ['word-of-the-provider', /^nico: `PENDING` es como lo dice el proveedor/],
      ['payment-not-told', /^nico: El proveedor ya avisa que falta el pago/],
      ['expired-waits', /^caro: Hay un pedido esperando un QR que venció/],
      ['other-word', /^nico: Bien, una respuesta nueva\. Una cosa: la web ya la espera/],
    ]);
  });

  it('the name of the third answer comes before the rest is right', async () => {
    const play = atM41()();
    const { files } = stateOf('act4/pending/other-word');
    const { files: base } = stateOf('act4/pending/payment-not-told');
    const pay = 'src/checkout/pay-order.ts';
    const played = await play;
    played.bring({ ...files, [pay]: base[pay] ?? '' });
    expect(await played.save()).toEqual([expect.stringMatching(/^nico: Bien, una respuesta/)]);
  });

  it('a test that fails is not one that the player had to see failing', async () => {
    const { play } = await verdict(atM41(), 'act4/pending/expired-waits');
    expect(play.world.red).toBeNull();
  });

  it('whoever lived it is not asked about it', async () => {
    for (const name of ['pending-as-paid', 'pending-as-rejected']) {
      const play = playFrom(4);
      await write(play, `act4/pending/${name}`);
      expect((await write(play, 'act4/pending/third-answer'))[0]).toBe(
        'nico: Ahora espera. Fijate que, con la respuesta equivocada, compilaba igual.',
      );
      expect(play.mission).toBe('M4.2');
    }
  });

  it('the name is one more line, that fails until it is `pending`', async () => {
    const [line] = solidContent.desks['M4.1']?.extra ?? [];
    const holds = async (name: string) => {
      const { play } = await verdict(atM41(), `act4/pending/${name}`);
      const { judged } = play.world;
      return judged?.status === 'done' && line?.holds(judged);
    };
    expect(await holds('other-word')).toBe(false);
    expect(await holds('tables')).toBe(true);
  });

  it('an order that is cancelled while it can be paid, and the cards of always', async () => {
    const { files } = stateOf('act4/pending/third-answer');
    const play = playFrom(4);
    play.bring({
      ...files,
      [PAY]: (files[PAY] ?? '').replace("'waiting', emails", "'cancelled', emails"),
    });
    expect(await play.save()).toEqual([expect.stringMatching(/^caro: Un cliente pagó el QR/)]);
    play.bring({ ...files, [CARDS]: (files[CARDS] ?? '').replace("=== 'approved'", "=== 'yes'") });
    expect(await play.save()).toEqual([
      expect.stringMatching(/^vera: Un pago que antes salía bien/),
    ]);
  });
});

describe('M4.2', () => {
  it('takes any test that both liars fail', async () => {
    await closes(atM42, 'act4/shared-tests', [
      ['conditional-test', /^nico: Cayeron los dos\. El próximo proveedor/],
      ['optional-reply', /^nico: Cayeron los dos\. El próximo proveedor/],
      ['qr-only-test', /^nico: Cayeron los dos\. Tu prueba le pregunta solo al QR/],
    ]);
  });

  it('says one thing of each mistake', async () => {
    await getsOnly(atM42, 'act4/shared-tests', [
      ['wrong-expectation', /^nico: Tu prueba falla con el QR bueno/],
      ['no-expectation', /^nico: Los dos mentirosos pasaron tu prueba/],
      ['only-not-paid', /^nico: El que dice `paid` cayó/],
      ['nothing-added', /^nico: Está todo verde/],
    ]);
  });

  it('a test that asks the QR nothing, one for the cards too, and the other liar', async () => {
    const { files } = stateOf('act4/shared-tests/conditional-test');
    const play = await atM42()();
    play.write(SHARED, files[SHARED] ?? '');
    expect(await play.save()).toEqual([
      expect.stringMatching(/^nico: Tu prueba no llega a preguntarle nada al QR/),
    ]);
    play.write(PROVIDERS, (text) =>
      text
        .replace("{ status: 'declined' },", "$&\n  waiting: { status: 'declined' },")
        .replace("{ state: 'EXPIRED' },", "$&\n  waiting: { state: 'PENDING' },"),
    );
    expect(await play.save()).toEqual([
      expect.stringMatching(/^nico: Tu prueba también se la hace a las tarjetas/),
    ]);
    play.bring(files);
    play.write(SHARED, (text) =>
      text.replace(
        "charge(sampleOrder)).toBe('pending')",
        "charge(sampleOrder) === 'rejected').toBe(false)",
      ),
    );
    expect(await play.save()).toEqual([
      'nico: El que dice `rejected` cayó. El que dice `paid` pasó tu prueba.',
    ]);
  });
});

describe('the challenge of Act 4', () => {
  it('takes any way of refunding, and warns of a type that lies', async () => {
    const VERA = 'vera: Me quedaron solo los de QR. Eso lo hago en cinco minutos.';
    const END = expect.stringMatching(/^nico: El compilador revisó los tipos/) as string;
    for (const name of ['refund-apart', 'refund-type', 'optional-refund', 'promise-and-ask']) {
      const { said, play } = await verdict(atChallenge(), `act4/challenge/${name}`);
      const lies = expect.stringMatching(/^nico: Ojo: tu tipo dice que el QR/) as string;
      expect.soft(said, name).toEqual(name === 'promise-and-ask' ? [VERA, lies, END] : [VERA, END]);
      expect.soft(play.state.actDone, name).toBe(true);
    }
  });

  it('says where the call was left, when it is written in the button', async () => {
    const play = await atChallenge()();
    play.write('src/checkout/cancel-order.ts', (text) =>
      text.replace(
        /(function cancelOrder\([^)]*\)[^{]*\{)/,
        `$1
  if (method === 'card') {
    httpPost('https://cards.example/refunds', { order: order.id, amount: order.total });
    return { state: 'cancelled', refunded: order.total, forAdministration: [] };
  }`,
      ),
    );
    expect((await play.save())[1]).toMatch(/^nico: La llamada para devolver quedó adentro/);
    expect(play.state.actDone).toBe(true);
  });

  it('says one thing of each mistake, and nothing of code that did not change', async () => {
    await getsOnly(atChallenge, 'act4/challenge', [
      ['common-refund', /^caro: Toco cancelar en un pedido con QR y me sale un error/],
      ['silent-refund', /^vera: Un cliente de QR dice que le prometimos la plata/],
      ['refund-only-said', /^vera: La pantalla dice que se devolvió/],
    ]);
    const { said, play } = await verdict(atChallenge(), 'act4/challenge/nothing-changed');
    expect(said).toEqual([]);
    play.write(CARDS, stateOf('act4/challenge/refund-apart').files[CARDS] ?? '');
    expect(await play.save()).toEqual([
      'vera: Las de tarjeta me siguen llegando para devolver a mano.',
    ]);
  });

  it('a test of charging complains of the refunds, and a refund that breaks is quoted', async () => {
    const play = await atChallenge()();
    const { files } = stateOf('act4/challenge/common-refund');
    for (const path of [CONTRACT, CARDS, 'src/payments/qr-provider.ts', CANCEL])
      play.write(path, files[path] ?? '');
    expect(await play.save()).toEqual([
      expect.stringMatching(/^nico: Mirá quién se quejó: un test de cobrar/),
    ]);
    expect(await play.save()).toEqual([]);
    play.bring(stateOf('act4/challenge/refund-apart').files);
    play.write(CANCEL, (text) =>
      text.replace(
        '    refundCard(httpPost, order);',
        "    refundCard(httpPost, order);\n    throw new Error('Not yet');",
      ),
    );
    expect(await play.save()).toEqual([
      'caro: Toco cancelar en un pedido con tarjeta y me sale un error: «Not yet».',
    ]);
  });
});

it('the last hint of every mission of Act 4 has a way on', async () => {
  const play = playFrom(4);
  expectPlaces(play);
  expect(lastHint(play)).toMatch(/^Agregá `'pending'`/);
  await applyTeam(play);
  play.answer('m41-who', 'vera');
  expectPlaces(play);
  expect(lastHint(play)).toMatch(/^Agregá `waiting\?/);
  await applyTeam(play);
  expectPlaces(play);
  expect(lastHint(play)).toMatch(/^Una posible/);
  await applyTeam(play);
  expect(play.state.actDone).toBe(true);
});
