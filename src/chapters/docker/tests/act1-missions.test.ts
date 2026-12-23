/**
 * Act 1 scenario tests: the Prologue's checklist and M1.1–M1.7 and the challenge, played over a
 * real workstation with the mission engine. Source: chapters/docker/script.md, "Prologue —
 * executable detail", "Act 1 conventions (engine)" and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { guard, requestHint, shownHints } from '../../../engine';
import type { CommandEvent } from '../../../simulators/docker';
import { look } from '../acts/look';
import { dockerChapter } from '../index';
import { MANUAL } from '../manual';
import { WIKI_ONBOARDING_URL } from '../wiki';
import {
  EXPECTED,
  browse,
  desk,
  missionId,
  otherTerminal,
  pending,
  playAll,
  reach,
  reply,
  saidSince,
  sh,
  start,
  type Action,
  type Play,
} from './harness';

const READ_ONLY =
  '¡Epa! Hoy es de reconocimiento: mirá todo lo que quieras, pero no toques nada todavía. Regla de oro número 1 de la wiki 😉';
const NOTEBOOK_NUDGE =
  'Ojo, esa terminal está en tu notebook 🙂 Docker está en prod-01: entrá primero con `ssh prod-01`.';

/** Runs the actions and returns what Lucía said meanwhile. */
function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

const isOpen = (play: Play) => pending(play)?.open ?? false;
const completed = (play: Play, id: string) => play.state.completed.includes(id);

/** A wrong option: Lucía's reply, the option marked as tried, the mission still open. */
function expectWrong(play: Play, questionId: string, optionId: string, first: unknown): Play {
  const { play: next, said } = after(play, [{ answer: [questionId, optionId] }]);
  expect(said[0]).toEqual(first);
  expect(pending(next)?.question.id).toBe(questionId);
  expect(pending(next)?.tried).toContain(optionId);
  return next;
}

// --- Prologue ---------------------------------------------------------------------------------

describe('Prologue — Primeros pasos', () => {
  it('reading Lucía and connecting is enough: `help` and the Manual are optional (D249)', () => {
    const only = (EXPECTED['P.1'] ?? []).filter(
      (a) => a !== 'help' && !(typeof a === 'object' && JSON.stringify(a).includes('manual')),
    );
    expect(only.length).toBeLessThan((EXPECTED['P.1'] ?? []).length);
    expect(missionId(playAll(start(), only))).toBe('P.2');
  });

  it('Lucía opens with her three lines and the checklist has four steps', () => {
    const play = start();
    expect(missionId(play)).toBe('P.1');
    expect(saidSince(play, 0)).toEqual([
      '¡Hola! Soy Lucía, la tech lead del equipo. ¡Qué bueno tenerte en Lumen!',
      'Ya tenés acceso a prod-01, nuestro servidor de producción. Entrás por SSH desde la Terminal: `ssh prod-01`.',
      `Antes de tocar nada, leé la página de onboarding de nuestra Wiki. Es cortita: ${WIKI_ONBOARDING_URL}`,
    ]);
    expect(play.state.manual).toEqual(['what-is-docker']);
  });

  it('the steps can be done in any order; then the quick reply starts M1.1', () => {
    const reversed = [...(EXPECTED['P.1'] ?? [])].reverse();
    // `ssh prod-01` before `help`: `help` on the server counts too.
    const { play, said } = after(start(), reversed);
    expect(missionId(play)).toBe('P.2');
    expect(said).toContain('¿Cómo vas? ¿Pudiste entrar a prod-01?');
    expect(pending(play)?.options.map((o) => o.text)).toEqual(['Sí, ya entré']);

    const go = after(play, EXPECTED['P.2'] ?? []);
    expect(go.play.state.act).toBe(1);
    expect(missionId(go.play)).toBe('M1.1');
    expect(go.said).toEqual([
      '¡Bien! Primera tarea, tranqui.',
      'Para arrancar, fijate qué hay corriendo en prod-01.',
    ]);
    // One question at a time: Lucía asks once the user has looked.
    expect(after(go.play, ['docker ps']).said).toEqual(['¿Cuántos contenedores hay corriendo?']);
  });

  it('a one-shot `ssh prod-01 <command>` also checks the connection step', () => {
    const play = sh(start(), 'ssh prod-01 hostname');
    expect(play.state.manual).toContain('ssh-notebook-vs-server');
  });

  it('the first connection unlocks the SSH entry of the Manual', () => {
    const play = sh(start(), 'ssh prod-01');
    expect(play.state.manual).toEqual(['what-is-docker', 'ssh-notebook-vs-server']);
  });

  it('docker on the notebook gets the nudge', () => {
    const { play, said } = after(start(), ['docker ps']);
    expect(play.exitCode).toBe(127);
    expect(said).toEqual([NOTEBOOK_NUDGE]);
  });

  it('the hints are about the checklist, conceptual first', () => {
    let play = start();
    play = { ...play, state: requestHint(dockerChapter, play.state) };
    expect(shownHints(dockerChapter, play.state)[0]).toMatch(
      /^Lo que falta está en «Primeros pasos»/,
    );
  });
});

