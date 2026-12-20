/**
 * Act 3 scenario tests: M3.1–M3.5, the challenge, the MVP close (the Wiki update), the act's
 * guards and reactions, played over a real workstation (Act 3's snapshot) with the mission
 * engine. Source: chapters/docker/script.md, "ACT 3": "World details for Act 3", "Act 3
 * conventions (engine)" and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { currentAct, requestHint, shownHints } from '../../../engine';
import { dockerChapter } from '../index';
import { COMPOSE_PATH, readFile } from '../world/effects';
import { CHALLENGE, WIKI_CLOSE } from '../acts/act3';
import {
  EXPECTED3,
  M33_LINES,
  M35_LINES,
  missionId,
  pending,
  playAll,
  progressSave,
  reach3,
  saidSince,
  startAct3,
  type Action,
  type Play,
} from './harness';

const STOPPED = 'simulador: Lucía te frenó antes de que corriera: no se ejecutó.\n';
const EVIDENCE =
  '¡Pará! Si lo reiniciás o lo recreás ahora, se pierde la evidencia: el contador de reinicios vuelve a cero, y si lo recreás, también sus logs. Primero entendamos qué le pasa. Regla de oro número 1 😉';
const STORE =
  '¡Epa! Eso es la tienda: si lo frenás, los clientes se quedan sin tienda. Hoy no hace falta tocarla 😉';
const DOWN =
  '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉';
const OUTSIDE =
  '¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉';
const FALLBACK =
  'Lo frenaste antes de que lo viéramos en la ficha. Igual hay pistas: el log se corta sin error y salió con 137. ¿Qué lo mata?';
const CLEANUP = 'Anda 👌 Ahora borralo, que era una prueba: regla de oro número 4 de la wiki.';
const M35_CLOSING =
  'Listo, sin basura 👌 Y quedó claro algo: si un día hace falta una página de mantenimiento en el 80, primero hay que sacar a `lumen-web` de ahí. Eso, cuando pase, lo planeamos juntos 😉';

/** Runs the actions and returns what the characters said meanwhile. */
function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

const completed = (play: Play, id: string) => play.state.completed.includes(id);
const worker = (play: Play) =>
  play.ws.remote.world.containers.find((c) => c.name === 'lumen-worker');
const optionIds = (play: Play) => pending(play)?.options.map((o) => o.id);
const effects = (play: Play) =>
  play.state.transcript.flatMap((e) => (e.kind === 'effect' ? [e.effect] : []));

/** Time goes by until the worker is `Up` between two deaths. */
function untilRunning(play: Play): Play {
  let next = play;
  for (let i = 0; i < 120 && worker(next)?.state.status !== 'running'; i++) {
    next = playAll(next, [{ wait: 1_000 }]);
  }
  expect(worker(next)?.state.status).toBe('running');
  return next;
}

const MEASURE =
  'Arrancó, y ya está con las facturas. ¿Le alcanza con 512, o va a volver a morir? Medilo ahora, mientras las procesa.';
const MAILS_ASK =
  'Los mails esperan en una cola de Redis, `queue:emails`. Cuando termine las facturas, tiene que empezar a mandarlos. ¿Están saliendo?';
const UNMEASURED =
  'Ya terminó las facturas. El pico te lo perdiste: fijate al menos si pasó el batch sin morir.';
const M35_LINE1 =
  'Otra cosa, por lo de anoche: Caro me preguntó qué ven los clientes si un día se cae la tienda entera. Hoy, un error pelado. Quiero un plan B: una página de mantenimiento.';

/** M3.3 and M3.5 once their lines 2 and 3 arrived (D238). */
const atM33 = () => playAll(reach3('M3.3'), [{ wait: M33_LINES }]);
const atM35 = () => playAll(reach3('M3.5'), [{ wait: M35_LINES }]);

/** M3.1 and M3.2 on prod-01, up to the M3.3 trigger. */
const ON_PROD = ['ssh prod-01'];

describe('Act 3 snapshot (World details for Act 3)', () => {
  it('starts with the worker restarting after more than 500 restarts, and the queue waiting', () => {
    const play = startAct3();
    const w = worker(play);
    expect(w?.state.status).toBe('restarting');
    expect(w?.state.restartCount).toBeGreaterThan(500);
    expect(w?.config.memoryLimit).toBe(268_435_456);
    expect(currentAct(dockerChapter, play.state)?.id).toBe('act3');
    expect(missionId(play)).toBe('M3.1');
  });

  it('opens with Caro and Lucía and no question options until the worker is seen', () => {
    const play = startAct3();
    expect(saidSince(play, 0)).toContain(
      '¡Buen día! 👋 Me están escribiendo clientes que compraron anoche: no les llegó el mail de confirmación. El pago sí salió, eh.',
    );
    expect(pending(play)?.question.id).toBe('m31-found');
    expect(pending(play)?.open).toBe(false);
  });
});

