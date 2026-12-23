/**
 * Act 2 scenario tests: M2.1–M2.4, the challenge, the act's guards and reactions, played over a
 * real workstation (Act 2's snapshot) with the mission engine. Source: chapters/docker/script.md,
 * "ACT 2": "World details for Act 2", "Act 2 conventions (engine)" and each mission's
 * "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { currentAct, requestHint, shownHints } from '../../../engine';
import { COMPOSE_VERSION } from '../../../simulators/docker';
import { run } from '../../../simulators/ssh';
import { dockerChapter } from '../index';
import { act1World } from '../world/act1';
import { MANUAL } from '../manual';
import { NEW_PAYMENT_KEY, NEW_SMTP_PASSWORD, ENV_PATH, readFile } from '../world/effects';
import {
  EXPECTED2,
  buy,
  missionId,
  pending,
  playAll,
  reach2,
  reply,
  saidSince,
  sh,
  startAct2,
  type Action,
  workstation,
  type Play,
} from './harness';

const STOPPED = 'simulador: Lucía te frenó antes de que corriera: no se ejecutó.\n';
const DOWN =
  '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉';
const OUTSIDE =
  '¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉';
const ATTACHED =
  '¡Ojo! Sin `-d`, `up` se queda pegado a tu terminal mostrando los logs de todos los contenedores, y si lo cortás con Ctrl+C, los frena a todos. En el server, siempre con `-d`.';
const TOO_EARLY =
  'Pará, que todavía no sabemos qué pasa 🙂 Reiniciar a ciegas puede tapar la evidencia.';
const STILL_EMPTY =
  'Mmm… el `.env` tiene la key nueva y la API sigue sin verla. Mirá `lumen-api` en `docker ps`: ¿qué dicen CREATED y STATUS?';
const MIGRATIONS_LINE =
  'Ah, y si viste que arrancó `lumen-migrations`: `up -d` arranca todo servicio que no esté corriendo, y `migrations` es un job que había terminado. Corrió, no encontró nada pendiente y salió con 0. Normal.';
const RECREATED_ALL =
  'Anduvo, pero recreaste todos los contenedores, base incluida. En prod, cuanto menos toques, mejor: `up -d` sin `--force-recreate` recrea solo lo que cambió.';
const TOUCHED_API = 'Eso tocó la API, y esa variable no la usa. ¿Quién manda los mails?';
const APPLIED_BEFORE = 'La próxima, primero avisá 😉';
const EVIDENCE =
  '¡Pará! El cambio puede estar bien, pero si lo recreás ahora se va la evidencia. Primero, qué pasó.';
const FOUND =
  'Ahí está: a la API le falta la key de pagos. Y `lumen-api` está `(healthy)` desde anoche. Raro, ¿no?';
const EMPTY = 'Está, pero vacía. Para la app es lo mismo que no tenerla.';
const SOURCE = '¿Dónde hay que arreglarlo?';
const PUT_BACK = 'Ese valor lo da el proveedor, no se inventa: lo volví a dejar como estaba 🙂';
const MADE_UP =
  'Esa key no se inventa: la da el proveedor. Cuando sepamos qué pasa, pongo yo la buena.';
const ONLY_WORKER =
  'Eso 👌 `SMTP_PASSWORD` la usa solo el worker, así que era el único que había que recrear.';
const ACT_CLOSE = [
  'Listo, las dos keys aplicadas.',
  'Hoy hiciste un incidente completo: lo reprodujiste, encontraste la causa en los logs, la confirmaste adentro del contenedor, aplicaste el arreglo tocando solo lo necesario y lo verificaste como el cliente.',
  'Y lo del `restart`: esa trampa nos pasó a todos 😅 Sumalo a la lista de la wiki: el runbook dice `restart`, pero para un cambio en el `.env` es `docker compose up -d`.',
];
const COMPOSE = '/srv/lumen/compose.yaml';
/** Writes a value on a line of the server's `.env`. */
const setEnv = (key: string, value: string): Action => ({
  edit: [ENV_PATH, (c: string) => c.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`)],
});

/** Runs the actions and returns what the characters said meanwhile. */
function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

const completed = (play: Play, id: string) => play.state.completed.includes(id);
const container = (play: Play, name: string) =>
  play.ws.remote.world.containers.find((c) => c.name === name);
const envOf = (play: Play, name: string, key: string) =>
  container(play, name)
    ?.config.env.find((e) => e.startsWith(`${key}=`))
    ?.slice(key.length + 1);
// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\x1b\[[0-9;]*m/g, '');
const CARO_ASKS = '¿Cómo va lo del #1042? Me siguen escribiendo 😬 ¿Ya se puede pagar?';
const envFile = (play: Play) => readFile(play.ws.remote.host.fs, ENV_PATH) ?? '';

/** On prod-01 in `/srv/lumen`, at the start of a mission. */
const inProject = (id: string) => playAll(reach2(id), ['cd /srv/lumen']);

// --- The snapshot ------------------------------------------------------------------------------

describe('Act 2 snapshot (World details for Act 2)', () => {
  it('opens on Tuesday 09:20 with Lucía and Caro, and the act says what it assumes', () => {
    const play = startAct2();
    const act = currentAct(dockerChapter, play.state);
    expect(act?.id).toBe('act2');
    expect(act?.intro).toBe('Al día siguiente');
    expect(act?.assumes).toContain('`docker ps`, `logs`, `exec` e `inspect`');
    expect(missionId(play)).toBe('M2.1');
    expect(new Date(play.ws.remote.world.now).toISOString()).toMatch(/T09:20:00/);
    // After the Prologue's opening (the engine starts every chapter there).
    expect(saidSince(play, 0).slice(-4)).toEqual([
      '¡Buen día! Caro, de Soporte, va a dejar un ticket en «Tickets»: es para vos.',
      '¡Hola! Soy Caro, de Soporte 👋',
      'Ticket #1042: un cliente no puede pagar. Elige el producto, toca «Comprar» y le sale «No pudimos procesar tu pago». Ya van tres reclamos iguales desde anoche 😬',
      'Antes que nada, reproducilo vos en la tienda. Después fijate en los logs de la API qué pasa cuando alguien compra.',
    ]);
    // Nothing to answer: the state closes the mission.
    expect(pending(play)).toBeUndefined();
    // Every Prologue and Act 1 entry is there from the start.
    const entries = MANUAL.filter((e) => e.act <= 1).map((e) => e.id);
    expect(act?.manual).toEqual(entries);
  });

  it('the API was recreated on Monday with an empty key, on .4; .5 is free', () => {
    const play = startAct2();
    expect(envOf(play, 'lumen-api', 'PAYMENT_API_KEY')).toBe('');
    expect(container(play, 'lumen-api')?.ipAddress).toBe('172.18.0.4');
    const ips = play.ws.remote.world.containers.map((c) => c.ipAddress);
    expect(ips).not.toContain('172.18.0.5');
    expect(container(play, 'lumen-migrations')?.ipAddress).toBe('');
    expect(envFile(play)).toMatch(/^PAYMENT_API_KEY=$/m);
  });

  it('every container carries the Compose labels of the captured version', () => {
    for (const c of startAct2().ws.remote.world.containers) {
      expect(c.config.labels['com.docker.compose.version']).toBe(COMPOSE_VERSION);
      expect(c.config.labels['com.docker.compose.config-hash']).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('the last 50 lines of the API show the night failures, each with its ERROR on stderr', () => {
    const play = sh(sh(startAct2(), 'ssh prod-01'), 'docker logs lumen-api --tail 50');
    const errors = plain(play.output).match(
      /ERROR \[CheckoutService\] PAYMENT_API_KEY is not set/g,
    );
    expect(errors?.length).toBeGreaterThanOrEqual(2);
    expect(plain(play.output)).toContain('POST /checkout 500');
  });

  it('migrations ran twice: on Friday and on Monday', () => {
    const play = sh(sh(startAct2(), 'ssh prod-01'), 'docker logs lumen-migrations');
    expect(play.output.match(/\[migrate\] No pending migrations/g)).toHaveLength(2);
  });

  for (const [name, play] of [
    [
      'Act 1',
      () => playAll({ ...startAct2(), ws: workstation(act1World(), 'act1') }, ['ssh prod-01']),
    ],
    ['Act 2', () => playAll(startAct2(), ['ssh prod-01'])],
  ] as [string, () => Play][]) {
    it(`${name}: up -d on the snapshot as it is recreates nothing (the hashes match the files)`, () => {
      const at = sh(play(), 'cd /srv/lumen');
      const ids = at.ws.remote.world.containers.map((c) => c.id);
      // Straight on the workstation: Act 1's engine would stop a write command.
      const ran = run(at.ws, 'docker compose up -d');
      expect(ran.exitCode).toBe(0);
      const output = ran.output.map((c) => c.text).join('');
      expect(output).not.toContain('Recreate');
      expect(output).toContain('lumen-migrations');
      expect(ran.workstation.remote.world.containers.map((c) => c.id)).toEqual(ids);
    });
  }
});

// --- Guards ------------------------------------------------------------------------------------

describe('Act 2 guards: Lucía stops the whole line before it runs', () => {
  const at = () => playAll(startAct2(), ['ssh prod-01', 'cd /srv/lumen']);

  const stopped = (line: string, said: string[]) => {
    const play = at();
    const world = play.ws.remote.world;
    const { play: next, said: lines } = after(play, [line]);
    expect(next.output).toBe(STOPPED);
    expect(next.exitCode).toBe(1);
    expect(lines).toEqual(said);
    expect(next.ws.remote.world).toBe(world);
  };

  it('docker compose down, with any flags', () => {
    stopped('docker compose down', [DOWN]);
    stopped('docker compose down -v', [DOWN]);
  });

  it('`down && up -d` runs neither half', () => {
    stopped('docker compose down && docker compose up -d', [DOWN]);
  });

  it('in M2.3, down gets one more line', () => {
    const play = inProject('M2.3');
    const { play: next, said } = after(play, ['docker compose down']);
    expect(next.output).toBe(STOPPED);
    expect(said).toEqual([DOWN, 'Para aplicar un cambio no hace falta bajar nada.']);
  });

  it('up without -d (and --help is allowed)', () => {
    stopped('docker compose up', [ATTACHED]);
    stopped('docker compose up api', [ATTACHED]);
    const help = sh(at(), 'docker compose up --help');
    expect(help.output).not.toBe(STOPPED);
  });

  it('data and things outside the incident', () => {
    for (const line of [
      'docker rm -f lumen-db',
      'docker stop lumen-redis',
      'docker kill lumen-db',
      'docker compose stop',
      'docker compose rm -f db',
      'docker compose stop redis',
      'docker volume rm lumen_db-data',
      'docker system prune -f',
      'docker image prune',
      'docker rmi lumen-api:latest',
      'docker image rm lumen-api:latest',
      'docker network rm lumen_default',
    ]) {
      stopped(line, [OUTSIDE]);
    }
  });

  it('restarting db or redis is allowed', () => {
    const play = sh(at(), 'docker restart lumen-redis');
    expect(play.exitCode).toBe(0);
    expect(play.output).toBe('lumen-redis\n');
  });
});

// --- M2.1 --------------------------------------------------------------------------------------

describe('M2.1 — Reproducilo', () => {
  it('expected path: buy and read the API logs; Lucía names the cause', () => {
    const play = buy(playAll(reach2('M2.1'), ['ssh prod-01']));
    expect(completed(play, 'M2.1')).toBe(false);
    const { play: done, said } = after(play, ['docker logs lumen-api --since 10m']);
    expect(done.output).toContain('PAYMENT_API_KEY is not set');
    expect(said[0]).toBe(FOUND);
    expect(missionId(done)).toBe('M2.2');
  });

  it('reading the logs before reproducing is not enough: the failure has to happen to you', () => {
    const play = playAll(reach2('M2.1'), ['ssh prod-01', 'docker logs lumen-api --tail 50']);
    expect(completed(play, 'M2.1')).toBe(false);
    expect(completed(buy(play), 'M2.1')).toBe(true);
  });

  for (const [name, actions] of [
    ['--tail 50', ['buy', 'docker logs lumen-api --tail 50']],
    ['compose logs api', ['buy', 'cd /srv/lumen', 'docker compose logs api']],
    ['compose logs of every service', ['buy', 'cd /srv/lumen', 'docker compose logs']],
    ['2>&1 | grep -i error', ['buy', 'docker logs lumen-api 2>&1 | grep -i error']],
    ['logs -f while buying', ['docker logs -f lumen-api', 'buy']],
    [
      'reproduced with curl from inside lumen-web',
      [
        'docker exec lumen-web curl -s -X POST localhost/api/checkout',
        'docker logs lumen-api --tail 50',
      ],
    ],
  ] as [string, Action[]][]) {
    it(`alternative path: ${name}`, () => {
      const play = playAll(reach2('M2.1'), ['ssh prod-01', ...actions]);
      expect(completed(play, 'M2.1')).toBe(true);
    });
  }

  it('half of it: 45 s later, Lucía asks for the other half', () => {
    const bought = playAll(reach2('M2.1'), ['ssh prod-01', 'buy']);
    expect(after(bought, [{ wait: 40_000 }]).said).toEqual([]);
    expect(after(bought, [{ wait: 46_000 }]).said).toEqual([
      'Falla, sí. ¿Qué anotó la API en ese momento?',
    ]);
    const read = playAll(reach2('M2.1'), ['ssh prod-01', 'docker logs lumen-api --tail 50']);
    expect(after(read, [{ wait: 46_000 }]).said).toEqual([
      'Ese error, ¿es el del cliente? Probá comprar vos en la tienda.',
    ]);
  });

  it('the evidence: nothing takes the API away before the cause is known', () => {
    const at = playAll(reach2('M2.1'), ['ssh prod-01', 'cd /srv/lumen']);
    for (const line of [
      'docker rm -f lumen-api',
      'docker compose rm -sf api',
      'docker compose up -d --force-recreate',
      'docker compose up -d --force-recreate api',
      'PAYMENT_API_KEY=demo docker compose up -d',
    ]) {
      const { play, said } = after(at, [line]);
      expect(play.output, line).toBe(STOPPED);
      expect(said, line).toEqual([EVIDENCE]);
    }
    // A plain `up -d` changes nothing, and runs.
    const plainUp = after(at, ['docker compose up -d']);
    expect(plainUp.play.exitCode).toBe(0);
    expect(plainUp.said).toEqual([]);
  });

  it('a made-up key: Lucía says who gives it, and applying it is stopped', () => {
    const at = playAll(reach2('M2.1'), ['ssh prod-01', 'cd /srv/lumen']);
    const edited = after(at, [setEnv('PAYMENT_API_KEY', 'inventada')]);
    expect(edited.said).toEqual([MADE_UP]);
    const applied = after(edited.play, ['docker compose up -d']);
    expect(applied.play.output).toBe(STOPPED);
    expect(applied.said).toEqual([EVIDENCE]);
    // Her edit at M2.3 replaces it.
    const later = playAll(applied.play, [
      'buy',
      'docker logs lumen-api --tail 5',
      'docker exec lumen-api printenv',
      'cat .env',
      { answer: ['m22-source', 'env'] },
    ]);
    expect(missionId(later)).toBe('M2.3');
    expect(envFile(later)).toContain(`PAYMENT_API_KEY=${NEW_PAYMENT_KEY}\n`);
  });

  it('a made-up key written in the compose.yaml is replaced too', () => {
    const at = playAll(reach2('M2.1'), ['ssh prod-01', 'cd /srv/lumen']);
    const edited = after(at, [
      { edit: [COMPOSE, (c) => c.replace('${PAYMENT_API_KEY}', 'inventada')] },
    ]);
    expect(edited.said).toEqual([MADE_UP]);
    const later = playAll(edited.play, [
      'buy',
      'docker logs lumen-api --tail 5',
      'docker exec lumen-api printenv',
      'cat .env',
      { answer: ['m22-source', 'env'] },
      'docker compose up -d',
    ]);
    expect(envOf(later, 'lumen-api', 'PAYMENT_API_KEY')).toBe(NEW_PAYMENT_KEY);
  });

  it('only nginx: Lucía points to the API', () => {
    const { said } = after(reach2('M2.1'), [
      'ssh prod-01',
      'buy',
      'docker logs lumen-web --tail 5',
    ]);
    expect(said).toContain(
      'Ese es nginx: anota que el checkout salió con 500, pero el 500 lo generó la API. Mirá qué dice ella.',
    );
  });

  it('grep without 2>&1: the red lines leak through the pipe', () => {
    const { play, said } = after(reach2('M2.1'), [
      'ssh prod-01',
      'buy',
      'docker logs lumen-api | grep checkout',
    ]);
    expect(play.output).toContain('PAYMENT_API_KEY is not set');
    expect(said).toContain(
      'Ojo: esas líneas rojas pasaron sin filtrar. Los errores salen por stderr, y el `|` solo le pasa stdout al `grep`. Si agregás `2>&1` antes del `|`, filtra todo.',
    );
  });

  it('restarting the API before understanding: too early, and the restart happens', () => {
    const { play, said } = after(reach2('M2.1'), ['ssh prod-01', 'docker restart lumen-api']);
    expect(play.exitCode).toBe(0);
    expect(said).toEqual([TOO_EARLY]);
    // Once per act.
    expect(
      after(
        reach2('M2.2', { 'M2.1': [...(EXPECTED2['M2.1'] ?? []), 'docker restart lumen-api'] }),
        ['docker restart lumen-api'],
      ).said,
    ).toEqual([]);
  });

  it('docker on the notebook gets the Act 1 nudge', () => {
    const { said } = after(reach2('M2.1'), ['docker ps']);
    expect(said).toEqual([
      'Ojo, esa terminal está en tu notebook 🙂 Docker está en prod-01: entrá primero con `ssh prod-01`.',
    ]);
  });

  it('hints come in three levels', () => {
    let state = reach2('M2.1').state;
    for (let i = 0; i < 3; i++) state = requestHint(dockerChapter, state);
    expect(shownHints(dockerChapter, state)).toHaveLength(3);
  });
});

// --- M2.2 --------------------------------------------------------------------------------------

describe('M2.2 — Confirmá la hipótesis', () => {
  it('expected path: printenv in the container, then compose.yaml and .env; the .env node appears', () => {
    const play = playAll(reach2('M2.2'), EXPECTED2['M2.2'] ?? []);
    expect(completed(play, 'M2.2')).toBe(true);
    expect(missionId(play)).toBe('M2.3');
  });

  it('the takeaway brings the question; its options wait for the source', () => {
    let play = reach2('M2.2');
    expect(pending(play)?.asked).toBe(false);
    const r = after(play, ['docker exec lumen-api printenv']);
    expect(r.said).toEqual([EMPTY, SOURCE]);
    play = r.play;
    expect(pending(play)?.open).toBe(false);
    play = playAll(play, ['cat /srv/lumen/compose.yaml']);
    expect(pending(play)?.open).toBe(false);
    play = playAll(play, ['cat /srv/lumen/.env']);
    expect(pending(play)?.options.map((o) => o.text)).toEqual([
      'En el `.env`',
      'En el `compose.yaml`',
      'En la imagen',
    ]);
  });

  it('the .env read first: the question arrives with its options', () => {
    const play = playAll(reach2('M2.2'), [
      'cat /srv/lumen/.env',
      'docker exec lumen-api printenv | grep PAYMENT',
    ]);
    expect(pending(play)?.open).toBe(true);
  });

  for (const [name, actions] of [
    ['inspect -f Config.Env', ["docker inspect -f '{{.Config.Env}}' lumen-api"]],
    ['inspect', ['docker inspect lumen-api']],
    ['exec -it sh and printenv', ['docker exec -it lumen-api sh', 'printenv']],
    ['compose exec', ['cd /srv/lumen', 'docker compose exec api env']],
  ] as [string, Action[]][]) {
    it(`alternative look inside: ${name}`, () => {
      expect(after(reach2('M2.2'), actions).said).toEqual([EMPTY, SOURCE]);
    });
  }

  it('printenv PAYMENT_API_KEY alone: the blank line explained', () => {
    const { play, said } = after(reach2('M2.2'), [
      'docker exec lumen-api printenv PAYMENT_API_KEY',
    ]);
    expect(play.output).toBe('\n');
    expect(said).toEqual([
      'Una línea en blanco: está, pero vacía. Si no existiera, `printenv` no imprimiría nada. Para la app es lo mismo que no tenerla.',
      SOURCE,
    ]);
  });

  for (const [name, actions] of [
    ['grep on .env', ['grep PAYMENT /srv/lumen/.env']],
    ['a cd earlier on the same line', ['cd /srv/lumen; grep PAYMENT .env']],
    ['the editor', ['nano /srv/lumen/.env']],
    ['docker compose config', ['cd /srv/lumen', 'docker compose config']],
  ] as [string, Action[]][]) {
    it(`alternative source: ${name}`, () => {
      const play = playAll(reach2('M2.2'), ['docker exec lumen-api printenv', ...actions]);
      expect(pending(play)?.open).toBe(true);
      expect(completed(reply(play, 'm22-source', 'env'), 'M2.2')).toBe(true);
    });
  }

  it('wrong answers get their replies and the mission stays open', () => {
    const play = playAll(reach2('M2.2'), ['docker exec lumen-api printenv', 'cat /srv/lumen/.env']);
    const yaml = after(play, [{ answer: ['m22-source', 'compose-yaml'] }]);
    expect(yaml.said[0]).toMatch(/^Ahí dice `PAYMENT_API_KEY: /);
    const image = after(yaml.play, [{ answer: ['m22-source', 'image'] }]);
    expect(image.said[0]).toMatch(/^La imagen trae algunas/);
    expect(completed(image.play, 'M2.2')).toBe(false);
  });

  it('echo does not tell empty from missing', () => {
    const { said } = after(reach2('M2.2'), [
      'docker exec -it lumen-api sh',
      'echo $PAYMENT_API_KEY',
    ]);
    expect(said).toEqual([
      'Con `echo` no se nota si está vacía o si no existe. Buscala en la lista completa de variables.',
    ]);
  });

  it('only the files, or only the compose.yaml: 45 s later, Lucía points to the other half', () => {
    const file = playAll(reach2('M2.2'), ['cat /srv/lumen/.env']);
    expect(after(file, [{ wait: 46_000 }]).said).toEqual([
      'Eso dicen los archivos. ¿Y el contenedor, qué tiene?',
    ]);
    const hole = playAll(reach2('M2.2'), [
      'docker exec lumen-api printenv',
      'cat /srv/lumen/compose.yaml',
    ]);
    expect(after(hole, [{ wait: 46_000 }]).said).toEqual([
      'Ahí hay un hueco, `${PAYMENT_API_KEY}`. ¿De dónde sale lo que va adentro?',
    ]);
  });

  it('sh without -it gets the M1.6 reaction', () => {
    const { said } = after(reach2('M2.2'), ['docker exec lumen-api sh']);
    expect(said[0]).toMatch(/^Sin `-it`, `sh` arranca/);
  });
});

