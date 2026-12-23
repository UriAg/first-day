/**
 * Act 3 scenario tests: M3.1–M3.5, the challenge, the MVP close (the Wiki update), the act's
 * guards and reactions, played over a real workstation (Act 3's snapshot) with the mission
 * engine. Source: chapters/docker/script.md, "ACT 3": "World details for Act 3", "Act 3
 * conventions (engine)" and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { currentAct, requestHint, shownHints } from '../../../engine';
import { dockerChapter } from '../index';
import { COMPOSE_PATH } from '../world/effects';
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
  sh,
  saidSince,
  setWorkerMemory,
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
const CLEANUP = 'Ahora borralo, que era una prueba: regla de oro número 4 de la wiki.';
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

const EARLY_EDIT =
  '¡Pará! El cambio puede estar bien, pero si lo recreás ahora se va la evidencia. Primero, qué pasó.';
const NOTHING_TO_APPLY =
  'El `compose.yaml` todavía dice 256 MB: Compose no tiene nada que aplicar.';
const LOOP =
  'Ahí está: `lumen-worker` se cae y Docker lo vuelve a arrancar. Es el que manda los mails.';
const HOW_MANY = ' ¿Cuántas veces van? Docker lo cuenta en su ficha.';
const OVER_500 = 'Más de 500 veces desde la medianoche 😱 Y nadie se enteró.';
const MEASURE =
  'Arrancó, y ya está con las facturas. ¿Le alcanza con 512, o va a volver a morir? Medilo ahora, mientras las procesa.';
const FITS = 'Unos 400 de 512: entra, con margen finito.';
const SURVIVED =
  'Terminó las facturas sin morir: entra. Con cuánto margen, no sabemos: el pico no lo medimos.';
const MAILS_ASK =
  'Los mails esperan en la cola a que termine las facturas. Fijate que empiecen a salir.';
const MAILS_OUT = [
  'Están saliendo 🎉 Le aviso a Caro.',
  '¡Ya me están contestando clientes que les llegó el mail! 🙌 Gracias.',
];
const UNMEASURED =
  'Ya terminó las facturas. El pico te lo perdiste: fijate al menos si pasó el batch sin morir.';
const COUNT = "docker inspect -f '{{.RestartCount}}' lumen-worker";
const UP = 'docker compose up -d worker';
/** M3.4 in the project's folder. */
const inM34 = () => playAll(reach3('M3.4'), ['cd /srv/lumen']);
/** An edit of the project's file. */
const yaml = (change: (c: string) => string): Action => ({ edit: [COMPOSE_PATH, change] });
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

  it('opens with Caro and Lucía, and nothing to answer', () => {
    const play = startAct3();
    expect(saidSince(play, 0)).toContain(
      '¡Buen día! 👋 Me están escribiendo clientes que compraron anoche: no les llegó el mail de confirmación. El pago sí salió, eh.',
    );
    expect(pending(play)).toBeUndefined();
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

  it('a worker stopped by hand is not started before the cause is known', () => {
    const play = playAll(startAct3(), ['ssh prod-01', 'cd /srv/lumen', 'docker stop lumen-worker']);
    for (const line of [
      'docker start lumen-worker',
      'docker compose start worker',
      'docker compose up -d',
    ]) {
      expect(after(play, [line]).said, line).toEqual([EVIDENCE]);
    }
  });

  it('an early edit is not applied, and counts later', () => {
    const play = playAll(startAct3(), ['ssh prod-01', 'cd /srv/lumen']);
    // Nothing changed: it runs, and touches nothing.
    expect(after(play, ['docker compose up -d']).said).toEqual([NOTHING_TO_APPLY]);
    const edited = after(play, [setWorkerMemory('512m')]);
    expect(edited.said).toEqual([]);
    const applied = after(edited.play, ['docker compose up -d']);
    expect(applied.play.output).toBe(STOPPED);
    expect(applied.said).toEqual([EARLY_EDIT]);
    expect(worker(applied.play)?.state.restartCount).toBeGreaterThan(500);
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
  it('expected path: docker ps, then the restart count', () => {
    const seen = after(startAct3(), ['ssh prod-01', 'docker ps']);
    expect(seen.said).toEqual([LOOP + HOW_MANY]);
    const { play, said } = after(seen.play, [COUNT]);
    expect(said[0]).toBe(OVER_500);
    expect(missionId(play)).toBe('M3.2');
  });

  it('alternatives: a full inspect, or the count alone, say it all at once', () => {
    for (const line of [
      'docker inspect lumen-worker',
      "docker inspect -f '{{.State.Status}} {{.RestartCount}}' lumen-worker",
      COUNT,
    ]) {
      const { play, said } = after(startAct3(), ['ssh prod-01', line]);
      expect(said.slice(0, 2), line).toEqual([LOOP, OVER_500]);
      expect(missionId(play), line).toBe('M3.2');
    }
  });

  it('caught it `Up`: look at CREATED and STATUS, and look again', () => {
    const play = untilRunning(playAll(startAct3(), ['ssh prod-01']));
    const { play: next, said } = after(play, ['docker ps']);
    expect(said).toEqual([
      'Mirá CREATED y STATUS de `lumen-worker`: lo crearon ayer y arrancó hace segundos. Volvé a mirar en un ratito.',
    ]);
    expect(after(next, [{ wait: 10_000 }, 'docker ps']).said).toEqual([LOOP + HOW_MANY]);
  });

  it('already stopped: it is quiet now, and the count still closes the mission', () => {
    const { play, said } = after(startAct3(), [
      'ssh prod-01',
      'docker stop lumen-worker',
      'docker ps -a',
    ]);
    expect(said).toEqual([
      '`lumen-worker` ahora está quieto, pero algo le pasó anoche. Es el que manda los mails. ¿Cuántas veces lo levantó Docker? Lo cuenta en su ficha.',
    ]);
    expect(missionId(playAll(play, [COUNT]))).toBe('M3.2');
  });

  it('looked at the API: 30 s later, the Wiki says who sends the emails', () => {
    const play = playAll(startAct3(), ['ssh prod-01', 'docker logs lumen-api --tail 5']);
    expect(after(play, [{ wait: 31_000 }]).said).toEqual([
      'La API está bien. Los mails los manda otro: lo dice la wiki 😉',
    ]);
  });
});

describe('M3.2 — ¿Quién lo mata?', () => {
  it('expected path: logs and OOMKilled true', () => {
    const play = playAll(reach3('M3.2'), (EXPECTED3['M3.2'] ?? []).slice(0, 2));
    expect(pending(play)?.options.map((o) => o.text)).toEqual([
      'Su límite de memoria',
      'La memoria del server',
      'Un error del código',
      'Un `docker stop`',
    ]);
    const { play: closed, said } = after(play, [{ answer: ['m32-cause', 'limit'] }]);
    expect(said).toEqual([
      'Eso: `OOMKilled: true`. Se pasa de su límite, 256 MB, y el kernel lo mata con SIGKILL, la señal 9: 128 + 9 = 137.',
      'Por eso el log se corta sin error: SIGKILL no le da tiempo a escribir nada.',
    ]);
    expect(missionId(playAll(closed, [{ wait: 10_000 }]))).toBe('M3.3');
  });

  it('the cause question opens only with the proof', () => {
    const play = playAll(reach3('M3.2'), ['docker logs lumen-worker --tail 30']);
    expect(pending(play)?.question.id).toBe('m32-cause');
    expect(pending(play)?.open).toBe(false);
  });

  it('only the logs: 60 s later, Lucía points to the ficha', () => {
    const play = playAll(reach3('M3.2'), ['docker logs lumen-worker --tail 30']);
    expect(after(play, [{ wait: 61_000 }]).said).toEqual([
      'El log se corta y no dice por qué. ¿Y Docker, qué anotó de esa muerte?',
    ]);
  });

  it('wrong answers get their replies and the question stays', () => {
    const play = playAll(reach3('M3.2'), (EXPECTED3['M3.2'] ?? []).slice(0, 2));
    const server = after(play, [{ answer: ['m32-cause', 'server-memory'] }]);
    expect(server.said).toEqual(['Al server le sobra. ¿Cuánta tiene permitida el worker?']);
    expect(pending(server.play)?.question.id).toBe('m32-cause');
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
    expect(pending(play)?.open).toBe(true);
    const answeredCause = after(play, [{ answer: ['m32-cause', 'limit'] }]);
    expect(answeredCause.said[0]).toMatch(/^Eso: con esas pistas, memoria\./);
    play = playAll(answeredCause.play, [{ wait: 10_000 }]);
    expect(completed(play, 'M3.2')).toBe(true);
    // Already cut: the variant of M3.3's line 3, its closing 10 s later, and M3.4 10 s after it.
    play = playAll(play, [{ wait: M33_LINES }, { wait: 10_000 }]);
    expect(missionId(play)).toBe('M3.3');
    play = playAll(play, [{ wait: 10_000 }]);
    expect(completed(play, 'M3.3')).toBe(true);
    expect(saidSince(play, 0)).toContain(
      'Y veo que ya lo frenaste 😉 Después le subimos la memoria en el `compose.yaml`.',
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
    expect(said).toHaveLength(1);
    const later = playAll(play, [{ wait: 90_000 }]);
    expect(completed(later, 'M3.3')).toBe(true);
    expect(saidSince(later, 0).some((t) => t.startsWith('Bueno, con eso dejó de morirse'))).toBe(
      true,
    );
  });

  it('compose up -d before the change: nothing to apply', () => {
    const { said } = after(atM33(), ['cd /srv/lumen', UP]);
    expect(said).toEqual([NOTHING_TO_APPLY]);
    // Stopped by hand, Compose starts it as it was.
    const stopped = after(reach3('M3.3'), ['docker stop lumen-worker', 'cd /srv/lumen', UP]);
    expect(stopped.said).toEqual([
      NOTHING_TO_APPLY,
      'Y como estaba frenado, lo arrancó tal cual… y va a volver a morir.',
    ]);
  });

  it('recreated before the change: it dies again, and the loop is not cut', () => {
    const { play, said } = after(atM33(), [
      'cd /srv/lumen',
      'docker compose up -d --force-recreate worker',
    ]);
    expect(said).toEqual([
      'Lo recreaste con lo que dice el archivo, que todavía es 256 MB: va a volver a morir. Y los logs de anoche se fueron con el contenedor viejo.',
    ]);
    expect(completed(playAll(play, [{ wait: 30_000 }]), 'M3.3')).toBe(false);
  });

  it('the file edited before the ask: line 3 says so', () => {
    const { said } = after(reach3('M3.3'), [setWorkerMemory('512m'), { wait: M33_LINES }]);
    expect(said.at(-1)).toMatch(/^Veo que ya le cambiaste la memoria en el archivo 👌/);
  });

  it('applied from the file: the loop is cut, and M3.4 opens at the measurement', () => {
    const { play, said } = after(atM33(), [
      'cd /srv/lumen',
      setWorkerMemory('512m'),
      UP,
      { wait: 12_000 },
    ]);
    expect(said).toEqual([
      'Bueno, fuiste directo al arreglo: contenedor nuevo, con la memoria del archivo, y sin loop. Los logs de anoche se fueron con el viejo.',
    ]);
    const opened = after(play, [{ wait: 13_000 }]);
    expect(missionId(opened.play)).toBe('M3.4');
    expect(opened.said).toEqual([MEASURE]);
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
  it('opens with the ask: the user edits the file', () => {
    const play = reach3('M3.4');
    expect(saidSince(play, 0).slice(-3)).toEqual([
      'Subile el límite al worker a `512m` en el `compose.yaml` y aplicalo.',
      'Se edita con `nano /srv/lumen/compose.yaml`: cambiás el valor, Ctrl+O guarda y Ctrl+X sale.',
      'Ojo, que esto es un parche: el problema de fondo es cargar 5000 facturas en memoria de una. Le abro un ticket al equipo de la API. Pero hoy necesitamos que salgan los mails.',
    ]);
    expect(effects(play)).toEqual([]);
    expect(pending(play)).toBeUndefined();
  });

  it('expected path: edited, recreated, measured during the batch, the emails going out', () => {
    const applied = after(inM34(), [setWorkerMemory('512m'), UP]);
    expect(applied.said).toEqual([]);
    const asked = after(applied.play, [{ wait: 3_000 }]);
    expect(asked.said).toEqual([MEASURE]);
    const measured = after(asked.play, [{ wait: 6_000 }, 'docker stats --no-stream']);
    expect(measured.said).toEqual([FITS, MAILS_ASK]);
    const mails = after(measured.play, [{ wait: 40_000 }, 'docker logs lumen-worker']);
    expect(mails.said).toEqual(MAILS_OUT);
    const closed = after(mails.play, [{ wait: 10_000 }]);
    expect(closed.said).toHaveLength(2);
    expect(missionId(playAll(closed.play, [{ wait: 10_000 }]))).toBe('M3.5');
    expect(worker(closed.play)?.config.memoryLimit).toBe(536_870_912);
    expect(worker(closed.play)?.config.restartPolicy.name).toBe('unless-stopped');
    expect(worker(closed.play)?.state.restartCount).toBe(0);
  });

  it('any value the batch fits in is accepted, by any Compose route, in the user’s words', () => {
    for (const [value, line, limit] of [
      ['600m', 'docker compose up -d', '600'],
      ['0.5g', 'docker compose up -d --force-recreate worker', '512'],
      ['1g', 'docker rm -f lumen-worker && docker compose up -d', '1024'],
    ] as const) {
      const { play, said } = after(inM34(), [
        setWorkerMemory(value),
        line,
        { wait: 9_000 },
        'docker stats --no-stream',
        { wait: 40_000 },
        'docker logs lumen-worker',
        { wait: 10_000 },
      ]);
      expect(said, value).toContain(`Unos 400 de ${limit}: entra, con margen finito.`);
      expect(said.at(-1), value).toContain(`con ${limit} compramos tiempo`);
      expect(missionId(playAll(play, [{ wait: 10_000 }])), value).toBe('M3.5');
    }
  });

  it('edited before the ask: only the apply is asked', () => {
    const play = reach3('M3.4', {
      'M3.3': [setWorkerMemory('512m'), ...(EXPECTED3['M3.3'] ?? [])],
    });
    expect(saidSince(play, 0).slice(-2)[0]).toBe('Veo que ya lo cambiaste 👌 Aplicalo.');
    expect(after(play, ['cd /srv/lumen', UP, { wait: 3_000 }]).said).toEqual([MEASURE]);
  });

  it('applied without editing: Compose has nothing to apply', () => {
    expect(after(inM34(), [UP]).said).toContain(NOTHING_TO_APPLY);
  });

  it('saved, not applied: 30 s later', () => {
    const play = playAll(inM34(), [setWorkerMemory('512m')]);
    expect(after(play, [{ wait: 25_000 }]).said).toEqual([]);
    expect(after(play, [{ wait: 31_000 }]).said).toEqual([
      'El archivo ya lo dice. ¿Y el contenedor?',
    ]);
  });

  it('a new file in another folder', () => {
    const { said } = after(reach3('M3.4'), [
      { edit: ['/home/dev/compose.yaml', () => 'services:\n'] },
    ]);
    expect(said).toEqual([
      'Ese `compose.yaml` es nuevo, en otra carpeta. El de la tienda está en `/srv/lumen`.',
    ]);
  });

  it('the wrong service, the wrong level and a broken file', () => {
    const api = after(inM34(), [
      yaml((c) => c.replace('  api:\n', '  api:\n    mem_limit: 512m\n')),
    ]);
    expect(api.said).toEqual(['Eso quedó en `api`. ¿Es el que tenía que cambiar?']);
    const LEVEL =
      'Fijate de qué cuelga esa línea: en YAML, los espacios del principio deciden de quién es.';
    const BROKEN =
      'Ese archivo así no lo lee Compose. Desde `/srv/lumen`, `docker compose config` te dice qué no entiende, y dónde.';
    // Under `environment` it is one more variable, and the file is valid.
    const level = after(inM34(), [
      yaml((c) => c.replace('    mem_limit: 256m', '      mem_limit: 512m')),
    ]);
    expect(level.said).toEqual([LEVEL]);
    // At the root, Compose refuses the file.
    const root = after(inM34(), [
      yaml((c) => c.replace('    mem_limit: 256m\n', '').replace(/^/, 'mem_limit: 512m\n')),
    ]);
    expect(root.said).toEqual([BROKEN]);
    expect(after(root.play, ['docker compose config']).said).toEqual([LEVEL]);
    expect(after(inM34(), [setWorkerMemory('512mm')]).said).toEqual([BROKEN]);
  });

  it('no unit, no limit, too low, too much', () => {
    const bytes = after(inM34(), [setWorkerMemory('512')]);
    expect(bytes.said).toEqual(['¿512 qué? Sin unidad son bytes.']);
    expect(sh(bytes.play, UP).output).toContain('Minimum memory limit allowed is 6MB');
    const none = after(inM34(), [yaml((c) => c.replace(/ *mem_limit: .*\n/, ''))]);
    expect(none.said).toEqual([
      'Sin límite, si un día se descontrola se come la memoria de todo el server. Ponele uno.',
    ]);
    expect(after(none.play, [UP, { wait: 60_000 }]).said).toEqual([]);
    const low = after(inM34(), [setWorkerMemory('300m'), UP, { wait: 15_000 }]);
    expect(low.said).toEqual(['Volvió a morir. ¿Cuánto le dejaste?']);
    // And from there, the right value closes it.
    const fixed = after(low.play, [
      setWorkerMemory('512m'),
      UP,
      { wait: 9_000 },
      'docker stats --no-stream',
    ]);
    expect(fixed.said).toEqual([MEASURE, FITS, MAILS_ASK]);
    const high = after(inM34(), [setWorkerMemory('2g'), UP]);
    expect(high.said).toEqual(['Anda, pero ¿tanto? Quedamos en 512.']);
  });

  it('trap: starting the old container brings back 256 MB', () => {
    const { said } = after(reach3('M3.4'), ['docker start lumen-worker']);
    expect(said).toContain(
      'Ese es el contenedor de antes, con 256 MB. El límite va en el archivo, y le llega solo a un contenedor nuevo. Como la key del martes 😉',
    );
  });

  it('the batch ended unmeasured: a snapshot at rest is not enough, its logs or RestartCount are', () => {
    const ended = after(inM34(), [setWorkerMemory('512m'), UP, { wait: 45_000 }]);
    expect(ended.said).toEqual([MEASURE, UNMEASURED]);
    const rest = after(ended.play, ['docker stats --no-stream']);
    expect(rest.said).toEqual([]);
    expect(after(rest.play, [COUNT]).said).toEqual([SURVIVED, MAILS_ASK]);
    // The logs that show the batch done and the emails: no need to ask for them.
    const logs = after(playAll(rest.play, [{ wait: 10_000 }]), ['docker logs lumen-worker']);
    expect(logs.said).toEqual([SURVIVED, ...MAILS_OUT]);
  });

  it('the emails: too early during the batch, then the queue going down counts too', () => {
    const play = playAll(inM34(), [
      setWorkerMemory('512m'),
      UP,
      { wait: 9_000 },
      'docker stats --no-stream',
    ]);
    const TOO_EARLY =
      'Todavía está con las facturas: primero termina eso, después los mails. Dale un minuto y mirá de nuevo.';
    expect(after(play, ['docker logs lumen-worker']).said).toEqual([TOO_EARLY]);
    const early = after(play, ['docker exec lumen-redis redis-cli llen queue:emails']);
    expect(early.said).toEqual([TOO_EARLY]);
    const later = after(early.play, [
      { wait: 60_000 },
      'docker compose exec redis redis-cli llen queue:emails',
    ]);
    expect(later.said).toEqual(MAILS_OUT);
  });

  it('patched by hand first: the new container has no batch, and nothing is a dead end', () => {
    const play = reach3('M3.4', {
      'M3.3': [
        { wait: M33_LINES },
        'docker update -m 512m lumen-worker',
        { wait: 120_000 },
        { wait: 10_000 },
      ],
    });
    const { play: next, said } = after(play, [
      'cd /srv/lumen',
      setWorkerMemory('512m'),
      UP,
      { wait: 3_000 },
    ]);
    expect(said).toEqual([
      'Arrancó, ahora con la memoria del archivo. Las facturas ya las había terminado el de antes.',
      MAILS_ASK,
    ]);
    const queue = after(next, ['docker exec lumen-redis redis-cli llen queue:emails']);
    expect(queue.said).toEqual(MAILS_OUT);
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
  const TAKEN =
    'Uh, cierto 🤦‍♀️ El 80 del server ya lo tiene alguien. Fijate quién, y para la prueba usá otro puerto del server.';
  const PAGE_A = '¡Anda! El 80 del server es uno solo, y es de `lumen-web`.';
  const PAGE_B =
    '¡Anda! Te había dicho el 80, y con ese fallaba: el 80 del server es uno solo, y es de `lumen-web`.';
  const TEST_PAGE: Action = { visit: 'http://prod-01.lumen.example:8080' };

  it('branch A: port 80 taken, 8080, the page and the cleanup', () => {
    const failed = after(atM35(), ['docker run -d --name status -p 80:80 nginx']);
    expect(failed.play.exitCode).toBe(125);
    expect(failed.play.output).toContain('Bind for 0.0.0.0:80 failed: port is already allocated');
    expect(failed.said).toEqual([TAKEN]);
    const seen = after(failed.play, [
      'docker ps',
      'docker rm status',
      'docker run -d --name status -p 8080:80 nginx',
      TEST_PAGE,
    ]);
    expect(seen.said).toEqual([PAGE_A, CLEANUP]);
    expect(completed(seen.play, 'M3.5')).toBe(false);
    const done = after(seen.play, ['docker rm -f status']);
    expect(completed(done.play, 'M3.5')).toBe(true);
    expect(done.said[0]).toBe(M35_CLOSING);
  });

  it('branch A: the name is still taken by the Created leftover', () => {
    const play = playAll(atM35(), ['docker run -d --name status -p 80:80 nginx']);
    const { said } = after(play, ['docker run -d --name status -p 8080:80 nginx']);
    expect(said).toEqual([
      'Ese nombre lo tiene el `status` del intento anterior: quedó `Created`, aunque nunca arrancó. Fijate en `docker ps -a`.',
    ]);
  });

  it('branch A: another name, then the Created leftover is pointed out', () => {
    let play = playAll(atM35(), [
      'docker run -d --name status -p 80:80 nginx',
      'docker run -d --name status2 -p 8080:80 nginx',
      TEST_PAGE,
      'docker rm -f status2',
    ]);
    expect(completed(play, 'M3.5')).toBe(false);
    const waited = after(play, [{ wait: 21_000 }]);
    expect(waited.said).toEqual(['Bien. ¿Y el del primer intento? Fijate en `docker ps -a`.']);
    play = playAll(waited.play, ['docker rm status']);
    expect(completed(play, 'M3.5')).toBe(true);
  });

  it('branch B: 8080 from the start', () => {
    const { play, said } = after(atM35(), [
      'docker run -d --name status -p 8080:80 nginx',
      TEST_PAGE,
    ]);
    expect(said).toEqual([PAGE_B, CLEANUP]);
    expect(completed(playAll(play, ['docker rm -f status']), 'M3.5')).toBe(true);
  });

  it('already cleaned up when the page is commented: no request, the closing says so', () => {
    // Faster than Lucía's lines 2 and 3.
    const play = playAll(reach3('M3.5'), [
      'docker run -d --name status -p 8080:80 nginx',
      TEST_PAGE,
      'docker rm -f status',
    ]);
    const { play: done, said } = after(play, [{ wait: M35_LINES }]);
    expect(completed(done, 'M3.5')).toBe(true);
    expect(said).not.toContain(CLEANUP);
    const at = said.indexOf('Y veo que ya lo borraste 👌');
    expect(said.slice(at - 1, at + 2)).toEqual([
      PAGE_B,
      'Y veo que ya lo borraste 👌',
      M35_CLOSING,
    ]);
  });

  it('running and not looked at: 45 s later', () => {
    const play = playAll(atM35(), ['docker run -d --name status -p 8080:80 nginx']);
    expect(after(play, [{ wait: 40_000 }]).said).toEqual([]);
    expect(after(play, [{ wait: 46_000 }]).said).toEqual([
      'Ya está corriendo. Miralo en el navegador: el nombre del server, dos puntos y el puerto que elegiste.',
    ]);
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

  it('in any order; half of it gets a nudge 30 s later', () => {
    const state = playAll(reach3(CHALLENGE), ['docker ps']);
    expect(after(state, [{ wait: 31_000 }]).said).toEqual([
      'Estado y puertos, bien. ¿Y la memoria?',
    ]);
    const memory = playAll(reach3(CHALLENGE), [
      'docker stats --no-stream',
      { answer: ['h-memory', 'lumen-db'] },
    ]);
    expect(after(memory, [{ wait: 31_000 }]).said).toEqual([
      'Memoria, bien. ¿Y el estado y los puertos?',
    ]);
    expect(completed(playAll(memory, ['docker compose -p lumen ps']), CHALLENGE)).toBe(true);
  });

  it('the biggest memory is read from the user’s own snapshot', () => {
    const play = playAll(reach3(CHALLENGE), ['docker stats --no-stream']);
    const { said } = after(play, [{ answer: ['h-memory', 'lumen-worker'] }]);
    expect(said).toEqual([
      'Su MEM % es sobre su propio límite, no sobre todo el server. En MEM USAGE, ¿quién usa más?',
    ]);
    // A snapshot of one container does not say who uses the most.
    const one = playAll(reach3(CHALLENGE), ['docker stats --no-stream lumen-db']);
    expect(pending(one)?.open ?? false).toBe(false);
  });

  it('not sane: a stopped service, or a test container publishing a port; then a new look', () => {
    const stopped = after(reach3(CHALLENGE), ['docker stop lumen-worker', 'docker ps']);
    expect(stopped.said).toEqual(['¿Seguro? Mirá bien la columna STATUS.']);
    const stray = after(reach3(CHALLENGE), [
      'docker run -d --name test -p 8081:80 nginx',
      'docker ps',
      'docker ps',
    ]);
    expect(stray.said).toEqual(['¿Y ese 8081? Regla 4 😉', '¿Y ese 8081? Regla 4 😉']);
    const clean = playAll(stray.play, [
      'docker rm -f test',
      'docker stats --no-stream',
      { answer: ['h-memory', 'lumen-db'] },
    ]);
    expect(completed(clean, CHALLENGE)).toBe(false);
    expect(completed(playAll(clean, ['docker ps']), CHALLENGE)).toBe(true);
  });
});

describe('Act 3 pacing (D238)', () => {
  it('M3.3 opens on the next command or 10 s after M3.2, and its lines 2–3 follow 8 s apart', () => {
    const answered = playAll(reach3('M3.2'), (EXPECTED3['M3.2'] ?? []).slice(0, -1));
    expect(missionId(answered)).toBe('M3.2');
    const opened = after(answered, ['docker ps']);
    expect(missionId(opened.play)).toBe('M3.3');
    expect(opened.said).toHaveLength(1);
    expect(opened.said[0]).toMatch(/^Anoche hubo ofertas/);
    const line2 = after(opened.play, [{ wait: 9_000 }]);
    expect(line2.said).toHaveLength(1);
    expect(line2.said[0]).toMatch(/^Como el batch quedó sin terminar/);
    const line3 = after(line2.play, [{ wait: 9_000 }]);
    expect(line3.said[0]).toMatch(/^Después le subimos la memoria/);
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
  it('Lucía applies W1 to W4 at her message, asks nothing, and the act closes', () => {
    const opened = reach3(WIKI_CLOSE);
    expect(effects(opened).filter((e) => e.startsWith('wiki.'))).toEqual([
      'wiki.w1',
      'wiki.w2',
      'wiki.w3',
      'wiki.w4',
    ]);
    expect(saidSince(opened, 0).slice(-2)).toEqual([
      'Todo sano 👌',
      'La wiki ya está al día: la versión, la ruta y dos filas nuevas en el runbook, con lo que hiciste estos tres días. Mirala si querés.',
    ]);
    expect(pending(opened)).toBeUndefined();
    for (const action of [
      { wait: 11_000 },
      'docker ps',
      {
        desk: { type: 'browser.visit', url: 'https://wiki.lumen.example/plataforma/onboarding' },
      },
    ] as Action[]) {
      const { play, said } = after(opened, [action]);
      expect(play.state.actDone).toBe(true);
      expect(said).toEqual([
        'Tres días y ya apagaste dos incendios: un checkout sin key y un worker sin memoria. Y en los dos miraste antes de tocar.',
        'Primera semana superada, y eso que recién es miércoles 😄',
      ]);
    }
  });

  it('a save of the finished act restores', () => {
    const play = playAll(reach3(WIKI_CLOSE), EXPECTED3[WIKI_CLOSE] ?? []);
    expect(() => JSON.parse(progressSave(play))).not.toThrow();
  });
});