describe('Act 3 guards: Lucía stops the whole line before it runs', () => {
  it('restarting or removing the worker in M3.1 and M3.2 (the evidence)', () => {
    for (const line of [
      'docker restart lumen-worker',
      'docker rm -f lumen-worker',
      'cd /srv/lumen && docker compose restart worker',
      'cd /srv/lumen && docker compose up -d --force-recreate',
    ]) {
      const play = playAll(startAct3(), ON_PROD);
      const { play: next, said } = after(play, [line]);
      expect(next.output, line).toBe(STOPPED);
      expect(next.exitCode).toBe(1);
      expect(said).toEqual([EVIDENCE]);
      expect(worker(next)?.state.restartCount).toBeGreaterThan(500);
    }
    const m32 = reach3('M3.2');
    expect(after(m32, ['docker restart lumen-worker']).said).toEqual([EVIDENCE]);
  });

  it('the evidence guard is gone from M3.3 on', () => {
    const play = reach3('M3.3');
    const { play: next } = after(play, ['docker restart lumen-worker']);
    expect(next.output).not.toBe(STOPPED);
  });

  it('`docker compose down` and stopping the store', () => {
    const play = playAll(startAct3(), ON_PROD);
    expect(after(play, ['cd /srv/lumen && docker compose down']).said).toEqual([DOWN]);
    const store = after(play, ['docker stop lumen-web']);
    expect(store.play.output).toBe(STOPPED);
    expect(store.said).toEqual([STORE]);
    expect(after(play, ['cd /srv/lumen && docker compose stop api']).said).toEqual([STORE]);
  });

  it('in M3.5, stopping the store to free port 80 adds where to go instead', () => {
    const play = reach3('M3.5');
    const { play: next, said } = after(play, ['docker stop lumen-web']);
    expect(next.output).toBe(STOPPED);
    expect(said).toEqual([STORE, 'Para la prueba, usá otro puerto del server.']);
  });

  it('removing images: Act 2 guard, except an image pulled in this act', () => {
    const play = reach3('M3.5');
    expect(after(play, ['docker rmi lumen-web:4f2a91c']).said).toEqual([OUTSIDE]);
    const pulled = playAll(play, ['docker pull nginx', 'docker rmi nginx']);
    expect(pulled.output).not.toBe(STOPPED);
    expect(pulled.exitCode).toBe(0);
  });
});

describe('M3.1 — Algo está mal', () => {
  it('expected path: docker ps, the restart count, two answers', () => {
    const play = playAll(startAct3(), EXPECTED3['M3.1'] ?? []);
    expect(completed(play, 'M3.1')).toBe(true);
    expect(missionId(play)).toBe('M3.2');
  });

  it('a wrong answer gets its reply and the question stays', () => {
    const play = playAll(startAct3(), ['ssh prod-01', 'docker ps']);
    const { play: next, said } = after(play, [{ answer: ['m31-found', 'api'] }]);
    expect(said).toEqual([
      'Los mails los manda el worker, lo dice la wiki 😉 Y la API está `healthy`. Mirá bien la lista.',
    ]);
    expect(pending(next)?.question.id).toBe('m31-found');
  });

  it('the count needs the restart count read in the container’s inspect', () => {
    let play = playAll(startAct3(), [
      'ssh prod-01',
      'docker ps',
      { answer: ['m31-found', 'loop'] },
    ]);
    expect(pending(play)?.open).toBe(false);
    play = playAll(play, ['docker inspect lumen-worker']);
    expect(pending(play)?.open).toBe(true);
  });

  it('«No se puede saber» shows once the user left Charla and came back, before the ficha', () => {
    let play = playAll(startAct3(), [
      'ssh prod-01',
      'docker ps',
      { answer: ['m31-found', 'loop'] },
    ]);
    expect(pending(play)?.open).toBe(false);
    play = playAll(play, [{ desk: { type: 'chat.left', question: 'm31-count' } }]);
    expect(pending(play)?.options.map((o) => o.id)).toEqual(['unknown']);
    const { said } = after(play, [{ answer: ['m31-count', 'unknown'] }]);
    expect(said).toEqual(['Docker lo cuenta: está en la ficha del contenedor.']);
    play = playAll(play, ['docker inspect lumen-worker']);
    expect(pending(play)?.options.map((o) => o.id)).toEqual([
      'over-500',
      'none',
      'one-two',
      'unknown',
    ]);
  });

  it('leaving Charla on another question does not offer it', () => {
    const play = playAll(startAct3(), [
      'ssh prod-01',
      'docker ps',
      { desk: { type: 'chat.left', question: 'm31-found' } },
      { answer: ['m31-found', 'loop'] },
    ]);
    expect(pending(play)?.open).toBe(false);
  });
});

