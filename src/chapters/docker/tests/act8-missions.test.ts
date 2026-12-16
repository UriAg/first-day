/**
 * Act 8 scenario tests: M8.1–M8.3, the challenge and the Wiki close, with the act's guards and
 * reactions, played over a real workstation (prod-01 with `sudo`, staging-01) with the mission
 * engine; and the Playground after Act 8. Source: chapters/docker/script.md, section 11: "Act 8
 * conventions (engine)", each mission's "Executable detail" and "The Playground after Act 8".
 */
import { describe, expect, it } from 'vitest';
import { createEngine, startAct } from '../../../engine';
import { diskStatus, freeBytes, networkStatusOf } from '../../../simulators/docker';
import { hostFileBytes } from '../../../simulators/docker/disk';
import { createFS } from '../../../simulators/shell';
import { machineOf } from '../../../simulators/ssh';
import {
  CHALLENGE8,
  KEEP_SET,
  M81,
  M82,
  M83,
  PRUNE_ALL_TEXT,
  PRUNE_STOPPED_TEXT,
  WIKI8,
  orphanOf,
  rollbackTargets,
  rotationEverywhere,
} from '../acts/act8';
import { STAGING } from '../acts/servers';
import { CHAPTER_END, NEXT_ACT_SOON, dockerChapter, isLastAct } from '../index';
import { MANUAL } from '../manual';
import { dockerPlayground8, playgroundAt, playgroundMilestone } from '../playground';
import { ALL_WIKI_EFFECTS, wikiEditsFor, wikiSource } from '../wiki';
import { stagingFor } from '../world/act6';
import {
  FREE_AT_START,
  PLAYGROUND8_ID,
  act8World,
  playground8Prod,
  prodSudoer,
} from '../world/act8';
import { readFile } from '../world/effects';
import { serverFiles } from '../world/files';
import { lastLoginOf } from '../world/notebook';
import {
  EXPECTED8,
  missionId,
  pending,
  playAll,
  playground8Workstation,
  reach8,
  saidSince,
  startAct8,
  type Action,
  type Play,
} from './harness';

const STOPPED = 'simulador: Lucía te frenó antes de que corriera: no se ejecutó.\n';

function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

const completed = (play: Play, id: string) => play.state.completed.includes(id);
const effects = (play: Play) =>
  play.state.transcript.flatMap((e) => (e.kind === 'effect' ? [e.effect] : []));
const options = (play: Play) => {
  const q = pending(play);
  return q?.open ? q.options.map((o) => o.id) : [];
};
const world = (play: Play) => play.ws.remote.world;
const tags = (play: Play) => world(play).images.flatMap((i) => i.tags);
const usePercent = (w: Parameters<typeof diskStatus>[0]) => {
  const status = diskStatus(w);
  return status ? (100 * status.used) / status.disk.size : 0;
};
const file = (play: Play, path: string) => readFile(play.ws.remote.host.fs, path) ?? '';

/** At M8.2 on prod-01, in `/srv/lumen`. */
const atM82 = () => playAll(reach8(M82), ['cd /srv/lumen']);
/** At M8.3 on prod-01, in `/srv/lumen`. */
const atM83 = () => playAll(reach8(M83), ['cd /srv/lumen']);

