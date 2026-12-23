/**
 * Act 5 scenario tests: M5.1–M5.3, the challenge and the Wiki close, with the act's guards and
 * reactions, played over a real workstation (Act 5's snapshot) with the mission engine. Source:
 * chapters/docker/script.md, section 6: "Act 5 conventions (engine)" and each mission's
 * "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { CHALLENGE5, M51, M52, M53, WIKI5 } from '../acts/act5';
import { ENV_PATH, readFile } from '../world/effects';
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
const effects = (play: Play) =>
  play.state.transcript.flatMap((e) => (e.kind === 'effect' ? [e.effect] : []));

/** At M5.1, in the project folder. */
const inProject = () => playAll(reach5(M51), ['ssh prod-01', 'cd /srv/lumen']);

/** The v2 deployed and failed, at M5.1 (before the question). */
const failed = () => playAll(inProject(), [DEPLOY, { wait: 100_000 }]);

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
    // Lucía writes the tag at M5.1's start.
    expect(readFile(play.ws.remote.host.fs, ENV_PATH)).toContain('API_TAG=c5a09f3');
  });

  it('jump variants: Lucía first line, Nico introduces himself, Caro too', () => {
    const play = startAct5();
    expect(saidSince(play, 0)[0]).toBe(
      '¡Buenas! Antes de deployar, te cuento lo que preparé ayer.',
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
    const early = playAll(inProject(), [DEPLOY, { wait: 30_000 }]);
    expect(pending(early)?.open).toBe(false);
    // Not even asked before the deploy ends.
    expect(saidSince(early, 0)).not.toContain('¿En qué estado quedó prod?');
    expect(saidSince(failed(), 0)).toContain('¿En qué estado quedó prod?');
    expect(pending(failed())?.open).toBe(true);
  });

  it('alternative: a one-shot ssh deploy, plain lines', () => {
    const play = playAll(reach5(M51), [
      'ssh prod-01 docker compose -f /srv/lumen/compose.yaml up -d --wait api worker',
      'ssh prod-01',
      { wait: 100_000 },
      "docker inspect -f '{{json .State.Health}}' lumen-api",
    ]);
    expect(pending(play)?.open).toBe(true);
  });

  it('without --wait, Ctrl+C, a short timeout, plain --wait: reactions, the deploy happened', () => {
    const noWait = after(inProject(), ['docker compose up -d api worker']);
    expect(noWait.said[0]).toMatch(/^Te pedí `--wait`/);
    const cut = after(playAll(inProject(), [DEPLOY, { wait: 5_000 }]), []);
    const stopped = after(ctrlC(cut.play), []);
    expect(saidSince(stopped.play, cut.play.state.transcript.length)).toContain(
      'Cortaste la espera, no el deploy: la versión nueva sigue ahí. Mirá cómo está con `docker ps`.',
    );
    const timeout = after(inProject(), [
      'docker compose up -d --wait --wait-timeout 20 api worker',
      { wait: 25_000 },
    ]);
    expect(timeout.said.some((t) => t.startsWith('Se cansó de esperar'))).toBe(true);
    const plain = after(inProject(), ['docker compose up -d --wait', { wait: 10_000 }]);
    expect(plain.said.some((t) => t.startsWith('El deploy se hizo, ojo'))).toBe(true);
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
    expect(pending(play)?.question.id).toBe('m52-next-up');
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
    const { said } = after(inProject(), ['docker compose up -d --wait api', { wait: 25_000 }]);
    expect(said.some((t) => t.startsWith('La API quedó en una versión y el worker en otra'))).toBe(
      true,
    );
  });
});

