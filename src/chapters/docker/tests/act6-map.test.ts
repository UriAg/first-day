/**
 * Act 6 on the Map: "The Map in Act 6" in chapters/docker/script.md. The Map draws one host at a
 * time, with that host's discoveries only.
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import type { HostKey } from '../acts/servers';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { eventsOn, hostsReached } from '../map6';
import { COUNT6, DUMP6, EXPECTED6, playAll, reach6, startAct6, type Play } from './harness';

const map = (play: Play, host: HostKey) => {
  const staging = play.ws.others?.[0]?.machine;
  const machine = host === 'staging' && staging ? staging : play.ws.remote;
  return lumenMap({
    world: machine.world,
    events: eventsOn(play.state.events, host),
    layers:
      host === 'staging' ? new Set(['compose', 'storage']) : revealed(dockerChapter, play.state),
    progress: play.state,
    host,
    fs: machine.host.fs,
  });
};
const node = (play: Play, host: HostKey, id: string) =>
  map(play, host).nodes.find((n) => n.id === id);

describe('Act 6 on the Map', () => {
  it('staging-01 is a second host only once the user reached it', () => {
    let play = startAct6();
    expect(hostsReached(play.state.events)).toEqual(['prod']);
    play = playAll(play, ['ssh staging-01']);
    expect(hostsReached(play.state.events)).toEqual(['prod', 'staging']);
  });

  it('staging-01 starts in the fog: its boxes appear as the Terminal shows them', () => {
    let play = playAll(startAct6(), ['ssh staging-01']);
    expect(map(play, 'staging').nodes.some((n) => n.kind === 'container')).toBe(false);
    play = playAll(play, ['docker ps']);
    expect(node(play, 'staging', 'lumen-db')).toBeDefined();
    // What was seen on staging-01 does not leak into prod-01's Map, nor the other way.
    expect(map(play, 'staging').nodes.some((n) => n.label.includes('prod-01'))).toBe(false);
  });

  it("M6.1: the fresh start, the volume's age, the mount's path, and the ghost after Nico", () => {
    const reportedPlay = playAll(reach6('M6.1'), (EXPECTED6['M6.1'] ?? []).slice(0, 3));
    expect(
      node(reportedPlay, 'staging', 'lumen-db')?.badges?.some(
        (b) => b.icon === 'arrancó de cero · hoy temprano',
      ),
    ).toBe(true);
    const play = playAll(reportedPlay, (EXPECTED6['M6.1'] ?? []).slice(3, 5));
    const volume = node(play, 'staging', 'volume:lumen_dbdata');
    expect(volume?.badges?.some((b) => b.icon.startsWith('creado hace '))).toBe(true);
    expect(node(play, 'staging', 'ghost:lumen_dbdata')).toBeUndefined();

    const answered = playAll(play, (EXPECTED6['M6.1'] ?? []).slice(5));
    expect(node(answered, 'staging', 'ghost:lumen_dbdata')).toMatchObject({ struck: true });
    const mount = map(answered, 'staging').edges.find(
      (e) => e.from === 'lumen-db' && e.label === '/var/lib/mysql',
    );
    expect(mount?.dashed).toBe(true);
  });

  it('M6.2: the dump on the server, its size, and the mysqldump arrow from the database', () => {
    const play = playAll(reach6('M6.2'), (EXPECTED6['M6.2'] ?? []).slice(0, 7));
    const dump = node(play, 'prod', 'dump:/srv/backups/lumen-2025-12-12.sql');
    expect(dump?.detail).toMatch(/^\d+(\.\d)?M · \/srv\/backups$/);
    expect(node(play, 'prod', 'file:/srv/backups')).toBeDefined();
    const arrow = map(play, 'prod').edges.find((e) => e.id.startsWith('mysqldump:'));
    expect(arrow).toMatchObject({ from: 'lumen-db', label: 'mysqldump' });
    // prod-01's dump is not on staging-01's Map.
    expect(node(play, 'staging', 'dump:/srv/backups/lumen-2025-12-12.sql')).toBeUndefined();
  });

  it("staging's compose.yaml reveals lumen-db's mounts too (the seed folder, read-only)", () => {
    const play = playAll(reach6('M6.1'), [
      'ssh staging-01',
      'docker ps',
      'cat /srv/lumen/compose.yaml',
    ]);
    const bind = map(play, 'staging').edges.find(
      (e) => e.from === 'lumen-db' && e.label === '/docker-entrypoint-initdb.d · solo lectura',
    );
    expect(bind?.dashed).toBe(true);
  });

  it('a dump written into the volume: a red chip on its cylinder', () => {
    const play = playAll(reach6('M6.2'), [
      'exit',
      'ssh prod-01',
      'docker volume ls',
      `docker exec lumen-db sh -c 'mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen > /var/lib/mysql/b.sql'`,
    ]);
    const chip = node(play, 'prod', 'volume:lumen_dbdata')?.badges?.find(
      (b) => b.icon === 'backup · se va con el volumen',
    );
    expect(chip?.tone).toBe('error');
  });

  it('an empty dump is grey and says so', () => {
    const play = playAll(reach6('M6.2'), [
      'exit',
      'ssh prod-01',
      "docker exec lumen-db sh -c 'exec mysqldump -uroot -pmal --databases lumen' > /srv/backups/vacio.sql",
    ]);
    const empty = node(play, 'prod', 'dump:/srv/backups/vacio.sql');
    expect(empty).toMatchObject({ tone: 'muted', note: 'vacío' });
  });

  it('M6.3: "restaurado" from the dump to the test box, and the orders counted in each', () => {
    const play = playAll(reach6('M6.3'), (EXPECTED6['M6.3'] ?? []).slice(0, 8));
    const restored = map(play, 'prod').edges.find((e) => e.id === 'restored:restore-test');
    expect(restored).toMatchObject({ from: 'dump:/srv/backups/lumen-2025-12-12.sql', tone: 'ok' });
    const badge = (name: string) =>
      node(play, 'prod', name)?.badges?.find((b) => b.icon.startsWith('pedidos: '))?.icon;
    expect(badge('restore-test')).toMatch(/^pedidos: \d+$/);
    expect(badge('lumen-db')).toMatch(/^pedidos: \d+$/);
    expect(COUNT6('lumen-db')).toContain('COUNT');
    expect(DUMP6).toContain('mysqldump');
  });
});