// --- Act 1 conventions --------------------------------------------------------------------------

describe('Act 1 — read-only guard', () => {
  const at = () => reach('M1.1');

  it.each([
    'docker restart lumen-api',
    'docker container restart lumen-api',
    'docker compose -p lumen restart',
    'docker image prune -a',
    'docker rmi lumen-api:9c1d2e0',
    'docker stop lumen-web',
    'docker exec -d lumen-api sh',
    'ssh prod-01 docker restart lumen-api',
  ])('%s does not run', (line) => {
    const play = at();
    expect(guard(dockerChapter, play.state, play.ws.remote.world, line)?.id).toBe('read-only');
    const { play: next, said } = after(play, [line]);
    expect(next.output).toBe(
      'simulador: en el Acto 1 este comando está deshabilitado: no se ejecutó.\n',
    );
    expect(said).toEqual([READ_ONLY]);
    expect(next.ws.remote.world).toBe(play.ws.remote.world);
  });

  it('docker compose -p lumen down gets the extra warning', () => {
    const play = at();
    const stop = guard(
      dockerChapter,
      play.state,
      play.ws.remote.world,
      'docker compose -p lumen down',
    );
    expect(stop?.id).toBe('never-compose-down');
    const { said } = after(play, ['docker compose -p lumen down']);
    expect(said).toEqual([
      READ_ONLY,
      'Y ese en particular, nunca en prod sin avisar: baja todo, incluida la base.',
    ]);
  });

  it.each([
    'docker ps',
    'docker inspect lumen-api',
    'docker exec lumen-api printenv',
    'docker logs -f lumen-api',
  ])('%s is allowed', (line) => {
    const play = at();
    expect(guard(dockerChapter, play.state, play.ws.remote.world, line)).toBeNull();
  });

  it('the notebook nudge fires again in a later mission', () => {
    const play = sh(reach('M1.3'), 'exit');
    const { said } = after(play, ['docker images']);
    expect(said).toEqual([NOTEBOOK_NUDGE]);
  });
});

describe('look: commands read by meaning', () => {
  const at = reach('M1.1');
  const world = at.ws.remote.world;
  const event = (raw: string, cwd = '/home/dev', exitCode = 0): CommandEvent => ({
    type: 'command.executed',
    raw,
    argv: raw.split(' '),
    exitCode,
    cwd,
  });
  const api = world.containers.find((c) => c.name === 'lumen-api');

  it('aliases count as the short form', () => {
    expect(look(event('docker container ls -a'), world)?.kind).toBe('ps');
    expect(look(event('docker image list'), world)?.kind).toBe('images');
    expect(look(event('docker container inspect lumen-api'), world)?.containers).toEqual([
      'lumen-api',
    ]);
  });

  it('a container by full ID or unique prefix', () => {
    expect(look(event(`docker inspect ${api?.id ?? ''}`), world)?.containers).toEqual([
      'lumen-api',
    ]);
    expect(look(event(`docker logs -f ${api?.id.slice(0, 4) ?? ''}`), world)?.containers).toEqual([
      'lumen-api',
    ]);
  });

  it('compose resolves project lumen from the cwd, -p, -f or --project-directory', () => {
    expect(look(event('docker compose ps', '/srv/lumen'), world)?.project).toBe('lumen');
    expect(look(event('docker compose -p lumen ps'), world)?.project).toBe('lumen');
    expect(look(event('docker compose -f /srv/lumen/compose.yaml ps'), world)?.project).toBe(
      'lumen',
    );
    expect(look(event('docker compose --project-directory /srv/lumen ps'), world)?.project).toBe(
      'lumen',
    );
    expect(look(event('docker compose ps', '/home/dev'), world)?.project).toBeUndefined();
    expect(look(event('docker compose -p other ps', '/srv/lumen'), world)?.project).toBe('other');
  });

  it('compose logs and exec name the service’s container', () => {
    const logs = look(event('docker compose logs -f api', '/srv/lumen'), world);
    expect(logs?.kind).toBe('compose logs');
    expect(logs?.containers).toEqual(['lumen-api']);
    const exec = look(event('docker compose -p lumen exec api printenv DB_HOST'), world);
    expect(exec?.containers).toEqual(['lumen-api']);
    expect(exec?.command).toEqual(['printenv', 'DB_HOST']);
  });
});