describe('M3.2 — ¿Quién lo mata?', () => {
  it('expected path: logs and OOMKilled true', () => {
    const play = playAll(reach3('M3.2'), EXPECTED3['M3.2'] ?? []);
    expect(completed(play, 'M3.2')).toBe(true);
    expect(missionId(play)).toBe('M3.3');
  });

  it('the cause question opens only with the proof', () => {
    const play = playAll(reach3('M3.2'), ['docker logs lumen-worker --tail 30']);
    expect(pending(play)?.question.id).toBe('m32-cause');
    expect(pending(play)?.open).toBe(false);
  });

  it('`{{json .State}}` counts as seeing OOMKilled (playtest 2026-12-19)', () => {
    const play = playAll(reach3('M3.2'), [
      'docker logs lumen-worker --tail 30',
      'docker stop lumen-worker',
      "docker inspect -f '{{json .State}}' lumen-worker",
    ]);
    expect(pending(play)?.question.id).toBe('m32-cause');
    expect(pending(play)?.open).toBe(true);
  });

  it('stopping it while restarting keeps the proof: no fallback', () => {
    const play = playAll(reach3('M3.2'), [
      'docker logs lumen-worker --tail 30',
      'docker stop lumen-worker',
      "docker inspect -f '{{.State.OOMKilled}}' lumen-worker",
    ]);
    expect(pending(play)?.question.id).toBe('m32-cause');
    expect(pending(play)?.open).toBe(true);
  });

  it('OOMKilled false while it runs: Lucía explains it is cleared on each start', () => {
    const play = untilRunning(reach3('M3.2'));
    const { said } = after(play, ["docker inspect -f '{{.State.OOMKilled}}' lumen-worker"]);
    expect(said[0]).toMatch(
      /^Ojo: ese dato habla de la última vez que terminó, y Docker lo limpia/,
    );
  });

  it('fallback: the worker stopped before OOMKilled was seen, with the other evidence', () => {
    // Caught `Up` between two deaths, a stop ends it with SIGTERM: `OOMKilled` reads `false`.
    let play = untilRunning(playAll(reach3('M3.2'), ['docker logs lumen-worker --tail 30']));
    const { play: next, said } = after(play, ['docker stop lumen-worker']);
    play = next;
    expect(said).toContain(FALLBACK);
    expect(pending(play)?.question.id).toBe('m32-cause-fallback');
    expect(pending(play)?.open).toBe(true);
    const answeredCause = after(play, [{ answer: ['m32-cause-fallback', 'oom'] }]);
    expect(answeredCause.said[0]).toMatch(/^Eso: con esas pistas, memoria\./);
    play = playAll(answeredCause.play, [{ answer: ['m32-why', 'sigkill'] }, { wait: 10_000 }]);
    expect(completed(play, 'M3.2')).toBe(true);
    // The loop was already cut: M3.3 completes once its line 3 (the variant) is said.
    play = playAll(play, [{ wait: M33_LINES + 10_000 }]);
    expect(completed(play, 'M3.3')).toBe(true);
    expect(saidSince(play, 0)).toContain(
      'Y veo que ya lo frenaste 😉 Le subo la memoria en el `compose.yaml`.',
    );
    expect(missionId(play)).toBe('M3.4');
  });
});

