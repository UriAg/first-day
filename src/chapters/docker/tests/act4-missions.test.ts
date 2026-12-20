/**
 * Act 4 scenario tests: M4.1, M4.2, the challenge and the act close, with the act's guards and
 * reactions, played over a real workstation (Act 4's snapshot) with the mission engine. Source:
 * chapters/docker/script.md, section 5: "Act 4 conventions (engine)" and each mission's
 * "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { requestHint, shownHints } from '../../../engine';
import { dockerChapter } from '../index';
import { CHALLENGE4, CLOSE4, M41, M42 } from '../acts/act4';
import { readFile } from '../world/effects';
import {
  EXPECTED4,
  missionId,
  pending,
  playAll,
  reach4,
  linesSince,
  saidSince,
  startAct4,
  type Action,
  type Play,
} from './harness';
import { LUMEN } from '../../../companies/lumen';
import { TEAM } from '../events';

const STOPPED = 'simulador: Lucía te frenó antes de que corriera: no se ejecutó.\n';
const LATEST =
  'Ojo: `latest` era la v1, y ahora apunta a lo que construiste. Si alguien vuelve «a `latest`», vuelve a esto. Devolvelo a la v1: `docker tag lumen-api:4f2a91c lumen-api:latest`. (Sí, la wiki dice que `latest` apunta a la última build: eso lo corregimos hoy.)';
const ROLLBACK = '¡Epa! Esas son las versiones para volver atrás. Hoy no se borran 😉';
const COMMIT_TAG =
  '¡Pará! Ese tag dice un commit, y esa imagen es de otro: el nombre dejaría de decir qué hay adentro. Cada build, su commit.';
const LEAKY = '¡No! Esa es la imagen con el `.env` adentro: esa no va a producción.';
const MORNING =
  'Todavía no deployamos 🙂 A la mañana la imagen; el deploy es después del almuerzo.';
const ENV_INSIDE =
  'Eso. Ese `.env` lo dejé yo en agosto, cuando probé la API a mano desde esa carpeta 🤦‍♀️ Tiene la contraseña de la base de producción.';
const SEE_SOMETHING = '¿Ves algo en esa lista que no tendría que estar en una imagen?';
const NAME_IT: Action = { answer: ['m42-env', 'env'] };

function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

const completed = (play: Play, id: string) => play.state.completed.includes(id);
const tagsOf = (play: Play, tag: string) =>
  play.ws.remote.world.images.find((i) => i.tags.includes(tag));

/** At M4.1, connected and in the clone. */
const inClone = () => playAll(reach4(M41), ['ssh prod-01', 'cd /srv/build/lumen/api']);

describe('Act 4 snapshot', () => {
  it('starts on Thursday 09:30 with the clone at b81e4d7 and the v1 running', () => {
    const play = startAct4();
    expect(new Date(play.ws.remote.world.now).toISOString()).toBe('2025-12-11T09:30:00.000Z');
    expect(missionId(play)).toBe(M41);
    expect(play.state.manual).toContain('docker-build');
    const { play: p } = after(play, [
      'ssh prod-01',
      'cd /srv/build/lumen/api',
      'git log --oneline -1',
    ]);
    expect(p.output).toContain('b81e4d7');
    expect(p.output).toContain('api: cupones de descuento en el checkout');
  });
});