// --- M1.1 ---------------------------------------------------------------------------------------

describe('M1.1 — ¿Qué hay corriendo?', () => {
  it('the options appear only after a listing on prod-01', () => {
    let play = reach('M1.1');
    expect(isOpen(play)).toBe(false);
    play = sh(play, 'ls');
    expect(isOpen(play)).toBe(false);
    play = sh(play, 'docker ps');
    expect(isOpen(play)).toBe(true);
  });

  it('docker ps on the notebook does not count (and gets the nudge)', () => {
    const play = sh(reach('M1.1'), 'exit');
    const { play: next, said } = after(play, ['docker ps']);
    expect(said).toEqual([NOTEBOOK_NUDGE]);
    expect(isOpen(next)).toBe(false);
  });

  it.each([
    ['one-shot from the notebook', ['exit', 'ssh prod-01 docker ps']],
    ['an alias', ['docker container ls']],
    ['any flags', ["docker ps --format '{{.Names}}'"]],
    ['compose ps from the project', ['cd /srv/lumen', 'docker compose ps']],
  ])('%s opens the question', (_name, lines) => {
    expect(isOpen(playAll(reach('M1.1'), lines))).toBe(true);
  });

  it('wrong answers get their reply; 5 closes the mission', () => {
    let play = sh(reach('M1.1'), 'docker ps');
    // Six containers only show up with the stopped ones: the option comes with `ps -a`.
    const offered = () => pending(play)?.options.map((o) => o.id);
    expect(offered()).toEqual(['5', '1']);
    play = sh(play, 'docker ps -a');
    expect(offered()).toEqual(['5', '6', '1']);
    play = expectWrong(
      play,
      'm11-running',
      '6',
      'Seis contenedores hay, sí (y seis servicios en la wiki), pero ¿están todos corriendo? Mirá bien la columna STATUS.',
    );
    play = expectWrong(
      play,
      'm11-running',
      '1',
      '`lumen-web` es el único con un puerto publicado al servidor, pero no el único que corre. Contá las filas de `docker ps`.',
    );
    const { play: done, said } = after(play, [{ answer: ['m11-running', '5'] }]);
    expect(said[0]).toMatch(/^Eso: web, api, worker, redis y db\./);
    expect(completed(done, 'M1.1')).toBe(true);
    expect(done.state.manual).toEqual(
      expect.arrayContaining(['what-is-a-container', 'reading-docker-ps']),
    );
    expect(missionId(done)).toBe('M1.2');
  });
});

// --- M1.2 ---------------------------------------------------------------------------------------

describe('M1.2 — ¿Hay algo que no esté corriendo?', () => {
  const ASK = '¿Está roto `lumen-migrations`?';

  it('the question is sent with its options once lumen-migrations is seen', () => {
    const play = reach('M1.2');
    expect(saidSince(play, play.state.transcript.length - 2)).toEqual([
      'Perfecto. Ahora fijate si hay algo que no esté corriendo.',
      'A veces lo que no está corriendo dice más.',
    ]);
    expect(isOpen(play)).toBe(false);
    const ps = after(play, ['docker ps']);
    expect(ps.said).toEqual([]);
    expect(isOpen(ps.play)).toBe(false);
    const all = after(ps.play, ['docker ps -a']);
    expect(all.said).toEqual([ASK]);
    expect(isOpen(all.play)).toBe(true);
  });

  it.each([
    ['docker ps --filter status=exited'],
    ['docker ps -f status=exited'],
    ['docker container ls --all'],
    ['docker inspect lumen-migrations'],
    ['docker compose -p lumen ps -a'],
  ])('%s also shows it', (line) => {
    const { play, said } = after(reach('M1.2'), [line]);
    expect(said).toEqual([ASK]);
    expect(isOpen(play)).toBe(true);
  });

  it('seen already in M1.1: asked right after the trigger, without waiting for another action', () => {
    const play = reach('M1.2', { 'M1.1': ['docker ps -a', { answer: ['m11-running', '5'] }] });
    expect(saidSince(play, play.state.transcript.length - 3)).toEqual([
      'Perfecto. Ahora fijate si hay algo que no esté corriendo.',
      'A veces lo que no está corriendo dice más.',
      ASK,
    ]);
    expect(isOpen(play)).toBe(true);
    // Asked once.
    expect(after(play, ['docker ps -a']).said).toEqual([]);
  });

  it('the trap: "Exited" is not an error', () => {
    let play = sh(reach('M1.2'), 'docker ps -a');
    play = expectWrong(
      play,
      'm12-broken',
      'yes-exited',
      '`Exited` no quiere decir error: quiere decir que el proceso terminó. Lo importante es el número entre paréntesis, el código de salida. ¿Cuál tiene?',
    );
    play = expectWrong(
      play,
      'm12-broken',
      'yes-should-be-up',
      'No todos los contenedores son para quedarse corriendo. En la wiki, la tabla de servicios dice qué hace `migrations`: ¿se queda corriendo, o hace algo y termina? Y fijate qué número tiene al lado del `Exited`.',
    );
    const { play: done, said } = after(play, [{ answer: ['m12-broken', 'no-exit-0'] }]);
    expect(said[0]).toMatch(/^Exacto\. `migrations` corre en cada deploy/);
    expect(completed(done, 'M1.2')).toBe(true);
    expect(done.state.manual).toEqual(
      expect.arrayContaining(['container-lifecycle', 'exit-codes']),
    );
  });

  it('avoiding the trap: the right answer at once', () => {
    const play = playAll(reach('M1.2'), EXPECTED['M1.2'] ?? []);
    expect(completed(play, 'M1.2')).toBe(true);
  });
});