describe('M3.3 — Pará el loop', () => {
  it('expected path: update --restart=no keeps the same container', () => {
    const before = reach3('M3.3');
    const id = worker(before)?.id;
    const { play, said } = after(before, EXPECTED3['M3.3'] ?? []);
    expect(completed(play, 'M3.3')).toBe(true);
    expect(worker(play)?.id).toBe(id);
    expect(said.some((t) => t.startsWith('Listo, sin loop.'))).toBe(true);
  });

  it('`--restart no` with a space is the same', () => {
    const play = playAll(atM33(), ['docker update --restart no lumen-worker', { wait: 10_000 }]);
    expect(completed(play, 'M3.3')).toBe(true);
  });

  it('alternatives: stop, kill and compose stop, with the stop closing', () => {
    for (const line of [
      'docker stop lumen-worker',
      'docker kill lumen-worker',
      'cd /srv/lumen && docker compose stop worker',
    ]) {
      let play = playAll(atM33(), [line, { wait: 10_000 }]);
      // A kill or a stop of a restarting container may need the scheduled run to end.
      if (!completed(play, 'M3.3')) play = playAll(play, [{ wait: 70_000 }]);
      expect(completed(play, 'M3.3'), line).toBe(true);
      expect(
        saidSince(play, 0).some((t) => t.startsWith('Listo, frenado.')),
        line,
      ).toBe(true);
    }
  });

  it('`rm -f` cuts the loop but deletes the evidence', () => {
    const { play, said } = after(atM33(), ['docker rm -f lumen-worker', { wait: 10_000 }]);
    expect(completed(play, 'M3.3')).toBe(true);
    expect(said).toContain(
      'Cortaste el loop, sí… pero borraste el contenedor, y con él sus logs y su ficha: la evidencia de esta noche. Para cortar un loop alcanza con frenarlo.',
    );
    expect(said).toContain(
      'Bueno, el loop está cortado. Compose lo va a crear de nuevo cuando apliquemos el cambio.',
    );
  });

  it('not valid: restart, and update --restart=on-failure', () => {
    const restarted = after(atM33(), ['docker restart lumen-worker']);
    expect(completed(restarted.play, 'M3.3')).toBe(false);
    expect(restarted.said[0]).toMatch(/^Eso lo arranca de nuevo/);
    const onFailure = after(atM33(), ['docker update --restart=on-failure lumen-worker']);
    expect(completed(onFailure.play, 'M3.3')).toBe(false);
    expect(onFailure.said).toEqual([
      '137 también es una falla: con `on-failure` lo sigue levantando.',
    ]);
  });

  it('`update -m 512m` alone: patched by hand, and the loop ends once a run survives', () => {
    const { play, said } = after(atM33(), ['docker update -m 512m lumen-worker']);
    expect(said[0]).toMatch(/^Eso le cambia la memoria a este contenedor/);
    expect(said).toContain('Ya lo estoy haciendo yo.');
    const later = playAll(play, [{ wait: 90_000 }]);
    expect(completed(later, 'M3.3')).toBe(true);
    expect(saidSince(later, 0).some((t) => t.startsWith('Bueno, con eso dejó de morirse'))).toBe(
      true,
    );
  });

  it('compose up -d before the change: nothing to apply', () => {
    const { said } = after(atM33(), ['cd /srv/lumen', 'docker compose up -d worker']);
    expect(said).toContain(
      'El `compose.yaml` todavía dice 256 MB: Compose no tiene nada que aplicar.',
    );
  });

  it('M3.3 hints come in three levels', () => {
    let play = atM33();
    for (let i = 0; i < 3; i++) {
      play = { ...play, state: requestHint(dockerChapter, play.state) };
    }
    expect(shownHints(dockerChapter, play.state, play.ws.remote.world)).toHaveLength(3);
  });
});