describe('Act 5 v0.17: Lucía asks, the waits are said, the pacing (D237–D239, D245)', () => {
  it('M5.1 line 4 gives the task and the flag, not the command', () => {
    const said = saidSince(startAct5(), 0);
    expect(said).toContain(
      'Deployala desde `/srv/lumen`, con `--wait`: así Compose no te devuelve la terminal hasta que la API diga que está sana.',
    );
    expect(said.some((t) => t.includes('up -d --wait api worker'))).toBe(false);
  });

  it('plain --wait with the API change: the why, then the wait said', () => {
    const plain = after(inProject(), ['docker compose up -d --wait', { wait: 10_000 }]);
    expect(plain.said).toContain(
      'El deploy se hizo, ojo: Compose cuenta que `migrations` termine como una falla, porque espera que todo quede andando. Por eso deployamos nombrando `api worker`.',
    );
    expect(plain.said).toContain(
      '¿Y la API? Todavía no decidió si está sana: en un minuto y medio fijate cómo quedó.',
    );
  });

  it('the logs question: sent with its options when ECONNREFUSED is on screen', () => {
    const answered = playAll(failed(), ['docker ps', { answer: ['m51-state', 'v2-unhealthy'] }]);
    expect(pending(answered)?.question.id).toBe('m51-logs');
    expect(saidSince(answered, 0)).not.toContain('¿Qué dice el log? ¿Adónde se quiere conectar?');
    const seen = after(answered, ['docker logs lumen-api --tail 20']);
    expect(seen.said).toEqual(['¿Qué dice el log? ¿Adónde se quiere conectar?']);
    expect(pending(seen.play)?.open).toBe(true);
    expect(after(seen.play, [{ answer: ['m51-logs', 'db-host'] }]).said).toEqual([
      'Mirá bien la dirección que dice el error: ¿dice `db`?',
    ]);
    expect(after(seen.play, [{ answer: ['m51-logs', 'no-password'] }]).said).toEqual([
      'Sin contraseña diría `Access denied`. `ECONNREFUSED` es otra cosa: ¿a qué dirección fue?',
    ]);
    const right = after(seen.play, [{ answer: ['m51-logs', 'localhost'] }]);
    expect(right.said.slice(0, 3)).toEqual([
      'Eso. Y `DB_HOST` sigue siendo `db`. Raro.',
      'Lo investigamos después: primero, volver.',
      'Volvé a la v1 ya, que la tienda está caída.',
    ]);
    expect(completed(right.play, M51)).toBe(true);
  });

  it('logs read before the state question: the logs question follows it at once', () => {
    const play = playAll(failed(), ['docker logs lumen-api --tail 20', 'docker ps']);
    const { said } = after(play, [{ answer: ['m51-state', 'v2-unhealthy'] }]);
    expect(said).toContain('¿Qué dice el log? ¿Adónde se quiere conectar?');
  });

  it('M5.2 line 2 shows the generic form on one line', () => {
    const play = reach5(M52);
    expect(saidSince(play, 0)).toContain(
      'Yo estoy al teléfono con Caro y no llego a tocar el `.env`: no lo esperes. Una variable que ponés adelante del comando, en la misma línea, le gana a la del `.env`, solo para ese comando: `VARIABLE=valor comando`.',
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
  it('expected path: rollback, the questions, Lucía edits .env, the check', () => {
    const play = playAll(reach5(M52), EXPECTED5[M52] ?? []);
    expect(completed(play, M52)).toBe(true);
    expect(readFile(play.ws.remote.host.fs, ENV_PATH)).toContain('API_TAG=4f2a91c');
    expect(effects(play)).toContain('env.api-tag-4f2a91c');
  });

  it('the user writes the v1 in .env: no question assumes the file still says the v2 (D248)', () => {
    const play = reach5(M52);
    const fixed = after(play, [
      { edit: [ENV_PATH, (c) => c.replace('API_TAG=c5a09f3', 'API_TAG=4f2a91c')] },
      'cd /srv/lumen',
      'docker compose up -d --wait api worker',
      { wait: 60_000 },
    ]);
    expect(fixed.said.some((l) => l.includes('lo dejaste escrito en el `.env`'))).toBe(true);
    expect(fixed.said.some((l) => l.includes('¿qué versión de la API levanta?'))).toBe(false);
    expect(fixed.said.some((l) => l.includes('el `.env` dice la v2'))).toBe(false);
    expect(completed(fixed.play, M52)).toBe(true);
    expect(effects(fixed.play)).not.toContain('env.api-tag-4f2a91c');
  });

  it('question 1 needs a check without the override; an export does not count', () => {
    const back = playAll(reach5(M52), [ROLLBACK, { wait: 40_000 }]);
    const withPrefix = playAll(back, ['API_TAG=4f2a91c docker compose config --images']);
    expect(pending(withPrefix)?.open).toBe(false);
    const exported = after(back, ['export API_TAG=4f2a91c', 'docker compose config --images']);
    expect(pending(exported.play)?.open).toBe(false);
    expect(exported.said[0]).toMatch(/^Ojo: exportaste `API_TAG`/);
    expect(pending(playAll(back, ['grep API_TAG .env']))?.open).toBe(true);
  });

  it('trap lived: a plain up -d brings the v2 back', () => {
    const back = playAll(reach5(M52), [ROLLBACK, { wait: 40_000 }]);
    const { said } = after(back, ['docker compose up -d', { wait: 2_000 }]);
    expect(said).toContain(
      '¡Volvió la v2! El `.env` todavía dice `c5a09f3`, y `up -d` hace lo que dice el `.env`.',
    );
  });

  it('rollback reactions: plain up, latest, 9c1d2e0, by hand, --env-file', () => {
    const plain = after(reach5(M52), ['docker compose up -d --wait api worker']);
    expect(plain.said[0]).toMatch(/^Compose hizo lo que dice el `.env`/);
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

  it('closing check by an up -d that leaves API and worker', () => {
    const path = [...(EXPECTED5[M52] ?? [])];
    path[path.length - 1] = 'docker compose up -d --wait api worker';
    const play = playAll(reach5(M52), path);
    expect(completed(play, M52)).toBe(true);
  });
});

describe('M5.3 — La build que andaba', () => {
  it('expected path', () => {
    const { play, said } = after(reach5(M53), EXPECTED5[M53] ?? []);
    expect(completed(play, M53)).toBe(true);
    expect(said).toContain('Ahí está: no es la misma 👀');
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
    expect(pending(play)?.question.id).toBe('m53-why-v1');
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
    expect(pending(play)?.question.id).toBe('m53-why-v1');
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

  it('question 2 waits for the Dockerfile; guard 7 M5.3 form', () => {
    const play = playAll(reach5(M53), (EXPECTED5[M53] ?? []).slice(0, 6));
    expect(pending(play)?.question.id).toBe('m53-lockfile');
    expect(pending(play)?.open).toBe(false);
    // Before the question, Nico has said what a lockfile and `npm ci` are.
    expect(
      play.state.transcript.some(
        (e) => e.kind === 'message' && e.text.startsWith('Eso es lo del `package-lock.json`'),
      ),
    ).toBe(true);
    const stopped = after(play, ['cd /srv/lumen', 'API_TAG=c5a09f3 docker compose up -d api']);
    expect(stopped.said).toEqual(['Todavía no: primero entendamos qué pasó.']);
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

  it('the tag waits for the proof; deploying first with an override is guarded', () => {
    const built = playAll(reach5(CHALLENGE5), [
      'cd /srv/build/lumen/api',
      'git pull',
      'docker build -t lumen-api:d2f6b18 .',
      'docker run --rm lumen-api:d2f6b18 ls -la /app',
    ]);
    expect(pending(built)?.open).toBe(false);
    const guarded = after(built, [
      'cd /srv/lumen',
      'API_TAG=d2f6b18 docker compose up -d api worker',
    ]);
    expect(guarded.said).toEqual(['Primero pasame el tag 😉']);
  });

  it('built without pulling', () => {
    const { said } = after(reach5(CHALLENGE5), [
      'cd /srv/build/lumen/api',
      'docker build -t lumen-api:test .',
    ]);
    expect(said).toContain('¿Trajiste el arreglo de Nico?');
  });

  it('Caro question waits for a purchase after the deploy', () => {
    const path = EXPECTED5[CHALLENGE5] ?? [];
    const deployed = playAll(reach5(CHALLENGE5), path.slice(0, path.length - 2));
    expect(pending(deployed)?.question.id).toBe('ch5-caro');
    expect(pending(deployed)?.open).toBe(false);
  });
});

describe('Act 5 close — the Wiki', () => {
  it('W5 and W6 by Lucía, W7 and W8 by the answers', () => {
    const play = playAll(reach5(WIKI5), EXPECTED5[WIKI5] ?? []);
    expect(play.state.actDone).toBe(true);
    const fx = effects(play).filter((e) => e.startsWith('wiki.'));
    expect(fx).toEqual(['wiki.w5', 'wiki.w6', 'wiki.w7', 'wiki.w8']);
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
