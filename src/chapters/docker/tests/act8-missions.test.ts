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

  it('D211: prod on its network `lumen`, recreated Monday 10:15; staging keeps lumen_default', () => {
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
    for (const name of ['lumen-db', 'lumen-redis', 'lumen-recos', 'lumen-worker', 'lumen-web']) {
      expect(created(name), name).toBe('2025-12-15T10:15');
    }
    expect(created('lumen-migrations')).toBe('2025-12-15T10:17');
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
    ]);
    expect(completed(play, M81)).toBe(true);
  });

  it('alternative: the LogPath and an ls -lh of it', () => {
    let play = playAll(startAct8(), ['ssh prod-01', "docker inspect -f '{{.LogPath}}' lumen-api"]);
    const path = play.output.trim();
    expect(path).toMatch(/^\/var\/lib\/docker\/containers\/[0-9a-f]{64}\/[0-9a-f]{64}-json\.log$/);
    play = playAll(play, [`sudo ls -lh ${path}`, { answer: ['m81-what', 'api-log'] }]);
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
    const ready = playAll(atM83(), (EXPECTED8[M83] ?? []).slice(0, -1));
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
      'Volver sin construir es usar una imagen que ya está en el server.',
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