// --- M1.3 ---------------------------------------------------------------------------------------

describe('M1.3 — ¿De qué está hecho cada uno?', () => {
  /** Earlier missions by paths that never showed the API's image. */
  const blind = {
    'M1.1': ["docker ps --format '{{.Names}}'", { answer: ['m11-running', '5'] }] as Action[],
    'M1.2': [
      "docker ps -a --format '{{.Names}} {{.Status}}'",
      { answer: ['m12-broken', 'no-exit-0'] },
    ] as Action[],
  };

  it('already open if the IMAGE column was seen earlier in the act', () => {
    const play = reach('M1.3');
    expect(isOpen(play)).toBe(true);
  });

  it('closed until an output shows the API image', () => {
    let play = reach('M1.3', blind);
    expect(isOpen(play)).toBe(false);
    play = sh(play, 'docker ps -q');
    expect(isOpen(play)).toBe(false);
    play = sh(play, "docker inspect -f '{{.State.Status}}' lumen-api");
    expect(isOpen(play)).toBe(false);
    play = sh(play, 'docker ps');
    expect(isOpen(play)).toBe(true);
  });

  it.each([
    ['docker images'],
    ['docker image ls lumen-api'],
    ["docker inspect -f '{{.Config.Image}}' lumen-api"],
    ['docker inspect lumen-worker'],
    ['docker compose -p lumen ps'],
  ])('%s opens it', (line) => {
    expect(isOpen(sh(reach('M1.3', blind), line))).toBe(true);
  });

  it('the traps: the wiki version and latest; then 4f2a91c', () => {
    let play = reach('M1.3');
    const wiki = after(play, [{ answer: ['m13-version', '9c1d2e0'] }]);
    expect(wiki.said).toEqual([
      'Eso dice la wiki… ¿y el servidor qué dice?',
      'Ojo que `docker images` te muestra lo que está descargado, no lo que está corriendo.',
    ]);
    // `latest` is offered once `docker images` showed it (`docker ps` does not).
    expect(pending(wiki.play)?.options.map((o) => o.id)).not.toContain('latest');
    play = expectWrong(
      sh(wiki.play, 'docker images'),
      'm13-version',
      'latest',
      '`latest` es una etiqueta más: hoy apunta a la misma imagen que otra, pero mañana puede apuntar a cualquier cosa. Fijate con qué tag se creó el contenedor de la API.',
    );
    const { play: done, said } = after(play, [{ answer: ['m13-version', '4f2a91c'] }]);
    expect(said[1]).toBe(
      'Otra cosa: `worker` y `migrations` usan la misma imagen que la API. Una imagen, varios contenedores.',
    );
    expect(done.state.manual).toEqual(
      expect.arrayContaining(['image-vs-container', 'image-tags', 'docs-vs-system']),
    );
  });
});

// --- M1.4 ---------------------------------------------------------------------------------------

