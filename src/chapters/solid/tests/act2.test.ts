import { describe, expect, it } from 'vitest';
import { solidContent } from '..';
import { playFrom, stateOf, verdict, write } from './acts';

const RULE = 'src/coupons/discount.ts';
const RULE_TEST = 'src/coupons/discount.test.ts';
const PRICE_AT = 'src/sales/price-at.ts';
const PAY = 'src/checkout/pay-order.ts';
const PAY_TEST = 'src/checkout/pay-order.test.ts';
const TEAM = 'act2/incident/default-parameter';

const atM22 = async () => {
  const play = playFrom(2);
  play.open(RULE);
  play.answer('m21-why', 'utc');
  return Promise.resolve(play);
};
const atM23 = (from: string) => async () => {
  const play = await atM22();
  await write(play, `act2/incident/${from}`);
  expect(play.mission).toBe('M2.3');
  return play;
};
const atM24 = async () => {
  const play = await atM23('default-parameter')();
  await write(play, 'act2/request/on-default-parameter');
  expect(play.mission).toBe('M2.4');
  return play;
};
const atChallenge = async () => {
  const play = await atM24();
  play.openPullRequest('act2/pr');
  play.answer('m24-predict', 'without');
  play.decide('act2/pr', 'closed');
  play.compare('act2/pr');
  expect(play.mission).toBe('M2.challenge');
  return play;
};

describe('M2.1', () => {
  it('opens the act on its own, and takes the answer once the rule was opened', async () => {
    const play = playFrom(2);
    expect(play.world.act).toBe('act2');
    expect(play.chat.slice(-3)).toEqual([
      expect.stringMatching(/^caro: Buen día/),
      expect.stringMatching(/^nico: Hoy es lunes y el cupón ya venció/),
      'nico: ¿Por qué justo a las 21?',
    ]);
    // The Manual has what the acts before unlocked.
    expect(play.state.manual).toEqual(
      expect.arrayContaining(['srp', 'same-code-different-owner', 'compiler-errors']),
    );
    expect(play.question?.open).toBe(false);
    play.write(RULE, (text) => `${text}// mine\n`);
    expect(await play.save()).toEqual([
      'nico: Primero entendamos por qué a las 21. Después lo arreglás.',
    ]);
    play.open(RULE);
    for (const [option, reply] of [
      ['last-day', /^nico: Dice 17/],
      ['clock', /^nico: El reloj anda bien/],
      ['afternoon', /^nico: ¿Ves alguna línea/],
    ] as const)
      expect(play.answer('m21-why', option)).toEqual([expect.stringMatching(reply)]);
    expect(play.answer('m21-why', 'utc')).toEqual([
      expect.stringMatching(/^nico: Eso\. `toISOString\(\)`/),
      expect.stringMatching(/^nico: Antes de arreglarlo, quiero un test/),
      expect.stringMatching(/^nico: En `src\/coupons\/discount.test.ts` ya hay dos/),
    ]);
    expect(play.state.manual).toEqual(
      expect.arrayContaining(['hidden-inputs', 'reading-a-test', 'pass-it-in']),
    );
  });
});

