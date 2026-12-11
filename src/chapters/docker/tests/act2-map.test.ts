/**
 * Act 2 on the Map: the "Map:" lines of M2.1–M2.4 and the challenge in chapters/docker/script.md.
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { EXPECTED2, buy, playAll, reach2, sh, startAct2, type Play } from './harness';

const map = (play: Play) =>
  lumenMap({
    world: play.ws.remote.world,
    events: play.state.events,
    layers: revealed(dockerChapter, play.state),
    progress: play.state,
  });

const node = (play: Play, id: string) => map(play).nodes.find((n) => n.id === id);
const inProject = (id: string) => playAll(reach2(id), ['cd /srv/lumen']);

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

  it('a restart in place only pulses the box', () => {
    const play = sh(inProject('M2.3'), 'docker restart lumen-api');
    expect(node(play, 'lumen-api')?.pulse).toEqual({ label: 'Reiniciado: mismo ID', seq: 1 });
  });

  it('the new container a recreation leaves does not inherit the restart pulse', () => {
    const play = playAll(inProject('M2.3'), ['docker restart lumen-api', 'docker compose up -d']);
    expect(node(play, 'lumen-api')?.pulse).toBeUndefined();
  });

  it('M2.4: the successful purchase flashes green "201"', () => {
    const play = playAll(reach2('M2.4'), [{ wait: 5_000 }, 'buy']);
    expect(map(play).traffic?.flash).toMatchObject({ label: '201', tone: 'ok' });
  });

  it("challenge: the worker's edge appears when it is recreated", () => {
    const play = playAll(reach2('M2.challenge'), [
      'docker exec lumen-worker printenv',
      { answer: ['ch-predict', 'worker'] },
      ...(EXPECTED2['M2.challenge'] ?? []).slice(1),
    ]);
    expect(map(play).edges.find((e) => e.id === 'config:worker')).toMatchObject({
      to: 'lumen-worker',
      label: 'SMTP_PASSWORD',
      kind: 'config',
    });
  });

  it("no comparison card: what a container got at creation is the Manual's to explain", () => {
    const play = playAll(inProject('M2.3'), ['docker restart lumen-api', { wait: 1_000 }, 'buy']);
    expect(Object.keys(map(play))).not.toContain('envelopes');
  });
});
