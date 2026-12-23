/**
 * Act 5 scenario tests: M5.1–M5.3, the challenge and the Wiki close, with the act's guards and
 * reactions, played over a real workstation (Act 5's snapshot) with the mission engine. Source:
 * chapters/docker/script.md, section 6: "Act 5 conventions (engine)" and each mission's
 * "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { requestHint, shownHints } from '../../../engine';
import { dockerChapter } from '../index';
import { lumenView } from '../acts/servers';
import { CHALLENGE5, M51, M52, M53, WIKI5 } from '../acts/act5';
import { COMPOSE_PATH, ENV_PATH, readFile } from '../world/effects';
import { act5Disk } from '../world/act4';
import { act5Files } from '../world/files';
import { wikiSource } from '../wiki';
import {
  EXPECTED4,
  EXPECTED5,
  M53_LINES,
  ctrlC,
  missionId,
  pending,
  playAll,
  reach4,
  reach5,
  linesSince,
  saidSince,
  setTag,
  startAct5,
  type Action,
  type Play,
} from './harness';
import { LUMEN } from '../../../companies/lumen';
import { TEAM } from '../events';

const STOPPED = 'simulador: Lucía te frenó antes de que corriera: no se ejecutó.\n';
const DEPLOY = 'docker compose up -d --wait api worker';
const ROLLBACK = 'API_TAG=4f2a91c docker compose up -d --wait api worker';

function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

const completed = (play: Play, id: string) => play.state.completed.includes(id);
const imageOf = (play: Play, name: string) =>
  play.ws.remote.world.containers.find((c) => c.name === name)?.image;
const STICK = 'Volvió 😮‍💨 Pero si mañana alguien hace `up -d`, ¿qué levanta? Que quede en la v1.';
const DONE = 'Ahora sí: el archivo y lo que corre dicen lo mismo. Eso es un rollback terminado.';
const effects = (play: Play) =>
  play.state.transcript.flatMap((e) => (e.kind === 'effect' ? [e.effect] : []));

/** At M5.1, in the project folder. */
const inProject = () => playAll(reach5(M51), ['ssh prod-01', 'cd /srv/lumen']);

/** Writes a version in `.env`. */
const writeTag = (tag: string): Action => ({ edit: [ENV_PATH, setTag(tag)] });
const NEXT: Action = { wait: 11_000 };

/** The v2 deployed and failed, at M5.1 (before the question). */
const failed = () => playAll(inProject(), [writeTag('c5a09f3'), DEPLOY, { wait: 100_000 }]);

describe('Act 5 snapshot', () => {
  it('is Act 4 canonical end at 14:00: the clone at c5a09f3, no stray .env, B built', () => {
    const play = startAct5();
    const world = play.ws.remote.world;
    expect(new Date(world.now).toISOString()).toBe('2025-12-11T14:00:00.000Z');
    expect(world.images.some((i) => i.tags.includes('lumen-api:c5a09f3'))).toBe(true);
    expect(readFile(play.ws.remote.host.fs, '/srv/build/lumen/api/.env')).toBeUndefined();
    // The disk the snapshot's machine left is the act's server files.
    for (const [path, content] of Object.entries(act5Files)) {
      expect(readFile(act5Disk(), path), path).toBe(content);
    }
    // The user writes the tag (v0.19).
    expect(readFile(play.ws.remote.host.fs, ENV_PATH)).toContain('API_TAG=4f2a91c');
  });

  it('jump variants: Lucía first line', () => {
    const play = startAct5();
    expect(saidSince(play, 0)[0]).toBe(
      '¡Buenas! Staging quedó vacío, así que la v2 la probamos acá. Te cuento lo que preparé ayer.',
    );
    const played = playAll(reach4('M4.close'), EXPECTED4['M4.close'] ?? []);
    expect(played.state.actDone).toBe(true);
  });
});