describe('Act 8 snapshot', () => {
  it('prod-01 on Wednesday 09:30: 312M free (99%), the API on debug, sudo for dev', () => {
    const w = act8World();
    expect(new Date(w.now).toISOString()).toBe('2025-12-17T09:30:00.000Z');
    expect(freeBytes(w)).toBe(FREE_AT_START);
    expect(w.mysql?.lumen_dbdata?.diskWait).toBeUndefined();
    const play = playAll(startAct8(), ['ssh prod-01', 'df -h /']);
    expect(play.output).toMatch(/ 312M +99% \/\n$/);
    expect(prodSudoer('act8')).toBe(true);
    expect(prodSudoer('act7')).toBeUndefined();
    const compose = file(play, '/srv/lumen/compose.yaml');
    expect(compose).toContain('      LOG_LEVEL: debug\n');
    expect(compose).not.toContain('logging:');
    expect(rotationEverywhere(w)).toBe(false);
  });

  it('D219: prod on its network `lumen`, moved Monday 10:05 without recreations; staging keeps lumen_default', () => {
    const w = act8World();
    expect(w.networks.map((n) => n.name)).not.toContain('lumen_default');
    const lumen = w.networks.find((n) => n.name === 'lumen');
    expect(lumen?.labels).toMatchObject({
      'com.docker.compose.project': 'lumen',
      'com.docker.compose.network': 'default',
    });
    expect(lumen?.labels['com.docker.compose.config-hash']).toMatch(/^[0-9a-f]{64}$/);
    for (const c of w.containers) {
      expect(networkStatusOf(w, c).name, c.name).toBe('lumen');
    }
    const created = (name: string) =>
      new Date(w.containers.find((c) => c.name === name)?.created ?? 0).toISOString().slice(0, 16);
    // db and redis from Nico's Monday deploy, the web from M7.1: moved by M7.4, not recreated.
    expect(created('lumen-db')).toBe('2025-12-15T09:36');
    expect(created('lumen-redis')).toBe('2025-12-15T09:36');
    expect(created('lumen-web')).toBe('2025-12-15T09:42');
    for (const name of ['lumen-recos', 'lumen-worker']) {
      expect(created(name), name).toBe('2025-12-15T10:15');
    }
    // Tuesday's `up` recreated `migrations` too: its image moved to `7b3e5a0` (D219, D221).
    expect(created('lumen-migrations')).toBe('2025-12-16T10:05');
    expect(w.containers.find((c) => c.name === 'lumen-migrations')?.image).toBe(
      'lumen-api:7b3e5a0',
    );
    const play = playAll(startAct8(), [
      'ssh prod-01',
      'docker ps -a',
      'cat /srv/lumen/compose.yaml',
    ]);
    expect(play.output).toContain('networks:\n  default:\n    name: lumen\n');
    const ps = playAll(startAct8(), ['ssh prod-01', 'docker ps -a']).output;
    for (const name of ['lumen-db', 'lumen-redis', 'lumen-recos', 'lumen-worker', 'lumen-web']) {
      expect(ps, name).toMatch(new RegExp(`Up 47 hours .*${name}\\n`));
    }
    expect(ps).toMatch(/Up 23 hours \(healthy\) .* lumen-api\n/);
    expect(ps).toMatch(/Exited \(0\) 23 hours ago .* lumen-migrations\n/);
    const staging = machineOf(startAct8().ws, STAGING)?.world;
    expect(staging?.networks.map((n) => n.name)).toContain('lumen_default');
  });

  it('Nico’s v2.2 build did not make it; the keep set and the leftovers are there', () => {
    const w = act8World();
    const all = w.images.flatMap((i) => i.tags);
    expect(all).not.toContain('lumen-api:3d8f0a6');
    for (const tag of KEEP_SET) expect(all).toContain(tag);
    for (const tag of ['lumen-api:9c1d2e0', 'lumen-api:c5a09f3', 'lumen-recos:dev']) {
      expect(all).toContain(tag);
    }
    expect(w.images.some((i) => i.tags.length === 0)).toBe(true);
    expect(orphanOf(w)).toBeDefined();
  });

  it('the API’s log is the big one, and docker system df does not count it', () => {
    const play = playAll(startAct8(), [
      'ssh prod-01',
      'docker system df',
      'sudo du -h -d 1 /var/lib/docker/containers',
    ]);
    expect(play.output).toMatch(/^8\.4G\t\/var\/lib\/docker\/containers\/[0-9a-f]{64}$/m);
  });

  it('staging-01 is there, without sudo; the jump opens with Nico’s build', () => {
    const play = startAct8();
    expect(machineOf(play.ws, STAGING)).toBeDefined();
    expect(stagingFor('act8')).toBeDefined();
    const said = saidSince(play, 0);
    expect(said[0]).toContain('no space left on device');
    expect(said[1]).toContain('ENOSPC');
    expect(missionId(play)).toBe(M81);
    const denied = playAll(play, ['ssh staging-01', 'sudo ls /var/lib/docker']);
    expect(denied.exitCode).not.toBe(0);
  });

  it('D127: the Wiki starts with W1–W12', () => {
    const edits = wikiEditsFor('act8', []);
    expect(edits.map((e) => e.effect)).toContain('wiki.w12');
    expect(edits.map((e) => e.effect)).not.toContain('wiki.w13');
    expect(wikiSource(edits, act8World().now)).toContain('Última edición: hace 1 día');
  });

  it('P9-9: Act 8 is followed by Act 9, which closes the chapter', () => {
    const ids = dockerChapter.acts.map((a) => a.id);
    expect(ids.indexOf('act8')).toBe(ids.indexOf('act7') + 1);
    expect(ids.indexOf('act9')).toBe(ids.indexOf('act8') + 1);
    expect(isLastAct(ids.indexOf('act8'))).toBe(false);
    // Act 8's card: «Seguir: Acto 9 — Sin techo» (the desktop prefixes the next act's title).
    expect(dockerChapter.acts[ids.indexOf('act8') + 1]?.title).toBe('Acto 9 — Sin techo');
    expect(NEXT_ACT_SOON).toBe('Volver al catálogo');
    expect(CHAPTER_END.line).toBe('Terminaste «Primer día en Lumen».');
    expect(serverFiles('act8').files['/srv/lumen/compose.yaml']).toContain('LOG_LEVEL: debug');
  });
});