describe('M4.1 — La v2, con nombre y apellido', () => {
  it('expected path: build with the commit tag, then the question', () => {
    const play = playAll(reach4(M41), EXPECTED4[M41] ?? []);
    expect(completed(play, M41)).toBe(true);
    expect(saidSince(play, 0)).toContain(
      'Y viste que tardó poco: casi todos los pasos dicen `CACHED`. Docker reusó lo que ya tenía de builds anteriores.',
    );
  });

  it('the question waits for the image', () => {
    const play = inClone();
    expect(pending(play)?.open).toBe(false);
    const built = playAll(play, ['docker build -t lumen-api:b81e4d7 .']);
    expect(pending(built)?.open).toBe(true);
  });

  it('«¡Bien!» is not said before the image exists', () => {
    const ASK = '¡Bien! Una pregunta de las de Lucía: ¿por qué el commit y no `latest`?';
    const play = inClone();
    expect(saidSince(play, 0)).not.toContain(ASK);
    const built = after(play, ['docker build -t lumen-api:b81e4d7 .']);
    expect(built.said).toContain(ASK);
  });

  it('docker build -h prints the help and Lucía says nothing about a build', () => {
    const help = after(inClone(), ['docker build -h']);
    expect(help.said).toEqual([]);
  });

  it('alternative paths: $(git rev-parse), an absolute context from anywhere, --no-cache', () => {
    for (const line of [
      'docker build -t lumen-api:$(git rev-parse --short HEAD) .',
      'cd ~ && docker build -t lumen-api:b81e4d7 /srv/build/lumen/api',
      'docker build --progress=plain -f /srv/build/lumen/api/Dockerfile -t lumen-api:b81e4d7 .',
    ]) {
      const play = playAll(inClone(), [
        line,
        { answer: ['m41-why-commit', 'commit-stays'] },
        { wait: 10_000 },
      ]);
      expect(completed(play, M41), line).toBe(true);
    }
    const noCache = after(inClone(), [
      'docker build --no-cache -t lumen-api:b81e4d7 .',
      { answer: ['m41-why-commit', 'commit-stays'] },
    ]);
    expect(noCache.said).toContain(
      'Y como usaste `--no-cache`, corrió todo de cero: por eso tardó más. Sin eso, casi todos los pasos salen `CACHED`, reusados de builds anteriores.',
    );
  });

  it('trap: latest moved; the question waits until it goes back to the v1', () => {
    const moved = after(inClone(), ['docker build -t lumen-api:b81e4d7 -t lumen-api:latest .']);
    expect(moved.said).toContain(LATEST);
    expect(pending(moved.play)?.open).toBe(false);
    expect(pending(moved.play)?.disabledText).toBe('Primero devolvé `latest` a la v1.');
    const again = after(moved.play, ['docker build -t lumen-api .']);
    expect(again.said).toEqual(['`latest` se volvió a mover 😉']);
    const back = playAll(again.play, [
      'docker tag lumen-api:4f2a91c lumen-api:latest',
      { answer: ['m41-why-commit', 'commit-stays'] },
      'ls',
    ]);
    expect(completed(back, M41)).toBe(true);
  });

  it('trap avoided: a commit-only tag does not move latest', () => {
    const play = playAll(inClone(), ['docker build -t lumen-api:b81e4d7 .']);
    expect(saidSince(play, 0)).not.toContain(LATEST);
  });

  it('reactions: no tag, another tag, full SHA (which counts)', () => {
    const none = after(inClone(), ['docker build .']);
    expect(none.said[0]).toMatch(/^La construiste, pero sin nombre/);
    const other = after(inClone(), ['docker build -t lumen-api:nueva .']);
    expect(other.said).toContain(
      'Anda, pero `nueva` no le dice a nadie qué commit es. La convención es el commit corto.',
    );
    expect(pending(other.play)?.open).toBe(false);
    const full = after(inClone(), ['docker build -t lumen-api:$(git rev-parse HEAD) .']);
    expect(full.said[0]).toMatch(/^Vale, pero la convención es el corto/);
    expect(pending(full.play)?.open).toBe(true);
  });

  it('reactions: wrong folder, literal placeholder, push, git on the notebook', () => {
    const wrong = after(reach4(M41), ['ssh prod-01', 'docker build -t lumen-api:b81e4d7 .']);
    expect(wrong.said).toContain(
      'El Dockerfile de la API está en `/srv/build/lumen/api`: el build se hace desde ahí.',
    );
    const placeholder = after(inClone(), ['docker build -t lumen-api:<commit> .']);
    expect(placeholder.said[0]).toMatch(/^😅 `<commit>` es para que pongas/);
    const push = after(inClone(), ['docker push lumen-api:4f2a91c']);
    expect(push.said[0]).toMatch(/^No tenemos registry/);
    const git = after(reach4(M41), ['git log']);
    expect(git.said).toContain('El repo está clonado en prod-01, en `/srv/build/lumen`.');
  });

  it('the opening says the repo is a monorepo, and why the web keeps its own commit', () => {
    const said = reach4(M41).state.transcript.flatMap((e) =>
      e.kind === 'message' ? [e.text] : [],
    );
    expect(said).toContainEqual(expect.stringMatching(/es un monorepo, un solo repo con la API/));
    expect(said).toContainEqual(expect.stringMatching(/así que la web se queda con el suyo\.$/));
  });

  it('guard 5: a commit tag on another commit image', () => {
    const play = playAll(inClone(), ['docker build -t lumen-api:b81e4d7 .']);
    const stopped = after(play, ['docker tag lumen-api:b81e4d7 lumen-api:4f2a91c']);
    expect(stopped.play.output).toBe(STOPPED);
    expect(stopped.said).toEqual([COMMIT_TAG]);
    const build = after(play, ['docker build -t lumen-api:9c1d2e0 .']);
    expect(build.said).toEqual([COMMIT_TAG]);
    // Moving latest is never guarded; a retag with its own commit neither.
    const ok = after(play, ['docker tag lumen-api:b81e4d7 lumen-api:$(git rev-parse HEAD)']);
    expect(ok.play.output).not.toBe(STOPPED);
  });

  it('guard 3: rollback images are not removed, the day ones are', () => {
    const play = playAll(inClone(), ['docker build -t lumen-api:b81e4d7 .']);
    for (const line of ['docker rmi lumen-api:4f2a91c', 'docker image rm lumen-web:9c1d2e0']) {
      const stopped = after(play, [line]);
      expect(stopped.said, line).toEqual([ROLLBACK]);
    }
    const ok = playAll(play, ['docker rmi lumen-api:b81e4d7']);
    expect(tagsOf(ok, 'lumen-api:b81e4d7')).toBeUndefined();
  });

  it('guard 7: no deploy in the morning; a plain up -d runs', () => {
    const play = playAll(inClone(), ['docker build -t lumen-api:b81e4d7 .', 'cd /srv/lumen']);
    const stopped = after(play, ['API_TAG=b81e4d7 docker compose up -d']);
    expect(stopped.said).toEqual([MORNING]);
    const plain = after(play, ['docker compose up -d']);
    expect(plain.play.output).not.toBe(STOPPED);
  });

  it('hints: three levels', () => {
    let state = reach4(M41).state;
    for (let i = 0; i < 3; i++) state = requestHint(dockerChapter, state);
    expect(shownHints(dockerChapter, state, startAct4().ws.remote.world)).toHaveLength(3);
  });
});