describe('M5.1 — Deploy con red', () => {
  it('expected path: unhealthy, the question, the logs', () => {
    const { play, said } = after(reach5(M51), EXPECTED5[M51] ?? []);
    expect(completed(play, M51)).toBe(true);
    expect(said).toContain('Va a tardar un poco: el primer chequeo de salud es a los 30 segundos.');
    expect(said.some((t) => t.startsWith('¡La tienda no muestra'))).toBe(true);
    expect(said.some((t) => t.includes('Soy Caro'))).toBe(false);
    expect(said).toContain('Uh. Es la v2. Ya lo estamos resolviendo.');
    expect(imageOf(play, 'lumen-migrations')).toBe('lumen-api:4f2a91c');
  });

  it('the question waits for the failure on screen', () => {
    const ASK = '¿Qué está corriendo ahora en prod?';
    const early = playAll(inProject(), [writeTag('c5a09f3'), DEPLOY, { wait: 30_000 }]);
    expect(pending(early)?.open).toBe(false);
    // Not even asked before the deploy ends.
    expect(saidSince(early, 0)).not.toContain(ASK);
    expect(saidSince(failed(), 0)).toContain(ASK);
    expect(pending(failed())?.open).toBe(true);
    expect(pending(failed())?.options.map((o) => o.text)).toEqual([
      'La v1, Compose volvió',
      'Nada, la API se frenó',
      'La v2, rota',
    ]);
  });

  it('the logs, a state step in either order with the question', () => {
    const LINE =
      'Busca la base en `127.0.0.1`, y `DB_HOST` dice `db`. Lo investigamos después: primero, volver.';
    const ANSWER: Action = { answer: ['m51-state', 'v2-unhealthy'] };
    const LOGS = 'docker logs lumen-api --tail 20';
    const FAST = 'Mirá rápido qué dice la API y volvemos.';
    const answered = after(failed(), [ANSWER]);
    expect(answered.said.some((t) => t.includes(FAST))).toBe(true);
    expect(completed(answered.play, M51)).toBe(false);
    const last = after(answered.play, [LOGS]);
    expect(last.said).toContain(LINE);
    expect(completed(last.play, M51)).toBe(true);
    // The log first: the reply does not send them there again.
    const read = after(failed(), [LOGS]);
    expect(read.said).not.toContain(LINE);
    const then = after(read.play, [ANSWER]);
    expect(then.said.some((t) => t.includes(FAST))).toBe(false);
    expect(then.said).toContain(LINE);
    expect(completed(then.play, M51)).toBe(true);
  });

  it('alternative: a one-shot ssh deploy, plain lines', () => {
    const play = playAll(inProject(), [
      writeTag('c5a09f3'),
      'exit',
      'ssh prod-01 docker compose -f /srv/lumen/compose.yaml up -d --wait api worker',
      'ssh prod-01',
      { wait: 100_000 },
      "docker inspect -f '{{json .State.Health}}' lumen-api",
    ]);
    expect(pending(play)?.open).toBe(true);
  });

  it('an override counts as the deploy, and nothing asks for the file', () => {
    const { play, said } = after(inProject(), [
      'API_TAG=c5a09f3 docker compose up -d --wait api worker',
      { wait: 100_000 },
      'docker logs lumen-api --tail 20',
      { answer: ['m51-state', 'v2-unhealthy'] },
    ]);
    expect(completed(play, M51)).toBe(true);
    expect(readFile(play.ws.remote.host.fs, ENV_PATH)).toContain('API_TAG=4f2a91c');
    expect(said).toContain(
      'El `.env` todavía dice la v1: la v2 la pusiste solo en el comando. ¿Qué levanta el deploy de siempre, sin nada adelante?',
    );
  });

  it('the edit slips: not edited, latest, empty, deleted, a typo, the old one', () => {
    const line = (actions: Action[]) => after(inProject(), actions).said;
    expect(line([DEPLOY, { wait: 5_000 }])).toEqual([
      'No cambió nada: la API sigue en la v1. ¿Qué versión pide el `.env`?',
    ]);
    const LATEST = '`latest` hoy es la v1. ¿Qué tag tiene la que construiste a la mañana?';
    expect(line([writeTag('latest')])).toEqual([LATEST]);
    expect(line([writeTag('')])).toEqual([`Sin un valor ahí, Compose usa \`latest\`. ${LATEST}`]);
    expect(line([{ edit: [ENV_PATH, (c) => c.replace(/^API_TAG=.*\n?/m, '')] }])).toEqual([
      `Sin un valor ahí, Compose usa \`latest\`. ${LATEST}`,
    ]);
    const NO_IMAGE = '¿Existe esa imagen? Fijate en `docker images`.';
    expect(line([writeTag('c5a09f'), DEPLOY, { wait: 5_000 }])).toEqual([NO_IMAGE]);
    // In front of the command: at the pull error.
    expect(line(['API_TAG=c5a09 docker compose up -d api worker', { wait: 5_000 }])).toEqual([
      NO_IMAGE,
    ]);
    expect(line([writeTag('9c1d2e0')])).toEqual([
      'Esa es más vieja que la que corre 😅 ¿Cuál construiste a la mañana?',
    ]);
    expect(line([writeTag('"c5a09f3" # v2')])).toEqual([]);
  });

  it('saved, not applied, at 30 s; the deploy cancels it', () => {
    const NUDGE = 'El archivo ya lo dice. ¿Y el contenedor?';
    const waited = after(inProject(), [writeTag('c5a09f3'), { wait: 120_000 }]);
    expect(waited.said).toEqual([NUDGE]);
    const deployed = after(inProject(), [writeTag('c5a09f3'), DEPLOY, { wait: 60_000 }]);
    expect(deployed.said).not.toContain(NUDGE);
  });

  it('the version written in compose.yaml: runs as written, with a line', () => {
    const { play, said } = after(inProject(), [
      {
        edit: [
          COMPOSE_PATH,
          (c) => c.replaceAll('lumen-api:${API_TAG:-latest}', 'lumen-api:c5a09f3'),
        ],
      },
      DEPLOY,
      { wait: 5_000 },
    ]);
    expect(said).toContain(
      'En el `compose.yaml` dejá el hueco: la versión va en el `.env`, una sola vez.',
    );
    expect(imageOf(play, 'lumen-api')).toBe('lumen-api:c5a09f3');
  });

  it('without --wait, Ctrl+C, a short timeout, plain --wait: reactions, the deploy happened', () => {
    const edited = () => playAll(inProject(), [writeTag('c5a09f3')]);
    const noWait = after(edited(), ['docker compose up -d api worker']);
    expect(noWait.said[0]).toMatch(/^Te pedí `--wait`/);
    const cut = after(playAll(edited(), [DEPLOY, { wait: 5_000 }]), []);
    const stopped = after(ctrlC(cut.play), []);
    expect(saidSince(stopped.play, cut.play.state.transcript.length)).toContain(
      'Cortaste la espera, no el deploy: la versión nueva sigue ahí. Mirá cómo está con `docker ps`.',
    );
    const timeout = after(edited(), [
      'docker compose up -d --wait --wait-timeout 20 api worker',
      { wait: 25_000 },
    ]);
    expect(timeout.said.some((t) => t.startsWith('Se cansó de esperar'))).toBe(true);
    const plain = after(edited(), ['docker compose up -d --wait', { wait: 10_000 }]);
    expect(plain.said).toContain(
      'El deploy se hizo, ojo: Compose cuenta que `migrations` termine como una falla, porque espera que todo quede andando. Por eso deployamos nombrando `api worker`.',
    );
    expect(plain.said).toContain(
      '¿Y la API? Todavía no decidió si está sana: en un minuto y medio fijate cómo quedó.',
    );
    expect(imageOf(plain.play, 'lumen-api')).toBe('lumen-api:c5a09f3');
  });

  it('early rollback: Lucía gives the logs and the mission completes', () => {
    const { play, said } = after(failed(), [ROLLBACK, { wait: 40_000 }]);
    expect(completed(play, M51)).toBe(true);
    expect(said).toContain(
      'Bien ahí, volviste rápido 👍 Yo alcancé a mirar los logs de la v2 antes:',
    );
    expect(said.some((t) => t.includes('connect ECONNREFUSED 127.0.0.1:3306'))).toBe(true);
    expect(missionId(play)).toBe(M52);
    // The file still says the v2: the edit is what is left.
    expect(said).toContain(STICK);
    const fixed = after(play, [writeTag('4f2a91c')]);
    expect(fixed.said).toContain(DONE);
  });

  it('early rollback by the file: M5.2 closes at once', () => {
    const { play, said } = after(failed(), [writeTag('4f2a91c'), DEPLOY, { wait: 60_000 }]);
    expect(completed(play, M51)).toBe(true);
    expect(completed(play, M52)).toBe(true);
    expect(said).not.toContain(STICK);
    expect(said.some((t) => t.startsWith('Volvió 😮‍💨 El archivo y lo que corre'))).toBe(true);
  });

  it('back to latest before the logs: Lucía says where to, no dead end', () => {
    const { play, said } = after(failed(), [
      'API_TAG=latest docker compose up -d api worker',
      { wait: 5_000 },
    ]);
    expect(said.some((t) => t.startsWith('Anduvo, porque `latest`'))).toBe(true);
    expect(completed(playAll(play, [ROLLBACK, { wait: 40_000 }]), M51)).toBe(true);
  });

  it('restart to fix it, and guard 8 on the evidence', () => {
    const play = failed();
    const restart = after(play, ['docker restart lumen-api']);
    expect(restart.said[0]).toMatch(/^Es la misma imagen/);
    const rmi = after(play, ['docker rmi lumen-api:c5a09f3']);
    expect(rmi.play.output).toBe(STOPPED);
    expect(rmi.said).toEqual(['Esa la necesitamos para entender qué falló. Después vemos.']);
  });

  it('worker still elsewhere', () => {
    const { said } = after(inProject(), [
      writeTag('c5a09f3'),
      'docker compose up -d --wait api',
      { wait: 25_000 },
    ]);
    expect(said.some((t) => t.startsWith('La API quedó en una versión y el worker en otra'))).toBe(
      true,
    );
  });
});

