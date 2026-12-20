/**
 * Act 8 on the Map: "The Map in Act 8" in chapters/docker/script.md.
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { eventsOn } from '../map6';
import { addLogging } from '../world/effects';
import { playAll, reach8, startAct8, type Play } from './harness';

const map = (play: Play) =>
  lumenMap({
    world: play.ws.remote.world,
    events: eventsOn(play.state.events, 'prod'),
    layers: revealed(dockerChapter, play.state),
    progress: play.state,
    fs: play.ws.remote.host.fs,
  });
const gauge = (play: Play) =>
  map(play)
    .frames.find((f) => f.kind === 'host')
    ?.gauges?.find((g) => g.label.startsWith('Disco'));
const labels = (play: Play) => gauge(play)?.segments.map((s) => s.label) ?? [];
const icons = (play: Play, id: string) =>
  map(play)
    .nodes.find((n) => n.id === id)
    ?.badges?.map((b) => b.icon) ?? [];

describe('Act 8 on the Map', { timeout: 60_000 }, () => {
  it('the disk meter: from the first df, split by system df, the log explains the rest', () => {
    let play = playAll(startAct8(), ['ssh prod-01', 'docker ps']);
    expect(gauge(play)).toBeUndefined();
    play = playAll(play, ['df -h']);
    expect(gauge(play)?.label).toMatch(/^Disco · /);
    expect(labels(play)).toEqual(['usado']);
    play = playAll(play, ['docker system df']);
    expect(labels(play)).toEqual(
      expect.arrayContaining(['imágenes', 'volúmenes', 'caché de build', 'sin explicar']),
    );
    const unexplained = () => gauge(play)?.segments.find((s) => s.hatched)?.value ?? 0;
    // Most of the disk is not what `system df` counts.
    expect(unexplained()).toBeGreaterThan(5e9);
    play = playAll(play, ["sudo ls -lh $(docker inspect -f '{{.LogPath}}' lumen-api)"]);
    expect(labels(play)).toContain('logs');
    expect(labels(play)).toContain('sistema');
    expect(unexplained()).toBeLessThan(1e9);
    expect(icons(play, 'lumen-api').some((i) => /^log · \d/.test(i))).toBe(true);
  });

  it('D224: a folder measured is «carpetas de contenedores»; its gauge waits for the ID tied', () => {
    let play = playAll(startAct8(), [
      'ssh prod-01',
      'df -h',
      'docker system df',
      'sudo du -h -d 1 /var/lib/docker/containers',
    ]);
    expect(labels(play)).toContain('carpetas de contenedores');
    expect(labels(play)).not.toContain('logs');
    // The box does not say which folder is its own until the user tied the ID (question 2).
    expect(icons(play, 'lumen-api').some((i) => i.startsWith('log · '))).toBe(false);
    play = playAll(play, ['docker ps']);
    expect(icons(play, 'lumen-api').some((i) => /^log · \d/.test(i))).toBe(true);
    play = playAll(play, ['sudo du -ah /var/lib/docker/containers']);
    expect(labels(play)).toContain('logs');
    expect(labels(play)).not.toContain('carpetas de contenedores');
  });

  it('the build cache on the bench, from system df; it shrinks on prune', () => {
    let play = playAll(startAct8(), ['ssh prod-01', 'docker system df']);
    const cache = () => map(play).nodes.find((n) => n.id === 'bench:build-cache');
    const before = cache()?.meter?.value ?? 0;
    expect(before).toBeGreaterThan(0);
    play = playAll(play, ['docker builder prune -a', 'y']);
    expect(cache()?.meter?.value ?? 0).toBeLessThan(before);
  });

  it('M8.2: the boxes rotate once the act knows why', () => {
    let play = reach8('M8.2');
    // The user writes the four blocks (D247).
    play = playAll(play, [
      'cd /srv/lumen',
      { edit: ['/srv/lumen/compose.yaml', addLogging] },
      'docker compose up -d',
      { wait: 6_000 },
    ]);
    expect(icons(play, 'lumen-api')).not.toContain('rota · 10m × 3');
    // Revealed when M8.2 completes: on the next command after its closing (D217).
    play = playAll(play, [
      'df -h',
      { answer: ['m82-daemon', 'until-recreated'] },
      { wait: 9_000 },
      { wait: 5_000 },
    ]);
    for (const box of ['lumen-api', 'lumen-worker', 'lumen-web', 'lumen-recos']) {
      expect(icons(play, box)).toContain('rota · 10m × 3');
    }
  });

  it('rollback pins only after M8.3; the orphan fades once removed', () => {
    let play = reach8('M8.3');
    const pinned = () =>
      map(play).nodes.filter((n) => n.badges?.some((b) => b.icon === '📌 para volver'));
    expect(pinned()).toEqual([]);
    play = reach8('M8.challenge');
    expect(pinned().length).toBeGreaterThan(0);
    const repos = pinned().map((n) => n.label);
    expect(repos).toEqual(expect.arrayContaining(['lumen-api', 'lumen-web', 'lumen-recos']));
    expect(repos.some((r) => r === 'mysql' || r === 'redis')).toBe(false);
    play = playAll(play, ['docker volume ls', 'docker volume prune', 'y']);
    const faded = map(play).nodes.find((n) => n.id.startsWith('gone:'));
    expect(faded).toMatchObject({ struck: true, note: 'borrado', tone: 'muted' });
  });
});