describe('M4.2 — ¿Qué se metió?', () => {
  it('expected path: look inside, the questions, rmi', () => {
    const start = reach4(M42);
    const { play, said } = after(start, EXPECTED4[M42] ?? []);
    expect(said).toContain(ENV_INSIDE);
    expect(completed(play, M42)).toBe(true);
    expect(missionId(play)).toBe(CHALLENGE4);
  });

  it('D237: a listing with the .env asks the user to name it, options at once', () => {
    const { play, said } = after(reach4(M42), ['docker run --rm lumen-api:b81e4d7 ls -la /app']);
    expect(said).toEqual([SEE_SOMETHING]);
    expect(pending(play)?.question.id).toBe('m42-env');
    expect(pending(play)?.open).toBe(true);
    expect(pending(play)?.options.map((o) => o.text)).toEqual([
      '`.env`',
      '`.env.example`',
      '`node_modules`',
      '`test`',
    ]);
    expect(after(play, [{ answer: ['m42-env', 'env-example'] }]).said).toEqual([
      'Ese es el ejemplo del repo, sin valores de verdad. ¿Hay otro parecido?',
    ]);
    expect(after(play, [{ answer: ['m42-env', 'node-modules'] }]).said).toEqual([
      'Son las librerías: la app las necesita para correr. Buscá algo que no sea de la app.',
    ]);
    expect(after(play, [{ answer: ['m42-env', 'test'] }]).said).toEqual([
      'Los tests no hacen falta en producción, es cierto, pero no tienen nada secreto. ¿Hay algo que sí?',
    ]);
    const named = after(play, [NAME_IT]);
    expect(named.said.slice(0, 3)).toEqual([
      ENV_INSIDE,
      'Git lo ignora, así que nadie lo vio nunca. Pero `COPY . .` no le pregunta a git: copia lo que hay en la carpeta.',
      '😬 Perdón, ni sabía que estaba ahí. Fácil: agrego `RUN rm .env` al final del Dockerfile y listo, ¿no?',
    ]);
  });

  it('D237: a cat of the .env before any listing skips the question', () => {
    const { play, said } = after(reach4(M42), ['docker run --rm lumen-api:b81e4d7 cat /app/.env']);
    expect(said).toContain(ENV_INSIDE);
    expect(said).not.toContain(SEE_SOMETHING);
    expect(pending(play)?.question.id).toBe('m42-rm');
  });

  it('question 1 waits for the state step and for history', () => {
    const looked = playAll(reach4(M42), ['docker run --rm lumen-api:b81e4d7 ls -la /app', NAME_IT]);
    expect(pending(looked)?.question.id).toBe('m42-rm');
    expect(pending(looked)?.open).toBe(false);
    const open = playAll(looked, ['docker history --no-trunc lumen-api:b81e4d7']);
    expect(pending(open)?.open).toBe(true);
  });

  it('alternative looks inside: --entrypoint, an interactive shell, cat', () => {
    for (const actions of [
      ['docker run --rm --entrypoint ls lumen-api:b81e4d7 -la /app', NAME_IT],
      ['docker run --rm -it lumen-api:b81e4d7 sh', 'ls -la', NAME_IT, 'exit'],
      ['docker run --rm lumen-api:b81e4d7 cat /app/.env'],
    ] as Action[][]) {
      const { said } = after(reach4(M42), actions);
      expect(said, JSON.stringify(actions)).toContain(ENV_INSIDE);
    }
  });

  it('dotfiles hidden and the v1 comparison', () => {
    const { play, said } = after(reach4(M42), [
      'ls',
      'docker run --rm lumen-api:4f2a91c ls -la /app',
    ]);
    expect(said).toContain(
      '`ls` solo no muestra los archivos que empiezan con punto. `ls -la` muestra todo.',
    );
    expect(said).toContain('La v1 copiaba solo `src` y `tsconfig.json`. Mirá ahora la `b81e4d7`.');
    expect(saidSince(play, 0)).not.toContain(ENV_INSIDE);
  });

  it('guard 6 once the .env was seen; before, guard 7', () => {
    const before = after(reach4(M42), ['cd /srv/lumen', 'API_TAG=b81e4d7 docker compose up -d']);
    expect(before.said).toEqual([MORNING]);
    const seen = playAll(reach4(M42), [
      'docker run --rm lumen-api:b81e4d7 ls -la /app',
      'cd /srv/lumen',
    ]);
    expect(after(seen, ['API_TAG=b81e4d7 docker compose up -d']).said).toEqual([LEAKY]);
    expect(after(seen, ['docker run -d lumen-api:b81e4d7']).said).toEqual([LEAKY]);
  });

  it('dead end: removed too early, rebuilt from the cache', () => {
    const { play, said } = after(reach4(M42), ['docker rmi lumen-api:b81e4d7']);
    expect(said[0]).toMatch(/^La borraste antes de mirarla/);
    const done = playAll(play, [
      'docker build -t lumen-api:b81e4d7 .',
      ...(EXPECTED4[M42] ?? []).slice(2),
    ]);
    expect(completed(done, M42)).toBe(true);
  });

  it('an untagged leftover of the build keeps the mission open', () => {
    // Only a build without -t leaves an untagged image (D165).
    const play = playAll(reach4(M42), ['docker build .', ...(EXPECTED4[M42] ?? [])]);
    expect(completed(play, M42)).toBe(false);
    expect(saidSince(play, 0)).toContain(
      'Queda otra de esa misma build, sin nombre: `docker images -a` la muestra.',
    );
  });

  it('reactions: container left over, running by hand, exec instead of run', () => {
    const left = after(reach4(M42), ['docker run lumen-api:b81e4d7 ls /app', { wait: 21_000 }]);
    expect(left.said.some((t) => t.startsWith('Ese `docker run` dejó un contenedor parado.'))).toBe(
      true,
    );
    const hand = after(reach4(M42), ['docker run -d --name prueba lumen-api:b81e4d7']);
    expect(hand.said[0]).toMatch(/^Eso arranca la API entera/);
    const exec = after(reach4(M42), ['docker exec lumen-api ls -la /app']);
    expect(exec.said[0]).toMatch(/^Ese es el contenedor que corre, de la v1/);
  });

  it('already removed before question 2: Lucía says so', () => {
    const play = playAll(reach4(M42), [
      'docker run --rm lumen-api:b81e4d7 ls -la /app',
      NAME_IT,
      'docker history lumen-api:b81e4d7',
      { answer: ['m42-rm', 'copy-layer'] },
      'docker rmi lumen-api:b81e4d7',
    ]);
    const { said } = after(play, [{ answer: ['m42-rotate', 'rotate'] }]);
    expect(said).toContain('Y veo que la de acá ya la borraste 👌');
  });
});