describe('M2.2', () => {
  it('takes any design with a test that was seen failing', async () => {
    for (const [name, says] of [
      ['default-parameter', /^nico: Quedó, y ese domingo/],
      ['from-the-edge', /^nico: Quedó, y ese domingo/],
      ['clock-function', /^nico: Quedó, y ese domingo/],
      ['faked-clock', /^nico: Anda\. La regla sigue mirando el reloj sola/],
    ] as const) {
      const { said, closed } = await verdict(atM22, `act2/incident/${name}`);
      expect.soft(closed, name).toBe(true);
      expect.soft(said[0], name).toMatch(says);
    }
  });

  it('says one thing of each mistake', async () => {
    for (const [name, says] of [
      ['one-more-day', [/^caro: Es lunes y el cupón de ayer sigue descontando/]],
      ['no-test', [/^nico: Anda\. ¿Cómo se entera/]],
      ['test-of-today', [/^nico: Ese test corre con la hora de ahora/, /^nico: La regla ya anda/]],
      ['test-too-early', [/^nico: Ese test pasaba también con el error/]],
    ] as const) {
      const { said, closed } = await verdict(atM22, `act2/incident/${name}`);
      expect.soft(said, name).toEqual(says.map((one) => expect.stringMatching(one) as string));
      expect.soft(closed, name).toBe(false);
    }
  });

  const red = stateOf(TEAM).red ?? {};
  const fixed = stateOf(TEAM).files;

  it('goes from the test that fails to the fix: the steps and the hints follow', async () => {
    const play = await atM22();
    const steps = () =>
      solidContent.chapter.acts[2]?.missions[1]?.steps?.map(({ done }) =>
        done({
          world: play.world,
          initial: play.state.initial,
          events: [],
          missionEvents: [],
          answers: {},
          fired: [],
        }),
      );
    expect(play.hint()[0]).toMatch(/^Un test necesita elegir/);
    expect(steps()).toEqual([false, false]);
    play.bring(red);
    expect(await play.save()).toEqual([]);
    expect(steps()).toEqual([true, false]);
    expect(play.hint()).toEqual([expect.stringMatching(/^El test ya dice lo que queremos/)]);
    // The red outlives a reload, and code that does not compile.
    play.reload();
    play.write(RULE, 'export function (');
    expect(await play.save()).toEqual([]);
    expect(steps()).toEqual([true, false]);
    play.bring(fixed);
    expect((await play.save())[0]).toMatch(/^nico: Quedó, y ese domingo/);
  });

  it('an hour with no zone, before the fix and after it', async () => {
    const zoneless = (files: Record<string, string>, hour: string) => ({
      ...files,
      [RULE_TEST]: (files[RULE_TEST] ?? '').replace('22:00:00-03:00', hour),
    });
    const before = await atM22();
    before.bring(zoneless(red, '22:00:00'));
    expect(await before.save()).toEqual([
      'nico: A esa hora le falta decir de dónde es. Sin `-03:00`, el test la toma en UTC, y son las 19 de acá.',
    ]);
    const after = await atM22();
    after.bring(zoneless(fixed, '23:00:00'));
    expect((await after.save())[0]).toMatch(/y son las 20 de acá\.$/);
  });

  it('takes a test that puts its own clock: it was seen failing on that Sunday', async () => {
    const clocked = `
test('Sunday night', () => {
  const real = globalThis.Date;
  class Sunday extends real {
    constructor(...given: [] | [number]) {
      super(given[0] ?? '2027-01-17T22:00:00-03:00');
    }
  }
  globalThis.Date = Sunday as DateConstructor;
  try {
    expect(couponDiscount({ ...sampleCart, couponCode: 'VERANO20' })).toBe(4000);
  } finally {
    globalThis.Date = real;
  }
});
`;
    const play = await atM22();
    play.write(RULE_TEST, (text) => text + clocked);
    // Only the cast is told, and not that the test runs today.
    expect(await play.save()).toEqual([expect.stringMatching(/^nico: Con eso el compilador/)]);
    expect(play.world.red).not.toBeNull();
    play.write(RULE, (text) =>
      text
        .replace('new Date().toISOString().slice(0, 10)', 'storeDay(new Date())')
        .replace(/^/, "import { storeDay } from '../dates/store-day';\n"),
    );
    expect((await play.save())[0]).toMatch(/^nico: Anda\. La regla sigue mirando el reloj sola/);
    expect(play.mission).toBe('M2.3');
  });

  it('a test that was never seen failing, or that changed after it', async () => {
    const never = await atM22();
    never.bring(fixed);
    expect(await never.save()).toEqual([expect.stringMatching(/^nico: Nunca lo vi fallar/)]);
    const changed = await atM22();
    changed.bring(red);
    await changed.save();
    changed.bring({ ...fixed, [RULE_TEST]: (fixed[RULE_TEST] ?? '').replace('T22:', 'T23:') });
    expect(await changed.save()).toEqual([
      expect.stringMatching(/^nico: Cambiaste el test después de verlo fallar/),
    ]);
  });

  it('the other coupons, the tests that were there, and the ones of another day', async () => {
    const play = await atM22();
    play.bring(red);
    await play.save();
    play.bring({
      ...fixed,
      [RULE]: (fixed[RULE] ?? '')
        .replace('if (coupon.lastDay &&', "if ((coupon.lastDay ?? '2020') &&")
        .replace('today > coupon.lastDay', "today > (coupon.lastDay ?? '2028')"),
    });
    expect(await play.save()).toEqual([
      'caro: BIENVENIDA10 no vence nunca, y a una clienta nueva no le descontó.',
    ]);
    play.bring({ ...red, [RULE]: (red[RULE] ?? '').replace('/ 100', '/ 200') });
    expect(await play.save()).toEqual([
      'nico: Se cayó un test que ya estaba: «takes the percentage of the coupon». ¿Qué cambió para él?',
    ]);
    const today =
      "\ntest('is over today', () => {\n  expect(new Date().getUTCDate()).toBe(18);\n});\n";
    play.bring({ ...fixed, [RULE_TEST]: (fixed[RULE_TEST] ?? '') + today });
    expect(await play.save()).toEqual([
      'nico: Hoy tus tests pasan. Los corrí con la fecha de otro día y uno falló: «is over today».',
    ]);
  });

  it('the button of the team puts first the test, and then the fix', async () => {
    const play = await atM22();
    expect(await play.red(TEAM)).toEqual([]);
    expect(play.world.red).not.toBeNull();
    expect((await play.solution(TEAM))[0]).toMatch(/^nico: Quedó, y ese domingo/);
  });
});