describe('M8.1 — ¿Qué llenó el disco?', () => {
  it('expected path: measured, answered, Nico relieved, the Manual entry', () => {
    const { play, said } = after(startAct8(), EXPECTED8[M81] ?? []);
    expect(completed(play, M81)).toBe(true);
    expect(said.some((l) => l.startsWith('8.4 GB de log 😱'))).toBe(true);
    expect(said).toContain('Uf, menos mal que no era mi build 😅');
    expect(play.state.manual).toContain('disk-usage');
    expect(missionId(play)).toBe(M82);
  });

  it('the question waits for the API’s log measured: df and system df are not enough', () => {
    let play = playAll(startAct8(), ['ssh prod-01', 'df -h', 'docker system df']);
    expect(options(play)).toEqual([]);
    expect(pending(play)?.disabledText).toContain('sepas qué está ocupando el disco');
    play = playAll(play, ['sudo du -h -d 1 /var/lib/docker/containers']);
    expect(options(play)).toContain('api-log');
  });

  it('alternative: the glob expanded by root, inside sudo sh -c', () => {
    const play = playAll(startAct8(), [
      'ssh prod-01',
      "sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log'",
      { answer: ['m81-what', 'api-log'] },
      'docker ps',
    ]);
    expect(completed(play, M81)).toBe(true);
  });

  it('alternative: the LogPath and an ls -lh of it', () => {
    let play = playAll(startAct8(), ['ssh prod-01', "docker inspect -f '{{.LogPath}}' lumen-api"]);
    const path = play.output.trim();
    expect(path).toMatch(/^\/var\/lib\/docker\/containers\/[0-9a-f]{64}\/[0-9a-f]{64}-json\.log$/);
    play = playAll(play, [`sudo ls -lh ${path}`, { answer: ['m81-what', 'api-log'] }, 'docker ps']);
    expect(completed(play, M81)).toBe(true);
  });

  it('wrong answers get their reply and the question stays', () => {
    const measured = playAll(startAct8(), [
      'ssh prod-01',
      'sudo du -h -d 1 /var/lib/docker/containers',
    ]);
    for (const wrong of ['images', 'cache', 'database']) {
      const { play, said } = after(measured, [{ answer: ['m81-what', wrong] }]);
      expect(completed(play, M81)).toBe(false);
      expect(said.length).toBeGreaterThan(0);
    }
    const { said } = after(measured, [{ answer: ['m81-what', 'images'] }]);
    expect(said[0]).toMatch(/^Son \d+(\.\d+)? GB, y algo vamos a limpiar/);
  });

  it('reaction: du without sudo is Permission denied, and Lucía points at sudo', () => {
    const { said } = after(startAct8(), ['ssh prod-01', 'du -sh /var/lib/docker/containers']);
    expect(said.some((l) => l.startsWith('Ahí está la pista: `/var/lib/docker` es de root'))).toBe(
      true,
    );
  });

  it('reaction: a plain du -h from / (relative paths) also gets the root hint (D212)', () => {
    const { said } = after(startAct8(), ['ssh prod-01', 'cd /', 'du -h']);
    expect(said.some((l) => l.startsWith('Ahí está la pista: `/var/lib/docker` es de root'))).toBe(
      true,
    );
  });

  it('reaction: disk full and docker system df small pose the gap as a doubt (D212)', () => {
    const gap = (l: string) => l.startsWith('Ojo con eso: Docker dice que usa unos pocos GB');
    const onlyOne = after(startAct8(), ['ssh prod-01', 'docker system df']);
    expect(onlyOne.said.some(gap)).toBe(false);
    const both = after(startAct8(), ['ssh prod-01', 'df -h', 'docker system df']);
    expect(both.said.some(gap)).toBe(true);
    const measuredFirst = after(startAct8(), [
      'ssh prod-01',
      'sudo du -h -d 1 /var/lib/docker/containers',
      'df -h',
      'docker system df',
    ]);
    expect(measuredFirst.said.some(gap)).toBe(false);
  });

  it('reaction: the glob expanded before sudo reaches du as an asterisk', () => {
    const { play, said } = after(startAct8(), [
      'ssh prod-01',
      'sudo du -h /var/lib/docker/containers/*/*-json.log',
    ]);
    expect(play.output).toContain('No such file or directory');
    expect(said.some((l) => l.startsWith('El `*` lo expande tu shell antes del `sudo`'))).toBe(
      true,
    );
  });

  it('reaction: sudo docker works but is not needed', () => {
    const { said } = after(startAct8(), ['ssh prod-01', 'sudo docker system df']);
    expect(said).toContain('No hace falta `sudo` para Docker: estás en el grupo `docker` 🙂');
  });

  it('the hint 3 gives what system df explains, from the world', () => {
    const hint =
      M81 &&
      dockerChapter.acts.find((a) => a.id === 'act8')?.missions.find((m) => m.id === M81)?.hints[2];
    expect(typeof hint).toBe('function');
  });
});

describe('M8.2 — Que no vuelva a pasar', () => {
  it('expected path: Lucía’s edit, up -d, the space back, the right answer', () => {
    const { play, said } = after(reach8(M82), EXPECTED8[M82] ?? []);
    expect(completed(play, M82)).toBe(true);
    expect(effects(play)).toContain('compose.logging');
    const compose = file(play, '/srv/lumen/compose.yaml');
    expect(compose).not.toContain('LOG_LEVEL: debug');
    expect(compose.match(/max-size: '10m'/g)).toHaveLength(4);
    expect(rotationEverywhere(world(play))).toBe(true);
    expect(usePercent(world(play))).toBeLessThan(60);
    expect(said.some((l) => l.startsWith('Listo: 8 GB de vuelta'))).toBe(true);
    expect(said).not.toContain('No se puede comprar 😱');
    expect(play.state.manual).toContain('log-rotation');
  });

  it('the question waits for the change applied and a df after it', () => {
    let play = playAll(atM82(), ['docker compose up -d']);
    expect(options(play)).toEqual([]);
    play = playAll(play, ['df -h']);
    expect(options(play)).toContain('until-recreated');
  });

  it('trap, fallen: rm of the log frees nothing while Docker holds it', () => {
    const measured = playAll(atM82(), ["docker inspect -f '{{.LogPath}}' lumen-api"]);
    const path = measured.output.trim();
    const free = freeBytes(world(measured));
    const { play, said } = after(measured, [`sudo rm ${path}`, 'df -h']);
    expect(play.output).not.toBe(STOPPED);
    expect(freeBytes(world(play))).toBeLessThanOrEqual(free);
    expect(said.some((l) => l.startsWith('Lo borraste, pero `df` ni se movió'))).toBe(true);
    // The way out is still the recreation.
    const fixed = playAll(play, [
      'docker compose up -d',
      'df -h',
      { answer: ['m82-daemon', 'until-recreated'] },
      'docker ps',
    ]);
    expect(completed(fixed, M82)).toBe(true);
  });

  it('trap, avoided: truncate frees at once, and Lucía says it keeps writing', () => {
    const measured = playAll(atM82(), ["docker inspect -f '{{.LogPath}}' lumen-api"]);
    const path = measured.output.trim();
    const { play, said } = after(measured, [`sudo truncate -s 0 ${path}`]);
    expect(freeBytes(world(play))).toBeGreaterThan(8_000_000_000);
    expect(said.some((l) => l.startsWith('Eso sirve de emergencia'))).toBe(true);
    expect(completed(play, M82)).toBe(false);
  });

  it('reaction: docker restart does not take the new configuration', () => {
    const { play, said } = after(atM82(), ['docker restart lumen-api']);
    expect(said.some((l) => l.startsWith('Reiniciar no le cambia la configuración'))).toBe(true);
    expect(rotationEverywhere(world(play))).toBe(false);
  });

  it('wrong answers get their reply', () => {
    const ready = playAll(atM82(), ['docker compose up -d', 'df -h']);
    for (const wrong of ['daemon-restart', 'restart', 'old-logs']) {
      const { play, said } = after(ready, [{ answer: ['m82-daemon', wrong] }]);
      expect(completed(play, M82)).toBe(false);
      expect(said.length).toBeGreaterThan(0);
    }
  });

  it('guard: rm -r inside /var/lib/docker is stopped; restarting Docker too', () => {
    const { play, said } = after(atM82(), ['sudo rm -rf /var/lib/docker/containers']);
    expect(play.output).toBe(STOPPED);
    expect(said[0]).toMatch(/^¡No! Adentro de `\/var\/lib\/docker` no se borra a mano/);
    const restart = after(atM82(), ['sudo systemctl restart docker']);
    expect(restart.play.output).toBe(STOPPED);
    expect(restart.said).toContain('Reiniciar Docker reinicia todo prod. Hoy no.');
  });

  it('guard: compose down is stopped', () => {
    expect(playAll(atM82(), ['docker compose down']).output).toBe(STOPPED);
  });

  it(
    'the hidden countdown: if nothing is done, 100 MB left, then checkouts hang',
    { timeout: 60_000 },
    () => {
      // 312 MB at 107 KB/s: about 51 minutes.
      const { play, said } = after(atM82(), [{ wait: 53 * 60_000 }]);
      expect(said).toContain('Nos quedan 100 MB 😬 Lo que crece es lo que hay que frenar.');
      expect(world(play).mysql?.lumen_dbdata?.diskWait).toBeDefined();
      expect(said.some((l) => l.endsWith('No se puede comprar 😱'))).toBe(true);
    },
  );
});

