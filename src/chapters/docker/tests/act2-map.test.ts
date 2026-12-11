/**
 * Act 2 on the Map: the "Map:" lines of M2.1–M2.4 and the challenge, and "The frozen envelope
 * (Map)" in chapters/docker/script.md.
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { ENV_PATH, readFile } from '../world/effects';
import { EXPECTED2, buy, playAll, reach2, reply, sh, startAct2, type Play } from './harness';

const map = (play: Play) =>
  lumenMap({
    world: play.ws.remote.world,
    events: play.state.events,
    layers: revealed(dockerChapter, play.state),
    progress: play.state,
    envFile: readFile(play.ws.remote.host.fs, ENV_PATH) ?? '',
  });

const node = (play: Play, id: string) => map(play).nodes.find((n) => n.id === id);
const envelope = (play: Play, name: string) => map(play).envelopes?.find((e) => e.node === name);
const inProject = (id: string) => playAll(reach2(id), ['cd /srv/lumen']);

const FROZEN =
  'Un contenedor recibe sus variables una sola vez: cuando se crea. Reiniciarlo arranca el mismo contenedor, con las mismas variables. Lo nuevo del `.env` le llega solo a un contenedor nuevo.';
const FRESH = 'Contenedor nuevo: se creó con el `.env` de ahora, por eso coinciden.';
/** Every guided card first says what it is (Uri, 2026-12-07). */

describe('Act 2 on the Map', () => {
  it('starts with the whole map that Act 1 left', () => {
    const play = startAct2();
    expect(node(play, 'lumen-api')).toBeDefined();
    expect(node(play, 'lumen-migrations')).toBeDefined();
    expect(node(play, 'file:/srv/lumen/.env')).toBeUndefined();
  });

  it('M2.1: a failed purchase flashes red "500" on the web → api hop', () => {
    const play = buy(playAll(startAct2(), ['ssh prod-01']));
    expect(map(play).traffic?.flash).toEqual({
      edge: 'http:lumen-web->lumen-api',
      label: '500',
      tone: 'error',
    });
  });

  it('M2.2 closes: the .env node, its dashed edge to the API, and the red badge', () => {
    const play = reach2('M2.3');
    expect(node(play, 'file:/srv/lumen/.env')).toMatchObject({
      kind: 'file',
      label: '/srv/lumen/.env',
    });
    const edge = map(play).edges.find((e) => e.id === 'config:api');
    expect(edge).toMatchObject({ to: 'lumen-api', label: 'PAYMENT_API_KEY', kind: 'config' });
    expect(node(play, 'lumen-api')?.badges).toContainEqual(
      expect.objectContaining({ label: 'PAYMENT_API_KEY (vacía)', tone: 'error' }),
    );
    // Lucía's edit at M2.3's trigger.
    expect(node(play, 'file:/srv/lumen/.env')?.pulse?.label).toBe('editado recién');
    // The worker's edge does not answer the challenge in advance.
    expect(map(play).edges.find((e) => e.id === 'config:worker')).toBeUndefined();
  });

  it('a restart in place only pulses the box; the envelope stays closed', () => {
    const play = sh(inProject('M2.3'), 'docker restart lumen-api');
    expect(node(play, 'lumen-api')?.pulse).toEqual({ label: 'Reiniciado: mismo ID', seq: 1 });
    expect(envelope(play, 'lumen-api')).toBeUndefined();
  });

  it('the new container a recreation leaves does not inherit the restart pulse', () => {
    const play = playAll(inProject('M2.3'), ['docker restart lumen-api', 'docker compose up -d']);
    expect(node(play, 'lumen-api')?.pulse).toBeUndefined();
  });

  it('branch A: the evidence opens the envelope with its drift, the caption and the strip', () => {
    // A second later, once the API is ready again (right after the restart nginx gives 502).
    const play = playAll(inProject('M2.3'), ['docker restart lumen-api', { wait: 1_000 }, 'buy']);
    const card = envelope(play, 'lumen-api');
    expect(card?.open).toBe(true);
    expect(card?.rows.find((r) => r.name === 'PAYMENT_API_KEY')).toEqual({
      name: 'PAYMENT_API_KEY',
      left: '(vacía)',
      right: '••••9a2c',
      differs: true,
    });
    expect(card?.caption).toBe(FROZEN);
    expect(card?.pulse).toBe(1);
    expect(card?.notice).toBe(
      'En el Mapa, al lado de `lumen-api`: sus variables, comparadas con el `.env`.',
    );
  });

  it('branch B: the recreation opens it, with the old one as a ghost; the answer strips it', () => {
    let play = sh(inProject('M2.3'), 'docker compose up -d');
    let card = envelope(play, 'lumen-api');
    expect(card?.open).toBe(true);
    expect(card?.rows.find((r) => r.name === 'PAYMENT_API_KEY')?.differs).toBe(false);
    expect(card?.ghost?.rows.find((r) => r.name === 'PAYMENT_API_KEY')?.differs).toBe(true);
    expect(card?.caption).toBe(FRESH);
    expect(card?.pulse).toBeUndefined();
    // The red badge goes away with the new container.
    expect(node(play, 'lumen-api')?.badges ?? []).not.toContainEqual(
      expect.objectContaining({ label: 'PAYMENT_API_KEY (vacía)' }),
    );
    play = reply(play, 'm23-restart', 'same-container');
    card = envelope(play, 'lumen-api');
    // It stays open after the close, now with the explanation.
    expect(card?.open).toBe(true);
    expect(card?.caption).toBe(`${FROZEN} ${FRESH}`);
    expect(card?.notice).toBe(
      'En el Mapa, al lado de `lumen-api`: sus variables, comparadas con el `.env`.',
    );
  });

  it('M2.4: the successful purchase flashes green "201"', () => {
    const play = playAll(reach2('M2.4'), [{ wait: 5_000 }, 'buy']);
    expect(map(play).traffic?.flash).toMatchObject({ label: '201', tone: 'ok' });
  });

  it('challenge: the worker envelope has no caption nor strip, and its edge appears when recreated', () => {
    let play = sh(reach2('M2.challenge'), 'docker exec lumen-worker printenv');
    let card = envelope(play, 'lumen-worker');
    expect(card?.open).toBe(true);
    expect(card?.rows.find((r) => r.name === 'SMTP_PASSWORD')?.differs).toBe(true);
    expect(card?.caption).toBeUndefined();
    expect(card?.notice).toBeUndefined();
    play = playAll(play, [
      { answer: ['ch-predict', 'worker'] },
      ...(EXPECTED2['M2.challenge'] ?? []).slice(1),
    ]);
    card = envelope(play, 'lumen-worker');
    expect(card?.rows.find((r) => r.name === 'SMTP_PASSWORD')?.differs).toBe(false);
    expect(map(play).edges.find((e) => e.id === 'config:worker')).toMatchObject({
      to: 'lumen-worker',
      label: 'SMTP_PASSWORD',
      kind: 'config',
    });
  });

  it('a restart of the worker never opens its envelope', () => {
    const play = sh(reach2('M2.challenge'), 'docker restart lumen-worker');
    expect(envelope(play, 'lumen-worker')).toBeUndefined();
  });
});
