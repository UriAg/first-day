import { afterAll, describe, expect, it } from 'vitest';
import { createNodeJudge } from '../../../simulators/typescript/node';
import {
  applyJudged,
  baseOf,
  createWorld,
  edit,
  judgeRequest,
  judgeSource,
  projectMap,
  PULL_REQUESTS,
  SAMPLES,
  save,
  solution,
  startMission,
  stepPasses,
  teamSolution,
  type ActId,
  type JudgeRequest,
  type Judgement,
  type OrderView,
  type RowId,
  type SolidWorld,
} from '..';
import { PREPARED } from '../project';
import { playChapter, type SolidChapter } from './harness';
import { idOf, STATES } from './reference';

const judge = createNodeJudge<JudgeRequest, Judgement>(judgeSource);
afterAll(() => {
  judge.dispose();
});

async function judged(act: ActId, step: string | null, files = baseOf(act)) {
  const start = startMission(createWorld(act), step);
  const world = save({ ...start, drafts: files });
  const next = applyJudged(world, world.save, await judge.ask(judgeRequest(world)));
  if (next.world.judged?.status !== 'done') throw new Error(JSON.stringify(next.world.judged));
  return { ...next, answer: next.world.judged };
}
const row = (orders: OrderView[], id: string, of: RowId) => {
  const found = orders.find((order) => order.id === id)?.rows.find((one) => one.id === of);
  if (!found) throw new Error(`${id} has no ${of}`);
  return found;
};
const marks = (orders: OrderView[]) =>
  orders.flatMap(({ id, rows }) =>
    rows.flatMap((one) => one.mismatches.map(({ code, of }) => `${id} ${one.id} ${of}: ${code}`)),
  );

describe('the code of the course', () => {
  it('is the one of `reference/solid`, with every solution of the team', () => {
    for (const info of PREPARED) expect(solution(idOf(info))).toEqual(STATES[idOf(info)]?.files);
    expect(teamSolution('act1/incident')).toBe('act1/incident/shared-rule-everywhere');
    for (const { merged, closed, next } of Object.values(PULL_REQUESTS)) {
      for (const id of [merged, closed, next.merged, next.closed])
        expect(solution(id)).toBeDefined();
    }
  });
});