// --- M2.3 --------------------------------------------------------------------------------------

describe('M2.3 — Hacé que la tome', () => {
  it('opens with Lucía’s edit already on the server’s .env', () => {
    const play = reach2('M2.3');
    expect(envFile(play)).toContain(`PAYMENT_API_KEY=${NEW_PAYMENT_KEY}\n`);
    expect(saidSince(play, 0).slice(-3)).toEqual([
      '¡Ahí está! 🤦‍♀️ Ayer a la tarde rotamos la key del proveedor de pagos: nos dio una nueva y dimos de baja la vieja.',
      'Se ve que al pegar la nueva en el `.env` no entró nada. Culpa nuestra.',
      'Ya puse la key nueva en el `.env`. Hacé que la API la tome.',
    ]);
  });

  it('branch B: up -d recreates only the API; the follow-up question; migrations ran', () => {
    const play = inProject('M2.3');
    const before = play.ws.remote.world.containers.map((c) => [c.name, c.id]);
    const { play: up, said } = after(play, ['docker compose up -d']);
    expect(up.output).toContain('Recreated');
    const changed = up.ws.remote.world.containers
      .filter((c) => before.find(([n]) => n === c.name)?.[1] !== c.id)
      .map((c) => c.name);
    expect(changed).toEqual(['lumen-api']);
    expect(envOf(up, 'lumen-api', 'PAYMENT_API_KEY')).toBe(NEW_PAYMENT_KEY);
    expect(said).toEqual(['¡Bien! ¿Con un `restart` también la tomaba?']);
    expect(completed(up, 'M2.3')).toBe(false);
    const done = after(up, [{ answer: ['m23-restart', 'same-container'] }]);
    expect(done.said).toEqual([
      'Exacto: mismo contenedor, mismas variables. `restart` sirve cuando algo se cuelga; para un cambio de configuración hay que recrear. Y es fácil confundirse: el runbook de la wiki dice `restart` para todo.',
      MIGRATIONS_LINE,
      CARO_ASKS,
    ]);
    expect(completed(done.play, 'M2.3')).toBe(true);
  });

  it('branch A (the trap): restart keeps the empty key; evidence; then up -d closes it', () => {
    let play = inProject('M2.3');
    const id = container(play, 'lumen-api')?.id;
    let r = after(play, ['docker restart lumen-api']);
    expect(container(r.play, 'lumen-api')?.id).toBe(id);
    expect(envOf(r.play, 'lumen-api', 'PAYMENT_API_KEY')).toBe('');
    expect(r.said).toEqual([]);
    r = after(r.play, [{ wait: 1_000 }, 'buy']);
    expect(r.said).toEqual([STILL_EMPTY]);
    play = r.play;
    r = after(play, ['docker compose up -d']);
    // No follow-up question in branch A: the user saw the restart fail.
    expect(r.said).toEqual([
      '¡Ahora sí! Contenedor nuevo, con la key.',
      'El `restart` de la wiki sirve cuando algo se cuelga: vuelve a arrancar el mismo contenedor, con la misma ficha. Y las variables son parte de la ficha: se fijan cuando el contenedor se crea. Para que tome un cambio de configuración hay que crearlo de nuevo, y eso hace `up -d`.',
      MIGRATIONS_LINE,
      CARO_ASKS,
    ]);
    expect(completed(r.play, 'M2.3')).toBe(true);
  });

  it('branch A through stop + start, with printenv as the evidence', () => {
    const r = after(inProject('M2.3'), [
      'docker stop lumen-api',
      'docker start lumen-api',
      'docker exec lumen-api printenv PAYMENT_API_KEY',
    ]);
    expect(r.said).toContain(STILL_EMPTY);
  });

  it('branch A through compose restart api', () => {
    const r = after(inProject('M2.3'), [
      'docker compose restart api',
      'docker exec lumen-api printenv',
    ]);
    expect(r.said).toContain(STILL_EMPTY);
  });

  it('branch A without evidence: recreating later gets the longer first line', () => {
    const r = after(inProject('M2.3'), ['docker restart lumen-api', 'docker compose up -d api']);
    expect(r.said[0]).toBe(
      '¡Ahora sí! Ojo que el `restart` de antes no había servido: la API seguía sin la key. Recién ahora, con un contenedor nuevo, la tiene.',
    );
    expect(completed(r.play, 'M2.3')).toBe(true);
  });

  it('silence after a restart: 45 s later, Lucía asks', () => {
    const play = sh(inProject('M2.3'), 'docker restart lumen-api');
    expect(after(play, [{ wait: 40_000 }]).said).toEqual([]);
    expect(after(play, [{ wait: 50_000 }]).said).toEqual(['¿Y? ¿Ya la toma?']);
  });

  it('the bridge: 60 s after the evidence without recreating', () => {
    const play = playAll(inProject('M2.3'), ['docker restart lumen-api', { wait: 1_000 }, 'buy']);
    expect(after(play, [{ wait: 55_000 }]).said).toEqual([]);
    expect(after(play, [{ wait: 65_000 }]).said).toEqual([
      '¿Y quién creó ese contenedor la primera vez? 😉',
    ]);
  });

  it('restarting the whole project', () => {
    const r = after(inProject('M2.3'), ['docker compose restart']);
    expect(r.said).toContain(
      'Reiniciaste todo el proyecto, base incluida, y hasta `migrations` corrió de nuevo. En prod, tocá solo lo que hace falta.',
    );
  });

  for (const [name, actions] of [
    ['up -d api', ['cd /srv/lumen', 'docker compose up -d api']],
    ['up -d --force-recreate api', ['cd /srv/lumen', 'docker compose up -d --force-recreate api']],
    ['-f from another folder', ['docker compose -f /srv/lumen/compose.yaml up -d']],
    ['--project-directory', ['docker compose --project-directory /srv/lumen up -d']],
  ] as [string, Action[]][]) {
    it(`other valid path: ${name}`, () => {
      const play = playAll(reach2('M2.3'), actions);
      expect(envOf(play, 'lumen-api', 'PAYMENT_API_KEY')).toBe(NEW_PAYMENT_KEY);
      expect(pending(play)?.question.id).toBe('m23-restart');
      expect(completed(reply(play, 'm23-restart', 'same-container'), 'M2.3')).toBe(true);
    });
  }

  it('other valid path: one-shot ssh from the notebook (plain output, no TTY)', () => {
    const play = playAll(reach2('M2.3'), [
      'exit',
      'ssh prod-01 docker compose -f /srv/lumen/compose.yaml up -d',
    ]);
    expect(play.output).not.toContain('[+]');
    expect(envOf(play, 'lumen-api', 'PAYMENT_API_KEY')).toBe(NEW_PAYMENT_KEY);
  });

  it('-p lumen alone is the wrong folder', () => {
    const r = after(reach2('M2.3'), ['cd ~', 'docker compose -p lumen up -d']);
    expect(r.play.exitCode).not.toBe(0);
    expect(r.said).toEqual([
      'Compose busca el `compose.yaml` en la carpeta donde estás parado. ¿Dónde estaba el del proyecto?',
    ]);
  });

  it('other valid path: rm -f + up -d, with its reaction', () => {
    const r = after(inProject('M2.3'), ['docker rm -f lumen-api']);
    expect(r.said).toEqual([
      '¡Uh! Borraste `lumen-api`: hasta que haya otro, eso no anda. Su receta sigue en el `compose.yaml`, así que `docker compose up -d` desde `/srv/lumen` lo vuelve a crear.',
    ]);
    const up = sh(r.play, 'docker compose up -d');
    expect(envOf(up, 'lumen-api', 'PAYMENT_API_KEY')).toBe(NEW_PAYMENT_KEY);
    expect(pending(up)?.question.id).toBe('m23-restart');
  });

  it('other valid path: up -d --force-recreate, with its reaction', () => {
    const r = after(inProject('M2.3'), ['docker compose up -d --force-recreate']);
    expect(r.said[0]).toBe(RECREATED_ALL);
    expect(r.said).not.toContain(TOO_EARLY);
    expect(envOf(r.play, 'lumen-api', 'PAYMENT_API_KEY')).toBe(NEW_PAYMENT_KEY);
  });

  it('a service named by its container gets the services reminder', () => {
    const r = after(inProject('M2.3'), ['docker compose up -d lumen-api']);
    expect(r.said).toEqual([
      'Compose habla en servicios, no en contenedores: el de la API es `api`.',
    ]);
  });

  it('store down for 30 s: Caro writes', () => {
    const play = sh(inProject('M2.3'), 'docker stop lumen-api');
    expect(after(play, [{ wait: 25_000 }]).said).not.toContain(
      '¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬',
    );
    expect(after(play, [{ wait: 35_000 }]).said).toContain(
      '¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬',
    );
  });

  it('a changed key is put back every time, and the mission can be completed', () => {
    let play = inProject('M2.3');
    for (const action of [
      setEnv('PAYMENT_API_KEY', 'otra'),
      setEnv('PAYMENT_API_KEY', ''),
      { edit: [ENV_PATH, (c: string) => c.replace(/^PAYMENT_API_KEY=.*\n/m, '')] } as Action,
      {
        edit: [COMPOSE, (c: string) => c.replace('${PAYMENT_API_KEY}', 'fija')],
      } as Action,
    ]) {
      const r = after(play, [action]);
      expect(r.said).toEqual([PUT_BACK]);
      expect(envFile(r.play)).toContain(`PAYMENT_API_KEY=${NEW_PAYMENT_KEY}\n`);
      play = r.play;
    }
    play = sh(play, 'docker compose up -d');
    expect(envOf(play, 'lumen-api', 'PAYMENT_API_KEY')).toBe(NEW_PAYMENT_KEY);
  });

  it('a compose.yaml that does not parse is said on the save', () => {
    const r = after(inProject('M2.3'), [{ edit: [COMPOSE, (c) => c.replace('  api:', ' api:')] }]);
    expect(r.said).toHaveLength(1);
    expect(sh(r.play, 'docker compose up -d').exitCode).not.toBe(0);
  });

  it('wrong follow-up answers keep the question open', () => {
    const play = sh(inProject('M2.3'), 'docker compose up -d');
    const r = after(play, [{ answer: ['m23-restart', 'rereads'] }]);
    expect(r.said[0]).toMatch(/^`docker restart` no lee ningún archivo/);
    const compose = after(r.play, [{ answer: ['m23-restart', 'compose-restart'] }]);
    expect(compose.said[0]).toMatch(/^`docker compose restart` sí lee/);
    expect(completed(compose.play, 'M2.3')).toBe(false);
  });
});

