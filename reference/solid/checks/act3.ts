import { check, compiles, differs, firstProblem, testsPass, today } from './common.ts';
import { api, bar, cart, order } from './lumen.ts';
import { watched } from './planted-type.ts';
import type { Check, Project, Step } from './types.ts';

interface Shipping {
  kind: string;
  price: number;
  label: string;
  /** What the email has to mention, and what it must not. */
  email: RegExp;
  never: RegExp;
  time: string;
}

export const SHIPPING: Shipping[] = [
  {
    kind: 'home',
    price: 4500,
    label: 'Envío a domicilio',
    email: /domicilio/i,
    never: /local|correo|24 horas/i,
    time: '3 a 5 días',
  },
  {
    kind: 'postOffice',
    price: 3000,
    label: 'Retiro en el correo',
    email: /correo/i,
    never: /domicilio|local/i,
    time: '2 a 4 días',
  },
  {
    kind: 'storePickup',
    price: 0,
    label: 'Retiro en el local',
    email: /local/i,
    never: /domicilio|correo/i,
    time: 'En el día',
  },
  {
    kind: 'express',
    price: 9000,
    label: 'Envío express',
    email: /24 ?(?:horas|hs?\b)/i,
    never: /local|correo/i,
    time: '24 horas',
  },
];

const only = (...kinds: string[]) => SHIPPING.filter(({ kind }) => kinds.includes(kind));
const each = (list: Shipping[], problem: (shipping: Shipping) => string | null) =>
  firstProblem(list.map(problem));

const charge = (project: Project, kind: string) =>
  api(project).placeOrder(1, cart({ shipping: kind })).total;
const label = (project: Project, kind: string) =>
  api(project)
    .packingSlipFor(order({ shipping: kind }))
    .find((text) => text.startsWith('Entrega'));
const email = (project: Project, kind: string) =>
  api(project).pay(order({ shipping: kind }), 'card').emails[0]?.body;

const priceIsRight = (list: Shipping[]) => (project: Project) =>
  each(list, ({ kind, price }) => {
    const seen = api(project).viewCart(cart({ shipping: kind }));
    return firstProblem([
      differs(`the charge of ${kind}`, charge(project, kind), 50000 + price),
      differs(`the cart of ${kind}`, [seen.shipping, seen.total], [price, 50000 + price]),
    ]);
  });
const labelIsRight = (list: Shipping[]) => (project: Project) =>
  each(list, (shipping) =>
    firstProblem([
      differs('the packing slip', label(project, shipping.kind), `Entrega: ${shipping.label}`),
      differs(
        'the cart',
        api(project).viewCart(cart({ shipping: shipping.kind })).shippingLabel,
        shipping.label,
      ),
    ]),
  );
const emailIsRight = (list: Shipping[]) => (project: Project) =>
  each(list, (shipping) => {
    const body = email(project, shipping.kind) ?? '';
    return shipping.email.test(body) && !shipping.never.test(body)
      ? null
      : `the email of ${shipping.kind} says "${body}"`;
  });

const right = (id: string, kinds: string[], level: Check['level'] = 'required') => {
  const list = only(...kinds);
  return [
    check(`${id}-price`, `The price of ${kinds.join(', ')}`, priceIsRight(list)),
    check(`${id}-label`, `The label of ${kinds.join(', ')}`, labelIsRight(list), level),
    check(`${id}-email`, `The email of ${kinds.join(', ')}`, emailIsRight(list), level),
  ];
};

const allWatched = [
  check('price-is-watched', 'A new type cannot be left without a price', (project) =>
    watched(project, charge, '3000'),
  ),
  check('label-is-watched', 'A new type cannot be left without a label', (project) =>
    watched(project, label, 'Retiro en el correo'),
  ),
  check('email-is-watched', 'A new type cannot be left without its text in the email', (project) =>
    watched(project, email, 'sucursal del correo'),
  ),
];

const old = ['home', 'postOffice'];
const taxLine = (project: Project, customer = cart().customer) =>
  api(project).invoiceFor(order({ customer }));

const invoices = check('invoices-are-unchanged', 'Both invoices are the same', (project) =>
  firstProblem([
    differs('person', taxLine(project).slice(0, 2), [
      'Factura B del pedido 1042',
      'Cliente: Ana Ríos',
    ]),
    differs('company', taxLine(project, bar).slice(0, 2), [
      'Factura A del pedido 1042',
      'Razón social: Bar El Faro',
    ]),
    differs('total', taxLine(project).at(-2), 'Total: $ 54.500'),
  ]),
);

export const ACT3: Step[] = [
  {
    id: 'act3/pickup',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      ...right('old', old),
      ...right('pickup', ['storePickup'], 'shown'),
    ],
  },
  {
    id: 'act3/guard',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      ...right('old', old),
      ...right('pickup', ['storePickup']),
      ...allWatched,
    ],
  },
  {
    id: 'act3/express',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      ...right('old', [...old, 'storePickup']),
      ...right('express', ['express']),
      ...allWatched,
    ],
  },
  { id: 'act3/pr', runs: [today], checks: [compiles, testsPass, invoices] },
  {
    id: 'act3/pr-next',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      invoices,
      check('tax-number-in-both', 'Both invoices show the tax number', (project) =>
        firstProblem([
          differs('person', taxLine(project)[2], 'CUIL: 27-30111222-4'),
          differs('company', taxLine(project, bar)[2], 'CUIT: 30-70111222-9'),
        ]),
      ),
    ],
  },
  {
    id: 'act3/challenge',
    runs: [today],
    checks: [
      compiles,
      testsPass,
      ...right('old', [...old, 'storePickup', 'express']),
      check('time-of-each-type', 'Each type shows its delivery time', (project) =>
        each(SHIPPING, ({ kind, time }) => differs(kind, api(project).deliveryTimeFor(kind), time)),
      ),
      ...allWatched,
      check('time-is-watched', 'A new type cannot be left without a time', (project) =>
        watched(project, (planted, kind) => api(planted).deliveryTimeFor(kind), '2 a 4 días'),
      ),
    ],
  },
];