describe('M8.3 — Lugar, pero no a cualquier precio', () => {
  it('expected path: the leftovers gone, the keep set kept, the cache emptied', () => {
    const { play, said } = after(reach8(M83), EXPECTED8[M83] ?? []);
    expect(completed(play, M83)).toBe(true);
    for (const tag of KEEP_SET) expect(tags(play)).toContain(tag);
    for (const tag of ['lumen-api:9c1d2e0', 'lumen-api:c5a09f3', 'lumen-recos:dev']) {
      expect(tags(play)).not.toContain(tag);
    }
    expect(world(play).images.some((i) => i.tags.length === 0)).toBe(false);
    expect(said).toContain('Impecable 👌 Tres versiones de cada una, cero basura.');
    expect(said.some((l) => l.startsWith('(La caché la podés borrar entera'))).toBe(false);
    expect(play.state.manual).toContain('safe-cleanup');
  });

  it('alternative: builder prune without -a, and the closing adds the cache line', () => {
    const { play, said } = after(atM83(), [
      'docker images',
      'docker image prune',
      'y',
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
      'docker builder prune',
      'y',
      'docker images',
      { answer: ['m83-prune', 'unused'] },
      'docker ps',
    ]);
    expect(completed(play, M83)).toBe(true);
    expect(said.some((l) => l.startsWith('(La caché la podés borrar entera'))).toBe(true);
  });

  it('alternative: rmi by image ID', () => {
    let play = playAll(atM83(), ['docker images', 'docker image prune', 'y']);
    const ids = world(play)
      .images.filter((i) =>
        i.tags.some((t) =>
          ['lumen-api:9c1d2e0', 'lumen-api:c5a09f3', 'lumen-recos:dev'].includes(t),
        ),
      )
      .map((i) => i.id.replace('sha256:', '').slice(0, 12));
    play = playAll(play, [
      `docker rmi ${ids.join(' ')}`,
      'docker builder prune -a',
      'y',
      'docker system df',
      { answer: ['m83-prune', 'unused'] },
      'docker ps',
    ]);
    expect(completed(play, M83)).toBe(true);
  });

  it('guard 6 at the confirmation: system prune -a asks, and the y is stopped', () => {
    const asked = playAll(atM83(), ['docker system prune -a']);
    expect(asked.output).toContain('[y/N]');
    const { play, said } = after(asked, ['y']);
    expect(play.output).toBe(STOPPED);
    expect(said).toContain(PRUNE_ALL_TEXT);
    for (const tag of KEEP_SET) expect(tags(play)).toContain(tag);
    // Guard 6 opens the question.
    expect(options(play)).toContain('unused');
  });

  it('guard 6 with -f, and N at the prompt just cancels', () => {
    expect(playAll(atM83(), ['docker image prune -a -f']).output).toBe(STOPPED);
    expect(playAll(atM83(), ['docker system prune -af']).output).toBe(STOPPED);
    const cancelled = playAll(atM83(), ['docker image prune -a', 'N']);
    expect(cancelled.output).not.toBe(STOPPED);
    for (const tag of KEEP_SET) expect(tags(cancelled)).toContain(tag);
  });

  it('guard 6, stopped containers: system prune and container prune take lumen-migrations', () => {
    const { play, said } = after(atM83(), ['docker system prune', 'y']);
    expect(play.output).toBe(STOPPED);
    expect(said).toContain(PRUNE_STOPPED_TEXT);
    expect(playAll(atM83(), ['docker container prune -f']).output).toBe(STOPPED);
    expect(world(play).containers.some((c) => c.name === 'lumen-migrations')).toBe(true);
  });

  it('guard 3: an image we keep is stopped; latest is only an extra tag', () => {
    for (const ref of ['lumen-api:4f2a91c', 'lumen-web:9c1d2e0', 'lumen-api:d2f6b18']) {
      const { play, said } = after(atM83(), [`docker rmi ${ref}`]);
      expect(play.output).toBe(STOPPED);
      expect(said).toContain('Esa es de las que guardamos para volver atrás 😉');
    }
    if (tags(atM83()).includes('lumen-api:latest')) {
      const { play, said } = after(atM83(), ['docker rmi lumen-api:latest']);
      expect(play.output).toContain('Untagged: lumen-api:latest');
      expect(said).toContain('Ese era solo un tag de más: la `4f2a91c` sigue.');
      expect(tags(play)).toContain('lumen-api:4f2a91c');
    }
  });

  it('guard 3: the data and the network are outside the incident', () => {
    for (const line of [
      'docker rmi mysql:8.0',
      'docker stop lumen-db',
      'docker rm -f lumen-redis',
      'docker network rm lumen',
      'docker compose stop db',
    ]) {
      expect(playAll(atM83(), [line]).output).toBe(STOPPED);
    }
  });

  it('the question waits for the images seen and the cleanup done', () => {
    let play = playAll(atM83(), ['docker image prune', 'y']);
    expect(options(play)).toEqual([]);
    play = playAll(play, [
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
      'docker images',
    ]);
    expect(options(play)).toContain('unused');
  });

  it('wrong answers get their reply', () => {
    const ready = playAll(atM83(), (EXPECTED8[M83] ?? []).slice(0, -2));
    for (const wrong of ['older', 'tagged', 'not-latest']) {
      const { play, said } = after(ready, [{ answer: ['m83-prune', wrong] }]);
      expect(completed(play, M83)).toBe(false);
      expect(said.length).toBeGreaterThan(0);
    }
  });
});