describe('M2.3', () => {
  it('closes by what had to be opened', async () => {
    for (const [name, from, says] of [
      ['on-default-parameter', 'default-parameter', /^nico: Una llamada con otra fecha/],
      ['on-from-the-edge', 'from-the-edge', /^nico: Una llamada con otra fecha/],
      ['on-clock-function', 'clock-function', /^nico: Una llamada con otra fecha/],
      ['on-faked-clock', 'faked-clock', /^nico: Tuviste que abrir la regla/],
      ['copied-rule', 'faked-clock', /^nico: Da bien\. Pero la cuenta del cupón quedó escrita/],
    ] as const) {
      const { said, closed } = await verdict(atM23(from), `act2/request/${name}`);
      expect.soft(closed, name).toBe(true);
      expect.soft(said[0], name).toMatch(says);
    }
  });

  it('does not praise passing the moment to whoever changed the clock of the program', async () => {
    const play = await atM23('faked-clock')();
    play.write(
      PRICE_AT,
      `import { viewCart } from '../orders-api';
import type { Cart } from '../orders/types';

export function priceAt(cart: Cart, moment: Date): number {
  const real = globalThis.Date;
  (globalThis as any).Date = class extends real {
    constructor(asked?: number) {
      super(asked ?? moment.getTime());
    }
  };
  const { total } = viewCart(cart);
  globalThis.Date = real;
  return total;
}
`,
    );
    const said = await play.save();
    expect(said.find((line) => line.startsWith('nico: Da bien'))).toMatch(/le cambiás la hora/);
    expect(said.find((line) => /formatPesos/.test(line))).toMatch(/^nico: La hora conviene/);
  });

  it('says one thing of each mistake', async () => {
    for (const [name, says] of [
      ['moment-ignored', 'caro: Le pregunto por el viernes y me da el precio de hoy.'],
      [
        'utc-moment',
        'caro: El jueves a las 22 VUELTA10 todavía vale, y el panel dice que no. ¿No era esto lo que arreglaste?',
      ],
    ] as const)
      expect
        .soft((await verdict(atM23('faked-clock'), `act2/request/${name}`)).said, name)
        .toEqual([says]);

    const play = await atM23('default-parameter')();
    const good = stateOf('act2/request/on-default-parameter').files[PRICE_AT] ?? '';
    play.write(PRICE_AT, good.replace(' - couponDiscount(cart, moment)', ''));
    expect(await play.save()).toEqual([
      'caro: Hoy VUELTA10 todavía descuenta, y el panel dice $ 40.000.',
    ]);
    play.write(
      PRICE_AT,
      good.replace('  return', '  if (new Date().getUTCFullYear() > 2028) return 0;\n  return'),
    );
    expect(await play.save()).toEqual([
      'nico: Hoy da bien. Le cambié la fecha a la máquina y el panel cambió de respuesta.',
    ]);
    play.write(PRICE_AT, good);
    play.write('src/cart/cart-summary.ts', (text) =>
      text.replace('subtotal - discount', 'subtotal'),
    );
    expect(await play.save()).toEqual([
      'caro: El panel anda, pero ahora el carrito de la tienda muestra otro precio.',
    ]);
  });
});

describe('M2.4', () => {
  it('asks once the pull request is open, and both decisions go on', async () => {
    for (const [decision, says] of [
      ['closed', /^nico: Listo, cerrada/],
      ['merged', /^nico: Uh, mirá: el pago ahora anda llevando/],
    ] as const) {
      const play = await atM24();
      const { files } = play.world;
      expect(play.question?.open).toBe(false);
      expect(play.openPullRequest('act2/pr')).toEqual([
        'nico: Antes de decidir: el recibo de Vera, ¿en qué versión toca menos archivos?',
      ]);
      expect(play.answer('m24-predict', 'same')).toEqual(['nico: Anotado. Ahora decidí.']);
      expect(play.decide('act2/pr', decision)).toEqual([]);
      play.reload();
      expect(play.compare('act2/pr')).toEqual([
        expect.stringMatching(says),
        expect.stringMatching(/^caro: A un cliente le rechazaron la tarjeta/),
        expect.stringMatching(/^nico: Este va para vos/),
      ]);
      expect(play.mission).toBe('M2.challenge');
      expect(play.world.files).toEqual(files);
    }
  });
});