describe('M3.4 — Arreglalo de verdad', () => {
  it('the trigger applies Lucía’s change to compose.yaml', () => {
    const play = reach3('M3.4');
    expect(effects(play)).toContain('compose.worker-memory');
    expect(readFile(play.ws.remote.host.fs, COMPOSE_PATH)).toContain('mem_limit: 512m');
  });

  it('expected path: recreated with 512 MiB, emails going out, it fits', () => {
    const play = playAll(reach3('M3.4'), EXPECTED3['M3.4'] ?? []);
    expect(completed(play, 'M3.4')).toBe(true);
    expect(worker(play)?.config.memoryLimit).toBe(536_870_912);
    expect(worker(play)?.config.restartPolicy.name).toBe('unless-stopped');
    expect(worker(play)?.state.restartCount).toBe(0);
  });

  it('alternatives: up -d of the whole project, and --force-recreate worker', () => {
    for (const line of ['docker compose up -d', 'docker compose up -d --force-recreate worker']) {
      const play = playAll(reach3('M3.4'), ['cd /srv/lumen', line, { wait: 10_000 }]);
      expect(worker(play)?.config.memoryLimit, line).toBe(536_870_912);
      expect(pending(play)?.question.id).toBe('m34-fits');
      expect(pending(playAll(play, ['docker stats --no-stream']))?.open, line).toBe(true);
    }
  });

  it('the queue going down through redis-cli also opens question 1', () => {
    let play = playAll(reach3('M3.4'), [
      'cd /srv/lumen',
      'docker compose up -d worker',
      { wait: 10_000 },
      'docker stats --no-stream',
      { answer: ['m34-fits', 'fits'] },
    ]);
    const early = after(play, ['docker exec lumen-redis redis-cli llen queue:emails']);
    expect(early.said).toEqual([
      'Todavía está con las facturas: primero termina eso, después los mails. Dale un minuto y mirá de nuevo.',
    ]);
    expect(pending(early.play)?.open).toBe(false);
    play = playAll(early.play, [
      { wait: 90_000 },
      'docker compose exec redis redis-cli llen queue:emails',
    ]);
    expect(pending(play)?.question.id).toBe('m34-mails');
    expect(pending(play)?.open).toBe(true);
  });

  it('trap: starting the old container brings back 256 MB', () => {
    const play = reach3('M3.4');
    const { said } = after(play, ['docker start lumen-worker']);
    expect(said).toContain(
      'Ese es el contenedor de antes, con 256 MB: el límite nuevo está en el archivo, y le llega solo a un contenedor nuevo. Como la key del martes 😉',
    );
  });

  it('D240: the measurement line comes 2 s after the recreation, and a batch snapshot opens it', () => {
    const applied = after(reach3('M3.4'), ['cd /srv/lumen', 'docker compose up -d worker']);
    expect(applied.said).not.toContain(MEASURE);
    const asked = after(applied.play, [{ wait: 3_000 }]);
    expect(asked.said).toEqual([MEASURE]);
    expect(pending(asked.play)?.question.id).toBe('m34-fits');
    expect(pending(asked.play)?.open).toBe(false);
    const measured = playAll(asked.play, [{ wait: 6_000 }, 'docker stats --no-stream']);
    expect(pending(measured)?.open).toBe(true);
    const options = pending(measured)?.options ?? [];
    expect(options.map((o) => o.id)).toEqual(['fits', 'dies', 'host-limit', 'at-rest']);
    expect(options[0]?.text).toBe('Le alcanza: con las facturas usa unos 400 de 512');
    const rest = after(measured, [{ answer: ['m34-fits', 'at-rest'] }]);
    expect(rest.said).toEqual(['Eso es en reposo. ¿Y mientras procesa las facturas?']);
    const dies = after(measured, [{ answer: ['m34-fits', 'dies'] }]);
    expect(dies.said).toEqual([
      'Mirá la columna MEM % del worker: ¿cuánto dice? Morir es llegar al 100 %.',
    ]);
    const right = after(measured, [{ answer: ['m34-fits', 'fits'] }]);
    expect(right.said).toEqual([
      'Eso. Unos 400 de 512: entra, con un margen finito… hasta que un día sean 7000 facturas 😅 Por eso el ticket.',
      MAILS_ASK,
    ]);
    expect(pending(right.play)?.question.id).toBe('m34-mails');
    expect(pending(right.play)?.open).toBe(false);
  });

  it('D240: a snapshot at rest alone does not open it; the unmeasured batch is said', () => {
    const applied = playAll(reach3('M3.4'), ['cd /srv/lumen', 'docker compose up -d worker']);
    const ended = after(applied, [{ wait: 45_000 }]);
    expect(ended.said).toContain(UNMEASURED);
    const rest = playAll(ended.play, ['docker stats --no-stream']);
    expect(pending(rest)?.question.id).toBe('m34-fits');
    expect(pending(rest)?.open).toBe(false);
    expect(pending(rest)?.disabledText).toBe(
      'Vas a poder responder cuando lo hayas medido con las facturas, o sepas que las terminó sin morir.',
    );
    // The proof it finished alive: its logs (`Invoice batch done`).
    const proof = playAll(rest, ['docker logs lumen-worker']);
    expect(pending(proof)?.open).toBe(true);
    const options = pending(proof)?.options ?? [];
    expect(options.map((o) => o.id)).toEqual(['fits', 'dies', 'host-limit']);
    expect(options[0]?.text).toBe('Le alcanza: terminó las facturas sin morir');
    const right = after(proof, [{ answer: ['m34-fits', 'fits'] }]);
    expect(right.said[0]).toBe(
      'Eso: entró. Con cuánto margen, no sabemos: el pico era con las facturas, y ese no lo medimos. Por eso el ticket.',
    );
  });

  it('D240: the fallback also takes a RestartCount of 0 read after the batch', () => {
    const play = playAll(reach3('M3.4'), [
      'cd /srv/lumen',
      'docker compose up -d worker',
      { wait: 45_000 },
      'docker stats --no-stream',
      "docker inspect -f '{{.RestartCount}}' lumen-worker",
    ]);
    expect(pending(play)?.open).toBe(true);
    // Read before the batch ended, the count proves nothing.
    const early = playAll(reach3('M3.4'), [
      'cd /srv/lumen',
      'docker compose up -d worker',
      "docker inspect -f '{{.RestartCount}}' lumen-worker",
      { wait: 45_000 },
      'docker stats --no-stream',
    ]);
    expect(pending(early)?.open).toBe(false);
  });

  it('question 1 drops «y la cola baja», and its wrong replies point to the logs', () => {
    const play = playAll(reach3('M3.4'), [
      'cd /srv/lumen',
      'docker compose up -d worker',
      { wait: 10_000 },
      'docker stats --no-stream',
      { answer: ['m34-fits', 'fits'] },
      { wait: 40_000 },
      'docker logs lumen-worker',
    ]);
    expect(pending(play)?.options.map((o) => o.text)).toEqual([
      'Sí: el worker los está mandando',
      'Sí: el worker está `Up`',
      'Sí: ya no dice `Restarting`',
      'Todavía no: sigue con las facturas',
    ]);
    expect(after(play, [{ answer: ['m34-mails', 'not-restarting'] }]).said).toEqual([
      'Que no se reinicie no quiere decir que mande. ¿Qué dicen sus logs?',
    ]);
    expect(after(play, [{ answer: ['m34-mails', 'invoices'] }]).said).toEqual([
      'Ya las terminó: fijate qué dicen sus logs ahora.',
    ]);
    const right = after(play, [{ answer: ['m34-mails', 'sending'] }]);
    expect(right.said.slice(0, 2)).toEqual([
      '¡Bien! 🎉 Le aviso a Caro.',
      '¡Ya me están contestando clientes que les llegó el mail! 🙌 Gracias.',
    ]);
  });

  it('the closing after an `update --restart=no` explains it went with the old container', () => {
    const play = playAll(reach3('M3.4'), EXPECTED3['M3.4'] ?? []);
    expect(saidSince(play, 0)).toContain(
      'Y el ticket queda abierto: con 512 compramos tiempo, pero si un día son el doble de facturas, volvemos a estar acá.',
    );
    expect(saidSince(play, 0).some((t) => t.startsWith('Joya 👌 El `update` de recién'))).toBe(
      true,
    );
  });

  it('the closing after a stop', () => {
    const play = playAll(
      reach3('M3.4', {
        'M3.3': [{ wait: M33_LINES }, 'docker stop lumen-worker', { wait: 10_000 }],
      }),
      [...(EXPECTED3['M3.4'] ?? [])],
    );
    expect(completed(play, 'M3.4')).toBe(true);
    expect(
      saidSince(play, 0).some((t) => t.startsWith('Joya 👌 Y fijate que el `stop` de antes')),
    ).toBe(true);
  });
});

