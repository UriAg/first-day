import {
  eachTextApart,
  invoiceApproved,
  invoiceRemembers,
  ruleApproved,
  ruleInOnePlace,
  textsApproved,
} from './act1-design.ts';
import { ANA_CART, api, ORDERS, TODAY, type Cart, type Order } from './act1-store.ts';
import { check, compiles, differs, firstProblem, testsPass, today } from './common.ts';
import { amountIn, pesos } from './lumen.ts';
import type { Attempt, Check, Project, Remark, Step } from './types.ts';

interface Priced {
  cart: Cart;
  discount: number;
  total: number;
}

const priced = (discount: number, total: number, changes: Partial<Cart>): Priced => ({
  cart: { ...ANA_CART, ...changes },
  discount,
  total,
});

/** The cart of the ticket is the first one. */
export const CARTS: Priced[] = [
  priced(5000, 45000, {}),
  priced(2000, 8000, { lines: [{ name: 'Taza', price: 5000, quantity: 2 }] }),
  priced(4000, 36000, {
    couponCode: 'BIENVENIDA10',
    lines: [{ name: 'Silla', price: 20000, quantity: 2 }],
  }),
  priced(0, 50000, { couponCode: null }),
  priced(0, 50000, { couponCode: 'NOEXISTE' }),
];

/** «2 Taza, VERANO20»: the player has to know which cart it is about. */
const named = ({ lines, couponCode }: Cart): string =>
  `${lines.map(({ quantity, name }) => `${quantity} ${name}`).join(' y ')}, ${couponCode ?? 'sin cupón'}`;

const each = (problem: (priced: Priced) => string | null) => firstProblem(CARTS.map(problem));

const cartIsRight = (project: Project) =>
  each(({ cart, discount, total }) => {
    const seen = api(project).viewCart(cart);
    return differs(`the cart (${named(cart)})`, [seen.discount, seen.total], [discount, total]);
  });

const chargeIsRight = (project: Project) =>
  each(({ cart, discount, total }) => {
    const paid = api(project).placeOrder(1, cart, TODAY);
    return differs(`the charge (${named(cart)})`, [paid.discount, paid.total], [discount, total]);
  });

const cartEqualsCharge = check(
  'cart-equals-charge',
  'The cart says what the checkout charges',
  (project) =>
    each(({ cart }) => {
      const { viewCart, placeOrder } = api(project);
      return differs(
        `cart against charge (${named(cart)})`,
        viewCart(cart).total,
        placeOrder(1, cart, TODAY).total,
      );
    }),
);

const pricesAreUnchanged = check(
  'prices-are-unchanged',
  'Cart and charge did not change',
  (project) => firstProblem([cartIsRight(project), chargeIsRight(project)]),
);

const productsOf = ({ lines }: Cart) =>
  lines.map(({ quantity, name, price }) => `${quantity} x ${name}: ${pesos(price * quantity)}`);

/** Everything of a document but the line of the discount, in any order. */
const restIsThere = (what: string, text: string[], order: Order, others: string[]) => {
  const missing = [...productsOf(order), `Total: ${pesos(order.total)}`, ...others].find(
    (line) => !text.some((written) => written.includes(line)),
  );
  return missing ? `${what} of ${order.id}: "${missing}" is missing` : null;
};

const linesOf = (project: Project, order: Order) => ({
  email: api(project).confirmationFor(order).body.split('\n'),
  invoice: api(project).invoiceFor(order),
});

const VAT: Record<number, number> = {
  [ORDERS.ana.id]: 7810,
  [ORDERS.studio.id]: 13017,
  [ORDERS.november.id]: 6942,
  [ORDERS.novemberPlain.id]: 5207,
};

const restOfTheInvoice = (project: Project, order: Order) =>
  restIsThere('the invoice', linesOf(project, order).invoice, order, [
    `Factura del pedido ${order.id}`,
    `Cliente: ${order.customer.name}`,
    `IVA incluido: ${pesos(VAT[order.id] ?? 0)}`,
  ]);

const restOfTheEmail = (project: Project, order: Order) =>
  restIsThere('the email', linesOf(project, order).email, order, [
    `Hola ${order.customer.name}.`,
    'Te avisamos cuando salga.',
  ]);

/** Any of these words is a line about the discount: mission 2 changes which one. */
const discountLine = (lines: string[]) => lines.find((text) => /descuento|ahorr/i.test(text));

const saysSaved = (text: string) => text.startsWith('¡Ahorraste $ ');

const documentsAreUnchanged = check(
  'documents-are-unchanged',
  'The email and the invoice say the same as before',
  (project) =>
    firstProblem(
      [ORDERS.ana, ORDERS.studio, ORDERS.novemberPlain].flatMap((order) => {
        const { email, invoice } = linesOf(project, order);
        const amount = (lines: string[]) => amountIn(discountLine(lines) ?? '') ?? 0;
        return [
          restOfTheEmail(project, order),
          restOfTheInvoice(project, order),
          differs(`the discount in the email of ${order.id}`, amount(email), order.discount),
          differs(`the discount in the invoice of ${order.id}`, amount(invoice), order.discount),
          order.discount > 0 && ![email, invoice].every((lines) => lines.some(saysSaved))
            ? `the text of the discount changed in ${order.id}`
            : null,
        ];
      }),
    ),
);

