import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { EXPECTED, browse, playAll, reach, sh, type Play } from './harness';

const map = (play: Play) =>
  lumenMap({
    world: play.ws.remote.world,
    events: play.state.events,
    layers: revealed(dockerChapter, play.state),
  });

const ids = (play: Play, kind?: string) =>
  map(play)
    .nodes.filter((n) => kind === undefined || n.kind === kind)
    .map((n) => n.id)
    .sort();

describe('the Map reveals itself as the script says', () => {
  it('starts in the fog', () => {
    const m = map(reach('M1.1'));
    expect(m.nodes).toEqual([]);
    expect(m.frames).toEqual([]);
  });

  it('M1.1: docker ps draws the 5 running containers, with state and ports', () => {
    const play = sh(reach('M1.1'), 'docker ps');
    expect(ids(play, 'container')).toEqual([
      'lumen-api',
      'lumen-db',
      'lumen-redis',
      'lumen-web',
      'lumen-worker',
    ]);
    const web = map(play).nodes.find((n) => n.id === 'lumen-web');
    expect(web?.detail).toBe('Up · :80→80');
    expect(ids(play, 'port')).toEqual(['port:80']);
    // No icons before M1.4.
    expect(web?.badges).toBeUndefined();
  });

  it('M1.2: lumen-migrations appears in gray, as a one-off job', () => {
    const play = sh(reach('M1.2'), 'docker ps -a');
    const node = map(play).nodes.find((n) => n.id === 'lumen-migrations');
    expect(node).toMatchObject({
      tone: 'muted',
      detail: 'Exited (0)',
      note: 'tarea de una sola vez',
    });
  });

  it('M1.3: the image layer, with arrows to its containers; latest and 4f2a91c are one box', () => {
    const play = sh(reach('M1.3'), 'docker images');
    const m = map(play);
    const api = m.nodes.filter((n) => n.kind === 'image' && n.label === 'lumen-api');
    expect(api).toHaveLength(2);
    const current = api.find((n) => n.detail?.startsWith('4f2a91c, latest'));
    expect(current).toBeDefined();
    const arrows = m.edges.filter((e) => e.from === current?.id).map((e) => e.to);
    expect(arrows.sort()).toEqual(['lumen-api', 'lumen-migrations', 'lumen-worker']);
    expect(api.find((n) => n !== current)).toMatchObject({
      tone: 'muted',
      note: 'sin contenedores',
    });
  });

  it('M1.4: once closed, every box shows health and restart policy', () => {
    const before = map(reach('M1.4')).nodes.find((n) => n.id === 'lumen-api');
    expect(before?.badges).toBeUndefined();
    const after = map(reach('M1.5')).nodes.find((n) => n.id === 'lumen-api');
    expect(after?.badges?.map((b) => b.icon)).toEqual(['♥ healthy', '↻ unless-stopped']);
    const migrations = map(reach('M1.5')).nodes.find((n) => n.id === 'lumen-migrations');
    expect(migrations?.badges?.map((b) => b.icon)).toEqual(['↻ no']);
  });

  it('M1.5: each store request animates notebook → :80 → web → api', () => {
    const play = browse(reach('M1.5'), '/', '/api/products');
    const m = map(play);
    expect(ids(play, 'client')).toEqual(['client']);
    expect(m.traffic?.edges).toEqual(['client', 'port-80', 'http:lumen-web->lumen-api']);
    const again = map(browse(play, '/'));
    expect(again.traffic?.seq).toBeGreaterThan(m.traffic?.seq ?? 0);
  });

  it('a request made inside the server does not animate the path from the notebook', () => {
    const play = browse(reach('M1.5'), '/', '/api/products');
    const seq = map(play).traffic?.seq;
    const inside = sh(play, 'docker exec lumen-api curl -s localhost:3000/health');
    expect(inside.state.events.some((e) => e.type === 'http.request' && e.path === '/health')).toBe(
      true,
    );
    expect(map(inside).traffic?.seq).toBe(seq);
  });

  it('M1.6: the api → db connection is drawn with the host name', () => {
    expect(map(reach('M1.6')).edges.some((e) => e.kind === 'link')).toBe(false);
    const links = map(reach('M1.7')).edges.filter((e) => e.kind === 'link');
    const link = links.find((e) => e.from === 'lumen-api' && e.to === 'lumen-db');
    expect(link).toMatchObject({ from: 'lumen-api', to: 'lumen-db', label: 'DB_HOST=db' });
  });

  it('M1.7: a frame around everything: proyecto lumen — compose.yaml', () => {
    expect(map(reach('M1.7')).frames.some((f) => f.kind === 'project')).toBe(false);
    const frame = map(reach('M1.challenge')).frames.find((f) => f.kind === 'project');
    expect(frame?.label).toBe('proyecto lumen — compose.yaml');
    expect(frame?.nodes).toEqual(
      expect.arrayContaining(['lumen-web', 'lumen-api', 'lumen-migrations', 'lumen-db']),
    );
  });

  it('M1.7: the compose.yaml services point at their containers', () => {
    expect(map(reach('M1.7')).legend).toBeUndefined();
    const legend = map(reach('M1.challenge')).legend;
    expect(legend?.title).toBe('lumen · compose.yaml');
    expect(legend?.items.find((i) => i.id === 'api')).toMatchObject({
      label: 'api:',
      nodes: ['lumen-api'],
    });
    expect(legend?.items.map((i) => i.id).sort()).toEqual([
      'api',
      'db',
      'migrations',
      'redis',
      'web',
      'worker',
    ]);
  });

  it('a full inspect shows the network and the volume; a template does not', () => {
    const play = reach('M1.1');
    expect(map(sh(play, "docker inspect -f '{{.Name}}' lumen-db")).frames).toEqual([]);
    const full = map(sh(play, 'docker inspect lumen-db'));
    expect(full.frames.map((f) => f.label)).toEqual(['red lumen_default']);
    expect(full.nodes.find((n) => n.kind === 'volume')).toMatchObject({
      label: 'lumen_dbdata',
      detail: '/var/lib/mysql',
    });
  });

  it('the act close completes the map', () => {
    const done = playAll(reach('M1.challenge'), EXPECTED['M1.challenge'] ?? []);
    expect(done.state.finished).toBe(true);
    const m = map(done);
    expect(m.nodes.filter((n) => n.kind === 'container')).toHaveLength(6);
    expect(m.nodes.filter((n) => n.kind === 'image')).toHaveLength(6);
    expect(m.nodes.some((n) => n.kind === 'volume')).toBe(true);
    expect(m.frames.map((f) => f.kind).sort()).toEqual(['network', 'project']);
  });
});