describe('Challenge — La v2.2', () => {
  it('expected path, without hints: the image with its commit, the orphan gone', () => {
    const { play, said } = after(reach8(CHALLENGE8), EXPECTED8[CHALLENGE8] ?? []);
    expect(completed(play, CHALLENGE8)).toBe(true);
    expect(tags(play)).toContain('lumen-api:3d8f0a6');
    expect(orphanOf(world(play))).toBeUndefined();
    expect(said).toContain('¡Gracias! Mañana la deployamos 🚀');
  });

  it('the right option lists the API versions we kept, newest first', () => {
    const play = playAll(reach8(CHALLENGE8), (EXPECTED8[CHALLENGE8] ?? []).slice(0, -1));
    expect(rollbackTargets(world(play))).toEqual(['7b3e5a0', 'd2f6b18', '4f2a91c']);
    const kept = pending(play)?.options.find((o) => o.id === 'kept');
    expect(kept?.text).toBe('`7b3e5a0`, `d2f6b18` y `4f2a91c`: las que guardamos');
  });

  it('alternative: the tag from git rev-parse', () => {
    const play = playAll(reach8(CHALLENGE8), [
      'cd /srv/build/lumen/api',
      'docker build -t lumen-api:$(git rev-parse --short HEAD) .',
      'docker volume prune -f',
      'docker images',
      { answer: ['ch8-rollback', 'kept'] },
    ]);
    expect(completed(play, CHALLENGE8)).toBe(true);
  });

  it('reactions: a build without a tag, and one tagged latest', () => {
    const plain = after(reach8(CHALLENGE8), ['cd /srv/build/lumen/api', 'docker build .']);
    expect(plain.said).toContain('¿Y su nombre? 😉');
    const latest = after(reach8(CHALLENGE8), [
      'cd /srv/build/lumen/api',
      'docker build -t lumen-api:latest .',
    ]);
    expect(latest.said).toContain('`latest` se volvió a mover 😉');
  });

  it('the question waits for the v2.2 listed', () => {
    const play = playAll(reach8(CHALLENGE8), ['cd /srv/build/lumen/api', 'docker images']);
    expect(options(play)).toEqual([]);
    expect(pending(play)?.disabledText).toBe(
      'Vas a poder responder cuando la imagen de la v2.2 exista y hayas mirado qué imágenes quedan.',
    );
  });

  it('volume prune -a is stopped (it would take named volumes)', () => {
    expect(playAll(reach8(CHALLENGE8), ['docker volume prune -a -f']).output).toBe(STOPPED);
  });
});

describe('The Wiki close and the chapter’s end', () => {
  it('W13 at the start, W14 and W15 with the answers, then finished', () => {
    const { play, said } = after(reach8(WIKI8), EXPECTED8[WIKI8] ?? []);
    expect(effects(play)).toEqual(expect.arrayContaining(['wiki.w13', 'wiki.w14', 'wiki.w15']));
    expect(completed(play, WIKI8)).toBe(true);
    expect(said).toContain(
      'Y alertas de disco: otra más para la lista de «lo que todavía no tenemos» 😅',
    );
    // Act 9 follows: the act closes, the chapter does not.
    expect(play.state.actDone).toBe(true);
    expect(play.state.finished).toBe(false);
    expect(playgroundMilestone(dockerChapter, play.state)).toBe(8);
    expect(play.state.manual).toEqual(
      expect.arrayContaining(['disk-usage', 'log-rotation', 'safe-cleanup']),
    );
  });

  it('a full playthrough of the act closes it, and Act 9 follows', () => {
    const all = [M81, M82, M83, CHALLENGE8, WIKI8].flatMap((id) => EXPECTED8[id] ?? []);
    const play = playAll(startAct8(), all);
    for (const id of [M81, M82, M83, CHALLENGE8, WIKI8]) expect(completed(play, id)).toBe(true);
    expect(play.state.actDone).toBe(true);
    expect(play.state.finished).toBe(false);
    expect(missionId(play)).toBeUndefined();
    expect(saidSince(play, 0)).not.toContain('No se puede comprar 😱');
  });
});

