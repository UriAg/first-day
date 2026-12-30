import { beforeAll, describe, expect, it } from 'vitest';
import { allActs } from '../../chapters/solid';
import { atM11, playOn } from '../../chapters/solid/tests/act1';
import { applyTeam, type Play } from '../../chapters/solid/tests/acts';
import { revealed } from '../../engine';
import { mapProps } from './mapProps';

const INVOICE = 'src/invoices/invoice.ts';

describe('the map of Act 1', () => {
  const viewOf = ({ world: { judged } }: Play) => {
    if (judged?.status !== 'done') throw new Error('Not judged');
    return { judgement: judged, key: '', placed: '' };
  };
  const shown = (play: Play) => {
    const view = viewOf(play);
    const map = mapProps({ world: play.world, view }, revealed(allActs, play.state));
    const of = (name: string) => map?.modules.find(({ id }) => id.endsWith(`/${name}.ts`));
    return { of, imports: map?.imports ?? [] };
  };
  let play: Play;
  beforeAll(async () => {
    play = await playOn('act1/cart/exported-from-the-checkout');
    play.write(INVOICE, (text) => `${text}\n`);
    await play.save();
  });

  it('has only one name at first, and says who does the sum once the first ticket closes', async () => {
    const first = atM11();
    first.write('src/money.ts', (text) => `${text}\n`);
    await first.save();
    expect(shown(first).of('orders-api')?.label).toBeUndefined();
    expect(shown(first).of('cart-summary')).toMatchObject({ label: 'todavía no lo viste' });
    const opened = mapProps(
      { world: first.world, view: viewOf(first) },
      new Set<string>(),
      new Set([INVOICE]),
    );
    expect(opened?.modules.find(({ id }) => id === INVOICE)?.label).toBeUndefined();
    expect(shown(play).of('create-order')).toMatchObject({ tags: ['regla del cupón'] });
    expect(shown(play).of('cart-summary')).not.toHaveProperty('tags');
    expect(shown(play).of('cart-summary')?.owner).toBeUndefined();
  });

  it('then who asks for each one, with the arrow that the challenge takes away', async () => {
    const next = await playOn('act1/invoice/on-exported-from-the-checkout');
    next.write('src/money.ts', (text) => `${text}\n`);
    await next.save();
    expect(shown(next).of('invoice')?.owner).toBe('Administración');
    expect(shown(next).of('order-confirmed')?.owner).toBe('Ventas');
    const crossing = () =>
      shown(next)
        .imports.filter(({ label }) => label === 'lo pide otra gente')
        .map(({ from }) => from);
    expect(crossing()).toEqual([INVOICE]);
    await applyTeam(next);
    expect(crossing()).toEqual([]);
  });
});
