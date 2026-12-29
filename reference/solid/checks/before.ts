import { emailTextFor, type Fact } from './facts.ts';
import { amountIn, api, cart, normalNetwork, order } from './lumen.ts';

const verano = cart({ couponCode: 'VERANO20' });

/** Each incident really happens in the base code of its act, with the numbers of the story. */
export const BEFORE: Fact[] = [
  { act: 'act1', what: 'the cart says', is: 40000, ask: (p) => api(p).viewCart(verano).total },
  { act: 'act1', what: 'the card pays', is: 45000, ask: (p) => api(p).placeOrder(1, verano).total },
  {
    act: 'act1',
    what: 'the abandoned cart email says',
    is: 40000,
    ask: (p) => amountIn(api(p).remindCart(verano).body),
  },
  {
    act: 'act1',
    what: 'the invoice of an order from before the cap says',
    is: 'Total: $ 40.000',
    ask: (p) =>
      api(p)
        .invoiceFor(order({ total: 40000, discount: 10000 }))
        .at(-2),
  },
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
