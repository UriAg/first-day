import { check, compiles, differs, firstProblem, testsPass, today } from './common.ts';
import { api, MONDAY, normalNetwork, order } from './lumen.ts';
import type { Attempt, Env, Project, Step, TestRun } from './types.ts';

/** Each provider answers in its own words. */
const answers =
  (card: string, qr: string): Env['network'] =>
  (url, body) =>
    url === 'https://cards.example/charges'
      ? { status: card }
      : url === 'https://qr.example/payments'
        ? { state: qr }
        : normalNetwork(url, body);

const pay = (project: Project, method: string, answer: string) => {
  const network = answers(answer, answer);
  const { payment, state, emails } = api(project, { network }).pay(order(), method);
  return { payment, state, confirmed: emails.some(({ subject }) => /confirmamos/i.test(subject)) };
};

const PAID = { payment: 'paid', state: 'preparing', confirmed: true };
const REJECTED = { payment: 'rejected', state: 'cancelled', confirmed: false };

const paymentsAreRight = check(
  'known-answers-are-right',
  'Approved, declined and credited do what they did',
  (project) =>
    firstProblem([
      differs('approved card', pay(project, 'card', 'approved'), PAID),
      differs('declined card', pay(project, 'card', 'declined'), REJECTED),
      differs('credited QR', pay(project, 'qr', 'CREDITED'), PAID),
    ]),
);

/** A QR provider of ours, with what it says for each word of its API. */
const qrProvider = (pending: string) => `import type { Order } from '../orders/types';

export function qrProvider(post: (url: string, body: object) => Record<string, string>) {
  return {
    charge(order: Order) {
      const { state } = post('https://qr.example/payments', { reference: order.id });
      if (state === 'CREDITED') return 'paid';
      return state === 'PENDING' ? '${pending}' : 'rejected';
    },
  };
}
`;

const withQr = (id: string, pending: string): TestRun => ({
  id,
  of: 'now',
  now: MONDAY,
  plant: { 'src/payments/qr-provider.ts': qrProvider(pending) },
});

const catches =
  (run: string) =>
  (_: Project, { tests }: Attempt) => {
    const failed = (tests[run] ?? []).filter((test) => !test.passed);
    if (failed.length === 0) return 'every test passes with the broken provider';
    return failed.some((test) => test.error.startsWith('AssertionError'))
      ? null
      : `they fail for another reason: ${failed[0]?.error}`;
  };

const cancel = (project: Project, method: string) => {
  const calls: { url: string; amount: unknown }[] = [];
  const network: Env['network'] = (url, body) => {
    calls.push({ url, amount: body.amount });
    return normalNetwork(url, body);
  };
  const { state, refunded, forAdministration } = api(project, { network }).cancel(order(), method);
  return { state, refunded, listed: forAdministration.length, calls, forAdministration };
};

export const ACT4: Step[] = [
  {
    id: 'act4/pending',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      paymentsAreRight,
      check('expired-is-rejected', 'An expired QR cancels the order', (project) =>
        differs('expired QR', pay(project, 'qr', 'EXPIRED'), REJECTED),
      ),
      check('pending-is-not-paid', 'A QR nobody paid yet is not `paid`', (project) =>
        pay(project, 'qr', 'PENDING').payment === 'paid' ? 'it says paid, with no money' : null,
      ),
      check('pending-is-not-rejected', 'A QR nobody paid yet is not `rejected`', (project) =>
        pay(project, 'qr', 'PENDING').payment === 'rejected' ? 'the money can still come' : null,
      ),
      check('pending-is-our-word', 'The third answer is not a word of the provider', (project) =>
        pay(project, 'qr', 'PENDING').payment === 'PENDING' ? 'it says PENDING' : null,
      ),
      check('pending-order-waits', 'The order waits, and nobody confirms it', (project) => {
        const { state, confirmed } = pay(project, 'qr', 'PENDING');
        return differs('the order', { state, confirmed }, { state: 'waiting', confirmed: false });
      }),
    ],
  },
  {
    id: 'act4/shared-tests',
    runs: [
      today,
      withQr('good', 'pending'),
      withQr('pending-as-paid', 'paid'),
      withQr('pending-as-rejected', 'rejected'),
    ],
    checks: [
      compiles,
      testsPass,
      check(
        'accepts-the-good-providers',
        'The tests pass on both good providers',
        (_, { tests }) => {
          const failed = tests.good?.find((test) => !test.passed);
          return failed ? `"${failed.name}" fails with ${failed.error}` : null;
        },
      ),
      check(
        'catches-pending-as-paid',
        'The tests fail on a provider that says `paid` too early',
        catches('pending-as-paid'),
      ),
      check(
        'catches-pending-as-rejected',
        'The tests fail on a provider that rejects what may still come',
        catches('pending-as-rejected'),
      ),
    ],
  },
  {
    id: 'act4/challenge',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      paymentsAreRight,
      check('card-is-refunded', 'Cancelling gives the money back to the card, once', (project) => {
        const { listed, refunded, calls } = cancel(project, 'card');
        return firstProblem([
          differs('refunded', { listed, refunded }, { listed: 0, refunded: 54500 }),
          differs('calls', calls, [{ url: 'https://cards.example/refunds', amount: 54500 }]),
        ]);
      }),
      check('qr-goes-to-administration', 'A QR order is left for Administration', (project) => {
        const { listed, refunded, calls, forAdministration } = cancel(project, 'qr');
        return firstProblem([
          differs('refunded', { listed, refunded, calls }, { listed: 1, refunded: 0, calls: [] }),
          forAdministration[0]?.includes('1042') ? null : 'the list does not say which order',
        ]);
      }),
      check('cancelled', 'The order ends cancelled', (project) =>
        differs(
          'states',
          ['card', 'qr'].map((method) => cancel(project, method).state),
          ['cancelled', 'cancelled'],
        ),
      ),
    ],
  },
];
