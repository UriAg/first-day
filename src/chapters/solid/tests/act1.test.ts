import { describe, expect, it } from 'vitest';
import { playFrom, stateOf, verdict, write } from './acts';

const CART = 'src/cart/cart-summary.ts';
const CHECKOUT = 'src/checkout/create-order.ts';
const EMAIL = 'src/emails/abandoned-cart.ts';
const INVOICE = 'src/invoices/invoice.ts';

function atM11() {
  const play = playFrom();
  play.emit({ type: 'app.opened', app: 'pedidos' });
  play.emit({ type: 'app.opened', app: 'proyecto' });
  return play;
}
/** M1.1 answered: from here on the player writes. */
const atM12 = async () => {
  const play = atM11();
  play.open(CHECKOUT);
  play.answer('m11-rule', 'cap');
  return Promise.resolve(play);
};
const atM13 = (from: string) => async () => {
  const play = await atM12();
  await write(play, `act1/incident/${from}`);
  expect(play.mission).toBe('M1.3');
  return play;
};
const atChallenge = async () => {
  const play = await atM13('shared-rule-everywhere')();
  await write(play, 'act1/request/on-shared-rule-everywhere');
  expect(play.mission).toBe('M1.challenge');
  return play;
};

describe('the Prologue', () => {
  it('ends when both windows were opened, and Caro writes', () => {
    const play = playFrom();
    expect(play.world.orders).toEqual(['ana-cart']);
    expect(play.emit({ type: 'app.opened', app: 'pedidos' })).toEqual([]);
    expect(play.mission).toBe('P.1');
    expect(play.emit({ type: 'app.opened', app: 'proyecto' })[0]).toMatch(/^caro: Hola, soy Caro/);
    expect(play.mission).toBe('M1.1');
  });
});

describe('M1.1', () => {
  it('takes the answer once the checkout was opened', () => {
    const play = atM11();
    expect(play.question?.open).toBe(false);
    play.open(CHECKOUT);
    for (const [option, reply] of [
      ['vat', /^nico: Los precios ya vienen con IVA/],
      ['percent', /^nico: Los dos le preguntan a `findCoupon`/],
      ['rounding', /^nico: Los dos usan `Math.round`/],
    ] as const)
      expect(play.answer('m11-rule', option)).toEqual([expect.stringMatching(reply)]);
    expect(play.answer('m11-rule', 'cap').slice(0, 2)).toEqual([
      'nico: Eso. El 20 % eran $ 10.000 y lo corta en $ 5.000.',
      expect.stringMatching(/^caro: Pregunté en Ventas/),
    ]);
    expect(play.state.completed).toContain('M1.1');
  });

  it('nudges whoever stays in the cart, or edits before answering', async () => {
    const play = atM11();
    play.open(CART);
    expect(play.wait(61_000)).toEqual(['nico: El carrito saca el 20 % y listo. ¿Y el que cobra?']);
    expect(await play.save()).toEqual([]);
    play.write(CART, (text) => `${text}// mine\n`);
    expect(await play.save()).toEqual([
      'nico: Pará, que todavía no sabemos cuál de los dos está bien.',
    ]);
  });
});

describe('M1.2', () => {
  it('takes any design, and praises none', async () => {
    for (const name of [
      'copied-cap',
      'shared-rule',
      'shared-rule-everywhere',
      'checkout-uses-cart',
      'exported-from-the-checkout',
    ]) {
      const { said, closed } = await verdict(atM12, `act1/incident/${name}`);
      expect.soft(closed, name).toBe(true);
      expect
        .soft(said[0], name)
        .toBe('caro: Ya le contesté a Ana. Ahora el carrito y el cobro dicen $ 45.000.');
    }
  });

  it('says one thing of each mistake', async () => {
    for (const [name, says] of [
      ['cap-removed', /^caro: Me escriben de Ventas: el cupón volvió a descontar/],
      ['cap-on-the-total', /^nico: Probé con dos tazas de \$ 5\.000/],
      ['label-only', /^caro: El total ya está bien, pero en la pantalla sigue/],
    ] as const) {
      const { said, closed, play } = await verdict(atM12, `act1/incident/${name}`);
      expect.soft(said, name).toEqual([expect.stringMatching(says)]);
      expect.soft(closed, name).toBe(false);
      expect.soft(await play.save(), name).toEqual([]);
    }
  });

  it('says nothing of a half written code, or of one that breaks', async () => {
    const play = await atM12();
    play.write(CART, (text) => text.replace('subtotal - discount', 'subtotal - '));
    expect(await play.save()).toEqual([]);
    await play.restart();
    play.write(CART, (text) => text.replace('  const subtotal', "  throw new Error('x');\n$&"));
    expect(await play.save()).toEqual([]);
  });
});

