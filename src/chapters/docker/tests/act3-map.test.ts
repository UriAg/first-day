/**
 * Act 3 on the Map: "The Map in Act 3" and the "Map:" lines of M3.1–M3.5 in
 * chapters/docker/script.md.
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { dockerPlayground } from '../playground';
import { playAll, reach3, setWorkerMemory, startAct3, type Play } from './harness';

const map = (play: Play) =>
  lumenMap({
    world: play.ws.remote.world,
    events: play.state.events,
    layers: revealed(dockerChapter, play.state),
    progress: play.state,
  });

const node = (play: Play, id: string) => map(play).nodes.find((n) => n.id === id);
const badge = (play: Play, id: string, prefix: string) =>
  node(play, id)?.badges?.find((b) => b.icon.startsWith(prefix));
const onProd = () => playAll(startAct3(), ['ssh prod-01']);

describe('Act 3 on the Map', () => {
  it('nothing of Act 3 shows before the user looks', () => {
    const play = onProd();
    const worker = node(play, 'lumen-worker');
    expect(worker).toBeDefined();
    expect(worker?.blink).toBeUndefined();
    expect(worker?.meter).toBeUndefined();
    expect(badge(play, 'lumen-redis', 'queue:emails')).toBeUndefined();
    // The machine, with its sockets.
    expect(map(play).frames.find((f) => f.kind === 'host')?.nodes).toContain('port:80');
  });

  it('M3.1: the loop blinks with its countdown; the counter on reading RestartCount', () => {
    let play = playAll(onProd(), ['docker ps']);
    const worker = node(play, 'lumen-worker');
    expect(worker?.blink).toBe(true);
    expect(worker?.detail).toBe('Restarting (137)');
    expect(worker?.countdown).toMatch(/^próximo intento en \d+ s$/);
    expect(badge(play, 'lumen-worker', '↻ 5')).toBeUndefined();
    play = playAll(play, ["docker inspect -f '{{.RestartCount}}' lumen-worker"]);
    expect(badge(play, 'lumen-worker', '↻ 5')?.icon).toBe(
      `↻ ${play.ws.remote.world.containers.find((c) => c.name === 'lumen-worker')?.state.restartCount}`,
    );
  });

  it('M3.2: the memory bar comes with the evidence, and the box explodes at the limit', () => {
    let play = reach3('M3.2');
    expect(node(play, 'lumen-worker')?.meter).toBeUndefined();
    play = playAll(play, ["docker inspect -f '{{.State.OOMKilled}}' lumen-worker"]);
    expect(node(play, 'lumen-worker')?.meter?.label).toMatch(/^memoria \d+ \/ 256 MiB$/);
    const later = playAll(play, [{ wait: 90_000 }]);
    expect(node(later, 'lumen-worker')?.burst).toMatchObject({ label: 'OOM · SIGKILL (137)' });
  });

  it('a stop shows «frenado a mano»', () => {
    const play = playAll(reach3('M3.3'), ['docker stop lumen-worker']);
    expect(badge(play, 'lumen-worker', '⏸')?.icon).toBe('⏸ frenado a mano');
  });

  it('M3.4: after the recreation the memory bar says the new limit', () => {
    const play = playAll(reach3('M3.4'), [
      'cd /srv/lumen',
      setWorkerMemory('512m'),
      'docker compose up -d worker',
      'docker stats --no-stream',
    ]);
    expect(node(play, 'lumen-worker')?.meter?.label).toMatch(/\/ 512 MiB$/);
    expect(node(play, 'lumen-db')?.meter?.label).toMatch(/MiB · sin límite$/);
  });

  it('M3.4: the queue counter, and the emails flowing out to SMTP', () => {
    let play = playAll(reach3('M3.4'), ['docker exec lumen-redis redis-cli llen queue:emails']);
    expect(badge(play, 'lumen-redis', 'queue:emails')?.icon).toBe('queue:emails · 287');
    play = playAll(play, [
      'cd /srv/lumen',
      setWorkerMemory('512m'),
      'docker compose up -d worker',
      { wait: 90_000 },
    ]);
    const m = map(play);
    expect(m.nodes.find((n) => n.kind === 'external')?.label).toBe('✉ smtp.lumen.example');
    expect(m.edges.find((e) => e.id === 'smtp')?.flow).toBeGreaterThan(0);
    const left = Number(badge(play, 'lumen-redis', 'queue:emails')?.icon.split('· ')[1]);
    expect(left).toBeLessThan(287);
  });

  it('M3.5: the Created box with its red wire to :80, then the green :8080 socket', () => {
    let play = playAll(reach3('M3.5'), ['docker run -d --name status -p 80:80 nginx']);
    expect(node(play, 'status')).toMatchObject({ detail: 'Created', tone: 'muted' });
    expect(map(play).edges.find((e) => e.from === 'status')).toMatchObject({
      to: 'port:80',
      label: '✖ ocupado',
      tone: 'error',
      dashed: true,
    });
    play = playAll(play, [
      'docker ps',
      'docker rm status',
      'docker run -d --name status -p 8080:80 nginx',
      { visit: 'http://prod-01.lumen.example:8080' },
    ]);
    const m = map(play);
    expect(m.nodes.find((n) => n.id === 'port:8080')?.tone).toBe('ok');
    expect(m.traffic?.edges.slice(0, 2)).toEqual(['client:8080', 'port-8080']);
    play = playAll(play, ['docker rm -f status']);
    expect(node(play, 'status')).toBeUndefined();
    expect(node(play, 'port:8080')).toBeUndefined();
  });

  it('the act closed and the Playground: every piece at once', () => {
    const layers = new Set(dockerPlayground.mapLayers);
    const world = dockerPlayground.initialState();
    const m = lumenMap({ world, events: [], layers });
    const worker = m.nodes.find((n) => n.id === 'lumen-worker');
    expect(worker?.meter?.label).toMatch(/\/ 512 MiB$/);
    expect(worker?.badges?.some((b) => b.icon === '↻ 0')).toBe(true);
    expect(
      m.nodes
        .find((n) => n.id === 'lumen-redis')
        ?.badges?.some((b) => b.icon === 'queue:emails · 0'),
    ).toBe(true);
  });
});