/** «Descuento: $ 5.000», with or without a minus sign, and nothing of the text of Sales. */
const invoiceSaysDiscount = (project: Project, orders: Order[]) =>
  firstProblem(
    orders.map((order) => {
      const { invoice } = linesOf(project, order);
      if (invoice.some((text) => /ahorr/i.test(text)))
        return `the invoice of ${order.id} still says "${discountLine(invoice)}"`;
      const line = invoice.find((text) => /descuento/i.test(text));
      if (!line) return `the invoice of ${order.id} has no line with the discount`;
      return differs(`the discount in the invoice of ${order.id}`, amountIn(line), order.discount);
    }),
  );

/** A check on the design: it speaks once the rest of the step is right. */
function design(
  id: string,
  what: string,
  behavior: Check[],
  probe: (project: Project) => Remark | null,
): Check {
  const remark = (attempt: Attempt) =>
    behavior.some(({ run }) => run(attempt) !== null) ? null : probe(attempt.project);
  return {
    id,
    what,
    level: 'required',
    remark,
    run(attempt) {
      const found = remark(attempt);
      return found && `${found.reason} at ${found.file}:${found.line + 1}`;
    },
  };
}

const CART = [
  compiles,
  testsPass,
  check('charge-keeps-the-cap', 'The charge is still right, with its cap', chargeIsRight),
  cartEqualsCharge,
  check('cart-adds-up', 'The discount and the total of the cart are right', cartIsRight),
  documentsAreUnchanged,
];

const INVOICE = [
  compiles,
  testsPass,
  check('invoice-says-discount', 'The invoice says «Descuento», with its amount', (project) =>
    invoiceSaysDiscount(project, [ORDERS.studio, ORDERS.ana]),
  ),
  check('email-keeps-its-text', 'The email still says what Sales asked for', (project) =>
    firstProblem(
      [ORDERS.studio, ORDERS.ana].map((order) =>
        linesOf(project, order).email.includes(`¡Ahorraste ${pesos(order.discount)}!`)
          ? null
          : `the email of ${order.id} does not say "¡Ahorraste ${pesos(order.discount)}!"`,
      ),
    ),
  ),
  check('rest-of-the-documents', 'Products, total and VAT are the ones of before', (project) =>
    firstProblem([
      ...[ORDERS.ana, ORDERS.studio, ORDERS.novemberPlain].flatMap((order) => [
        restOfTheEmail(project, order),
        restOfTheInvoice(project, order),
      ]),
      linesOf(project, ORDERS.novemberPlain).email.some((text) => /ahorr|descuento/i.test(text))
        ? 'the email of a purchase with no coupon tells a discount'
        : null,
    ]),
  ),
  pricesAreUnchanged,
];

const CHALLENGE = [
  compiles,
  testsPass,
  check('invoice-total-is-unchanged', 'Total and VAT are still the ones charged', (project) =>
    firstProblem(
      [ORDERS.november, ORDERS.novemberPlain, ORDERS.ana].map((order) =>
        restOfTheInvoice(project, order),
      ),
    ),
  ),
  check('invoice-says-what-was-charged', 'Every invoice says the discount of its day', (project) =>
    invoiceSaysDiscount(project, [
      ORDERS.november,
      ORDERS.novemberBar,
      ORDERS.december,
      ORDERS.studio,
      ORDERS.ana,
    ]),
  ),
  check('email-keeps-its-text', 'The email of today is the same', (project) =>
    linesOf(project, ORDERS.ana).email.includes(`¡Ahorraste ${pesos(ORDERS.ana.discount)}!`)
      ? null
      : 'the email does not say what Ana saved',
  ),
  pricesAreUnchanged,
];

const onePlace = (behavior: Check[], probe = ruleInOnePlace) =>
  design('rule-in-one-place', 'One change of the rule reaches everyone', behavior, probe);

/** After the first mission it is not the ticket any more, and the words are others. */
const copiedAgain = (project: Project): Remark | null => {
  const remark = ruleInOnePlace(project);
  return remark && { ...remark, reason: 'copied-again' };
};

const textsApart = design(
  'each-text-apart',
  'Sales and Administration change different functions',
  INVOICE,
  eachTextApart,
);

export const ACT1: Step[] = [
  {
    id: 'act1/cart',
    runs: [today],
    checks: [...CART, onePlace(CART)],
    approval: ({ project }) => ruleApproved(project),
  },
  {
    id: 'act1/invoice',
    runs: [today],
    checks: [...INVOICE, textsApart, onePlace(INVOICE, copiedAgain)],
    approval: ({ project }) => textsApproved(project),
  },
  {
    id: 'act1/challenge',
    runs: [today],
    checks: [
      ...CHALLENGE,
      design(
        'invoice-remembers',
        'What was already charged does not follow the rule of today',
        CHALLENGE,
        invoiceRemembers,
      ),
      onePlace(CHALLENGE, copiedAgain),
    ],
    approval: ({ project }) => invoiceApproved(project),
  },
];