describe('M3.5 — Página de mantenimiento', () => {
  it('branch A: port 80 taken, who holds it, 8080, the page and the cleanup', () => {
    const before = atM35();
    let play = playAll(before, ['docker run -d --name status -p 80:80 nginx']);
    expect(play.exitCode).toBe(125);
    expect(play.output).toContain('Bind for 0.0.0.0:80 failed: port is already allocated');
    expect(pending(play)?.question.id).toBe('m35-who');
    expect(pending(play)?.open).toBe(false);
    play = playAll(play, ['docker ps']);
    expect(optionIds(play)).toEqual(['lumen-web', 'status', 'nobody']);
    const steps = after(play, [
      { answer: ['m35-who', 'lumen-web'] },
      'docker rm status',
      'docker run -d --name status -p 8080:80 nginx',
      { visit: 'http://prod-01.lumen.example:8080' },
    ]);
    expect(steps.said).toContain(CLEANUP);
    expect(completed(steps.play, 'M3.5')).toBe(false);
    const done = after(steps.play, ['docker rm -f status']);
    expect(completed(done.play, 'M3.5')).toBe(true);
    expect(done.said[0]).toBe(M35_CLOSING);
  });

  it('branch A: the name is still taken by the Created leftover', () => {
    const play = playAll(atM35(), [
      'docker run -d --name status -p 80:80 nginx',
      'docker ps',
      { answer: ['m35-who', 'lumen-web'] },
    ]);
    const { said } = after(play, ['docker run -d --name status -p 8080:80 nginx']);
    expect(said).toEqual([
      'Ese nombre lo tiene el `status` del intento anterior: quedó `Created`, aunque nunca arrancó. Fijate en `docker ps -a`.',
    ]);
  });

  it('branch A: another name, then the Created leftover is pointed out', () => {
    let play = playAll(atM35(), [
      'docker run -d --name status -p 80:80 nginx',
      'docker ps',
      { answer: ['m35-who', 'lumen-web'] },
      'docker run -d --name status2 -p 8080:80 nginx',
      { visit: 'http://prod-01.lumen.example:8080' },
      'docker rm -f status2',
    ]);
    expect(completed(play, 'M3.5')).toBe(false);
    const waited = after(play, [{ wait: 21_000 }]);
    expect(waited.said).toEqual(['Bien. ¿Y el del primer intento? Fijate en `docker ps -a`.']);
    play = playAll(waited.play, ['docker rm status']);
    expect(completed(play, 'M3.5')).toBe(true);
  });

  it('branch B: 8080 from the start, the question of port 80', () => {
    const play = playAll(atM35(), ['docker run -d --name status -p 8080:80 nginx']);
    const seen = after(play, [{ visit: 'http://prod-01.lumen.example:8080' }]);
    expect(seen.said).toEqual(['¡Anda! Te había dicho el 80, igual. ¿Hubiera funcionado?']);
    const answered = after(seen.play, [{ answer: ['m35-would-80', 'web-has-80'] }]);
    expect(answered.said[0]).toMatch(/^Exacto, y bien visto: te lo pedí mal yo/);
    expect(answered.said).toContain(CLEANUP);
    const done = playAll(answered.play, ['docker rm -f status']);
    expect(completed(done, 'M3.5')).toBe(true);
  });

  it('branch B: cleaned up before answering, the closing says so', () => {
    const play = playAll(atM35(), [
      'docker run -d --name status -p 8080:80 nginx',
      { visit: 'http://prod-01.lumen.example:8080' },
      'docker rm -f status',
    ]);
    const { play: done, said } = after(play, [{ answer: ['m35-would-80', 'web-has-80'] }]);
    expect(completed(done, 'M3.5')).toBe(true);
    expect(said).toContain('Y veo que ya lo borraste 👌');
    expect(said).toContain(M35_CLOSING);
  });

  it('Browser reactions: localhost and the wrong side of -p, on either name of the server', () => {
    const play = playAll(atM35(), ['docker run -d --name status -p 8080:8080 nginx']);
    expect(after(play, [{ visit: 'http://prod-01:8080' }]).said[0]).toMatch(
      /^El de la derecha es el puerto adentro del contenedor/,
    );
    expect(after(play, [{ visit: 'http://localhost:8080' }]).said[0]).toMatch(
      /^Ojo: `localhost` en tu navegador/,
    );
    expect(after(play, [{ visit: 'http://prod-01.lumen.example:8080' }]).said[0]).toMatch(
      /^El de la derecha es el puerto adentro del contenedor/,
    );
  });

  it('Browser reactions: https on a plain HTTP nginx, and the store’s name with a port', () => {
    const play = playAll(atM35(), ['docker run -d --name status -p 8080:80 nginx']);
    expect(after(play, [{ visit: 'https://prod-01.lumen.example:8080' }]).said[0]).toMatch(
      /^Ese error es por el `https:\/\/`/,
    );
    expect(
      after(play, [{ desk: { type: 'browser.visit', url: 'http://lumen.example:8080' } }]).said[0],
    ).toMatch(/^`lumen.example` es la dirección de la tienda/);
  });

  it('a run without -d is attached to the Terminal', () => {
    const { said } = after(atM35(), ['docker run --name status -p 8080:80 nginx']);
    expect(said).toContain(
      'Así quedó pegado a tu terminal: si cortás con Ctrl+C, se frena. Con `-d` queda andando de fondo.',
    );
  });

  it('asking run for help (`-help`, `--help`) or a failed run is not attached to anything', () => {
    for (const line of ['docker run -help', 'docker run --help', 'docker run']) {
      expect(after(atM35(), [line]).said).not.toContain(
        'Así quedó pegado a tu terminal: si cortás con Ctrl+C, se frena. Con `-d` queda andando de fondo.',
      );
    }
  });
});