describe('M1.4 — La ficha técnica', () => {
  it('question 1 opens after an inspect of lumen-api; question 2 right after it', () => {
    let play = reach('M1.4');
    expect(isOpen(play)).toBe(false);
    play = sh(play, 'docker inspect lumen-web');
    expect(isOpen(play)).toBe(false);
    play = sh(
      play,
      "docker container inspect --format '{{.HostConfig.RestartPolicy.Name}}' lumen-api",
    );
    expect(play.output).toBe('unless-stopped\n');
    expect(isOpen(play)).toBe(true);
    const q1 = after(play, [{ answer: ['m14-policy', 'unless-stopped'] }]);
    expect(q1.said).toEqual([
      'Así es. Si el proceso se muere, Docker la vuelve a arrancar sola. Y si la frenaste a mano, queda frenada, aunque se reinicie el server.',
      '¿Y cómo está de salud?',
    ]);
    expect(pending(q1.play)?.question.id).toBe('m14-health');
    expect(isOpen(q1.play)).toBe(true);
  });

  it('wrong policies and health states get their replies', () => {
    let play = sh(reach('M1.4'), 'docker inspect lumen-api');
    play = expectWrong(play, 'm14-policy', 'always', expect.stringMatching(/^Casi\./));
    play = expectWrong(play, 'm14-policy', 'no', expect.stringMatching(/^Con `no`/));
    play = expectWrong(play, 'm14-policy', 'on-failure', expect.stringMatching(/^`on-failure`/));
    play = reply(play, 'm14-policy', 'unless-stopped');
    play = expectWrong(play, 'm14-health', 'starting', expect.stringMatching(/^`starting`/));
    play = expectWrong(play, 'm14-health', 'unhealthy', expect.stringMatching(/^Si estuviera/));
    play = expectWrong(
      play,
      'm14-health',
      'no-healthcheck',
      expect.stringMatching(/^La API sí tiene/),
    );
    const done = reply(play, 'm14-health', 'healthy');
    expect(completed(done, 'M1.4')).toBe(true);
    expect(done.state.manual).toEqual(
      expect.arrayContaining(['what-inspect-stores', 'healthchecks', 'restart-policies']),
    );
  });

  const LOST =
    'Es mucho JSON, ¿no? 😄 Con `-f` le pedís a `inspect` un solo campo. Lo vas a usar todo el tiempo.';

  it('lost in the JSON: the second full inspect before answering, once', () => {
    const first = after(reach('M1.4'), ['docker inspect lumen-api']);
    // The look opens the question: Lucía asks it then.
    expect(first.said).toEqual(['¿Qué política de reinicio (restart policy) tiene `lumen-api`?']);
    const second = after(first.play, ['docker inspect lumen-api']);
    expect(second.said).toEqual([LOST]);
    const third = after(second.play, ['docker inspect lumen-api']);
    expect(third.said).toEqual([]);
  });

  it('no nudge with -f, nor after answering question 1', () => {
    const filtered = after(reach('M1.4'), [
      'docker inspect lumen-api',
      "docker inspect -f '{{.State.Health.Status}}' lumen-api",
    ]);
    expect(filtered.said).not.toContain(LOST);
    const answered = after(reach('M1.4'), [
      'docker inspect lumen-api',
      { answer: ['m14-policy', 'unless-stopped'] },
      'docker inspect lumen-api',
    ]);
    expect(answered.said).not.toContain(LOST);
  });
});

// --- M1.5 ---------------------------------------------------------------------------------------

describe('M1.5 — Escuchá a la app', () => {
  const CLOSING = [
    '¿Viste? Cada vez que navegás aparece una línea: método, ruta, status y cuánto tardó. Es lo primero que vas a mirar cuando algo falle.',
    'Cortalo con Ctrl+C cuando quieras: corta el seguimiento, no la API.',
  ];

  it('the expected path: logs, follow, browse the store', () => {
    const play = reach('M1.5');
    expect(saidSince(play, play.state.transcript.length - 2)).toEqual([
      'Ahora fijate los logs.',
      'Abrí la tienda en el navegador (https://lumen.example) y mirá qué registra la API mientras navegás.',
    ]);
    const follow = after(play, ['docker logs lumen-api --tail 20', 'docker logs -f lumen-api']);
    expect(completed(follow.play, 'M1.5')).toBe(false);
    const { play: done, said } = after(follow.play, [{ browse: ['/', '/api/products'] }]);
    expect(said.slice(0, 2)).toEqual(CLOSING);
    expect(completed(done, 'M1.5')).toBe(true);
    expect(done.state.manual).toContain('where-logs-come-from');
  });

  it.each([
    ['docker logs --follow lumen-api'],
    ['docker logs -f --tail 5 lumen-api'],
    ['docker container logs --since 5m -f lumen-api'],
  ])('%s, then browsing, completes it', (line) => {
    const play = playAll(reach('M1.5'), [line, { browse: ['/api/products/117'] }]);
    expect(completed(play, 'M1.5')).toBe(true);
  });

  it('a follow by ID prefix counts', () => {
    const play = reach('M1.5');
    const id = play.ws.remote.world.containers.find((c) => c.name === 'lumen-api')?.id ?? '';
    const done = playAll(play, [`docker logs -f ${id.slice(0, 6)}`, { browse: ['/api/products'] }]);
    expect(completed(done, 'M1.5')).toBe(true);
  });

  it('a curl from a container in another Terminal counts too (not /health)', () => {
    let play = sh(reach('M1.5'), 'docker logs -f lumen-api');
    play = otherTerminal(
      play,
      'ssh prod-01',
      'docker exec lumen-api curl -s localhost:3000/health',
    );
    expect(completed(play, 'M1.5')).toBe(false);
    play = otherTerminal(
      play,
      'ssh prod-01',
      'docker exec lumen-worker curl -s http://api:3000/products',
    );
    expect(completed(play, 'M1.5')).toBe(true);
  });

  it('browsing before following does not count', () => {
    const play = playAll(reach('M1.5'), [
      { browse: ['/api/products'] },
      'docker logs -f lumen-api',
    ]);
    expect(completed(play, 'M1.5')).toBe(false);
  });

  it('a snapshot, not a stream: logs without -f, then browsing', () => {
    const { play, said } = after(reach('M1.5'), [
      'docker logs lumen-api',
      { browse: ['/', '/api/products'] },
    ]);
    expect(said).toEqual([
      'Lo que te mostró `docker logs` es una foto de ese momento: lo nuevo no aparece solo. ¿Y si lo querés ver mientras pasa?',
    ]);
    expect(completed(play, 'M1.5')).toBe(false);
    expect(after(play, [{ browse: ['/api/products'] }]).said).toEqual([]);
  });

  it('following the wrong container: lumen-web', () => {
    const { play, said } = after(reach('M1.5'), ['docker logs -f lumen-web', { browse: ['/'] }]);
    expect(said).toEqual([
      'Eso es nginx, la puerta de entrada: anota cada request que llega. Ahora mirá qué hace la API con esos requests: `lumen-api`.',
    ]);
    expect(completed(play, 'M1.5')).toBe(false);
  });

  it('a one-shot follow from the notebook does not run', () => {
    const play = playAll(reach('M1.5'), ['exit', 'ssh prod-01 docker logs -f lumen-api']);
    expect(play.output).toBe(
      'simulador: para seguir logs en vivo, conectate primero con ssh prod-01: no se ejecutó.\n',
    );
    expect(completed(browse(play, '/api/products'), 'M1.5')).toBe(false);
  });
});