describe('M1.3', () => {
  it('closes by how many places the rule is left in', async () => {
    for (const [name, from, says] of [
      ['on-shared-rule-everywhere', 'shared-rule-everywhere', /^nico: Un archivo\. Con las tres/],
      ['on-shared-rule', 'shared-rule', /^nico: Quedó en un solo lugar/],
      ['on-exported-from-the-checkout', 'exported-from-the-checkout', /^nico: Quedó en un solo/],
      ['on-checkout-uses-cart', 'checkout-uses-cart', /^nico: Quedó en un solo lugar/],
      ['three-copies', 'copied-cap', /escrita en 3 archivos: .* hacerlo 3 veces/],
    ] as const) {
      const { said, closed } = await verdict(atM13(from), `act1/request/${name}`);
      expect.soft(closed, name).toBe(true);
      expect.soft(said[0], name).toMatch(says);
    }
  });

  it('says one thing of each mistake', async () => {
    for (const [name, from, says] of [
      ['coupon-off-with-any-sale-item', 'shared-rule-everywhere', /^caro: Una clienta lleva dos/],
      ['checkout-missed', 'copied-cap', /^caro: El carrito ya no descuenta sobre la manta/],
      ['email-missed', 'shared-rule', /^caro: A una clienta le llegó el mail del carrito/],
    ] as const) {
      const { said, closed } = await verdict(atM13(from), `act1/request/${name}`);
      expect.soft(said, name).toEqual([expect.stringMatching(says)]);
      expect.soft(closed, name).toBe(false);
    }
  });

  it('also when only the charge changed, or the carts of before', async () => {
    const play = await atM13('copied-cap')();
    const after = stateOf('act1/request/three-copies').files;
    play.write(CHECKOUT, after[CHECKOUT] ?? '');
    expect(await play.save()).toEqual([
      'caro: Cobramos bien, pero el carrito sigue mostrando el descuento de antes.',
    ]);
    play.write(CART, (after[CART] ?? '').replace('/ 100', '/ 200'));
    play.write(CHECKOUT, (text) => text.replace('/ 100', '/ 200'));
    expect(await play.save()).toEqual([
      'caro: Un carrito sin ninguna oferta tendría que salir lo mismo que ayer, y cambió.',
    ]);
    play.write(EMAIL, after[EMAIL] ?? '');
    play.write(CART, after[CART] ?? '');
    play.write(CHECKOUT, after[CHECKOUT] ?? '');
    expect((await play.save())[0]).toMatch(/escrita en 3 archivos/);
  });
});

describe('the challenge of Act 1', () => {
  it('takes the discount of that day, wherever it is read from', async () => {
    for (const name of ['stored-discount', 'only-when-there-is-one', 'from-the-total']) {
      const { said, play } = await verdict(atChallenge, `act1/challenge/${name}`);
      expect
        .soft(said, name)
        .toEqual([
          'vera: Ahora sí cierra. Se la mando al cliente. Gracias.',
          expect.stringMatching(/^nico: El cupón lo cambia Ventas/),
          'nico: Por hoy está. El lunes seguimos.',
        ]);
      expect.soft(play.state.actDone, name).toBe(true);
    }
  });

  it('says one thing of each mistake', async () => {
    for (const [name, says] of [
      ['shared-rule-again', /^vera: La de noviembre dice un descuento de \$ 5\.000, y a ese/],
      ['recalculated-total', /^vera: Me cambió el total de una factura de noviembre/],
    ] as const) {
      const { said } = await verdict(atChallenge, `act1/challenge/${name}`);
      expect.soft(said, name).toEqual([expect.stringMatching(says)]);
    }
    const play = await atChallenge();
    play.write(INVOICE, (text) => text.replace('    `Total: ', "    'Rebaja: $ 10.000',\n$&"));
    expect(await play.save()).toEqual(['vera: No encuentro la línea «Descuento» en la factura.']);
    await play.restart();
    play.write('src/coupons/discount.ts', (text) => text.replace('5000', '6000'));
    expect(await play.save()).toEqual([
      'caro: Cambió un precio en la tienda. ¿No estabas con las facturas?',
    ]);
  });

  it('does not say of November’s invoice what is wrong in another one', async () => {
    const play = await atChallenge();
    play.write(INVOICE, (text) => text.replace('    `Total: ', "    'Descuento: $ 10.000',\n$&"));
    expect(await play.save()).toEqual([]);
  });
});

describe('Act 1 with help', () => {
  it('goes to the end with the versions of the team, through a reload in the middle', async () => {
    const play = await atM12();
    expect(await play.solution('act1/incident/shared-rule')).toEqual([
      expect.stringMatching(/^caro: Ya le contesté a Ana/),
      expect.stringMatching(/^caro: Ventas cambió el cupón/),
      expect.stringMatching(/^nico: En el código/),
    ]);
    play.reload();
    const [closing] = await play.solution('act1/request/on-shared-rule-everywhere');
    expect(closing).toMatch(/^nico: Quedó en un solo lugar/);
    play.reload();
    await play.solution('act1/challenge/only-when-there-is-one');
    expect(play.state.actDone).toBe(true);
    expect(play.nextAct()[0]).toMatch(/^caro: Buen día\. VERANO20/);
    expect(play.mission).toBe('M2.1');
  });
});

describe('what is said in every act', () => {
  it('of an escape, once in the act, and then it leaves its turn', async () => {
    const play = await atM12();
    const escape = () =>
      play.write(CART, (text) => text.replace('(cart.lines)', '(cart.lines as never)'));
    escape();
    expect(await play.save()).toEqual([
      expect.stringMatching(/^nico: Con eso el compilador deja de mirar esa línea/),
    ]);
    const API = 'src/orders-api.ts';
    play.write(API, (text) =>
      text.replace('viewCart(cart: Cart)', 'viewCart(cart: Cart, day: string)'),
    );
    expect(await play.save()).toEqual([
      'nico: A `viewCart` la llama el resto de Lumen con ese nombre y esos datos. Adentro cambiá lo que quieras.',
    ]);
  });

  it('of a loop that never ends', async () => {
    const play = await atM12();
    play.write(CART, (text) => text.replace('  const subtotal', '  while (cart) {}\n$&'));
    expect(await play.save()).toEqual([
      'nico: Tu código no terminaba nunca y lo corté. ¿Hay algún bucle que no sale?',
    ]);
  }, 60_000);
});