describe('Act 8 — one thing at a time, in «Devs» (D217, D218, D221)', () => {
  const TEAM = 'plataforma';
  /** The messages since `since`, with who said them and where. */
  const linesSince = (play: Play, since: number) =>
    play.state.transcript
      .slice(since)
      .flatMap((e) => (e.kind === 'message' ? [{ from: e.from, text: e.text, to: e.to }] : []));
  const OPENING =
    '¡Buenas! Llegaste justo: no queda disco en prod-01. Medí antes de borrar nada: borrar a ciegas es como reiniciar a ciegas. ¿Qué lo llenó?';

  it('M8.1 opens with Nico’s paste and one Lucía line that is also the question', () => {
    const play = startAct8();
    expect(linesSince(play, 0)).toEqual([
      {
        from: 'nico',
        text: 'Quise buildear la v2.2 y me tira «no space left on device» 😵 ¿Se llenó el server?',
        to: TEAM,
      },
      {
        from: 'nico',
        text: '> #8 6.400 npm error nospc ENOSPC: no space left on device, write\n> ERROR: failed to build: failed to solve: process "/bin/sh -c npm ci" did not complete successfully: exit code: 228',
        to: TEAM,
      },
      { from: 'lucia', text: OPENING, to: TEAM },
    ]);
    expect(pending(play)?.question.id).toBe('m81-what');
    expect(pending(play)?.disabledText).toBe(
      'Vas a poder responder cuando sepas qué está ocupando el disco.',
    );
  });

  it('M8.1’s right answer: the confession and Nico; M8.2 on the next command', () => {
    const measured = playAll(startAct8(), (EXPECTED8[M81] ?? []).slice(0, -2));
    const since = measured.state.transcript.length;
    let play = playAll(measured, [{ answer: ['m81-what', 'api-log'] }]);
    expect(linesSince(play, since).filter((l) => l.from !== 'you')).toEqual([
      {
        from: 'lucia',
        text: '8.4 GB de log 😱 Y fui yo: el martes le puse `LOG_LEVEL: debug` a la API para ver lo de recos, y me olvidé de sacarlo.',
        to: TEAM,
      },
      { from: 'nico', text: 'Uf, menos mal que no era mi build 😅', to: TEAM },
    ]);
    expect(missionId(play)).toBe(M81);
    play = playAll(play, ['cd /srv/lumen']);
    expect(missionId(play)).toBe(M82);
  });

  it('…or 45 s after the answer', () => {
    const answered = playAll(startAct8(), (EXPECTED8[M81] ?? []).slice(0, -1));
    expect(missionId(playAll(answered, [{ wait: 40_000 }]))).toBe(M81);
    expect(missionId(playAll(answered, [{ wait: 46_000 }]))).toBe(M82);
  });

  it('M8.1 nudge: a full df and nothing else measured for 45 s (D218)', () => {
    const LINE = 'Lleno, sí. ¿Y cuánto de eso dice Docker que es suyo?';
    const play = playAll(startAct8(), ['ssh prod-01', 'df -h']);
    expect(after(play, [{ wait: 40_000 }]).said).not.toContain(LINE);
    const nudged = after(play, [{ wait: 46_000 }]);
    expect(nudged.said).toContain(LINE);
    expect(
      nudged.play.state.transcript.findLast((e) => e.kind === 'message' && e.text === LINE),
    ).toMatchObject({ to: TEAM });
    expect(after(play, ['docker system df', { wait: 46_000 }]).said).not.toContain(LINE);
    expect(after(play, ['sudo du -xh -d 1 /var/lib/docker', { wait: 46_000 }]).said).not.toContain(
      LINE,
    );
  });

  it('permission denied: Lucía gives the sudo news there, in «Devs» (D218)', () => {
    const { play, said } = after(startAct8(), ['ssh prod-01', 'du -sh /var/lib/docker']);
    const LINE =
      'Ahí está la pista: `/var/lib/docker` es de root, así que `du` no pudo entrar y lo contó como vacío. Lo que falta está ahí adentro. Infra te dio `sudo` ayer: para eso está.';
    expect(said).toContain(LINE);
    expect(
      play.state.transcript.findLast((e) => e.kind === 'message' && e.text === LINE),
    ).toMatchObject({ to: TEAM });
    expect(saidSince(play, 0).some((l) => l.includes('Infra te dio `sudo` en prod-01'))).toBe(
      false,
    );
  });

  it('act-wide reactions and guards are said in «Devs»; Caro stays in «Tickets»', () => {
    const sudo = after(startAct8(), ['ssh prod-01', 'sudo docker ps']);
    expect(sudo.play.state.transcript.at(-1)).toMatchObject({ from: 'lucia', to: TEAM });
    const guard = after(startAct8(), ['ssh prod-01', 'cd /srv/lumen', 'docker compose down']);
    expect(guard.play.output).toBe(STOPPED);
    expect(guard.play.state.transcript.filter((e) => e.kind === 'message').at(-1)).toMatchObject({
      from: 'lucia',
      to: TEAM,
    });
    const hang = playAll(startAct8(), ['ssh prod-01', { wait: 53 * 60_000 }]);
    const caroLine = hang.state.transcript.findLast(
      (e) => e.kind === 'message' && e.text.endsWith('No se puede comprar 😱'),
    );
    expect(caroLine).toMatchObject({ from: 'caro', to: 'tickets' });
  }, 60_000);

  it('guard 3 before M8.3’s trigger: «de las versiones», not «de las que guardamos» (D218)', () => {
    const early = after(startAct8(), ['ssh prod-01', 'docker rmi lumen-api:d2f6b18']);
    expect(early.play.output).toBe(STOPPED);
    expect(early.said).toEqual(['Esa es de las versiones para volver atrás 😉']);
    const later = after(atM83(), ['docker rmi lumen-api:d2f6b18']);
    expect(later.said).toEqual(['Esa es de las que guardamos para volver atrás 😉']);
  });

  it('M8.2: two lines in «Devs»; the question is sent once answerable', () => {
    const before = playAll(startAct8(), (EXPECTED8[M81] ?? []).slice(0, -1));
    const since = before.state.transcript.length;
    let play = playAll(before, ['cd /srv/lumen']);
    expect(linesSince(play, since)).toEqual([
      {
        from: 'lucia',
        text: 'Lo primero es que deje de crecer. Ya saqué el debug del `compose.yaml`.',
        to: TEAM,
      },
      {
        from: 'lucia',
        text: 'Y Docker, por defecto, no rota el log. Le puse un bloque `logging` a la API, al worker, a la web y a recos: corta a los 10 MB y guarda tres. La base y redis, hoy no. Aplicalo.',
        to: TEAM,
      },
    ]);
    expect(pending(play)?.asked).toBe(false);
    const QUESTION =
      'Si mañana ponemos la rotación para todos en la configuración de Docker (`/etc/docker/daemon.json`), ¿qué pasa con los contenedores que ya están corriendo?';
    play = playAll(play, ['docker compose up -d', { wait: 6_000 }]);
    expect(saidSince(play, since)).not.toContain(QUESTION);
    const asked = after(play, ['df -h']);
    expect(asked.said).toEqual([QUESTION]);
    expect(options(asked.play)).toContain('until-recreated');
    const right = after(asked.play, [{ answer: ['m82-daemon', 'until-recreated'] }]);
    expect(right.said).toEqual([
      'Eso: la configuración de logs se fija al crear el contenedor, como las variables y la memoria. Por eso hizo falta el `up -d`, y al borrar el contenedor viejo se fue su log de 8 GB.',
      'Listo: 8 GB de vuelta, y no vuelve a pasar. Nico, ya podés… esperá, primero ordenemos un poco más.',
    ]);
    // M8.3 on the next command (D217).
    expect(missionId(right.play)).toBe(M82);
    expect(missionId(playAll(right.play, ['docker ps']))).toBe(M83);
    expect(missionId(playAll(right.play, [{ wait: 46_000 }]))).toBe(M83);
  });

  it('M8.2, rm of the log: the trimmed line (D218)', () => {
    const measured = playAll(atM82(), ["docker inspect -f '{{.LogPath}}' lumen-api"]);
    const { said } = after(measured, [`sudo rm ${measured.output.trim()}`, 'df -h']);
    expect(said).toContain(
      'Lo borraste, pero `df` ni se movió: Docker lo sigue teniendo abierto y escribiendo. Se libera cuando el contenedor se para o se recrea; de emergencia, se vacía, no se borra. Lo de fondo es el `up -d`.',
    );
  });

  it('M8.2, applied to some only: the space back and who is missing (D221)', () => {
    const { play, said } = after(atM82(), ['docker compose up -d --no-deps api', 'df -h']);
    expect(rotationEverywhere(world(play))).toBe(false);
    expect(said).toContain(
      'Volvió el lugar 👌 Pero a `worker`, `web` y `recos` todavía no le llegó el bloque `logging`: es para los cuatro.',
    );
    // Once.
    expect(
      after(play, ['docker compose up -d --no-deps web', 'df -h', { wait: 21_000 }]).said,
    ).toEqual([]);
  });

  it('M8.2, applied to some only without the API: no «Volvió el lugar», after 20 s', () => {
    const play = playAll(atM82(), ['docker compose up -d --no-deps web']);
    expect(after(play, [{ wait: 15_000 }]).said).toEqual([]);
    expect(after(play, [{ wait: 21_000 }]).said).toEqual([
      'A `api`, `worker` y `recos` todavía no le llegó el bloque `logging`: es para los cuatro.',
    ]);
  });

  it('M8.3: the rule, then Nico’s idea on the next command (D221)', () => {
    const before = playAll(reach8(M82), (EXPECTED8[M82] ?? []).slice(0, -1));
    const since = before.state.transcript.length;
    const start = playAll(before, ['docker ps']);
    expect(missionId(start)).toBe(M83);
    const opening = linesSince(start, since);
    expect(opening).toHaveLength(2);
    expect(opening[0]?.text).toMatch(/^Ya que estamos: .* de imágenes y .* de caché\./);
    expect(opening[1]?.text.startsWith('La regla que quiero de acá en más')).toBe(true);
    const IDEA = [
      '¿No es más fácil un `docker system prune -a`? Lo vi en Stack Overflow 😅',
      'Fijate qué te pregunta antes de decirle que sí 😉',
    ];
    expect(after(start, ['docker images']).said).toEqual(IDEA);
    expect(after(start, [{ wait: 15_000 }]).said).toEqual([]);
    const waited = after(start, [{ wait: 21_000 }]);
    expect(waited.said).toEqual(IDEA);
    expect(after(waited.play, ['docker images']).said).toEqual([]);
    expect(pending(start)?.asked).toBe(false);
    expect(pending(start)?.disabledText).toBe(
      'Vas a poder responder cuando termines de limpiar y mires cómo quedaron las imágenes.',
    );
  });

  it('M8.3: the question is sent after the cleanup and a listing, or after guard 6', () => {
    const QUESTION = 'Nico proponía `system prune -a`. ¿Por qué se hubiera llevado `d2f6b18`?';
    const done = after(atM83(), [
      'docker image prune',
      'y',
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
    ]);
    expect(done.said).not.toContain(QUESTION);
    expect(after(done.play, ['docker images']).said).toContain(QUESTION);
    // A guarded line emits no event: the question goes on the engine's next check (a clock tick).
    const guarded = after(atM83(), ['docker system prune -a', 'y', { wait: 1_000 }]);
    expect(guarded.said.slice(-2)).toEqual([PRUNE_ALL_TEXT, QUESTION]);
  });

  it('M8.3 nudge: the three tags gone, the untagged ones left (D218)', () => {
    const { said } = after(atM83(), [
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
      'docker images',
    ]);
    expect(said).toContain(
      'Bien esas tres. ¿Y las que no tienen nombre? `docker images` no las muestra de entrada.',
    );
  });

  it('M8.3 nudge: images done, cache not, after a listing (D221)', () => {
    const CACHE = 'Imágenes, listas. ¿Y los 2 GB de caché?';
    const play = playAll(atM83(), [
      'docker image prune',
      'y',
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
    ]);
    expect(after(play, ['docker system df']).said).toContain(CACHE);
    // …or 30 s after the last removal.
    expect(after(play, [{ wait: 31_000 }]).said).toContain(CACHE);
    // Not when the cache was pruned first (D155).
    const cacheFirst = playAll(atM83(), ['docker builder prune -a', 'y']);
    expect(
      after(cacheFirst, [
        'docker image prune',
        'y',
        'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
        'docker images',
        { wait: 31_000 },
      ]).said,
    ).not.toContain(CACHE);
  });

  it('M8.3 nudge: something left over after the cleanup (D221)', () => {
    const LEFT =
      'Casi. Repasá la regla: de cada imagen, la que corre y las dos anteriores que anduvieron. ¿Sobra alguna?';
    const play = playAll(atM83(), [
      'docker image prune',
      'y',
      'docker rmi lumen-api:9c1d2e0',
      'docker builder prune -a',
      'y',
      'docker images',
    ]);
    expect(after(play, [{ wait: 20_000 }]).said).not.toContain(LEFT);
    expect(after(play, [{ wait: 31_000 }]).said).toContain(LEFT);
  });

  it('the challenge opens on the next command after M8.3’s closing', () => {
    const closed = playAll(reach8(M83), (EXPECTED8[M83] ?? []).slice(0, -1));
    expect(missionId(closed)).toBe(M83);
    const since = closed.state.transcript.length;
    const play = playAll(closed, ['cd /srv/build/lumen/api']);
    expect(missionId(play)).toBe(CHALLENGE8);
    // Nico, Lucía, and the question with the opening (a task-question with its disabled text).
    expect(linesSince(play, since).map((l) => [l.from, l.to])).toEqual([
      ['nico', TEAM],
      ['lucia', TEAM],
      ['lucia', TEAM],
    ]);
    expect(missionId(playAll(closed, [{ wait: 46_000 }]))).toBe(CHALLENGE8);
  });

  it('the challenge’s «jueves pasado»', () => {
    const ready = playAll(reach8(CHALLENGE8), (EXPECTED8[CHALLENGE8] ?? []).slice(0, -1));
    expect(after(ready, [{ answer: ['ch8-rollback', 'any'] }]).said).toEqual([
      'Las nuevas, casi. Pero la `4f2a91c` no usaba el lockfile: reconstruida hoy traería la 2.4.0 de `dbpool-lite`, la que nos rompió todo el jueves pasado. Y en un incidente, el minuto pesa.',
    ]);
  });

  it('the Wiki close and the act’s last lines are said in «Devs» (D221)', () => {
    const before = reach8(WIKI8);
    const play = playAll(before, EXPECTED8[WIKI8] ?? []);
    const lucias = play.state.transcript.filter((e) => e.kind === 'message' && e.from === 'lucia');
    expect(lucias.length).toBeGreaterThan(0);
    const wikiStart = before.state.transcript.findIndex(
      (e) => e.kind === 'message' && e.text.startsWith('Última wiki de la semana'),
    );
    expect(wikiStart).toBeGreaterThanOrEqual(0);
    for (const e of play.state.transcript.slice(wikiStart)) {
      if (e.kind === 'message') expect(e.to, e.text).toBe(TEAM);
    }
  });
});