describe('Act 5 v0.17: Lucía asks, the waits are said, the pacing (D237–D239, D245)', () => {
  it('M5.1 line 3 gives the task and the flag, not the command', () => {
    const said = saidSince(startAct5(), 0);
    expect(said).toContain(
      'Deployala desde `/srv/lumen`, con `--wait`: así Compose no te devuelve la terminal hasta que la API diga que está sana.',
    );
    expect(said.some((t) => t.includes('up -d --wait api worker'))).toBe(false);
  });

  it('M5.2 line 2 shows the generic form on one line', () => {
    expect(saidSince(reach5(M52), 0)).toContain(
      'Lo más rápido: poné la variable adelante del comando, en la misma línea. Le gana al `.env`, solo por esa vez: `VARIABLE=valor comando`.',
    );
  });

  it('M5.3 opens on the next command or 10 s after M5.2; lines 4–5 wait for a command or 10 s', () => {
    const done = playAll(reach5(M52), (EXPECTED5[M52] ?? []).slice(0, -1));
    expect(missionId(done)).toBe(M52);
    const opened = after(done, ['docker ps']);
    expect(missionId(opened.play)).toBe(M53);
    expect(opened.said).toHaveLength(1);
    expect(opened.said[0]).toMatch(/^Vi lo de la v2/);
    const first = after(opened.play, [{ wait: 10_000 }]);
    expect(first.said).toEqual([
      'El código lo probó Nico. Lo que no probó nadie es esta imagen.',
      'El log dice que se conecta a `127.0.0.1`, aunque le pasamos `DB_HOST=db`. Nico, ¿dónde se usa esa variable?',
    ]);
    const nicoLine = after(first.play, ['docker images']);
    expect(nicoLine.said).toHaveLength(1);
    expect(nicoLine.said[0]).toMatch(/^En la conexión a la base/);
    const last = after(nicoLine.play, [{ wait: 9_000 }]);
    expect(last.said).toEqual([
      'Mismo código y misma variable, y la v2 hace otra cosa. ¿Qué más va adentro de una imagen, además del código de Nico?',
    ]);
  });
});