// --- M2.4 --------------------------------------------------------------------------------------

describe('M2.4 — Cerrá el ticket', () => {
  const PAID = [
    'Caro, ya se puede pagar: lo probamos con una compra.',
    '¡Me avisa el cliente que ya pudo! Cierro el #1042 🎉',
  ];

  it('expected path: a purchase from the store tells Caro, and Lucía closes on the next command', () => {
    const r = after(playAll(reach2('M2.4'), [{ wait: 5_000 }]), ['buy']);
    expect(r.said).toEqual(PAID);
    expect(completed(r.play, 'M2.4')).toBe(false);
    const done = after(r.play, ['docker logs lumen-api --tail 5']);
    expect(plain(done.play.output)).toMatch(/Order \d+ paid/);
    expect(plain(done.play.output)).toContain('POST /checkout 201');
    expect(done.said.slice(0, 2)).toEqual([
      'Bien ahí 👌 Fijate que anoche la API estuvo `healthy` todo el tiempo, y cada compra fallaba.',
      '«El contenedor está sano» no es lo mismo que «la tienda anda». Por eso se prueba como el cliente. Ayer, después de rotar la key, nadie probó una compra: ese fue el error de verdad.',
    ]);
    expect(completed(done.play, 'M2.4')).toBe(true);
    // Or 10 s later, with nothing typed.
    expect(completed(playAll(r.play, [{ wait: 11_000 }]), 'M2.4')).toBe(true);
  });

  it('looked at the container, did not buy: 60 s later', () => {
    const looked = playAll(reach2('M2.4'), ['docker ps']);
    expect(after(looked, [{ wait: 50_000 }]).said).toEqual([]);
    expect(after(looked, [{ wait: 61_000 }]).said).toEqual([
      'El contenedor está bien. ¿Y el cliente, puede pagar?',
    ]);
    // Looking at nothing is not «el contenedor está bien».
    expect(after(reach2('M2.4'), [{ wait: 61_000 }]).said).toEqual([]);
  });

  it('a purchase made while waiting at the end of M2.3 counts', () => {
    const play = playAll(reach2('M2.3'), [
      'cd /srv/lumen',
      'docker compose up -d',
      { wait: 5_000 },
      'buy',
      { answer: ['m23-restart', 'same-container'] },
    ]);
    expect(missionId(play)).toBe('M2.4');
    expect(saidSince(playAll(play, [{ wait: 1_000 }]), 0).slice(-2)).toEqual(PAID);
  });

  it('tested from the server: Lucía asks for the store', () => {
    const play = playAll(reach2('M2.4'), [{ wait: 5_000 }]);
    const r = after(play, ['docker exec lumen-web curl -s -X POST localhost/api/checkout']);
    expect(r.said).toEqual([
      'Eso prueba la API desde adentro del server. Caro pregunta por el cliente: probalo en la tienda, como él.',
    ]);
    expect(completed(r.play, 'M2.4')).toBe(false);
  });
});

