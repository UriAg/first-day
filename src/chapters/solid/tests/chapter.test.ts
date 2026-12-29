import { afterAll, describe, expect, it } from 'vitest';
import { createNodeJudge } from '../../../simulators/typescript/node';
import { judgeSource, solidChapter, type JudgeRequest, type Judgement } from '..';
import { playChapter } from './harness';
import { STATES } from './reference';

const judge = createNodeJudge<JudgeRequest, Judgement>(judgeSource);
afterAll(() => {
  judge.dispose();
});

const CART = 'src/cart/cart-summary.ts';
const CHECKOUT = 'src/checkout/create-order.ts';

/** The Prologue, up to the first mission of Act 1. */
function atM11() {
  const play = playChapter(solidChapter, { judge });
  play.emit({ type: 'app.opened', app: 'pedidos' });
  play.emit({ type: 'app.opened', app: 'proyecto' });
  return play;
}

describe('the Prologue', () => {
  it('ends when both windows were opened, and Caro writes', () => {
    const play = playChapter(solidChapter, { judge });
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
    expect(play.answer('m11-rule', 'vat')).toEqual([
      'nico: Los precios ya vienen con IVA, lo dice la Wiki. ¿Cuánto descontó cada uno?',
    ]);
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

describe('the rest of Act 1', () => {
  /** M1.1 answered: from here on the player writes. */
  const atM12 = () => {
    const play = atM11();
    play.open(CHECKOUT);
    play.answer('m11-rule', 'cap');
    return play;
  };
  const INVOICE = 'src/invoices/invoice.ts';

  it('goes on with the team’s versions, and the closing counts what is left', async () => {
    const play = atM12();
    expect(await play.solution('act1/incident/shared-rule')).toEqual([
      'caro: Ya le contesté a Ana. Ahora el carrito y el cobro dicen $ 45.000.',
      expect.stringMatching(/^caro: Ventas cambió el cupón/),
      expect.stringMatching(/^nico: En el código/),
    ]);
    const [closing] = await play.solution('act1/request/on-shared-rule-everywhere');
    expect(closing).toMatch(/^nico: Quedó en un solo lugar/);
    expect(play.mission).toBe('M1.challenge');

    const invoice = (line: string) =>
      play.write(INVOICE, (text) => text.replace('    `Total: ', `    ${line},\n    \`Total: `));
    invoice('`Descuento: -${formatPesos(5000)}`');
    expect(await play.save()).toEqual([]);
    await play.restart();
    invoice('`Descuento: -${formatPesos(order.discount)}`');
    expect(await play.save()).toEqual([
      'vera: Ahora sí cierra. Se la mando al cliente. Gracias.',
      expect.stringMatching(/^nico: El cupón lo cambia Ventas/),
      'nico: Por hoy está. El lunes seguimos.',
    ]);
    expect(play.state.finished).toBe(true);
  });

  it('with the copies of the start, M1.3 says how many there are', async () => {
    const play = atM12();
    play.write(CART, STATES['act1/incident/copied-cap']?.files[CART] ?? '');
    await play.save();
    expect(play.mission).toBe('M1.3');
    const after = STATES['act1/request/three-copies']?.files ?? {};
    for (const path of Object.keys(after))
      if (after[path] !== play.world.files[path]) play.write(path, after[path] ?? '');
    expect((await play.save())[0]).toMatch(/escrita en 3 archivos.*hacerlo 3 veces/);
  });
});