describe('Act 3 challenge — Chequeo de salud', () => {
  it('can be completed without hints, with the answers computed from the state', () => {
    const play = playAll(reach3(CHALLENGE), EXPECTED3[CHALLENGE] ?? []);
    expect(completed(play, CHALLENGE)).toBe(true);
    expect(play.state.hints[CHALLENGE] ?? 0).toBe(0);
    expect(saidSince(play, 0)).toContain('Todo sano 👌');
  });

  it('each question needs a look after the trigger', () => {
    const play = reach3(CHALLENGE);
    expect(pending(play)?.open).toBe(false);
    expect(optionIds(playAll(play, ['docker ps']))).toEqual([
      'none',
      'lumen-worker',
      'lumen-api',
      'lumen-migrations',
    ]);
  });

  it('the biggest memory is read from the user’s own snapshot', () => {
    const play = playAll(reach3(CHALLENGE), [
      'docker ps',
      { answer: ['h-restarting', 'none'] },
      'docker stats --no-stream',
    ]);
    const { said } = after(play, [{ answer: ['h-memory', 'lumen-worker'] }]);
    expect(said).toEqual([
      'Tiene el MEM % más alto, pero es sobre su límite de 512. En MEM USAGE, ¿quién usa más?',
    ]);
  });

  it('D244: declared ports are the decoys of question 3; the job reply of question 1', () => {
    const play = playAll(reach3(CHALLENGE), ['docker ps']);
    expect(after(play, [{ answer: ['h-restarting', 'lumen-migrations'] }]).said).toEqual([
      'Ese es un job: terminó con 0, y no vuelve a arrancar. `Exited (0)` es que terminó bien.',
    ]);
    const atPorts = playAll(play, [
      { answer: ['h-restarting', 'none'] },
      'docker stats --no-stream',
      { answer: ['h-memory', 'lumen-db'] },
    ]);
    expect(optionIds(atPorts)).toEqual(['only-80', '80-8080', 'web-and-api', 'db-and-redis']);
    expect(after(atPorts, [{ answer: ['h-ports', 'web-and-api'] }]).said).toEqual([
      'El 3000 de la API está declarado, pero no publicado: no tiene flechita. Mirá bien la columna PORTS.',
    ]);
    expect(after(atPorts, [{ answer: ['h-ports', 'db-and-redis'] }]).said).toEqual([
      'Esos los declara la imagen, pero nadie los conecta al server: sin `0.0.0.0:…->`, no están publicados.',
    ]);
  });

  it('a test container on 8080 during the challenge makes «80 y 8080» right', () => {
    const play = playAll(reach3(CHALLENGE), [
      'docker run -d --name test -p 8080:80 nginx',
      'docker ps',
      { answer: ['h-restarting', 'none'] },
      'docker stats --no-stream',
      { answer: ['h-memory', 'lumen-db'] },
    ]);
    const wrong = after(play, [{ answer: ['h-ports', 'only-80'] }]);
    expect(wrong.said).toEqual(['Mirá bien la columna PORTS: ¿es el único?']);
    const right = after(play, [{ answer: ['h-ports', '80-8080'] }]);
    expect(right.said.slice(0, 2)).toEqual(['Anotado.', '¿Y ese 8080? Regla 4 😉']);
    expect(completed(right.play, CHALLENGE)).toBe(true);
  });
});