describe('M5.2 — Volvé a la v1', () => {
  const back = () => playAll(reach5(M52), [ROLLBACK, { wait: 40_000 }]);

  it('expected path: rollback, the ask, the user edits .env', () => {
    const { play, said } = after(reach5(M52), EXPECTED5[M52] ?? []);
    expect(completed(play, M52)).toBe(true);
    const thanks = said.indexOf('¡Ya se ven los productos! Gracias 🙏');
    expect(thanks).toBeGreaterThan(-1);
    expect(said.indexOf(STICK)).toBeGreaterThan(thanks);
    expect(said.indexOf(DONE)).toBeGreaterThan(said.indexOf(STICK));
    expect(effects(play).some((e) => e.startsWith('env.'))).toBe(false);
  });

  it('the file first, no override: the closing at once, with the override as a tip', () => {
    const { play, said } = after(reach5(M52), [writeTag('4f2a91c'), DEPLOY, { wait: 60_000 }]);
    expect(said).toContain(
      'Volvió 😮‍💨 El archivo y lo que corre dicen lo mismo. Si un día no podés tocar el archivo, la variable adelante del comando sirve por una vez.',
    );
    expect(said).not.toContain(STICK);
    expect(completed(play, M52)).toBe(true);
  });

  it('the file, then an override too: without the tip', () => {
    const { said } = after(reach5(M52), [writeTag('4f2a91c'), ROLLBACK, { wait: 40_000 }]);
    expect(said).toContain('Volvió 😮‍💨 El archivo y lo que corre dicen lo mismo.');
  });

  it('after an override deploy: the usual deploy brings the v1 back', () => {
    const start = playAll(inProject(), [
      'API_TAG=c5a09f3 docker compose up -d --wait api worker',
      { wait: 100_000 },
      'docker logs lumen-api --tail 20',
      { answer: ['m51-state', 'v2-unhealthy'] },
    ]);
    expect(missionId(start)).toBe(M52);
    const { play, said } = after(start, [DEPLOY, { wait: 60_000 }]);
    expect(said).toContain(
      'Volvió 😮‍💨 Y el `.env` nunca dejó de decir la v1: el próximo `up -d` levanta lo mismo.',
    );
    expect(completed(play, M52)).toBe(true);
  });

  it('the file already on the v1 when Lucía asks: she says so, and the deploy is missing', () => {
    const { play, said } = after(failed(), [
      writeTag('4f2a91c'),
      'docker logs lumen-api --tail 20',
      { answer: ['m51-state', 'v2-unhealthy'] },
    ]);
    expect(said).toContain('Veo que ya lo cambiaste 👌');
    expect(after(play, [{ wait: 40_000 }]).said).toContain(
      'El archivo ya lo dice. ¿Y el contenedor?',
    );
    expect(completed(playAll(play, [DEPLOY, { wait: 60_000 }]), M52)).toBe(true);
  });

  it('an export never counts as the file saying it', () => {
    const { play, said } = after(reach5(M52), ['export API_TAG=4f2a91c', DEPLOY, { wait: 60_000 }]);
    expect(said.some((t) => t.startsWith('Ojo: exportaste `API_TAG`'))).toBe(true);
    expect(said).toContain(STICK);
    expect(completed(play, M52)).toBe(false);
  });

  it('the edit slips with the v1 back: the default, another tag; the mission stays open', () => {
    const CHANCE = 'Hoy anda de casualidad: usa `latest`. ¿Y cuando `latest` se mueva?';
    for (const action of [
      writeTag('latest'),
      writeTag(''),
      { edit: [ENV_PATH, (c: string) => c.replace(/^API_TAG=.*\n?/m, '')] },
    ] as Action[]) {
      const { play, said } = after(back(), [action]);
      expect(said).toEqual([CHANCE]);
      expect(completed(playAll(play, [writeTag('4f2a91c'), NEXT]), M52)).toBe(true);
    }
    const other = after(back(), [writeTag('9c1d2e0')]);
    expect(other.said).toEqual(['Lo que corre es otra. ¿A cuál volvimos?']);
    expect(completed(playAll(other.play, [NEXT]), M52)).toBe(false);
    expect(after(back(), [writeTag('4f2a91')]).said).toEqual([
      '¿Existe esa imagen? Fijate en `docker images`.',
    ]);
  });

  it('trap lived: a plain up -d brings the v2 back', () => {
    const { said } = after(back(), ['docker compose up -d', { wait: 2_000 }]);
    expect(said).toContain(
      '¡Volvió la v2! El `.env` todavía dice `c5a09f3`, y `up -d` hace lo que dice el `.env`.',
    );
  });

  it('rollback reactions: plain up, latest, 9c1d2e0, by hand, --env-file', () => {
    const plain = after(reach5(M52), ['docker compose up -d --wait api worker']);
    expect(plain.said[0]).toMatch(/adelante del comando, o en el archivo\.$/);
    const latest = after(reach5(M52), ['API_TAG=latest docker compose up -d api worker']);
    expect(latest.said.some((t) => t.startsWith('Anduvo, porque `latest`'))).toBe(true);
    expect(completed(latest.play, M52)).toBe(false);
    const old = after(reach5(M52), ['API_TAG=9c1d2e0 docker compose up -d api worker']);
    expect(old.said.some((t) => t.startsWith('Esa es la de hace dos semanas'))).toBe(true);
    const hand = after(reach5(M52), ['docker run -d lumen-api:4f2a91c']);
    expect(hand.said.some((t) => t.startsWith('Ese contenedor no es parte del proyecto'))).toBe(
      true,
    );
    const envFile = after(reach5(M52), ['docker compose --env-file prod.env config']);
    expect(envFile.said.some((t) => t.startsWith('`--env-file` cambia'))).toBe(true);
  });
});