// --- M1.6 ---------------------------------------------------------------------------------------

describe('M1.6 — Adentro del contenedor', () => {
  const ASK = '¿Qué host de base de datos usa la API?';

  it('after the trigger: M1.4’s full inspect does not open it; it has its own disabled text', () => {
    const play = reach('M1.6');
    expect(saidSince(play, play.state.transcript.length - 3)).toEqual([
      'Ahora quiero saber con qué base de datos habla la API.',
      'Fijate desde adentro.',
    ]);
    // Asked once the user looked inside, not right after the opening.
    expect(isOpen(play)).toBe(false);
    expect(pending(play)?.disabledText).toBe(
      'Vas a poder responder cuando lo hayas mirado desde adentro del contenedor.',
    );
  });

  it.each([
    ['docker exec lumen-api printenv'],
    ['docker exec lumen-api printenv DB_HOST'],
    ['docker exec lumen-worker env'],
    ['docker container exec lumen-api printenv | grep DB'],
    ["docker inspect -f '{{.Config.Env}}' lumen-worker"],
    ['docker inspect lumen-api'],
  ])('%s opens it', (line) => {
    expect(isOpen(sh(reach('M1.6'), line))).toBe(true);
  });

  it('an interactive shell inside counts', () => {
    const play = playAll(reach('M1.6'), ['docker exec -it lumen-api sh']);
    expect(isOpen(play)).toBe(true);
    const inside = sh(play, 'printenv DB_HOST');
    expect(inside.output).toBe('db\n');
    expect(sh(inside, 'exit').ws.remote.sessions).toHaveLength(0);
  });

  it('exec into lumen-migrations fails and does not count', () => {
    const play = sh(reach('M1.6'), 'docker exec lumen-migrations printenv');
    expect(play.exitCode).not.toBe(0);
    expect(isOpen(play)).toBe(false);
  });

  it('sh without -it: returns at once, and Lucía explains, once', () => {
    const first = after(reach('M1.6'), ['docker exec lumen-api sh']);
    expect(first.play.output).toBe('');
    expect(first.said).toEqual([
      'Sin `-it`, `sh` arranca, no tiene teclado del cual leer y termina al toque. Para quedarte adentro: `docker exec -it lumen-api sh`.',
      ASK,
    ]);
    expect(after(first.play, ['docker exec lumen-worker sh']).said).toEqual([]);
  });

  it('wrong hosts and reasons get their replies; then the mission closes', () => {
    let play = sh(reach('M1.6'), 'docker exec lumen-api printenv');
    play = expectWrong(
      play,
      'm16-db-host',
      'localhost',
      expect.stringMatching(/^Mirá bien lo que dice/),
    );
    play = expectWrong(
      play,
      'm16-db-host',
      'lumen-db',
      expect.stringMatching(/^Casi: ese es el nombre/),
    );
    play = expectWrong(
      play,
      'm16-db-host',
      'prod-01',
      expect.stringMatching(/^La base corre en este mismo/),
    );
    const right = after(play, [{ answer: ['m16-db-host', 'db'] }]);
    expect(right.said).toEqual([
      'Correcto. Ahora, la pregunta del millón:',
      '¿Y por qué `db` y no `localhost`?',
    ]);
    play = expectWrong(
      right.play,
      'm16-why',
      'other-server',
      expect.stringMatching(/^No, todo corre en prod-01/),
    );
    play = expectWrong(play, 'm16-why', 'same', expect.stringMatching(/^Probá esto/));
    const done = reply(play, 'm16-why', 'own-localhost');
    expect(completed(done, 'M1.6')).toBe(true);
    expect(done.state.manual).toEqual(
      expect.arrayContaining(['docker-exec', 'container-localhost']),
    );
  });
});