describe('The Playground after Act 8', () => {
  const actIndex = (id: string) => dockerChapter.acts.findIndex((a) => a.id === id);
  const at = (index: number) =>
    startAct(dockerChapter, { ...createEngine(dockerChapter), transcript: [] }, index);

  it('the third milestone: Act 5’s until Act 8 is done', () => {
    expect(playgroundMilestone(dockerChapter, at(actIndex('act8')))).toBe(5);
    expect(playgroundMilestone(dockerChapter, { ...at(actIndex('act8')), actDone: true })).toBe(8);
    expect(playAt8()).toBe(dockerPlayground8);
    expect(dockerPlayground8.id).toBe(PLAYGROUND8_ID);
  });

  it('D211: the ideas strip names prod’s network `lumen`, and staging’s lumen_default', () => {
    expect(dockerPlayground8.notices).toContain(
      'Ideas para probar: `docker compose down` y `up -d` en staging: ¿qué pasa con el volumen de redis? · `docker run --rm alpine nslookup db` en prod-01, con y sin `--network lumen` (en staging, la red es `lumen_default`) · un backup de staging y `down -v` · `docker system df -v`',
    );
  });

  it('Wednesday 10:00: rotation everywhere, the v2.2 built, the disk at about 45%', () => {
    const w = dockerPlayground8.initialState();
    expect(w.now).toBe(dockerPlayground8.start);
    expect(new Date(w.now).toISOString()).toBe('2025-12-17T10:00:00.000Z');
    expect(rotationEverywhere(w)).toBe(true);
    expect(w.images.flatMap((i) => i.tags)).toContain('lumen-api:3d8f0a6');
    for (const tag of KEEP_SET) expect(w.images.flatMap((i) => i.tags)).toContain(tag);
    expect(orphanOf(w)).toBeUndefined();
    const use = usePercent(w);
    expect(use).toBeGreaterThan(35);
    expect(use).toBeLessThan(55);
  });

  it('both hosts: staging-01’s snapshot, prod’s files and sudo, the last logins', () => {
    expect(stagingFor(PLAYGROUND8_ID)).toBeDefined();
    expect(prodSudoer(PLAYGROUND8_ID)).toBe(true);
    expect(lastLoginOf(PLAYGROUND8_ID)).toBeDefined();
    const { files, dirs, meta } = serverFiles(PLAYGROUND8_ID);
    const fs = createFS(files, dirs, meta);
    expect(readFile(fs, '/srv/lumen/compose.yaml')).toContain("max-file: '3'");
    expect(readFile(fs, '/srv/lumen/compose.yaml')).not.toContain('LOG_LEVEL: debug');
    // The files keep their declared sizes: a disk built from them counts the same bytes.
    expect(hostFileBytes(fs)).toBe(hostFileBytes(playground8Prod().host.fs));
    const act8 = serverFiles('act8');
    expect(hostFileBytes(createFS(act8.files, act8.dirs, act8.meta))).toBe(
      act8World().host?.disk?.files,
    );
    const ws = playground8Workstation();
    expect(machineOf(ws, STAGING)).toBeDefined();
  });

  it('every Manual entry up to Act 8, the Wiki W1–W15 and the whole Map', () => {
    expect(dockerPlayground8.manual).toEqual(MANUAL.filter((e) => e.act <= 8).map((e) => e.id));
    expect(dockerPlayground8.manual).not.toContain('no-limit');
    expect(dockerPlayground8.effects).toEqual(ALL_WIKI_EFFECTS);
    expect(ALL_WIKI_EFFECTS).toContain('wiki.w15');
    expect(ALL_WIKI_EFFECTS).toHaveLength(17);
    for (const layer of ['act8', 'act8-disk', 'act8-logs', 'act8-pins', 'act8-done']) {
      expect(dockerPlayground8.mapLayers).toContain(layer);
    }
  });
});

const playAt8 = () => playgroundAt(8);