describe('M5.3 — La build que andaba', () => {
  it('expected path', () => {
    const { play, said } = after(reach5(M53), EXPECTED5[M53] ?? []);
    expect(completed(play, M53)).toBe(true);
    expect(said).toContain('Ahí está: no es la misma 👀');
    expect(said).toContain(
      'No copio el `package-lock.json`, que anota la versión exacta 🤦 Lo copio y cambio a `npm ci`, que instala justo lo que dice ahí. Ya lo subo.',
    );
    expect(effects(play)).toContain('git.push-d2f6b18');
    expect(said).toContain(
      'Y fijate qué ironía: la imagen con el `.env` tenía la versión buena, porque salió de la caché 😅',
    );
  });

  it('only the v2 seen: Lucía asks for the v1', () => {
    const { said } = after(reach5(M53), [
      'docker run --rm lumen-api:c5a09f3 cat node_modules/dbpool-lite/package.json',
      { wait: 61_000 },
    ]);
    expect(said).toContain('¿Y la v1 qué tiene?');
  });

  it('exec on the running one first: Lucía says it is the v1, and it counts as the v1', () => {
    const { play, said } = after(reach5(M53), [
      'docker exec lumen-api npm ls dbpool-lite',
      'docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite',
    ]);
    expect(said[0]).toMatch(/^Ese es el contenedor de la v1/);
    expect(said).toContain('Ahí está: no es la misma 👀');
    expect(pending(playAll(play, ['docker ps']))?.question.id).toBe('m53-why-v1');
  });

  it('interactive shells: the v2 from a run with its entrypoint, the v1 from an exec', () => {
    const { play, said } = after(reach5(M53), [
      'docker run --rm -it --entrypoint sh lumen-api:c5a09f3',
      'cat package.json',
      'npm ls',
      'exit',
      'docker exec -it lumen-api sh',
      'npm ls',
      'exit',
    ]);
    expect(said).not.toContain('¿Y la v1 qué tiene?');
    expect(said).not.toContainEqual(expect.stringMatching(/^Ese es el contenedor de la v1/));
    expect(said).toContain('Ahí está: no es la misma 👀');
    expect(pending(playAll(play, ['docker ps']))?.question.id).toBe('m53-why-v1');
  });

  it('versions seen, no history of the v1 after a minute: how to read docker history', () => {
    const { play, said } = after(reach5(M53), [
      'docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite',
      'docker run --rm lumen-api:4f2a91c npm ls dbpool-lite',
      { wait: 61_000 },
    ]);
    expect(said).toContain(
      'Las capas de una imagen tienen fecha. La de la v1 es de hace cinco días: ¿su `npm install` también?',
    );
    const after2 = playAll(play, ['docker history lumen-api:4f2a91c']);
    expect(pending(after2)?.open).toBe(true);
  });

  it('the opening follows the variable to the library that uses it', () => {
    // In the team channel: Lucía asks Nico, and Nico answers her there.
    const all = linesSince(playAll(reach5(M53), [{ wait: M53_LINES }]), 0);
    const at = all.findIndex((l) => l.text.endsWith('Nico, ¿dónde se usa esa variable?'));
    const lines = all.slice(at, at + 3);
    expect(lines[0]?.from).toBe(LUMEN.people.lucia.id);
    expect(lines[1]?.from).toBe(LUMEN.people.nico.id);
    expect(lines[1]?.text).toMatch(/^En la conexión a la base: la arma `dbpool-lite`/);
    expect(lines[2]?.text).toBe(
      'Mismo código y misma variable, y la v2 hace otra cosa. ¿Qué más va adentro de una imagen, además del código de Nico?',
    );
    expect(lines.every((l) => l.to === TEAM)).toBe(true);
  });

  it('guidance: the variables are the same, the v2 installed today, where to look', () => {
    const env = after(reach5(M53), ['docker inspect lumen-api']);
    expect(env.said).toEqual([
      'Las variables están bien: las dos versiones reciben `DB_HOST=db` del mismo `.env`. El valor llega; lo que cambió es qué hace `dbpool-lite` con él.',
    ]);
    const history = after(reach5(M53), ['docker history lumen-api:c5a09f3']);
    expect(history.said[0]).toMatch(/^Fijate la fila del `node_modules` de la v2/);
    const idle = after(reach5(M53), [{ wait: 181_000 }]);
    expect(idle.said).toContain(
      'npm tiene un comando que lista qué versión de cada librería quedó instalada. ¿Y cómo corrés un comando adentro de una imagen que no está corriendo?',
    );
  });

  const VERSIONS: Action[] = [
    'docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite',
    'docker run --rm lumen-api:4f2a91c npm ls dbpool-lite',
  ];
  const DOCKERFILE = 'cat /srv/build/lumen/api/Dockerfile';
  const WHY: Action = { answer: ['m53-why-v1', 'cache'] };

  it('the question: on the next command after Nico, gated on the history of a v1 image', () => {
    const ASK = '¿De dónde sacó la v1 la 2.3.1?';
    const seen = after(reach5(M53), VERSIONS);
    expect(seen.said).not.toContain(ASK);
    const asked = after(seen.play, ['docker images']);
    expect(asked.said).toContain(ASK);
    expect(pending(asked.play)?.open).toBe(false);
    expect(pending(asked.play)?.disabledText).toBe(
      'Vas a poder responder cuando hayas mirado las capas de la v1.',
    );
    const open = playAll(asked.play, ['docker history lumen-api:9c1d2e0']);
    expect(pending(open)?.open).toBe(true);
    expect(after(open, [{ answer: ['m53-why-v1', 'lockfile'] }]).said).toEqual([
      '¿El Dockerfile de la v1 lo copiaba?',
    ]);
  });

  it('the Dockerfile: read after, read before (the editor counts), or left unread', () => {
    const asked = playAll(reach5(M53), [
      { wait: M53_LINES },
      ...VERSIONS,
      'docker history lumen-api:4f2a91c',
    ]);
    const later = after(asked, [WHY]);
    expect(later.said.at(-1)).toMatch(/Mirá qué copia su Dockerfile antes de instalar\.$/);
    const unread = after(later.play, [{ wait: 200_000 }]);
    expect(unread.said).toEqual([
      'El Dockerfile está en el clon, en la carpeta de la API. ¿Qué copia justo antes del `npm install`?',
    ]);
    expect(after(unread.play, [DOCKERFILE]).said[0]).toMatch(/^No copio el `package-lock.json`/);
    const before = after(playAll(asked, ['nano /srv/build/lumen/api/Dockerfile']), [WHY]);
    expect(before.said[1]).toMatch(/¿Quién tenía que fijar la versión\?$/);
    expect(before.said[2]).toMatch(/^No copio el `package-lock.json`/);
  });

  it('guard 7, M5.3 form', () => {
    const play = playAll(reach5(M53), ['cd /srv/lumen']);
    const stopped = after(play, ['API_TAG=c5a09f3 docker compose up -d api']);
    expect(stopped.said).toEqual(['Todavía no: primero entendamos qué pasó.']);
    const file = after(play, [writeTag('c5a09f3'), DEPLOY]);
    expect(file.said).toContain('Todavía no: primero entendamos qué pasó.');
    expect(imageOf(file.play, 'lumen-api')).toBe('lumen-api:4f2a91c');
  });
});