describe('the order view', () => {
  it('shows the incident of Act 1: the cart and the email do not say what is charged', async () => {
    const { answer } = await judged('act1', 'act1/incident');
    expect(row(answer.orders, 'ana-cart', 'cart').facts).toEqual({
      subtotal: 50000,
      discount: 10000,
      total: 40000,
    });
    expect(row(answer.orders, 'ana-cart', 'charge').facts.total).toBe(45000);
    expect(marks(answer.orders).filter((mark) => mark.startsWith('ana-cart'))).toEqual([
      'ana-cart cart discount: not-what-is-charged',
      'ana-cart cart total: not-what-is-charged',
      'ana-cart reminder price: not-what-is-charged',
    ]);
    expect(row(answer.orders, 'november-order', 'invoice').facts.total).toBe(40000);
  });

  it('makes the documents from what the code charged, with the date of the act', async () => {
    const files = solution(teamSolution('act3/challenge'));
    const price = 'src/shipping/shipping-price.ts';
    const cheap = { ...files, [price]: (files[price] ?? '').replace('9000', '900') };
    const { answer } = await judged('act3', 'act3/express', cheap);
    expect(row(answer.orders, 'express', 'charge').facts.total).toBe(50900);
    expect(row(answer.orders, 'express', 'invoice').facts.total).toBe(50900);
    const { emails } = row(answer.orders, 'express', 'emails');
    expect(emails.map(({ body }) => body).join()).toContain('Cobramos $ 50.900');
    expect(row(answer.orders, 'express', 'invoice').lines.join()).toContain('2027-01-19');
  });

  it('marks nothing in the version of the team, in any act', async () => {
    const last = {
      act1: 'act1/challenge',
      act2: 'act2/challenge',
      act3: 'act3/challenge',
      act4: 'act4/challenge',
      act5: 'act5/challenge',
    };
    for (const [act, step] of Object.entries(last)) {
      const { answer } = await judged(act as ActId, step, solution(teamSolution(step)));
      const broken = answer.orders.flatMap(({ rows }) => rows.filter(({ error }) => error));
      // Here nobody saw a test fail, and Act 2 asks for it.
      const failed = answer.checks
        .filter(({ level, passed }) => !passed && level === 'required')
        .map(({ id }) => id);
      expect.soft(failed, act).toEqual(act === 'act2' ? ['test-seen-failing-then-passing'] : []);
      expect.soft(broken, act).toEqual([]);
      // A card in review is asked in the pull request, which is not merged on the player's code.
      const left = marks(answer.orders).filter((mark) => !mark.startsWith('card-in-review'));
      expect.soft(left, act).toEqual([]);
    }
  });

  it('shows the emails of a rejected card, and what is not written yet', async () => {
    const two = await judged('act2', 'act2/challenge');
    expect(marks(two.answer.orders)).toContain(
      'unshipped-declined emails sent: confirmed-with-no-money',
    );
    const four = await judged('act4', 'act4/pending');
    expect(row(four.answer.orders, 'qr-pending', 'payment').error).toMatchObject({
      kind: 'threw',
      message: 'Nobody reads this answer yet: PENDING',
      at: { file: 'src/payments/qr-provider.ts' },
    });
  });

  it('answers for code that cannot be read, throws, or lost an entry point', async () => {
    const half = { ...baseOf('act1'), 'src/cart/cart-summary.ts': 'export function cartSummary(' };
    const broken = await judged('act1', 'act1/incident', half);
    expect(broken.answer.works).toBe(false);
    expect(row(broken.answer.orders, 'ana-cart', 'cart').error?.at?.file).toBe(
      'src/cart/cart-summary.ts',
    );
    const api = baseOf('act1')['src/orders-api.ts'] ?? '';
    const renamed = { ...baseOf('act1'), 'src/orders-api.ts': api.replace('viewCart', 'showCart') };
    const lost = await judged('act1', 'act1/incident', renamed);
    expect(row(lost.answer.orders, 'ana-cart', 'cart').error).toEqual({
      kind: 'missing',
      message: 'viewCart',
    });
    const odd = api.replace('return cartSummary(cart);', 'return undefined as never;');
    const empty = await judged('act1', null, { ...baseOf('act1'), 'src/orders-api.ts': odd });
    expect(row(empty.answer.orders, 'ana-cart', 'cart').error?.kind).toBe('other-shape');
  });

  it('can follow every order of the course at once, as the playground does', async () => {
    const world = { ...createWorld('act5'), orders: Object.keys(SAMPLES) };
    const result = await judge.ask(judgeRequest(world));
    if (result?.status !== 'done') throw new Error('stopped');
    expect(result.answer.orders).toHaveLength(Object.keys(SAMPLES).length);
  });
});

describe('the map', () => {
  const mapOf = async (act: ActId, step: string, files = baseOf(act)) => {
    const map = projectMap((await judged(act, step, files)).world);
    if (!map) throw new Error('no map');
    return map;
  };

  it('says who asks for each module, and where the rule is written', async () => {
    const map = await mapOf('act1', 'act1/incident');
    const ruled = map.modules.filter(({ tags }) => tags.length > 0).map(({ id }) => id);
    expect(ruled).toEqual([
      'src/cart/cart-summary.ts',
      'src/checkout/create-order.ts',
      'src/emails/abandoned-cart.ts',
    ]);
    expect(map.modules.find(({ id }) => id === 'src/invoices/invoice.ts')?.owner).toBe(
      'Administración',
    );
  });

  it('marks an arrow to code that somebody else asks to change', async () => {
    const map = await mapOf(
      'act1',
      'act1/challenge',
      STATES['act1/challenge/shared-rule-again']?.files,
    );
    expect(map.imports.filter(({ otherOwner }) => otherOwner)).toEqual([
      {
        from: 'src/invoices/invoice.ts',
        to: 'src/coupons/discount.ts',
        typeOnly: false,
        change: 'added',
        otherOwner: true,
      },
    ]);
  });

  it('draws the clock and the providers, from who really reaches them', async () => {
    const outside = (map: Awaited<ReturnType<typeof mapOf>>, to: string) =>
      map.imports.filter((one) => one.to === to).map(({ from, change }) => [from, change]);
    const before = await mapOf('act2', 'act2/incident');
    expect(outside(before, 'clock')).toContainEqual(['src/coupons/discount.ts', undefined]);
    expect(outside(before, 'cards')).toEqual([['src/payments/card-provider.ts', undefined]]);
    const edge = await mapOf('act2', 'act2/incident', STATES['act2/incident/from-the-edge']?.files);
    expect(outside(edge, 'clock')).toContainEqual(['src/coupons/discount.ts', 'removed']);
    expect(outside(edge, 'clock')).toContainEqual(['src/orders-api.ts', 'added']);
  });

  it('says which places the compiler watches when a shipping type arrives', async () => {
    const eyes = (map: Awaited<ReturnType<typeof mapOf>>) =>
      Object.fromEntries(
        map.modules.flatMap(({ id, watched }) => (watched === undefined ? [] : [[id, watched]])),
      );
    expect(eyes(await mapOf('act3', 'act3/pickup'))).toEqual({
      'src/emails/order-confirmed.ts': false,
      'src/shipping/shipping-label.ts': false,
      'src/shipping/shipping-price.ts': true,
    });
    const team = solution('act3/guard/table-per-operation');
    expect(eyes(await mapOf('act3', 'act3/guard', team))).toEqual({
      'src/emails/order-confirmed.ts': true,
      'src/shipping/shipping-label.ts': true,
      'src/shipping/shipping-price.ts': true,
    });
  });

  it('draws a file that is imported and does not exist, and what does not compile', async () => {
    const text = `import { x } from '../rates';\nexport const cartSummary = () => x;`;
    const files = { ...baseOf('act1'), 'src/cart/cart-summary.ts': text };
    const { modules } = await mapOf('act1', 'act1/incident', files);
    expect(modules.find(({ missing }) => missing)?.id).toBe('src/rates.ts');
    expect(modules.find(({ id }) => id === 'src/cart/cart-summary.ts')).toMatchObject({
      touched: true,
      broken: true,
    });
  });
});

