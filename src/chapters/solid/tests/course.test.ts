import { describe, expect, it } from 'vitest';
import { decide, playFrom, stateOf, type Play } from './acts';

/** Writes only what a solution changes, over the code that the player has. */
async function adapt(play: Play, id: string): Promise<string[]> {
  const { before, red, files } = stateOf(id);
  const said: string[] = [];
  for (const target of red ? [red, files] : [files]) {
    for (const [path, text] of Object.entries(target))
      if (text !== before[path] && text !== play.world.files[path]) play.write(path, text);
    for (const path of Object.keys(before)) if (!(path in target)) play.remove(path);
    said.push(...(await play.save()));
  }
  return said;
}

const actStarts = (play: Play, act: number, mission: string) => {
  expect(play.state.actDone).toBe(true);
  play.nextAct();
  expect(play.mission).toBe(mission);
  // Every act starts from the version of the team, whatever the player left.
  expect(play.world.files).toEqual(stateOf(`act${act}`).files);
};

describe('the whole course', () => {
  it('from the Prologue to the end, each request on the code that the player left', async () => {
    const play = playFrom();
    play.emit({ type: 'app.opened', app: 'pedidos' });
    play.emit({ type: 'app.opened', app: 'proyecto' });
    const goesOn = async (id: string, says: RegExp, next: string | undefined) => {
      const { files } = play.world;
      expect.soft((await adapt(play, id)).at(0), id).toMatch(says);
      expect(play.mission, id).toBe(next);
      expect(play.world.files, id).not.toEqual(files);
    };

    // Act 1: the copies stay, and each request costs once per copy.
    play.open('src/checkout/create-order.ts');
    play.answer('m11-rule', 'cap');
    await goesOn('act1/incident/copied-cap', /^caro: Ya le contesté a Ana/, 'M1.3');
    await goesOn('act1/request/three-copies', /escrita en 3 archivos/, 'M1.challenge');
    await goesOn('act1/challenge/stored-discount', /^vera: Ahora sí cierra/, undefined);
    expect(play.world.files['src/coupons/discount.ts']).toBeUndefined();

    // Act 2: the hour comes from the edge.
    actStarts(play, 2, 'M2.1');
    play.open('src/coupons/discount.ts');
    play.answer('m21-why', 'utc');
    await goesOn('act2/incident/from-the-edge', /^nico: Quedó, y ese domingo/, 'M2.3');
    await goesOn('act2/request/on-from-the-edge', /^nico: Una llamada con otra fecha/, 'M2.4');
    decide(play, 'act2/pr', ['m24-predict', 'with'], 'merged');
    await goesOn('act2/challenge/provider-object', /^caro: Probé con una tarjeta/, undefined);
    const edge = stateOf('act2/incident/from-the-edge').files;
    expect(play.world.files['src/orders-api.ts']).toBe(edge['src/orders-api.ts']);
    play.reload();

    // Act 3: one table, which is also the type.
    actStarts(play, 3, 'M3.1');
    await goesOn('act3/pickup/email-missed', /^nico: Compila y cobra bien/, 'M3.2');
    await goesOn('act3/guard/type-from-the-table', /^nico: Agregué `drone` y ahora no/, 'M3.3');
    await goesOn('act3/express/on-type-from-the-table', /^nico: Una fila nueva/, 'M3.4');
    decide(play, 'act3/pr', ['m34-predict', 'without'], 'closed');
    await goesOn('act3/challenge/column-in-type-table', /11 líneas en 7 lugares/, undefined);
    play.reload();

    // Act 4: tables, a test only for QR, and a type for whoever refunds.
    actStarts(play, 4, 'M4.1');
    expect((await adapt(play, 'act4/pending/tables'))[0]).toMatch(/^nico: Si con el QR/);
    play.answer('m41-who', 'vera');
    await goesOn('act4/shared-tests/qr-only-test', /^nico: Cayeron los dos/, 'M4.challenge');
    await goesOn('act4/challenge/refund-type', /^vera: Me quedaron solo los de QR/, undefined);
    expect(play.world.files['src/payments/qr-provider.ts']).toContain('ANSWERS');

    // Act 5: the shared function keeps growing.
    actStarts(play, 5, 'M5.1');
    await goesOn('act5/gift/sixth-option', /^nico: Quedó, con una cosa más/, 'M5.2');
    await goesOn(
      'act5/footer/on-sixth-option',
      /^nico: Anda\. `renderDocument` ya va por siete opciones/,
      'M5.3',
    );
    expect(play.chat.at(-1)).toMatch(/Es más directo\.$/);
    decide(play, 'act5/pr', ['m53-predict', 'with'], 'merged');
    play.reload();
    await goesOn('act5/challenge/on-sixth-option', /^nico: El 15 vive en su archivo/, undefined);
    expect(play.state.finished).toBe(true);
    expect(play.world.files['src/documents/render-document.ts']).toContain('closing: string[]');
  }, 60_000);
});