// --- M1.7 ---------------------------------------------------------------------------------------

describe('M1.7 — ¿Quién levantó todo esto?', () => {
  const CLOSING_START = 'Eso. Todo esto lo levantó Docker Compose con ese `compose.yaml`';

  it('the expected path: labels, cd, cat, compose ps', () => {
    const { play, said } = after(reach('M1.7'), EXPECTED['M1.7'] ?? []);
    expect(completed(play, 'M1.7')).toBe(true);
    expect(said[0]).toMatch(
      new RegExp(`^${CLOSING_START.replace(/[.*+?^${}()|[\]\\`]/g, '\\$&')}`),
    );
    expect(said[2]).toBe('Ah, y ahora sabés algo que la wiki no: dónde está el proyecto 😉');
    expect(play.state.manual).toEqual(
      expect.arrayContaining(['what-is-compose', 'service-vs-container']),
    );
  });

  it.each([
    [['cd /srv/lumen && docker compose ps']],
    [['docker compose -f /srv/lumen/compose.yaml ps']],
    [['docker compose -p lumen ps -a']],
    [['ls /srv', 'cd /srv/lumen', 'docker compose ps']],
    [['exit', 'ssh prod-01 docker compose -p lumen ps']],
  ])('alternative path %j', (lines) => {
    expect(completed(playAll(reach('M1.7'), lines), 'M1.7')).toBe(true);
  });

  it('compose ps from the wrong folder: the real error and Lucía, once', () => {
    const { play, said } = after(reach('M1.7'), ['docker compose ps']);
    expect(play.output).toBe('no configuration file provided: not found\n');
    expect(said).toEqual([
      'Compose busca el `compose.yaml` en la carpeta donde estás parado. ¿Dónde está el del proyecto?',
    ]);
    expect(completed(play, 'M1.7')).toBe(false);
    expect(after(play, ['docker compose ps']).said).toEqual([]);
  });

  it('another project does not count', () => {
    expect(completed(sh(reach('M1.7'), 'docker compose -p tienda ps'), 'M1.7')).toBe(false);
  });

  it('compose ls tells where the file is; then compose ps from there', () => {
    const ls = after(reach('M1.7'), ['docker compose ls']);
    expect(ls.play.output).toContain('/srv/lumen/compose.yaml');
    expect(ls.said).toEqual([
      'Eso, `compose ls` te dice dónde está el archivo. Ahora mirá el estado del proyecto desde ahí.',
    ]);
    expect(completed(ls.play, 'M1.7')).toBe(false);
    expect(completed(playAll(ls.play, ['cd /srv/lumen', 'docker compose ps']), 'M1.7')).toBe(true);
  });
});

// --- Challenge ----------------------------------------------------------------------------------

describe('Act 1 challenge — El reporte para Lucía', () => {
  it('each question needs a command after the trigger, even if seen before', () => {
    let play = reach('M1.challenge');
    expect(saidSince(play, play.state.transcript.length - 2)).toEqual([
      'Para cerrar la recorrida, armame un mini reporte. Tres preguntas, sin ayudita 😉',
      '¿Qué versión corre el worker y cuál es su restart policy?',
    ]);
    expect(isOpen(play)).toBe(false);
    play = sh(play, 'docker inspect lumen-api');
    expect(isOpen(play)).toBe(false);
    play = sh(
      play,
      "docker inspect -f '{{.Config.Image}} {{.HostConfig.RestartPolicy.Name}}' lumen-worker",
    );
    expect(play.output).toBe('lumen-api:4f2a91c unless-stopped\n');
    expect(isOpen(play)).toBe(true);
  });

  it('wrong answers get a brief reply without the answer', () => {
    let play = sh(reach('M1.challenge'), 'docker inspect lumen-worker');
    play = expectWrong(
      play,
      'r-worker',
      '9c1d2e0-unless-stopped',
      'Esa versión está en el server, pero ¿la usa el worker?',
    );
    play = expectWrong(
      play,
      'r-worker',
      '4f2a91c-no',
      'La versión está bien. La política, revisala en el contenedor del worker.',
    );
    play = expectWrong(
      play,
      'r-worker',
      'latest-unless-stopped',
      'La política está bien. ¿`latest` te dice qué versión es? Mirá la imagen con la que se creó el contenedor.',
    );
    const q1 = after(play, [{ answer: ['r-worker', '4f2a91c-unless-stopped'] }]);
    expect(q1.said).toEqual(['Anotado.', '¿Qué contenedores no se tocaron en el último deploy?']);

    play = sh(q1.play, 'docker ps -a');
    play = expectWrong(play, 'r-untouched', 'none', 'Fijate cuánto hace que está arriba cada uno.');
    play = expectWrong(
      play,
      'r-untouched',
      'migrations',
      'Ese corrió en el deploy y terminó. Mirá los que siguen `Up`.',
    );
    play = expectWrong(play, 'r-untouched', 'web-api', 'Mirá la columna STATUS de esos dos.');
    play = reply(play, 'r-untouched', 'redis-db');

    expect(isOpen(play)).toBe(false);
    play = sh(play, 'docker images lumen-api');
    play = expectWrong(play, 'r-unused', 'latest', 'Fijate bien a qué imagen apunta `latest`.');
    play = expectWrong(
      play,
      'r-unused',
      'none',
      'Compará lo que hay descargado con lo que está corriendo.',
    );
    play = reply(play, 'r-unused', '9c1d2e0');
    expect(play.state.actDone).toBe(true);
  });

  it.each([
    ['docker inspect lumen-redis'],
    ['docker inspect lumen-db'],
    ['docker compose -p lumen ps'],
    ['docker container ls'],
  ])('question 2 opens with %s', (line) => {
    const play = playAll(reach('M1.challenge'), [
      'docker inspect lumen-worker',
      { answer: ['r-worker', '4f2a91c-unless-stopped'] },
    ]);
    expect(isOpen(play)).toBe(false);
    expect(isOpen(sh(play, line))).toBe(true);
  });

  it('can be completed without hints, and closes the act', () => {
    const { play, said } = after(reach('M1.challenge'), EXPECTED['M1.challenge'] ?? []);
    expect(play.state.hints['M1.challenge']).toBeUndefined();
    expect(said.slice(-3)).toEqual([
      'Buen reporte 👌 En un rato aprendiste qué corre en prod-01, de qué está hecho, cómo está configurado y quién lo levanta.',
      'Y encontraste dos cosas para arreglar en la wiki: una versión vieja y la ruta que faltaba. Anotalas, que después la actualizamos.',
      'El resto del día tenés las charlas de onboarding con RR. HH. 🙃 Mañana arrancás en serio.',
    ]);
    // Act 2 comes next: the act closes and waits for the user to go on.
    expect(play.state.actDone).toBe(true);
    expect(play.state.finished).toBe(false);
  });

  it('its only help is the conceptual hint of each question', () => {
    const play = reach('M1.challenge');
    const mission = dockerChapter.acts[1]?.challenge;
    expect(mission?.hints).toHaveLength(3);
    expect(missionId(play)).toBe('M1.challenge');
  });
});

// --- Full playthrough ---------------------------------------------------------------------------

describe('Full playthrough: Prologue to the end of Act 1', () => {
  it('every expected path, in order, closes Act 1 with every Prologue and Act 1 Manual entry', () => {
    let play = start();
    for (const [id, actions] of Object.entries(EXPECTED)) {
      expect(missionId(play)).toBe(id);
      play = playAll(play, actions);
      expect(play.state.completed).toContain(id);
    }
    expect(play.state.actDone).toBe(true);
    expect([...play.state.manual].sort()).toEqual(
      MANUAL.filter((e) => e.act <= 1)
        .map((e) => e.id)
        .sort(),
    );
    // Act 1 was read-only and the world only changed by its own logs.
    expect(play.ws.remote.world.containers.map((c) => c.state.status)).toEqual(
      reach('M1.1').ws.remote.world.containers.map((c) => c.state.status),
    );
  });

  it('the desktop events alone do not finish the Prologue without the server', () => {
    const play = desk(
      start(),
      { type: 'chat.caughtUp' },
      { type: 'wiki.read', url: WIKI_ONBOARDING_URL },
      { type: 'guide.tab', tab: 'manual' },
    );
    expect(missionId(sh(play, 'help'))).toBe('P.1');
  });
});
