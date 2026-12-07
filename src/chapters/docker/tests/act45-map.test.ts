/**
 * Acts 4 and 5 on the Map: "The Map in Act 4" and "The Map in Act 5" in
 * chapters/docker/script.md.
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { COMPOSE_PATH, ENV_PATH, readFile } from '../world/effects';
import { EXPECTED4, EXPECTED5, playAll, reach4, reach5, startAct4, type Play } from './harness';

const map = (play: Play) =>
  lumenMap({
    world: play.ws.remote.world,
    events: play.state.events,
    layers: revealed(dockerChapter, play.state),
    progress: play.state,
    envFile: readFile(play.ws.remote.host.fs, ENV_PATH) ?? '',
    composeFile: readFile(play.ws.remote.host.fs, COMPOSE_PATH) ?? '',
  });

const node = (play: Play, id: string) => map(play).nodes.find((n) => n.id === id);
const imageOf = (play: Play, tag: string) =>
  play.ws.remote.world.images.find((i) => i.tags.includes(`lumen-api:${tag}`));

describe('Act 4 on the Map', () => {
  it('the build bench appears on entering the clone, not before', () => {
    let play = playAll(startAct4(), ['ssh prod-01']);
    expect(node(play, 'bench:Dockerfile')).toBeUndefined();
    play = playAll(play, ['cd /srv/build/lumen/api']);
    expect(node(play, 'bench:Dockerfile')).toBeDefined();
    expect(map(play).frames.find((f) => f.id === 'bench')?.label).toBe('/srv/build/lumen/api');
  });

  it("A's build gets a stack: cached bars gray with their age, the new ones green", () => {
    const play = reach4('M4.2');
    const a = imageOf(play, 'b81e4d7');
    const stack = node(play, `layers:${a?.id}`)?.stack ?? [];
    expect(stack.length).toBeGreaterThan(2);
    expect(stack.some((b) => b.tone === 'muted' && /^caché · hace /.test(b.note ?? ''))).toBe(true);
    expect(stack.some((b) => b.tone === 'ok' && b.note === 'nueva')).toBe(true);
    expect(stack.some((b) => b.label === 'COPY . .')).toBe(true);
    // The base image is one bar, not its own layers.
    expect(stack[0]).toMatchObject({ tone: 'muted', note: 'imagen base' });
    expect(stack.some((b) => b.label.includes('alpine-minirootfs'))).toBe(false);
  });

  it('M4.2: the greyed .env on the bench, and the leaked chip pinned to COPY . .', () => {
    let play = playAll(reach4('M4.2'), ['ls -la']);
    expect(node(play, 'bench:.env')?.detail).toBe('ignorado por git');
    play = playAll(play, (EXPECTED4['M4.2'] ?? []).slice(1, 5));
    const a = imageOf(play, 'b81e4d7');
    const copy = node(play, `layers:${a?.id}`)?.stack?.find((b) => b.label === 'COPY . .');
    expect(copy?.chip).toBe('.env · contraseñas');
    expect(copy?.tone).toBe('error');
  });

  it('the challenge: .dockerignore crosses the .env out only when the user looks at it', () => {
    let play = playAll(reach4('M4.challenge'), ['git pull']);
    expect(node(play, 'bench:.dockerignore')).toBeUndefined();
    play = playAll(play, ['cat .dockerignore']);
    expect(node(play, 'bench:.dockerignore')).toBeDefined();
    expect(node(play, 'bench:.env')?.struck).toBe(true);
  });

  it('an image left with no tag keeps its box, "sin nombre"', () => {
    // A build without -t (D165: a build with -t removes the image it takes the tag from).
    const play = playAll(reach4('M4.2'), ['docker build .']);
    const untagged = map(play).nodes.filter((n) => n.kind === 'image' && n.label === 'sin nombre');
    expect(untagged.length).toBe(1);
  });
});

describe('Act 5 on the Map', () => {
  it('API_TAG links .env to the boxes whose image it names, never its value', () => {
    const play = playAll(reach5('M5.1'), ['ssh prod-01']);
    const links = map(play).edges.filter((e) => e.id.startsWith('api-tag->'));
    expect(links.map((e) => e.to)).toEqual(expect.arrayContaining(['lumen-api', 'lumen-worker']));
    expect(links.every((e) => !(e.label ?? '').includes('4f2a91c'))).toBe(true);
  });

  it('M5.1: the hourglass while it waits, then failing health dots and the failed --wait', () => {
    const waiting = playAll(reach5('M5.1'), [
      ...(EXPECTED5['M5.1'] ?? []).slice(0, 4),
      { wait: 20_000 },
    ]);
    expect(node(waiting, 'lumen-api')?.countdown).toBe('⌛ --wait: esperando que esté sana');
    const play = playAll(reach5('M5.1'), (EXPECTED5['M5.1'] ?? []).slice(0, 5));
    const api = node(play, 'lumen-api');
    expect(api?.badges?.filter((b) => b.icon === '✖').length).toBe(3);
    expect(api?.note).toBe('✖ --wait falló: la v1 ya no está');
  });

  it('M5.2: the override pulses; the version envelope only after looking at what Compose would do', () => {
    let play = playAll(reach5('M5.2'), (EXPECTED5['M5.2'] ?? []).slice(0, 2));
    expect(node(play, 'lumen-api')?.pulse?.label).toBe('API_TAG=4f2a91c · solo este comando');
    expect(map(play).envelopes?.find((e) => e.title === 'Sobre de la versión')).toBeUndefined();
    play = playAll(play, ['docker compose config --images']);
    const card = map(play).envelopes?.find((e) => e.title === 'Sobre de la versión');
    expect(card?.rows[0]).toMatchObject({ left: '4f2a91c', right: 'c5a09f3', differs: true });
    play = playAll(play, (EXPECTED5['M5.2'] ?? []).slice(3));
    const after = map(play).envelopes?.find((e) => e.title === 'Sobre de la versión');
    expect(after?.rows[0]).toMatchObject({ left: '4f2a91c', right: '4f2a91c', differs: false });
  });

  it("M5.3: dependency chips, red when they differ from the lockfile's", () => {
    const play = playAll(reach5('M5.3'), (EXPECTED5['M5.3'] ?? []).slice(0, 2));
    const b = imageOf(play, 'c5a09f3');
    const v1 = imageOf(play, '4f2a91c');
    const chip = (id: string | undefined) =>
      node(play, `image:${id}`)?.badges?.find((x) => x.icon.startsWith('dbpool-lite'));
    expect(chip(b?.id)).toMatchObject({ icon: 'dbpool-lite 2.4.0', tone: 'error' });
    expect(chip(v1?.id)).toMatchObject({ icon: 'dbpool-lite 2.3.1', tone: 'ok' });
  });
});
