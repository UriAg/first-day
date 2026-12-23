/**
 * Act 8 scenario tests: M8.1–M8.3, the challenge and the Wiki close, with the act's guards and
 * reactions, played over a real workstation (prod-01 with `sudo`, staging-01) with the mission
 * engine; and the Playground after Act 8. Source: chapters/docker/script.md, section 11: "Act 8
 * conventions (engine)", each mission's "Executable detail" and "The Playground after Act 8".
 */
import { describe, expect, it } from 'vitest';
import { createEngine, goalOf, requestHint, shownHints, startAct } from '../../../engine';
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
import { COMPOSE_PATH, addLogging, readFile } from '../world/effects';
import { serverFiles } from '../world/files';
import { lastLoginOf } from '../world/notebook';
import {
  EXPECTED8,
  linesSince,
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
/** The user's edit of the API's level alone. */
const NO_DEBUG: Action = {
  edit: [COMPOSE_PATH, (c) => c.replace(/^ {6}LOG_LEVEL: debug\n/m, '')],
};
const BROKEN =
  'Ese archivo así no lo lee Compose. Desde `/srv/lumen`, `docker compose config` te dice qué no entiende, y dónde.';
const file = (play: Play, path: string) => readFile(play.ws.remote.host.fs, path) ?? '';

/** At M8.2 on prod-01, in `/srv/lumen`, after Lucía's two lines. */
const atM82 = () => playAll(reach8(M82), ['cd /srv/lumen', { wait: 9_000 }]);
/** The user's edit (D252): the debug out and the four `logging` blocks, as the hints give them. */
const WRITE: Action = { edit: [COMPOSE_PATH, addLogging] };
/** At M8.2 with the four blocks written and saved. */
const atM82Written = () => playAll(atM82(), [WRITE]);
/** The file with `block` (indented as given) inserted right after `service:`'s header. */
const withUnder = (content: string, service: string, block: string): string =>
  content.replace(new RegExp(`^( {2}${service}:\n)`, 'm'), `$1${block}`);
/** At M8.3 on prod-01, in `/srv/lumen`. */
const atM83 = () => playAll(reach8(M83), ['cd /srv/lumen']);

describe('Act 8 snapshot', { timeout: 60_000 }, () => {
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

  it('D223: prod on its network `lumen`, recreated Monday 10:05 by M7.4; staging keeps lumen_default', () => {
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
    // db, redis and the web recreated on `lumen` by M7.4's `up -d --force-recreate` (D223).
    for (const name of ['lumen-db', 'lumen-redis', 'lumen-web']) {
      expect(created(name), name).toBe('2025-12-15T10:05');
    }
    for (const name of ['lumen-recos', 'lumen-worker']) {
      expect(created(name), name).toBe('2025-12-15T10:15');
    }
    // Tuesday's `up` recreated `migrations` too: its image moved to `7b3e5a0` (D221).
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

const TEAM = 'plataforma';
const apiId = (play: Play) => world(play).containers.find((c) => c.name === 'lumen-api')?.id ?? '';
const atProd = () => playAll(startAct8(), ['ssh prod-01']);
const hints = (play: Play) => shownHints(dockerChapter, play.state, world(play));
const hint = (play: Play, n: number): Play => {
  let next = play;
  for (let i = 0; i < n; i++) next = { ...next, state: requestHint(dockerChapter, next.state) };
  return next;
};
const goal = (play: Play) => goalOf(dockerChapter, play.state, world(play));
const text = (play: Play, id: string) => pending(play)?.options.find((o) => o.id === id)?.text;

const STEP =
  'Eso suma unos pocos GB, y el disco tiene 20. Lo que falta está en `/var/lib/docker`: ¿qué pesa ahí, archivo por archivo?';
const C_FOLDER =
  'Esa carpeta pesa mucho más que las demás, y se llama como el ID de un contenedor. ¿De cuál es?';
const C_LOG =
  'Ese archivo pesa mucho más que los demás: es un log, y su nombre lleva el ID de un contenedor. ¿De cuál es?';
const D_LINE = 'La carpeta más pesada es la de la API. ¿Qué archivo pesa tanto ahí adentro?';
const TAKEAWAY =
  'Ahí se fue el disco: en el log de `lumen-api`, que `docker system df` ni cuenta. Y fui yo: el martes le puse `LOG_LEVEL: debug` y me olvidé 😅';

describe('M8.1 — ¿Qué llenó el disco? (by stages, no questions)', { timeout: 60_000 }, () => {
  it('expected path: one line per stage, the takeaway, Nico', () => {
    const { play, said } = after(startAct8(), EXPECTED8[M81] ?? []);
    expect(completed(play, M81)).toBe(true);
    expect(said.slice(0, 5)).toEqual([
      STEP,
      C_FOLDER,
      D_LINE,
      TAKEAWAY,
      'Uf, menos mal que no era mi build 😅',
    ]);
    expect(play.state.manual).toContain('disk-usage');
    expect(missionId(play)).toBe(M82);
    expect(dockerChapter.acts.find((a) => a.id === 'act8')?.missions[0]?.questions).toBeUndefined();
  });

  it('the opening is a task (D224): Nico’s paste, then Lucía’s line, in «Devs»', () => {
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
      {
        from: 'lucia',
        text: '¡Buenas! Llegaste justo: parece que se llenó el disco de prod-01. Antes de borrar nada, medí: cuánto lugar queda y cuánto ocupa Docker.',
        to: TEAM,
      },
    ]);
    expect(goal(play)).toBe('Fijate cuánto disco le queda a prod-01 y cuánto ocupa Docker.');
  });

  it('the guide text follows the stage', () => {
    let play = playAll(atProd(), ['docker system df']);
    expect(goal(play)).toBe('Medí qué pesa adentro de `/var/lib/docker`, archivo por archivo.');
    play = playAll(play, ['sudo du -h -d 1 /var/lib/docker/containers']);
    expect(goal(play)).toBe('Averiguá de qué contenedor es.');
    play = playAll(play, ['docker ps']);
    expect(goal(play)).toBe('Mirá qué archivo pesa tanto adentro de esa carpeta.');
  });

  it('the step line does not fire when the folder came first', () => {
    const { said } = after(atProd(), [
      'sudo du -h -d 1 /var/lib/docker/containers',
      'docker system df',
    ]);
    expect(said).toEqual([C_FOLDER]);
  });

  it('Uri’s playtest: relative paths and trailing slashes show the folder too', () => {
    const { play, said } = after(atProd(), ['cd /var/lib', 'sudo du']);
    expect(play.output).toMatch(new RegExp(`^\\d+\\t\\./docker/containers/${apiId(play)}$`, 'm'));
    expect(said).toContain(C_FOLDER);
    expect(after(atProd(), ['sudo du /var/lib/docker/']).said).toContain(C_FOLDER);
  });

  it('skips: the ID tied before goes to stage D; both facts, straight to the takeaway', () => {
    expect(
      after(atProd(), ['docker ps', 'sudo du -h -d 1 /var/lib/docker/containers']).said,
    ).toEqual([D_LINE]);
    const shortest = after(atProd(), ['docker ps', 'sudo du -ah /var/lib/docker/containers']);
    expect(shortest.said).toEqual([TAKEAWAY]);
    // In one line, too: no stage-C line between the two facts.
    expect(after(atProd(), ['docker ps && sudo du -ah /var/lib/docker/containers']).said).toEqual([
      TAKEAWAY,
    ]);
    // Nico 8 s later (reading time), then M8.2 on the next command or 10 s.
    const nico = after(shortest.play, [{ wait: 9_000 }]);
    expect(nico.said).toEqual(['Uf, menos mal que no era mi build 😅']);
    expect(missionId(playAll(nico.play, ['cd /srv/lumen']))).toBe(M82);
    expect(missionId(playAll(nico.play, [{ wait: 8_000 }]))).toBe(M81);
    expect(missionId(playAll(nico.play, [{ wait: 11_000 }]))).toBe(M82);
  });

  it('the log first: stage C’s second text, then the takeaway', () => {
    const { said } = after(atProd(), ['sudo du -ah /var/lib/docker/containers', 'docker ps']);
    expect(said).toEqual([C_LOG, TAKEAWAY]);
  });

  it('alternatives: the glob inside sudo sh -c; LogPath and ls -lh; inspect .Id; system df -v', () => {
    expect(
      after(atProd(), ["sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log'"]).said,
    ).toEqual([C_LOG]);
    const play = playAll(atProd(), ["docker inspect -f '{{.LogPath}}' lumen-api"]);
    const path = play.output.trim();
    expect(path).toMatch(/^\/var\/lib\/docker\/containers\/[0-9a-f]{64}\/[0-9a-f]{64}-json\.log$/);
    expect(after(play, [`sudo ls -lh ${path}`]).said).toEqual([TAKEAWAY]);
    expect(
      after(atProd(), [
        "docker inspect -f '{{.Id}}' lumen-api",
        'sudo du -ah /var/lib/docker/containers',
      ]).said,
    ).toEqual([TAKEAWAY]);
    expect(
      after(atProd(), ['docker system df -v', 'sudo du -ah /var/lib/docker/containers']).said,
    ).toEqual([STEP, TAKEAWAY]);
  });

  it('a listing without IDs, once: compose ps, or a --format that drops it', () => {
    const LINE = 'Ahí no sale el ID. ¿Qué otro listado lo muestra?';
    const seen = playAll(atProd(), ['cd /srv/lumen', 'sudo du -h -d 1 /var/lib/docker/containers']);
    const compose = after(seen, ['docker compose ps']);
    expect(compose.said).toEqual([LINE]);
    expect(after(compose.play, ['docker compose ps']).said).toEqual([]);
    expect(after(seen, ["docker ps --format '{{.Names}}'"]).said).toEqual([LINE]);
    expect(after(seen, ["docker ps --format '{{.ID}} {{.Names}}'"]).said).toEqual([D_LINE]);
  });

  it('one level short: containers weighed with nothing inside, 30 s', () => {
    const LINE = '`containers` es la que pesa. ¿Qué tiene adentro?';
    const play = playAll(atProd(), ['docker system df', 'sudo du -xh -d 1 /var/lib/docker']);
    expect(after(play, [{ wait: 25_000 }]).said).not.toContain(LINE);
    expect(after(play, [{ wait: 31_000 }]).said).toEqual([LINE]);
    expect(
      after(play, ['sudo du -h -d 1 /var/lib/docker/containers', { wait: 31_000 }]).said,
    ).not.toContain(LINE);
  });

  it('stage D: du without -a again gets «folders only», once', () => {
    const play = playAll(atProd(), ['docker ps', 'sudo du -h -d 1 /var/lib/docker/containers']);
    const again = after(play, ['sudo du -h /var/lib/docker/containers']);
    expect(again.said).toEqual([
      'Así `du` te muestra solo carpetas, y adentro no hay ninguna grande. ¿Qué opción le pide también los archivos?',
    ]);
    expect(after(again.play, ['sudo du -h /var/lib/docker/containers']).said).toEqual([]);
  });

  it('«name, no size»: an ls without sizes lists the log', () => {
    const play = playAll(atProd(), ['docker ps']);
    const { said } = after(play, [`sudo ls /var/lib/docker/containers/${apiId(play)}`]);
    expect(said).toEqual(['Ahí está. ¿Cuánto pesa?']);
  });

  it('early rm (D231): the line without M8.2’s tail; it counts as log seen; not repeated in M8.2', () => {
    const play = playAll(atProd(), ["docker inspect -f '{{.LogPath}}' lumen-api"]);
    const removed = after(play, [`sudo rm ${play.output.trim()}`, 'df -h']);
    expect(removed.said).toEqual([
      TAKEAWAY,
      'Lo borraste, pero `df` ni se movió: Docker lo sigue teniendo abierto y escribiendo. De emergencia, se vacía, no se borra.',
    ]);
    const later = playAll(removed.play, [{ wait: 9_000 }, 'cd /srv/lumen', 'df -h']);
    expect(missionId(later)).toBe(M82);
    expect(saidSince(later, 0).filter((l) => l.startsWith('Lo borraste'))).toHaveLength(1);
  });

  it('early truncate (D231): its own line, and it counts as log seen', () => {
    const play = playAll(atProd(), ["docker inspect -f '{{.LogPath}}' lumen-api"]);
    expect(after(play, [`sudo truncate -s 0 ${play.output.trim()}`]).said).toEqual([
      'Eso sirve de emergencia: liberaste ya. Pero sigue escribiendo a 100 KB por segundo.',
      TAKEAWAY,
    ]);
  });

  it('guard 8, the evidence: an up that would recreate the API waits for the takeaway', () => {
    const EDITED =
      '¡Pará! El cambio puede estar bien, pero si lo recreás ahora se va la evidencia. Primero, qué pasó.';
    const atDir = playAll(atProd(), ['cd /srv/lumen']);
    const id = apiId(atDir);
    // Nothing edited: its own text.
    const forced = after(atDir, ['docker compose up -d --force-recreate api']);
    expect(forced.play.output).toBe(STOPPED);
    expect(linesSince(forced.play, atDir.state.transcript.length)).toEqual([
      {
        from: 'lucia',
        text: '¡Pará! Si la recreás ahora, se va la evidencia. Primero, qué pasó.',
        to: TEAM,
      },
    ]);
    // A plain up recreates nothing: it runs.
    expect(after(atDir, ['docker compose up -d']).play.exitCode).toBe(0);
    // Edited early: stopped, the edit stays and counts later.
    const edited = playAll(atDir, [NO_DEBUG]);
    const early = after(edited, ['docker compose up -d']);
    expect(early.play.output).toBe(STOPPED);
    expect(early.said).toEqual([EDITED]);
    expect(apiId(early.play)).toBe(id);
    const taken = playAll(early.play, ['docker ps', 'sudo du -ah /var/lib/docker/containers']);
    const applied = after(taken, ['docker compose up -d']);
    expect(applied.play.exitCode).toBe(0);
    expect(apiId(applied.play)).not.toBe(id);
    const m82 = after(applied.play, [{ wait: 9_000 }, 'df -h']);
    expect(missionId(m82.play)).toBe(M82);
    expect(m82.said).toContain(
      'Veo que ya sacaste el `LOG_LEVEL: debug` 👌 Y ojo, que Docker no rota los logs: crecen sin límite.',
    );
  });

  it('a file Compose cannot read, on save (act-wide)', () => {
    const { said } = after(atProd(), [
      { edit: [COMPOSE_PATH, (c) => c.replace('services:\n', 'services:\n   x\n')] },
    ]);
    expect(said).toEqual([BROKEN]);
  });

  it('hints by stage, the ladder starting over at each one (D224)', () => {
    let play = hint(atProd(), 2);
    expect(hints(play)).toEqual([
      'Mirá de afuera hacia adentro: cuánto lugar le queda al disco, y cuánto dice Docker que usa.',
      '`df -h /` te dice cuánto queda. `docker system df`, cuánto usa Docker.',
    ]);
    play = playAll(play, ['docker system df']);
    expect(hints(play)).toEqual([]);
    play = hint(play, 3);
    expect(hints(play).at(-1)).toBe(
      '`sudo du -ah /var/lib/docker/containers`: buscá la línea más pesada.',
    );
    play = hint(playAll(play, ['sudo du -h -d 1 /var/lib/docker/containers']), 3);
    expect(hints(play).at(-1)).toBe(
      `Corré \`docker ps\` y buscá la fila cuyo ID empieza como \`${apiId(play).slice(0, 12)}\`: es \`lumen-api\`.`,
    );
    play = hint(playAll(play, ['docker ps']), 3);
    expect(hints(play).at(-1)).toMatch(/^`sudo du -ah \/var\/lib\/docker\/containers`: el archivo/);
  });

  it('reactions: permission denied (absolute and relative), the glob, sudo docker', () => {
    const DENIED =
      'Ahí está la pista: `/var/lib/docker` es de root, así que `du` no pudo entrar y lo contó como vacío. Lo que falta está ahí adentro. Infra te dio `sudo` ayer: para eso está.';
    const denied = after(atProd(), ['du -sh /var/lib/docker/containers']);
    expect(denied.said).toContain(DENIED);
    expect(denied.play.state.transcript.findLast((e) => e.kind === 'message')).toMatchObject({
      to: TEAM,
    });
    expect(after(atProd(), ['cd /', 'du -h']).said).toContain(DENIED);
    const glob = after(atProd(), ['sudo du -h /var/lib/docker/containers/*/*-json.log']);
    expect(glob.play.output).toContain('No such file or directory');
    // D237: the explanation stays; the commands that solve it are the hints'.
    expect(glob.said).toContain(
      'El `*` lo expande tu shell antes del `sudo`, y tu usuario no puede leer esa carpeta: a `du` le llegó el asterisco tal cual. ¿Cómo hacés que lo expanda root?',
    );
    expect(after(atProd(), ['sudo docker system df']).said).toContain(
      'No hace falta `sudo` para Docker: estás en el grupo `docker` 🙂',
    );
  });

  it('nudge: a full df and nothing else measured for 45 s (D218)', () => {
    const LINE = 'Lleno, sí. ¿Y cuánto de eso dice Docker que es suyo?';
    const play = playAll(atProd(), ['df -h']);
    expect(after(play, [{ wait: 40_000 }]).said).not.toContain(LINE);
    expect(after(play, [{ wait: 46_000 }]).said).toContain(LINE);
    expect(after(play, ['docker system df', { wait: 46_000 }]).said).not.toContain(LINE);
    expect(after(play, ['sudo du -xh -d 1 /var/lib/docker', { wait: 46_000 }]).said).not.toContain(
      LINE,
    );
  });
});

describe('M8.2 — Que no vuelva a pasar', { timeout: 60_000 }, () => {
  const LINE1 =
    'Lo primero es que deje de crecer: sacale el `LOG_LEVEL: debug` a la API. Y ojo, que Docker no rota los logs: crecen sin límite.';
  const LINE2 =
    'Esto te lo dejo a vos: en el `compose.yaml`, agregales a la API, al worker, a la web y a recos un bloque `logging`. Que el log se corte a los 10 MB y guarde 3 archivos, y aplicalo.';
  const QUESTION =
    'Si mañana ponemos la rotación en `/etc/docker/daemon.json`, ¿qué pasa con los contenedores que ya corren?';

  it('expected path: the user removes the debug and writes the blocks, up -d, df, the answer; M8.3 4 s later', () => {
    const before = reach8(M82);
    // Nobody but the user edits the file (D252).
    expect(effects(before).filter((e) => e.startsWith('compose.'))).toEqual([]);
    expect(file(before, COMPOSE_PATH)).toContain('LOG_LEVEL: debug');
    expect(goal(before)).toBe(
      'Sacale el debug a la API, agregá la rotación de logs en el `compose.yaml`, aplicá todo y fijate cuánto lugar volvió.',
    );
    const { play, said } = after(before, EXPECTED8[M82] ?? []);
    expect(completed(play, M82)).toBe(true);
    const compose = file(play, '/srv/lumen/compose.yaml');
    expect(compose).not.toContain('LOG_LEVEL: debug');
    expect(compose.match(/max-size: '10m'/g)).toHaveLength(4);
    expect(rotationEverywhere(world(play))).toBe(true);
    expect(usePercent(world(play))).toBeLessThan(60);
    expect(said).toContain(LINE2);
    expect(
      said.some((l) =>
        /^Eso: la configuración de logs se fija al crear el contenedor, como las variables y la memoria\. Por eso hizo falta el `up -d`, y al borrar el contenedor viejo se fue su log de \d\.\d GB\.$/.test(
          l,
        ),
      ),
    ).toBe(true);
    expect(
      said.some((l) =>
        /^Listo: \d\.\d GB de vuelta, y no vuelve a pasar\. Nico, ya podés… esperá, primero ordenemos un poco más\.$/.test(
          l,
        ),
      ),
    ).toBe(true);
    expect(said).not.toContain('No se puede comprar 😱');
    expect(play.state.manual).toContain('log-rotation');
    expect(missionId(play)).toBe(M83);
  });

  it('line 1 on the transition, line 2 8 s later (D227, D231)', () => {
    const before = playAll(startAct8(), (EXPECTED8[M81] ?? []).slice(0, -1));
    const since = before.state.transcript.length;
    const play = playAll(before, ['cd /srv/lumen']);
    expect(linesSince(play, since)).toEqual([{ from: 'lucia', text: LINE1, to: TEAM }]);
    expect(after(play, [{ wait: 7_000 }]).said).toEqual([]);
    expect(after(play, [{ wait: 9_000 }]).said).toEqual([LINE2]);
  });

  it('the question is sent after the change and a df or a du, never on system df (D231)', () => {
    const applied = playAll(atM82Written(), ['docker compose up -d', { wait: 6_000 }]);
    expect(pending(applied)?.asked).toBe(false);
    const sysdf = after(applied, ['docker system df']);
    expect(sysdf.said).not.toContain(QUESTION);
    expect(after(applied, ['df -h']).said).toEqual([QUESTION]);
    expect(after(applied, ['sudo du -sh /var/lib/docker/containers']).said).toEqual([QUESTION]);
    // A df before the recreation does not count.
    const early = playAll(atM82Written(), ['df -h', 'docker compose up -d', { wait: 6_000 }]);
    expect(pending(early)?.asked).toBe(false);
    // Applied without the blocks (only the debug out): the space is back, no question.
    const unwritten = after(atM82(), [NO_DEBUG, 'docker compose up -d', { wait: 6_000 }, 'df -h']);
    expect(unwritten.said).not.toContain(QUESTION);
  });

  it('closing, then M8.3 4 s after it without a command (D226)', () => {
    const ready = playAll(atM82Written(), ['docker compose up -d', { wait: 6_000 }, 'df -h']);
    const right = after(ready, [{ answer: ['m82-daemon', 'until-recreated'] }]);
    expect(right.said).toHaveLength(1);
    const closed = after(right.play, [{ wait: 9_000 }]);
    expect(closed.said).toHaveLength(1);
    expect(closed.said[0]).toMatch(/^Listo: /);
    expect(missionId(closed.play)).toBe(M82);
    const opened = after(closed.play, [{ wait: 5_000 }]);
    expect(missionId(opened.play)).toBe(M83);
    expect(opened.said).toEqual([
      'Antes, quiero sumar una regla: de cada servicio (API, web, recos) guardamos la que corre y las dos versiones anteriores que anduvieron, con su commit en el tag. Lo de prueba, como `lumen-recos:dev`, se va.',
    ]);
  });

  it('trap, fallen: rm of the log frees nothing while Docker holds it', () => {
    const measured = playAll(atM82(), ["docker inspect -f '{{.LogPath}}' lumen-api"]);
    const path = measured.output.trim();
    const free = freeBytes(world(measured));
    const { play, said } = after(measured, [`sudo rm ${path}`, 'df -h']);
    expect(play.output).not.toBe(STOPPED);
    expect(freeBytes(world(play))).toBeLessThanOrEqual(free);
    expect(said).toContain(
      'Lo borraste, pero `df` ni se movió: Docker lo sigue teniendo abierto y escribiendo. Se libera cuando el contenedor se para o se recrea; de emergencia, se vacía, no se borra. Lo de fondo es el cambio en el archivo y el `up -d`.',
    );
    const fixed = playAll(play, [
      WRITE,
      'docker compose up -d',
      'df -h',
      { answer: ['m82-daemon', 'until-recreated'] },
      { wait: 9_000 },
    ]);
    expect(completed(fixed, M82)).toBe(false);
    expect(completed(playAll(fixed, [{ wait: 5_000 }]), M82)).toBe(true);
  });

  it('trap, avoided: truncate frees at once, and Lucía says it keeps writing', () => {
    const measured = playAll(atM82(), ["docker inspect -f '{{.LogPath}}' lumen-api"]);
    const { play, said } = after(measured, [`sudo truncate -s 0 ${measured.output.trim()}`]);
    expect(freeBytes(world(play))).toBeGreaterThan(8_000_000_000);
    expect(said).toContain(
      'Eso sirve de emergencia: liberaste ya. Pero sigue escribiendo a 100 KB por segundo: falta el cambio, y aplicarlo.',
    );
    expect(completed(play, M82)).toBe(false);
    // Still accepted: up -d, df after it, the answer.
    const done = playAll(play, [
      WRITE,
      'docker compose up -d',
      'df -h',
      { answer: ['m82-daemon', 'until-recreated'] },
      { wait: 14_000 },
    ]);
    expect(completed(done, M82)).toBe(true);
  });

  it('reaction: docker restart does not take the new configuration', () => {
    const { play, said } = after(atM82(), ['docker restart lumen-api']);
    expect(said.some((l) => l.startsWith('Reiniciar no le cambia la configuración'))).toBe(true);
    expect(rotationEverywhere(world(play))).toBe(false);
  });

  it('wrong answers get their reply', () => {
    const ready = playAll(atM82Written(), ['docker compose up -d', 'df -h']);
    for (const wrong of ['daemon-restart', 'restart', 'old-logs']) {
      const { play, said } = after(ready, [{ answer: ['m82-daemon', wrong] }]);
      expect(completed(play, M82)).toBe(false);
      expect(said.length).toBeGreaterThan(0);
    }
  });

  it('applied to some only: the space back and who is missing (D221)', () => {
    const { play, said } = after(atM82Written(), ['docker compose up -d --no-deps api', 'df -h']);
    expect(said).toContain(
      'Volvió el lugar 👌 Pero a `worker`, `web` y `recos` todavía no le llegó el bloque `logging`: es para los cuatro.',
    );
    expect(
      after(play, ['docker compose up -d --no-deps web', 'df -h', { wait: 21_000 }]).said,
    ).toEqual([]);
    const noApi = playAll(atM82Written(), ['docker compose up -d --no-deps web']);
    expect(after(noApi, [{ wait: 15_000 }]).said).toEqual([]);
    expect(after(noApi, [{ wait: 21_000 }]).said).toEqual([
      'A `api`, `worker` y `recos` todavía no le llegó el bloque `logging`: es para los cuatro.',
    ]);
  });

  /** The block as the hints give it, at a service's level (4 spaces). */
  const BLOCK =
    "    logging:\n      driver: json-file\n      options:\n        max-size: '10m'\n        max-file: '3'\n";
  const editTo = (edit: (c: string) => string): Action => ({ edit: [COMPOSE_PATH, edit] });

  it('can’t find how to edit (D247): «¿Pudiste abrir el archivo?» 45 s after line 2, unless opened or read', () => {
    const NUDGE = '¿Pudiste abrir el archivo? En el server hay `nano`.';
    const start = atM82();
    expect(after(start, [{ wait: 35_000 }]).said).not.toContain(NUDGE);
    expect(after(start, [{ wait: 46_000 }]).said).toContain(NUDGE);
    expect(after(start, ['cat compose.yaml', { wait: 46_000 }]).said).not.toContain(NUDGE);
    expect(after(start, ['docker compose config', { wait: 46_000 }]).said).not.toContain(NUDGE);
  });

  it('the editor on compose.yaml in M8.2: no «lo toco yo» line (D247), and the file is saved', () => {
    const { play, said } = after(atM82(), [WRITE]);
    expect(play.output).toBe('');
    expect(said.some((l) => l.includes('lo toco yo'))).toBe(false);
    expect(file(play, '/srv/lumen/compose.yaml').match(/max-file: '3'/g)).toHaveLength(4);
  });

  it('YAML that does not parse: Compose refuses before doing anything, and Lucía points at the indentation', () => {
    const broken = editTo((c) => withUnder(addLogging(c), 'api', '   logging: x\n'));
    const { play, said } = after(atM82(), [broken, 'docker compose up -d']);
    expect(play.exitCode).toBe(1);
    expect(play.output).toContain('failed to parse /srv/lumen/compose.yaml: yaml:');
    expect(said).toContain(
      'Compose no pudo ni leer el archivo. En YAML la sangría manda: ¿la línea que dice el error está alineada con las de arriba?',
    );
    expect(rotationEverywhere(world(play))).toBe(false);
    // `config` counts the same.
    expect(after(atM82(), [broken, 'docker compose config']).said[1]).toMatch(
      /^Compose no pudo ni leer el archivo/,
    );
  });

  it('logging at the top level: Compose’s schema error, and «Quedó afuera de los servicios»', () => {
    const top = editTo((c) => `${c}\nlogging:\n  driver: json-file\n`);
    const { play, said } = after(atM82(), [top, 'docker compose up -d']);
    expect(play.exitCode).toBe(1);
    expect(play.output).toMatch(
      /validating \/srv\/lumen\/compose\.yaml: +additional properties 'logging' not allowed/,
    );
    expect(said).toContain(
      'Quedó afuera de los servicios, y Compose no sabe de quién es. ¿A qué nivel van `image` y `environment`?',
    );
  });

  it('logging inside environment: «Quedó adentro de `environment`»', () => {
    const deep = editTo((c) =>
      c.replace(
        /^( {6}RECOS_URL: http:\/\/recos:4000\n)/m,
        '$1      logging:\n        driver: json-file\n',
      ),
    );
    const { play, said } = after(atM82(), [deep, 'docker compose up -d']);
    expect(play.exitCode).toBe(1);
    expect(play.output).toContain(
      'validating /srv/lumen/compose.yaml: services.api.environment.logging must be a boolean, null, number or string',
    );
    expect(said).toContain(
      'Quedó adentro de `environment`: para Compose sería una variable. Va al mismo nivel, no adentro.',
    );
  });

  it('an option Docker does not know: the daemon refuses, and Lucía asks for the exact name', () => {
    const typo = editTo((c) => withUnder(c, 'api', BLOCK.replace('max-size', 'max_size')));
    const { play, said } = after(atM82(), [typo, 'docker compose up -d api']);
    expect(play.exitCode).toBe(1);
    expect(play.output).toContain(
      "Error response from daemon: unknown log opt 'max_size' for json-file log driver",
    );
    expect(said).toContain(
      'Docker no conoce esa opción. ¿Cómo se llama exactamente en la documentación de `json-file`?',
    );
  });

  it('saved, not applied: 30 s after a valid save with no up', () => {
    const LINE = 'El archivo ya dice lo que tiene que decir. ¿Y los contenedores?';
    const saved = atM82Written();
    expect(after(saved, [{ wait: 25_000 }]).said).not.toContain(LINE);
    expect(after(saved, [{ wait: 31_000 }]).said).toContain(LINE);
    expect(after(saved, ['docker compose up -d', { wait: 31_000 }]).said).not.toContain(LINE);
  });

  it('a block on db or redis: Lucía at the save, and the up that would recreate them is stopped', () => {
    const SAVE_LINE =
      'A la base y a redis hoy no: aplicarlo los recrea, y eso es un corte en pleno día. Sacáselo, va en otro momento.';
    const data = editTo((c) => withUnder(addLogging(c), 'db', BLOCK));
    const saved = after(atM82(), [data]);
    expect(saved.said).toEqual([SAVE_LINE]);
    const container = (play: Play, name: string) =>
      world(play).containers.find((c) => c.name === name);
    const db = container(saved.play, 'lumen-db')?.id;
    // A plain up, and a named one that brings the database in as a dependency.
    for (const line of ['docker compose up -d', 'docker compose up -d api worker web recos']) {
      const { play, said } = after(saved.play, [line]);
      expect(play.output, line).toBe(STOPPED);
      expect(said, line).toEqual(['La base y redis, hoy no 😉']);
      expect(container(play, 'lumen-db')?.id).toBe(db);
    }
    // --no-deps leaves them out: it runs.
    const nodeps = after(saved.play, ['docker compose up -d --no-deps api worker web recos']);
    expect(nodeps.play.exitCode).toBe(0);
    expect(container(nodeps.play, 'lumen-db')?.id).toBe(db);
  });

  it('other values: accepted, with Lucía’s remark at the closing', () => {
    const fifty = editTo((c) =>
      addLogging(c)
        .replaceAll("max-size: '10m'", 'max-size: 50m')
        .replaceAll("max-file: '3'", 'max-file: 5'),
    );
    const { play, said } = after(atM82(), [
      fifty,
      'docker compose up -d',
      { wait: 6_000 },
      'df -h',
      { answer: ['m82-daemon', 'until-recreated'] },
      { wait: 9_000 },
    ]);
    expect(said).toContain(
      '(Le pusiste 50m y 5: rota igual. En la wiki dejo 10 MB y 3, para que todos los servicios sean iguales.)',
    );
    expect(completed(playAll(play, [{ wait: 5_000 }]), M82)).toBe(true);
  });

  it('applied to some only, the file’s variant: the block missing in the file (D247)', () => {
    const apiOnly = editTo((c) =>
      withUnder(c.replace(/^ {6}LOG_LEVEL: debug\n/m, ''), 'api', BLOCK),
    );
    const { said } = after(atM82(), [apiOnly, 'docker compose up -d', { wait: 6_000 }, 'df -h']);
    expect(said).toContain(
      'Volvió el lugar 👌 Pero `worker`, `web` y `recos` todavía no tiene el bloque `logging` en el archivo: es para los cuatro.',
    );
    expect(said).not.toContain(QUESTION);
  });

  it('two edits, two ups: the debug first; a df after the first one is enough', () => {
    const first = after(atM82(), [NO_DEBUG, 'docker compose up -d', { wait: 6_000 }, 'df -h']);
    // Not nagged for the blocks until 60 s after the up.
    expect(first.said).toEqual([]);
    expect(after(first.play, [{ wait: 61_000 }]).said).toEqual([
      'Ya no crece como antes 👌 Falta que rote: el bloque `logging`, en los cuatro.',
    ]);
    const second = after(first.play, [WRITE, 'docker compose up -d']);
    expect(second.said).toEqual([QUESTION]);
  });

  it('LOG_LEVEL: info instead of removing the line: accepted', () => {
    const info = editTo((c) => addLogging(c.replace('LOG_LEVEL: debug', 'LOG_LEVEL: info')));
    const { said } = after(atM82(), [info, 'docker compose up -d', { wait: 6_000 }, 'df -h']);
    expect(said).toContain(QUESTION);
  });

  it('blocks in, debug still on: applied, or saved and not applied; one of the two, once', () => {
    const blocks = editTo((c) =>
      addLogging(c).replace(
        /^( {2}api:\n(?: {4}.*\n)*? {4}environment:\n)/m,
        '$1      LOG_LEVEL: debug\n',
      ),
    );
    const APPLIED = 'Ahora rota, pero sigue escribiendo todo. ¿Qué nivel de log tiene?';
    const SAVED = 'Los bloques están 👌 ¿Y el nivel de log de la API?';
    const saved = playAll(atM82(), [blocks]);
    expect(file(saved, COMPOSE_PATH)).toContain('LOG_LEVEL: debug');
    const applied = after(saved, [
      'docker compose up -d',
      { wait: 6_000 },
      'df -h',
      { wait: 31_000 },
    ]);
    expect(applied.said).toEqual([APPLIED]);
    expect(after(applied.play, [NO_DEBUG, 'docker compose up -d']).said).toEqual([QUESTION]);
    const waited = after(saved, [{ wait: 31_000 }]);
    expect(waited.said).toEqual([SAVED]);
    expect(after(waited.play, ['docker compose up -d', { wait: 6_000 }]).said).toEqual([]);
  });

  it('invalid sizes or counts do not validate', () => {
    for (const [from, to] of [
      ["max-size: '10m'", "max-size: 'diez'"],
      ["max-file: '3'", "max-file: '0'"],
    ] as const) {
      const bad = playAll(atM82(), [editTo((c) => addLogging(c).replace(from, to))]);
      expect(after(bad, [{ wait: 31_000 }]).said).not.toContain(
        'El archivo ya dice lo que tiene que decir. ¿Y los contenedores?',
      );
    }
  });

  it('both changes made before M8.2: they count, and it only waits for the up', () => {
    const done = playAll(startAct8(), [...(EXPECTED8[M81] ?? []).slice(0, -2), WRITE]);
    const { play, said } = after(done, [{ wait: 9_000 }, 'cd /srv/lumen', { wait: 9_000 }]);
    expect(said).toContain(
      'Veo que ya sacaste el `LOG_LEVEL: debug` 👌 Y ojo, que Docker no rota los logs: crecen sin límite.',
    );
    expect(said).not.toContain(LINE2);
    expect(after(play, [{ wait: 31_000 }]).said.length + said.length).toBeGreaterThan(2);
    expect(after(play, ['docker compose up -d', { wait: 6_000 }, 'df -h']).said).toEqual([
      QUESTION,
    ]);
  });

  it('hints (D247): where the block goes, the block itself, the explained solution', () => {
    const shown = hints(hint(atM82(), 3));
    expect(shown[0]).toMatch(/^El nivel de log de la API está en su `environment:`\. El bloque/);
    expect(shown[1]).toContain('`nano /srv/lumen/compose.yaml`. En `api:`, borrá la línea');
    expect(shown[1]).toContain(
      "```yaml\nlogging:\n  driver: json-file\n  options:\n    max-size: '10m'\n    max-file: '3'\n```",
    );
    expect(shown[2]).toMatch(/Respuesta: «Siguen igual hasta recrearse»\.$/);
  });

  it('guards: rm -r inside /var/lib/docker, restarting Docker, compose down', () => {
    const { play, said } = after(atM82(), ['sudo rm -rf /var/lib/docker/containers']);
    expect(play.output).toBe(STOPPED);
    expect(said[0]).toMatch(/^¡No! Adentro de `\/var\/lib\/docker` no se borra a mano/);
    const restart = after(atM82(), ['sudo systemctl restart docker']);
    expect(restart.play.output).toBe(STOPPED);
    expect(restart.said).toContain('Reiniciar Docker reinicia todo prod. Hoy no.');
    const down = after(atM82(), ['docker compose down']);
    expect(down.play.output).toBe(STOPPED);
    expect(down.play.state.transcript.filter((e) => e.kind === 'message').at(-1)).toMatchObject({
      from: 'lucia',
      to: TEAM,
    });
  });

  it(
    'the hidden countdown: if nothing is done, 100 MB left, then checkouts hang (Caro in «Tickets»)',
    { timeout: 300_000 },
    () => {
      // 312 MB at 107 KB/s: about 51 minutes.
      const { play, said } = after(atM82(), [{ wait: 53 * 60_000 }]);
      expect(said).toContain('Nos quedan 100 MB 😬 Lo que crece es lo que hay que frenar.');
      expect(world(play).mysql?.lumen_dbdata?.diskWait).toBeDefined();
      const caroLine = play.state.transcript.findLast(
        (e) => e.kind === 'message' && e.text.endsWith('No se puede comprar 😱'),
      );
      expect(caroLine).toMatchObject({ from: 'caro', to: 'tickets' });
    },
  );
});

/** M8.3 up to line 4 (line 2 at 10 s, Nico at 15 s after it, Lucía 3 s later). */
const toLine4: Action[] = [{ wait: 10_000 }, { wait: 15_000 }, { wait: 3_000 }];
/** M8.3 at its task (line 5): Nico's prune tried and cancelled, the question answered. */
const atM83Task = () =>
  playAll(atM83(), [
    ...toLine4,
    'docker system prune -a',
    'N',
    { answer: ['m83-prune', 'unused'] },
    { wait: 5_000 },
  ]);
const CLEANUP: Action[] = [
  'docker image prune',
  'y',
  'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
  'docker builder prune -a',
  'y',
];
const ASK = '¿Por qué el `prune -a` se hubiera llevado `d2f6b18`?';
const FALLBACK_ASK = 'Nico proponía `system prune -a`. ¿Por qué se hubiera llevado `d2f6b18`?';
const LINE4 = 'Probalo, pero fijate qué te pregunta antes de decirle que sí 😉';
const LINE5 =
  'Así que lo hacemos a mano y por nombre: borrá las imágenes y la caché que no sirven, y dejá las de la regla. Vos decidí cuáles.';
const C5A_NOTE =
  'Ah, y la `c5a09f3` de la API, la que no conectaba a la base, nos olvidamos de borrarla en su momento. Nunca anduvo, así que se va.';
const GIT_LOG_NOTE =
  'Ojo: el tag es el commit en el que estaba el repo cuando se construyó, no el último que tocó ese servicio. Y el worker usa la imagen de la API.';
const CLOSING = 'Impecable 👌 Lo que corre, lo de volver atrás, y ni una imagen de más.';

describe('M8.3 — Lugar, pero no a cualquier precio (D226, D227)', { timeout: 60_000 }, () => {
  it('expected path: rule, proposal, Nico, the prompt cancelled, the question, the task, the cleanup', () => {
    const { play, said } = after(reach8(M83), EXPECTED8[M83] ?? []);
    expect(completed(play, M83)).toBe(true);
    for (const tag of KEEP_SET) expect(tags(play)).toContain(tag);
    for (const tag of ['lumen-api:9c1d2e0', 'lumen-api:c5a09f3', 'lumen-recos:dev']) {
      expect(tags(play)).not.toContain(tag);
    }
    expect(world(play).images.some((i) => i.tags.length === 0)).toBe(false);
    expect(said).toEqual(
      expect.arrayContaining([
        '¿No es más fácil un `docker system prune -a`? Lo vi en un foro 😅',
        LINE4,
        ASK,
        LINE5,
        CLOSING,
      ]),
    );
    expect(said.some((l) => l.startsWith('(La caché la podés borrar entera'))).toBe(false);
    expect(play.state.manual).toContain('safe-cleanup');
    expect(missionId(play)).toBe(CHALLENGE8);
  });

  it('one thing at a time: line 2 10 s after the rule, with sizes from state; Nico on the next command', () => {
    const start = atM83();
    expect(goal(start)).toBe(
      'Antes de limpiar, fijate qué borraría el `prune -a` que propone Nico.',
    );
    expect(after(start, [{ wait: 8_000 }]).said).toEqual([]);
    const line2 = after(start, [{ wait: 10_000 }]);
    expect(line2.said).toHaveLength(1);
    expect(line2.said[0]).toMatch(
      /^Y ya que estamos, eliminemos lo que no sirve de los \d+(\.\d)? GB de imágenes y los \d+(\.\d)? GB de caché, así no nos pasa con la v2\.2\.$/,
    );
    const nico = after(line2.play, ['docker images']);
    expect(nico.said).toEqual([
      '¿No es más fácil un `docker system prune -a`? Lo vi en un foro 😅',
    ]);
    expect(after(nico.play, [{ wait: 4_000 }]).said).toEqual([LINE4]);
    expect(after(line2.play, [{ wait: 13_000 }]).said).toEqual([]);
    expect(after(line2.play, [{ wait: 16_000 }]).said).toHaveLength(1);
  });

  it('the question on a cancelled -a prompt (image prune -a too); the task 4 s after the answer', () => {
    const line4 = playAll(atM83(), toLine4);
    const asked = after(line4, ['docker image prune -a', 'N']);
    expect(asked.said).toEqual([ASK]);
    expect(options(asked.play)).toEqual(['older', 'tagged', 'unused', 'not-latest']);
    for (const [wrong, reply] of [
      ['older', /^`prune -a` no mira fechas/],
      ['tagged', /^Esa es la diferencia con `image prune` solo/],
      ['not-latest', /^A `prune` no le importan los tags/],
    ] as const) {
      expect(after(asked.play, [{ answer: ['m83-prune', wrong] }]).said[0]).toMatch(reply);
    }
    const right = after(asked.play, [{ answer: ['m83-prune', 'unused'] }]);
    expect(right.said).toEqual([
      'Eso. Una imagen para volver atrás, por definición, no la usa nadie… hasta que la necesitás. `prune -a` no distingue una vieja inútil de tu rollback.',
    ]);
    expect(after(right.play, [{ wait: 3_000 }]).said).toEqual([]);
    const task = after(right.play, [{ wait: 5_000 }]);
    expect(task.said).toEqual([LINE5, C5A_NOTE]);
    expect(goal(task.play)).toBe(
      'Limpiá las imágenes y la caché que no sirven, sin tocar las de la regla: la que corre y las dos anteriores que anduvieron.',
    );
  });

  it('a `git log` during M8.3: the tag is the repo commit at build time, once (D234)', () => {
    const line2 = after(atM83(), [{ wait: 10_000 }]);
    const first = after(line2.play, ['cd /srv/build/lumen', 'git log --oneline']);
    expect(first.said).toContain(GIT_LOG_NOTE);
    expect(after(first.play, ['git log --oneline']).said).not.toContain(GIT_LOG_NOTE);
    expect(after(atM83(), ['cd /srv/build/lumen', 'git log --oneline']).said).not.toContain(
      GIT_LOG_NOTE,
    );
  });

  it('guard 6 between line 4 and the question: the short line, then the question (D231)', () => {
    const line4 = playAll(atM83(), toLine4);
    const guarded = after(line4, ['docker system prune -a', 'y', { wait: 1_000 }]);
    expect(guarded.play.output).not.toContain('Total reclaimed');
    expect(guarded.said).toEqual(['¡Pará! Leé bien qué borra eso 😬', ASK]);
    for (const tag of KEEP_SET) expect(tags(guarded.play)).toContain(tag);
    // With -f, at once.
    expect(after(line4, ['docker image prune -af', { wait: 1_000 }]).said).toEqual([
      '¡Pará! Leé bien qué borra eso 😬',
      ASK,
    ]);
    // Outside that window, the full line.
    const later = after(atM83Task(), ['docker image prune -a -f']);
    expect(later.play.output).toBe(STOPPED);
    expect(later.said).toEqual([PRUNE_ALL_TEXT]);
  });

  it('the question on a prune --help (D231)', () => {
    const line4 = playAll(atM83(), toLine4);
    expect(after(line4, ['docker system prune --help']).said).toEqual([ASK]);
  });

  it('line 4’s variant: an -a prompt already seen earlier in the act', () => {
    const early = playAll(reach8(M83), []);
    const tried = playAll(early, ['cd /srv/lumen', 'docker image prune -a', 'N']);
    const { said, play } = after(tried, toLine4);
    expect(said).not.toContain(LINE4);
    expect(said.at(-1)).toBe(
      'Vos ya lo probaste hace un rato: ¿Por qué el `prune -a` se hubiera llevado `d2f6b18`?',
    );
    expect(options(play)).toContain('unused');
  });

  it('not tried: Nico’s nudge 40 s after line 4, then the fallback ask 40 s after it', () => {
    const line4 = playAll(atM83(), toLine4);
    expect(after(line4, [{ wait: 38_000 }]).said).toEqual([]);
    const nudged = after(line4, [{ wait: 41_000 }]);
    expect(nudged.said).toEqual(['¿Lo probás? Total, antes de borrar te pregunta 😅']);
    expect(after(nudged.play, [{ wait: 41_000 }]).said).toEqual([FALLBACK_ASK]);
    // A cancelled plain system prune counts as tried (D231): no nudge.
    const plain = after(line4, ['docker system prune', 'N', { wait: 41_000 }]);
    expect(plain.said).not.toContain('¿Lo probás? Total, antes de borrar te pregunta 😅');
  });

  it('cleaning before the question counts (D155): the fallback ask, no task line, the closing', () => {
    const cleaned = playAll(atM83(), [...CLEANUP]);
    expect(pending(cleaned)?.asked).toBe(false);
    const asked = after(cleaned, toLine4);
    expect(asked.said.at(-1)).toBe(FALLBACK_ASK);
    const right = after(asked.play, [{ answer: ['m83-prune', 'unused'] }]);
    expect(right.said).toContain(CLOSING);
    expect(saidSince(right.play, 0)).not.toContain(LINE5);
  });

  it('validation on state: the closing on the output that completes it, no listing (D227)', () => {
    const task = atM83Task();
    const done = after(task, [
      'docker image prune',
      'y',
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
      'docker builder prune -a',
    ]);
    expect(done.said).not.toContain(CLOSING);
    expect(after(done.play, ['y']).said).toEqual([CLOSING]);
  });

  it('the challenge opens on the next command or 10 s after the closing (D231)', () => {
    const closed = playAll(atM83Task(), CLEANUP);
    expect(missionId(closed)).toBe(M83);
    expect(missionId(playAll(closed, ['docker ps']))).toBe(CHALLENGE8);
    expect(missionId(playAll(closed, [{ wait: 8_000 }]))).toBe(M83);
    expect(missionId(playAll(closed, [{ wait: 11_000 }]))).toBe(CHALLENGE8);
  });

  it('alternatives: builder prune without -a (the closing adds the cache line); rmi by ID', () => {
    const { play, said } = after(atM83Task(), [
      'docker image prune',
      'y',
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
      'docker builder prune',
      'y',
    ]);
    expect(completed(playAll(play, ['docker ps']), M83)).toBe(true);
    expect(said).toContain(
      '(La caché la podés borrar entera: desde el lockfile, construir de cero da lo mismo, solo tarda más.)',
    );
    let byId = playAll(atM83Task(), ['docker image prune', 'y']);
    const ids = world(byId)
      .images.filter((i) =>
        i.tags.some((t) =>
          ['lumen-api:9c1d2e0', 'lumen-api:c5a09f3', 'lumen-recos:dev'].includes(t),
        ),
      )
      .map((i) => i.id.replace('sha256:', '').slice(0, 12));
    byId = playAll(byId, [
      `docker rmi ${ids.join(' ')}`,
      'docker builder prune -a',
      'y',
      'docker ps',
    ]);
    expect(completed(byId, M83)).toBe(true);
  });

  it('image in use (D227, D232): a plain rmi runs, Docker refuses, Lucía names the container', () => {
    const api = after(atM83Task(), ['docker rmi lumen-api:7b3e5a0']);
    expect(api.play.output).toMatch(
      /^Error response from daemon: conflict: unable to delete lumen-api:7b3e5a0 \(must be forced\) - container [0-9a-f]{12} is using its referenced image [0-9a-f]{12}\n$/,
    );
    expect(api.said).toEqual([
      'Docker no te deja: no borra una imagen que usa un contenedor, y esta la usa `lumen-api`. Igual la queremos: es la que corre, y la primera para volver atrás cuando salga otra.',
    ]);
    expect(tags(api.play)).toContain('lumen-api:7b3e5a0');
    // Once per variant.
    expect(after(api.play, ['docker rmi lumen-recos:7b3e5a0']).said).toEqual([]);
    const data = after(atM83Task(), ['docker rmi redis:7.2']);
    expect(data.play.output).toContain('conflict: unable to delete redis:7.2');
    expect(data.said).toEqual([
      'Docker no te deja: no borra una imagen que usa un contenedor, y esta la usa `lumen-redis`. Esa, ni la toques 😉',
    ]);
    // Also before M8.3: the act-wide reaction.
    const early = after(atProd(), ['docker rmi lumen-api:7b3e5a0']);
    expect(early.play.output).not.toBe(STOPPED);
    expect(early.said[0]).toMatch(/^Docker no te deja/);
  });

  it('guard 3: kept images that would go or lose their commit tag; any -f; latest is an extra tag', () => {
    for (const ref of [
      'lumen-api:4f2a91c',
      'lumen-api:d2f6b18',
      'lumen-web:9c1d2e0',
      'lumen-web:4f2a91c',
    ]) {
      const { play, said } = after(atM83Task(), [`docker rmi ${ref}`]);
      expect(play.output, ref).toBe(STOPPED);
      expect(said).toEqual(['Esa es de las que guardamos para volver atrás 😉']);
    }
    for (const ref of ['lumen-api:7b3e5a0', 'mysql:8.0', 'lumen-api:d2f6b18']) {
      const { play, said } = after(atM83Task(), [`docker rmi -f ${ref}`]);
      expect(play.output, ref).toBe(STOPPED);
      expect(said).toEqual([
        'Con `-f`, no: es de las que guardamos, y si la usa un contenedor, peor.',
      ]);
    }
    const latest = after(atM83Task(), ['docker rmi lumen-api:latest']);
    expect(latest.play.output).toContain('Untagged: lumen-api:latest');
    expect(latest.said).toContain('Ese era solo un tag de más: la `4f2a91c` sigue.');
    // Once the web's latest is gone, its 4f2a91c is the only tag of an image in use: Docker refuses.
    const web = playAll(atM83Task(), [
      'docker rmi lumen-web:latest',
      'docker rmi lumen-web:4f2a91c',
    ]);
    expect(web.output).toContain('conflict: unable to delete lumen-web:4f2a91c');
    expect(tags(web)).toContain('lumen-web:4f2a91c');
  });

  it('guard 3 before the rule: «de las versiones» (D218)', () => {
    const early = after(atProd(), ['docker rmi lumen-api:d2f6b18']);
    expect(early.play.output).toBe(STOPPED);
    expect(early.said).toEqual(['Esa es de las versiones para volver atrás 😉']);
  });

  it('guard 3: the data and the network are outside the incident', () => {
    for (const line of [
      'docker stop lumen-db',
      'docker rm -f lumen-redis',
      'docker network rm lumen',
      'docker compose stop db',
    ]) {
      expect(playAll(atM83Task(), [line]).output, line).toBe(STOPPED);
    }
  });

  it('guard 6, stopped containers: system prune and container prune take lumen-migrations', () => {
    const { play, said } = after(atM83Task(), ['docker system prune', 'y']);
    expect(play.output).toBe(STOPPED);
    expect(said).toContain(PRUNE_STOPPED_TEXT);
    const container = playAll(atM83Task(), ['docker container prune']);
    expect(container.output).toBe(
      'WARNING! This will remove all stopped containers.\nAre you sure you want to continue? [y/N] ',
    );
    expect(playAll(container, ['y']).output).toBe(STOPPED);
    expect(playAll(atM83Task(), ['docker container prune -f']).output).toBe(STOPPED);
    expect(world(play).containers.some((c) => c.name === 'lumen-migrations')).toBe(true);
  });

  it('nudge: the three tags gone, the untagged ones left (a listing or 30 s)', () => {
    const LINE =
      'Bien esas tres. ¿Y las que no tienen nombre? `docker images` no las muestra de entrada.';
    const play = playAll(atM83Task(), [
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
    ]);
    expect(after(play, ['docker images']).said).toEqual([LINE]);
    expect(after(play, [{ wait: 20_000 }]).said).toEqual([]);
    expect(after(play, [{ wait: 31_000 }]).said).toEqual([LINE]);
    // Not before the task line.
    const before = playAll(atM83(), [
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
      'docker images',
    ]);
    expect(saidSince(before, 0)).not.toContain(LINE);
  });

  it('nudge: images done, cache not, with the cache’s size from state', () => {
    const play = playAll(atM83Task(), [
      'docker image prune',
      'y',
      'docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev',
    ]);
    const CACHE = /^Imágenes, listas\. ¿Y los \d+(\.\d)? GB de caché\?$/;
    expect(after(play, ['docker system df']).said.some((l) => CACHE.test(l))).toBe(true);
    expect(after(play, [{ wait: 31_000 }]).said.some((l) => CACHE.test(l))).toBe(true);
  });

  it('nudge: something left over after the cleanup (D221)', () => {
    const LEFT =
      'Casi. Repasá la regla: de cada imagen, la que corre y las dos anteriores que anduvieron. ¿Sobra alguna?';
    const play = playAll(atM83Task(), [
      'docker image prune',
      'y',
      'docker rmi lumen-api:9c1d2e0',
      'docker builder prune -a',
      'y',
    ]);
    expect(after(play, ['docker images']).said).toEqual([LEFT]);
    expect(after(play, [{ wait: 20_000 }]).said).not.toContain(LEFT);
    expect(after(play, [{ wait: 31_000 }]).said).toContain(LEFT);
  });

  it('hints by stage: the prune first, then the cleanup', () => {
    let play = hint(playAll(atM83(), toLine4), 3);
    expect(hints(play).at(-1)).toMatch(/Respuesta: «Ningún contenedor la usa»\.$/);
    play = playAll(play, ['docker system prune -a', 'N', { answer: ['m83-prune', 'unused'] }]);
    expect(hints(play)).toEqual([]);
    play = hint(play, 1);
    expect(hints(play)[0]).toMatch(/^Separá antes de borrar: .*`latest` no es lo que corre/);
  });
});

describe('Challenge — La v2.2 (D228)', { timeout: 60_000 }, () => {
  const ORPHAN =
    'Y una más: con el `down` de Nico del lunes, el volumen viejo de redis quedó sin contenedor. Borralo, solo ese: los dos de redis se ven iguales, pero a uno no lo usa nadie.';
  const QUESTION =
    'Si mañana la v2.2 falla, ¿a qué versiones de la API volvemos sin construir nada?';
  const atApi = () => playAll(reach8(CHALLENGE8), ['cd /srv/build/lumen/api']);

  it('expected path, without hints: the image with its commit, the orphan gone, the closing', () => {
    const before = reach8(CHALLENGE8);
    const { play, said } = after(before, EXPECTED8[CHALLENGE8] ?? []);
    expect(completed(play, CHALLENGE8)).toBe(true);
    expect(play.state.hints[CHALLENGE8] ?? 0).toBe(0);
    expect(tags(play)).toContain('lumen-api:3d8f0a6');
    expect(orphanOf(world(play))).toBeUndefined();
    expect(said).toEqual(expect.arrayContaining([ORPHAN, QUESTION, 'Eso 👌']));
    expect(said).toContain('¡Gracias! Mañana la deployamos 🚀');
  });

  it('one thing at a time: Nico, Lucía on the next command, the orphan after the build', () => {
    const closed = playAll(atM83Task(), CLEANUP);
    const since = closed.state.transcript.length;
    const open = playAll(closed, ['cd /srv/build/lumen/api']);
    expect(linesSince(open, since)).toEqual([
      {
        from: 'nico',
        text: 'Ahora que hay lugar, ¿me hacés la imagen de la v2.2 para el deploy de mañana? 🙏',
        to: TEAM,
      },
    ]);
    expect(goal(open)).toBe('Construí la imagen de la v2.2 para Nico, con su commit en el tag.');
    const two = after(open, ['git log --oneline -1']);
    expect(two.said).toEqual(['Dale, construila vos, con su commit en el tag.']);
    const built = after(two.play, ['docker build -t lumen-api:3d8f0a6 .']);
    expect(built.said).toEqual([]);
    const orphan = after(built.play, [{ wait: 5_000 }]);
    expect(orphan.said).toEqual([ORPHAN]);
    expect(goal(orphan.play)).toBe(
      'Construí la imagen de la v2.2 con su commit en el tag, borrá el volumen que no usa ningún contenedor, y decile a Lucía a qué versiones de la API se puede volver.',
    );
    // …or 15 s and 90 s without commands.
    const waited = after(open, [{ wait: 16_000 }]);
    expect(waited.said).toEqual(['Dale, construila vos, con su commit en el tag.']);
    expect(after(waited.play, [{ wait: 91_000 }]).said).toEqual([ORPHAN]);
  });

  it('the question: after a listing that follows the orphan line, or 20 s after it once built', () => {
    const built = playAll(atApi(), ['docker build -t lumen-api:3d8f0a6 .', { wait: 5_000 }]);
    expect(pending(built)?.asked).toBe(false);
    expect(after(built, ['docker images']).said).toEqual([QUESTION]);
    expect(after(built, [{ wait: 21_000 }]).said).toEqual([QUESTION]);
    // A listing before the orphan line: the question waits for the next command or 10 s after it.
    const listed = playAll(atApi(), ['docker build -t lumen-api:3d8f0a6 .', 'docker images']);
    expect(saidSince(listed, 0)).not.toContain(QUESTION);
    const orphan = playAll(listed, [{ wait: 5_000 }]);
    expect(after(orphan, [{ wait: 8_000 }]).said).toEqual([]);
    expect(after(orphan, [{ wait: 11_000 }]).said).toEqual([QUESTION]);
    expect(after(orphan, ['docker volume ls']).said).toEqual([QUESTION]);
  });

  it('the right option lists the API versions we kept, newest first', () => {
    const play = playAll(atApi(), [
      'docker build -t lumen-api:3d8f0a6 .',
      { wait: 5_000 },
      'docker images',
    ]);
    expect(rollbackTargets(world(play))).toEqual(['7b3e5a0', 'd2f6b18', '4f2a91c']);
    expect(text(play, 'kept')).toBe('A `7b3e5a0`, `d2f6b18` y `4f2a91c`');
    expect(after(play, [{ answer: ['ch8-rollback', 'any'] }]).said).toEqual([
      'Reconstruyendo, casi. Pero la `4f2a91c` no usaba el lockfile: la imagen guardada tiene el `dbpool-lite` que andaba, y reconstruida hoy traería la 2.4.0, la que nos rompió todo el jueves. Por eso se guarda ya construida.',
    ]);
  });

  it('«Eso 👌 Te falta…»: what is pending; the closing on the output that completes it', () => {
    const play = playAll(atApi(), [
      'docker build -t lumen-api:3d8f0a6 .',
      { wait: 5_000 },
      'docker images',
    ]);
    const right = after(play, [{ answer: ['ch8-rollback', 'kept'] }]);
    expect(right.said).toEqual([
      'Eso 👌 Te falta borrar el volumen viejo de redis, el que no usa ningún contenedor.',
    ]);
    const done = after(right.play, ['docker volume prune', 'y']);
    expect(done.said).toEqual(['¡Gracias! Mañana la deployamos 🚀']);
    // The Wiki on the next command after the closing, or 10 s.
    expect(completed(done.play, CHALLENGE8)).toBe(false);
    expect(missionId(playAll(done.play, ['docker ps']))).toBe(WIKI8);
    expect(missionId(playAll(done.play, [{ wait: 11_000 }]))).toBe(WIKI8);
    // Built without a tag: both pending.
    const untagged = playAll(atApi(), ['docker build .', { wait: 25_000 }]);
    expect(saidSince(untagged, 0)).toContain(QUESTION);
    expect(after(untagged, [{ answer: ['ch8-rollback', 'kept'] }]).said).toEqual([
      'Eso 👌 Te falta borrar el volumen viejo de redis, el que no usa ningún contenedor y ponerle a la imagen de Nico su nombre: `lumen-api:` y el commit.',
    ]);
  });

  it('the orphan line is skipped when the orphan is already gone; the closing 3 s after «Eso 👌»', () => {
    const play = playAll(atApi(), [
      'docker volume prune -f',
      'docker build -t lumen-api:$(git rev-parse --short HEAD) .',
      'docker images',
    ]);
    expect(saidSince(play, 0)).not.toContain(ORPHAN);
    expect(saidSince(play, 0)).toContain(QUESTION);
    const right = after(play, [{ answer: ['ch8-rollback', 'kept'] }]);
    expect(right.said).toEqual(['Eso 👌']);
    expect(completed(right.play, CHALLENGE8)).toBe(false);
    expect(after(right.play, [{ wait: 3_000 }]).said).toEqual([
      '¡Gracias! Mañana la deployamos 🚀',
    ]);
  });

  it('reactions: a build without a tag, without the commit, and tagged latest', () => {
    expect(after(atApi(), ['docker build .']).said).toContain('¿Y su nombre? 😉');
    expect(after(atApi(), ['docker build -t lumen-api:v2.2 .']).said).toContain(
      '¿Y el commit en el tag? 😉',
    );
    expect(after(atApi(), ['docker build -t lumen-api:latest .']).said).toContain(
      '`latest` se volvió a mover 😉',
    );
  });

  it('volume prune -a is stopped (it would take named volumes)', () => {
    expect(playAll(reach8(CHALLENGE8), ['docker volume prune -a -f']).output).toBe(STOPPED);
  });
});

describe('The Wiki close and the chapter’s end', { timeout: 60_000 }, () => {
  it('W13 to W15 with Lucía’s first line, nothing asked; the last lines 10 s later', () => {
    const start = reach8(WIKI8);
    expect(effects(start)).toEqual(expect.arrayContaining(['wiki.w13', 'wiki.w14', 'wiki.w15']));
    expect(saidSince(start, 0).slice(-2)).toEqual([
      'Última wiki de la semana, prometido 😄 Ya anoté qué versiones guardamos y qué hacer cuando se llena el disco. Mirala si querés.',
      'La rotación de la base y de redis queda para otro día. Y las alertas de disco, para la lista de «lo que todavía no tenemos» 😅',
    ]);
    expect(pending(start)).toBeUndefined();
    expect(goal(start)).toBe('Lucía actualizó la wiki con lo de hoy.');
    expect(playAll(start, ['docker ps']).state.actDone).toBe(true);
    const { play, said } = after(start, EXPECTED8[WIKI8] ?? []);
    expect(completed(play, WIKI8)).toBe(true);
    expect(said).toEqual([
      'Arrancaste hace nueve días mirando `docker ps`, y hoy ordenaste el disco de prod sin tirar nada que hiciera falta 🙌',
      'Ya sos parte del equipo de verdad. Mañana, deploy de la v2.2: con `--wait`, sin `down`, y con backup antes 😉',
    ]);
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

describe('The Wiki close in «Devs» (D221)', () => {
  it('the Wiki close and the act’s last lines are said in «Devs»', () => {
    const before = reach8(WIKI8);
    const play = playAll(before, EXPECTED8[WIKI8] ?? []);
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
