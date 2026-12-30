import { describe, expect, it } from 'vitest';
import { applyTeam, expectPlaces, playFrom, stateOf, type Play } from './acts';

/*
 * The provisional Act 1: that a change goes from the notebook to production with the reviewer in the
 * middle. What each solution of `reference/solid` gets is the capture's.
 */

function atM11(): Play {
  const play = playFrom();
  play.emit({ type: 'chat.caughtUp' }, { type: 'app.opened', app: 'proyecto' });
  expect(play.mission).toBe('M1.1');
  return play;
}
const last = (play: Play) => play.pull?.reviews.at(-1);

describe('Act 1', () => {
  it('begins with the lead, and the first request comes as a ticket with its picture', () => {
    const play = atM11();
    expect(play.chat[0]).toMatch(/^marina: ¡Hola! Soy Marina/);
    const ticket = play.state.transcript.find(
      (entry) => entry.kind === 'message' && entry.from === 'caro',
    );
    expect(ticket).toMatchObject({ to: 'tickets', attachment: 'ana-cart' });
    expectPlaces(play);
  });

  it('saving changes nothing in production, and closes nothing', async () => {
    const play = atM11();
    play.bring(stateOf('act1/cart/shared-rule').files);
    expect(await play.save()).toEqual([]);
    expect(play.world.judged).toMatchObject({ passes: true });
    expect(play.mission).toBe('M1.1');
    expect(play.world.release.production.files).toBe(play.world.release.main);
  });

  it('a copy of the rule is not approved: the note is on its line, and the next one says more', async () => {
    const play = atM11();
    play.bring(stateOf('act1/cart/copied-cap').files);
    expect(await play.publish('api: el carrito usa el tope')).toEqual([]);
    expect(last(play)).toMatchObject({ kind: 'changes', notes: [{ id: 'cap-twice' }] });
    const [note] = last(play)?.notes ?? [];
    expect(note?.file).toBe('api/src/cart/cart-summary.ts');
    expect(note?.lines.at(-1)?.text).toContain('5000');
    expect(play.mission).toBe('M1.1');

    play.write('src/cart/cart-summary.ts', (text) => `${text}// igual\n`);
    await play.publish('api: otro intento');
    expect(play.pull?.reviews).toHaveLength(2);
    expect(last(play)?.notes[0]?.text).not.toBe(note?.text);

    play.bring(stateOf('act1/cart/exported-from-the-checkout').files);
    const said = await play.publish('api: el carrito le pide la regla al cobro');
    expect(play.pull).toMatchObject({ status: 'merged', deploy: { result: 'passed' } });
    expect(said[0]).toMatch(/^caro: Ya lo veo bien/);
    expect(play.mission).toBe('M1.2');
  });

  it('code that does not compile stops in the CI, and nobody reads it', async () => {
    const play = atM11();
    play.write('src/cart/cart-summary.ts', (text) => text.replace('findCoupon(', 'findCupon('));
    await play.publish();
    expect(play.pull?.runs.at(-1)?.result).toBe('failed');
    expect(play.pull?.runs.at(-1)?.steps[0]?.log).toContain('api/src/cart/cart-summary.ts(');
    expect(play.pull?.reviews).toEqual([]);
  });

  it('goes to the end with the versions of the team, through a reload in the middle', async () => {
    const play = atM11();
    for (const mission of ['M1.1', 'M1.2', 'M1.challenge']) {
      expect(play.mission).toBe(mission);
      expectPlaces(play);
      // The button only changes the notebook.
      expect(await applyTeam(play)).toEqual([]);
      play.reload();
      await play.publish(`api: ${mission}`);
      play.reload();
    }
    expect(play.state.actDone).toBe(true);
    expect(play.world.release.pulls.map(({ status }) => status)).toEqual(
      Array.from({ length: 3 }, () => 'merged'),
    );
  });
});