describe("Nico's line and the challenge's message", () => {
  it('Lucía finds the .env in the team channel, and Nico answers there', () => {
    const start = reach4(M42);
    const play = playAll(start, ['docker run --rm lumen-api:b81e4d7 ls -la /app', NAME_IT]);
    const lines = linesSince(play, start.state.transcript.length);
    const found = lines.findIndex((l) => l.text.startsWith('Eso. Ese `.env`'));
    expect(found).toBeGreaterThan(-1);
    const nicoLine = lines.slice(found).find((l) => l.from === LUMEN.people.nico.id);
    expect(nicoLine?.text).toMatch(/Fácil: agrego `RUN rm \.env`/);
    expect(lines.slice(found).every((l) => l.to === TEAM)).toBe(true);
  });

  it('the task and the tag question are one message', () => {
    const { said } = after(reach4(M42), EXPECTED4[M42] ?? []);
    const asks = said.filter((t) => t.includes('qué tag anoto'));
    expect(asks).toHaveLength(1);
    expect(asks[0]).toMatch(/^Traelo, construí la imagen/);
  });
});

describe('Act 4 pacing (D238) and M4.2’s opening (D237)', () => {
  it('Nico arrives on the next command or 10 s after M4.1’s closing, Lucía in one message', () => {
    const answered = playAll(reach4(M41), (EXPECTED4[M41] ?? []).slice(0, -1));
    expect(missionId(answered)).toBe(M41);
    const waited = after(answered, [{ wait: 9_000 }]);
    expect(missionId(waited.play)).toBe(M41);
    const opened = after(answered, ['docker images']);
    expect(missionId(opened.play)).toBe(M42);
    expect(opened.said).toEqual([
      '¡Hola! Soy Nico, del equipo de la API 👋 ¡Gracias por buildear la v2!',
      'Un detalle: en esta versión simplifiqué el Dockerfile. Antes listaba carpeta por carpeta; ahora es `COPY . .` y listo 😎',
      'Mmm… ¿y qué copia `COPY . .`, exactamente? Fijate qué terminó adentro de la imagen, que ya está en staging 😬',
    ]);
  });

  it('the challenge opens on the next command or 10 s after M4.2’s closing', () => {
    const done = playAll(reach4(M42), (EXPECTED4[M42] ?? []).slice(0, -1));
    expect(missionId(done)).toBe(M42);
    expect(saidSince(done, 0)).toContain(
      'Listo. Dos cosas para la wiki: el `.gitignore` no cuida las imágenes, y lo que entra en una capa no sale más.',
    );
    expect(missionId(playAll(done, [{ wait: 10_000 }]))).toBe(CHALLENGE4);
  });
});