describe('Act 5 challenge — La v2, ahora sí', () => {
  it('expected path, without hints', () => {
    const play = playAll(reach5(CHALLENGE5), EXPECTED5[CHALLENGE5] ?? []);
    expect(completed(play, CHALLENGE5)).toBe(true);
    expect(play.state.hints[CHALLENGE5]).toBeUndefined();
    expect(imageOf(play, 'lumen-api')).toBe('lumen-api:d2f6b18');
    expect(imageOf(play, 'lumen-migrations')).toBe('lumen-api:4f2a91c');
  });

  const BUILT: Action[] = [
    'cd /srv/build/lumen/api',
    'git pull',
    'docker build -t lumen-api:d2f6b18 .',
    'cd /srv/lumen',
  ];
  const LOOK = 'docker run --rm lumen-api:d2f6b18 ls -la /app';
  const LIBRARY = 'docker run --rm lumen-api:d2f6b18 npm ls dbpool-lite';
  const CLEAN = 'Limpia, y con la librería del lockfile 👌 Dale.';
  const CLOSING = 'Ahora sí 👌 La v2 en producción, con nombre y apellido: `d2f6b18`.';

  it('guard 7: the deploy waits for the two proofs, by the file or an override', () => {
    const INSIDE = '¿Ya miraste qué trae adentro?';
    const LIB = 'Limpia de secretos, sí. ¿Y la librería que rompió todo?';
    const built = playAll(reach5(CHALLENGE5), [...BUILT, writeTag('d2f6b18')]);
    for (const line of [DEPLOY, 'API_TAG=d2f6b18 docker compose up -d api worker']) {
      const none = after(built, [line]);
      expect(none.said, line).toEqual([INSIDE]);
      expect(none.play.output).toBe(STOPPED);
      expect(after(built, [LIBRARY, line]).said, line).toEqual([INSIDE]);
      expect(after(built, [LOOK, line]).said, line).toEqual([LIB]);
    }
    const proven = after(built, [LOOK, LIBRARY, DEPLOY, { wait: 40_000 }]);
    expect(proven.said).toContain(CLEAN);
    expect(imageOf(proven.play, 'lumen-api')).toBe('lumen-api:d2f6b18');
  });

  it('Caro asks when it is up, Lucía answers after the purchase, then the closing', () => {
    const { said } = after(reach5(CHALLENGE5), EXPECTED5[CHALLENGE5] ?? []);
    const tail = said.slice(said.indexOf('Me dijo Lucía que salió la v2 🎉 ¿Ya se puede comprar?'));
    expect(tail.slice(0, 4)).toEqual([
      'Me dijo Lucía que salió la v2 🎉 ¿Ya se puede comprar?',
      'Sí, Caro: lo probamos recién con una compra.',
      '¡Ya anda! Le aviso a Ventas 🙌',
      CLOSING,
    ]);
  });

  it('bought before the healthcheck passed: Caro does not ask', () => {
    const { play, said } = after(reach5(CHALLENGE5), [
      ...BUILT,
      LOOK,
      LIBRARY,
      writeTag('d2f6b18'),
      'docker compose up -d api worker',
      { wait: 8_000 },
      'buy',
      { wait: 40_000 },
    ]);
    expect(said).toContain('Caro, salió la v2: ya se puede comprar, lo probamos recién.');
    expect(said).not.toContain('Me dijo Lucía que salió la v2 🎉 ¿Ya se puede comprar?');
    expect(completed(play, CHALLENGE5)).toBe(true);
  });

  it('deployed only by an override: a nudge, and it closes when the file says it', () => {
    const { play, said } = after(reach5(CHALLENGE5), [
      ...BUILT,
      LOOK,
      LIBRARY,
      'API_TAG=d2f6b18 docker compose up -d --wait api worker',
      { wait: 60_000 },
      'buy',
    ]);
    expect(said).toContain(
      'La v2 corre, pero solo porque lo dijo el comando. ¿Qué levanta el próximo `up -d`?',
    );
    expect(completed(play, CHALLENGE5)).toBe(false);
    const fixed = after(play, [writeTag('d2f6b18')]);
    expect(fixed.said).toContain(CLOSING);
  });

  it('slips: the tag before the image, latest, dotfiles hidden, saved and not applied', () => {
    const early = after(reach5(CHALLENGE5), [
      'cd /srv/lumen',
      writeTag('d2f6b18'),
      DEPLOY,
      { wait: 5_000 },
    ]);
    expect(early.said).toEqual(['¿Ya la construiste?']);
    expect(after(reach5(CHALLENGE5), [writeTag('')]).said).toEqual(['`latest` hoy es la v1 😅']);
    const hidden = after(reach5(CHALLENGE5), [
      ...BUILT,
      'docker run --rm lumen-api:d2f6b18 ls /app',
      LIBRARY,
    ]);
    expect(hidden.said).toEqual(['Así no ves los que empiezan con punto 👀']);
    const saved = after(reach5(CHALLENGE5), [
      ...BUILT,
      LOOK,
      LIBRARY,
      writeTag('d2f6b18'),
      { wait: 40_000 },
    ]);
    expect(saved.said).toEqual([CLEAN, 'El archivo ya lo dice. ¿Y el contenedor?']);
  });

  it('hints by stage', () => {
    const hint = (play: Play) => {
      const world = lumenView(play.ws);
      const state = requestHint(dockerChapter, play.state);
      return shownHints(dockerChapter, state, world);
    };
    expect(hint(reach5(CHALLENGE5))[0]).toMatch(/^Los dos problemas de hoy/);
    const proven = playAll(reach5(CHALLENGE5), [...BUILT, LOOK, LIBRARY]);
    expect(hint(proven)[0]).toMatch(/^La versión se cambia en un solo lugar/);
    const live = playAll(proven, [writeTag('d2f6b18'), DEPLOY, { wait: 40_000 }]);
    expect(hint(live)[0]).toMatch(/^Caro no pregunta por contenedores/);
  });

  it('built without pulling', () => {
    const { said } = after(reach5(CHALLENGE5), [
      'cd /srv/build/lumen/api',
      'docker build -t lumen-api:test .',
    ]);
    expect(said).toContain('¿Trajiste el arreglo de Nico?');
  });
});

describe('Act 5 close — the Wiki', () => {
  it('W5 to W8 at the first line, nothing asked, the act closes by itself', () => {
    const start = reach5(WIKI5);
    const fx = effects(start).filter((e) => e.startsWith('wiki.'));
    expect(fx).toEqual(['wiki.w5', 'wiki.w6', 'wiki.w7', 'wiki.w8']);
    expect(pending(start)).toBeFalsy();
    for (const action of ['docker ps', NEXT] as Action[]) {
      const { play, said } = after(start, [action]);
      expect(play.state.actDone).toBe(true);
      expect(said.at(-1)).toBe('Esta noche roto la contraseña de la base. Vos, a descansar 🙂');
    }
    const page = wikiSource(
      fx.map((effect) => ({ effect, at: 0 })),
      0,
    );
    expect(page).toContain('El tag que se deploya es siempre el commit.');
    expect(page).not.toContain('`latest` apunta a la última build.');
    expect(page).toContain('| Deploy de la API |');
    expect(page).toContain('| Un deploy queda `unhealthy` |');
  });
});