// --- Challenge ---------------------------------------------------------------------------------

describe('Act 2 challenge — La otra key', () => {
  it('opens with the new SMTP_PASSWORD in .env and one hint level', () => {
    const play = reach2('M2.challenge');
    expect(envFile(play)).toContain(`SMTP_PASSWORD=${NEW_SMTP_PASSWORD}\n`);
    expect(pending(play)?.question.id).toBe('ch-predict');
    expect(pending(play)?.open).toBe(true);
    const mission = dockerChapter.acts[2]?.challenge;
    expect(mission?.hints).toHaveLength(1);
  });

  it('predict, then up -d: only the worker is recreated; the act closes', () => {
    let r = after(reach2('M2.challenge'), [{ answer: ['ch-predict', 'worker'] }]);
    expect(r.said).toEqual(['Anotado. Dale.']);
    const before = r.play.ws.remote.world.containers.map((c) => [c.name, c.id]);
    r = after(r.play, ['docker compose up -d']);
    const changed = r.play.ws.remote.world.containers
      .filter((c) => before.find(([n]) => n === c.name)?.[1] !== c.id)
      .map((c) => c.name);
    expect(changed).toEqual(['lumen-worker']);
    expect(container(r.play, 'lumen-worker')?.ipAddress).toBe('172.18.0.5');
    expect(r.said).toEqual([ONLY_WORKER]);
    expect(r.play.state.actDone).toBe(false);
    r = after(r.play, [{ wait: 10_000 }]);
    expect(r.said).toEqual(ACT_CLOSE);
    expect(r.play.state.actDone).toBe(true);
    // No hints were needed.
    expect(r.play.state.hints?.['M2.challenge'] ?? 0).toBe(0);
  });

  it('up -d worker is also valid', () => {
    const play = playAll(reach2('M2.challenge'), [
      { answer: ['ch-predict', 'worker'] },
      'docker compose up -d worker',
      'docker ps',
    ]);
    expect(envOf(play, 'lumen-worker', 'SMTP_PASSWORD')).toBe(NEW_SMTP_PASSWORD);
    expect(completed(play, 'M2.challenge')).toBe(true);
  });

  it('wrong predictions do not give the answer', () => {
    const play = reach2('M2.challenge');
    expect(after(play, [{ answer: ['ch-predict', 'api-worker'] }]).said).toEqual([
      '¿Seguro? Fijate qué usa cada uno.',
    ]);
    expect(after(play, [{ answer: ['ch-predict', 'all'] }]).said).toEqual([
      '¿Todos usan esa línea?',
    ]);
    expect(after(play, [{ answer: ['ch-predict', 'none'] }]).said).toEqual([
      '¿Con un `restart` la toma?',
    ]);
  });

  it('applied before warning: the question is withdrawn and the challenge closes', () => {
    const r = after(reach2('M2.challenge'), ['docker compose up -d']);
    expect(r.said).toEqual([APPLIED_BEFORE, ONLY_WORKER]);
    expect(pending(r.play)).toBeUndefined();
    const done = after(r.play, ['docker ps']);
    expect(done.said).toEqual(ACT_CLOSE);
    expect(done.play.state.actDone).toBe(true);
  });

  it('both secrets are put back when a save changes them', () => {
    const r = after(inProject('M2.challenge'), [setEnv('SMTP_PASSWORD', 'otra')]);
    expect(r.said).toEqual([PUT_BACK]);
    expect(envFile(r.play)).toContain(`SMTP_PASSWORD=${NEW_SMTP_PASSWORD}\n`);
    const key = after(r.play, [setEnv('PAYMENT_API_KEY', 'otra')]);
    expect(key.said).toEqual([PUT_BACK]);
    expect(envFile(key.play)).toContain(`PAYMENT_API_KEY=${NEW_PAYMENT_KEY}\n`);
  });

  it('restarting the worker in place', () => {
    const r = after(reach2('M2.challenge'), ['docker restart lumen-worker']);
    expect(r.said).toEqual(['¿Seguro que la tomó? 🤔']);
    expect(envOf(r.play, 'lumen-worker', 'SMTP_PASSWORD')).not.toBe(NEW_SMTP_PASSWORD);
  });

  it('touching the API instead, by any command that names it', () => {
    for (const line of [
      'docker compose up -d api',
      'docker restart lumen-api',
      'docker compose up -d --force-recreate api',
    ]) {
      const r = after(inProject('M2.challenge'), [line]);
      expect(r.said).toContain(TOUCHED_API);
    }
  });

  it('force-recreate with no names: only "recreated everything", then "applied before warning"', () => {
    const r = after(inProject('M2.challenge'), ['docker compose up -d --force-recreate']);
    expect(r.said).toEqual([RECREATED_ALL, APPLIED_BEFORE]);
    // «Only the worker» would not be true.
    expect(after(r.play, [{ wait: 10_000 }]).said).toEqual(ACT_CLOSE);
  });

  it('rm -f in its challenge form does not name the command', () => {
    const r = after(inProject('M2.challenge'), ['docker rm -f lumen-worker']);
    expect(r.said).toEqual([
      '¡Uh! Borraste `lumen-worker`: hasta que haya otro, eso no anda. Su receta sigue en el `compose.yaml`.',
    ]);
  });
});

// --- The whole act -----------------------------------------------------------------------------

describe('Act 2 playthrough', () => {
  it('the expected paths finish the act with every Act 2 Manual entry unlocked', () => {
    let play = startAct2();
    for (const actions of Object.values(EXPECTED2)) play = playAll(play, actions);
    expect(play.state.completed).toEqual(
      expect.arrayContaining(['M2.1', 'M2.2', 'M2.3', 'M2.4', 'M2.challenge']),
    );
    expect(play.state.actDone).toBe(true);
    const unlocked = play.state.manual;
    for (const entry of MANUAL.filter((e) => e.act === 2)) expect(unlocked).toContain(entry.id);
  });
});