describe('Act 4 challenge — El arreglo de Nico', () => {
  it('expected path, without hints', () => {
    const play = playAll(reach4(CHALLENGE4), EXPECTED4[CHALLENGE4] ?? []);
    expect(completed(play, CHALLENGE4)).toBe(true);
    expect(play.state.hints[CHALLENGE4]).toBeUndefined();
  });

  it('built without pulling: a reaction, and nothing to answer', () => {
    const { play, said } = after(reach4(CHALLENGE4), ['docker build -t lumen-api:c5a09f3 .']);
    expect(said).toContain('¿Trajiste el cambio de Nico?');
    expect(pending(play)?.open).toBe(false);
  });

  it('tagged and not looked at', () => {
    const { said } = after(reach4(CHALLENGE4), [
      'git pull',
      'docker build -t lumen-api:c5a09f3 .',
      { wait: 61_000 },
    ]);
    expect(said).toContain('¿Y por dentro? 😉');
  });

  it('a wrong tag gets a short reply', () => {
    const play = playAll(reach4(CHALLENGE4), (EXPECTED4[CHALLENGE4] ?? []).slice(0, 3));
    const { said } = after(play, [{ answer: ['ch4-tag', 'b81e4d7'] }]);
    expect(said).toEqual(['Esa es la del `.env` adentro 😬']);
  });
});

describe('Act 4 close — what Nico changed', () => {
  it('the question waits for a read of the fix; the answer deletes the stray .env', () => {
    const start = reach4(CLOSE4);
    expect(pending(start)?.open).toBe(false);
    const play = playAll(start, EXPECTED4[CLOSE4] ?? []);
    expect(play.state.actDone).toBe(true);
    expect(readFile(play.ws.remote.host.fs, '/srv/build/lumen/api/.env')).toBeUndefined();
    expect(play.state.manual).toContain('keep-out');
  });
});
