import { check, compiles, differs, firstProblem, shown, testsPass, today } from './common.ts';
import { amountIn, api, cart, line, order, type Cart, type Order } from './lumen.ts';
import type { Project, Step } from './types.ts';

interface Priced {
  cart: Cart;
  discount: number;
  total: number;
}

const priced = (discount: number, total: number, changes: Partial<Cart>): Priced => ({
  cart: cart(changes),
  discount,
  total,
});

/** The cart of the incident is the first one. */
export const CARTS: Priced[] = [
  priced(5000, 45000, { couponCode: 'VERANO20' }),
  priced(2000, 8000, { couponCode: 'VERANO20', lines: [line('Taza', 5000, 2)] }),
  priced(4000, 36000, { couponCode: 'BIENVENIDA10', lines: [line('Silla', 40000)] }),
  priced(0, 50000, { couponCode: null }),
  priced(0, 50000, { couponCode: 'NOEXISTE' }),
];

export const CARTS_WITH_SALE: Priced[] = [
  priced(4000, 46000, {
    couponCode: 'VERANO20',
    lines: [line('Taza', 10000, 2), line('Manta', 30000, 1, true)],
  }),
  priced(0, 30000, { couponCode: 'VERANO20', lines: [line('Manta', 30000, 1, true)] }),
  priced(5000, 75000, {
    couponCode: 'VERANO20',
    lines: [line('Silla', 50000), line('Manta', 30000, 1, true)],
  }),
];

/** «2 Taza y 1 Manta en oferta»: the player has to know which cart it is about. */
const named = ({ lines, couponCode }: Cart): string =>
  lines
    .map(({ quantity, name, onSale }) => `${quantity} ${name}${onSale ? ' en oferta' : ''}`)
    .join(' y ') + (couponCode ? `, ${couponCode}` : ', sin cupón');

const each = (carts: Priced[], problem: (priced: Priced) => string | null) =>
  firstProblem(carts.map(problem));

const cartIsRight = (project: Project, carts: Priced[]) =>
  each(carts, ({ cart, discount, total }) => {
    const seen = api(project).viewCart(cart);
    return differs(`the cart (${named(cart)})`, [seen.discount, seen.total], [discount, total]);
  });

const chargeIsRight = (project: Project, carts: Priced[]) =>
  each(carts, ({ cart, discount, total }) => {
    const charged = api(project).placeOrder(1, cart);
    return differs(
      `the charge (${named(cart)})`,
      [charged.discount, charged.total],
      [discount, total],
    );
  });

const emailAgrees = (project: Project, carts: Priced[]) =>
  each(carts, ({ cart, total }) =>
    differs(
      `the price in the email (${named(cart)})`,
      amountIn(api(project).remindCart(cart).body),
      total,
    ),
  );

const cartEqualsCharge = (carts: Priced[]) =>
  check('cart-equals-charge', 'The cart says what the checkout charges', (project) =>
    each(carts, ({ cart }) => {
      const { viewCart, placeOrder } = api(project);
      return differs(
        `cart against charge (${named(cart)})`,
        viewCart(cart).total,
        placeOrder(1, cart).total,
      );
    }),
  );

/** Paid in November, before the cap. The other coupon no longer exists. */
const oldOrder = order({ couponCode: 'VERANO20', discount: 10000, total: 40000, shippingPrice: 0 });
const forgottenCoupon = order({ couponCode: 'INVIERNO15', discount: 7500, total: 42500 });
const noCoupon = order({ total: 50000, shippingPrice: 0 });

const invoiceShows = (project: Project, paid: Order) => {
  const lines = api(project).invoiceFor(paid);
  const discount = lines.find((text) => /descuento/i.test(text));
  if (!discount) return 'the invoice has no line with the discount';
  return differs('the discount in the invoice', amountIn(discount), paid.discount);
};

const invoiceTotal = check(
  'invoice-total-is-unchanged',
  'The total and the VAT are still the ones that were charged',
  (project) =>
    firstProblem(
      [
        { paid: oldOrder, vat: 6942 },
        { paid: noCoupon, vat: 8678 },
      ].map(({ paid, vat }) => {
        const lines = api(project).invoiceFor(paid);
        const amount = (start: RegExp) => amountIn(lines.find((text) => start.test(text)) ?? '');
        return differs('total and VAT', [amount(/^total/i), amount(/^iva/i)], [paid.total, vat]);
      }),
    ),
);

export const ACT1: Step[] = [
  {
    id: 'act1/incident',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      cartEqualsCharge(CARTS),
      check('charge-keeps-the-cap', 'The charge is still right, with its cap', (project) =>
        chargeIsRight(project, CARTS),
      ),
      check('cart-adds-up', 'The discount and the total of the cart are right', (project) =>
        cartIsRight(project, CARTS),
      ),
      shown('email-agrees', 'The abandoned cart email agrees', (project) =>
        emailAgrees(project, CARTS),
      ),
    ],
  },
  {
    id: 'act1/request',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      cartEqualsCharge([...CARTS, ...CARTS_WITH_SALE]),
      check('old-carts-are-unchanged', 'Carts with nothing on sale cost the same', (project) =>
        firstProblem([cartIsRight(project, CARTS), chargeIsRight(project, CARTS)]),
      ),
      check('cart-skips-sale-items', 'The cart leaves out what is on sale', (project) =>
        cartIsRight(project, CARTS_WITH_SALE),
      ),
      check('charge-skips-sale-items', 'The charge leaves out what is on sale', (project) =>
        chargeIsRight(project, CARTS_WITH_SALE),
      ),
      check('email-agrees', 'The abandoned cart email says the same price', (project) =>
        emailAgrees(project, [...CARTS, ...CARTS_WITH_SALE]),
      ),
    ],
  },
  {
    id: 'act1/challenge',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      check(
        'invoice-says-what-was-charged',
        'The invoice says the discount of that day',
        (project) =>
          firstProblem([oldOrder, forgottenCoupon].map((paid) => invoiceShows(project, paid))),
      ),
      invoiceTotal,
      check('prices-are-unchanged', 'Cart, charge and email did not change', (project) =>
        firstProblem([
          cartIsRight(project, CARTS_WITH_SALE),
          chargeIsRight(project, CARTS_WITH_SALE),
          emailAgrees(project, CARTS_WITH_SALE),
        ]),
      ),
    ],
  },
];
