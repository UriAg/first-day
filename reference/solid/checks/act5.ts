import { check, compiles, differs, firstProblem, shown, testsPass, today } from './common.ts';
import {
  amountIn,
  ana,
  api,
  bar,
  cart,
  line,
  normalNetwork,
  order,
  pesos,
  priceAt,
  type Order,
} from './lumen.ts';
import type { Env, Project, Step } from './types.ts';

const THANKS = 'Gracias por comprar en Lumen.';

const PAID = {
  normal: order({ discount: 5000, total: 49500 }),
  gift: order({ gift: true }),
  pickup: order({ shipping: 'storePickup', shippingPrice: 0, total: 50000 }),
  company: order({ customer: bar }),
};
/** They are in two of the groups: the first one of the list of Vera wins. */
const MIXED = {
  companyPickup: order({ customer: bar, shipping: 'storePickup', shippingPrice: 0, total: 50000 }),
  companyGift: order({ customer: bar, gift: true }),
  pickupGift: order({ gift: true, shipping: 'storePickup', shippingPrice: 0, total: 50000 }),
};
const VAT: Record<number, number> = { 49500: 8591, 54500: 9459, 50000: 8678 };

const DELIVERY: Record<string, [label: string, arrival: string]> = {
  home: ['Envío a domicilio', 'Tu pedido llega a tu domicilio.'],
  storePickup: ['Retiro en el local', 'Te avisamos cuando lo puedas retirar en el local.'],
};

const amounts = (of: Order) => [
  '2 x Lámpara: $ 50.000',
  ...(of.discount > 0 ? [`Descuento: -${pesos(of.discount)}`] : []),
  `Envío: ${pesos(of.shippingPrice)}`,
  `Total: ${pesos(of.total)}`,
  `IVA incluido: ${pesos(VAT[of.total] ?? 0)}`,
];

const delivery = (of: Order) => `Entrega: ${DELIVERY[of.shipping]?.[0]}, ${of.customer.address}`;

const emailOf = (of: Order) => [
  `Hola ${of.customer.name}. Ya recibimos tu pago.`,
  ...amounts(of),
  delivery(of),
  DELIVERY[of.shipping]?.[1],
  THANKS,
];

const invoiceOf = (of: Order, closing: string[] = [THANKS]) => [
  `Factura ${of.customer.kind === 'company' ? 'A' : 'B'} del pedido 1042`,
  'Fecha: 2027-01-18',
  `${of.customer.kind === 'company' ? 'CUIT' : 'CUIL'}: ${of.customer.taxNumber}`,
  `Cliente: ${of.customer.name}`,
  ...amounts(of),
  ...closing,
];

const all = Object.values(PAID);

const emailsAreUnchanged = (id: string, what: string) =>
  check(id, what, (project) =>
    firstProblem(
      all.map((of) =>
        differs('email', api(project).pay(of, 'card').emails[0]?.body.split('\n'), emailOf(of)),
      ),
    ),
  );
const emailIsUnchanged = emailsAreUnchanged(
  'email-is-unchanged',
  'The confirmation email is the same, gifts too',
);

const slip = (project: Project, of: Order) => api(project).packingSlipFor(of);

const slips = [
  check('gift-hides-the-price', 'The packing slip of a gift has no price', (project) => {
    const priced = slip(project, PAID.gift).find((text) => /\$|50\.?000/.test(text));
    return priced ? `it says "${priced}"` : null;
  }),
  check(
    'slip-says-what-to-pack',
    'Every packing slip has products, buyer and delivery',
    (project) =>
      firstProblem(
        all.map((of) => {
          const text = slip(project, of).join('\n');
          const needs = ['1042', '2 x Lámpara', of.customer.name, delivery(of)];
          const missing = needs.find((need) => !text.includes(need));
          return missing ? `"${missing}" is missing` : null;
        }),
      ),
  ),
  shown('normal-slip-keeps-the-price', 'A normal packing slip still has prices', (project) =>
    slip(project, PAID.normal).join().includes('$ 50.000') ? null : 'it has none',
  ),
];

/** The documents that are not invoices, which a change to the invoice must respect. */
const invoiceIsUnchanged = check('invoice-is-unchanged', 'The invoice is the same', (project) =>
  firstProblem(all.map((of) => differs('invoice', api(project).invoiceFor(of), invoiceOf(of)))),
);

/** The words of Vera. The period at the end is free. */
const COMPANY = /^se suma a la cuenta de tu empresa\.?$/i;
const PICKUP = /^traé esta factura para retirar en el local\.?$/i;
const GIFT = /^cambios: 30 días con el ticket de regalo\.?$/i;

const closings: [of: Order, says: RegExp][] = [
  [PAID.company, COMPANY],
  [PAID.pickup, PICKUP],
  [PAID.gift, GIFT],
];