describe('Act 3 pacing (D238)', () => {
  it('M3.3 opens on the next command or 10 s after M3.2, and its lines 2–3 follow 8 s apart', () => {
    const answered = playAll(reach3('M3.2'), (EXPECTED3['M3.2'] ?? []).slice(0, -1));
    expect(missionId(answered)).toBe('M3.2');
    const opened = after(answered, ['docker ps']);
    expect(missionId(opened.play)).toBe('M3.3');
    expect(opened.said).toHaveLength(1);
    expect(opened.said[0]).toMatch(/^Eso\. Anoche hubo ofertas/);
    const line2 = after(opened.play, [{ wait: 9_000 }]);
    expect(line2.said).toHaveLength(1);
    expect(line2.said[0]).toMatch(/^Como el batch quedó sin terminar/);
    const line3 = after(line2.play, [{ wait: 9_000 }]);
    expect(line3.said[0]).toMatch(/^Le voy a subir la memoria/);
  });

  it('M3.4 opens 10 s after M3.3’s closing, M3.5’s line 1 10 s after M3.4’s', () => {
    const cut = playAll(atM33(), ['docker update --restart=no lumen-worker']);
    expect(missionId(cut)).toBe('M3.3');
    expect(missionId(playAll(cut, [{ wait: 10_000 }]))).toBe('M3.4');
    const fixed = playAll(reach3('M3.4'), (EXPECTED3['M3.4'] ?? []).slice(0, -1));
    expect(missionId(fixed)).toBe('M3.4');
    const opened = after(fixed, [{ wait: 10_000 }]);
    expect(missionId(opened.play)).toBe('M3.5');
    expect(opened.said).toEqual([M35_LINE1]);
    expect(saidSince(playAll(opened.play, [{ wait: M35_LINES }]), 0).slice(-2)[0]).toMatch(
      /^Arranquemos por lo básico/,
    );
  });
});

describe('MVP close — the Wiki update', () => {
  it('Lucía applies W1 and W2, then W3 and W4 with the right answers', () => {
    const play = playAll(reach3(WIKI_CLOSE), EXPECTED3[WIKI_CLOSE] ?? []);
    expect(effects(play)).toEqual(
      expect.arrayContaining(['wiki.w1', 'wiki.w2', 'wiki.w3', 'wiki.w4']),
    );
    expect(effects(play).filter((e) => e.startsWith('wiki.'))).toHaveLength(4);
    expect(play.state.actDone).toBe(true);
    expect(saidSince(play, 0).slice(-2)).toEqual([
      'Tres días y ya apagaste dos incendios: un checkout sin key y un worker sin memoria. Y en los dos miraste antes de tocar.',
      'Primera semana superada, y eso que recién es miércoles 😄',
    ]);
  });

  it('a wrong runbook answer records no edit', () => {
    const play = reach3(WIKI_CLOSE);
    const { play: next, said } = after(play, [{ answer: ['w3-runbook', 'restart'] }]);
    expect(said).toEqual(['Esa fue justo la trampa 😅']);
    expect(effects(next)).not.toContain('wiki.w3');
  });

  it('a save of the finished act restores', () => {
    const play = playAll(reach3(WIKI_CLOSE), EXPECTED3[WIKI_CLOSE] ?? []);
    expect(() => JSON.parse(progressSave(play))).not.toThrow();
  });
});