describe('the challenge of Act 2', () => {
  it('takes any design with a test that was seen failing', async () => {
    for (const name of [
      'default-parameter',
      'from-the-edge',
      'provider-object',
      'decision-apart',
      'faked-network',
    ]) {
      const { said, play } = await verdict(atChallenge, `act2/challenge/${name}`);
      const first =
        name === 'faked-network'
          ? /^nico: Anda\. Una cosa: tu test sabe que el proveedor dice `declined`/
          : /^caro: Probé con una tarjeta sin fondos/;
      expect
        .soft(said, name)
        .toEqual([
          expect.stringMatching(first),
          expect.stringMatching(/^nico: Dos veces lo mismo/),
          expect.stringMatching(/^nico: Y el formato quedó como estaba/),
        ]);
      expect.soft(play.state.actDone, name).toBe(true);
    }
  });

  it('says one thing of each mistake', async () => {
    for (const [name, says] of [
      ['test-uses-the-network', /^nico: Tu test quiso cobrar de verdad/],
      ['hidden-network', /^nico: El error lo atajaste/],
      ['nobody-gets-email', /^caro: Ahora no le llega la confirmación a nadie/],
      ['test-after-the-fix', /^nico: El arreglo está\. ¿Y el test, lo viste fallar\?/],
    ] as const) {
      const { said, closed } = await verdict(atChallenge, `act2/challenge/${name}`);
      expect.soft(said, name).toEqual([expect.stringMatching(says)]);
      expect.soft(closed, name).toBe(false);
    }
  });

  it('the fix alone, a second charge, and a test that changed after it failed', async () => {
    const team = stateOf('act2/challenge/default-parameter');
    const play = await atChallenge();
    play.write(PAY, team.files[PAY] ?? '');
    expect(await play.save()).toEqual(['nico: El arreglo está. Falta el test.']);
    play.write(PAY, (text) => text.replace('  const payment', '  charge(order);\n  const payment'));
    expect(await play.save()).toEqual([
      expect.stringMatching(/^vera: Lo cobrado por el pedido 1042 no coincide/),
    ]);
    play.bring(team.red ?? {});
    expect(await play.save()).toEqual([]);
    play.bring({
      ...team.files,
      [PAY_TEST]: (team.files[PAY_TEST] ?? '').replace('.toEqual([])', '.toHaveLength(0)'),
    });
    expect(await play.save()).toEqual([
      expect.stringMatching(/^nico: Cambiaste el test después de verlo fallar/),
    ]);
  });

  it('nobody says that no email goes out when it goes to the wrong ones', async () => {
    const play = await atChallenge();
    const code = stateOf('act2/challenge/default-parameter').files[PAY] ?? '';
    play.write(PAY, code.replace("=== 'paid'", "!== 'paid'"));
    expect(await play.save()).toEqual([]);
  });
});

describe('Act 2 with help', () => {
  it('every last hint has a way on: the answer, or the version of the team', async () => {
    const play = playFrom(2);
    const last = () => {
      play.hint();
      play.hint();
      return play.hint()[2] ?? '';
    };
    const use = async () => {
      const { solution } = solidContent.desks[play.mission ?? ''] ?? {};
      if (!solution || typeof solution === 'function') throw new Error('No solution');
      if (solution.redFirst) await play.red(solution.id);
      await play.solution(solution.id);
    };
    expect(last()).toContain('Respuesta: «A las 21 de acá, en UTC ya es lunes»');
    play.open(RULE);
    play.answer('m21-why', 'utc');
    await use();
    expect(play.mission).toBe('M2.3');
    await use();
    expect(last()).toMatch(/^Conviene cerrarla/);
    play.openPullRequest('act2/pr');
    play.answer('m24-predict', 'without');
    play.decide('act2/pr', 'closed');
    play.compare('act2/pr');
    await use();
    expect(play.state.actDone).toBe(true);
  });

  it('every place of a hint is in the code that the mission begins with', async () => {
    const play = await atM24();
    for (const [mission, { places = [] }] of Object.entries(solidContent.desks)) {
      if (!mission.startsWith('M2')) continue;
      const shown =
        typeof places === 'function'
          ? [...places(play.world), ...places({ ...play.world, red: { files: {}, tests: [] } })]
          : places;
      const files = mission === 'M2.1' ? stateOf('act2').files : play.world.files;
      for (const { file, find = '' } of shown) expect(files[file], mission).toContain(find);
    }
  });
});
