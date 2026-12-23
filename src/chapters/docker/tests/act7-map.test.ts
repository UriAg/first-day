/**
 * Act 7 on the Map: "The Map in Act 7" in chapters/docker/script.md.
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { composeServices } from '../map7';
import { eventsOn } from '../map6';
import { EDITS7, playAll, reach7, startAct7, type Play } from './harness';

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

  it('M7.2: RECOS_URL on the API, where localhost points, and the DNS arrow to recos', () => {
    let play = playAll(reach7('M7.2'), ['docker exec lumen-api printenv RECOS_URL']);
    const icons = () => node(play, 'lumen-api')?.badges?.map((b) => b.icon) ?? [];
    expect(icons()).toContain('RECOS_URL=http://localhost:4000');
    // Lucía's line 3 comes at once: a command after Nico's lines is the sign they were read.
    expect(icons()).toContain('↺ localhost = la API misma');
    play = playAll(play, ['docker exec lumen-api getent hosts recos']);
    const arrow = map(play).edges.find((e) => e.id.startsWith('dns:'));
    expect(arrow?.from).toBe('lumen-api');
    expect(arrow?.label).toMatch(/^recos → \d+\.\d+\.\d+\.\d+ · DNS de la red$/);
    // The arrow is the last line's: the next command takes it away.
    play = playAll(play, ['docker ps']);
    expect(map(play).edges.some((e) => e.id.startsWith('dns:'))).toBe(false);
  });

  /** M7.4 with the network block written, line 2 said and Caro warned. */
  const moving = () => playAll(reach7('M7.4'), [EDITS7.network, { wait: 9_000 }]);

  it('M7.4: the canonical recreation, a second band; the old one goes with Compose', () => {
    let play = playAll(moving(), ['docker network ls']);
    const frame = (id: string) => map(play).frames.find((f) => f.id === id);
    expect(frame('network:lumen_default')?.nodes).toContain('lumen-recos-1');
    play = playAll(play, ['docker rm -f lumen-recos-1', 'docker compose up -d --force-recreate']);
    expect(frame('network:lumen')?.label).toBe('red lumen');
    expect(frame('network:lumen')?.nodes).toEqual(
      expect.arrayContaining(['lumen-db', 'lumen-api', 'lumen-web', 'lumen-worker', 'lumen-redis']),
    );
    expect(frame('network:lumen_default')).toBeUndefined();
    // Recreated: solid plugs, no tag.
    const icons = (id: string) => node(play, id)?.badges?.map((b) => b.icon) ?? [];
    expect(icons('lumen-db')).not.toContain('○ sin nombre');
    expect(icons('lumen-db')).not.toContain('creado para lumen_default');
  });

  it('M7.4’s trap: moved without names, tagged with the old network, the failed start marked', () => {
    let play = playAll(moving(), [
      'docker network ls',
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
    ]);
    const icons = (id: string) => node(play, id)?.badges?.map((b) => b.icon) ?? [];
    const frame = (id: string) => map(play).frames.find((f) => f.id === id);
    expect(frame('network:lumen')?.nodes).toContain('lumen-db');
    for (const id of ['lumen-db', 'lumen-api', 'lumen-web']) {
      expect(icons(id), id).toEqual(
        expect.arrayContaining(['creado para lumen_default', '○ sin nombre']),
      );
    }
    // The start that failed (act7-net-14: `db`'s) is the one marked.
    expect(icons('lumen-db')).toContain('✖ busca lumen_default');
    expect(icons('lumen-api')).not.toContain('✖ busca lumen_default');
    // `migrations`, recreated in the plan and never started.
    expect(icons('lumen-migrations')).toContain('creado, sin arrancar');
    play = playAll(play, ['docker ps']);
    expect(icons('lumen-db')).not.toContain('✖ busca lumen_default');
  });

  it('M7.4’s state C: a lookup of a name nobody registers ends in ✖ sin nombre', () => {
    const play = playAll(moving(), [
      'docker ps',
      'docker compose up -d',
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
      'docker exec lumen-api getent hosts db',
    ]);
    const arrow = map(play).edges.find((e) => e.id.startsWith('dns:'));
    expect(arrow).toMatchObject({ from: 'lumen-api', to: 'lumen-db', tone: 'error' });
    expect(arrow?.label).toBe('db ✖ sin nombre');
  });

  it('M7.4’s state D: the half-recreated API muted, the rest created and not started', () => {
    const start = playAll(moving(), ['docker ps']);
    const tmp = `${start.ws.remote.world.containers.find((c) => c.name === 'lumen-api')?.id.slice(0, 12)}_lumen-api`;
    const play = playAll(start, ['docker compose up -d --force-recreate', 'docker ps -a']);
    expect(node(play, tmp)).toMatchObject({ note: 'a medio recrear', tone: 'muted' });
    expect(node(play, 'lumen-db')?.badges?.map((b) => b.icon)).toContain('creado, sin arrancar');
  });

  it('M7.4’s named up: the web left on the old band, a split project', () => {
    const play = playAll(moving(), ['docker compose up -d --wait api worker', 'docker network ls']);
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
