import type { Files } from './types.ts';

/** The files that the story adds when a step begins, by step. Apart, so that a page can read them alone. */
export const ADDS = {
  'act2/request': {
    'src/sales/price-at.ts': `import type { Cart } from '../orders/types';

/** For the Sales panel: what the products of a cart cost at a given moment. */
export function priceAt(cart: Cart, moment: Date): number {
  throw new Error('priceAt is not written yet');
}
`,
  },
} satisfies Record<string, Files>;
