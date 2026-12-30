/**
 * Lumen's Wiki as the API team has it, read from chapters/solid/lumen-wiki.md, its source of truth.
 * The pages grow with the story: its design notes say when each part appears.
 */
import source from '../../../chapters/solid/lumen-wiki.md?raw';
import { LUMEN } from '../../companies/lumen';

export const WIKI_WELCOME_URL = `${LUMEN.sites.wiki}/api/bienvenida`;
export const WIKI_PROVIDERS_URL = `${LUMEN.sites.wiki}/api/proveedores-de-pago`;

export interface WikiPage {
  url: string;
  title: string;
  trail: string[];
  source: string;
}

/** Where the story is. A mission is done in its act, or in any act before. */
export interface StoryPlace {
  /** The act, by its place in the chapter: 0 for the Prologue. */
  act: number;
  /** The mission that is open, if one is. */
  mission?: string | undefined;
  done: readonly string[];
}

/** M2.1 is about the two times: from there on, both are shown. */
export const knowsUtc = ({ act, done }: Pick<StoryPlace, 'act' | 'done'>): boolean =>
  act > 2 || done.includes('M2.1');

/** The part of the file of each page, after its mark and its comments. */
const PAGES = Object.fromEntries(
  source
    .split(/<!-- PAGE: /)
    .slice(1)
    .map((part) => [part.slice(0, part.indexOf(' ')), part.slice(part.indexOf('-->') + 3).trim()]),
);

/** The rows that are not there from the start: from an act, or from a mission of it. */
const LATER: readonly { start: string; act: number; mission?: string }[] = [
  { start: '| `remindCart(', act: 2 },
  { start: '| `pay(', act: 2 },
  { start: 'El panel de Ventas usa una más', act: 2, mission: 'M2.3' },
  { start: '| `packingSlipFor(', act: 3 },
  { start: '| `deliveryTimeFor(', act: 3, mission: 'M3.challenge' },
  { start: '| `cancel(', act: 4 },
  { start: '| `retryPay(', act: 5 },
];

/** What only a later act uses: a section by its heading, or a piece of text. */
const LATER_PARTS: readonly { act: number; text: string; instead?: string }[] = [
  { act: 2, text: 'En los tests no hay red.' },
  {
    act: 2,
    text: ' Los cupones por categoría son otra cosa: los maneja el catálogo y no pasan por acá.',
  },
  {
    act: 3,
    text: 'los mails, las facturas y el papel que va adentro del paquete',
    instead: 'los mails y las facturas',
  },
  { act: 3, text: '- _TODO: explicar cómo se agrega un tipo de envío._\n' },
  {
    act: 4,
    text: '| **Lucía**, Plataforma    | Servidores y las cuentas de los proveedores de pago |\n',
  },
];
const LATER_SECTIONS: readonly { act: number; heading: string }[] = [
  { act: 2, heading: '## Fechas y horas' },
];

const COUPONS = 'descuentan un porcentaje. Los cambia Ventas.';
const COUPONS_NOW = 'descuentan un porcentaje, con un tope de $ 5.000. Los cambia Ventas.';

export function wikiPages(place: StoryPlace): WikiPage[] {
  const closed = (act: number, mission: string) => place.act > act || place.done.includes(mission);
  const reached = ({ act, mission }: { act: number; mission?: string }) =>
    place.act > act ||
    (place.act === act &&
      (mission === undefined || place.mission === mission || place.done.includes(mission)));

  let welcome = (PAGES['api-bienvenida'] ?? '')
    .split('\n')
    .filter((line) => !LATER.some((later) => line.startsWith(later.start) && !reached(later)))
    .join('\n');
  for (const { act, text, instead = '' } of LATER_PARTS)
    if (place.act < act) welcome = welcome.replace(text, instead);
  for (const { act, heading } of LATER_SECTIONS)
    if (place.act < act)
      welcome = welcome
        .split(/^(?=## )/m)
        .filter((part) => !part.startsWith(heading))
        .join('');
  // From Act 2 on, `pay` gives the emails.
  if (place.act > 1) welcome = welcome.replace(/^\| `confirmationFor\(.*\n/m, '');
  if (place.act < 4) welcome = welcome.replace('`pay(order, method)`', '`pay(order)`');
  if (closed(1, 'M1.1')) {
    welcome = welcome
      .replace(COUPONS, COUPONS_NOW)
      .replace(
        'Última edición: hace 2 semanas',
        `Última edición: ${place.act > 1 ? 'hace unos días' : 'hoy'}`,
      );
  }

  let providers = PAGES['proveedores-de-pago'] ?? '';
  if (reached({ act: 5, mission: 'M5.3' })) {
    providers = providers.replace(
      /^\| `declined`.*$/m,
      (row) =>
        `${row}\n| \`in_review\` | El banco la está revisando. Después pasa a una de las otras dos. |`,
    );
  }
  return [
    {
      url: WIKI_WELCOME_URL,
      title: 'Wiki · Equipo API',
      trail: ['API', 'Onboarding'],
      source: welcome,
    },
    ...(place.act < 4
      ? []
      : [
          {
            url: WIKI_PROVIDERS_URL,
            title: 'Wiki · Proveedores de pago',
            trail: ['API', 'Pagos'],
            source: providers,
          },
        ]),
  ];
}