describe('the world', () => {
  it('is plain data: saved and read again, it is the same', async () => {
    const { world } = await judged('act2', 'act2/incident');
    expect(JSON.parse(JSON.stringify(world))).toEqual(world);
  });

  it('ignores an answer about files that changed since then', async () => {
    const world = save(edit(createWorld('act1'), 'src/money.ts', '// empty'));
    const result = await judge.ask(judgeRequest(world));
    const later = save(edit(world, 'src/money.ts', '// other'));
    expect(applyJudged(later, world.save, result)).toEqual({ world: later, events: [] });
  });

  it('keeps nothing to save when the text goes back to what was saved', () => {
    const world = createWorld('act1');
    const text = world.files['src/money.ts'] ?? '';
    expect(edit(edit(world, 'src/money.ts', 'x'), 'src/money.ts', text).drafts).toEqual({});
  });
});

/** Two missions of Act 2, only to play: the real ones are the content's. */
const chapter: SolidChapter = {
  slug: 'solid',
  title: 'Prueba',
  clock: (world: SolidWorld) => world.now,
  acts: [
    {
      id: 'act2',
      title: 'Prueba',
      initialState: () => createWorld('act2'),
      transition: [],
      estimatedMinutes: 1,
      missions: [
        {
          id: 'T.1',
          title: 'Prueba',
          type: 'repair',
          effects: ['step:act2/incident'],
          trigger: [{ from: 'nico', text: 'Dale.' }],
          goal: 'Que ande.',
          hints: ['Uno', 'Dos', 'Tres'],
          complete: stepPasses('act2/incident'),
          reactions: [
            {
              id: 'loop',
              when: (event) => event.type === 'project.saved' && event.status === 'timeout',
              say: [{ from: 'nico', text: 'No terminaba.' }],
            },
            {
              id: 'slow',
              holds: ({ missionEvents }) => missionEvents.length === 0,
              for: 60_000,
              say: [{ from: 'nico', text: '¿Seguís ahí?' }],
            },
          ],
          closing: [{ from: 'nico', text: 'Quedó.' }],
        },
        {
          id: 'T.2',
          title: 'Prueba',
          type: 'answer',
          effects: ['step:act2/request'],
          trigger: [{ from: 'caro', text: 'Otra cosa.' }],
          goal: 'Contestá.',
          hints: ['Uno', 'Dos', 'Tres'],
          questions: [
            {
              id: 'q',
              ask: [{ from: 'caro', text: '¿Sí?' }],
              options: [
                { id: 'no', text: 'No', reply: [{ from: 'caro', text: 'Mmm.' }] },
                { id: 'yes', text: 'Sí', correct: true, reply: [{ from: 'caro', text: 'Bien.' }] },
              ],
            },
          ],
          closing: [{ from: 'caro', text: 'Gracias.' }],
        },
      ],
      closing: [{ from: 'nico', text: 'Listo.' }],
    },
  ],
};

