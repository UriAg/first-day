import { raiseTheCap } from './act1-design.ts';
import { ANA_CART, api as act1Api, ORDERS, TODAY } from './act1-store.ts';
import { emailTextFor, type Fact } from './facts.ts';
import { api, cart, normalNetwork, order } from './lumen.ts';

const verano = cart({ couponCode: 'VERANO20' });

/** Each incident really happens in the base code of its act, with the numbers of the story. */
export const BEFORE: Fact[] = [
  {
    act: 'act1',
    what: "Ana's cart says",
    is: 40000,
    ask: (p) => act1Api(p).viewCart(ANA_CART).total,
  },
  {
    act: 'act1',
    what: 'and she is charged',
    is: 45000,
    ask: (p) => act1Api(p).placeOrder(1, ANA_CART, TODAY).total,
  },
  {
    act: 'act1',
    what: 'the invoice of Estudio Norte says',
    is: '¡Ahorraste $ 5.000!',
    ask: (p) => act1Api(p).invoiceFor(ORDERS.studio)[3],
  },
  {
    act: 'act1',
    what: 'after mission 2, the invoice of November, with a total of $ 40.000, says',
    is: 'Descuento: $ 5.000',
    from: 'act1/invoice/discount-apart',
    ask: (p) => act1Api(p).invoiceFor(ORDERS.november)[3],
  },
  ...(
    [
      ['with the rule in one place', 'act1/cart/shared-rule', '42000/42000'],
      [
        'with the cap copied, and changed only in the checkout',
        'act1/cart/copied-cap',
        '45000/42000',
      ],
    ] as const
  ).map(([what, from, is]): Fact => ({
    act: 'act1',
    what: `the cap goes up to $ 8.000 ${what}: cart and charge`,
    is,
    from,
    ask(p) {
      const raised = raiseTheCap(p).find(({ charge }) => charge === 42000);
      return `${raised?.cart}/${raised?.charge}`;
    },
  })),
  ...(
    [
      ['read from the order', 'act1/challenge/stored-discount', 5000],
      ['with a condition on the date', 'act1/challenge/date-condition', 8000],
    ] as const
  ).map(([what, from, is]): Fact => ({
    act: 'act1',
    what: `the same, in the invoice of what Ana already paid, ${what}`,
    is,
    from,
    ask: (p) => raiseTheCap(p)[0]?.invoice,
  })),
  ...(
    [
      ['Sunday 20:59', '2027-01-17T20:59:00-03:00', 45000],
      ['Sunday 21:00', '2027-01-17T21:00:00-03:00', 50000],
      ['Sunday 22:00', '2027-01-17T22:00:00-03:00', 50000],
    ] as const
  ).map(([day, now, is]): Fact => ({
    act: 'act2',
    what: `the cart with the coupon, on ${day}`,
    is,
    ask: (p) => api(p, { now }).viewCart(verano).total,
  })),
  {
    act: 'act2',
    what: 'a rejected card, and its emails',
    is: 'rejected: Confirmamos tu pedido 1042',
    ask(p) {
      const { payment, emails } = api(p, { network: () => ({ status: 'declined' }) }).pay(order());
      return `${payment}: ${emails[0]?.subject}`;
    },
  },
  {
    act: 'act3',
    what: 'with pickup only where the compiler asks, the price is',
    is: 0,
    from: 'act3/pickup/only-the-compiler',
    ask: (p) => api(p).viewCart(cart({ shipping: 'storePickup' })).shipping,
  },
  {
    act: 'act3',
    what: 'and the email says',
    is: 'Tu pedido llega a tu domicilio.',
    from: 'act3/pickup/only-the-compiler',
    ask: (p) => emailTextFor(p, 'storePickup'),
  },
  {
    act: 'act4',
    what: 'a pending QR read as paid leaves the order',
    is: 'preparing',
    from: 'act4/pending/pending-as-paid',
    ask: (p) => api(p, { network: () => ({ state: 'PENDING' }) }).pay(order(), 'qr').state,
  },
  {
    act: 'act4',
    what: 'a pending QR read as rejected leaves the order',
    is: 'cancelled',
    from: 'act4/pending/pending-as-rejected',
    ask: (p) => api(p, { network: () => ({ state: 'PENDING' }) }).pay(order(), 'qr').state,
  },
  {
    act: 'act4',
    what: 'cancelling a card order gives back',
    is: 0,
    ask: (p) => api(p, { network: normalNetwork }).cancel(order(), 'card').refunded,
  },
  {
    act: 'act5',
    what: 'the packing slip of a gift says',
    is: '2 x Lámpara: $ 50.000',
    ask: (p) => api(p).packingSlipFor(order({ gift: true }))[2],
  },
];
