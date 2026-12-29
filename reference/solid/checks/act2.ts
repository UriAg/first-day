import {
  check,
  compiles,
  differs,
  firstProblem,
  otherDays,
  passAnyDay,
  redRun,
  seenFailing,
  testsPass,
  today,
} from './common.ts';
import { amountIn, api, cart, line, MONDAY, normalNetwork, order } from './lumen.ts';
import type { Env, Project, Step } from './types.ts';

const verano = cart({ couponCode: 'VERANO20' });
const vuelta = cart({ couponCode: 'VUELTA10', lines: [line('Silla', 40000)] });
const always = cart({ couponCode: 'BIENVENIDA10', lines: [line('Silla', 40000)] });

/** Cart, charge and email at one moment. */
const pricesAt = (project: Project, now: string, of = verano) => {
  const lumen = api(project, { now });
  return [
    lumen.viewCart(of).total,
    lumen.placeOrder(1, of).total,
    amountIn(lumen.remindCart(of).body),
  ];
};

const same = (price: number) => [price, price, price];

const priceAt = (project: Project, of: typeof verano, moment: string, env: Partial<Env> = {}) => {
  const panel = project.load('src/sales/price-at', env) as unknown as {
    priceAt(cart: typeof verano, moment: Date): number;
  };
  return panel.priceAt(of, new Date(moment));
};

const declined: Env['network'] = () => ({ status: 'declined' });

const receipt = 'Cobramos $ 54.500';

/** What both versions of the pull request must keep doing. */
const sameAsBefore = check('nothing-changes', 'The texts are the same as before', (project) => {
  const lumen = api(project);
  return firstProblem([
    differs('prices', pricesAt(project, MONDAY, always), same(36000)),
    lumen.invoiceFor(order()).includes('Total: $ 54.500') ? null : 'the invoice has another total',
    differs('emails', lumen.pay(order()).emails[0]?.subject, 'Confirmamos tu pedido 1042'),
  ]);
});

export const ACT2: Step[] = [
  {
    id: 'act2/incident',
    runs: [today, redRun, ...otherDays],
    checks: [
      compiles,
      testsPass,
      check('coupon-works-on-sunday-night', 'It works until Sunday at midnight', (project) =>
        firstProblem(
          ['20:59:00', '21:00:00', '22:00:00', '23:59:59'].map((time) =>
            differs(time, pricesAt(project, `2027-01-17T${time}-03:00`), same(45000)),
          ),
        ),
      ),
      check('coupon-ends-at-midnight', 'On Monday it does not work', (project) =>
        firstProblem(
          ['2027-01-18T00:00:00-03:00', MONDAY].map((now) =>
            differs(now, pricesAt(project, now), same(50000)),
          ),
        ),
      ),
      check('other-coupons-are-unchanged', 'A coupon with no last day always works', (project) =>
        differs(
          'BIENVENIDA10',
          pricesAt(project, '2030-06-01T12:00:00-03:00', always),
          same(36000),
        ),
      ),
      seenFailing,
      passAnyDay,
    ],
  },
  {
    id: 'act2/request',
    adds: {
      'src/sales/price-at.ts': `import type { Cart } from '../orders/types';

/** For the Sales panel: what the products of a cart cost at a given moment. */
export function priceAt(cart: Cart, moment: Date): number {
  throw new Error('priceAt is not written yet');
}
`,
    },
    runs: [today, ...otherDays],
    checks: [
      compiles,
      testsPass,
      check('price-on-friday', 'On Friday VUELTA10 is over, and today it works', (project) =>
        firstProblem([
          differs('Friday', priceAt(project, vuelta, '2027-01-22T12:00:00-03:00'), 40000),
          differs('today', priceAt(project, vuelta, MONDAY), 36000),
        ]),
      ),
      check('price-on-the-last-night', 'On Thursday at 22:00 it still works', (project) =>
        differs('Thursday', priceAt(project, vuelta, '2027-01-21T22:00:00-03:00'), 36000),
      ),
      check(
        'price-does-not-read-the-clock',
        'The answer does not depend on the day it is asked',
        (project) =>
          firstProblem(
            ['2026-01-01T12:00:00Z', '2029-01-01T12:00:00Z'].map((now) =>
              firstProblem([
                differs(now, priceAt(project, vuelta, '2027-01-20T12:00:00-03:00', { now }), 36000),
                differs(now, priceAt(project, vuelta, '2027-01-22T12:00:00-03:00', { now }), 40000),
              ]),
            ),
          ),
      ),
      check('cart-is-unchanged', 'The cart, the charge and the email still use today', (project) =>
        firstProblem([
          differs('Sunday', pricesAt(project, '2027-01-17T22:00:00-03:00'), same(45000)),
          differs('Monday', pricesAt(project, MONDAY), same(50000)),
        ]),
      ),
      passAnyDay,
    ],
  },
  { id: 'act2/pr', runs: [today], checks: [compiles, testsPass, sameAsBefore] },
  {
    id: 'act2/pr-next',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      sameAsBefore,
      check('receipt-is-sent', 'The payment also sends a receipt with the amount', (project) =>
        api(project)
          .pay(order())
          .emails.some((email) => email.body.includes(receipt))
          ? null
          : 'no email says how much was charged',
      ),
    ],
  },
  {
    id: 'act2/challenge',
    runs: [today, redRun],
    checks: [
      compiles,
      testsPass,
      check('rejected-card-gets-no-email', 'A rejected card gets no confirmation', (project) => {
        const { payment, emails } = api(project, { network: declined }).pay(order());
        return firstProblem([
          differs('payment', payment, 'rejected'),
          emails.some((email) => /confirmamos/i.test(email.subject)) ? 'it sent it anyway' : null,
        ]);
      }),
      check('approved-card-gets-the-email', 'An approved card still gets it', (project) => {
        const { payment, emails } = api(project, { network: normalNetwork }).pay(order());
        return firstProblem([
          differs('payment', payment, 'paid'),
          emails.some((email) => /confirmamos/i.test(email.subject))
            ? null
            : 'nobody writes to them',
        ]);
      }),
      check('charges-once', 'Each payment is charged once, for its total', (project) => {
        const charges: unknown[] = [];
        api(project, {
          network(_url, body) {
            charges.push(body.amount);
            return { status: 'approved' };
          },
        }).pay(order());
        return differs('charges', charges, [54500]);
      }),
      seenFailing,
    ],
  },
];