const RULE = 'src/coupons/discount.ts';
const TEST = 'src/coupons/discount.test.ts';

describe('playing', () => {
  it('goes from the red test to the fix, and to the next mission', async () => {
    const play = playChapter(chapter, { judge });
    const team = 'act2/incident/default-parameter';
    expect(play.chat).toEqual(['nico: Dale.']);
    expect(play.wait(61_000)).toEqual(['nico: ¿Seguís ahí?']);
    expect(play.hint()).toEqual(['Uno']);

    play.write(TEST, STATES[team]?.red?.[TEST] ?? '');
    play.write(RULE, STATES[team]?.red?.[RULE] ?? '');
    expect(await play.save()).toEqual([]);
    expect(play.world.red?.tests).toHaveLength(1);

    // The bug is fixed, and another test fails: what was proved stays proved.
    play.write(RULE, STATES[team]?.files[RULE] ?? '');
    play.write(
      TEST,
      (text) =>
        `${text}\ntest('mine', () => {\n  expect(couponDiscount(sampleCart)).toBe(1);\n});\n`,
    );
    await play.save();
    expect(play.mission).toBe('T.1');
    play.write(TEST, STATES[team]?.files[TEST] ?? '');
    expect(await play.save()).toEqual(['nico: Quedó.', 'caro: Otra cosa.', 'caro: ¿Sí?']);

    expect(play.mission).toBe('T.2');
    expect(play.world).toMatchObject({ step: 'act2/request', judged: null, red: null });
    expect(play.world.files['src/sales/price-at.ts']).toContain('priceAt');
    expect(play.answer('q', 'no')).toEqual(['caro: Mmm.']);
    expect(play.answer('q', 'yes')).toEqual(['caro: Bien.', 'caro: Gracias.', 'nico: Listo.']);
  });

  it('does not take for the red a test that names no date', async () => {
    const play = playChapter(chapter, { judge });
    play.write(
      TEST,
      (text) =>
        `${text}\ntest('mine', () => {\n  expect(couponDiscount({ ...sampleCart, couponCode: 'VERANO20' })).toBe(4000);\n});\n`,
    );
    await play.save();
    expect(play.state.events.at(-1)).toMatchObject({ failedTests: [`${TEST} > mine`] });
    expect(play.world.red).toBeNull();
    await play.red('act2/incident/default-parameter');
    expect(play.world.red?.tests).toHaveLength(1);
  });

  it('survives a loop, and goes back to the last version that worked', async () => {
    const play = playChapter(chapter, { judge });
    play.write(RULE, (text) => text.replace('  const coupon', '  for (;;);\n  const coupon'));
    expect(await play.save()).toEqual(['nico: No terminaba.']);
    expect(play.world.judged).toMatchObject({ status: 'timeout' });
    await play.lastGood();
    expect(play.world.files).toEqual(baseOf('act2'));
    await play.undo();
    expect(play.world.files[RULE]).toContain('for (;;);');
  }, 30_000);

  it('applies the solution of the team, with the test that we saw failing', async () => {
    const play = playChapter(chapter, { judge });
    play.write(RULE, 'export const other = 1;');
    expect(await play.solution('act2/incident/default-parameter')).toEqual([
      'nico: Quedó.',
      'caro: Otra cosa.',
      'caro: ¿Sí?',
    ]);
  });
});

// Not in `reference/solid`: with the real Vitest the answer depends on the zone of the machine.
it('takes an hour without a zone in UTC, so that test of M2.2 passes with the bug', async () => {
  const team = STATES[teamSolution('act2/incident')];
  const test = 'src/coupons/discount.test.ts';
  const seen = async (text: string) => {
    const files = { ...team?.red, [test]: text };
    const { answer } = await judged('act2', 'act2/incident', files);
    return answer.checks.find(({ id }) => id === 'tests-pass')?.passed;
  };
  const text = team?.red?.[test] ?? '';
  expect(text).toContain("T22:00:00-03:00'");
  expect(await seen(text)).toBe(false);
  expect(await seen(text.replace("T22:00:00-03:00'", "T22:00:00'"))).toBe(true);
});
