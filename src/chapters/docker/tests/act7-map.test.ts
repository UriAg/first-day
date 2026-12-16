/**
 * Act 7 on the Map: "The Map in Act 7" in chapters/docker/script.md.
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { composeServices } from '../map7';
import { eventsOn } from '../map6';
import { playAll, reach7, startAct7, type Play } from './harness';

const map = (play: Play) =>
  lumenMap({
    world: play.ws.remote.world,
    events: eventsOn(play.state.events, 'prod'),
    layers: revealed(dockerChapter, play.state),
    progress: play.state,
    fs: play.ws.remote.host.fs,
  });
const node = (play: Play, id: string) => map(play).nodes.find((n) => n.id === id);

describe('Act 7 on the Map', () => {
  it("reads a compose file's services and their container names", () => {
    const file = `services:
  web:
    container_name: lumen-web # el front
  recos:
    image: x
volumes:
  data:
`;
    expect(composeServices(file)).toEqual([
      { service: 'web', name: 'lumen-web' },
      { service: 'recos' },
    ]);
  });

  it('the missing web: a ghost only once the file was seen, not from `ps -a`', () => {
    let play = playAll(startAct7(), ['ssh prod-01', 'docker ps -a']);
    expect(node(play, 'missing:web')).toBeUndefined();
    play = playAll(play, ['cd /srv/lumen', 'cat compose.yaml']);
    expect(node(play, 'missing:web')).toMatchObject({ note: 'no existe', tone: 'muted' });
    expect(map(play).frames.find((f) => f.id === 'project:lumen')?.nodes).toContain('missing:web');
    // Once `up -d` created it, the ghost is gone.
    play = playAll(play, ['docker compose up -d']);
    expect(node(play, 'missing:web')).toBeUndefined();
  });

  it("Nico's stray: listed, outside the project frame; its labels add the chip and two folders", () => {
    let play = playAll(startAct7(), ['ssh prod-01']);
    expect(node(play, 'lumen-recos-1')).toBeUndefined();
    play = playAll(play, ['docker ps']);
    expect(node(play, 'lumen-recos-1')).toBeDefined();
    const project = () => map(play).frames.find((f) => f.id === 'project:lumen');
    expect(project()?.nodes).not.toContain('lumen-recos-1');
    play = playAll(play, ['docker inspect lumen-recos-1']);
    expect(node(play, 'lumen-recos-1')?.badges?.map((b) => b.icon)).toContain(
      'proyecto: lumen · desde /srv/build/lumen',
    );
    expect(project()?.label).toBe('proyecto lumen · 2 carpetas');
  });

  it('M7.2: RECOS_URL on the API, then where localhost points, and the DNS arrow to recos', () => {
    let play = playAll(reach7('M7.2'), ['docker exec lumen-api printenv RECOS_URL']);
    const icons = () => node(play, 'lumen-api')?.badges?.map((b) => b.icon) ?? [];
    expect(icons()).toContain('RECOS_URL=http://localhost:4000');
    expect(icons()).not.toContain('↺ localhost = la API misma');
    play = playAll(play, [{ answer: ['m72-url', 'by-name'] }]);
    expect(icons()).toContain('↺ localhost = la API misma');
    play = playAll(play, ['docker exec lumen-api getent hosts recos']);
    const arrow = map(play).edges.find((e) => e.id.startsWith('dns:'));
    expect(arrow?.from).toBe('lumen-api');
    expect(arrow?.label).toMatch(/^recos → \d+\.\d+\.\d+\.\d+ · DNS de la red$/);
    // The arrow is the last line's: the next command takes it away.
    play = playAll(play, ['docker ps']);
    expect(map(play).edges.some((e) => e.id.startsWith('dns:'))).toBe(false);
  });

  it('M7.4: a second band for `lumen`; the old one keeps the stray, and goes with rm', () => {
    let play = playAll(reach7('M7.4'), ['docker compose up -d', 'docker network ls']);
    const frame = (id: string) => map(play).frames.find((f) => f.id === id);
    expect(frame('network:lumen')?.label).toBe('red lumen');
    expect(frame('network:lumen')?.nodes).toEqual(
      expect.arrayContaining(['lumen-db', 'lumen-api', 'lumen-web', 'lumen-worker', 'lumen-redis']),
    );
    expect(frame('network:lumen_default')?.nodes).toEqual(['lumen-recos-1']);
    play = playAll(play, ['docker rm -f lumen-recos-1', 'docker network rm lumen_default']);
    expect(frame('network:lumen_default')).toBeUndefined();
  });

  it('M7.4’s trap: the web left on the old band, a split project', () => {
    const play = playAll(reach7('M7.4'), [
      'docker compose up -d --wait api worker',
      { wait: 40_000 },
      'docker network ls',
    ]);
    const frame = (id: string) => map(play).frames.find((f) => f.id === id);
    expect(frame('network:lumen_default')?.nodes).toEqual(
      expect.arrayContaining(['lumen-web', 'lumen-recos-1']),
    );
    expect(frame('network:lumen')?.nodes).toContain('lumen-api');
  });

  it("the orphan cylinder: redis's old volume, on `docker volume ls`", () => {
    let play = playAll(startAct7(), ['ssh prod-01']);
    const orphan = () => map(play).nodes.find((n) => n.label === 'anónimo · sin contenedor');
    expect(orphan()).toBeUndefined();
    play = playAll(play, ['docker volume ls']);
    expect(orphan()).toMatchObject({ kind: 'volume', tone: 'muted' });
  });
});