const footer = [
  check('footer-of-each-case', 'Companies, pickups and gifts have their own last line', (project) =>
    firstProblem(
      closings.map(([of, says]) => {
        const last = api(project).invoiceFor(of).at(-1) ?? '';
        return says.test(last) ? null : `the last line says "${last}"`;
      }),
    ),
  ),
  check('footer-when-two-meet', 'Of two cases, the first of the list wins', (project) =>
    firstProblem(
      (
        [
          [MIXED.companyPickup, COMPANY],
          [MIXED.companyGift, COMPANY],
          [MIXED.pickupGift, PICKUP],
        ] as const
      ).map(([of, says]) => {
        const last = api(project).invoiceFor(of).at(-1) ?? '';
        return says.test(last) ? null : `the last line says "${last}"`;
      }),
    ),
  ),
  check('slip-has-no-invoice-line', 'The packing slip does not take the new lines', (project) => {
    const taken = closings
      .flatMap(([of]) => slip(project, of))
      .find((text) => /tu empresa|esta factura|^cambios/i.test(text));
    return taken ? `it says "${taken}"` : null;
  }),
  check('footer-replaces-the-thanks', 'It replaces the thanks', (project) =>
    closings.some(([of]) => api(project).invoiceFor(of).includes(THANKS))
      ? 'the invoice still says thanks'
      : null,
  ),
  check('rest-of-the-invoice', 'Everything else is the same', (project) =>
    firstProblem([
      differs('normal', api(project).invoiceFor(PAID.normal), invoiceOf(PAID.normal)),
      ...closings.map(([of]) =>
        differs('others', api(project).invoiceFor(of).slice(0, -1), invoiceOf(of, [])),
      ),
    ]),
  ),
];

const answering =
  (card: string, qr: string): Env['network'] =>
  (url, body) =>
    url.endsWith('/charges')
      ? { status: card }
      : url.endsWith('/payments')
        ? { state: qr }
        : normalNetwork(url, body);

const outcomes = (project: Project, card: string, qr: string) => {
  const lumen = api(project, { network: answering(card, qr) });
  return [
    lumen.pay(PAID.normal, 'card'),
    lumen.retryPay(PAID.normal, 'card'),
    lumen.pay(PAID.normal, 'qr'),
    lumen.retryPay(PAID.normal, 'qr'),
  ].map(({ payment, state, emails }) => `${payment} ${state} ${emails.length}`);
};

const paymentsAreUnchanged = check('payments-are-unchanged', 'Payments do the same', (project) => {
  const ok = 'paid preparing 1';
  return firstProblem([
    differs('yes', outcomes(project, 'approved', 'CREDITED'), [ok, ok, ok, ok]),
    differs('no', outcomes(project, 'declined', 'EXPIRED'), [
      'rejected cancelled 0',
      'rejected waiting 0',
      'rejected cancelled 0',
      'rejected waiting 0',
    ]),
    differs('pending', outcomes(project, 'approved', 'PENDING').slice(2), [
      'pending waiting 0',
      'pending waiting 0',
    ]),
  ]);
});

const bulk = cart({ customer: { ...ana, wholesale: true } });
/** Paid when the wholesale discount was 10%. */
const oldBulk = order({ customer: bulk.customer, discount: 5000, total: 49500 });

const mayorista = (project: Project, of: Order) => {
  const found = api(project)
    .invoiceFor(of)
    .find((text) => /descuento/i.test(text));
  return { says: /mayorista/i.test(found ?? ''), amount: amountIn(found ?? '') };
};

export const ACT5: Step[] = [
  {
    id: 'act5/gift',
    runs: [today],
    checks: [compiles, testsPass, ...slips, emailIsUnchanged, invoiceIsUnchanged],
  },
  { id: 'act5/pr', runs: [today], checks: [compiles, testsPass, paymentsAreUnchanged] },
  {
    id: 'act5/pr-next',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      paymentsAreUnchanged,
      check('card-in-review-waits', 'A card in review leaves the order waiting', (project) =>
        differs('cards', outcomes(project, 'in_review', 'CREDITED').slice(0, 2), [
          'pending waiting 0',
          'pending waiting 0',
        ]),
      ),
    ],
  },
  {
    id: 'act5/footer',
    runs: [today],
    checks: [compiles, testsPass, ...footer, ...slips, emailIsUnchanged],
  },
  {
    id: 'act5/challenge',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      check('wholesale-total', 'A wholesale customer pays 15% less, with no cap', (project) =>
        firstProblem([
          differs('the cart', api(project).viewCart(bulk).total, 47000),
          differs('the charge', api(project).placeOrder(1, bulk).total, 47000),
          differs('the price in the email', amountIn(api(project).remindCart(bulk).body), 42500),
        ]),
      ),
      check('sales-panel-agrees', 'The Sales panel gives the same price', (project) =>
        differs('panel', priceAt(project, bulk, '2027-01-29T10:00:00-03:00'), 42500),
      ),
      check('wholesale-has-no-coupon', 'A coupon adds nothing to it', (project) =>
        differs(
          'charge',
          api(project).placeOrder(1, { ...bulk, couponCode: 'BIENVENIDA10' }).total,
          47000,
        ),
      ),
      check('others-pay-the-same', 'Everybody else pays the same', (project) => {
        const coupon = cart({ couponCode: 'BIENVENIDA10', lines: [line('Silla', 40000)] });
        return firstProblem([
          differs('no coupon', api(project).placeOrder(1, cart()).total, 54500),
          differs('coupon', api(project).placeOrder(1, coupon).total, 40500),
        ]);
      }),
      check('wholesale-invoice', 'Their invoice names the wholesale discount', (project) =>
        mayorista(project, api(project).placeOrder(1, bulk)).says ? null : 'it does not name it',
      ),
      check(
        'wholesale-invoice-says-what-was-charged',
        'An old wholesale invoice still says its own discount',
        (project) => differs('discount', mayorista(project, oldBulk).amount, 5000),
      ),
      check('other-invoices-do-not', 'The rest of the invoices do not name it', (project) =>
        mayorista(project, PAID.normal).says ? 'it names it for everybody' : null,
      ),
      ...slips,
      // The email of a wholesale customer may name the discount or not: nobody asked.
      emailsAreUnchanged('other-emails-are-unchanged', 'The email of the others is the same'),
    ],
  },
];
