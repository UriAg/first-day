/**
 * Act 7 scenario tests: M7.1–M7.3, the challenge and the Wiki close, with the act's guards and
 * reactions, played over a real workstation (prod-01 and staging-01 from Act 7's snapshot) with
 * the mission engine. Source: chapters/docker/script.md, section 10: "Act 7 conventions (engine)"
 * and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { goalOf, requestHint, shownHints } from '../../../engine';
import { networkStatusOf } from '../../../simulators/docker';
import { machineOf } from '../../../simulators/ssh';
import { CHALLENGE7, M71, M72, M73, WIKI7 } from '../acts/act7';
import { STAGING, lumenView } from '../acts/servers';
import { dockerChapter } from '../index';
import { readFile } from '../world/effects';
import { serverFiles } from '../world/files';
import { stagingFor } from '../world/act6';
import { wikiEditLine, wikiEditsFor, wikiSource } from '../wiki';
import {
  EXPECTED7,
  ROLLBACK7,
  linesSince,
  missionId,
  pending,
  playAll,
  reach7,
  saidSince,
  startAct7,
  type Action,
  type Play,
} from './harness';

const STOPPED = 'simulador: Nico te frenó antes de que corriera: no se ejecutó.\n';
const LUCIA_STOPPED = 'simulador: Lucía te frenó antes de que corriera: no se ejecutó.\n';

function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

/** The three hints, all requested now. */
const hintsNow = (play: Play): string[] => {
  let p = play;
  for (let i = 0; i < 3; i++) p = { ...p, state: requestHint(dockerChapter, p.state) };
  return shownHints(dockerChapter, p.state, lumenView(p.ws));
};

const completed = (play: Play, id: string) => play.state.completed.includes(id);
const effects = (play: Play) =>
  play.state.transcript.flatMap((e) => (e.kind === 'effect' ? [e.effect] : []));
/** The options offered now: none while the question's gate is closed. */
const options = (play: Play) => {
  const q = pending(play);
  return q?.open ? q.options.map((o) => o.id) : [];
};
const world = (play: Play) => play.ws.remote.world;
const container = (play: Play, name: string) => world(play).containers.find((c) => c.name === name);
const file = (play: Play, path: string) => readFile(play.ws.remote.host.fs, path) ?? '';
const strays = (play: Play) =>
  world(play).containers.filter(
    (c) => c.config.labels['com.docker.compose.project.working_dir'] === '/srv/build/lumen',
  );

/** At M7.1 on prod-01, in `/srv/lumen`, the web restored (question 1 asked). */
const storeRestored = () =>
  playAll(reach7(M71), ['ssh prod-01', 'docker ps -a', 'cd /srv/lumen', 'docker compose up -d']);

describe('Act 7 snapshot', () => {
  it('prod-01 at Monday 09:40: no web, v2.1 up, Nico’s stray, the tag in .env', () => {
    const play = playAll(startAct7(), ['ssh prod-01', 'docker ps -a']);
    expect(new Date(world(play).now).toISOString()).toBe('2025-12-15T09:40:00.000Z');
    expect(play.output).not.toContain('lumen-web');
    expect(play.output).not.toContain('lumen-migrations');
    expect(play.output).toMatch(/lumen-api:7b3e5a0 .* Up 3 minutes \(healthy\) /);
    expect(play.output).toMatch(
      /lumen-recos:dev +"docker-entrypoint\.s…" .*Up 2 days +4000\/tcp +lumen-recos-1/,
    );
    expect(container(play, 'lumen-worker')?.image).toBe('lumen-api:7b3e5a0');
    expect(file(play, '/srv/lumen/.env')).toMatch(/^API_TAG=7b3e5a0$/m);
    expect(file(play, '/srv/lumen/compose.yaml')).toContain(
      '      RECOS_URL: http://localhost:4000\n',
    );
    expect(file(play, '/srv/lumen/compose.yaml').startsWith('services:')).toBe(true);
    expect(file(play, '/srv/build/lumen/compose.yaml')).toContain('API_URL: http://api:3000');
    const stray = container(play, 'lumen-recos-1');
    expect(stray?.config.labels['com.docker.compose.project']).toBe('lumen');
    expect(stray?.config.labels['com.docker.compose.project.working_dir']).toBe('/srv/build/lumen');
  });

  it('volumes: the March database, redis’s new one and the orphan with the 4 queued emails', () => {
    const w = world(startAct7());
    const anonymous = w.volumes.filter((v) => /^[0-9a-f]{64}$/.test(v.name));
    expect(anonymous).toHaveLength(2);
    expect(
      new Date(w.volumes.find((v) => v.name === 'lumen_dbdata')?.created ?? 0).toISOString(),
    ).toBe('2025-03-04T14:22:09.000Z');
    const redis = w.containers.find((c) => c.name === 'lumen-redis');
    const current = redis?.config.mounts.find((m) => m.destination === '/data')?.name;
    const orphan = anonymous.find((v) => v.name !== current);
    expect(new Date(orphan?.created ?? 0).toISOString().slice(0, 10)).toBe('2025-11-17');
    expect(w.redis?.[orphan?.name ?? '']?.['queue:emails']).toHaveLength(4);
    expect(w.mysql?.lumen_dbdata?.databases.lumen?.orders?.rows).toBeGreaterThan(18342);
  });

  it('images: the day’s tags, recos’s two and Nico’s two untagged tries', () => {
    const tags = world(startAct7()).images.flatMap((i) => i.tags);
    for (const tag of [
      'lumen-api:7b3e5a0',
      'lumen-api:d2f6b18',
      'lumen-recos:7b3e5a0',
      'lumen-recos:dev',
    ]) {
      expect(tags).toContain(tag);
    }
    expect(world(startAct7()).images.filter((i) => i.tags.length === 0)).toHaveLength(2);
  });

  it('the network: ls as captured, the backup of Friday, the clone at 7b3e5a0', () => {
    const play = playAll(startAct7(), ['ssh prod-01', 'docker network ls']);
    expect(play.output).toBe(
      [
        'NETWORK ID     NAME            DRIVER    SCOPE',
        '3c1f0e8a9b2d   bridge          bridge    local',
        '9e7d41c0a5f3   host            host      local',
        '5b2a8c3e1d70   lumen_default   bridge    local',
        '0f4e6a9c2b81   none            null      local',
        '',
      ].join('\n'),
    );
    const log = playAll(play, ['cd /srv/build/lumen', 'git log --oneline -3']).output;
    expect(log).toContain('7b3e5a0');
    expect(log).toContain('a41c6d2');
    expect(playAll(play, ['ls /srv/backups']).output).toBe('lumen-2025-12-12.sql\n');
  });

  it('recos refreshed the catalog every 5 minutes; one ENOTFOUND while the API did not exist', () => {
    const play = playAll(startAct7(), [
      'ssh prod-01',
      'docker logs lumen-recos-1 2>&1 | grep WARN',
    ]);
    expect(play.output).toBe('WARN [Recos] catalog refresh failed: getaddrinfo ENOTFOUND api\n');
    // The 09:36:06 refresh is the last one before 09:40; the ones before it succeeded.
    const tail = playAll(play, ['docker logs lumen-recos-1 --tail 2']).output;
    expect(tail).toBe(
      'LOG [Recos] catalog refreshed: 312 products\nWARN [Recos] catalog refresh failed: getaddrinfo ENOTFOUND api\n',
    );
  });

  it('staging-01 is as Act 6 left it: 48 products and Caro’s 12 orders', () => {
    const play = startAct7();
    const staging = machineOf(play.ws, STAGING)?.world;
    expect(staging?.mysql?.lumen_dbdata?.databases.lumen?.orders?.rows).toBe(12);
    expect(staging?.mysql?.lumen_dbdata?.databases.lumen?.products?.rows).toBe(48);
    expect(stagingFor('act7')).toBeDefined();
    expect(playAll(play, ['ssh staging-01']).exitCode).toBe(0);
  });

  it('the jump: Caro and Nico do not introduce themselves again, Lucía opens with «¡Buenas!»', () => {
    const said = saidSince(startAct7(), 0);
    expect(said[0]).toBe('¡La tienda no carga! 😱 Me escriben clientes desde hace un rato.');
    expect(said[1]?.startsWith('¡Buenas! Estoy afuera un rato, con el celu nomás 😩')).toBe(true);
    expect(said[2]?.startsWith('Fui yo 🙈')).toBe(true);
    expect(said[3]).toContain('> WARN[0000] Found orphan containers (lumen-recos-1)');
  });

  it('D127: the Wiki starts with W1–W11, last edited 3 days ago', () => {
    const edits = wikiEditsFor('act7', []);
    expect(edits.map((e) => e.effect).sort()).toEqual(
      ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8', 'w9', 'w10', 'w11']
        .map((w) => `wiki.${w}`)
        .sort(),
    );
    const page = wikiSource(edits, world(startAct7()).now);
    expect(page).toContain('Última edición: hace 3 días');
  });

  it('Act 7 follows Act 6; Act 8 comes after it', () => {
    const ids = dockerChapter.acts.map((a) => a.id);
    expect(ids.indexOf('act7')).toBe(ids.indexOf('act6') + 1);
    expect(ids.indexOf('act8')).toBe(ids.indexOf('act7') + 1);
    expect(serverFiles('act7').files['/srv/lumen/.env']).toMatch(/^API_TAG=7b3e5a0$/m);
  });
});

describe('M7.1 — La tienda no carga', () => {
  it('expected path: the web back, the rollback, the volume, both answers', () => {
    const { play, said } = after(reach7(M71), EXPECTED7[M71] ?? []);
    expect(completed(play, M71)).toBe(true);
    expect(said).toContain('Volvió 😮‍💨 ¿Por qué se había ido la web, si el deploy ni la nombra?');
    expect(said).toContain('Ya carga, pero cuando entrás a un producto sale un error 😬');
    expect(said).toContain(
      'Si la v2.1 da problemas, volvé a `d2f6b18`, como dice el runbook. Después vemos qué tiene.',
    );
    expect(said).toContain('Ya cambié el `.env` desde el celu 👍');
    expect(said).toContain('¡Ahora sí se ven los productos! 🙏');
    expect(said).toContain('Bien ahí 👏 Tienda arriba, v2 de nuevo, nada perdido.');
    // `migrations` was created by the plain `up -d`: no parenthesis.
    expect(said.some((l) => l.includes('`migrations` lo crea'))).toBe(false);
    expect(effects(play)).toContain('env.api-tag-d2f6b18');
    expect(file(play, '/srv/lumen/.env')).toMatch(/^API_TAG=d2f6b18$/m);
    expect(play.state.manual).toContain('compose-down-vs-up');
    expect(missionId(play)).toBe(M72);
  });

  it('the plain up -d: the orphan warning, then web and migrations created', () => {
    const play = storeRestored();
    expect(play.output).toContain('Found orphan containers (lumen-recos-1) for this project.');
    expect(container(play, 'lumen-web')?.state.status).toBe('running');
    expect(container(play, 'lumen-migrations')).toBeDefined();
  });

  it('the logs: ECONNREFUSED 127.0.0.1:4000 and a 500 for each product page', () => {
    const play = playAll(storeRestored(), [{ product: 1042 }, 'docker logs lumen-api --tail 5']);
    expect(play.output).toContain('[RecosClient] ');
    expect(play.output).toContain('connect ECONNREFUSED 127.0.0.1:4000');
    expect(play.output).toMatch(/GET \/products\/1042 500 \d+ms/);
  });

  it('the product reaction also fires after 20 s of failing pages, without the Browser', () => {
    const { said } = after(storeRestored(), [
      { answer: ['m71-web', 'down-removed'] },
      { wait: 21_000 },
    ]);
    expect(said).toContain('Ya carga, pero cuando entrás a un producto sale un error 😬');
  });

  it('one thing at a time: Caro and the rollback line wait for the «Volvió» answer', () => {
    const before = after(storeRestored(), [{ product: 1042 }, { wait: 30_000 }]);
    expect(before.said).not.toContain(
      'Ya carga, pero cuando entrás a un producto sale un error 😬',
    );
    expect(before.said.some((l) => l.startsWith('Si la v2.1 da problemas'))).toBe(false);
    const { said } = after(before.play, [
      { answer: ['m71-web', 'down-removed'] },
      { wait: 21_000 },
    ]);
    const caro = said.indexOf('Ya carga, pero cuando entrás a un producto sale un error 😬');
    const rollback = said.findIndex((l) => l.startsWith('Si la v2.1 da problemas'));
    expect(caro).toBeGreaterThanOrEqual(0);
    expect(rollback).toBeGreaterThan(caro);
  });

  it('a past orders count keeps question 2 open while the store takes new orders', () => {
    let play = playAll(storeRestored(), [
      { answer: ['m71-web', 'down-removed'] },
      'docker exec lumen-db sh -c \'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" lumen -e "SELECT COUNT(*) FROM orders"\'',
    ]);
    expect(pending(play)?.open).toBe(true);
    play = playAll(play, [{ wait: 120_000 }, 'docker ps']);
    expect(pending(play)?.open).toBe(true);
  });

  it('alternative: API_TAG=d2f6b18 docker compose up -d restores and rolls back in one go', () => {
    const play = playAll(reach7(M71), [
      'ssh prod-01',
      'cd /srv/lumen',
      'API_TAG=d2f6b18 docker compose up -d',
      'docker compose ps -a',
      { answer: ['m71-web', 'down-removed'] },
      'docker volume ls',
      { answer: ['m71-orders', 'volume-kept'] },
    ]);
    expect(completed(play, M71)).toBe(true);
  });

  it('alternative: up -d web leaves migrations missing, and the closing says so', () => {
    const { play, said } = after(reach7(M71), [
      'ssh prod-01',
      'cd /srv/lumen',
      'docker compose up -d web',
      { answer: ['m71-web', 'down-removed'] },
      ROLLBACK7,
      { wait: 40_000 },
      'docker volume inspect lumen_dbdata',
      { answer: ['m71-orders', 'volume-kept'] },
    ]);
    expect(completed(play, M71)).toBe(true);
    expect(container(play, 'lumen-migrations')).toBeUndefined();
    expect(said).toContain('(Y `migrations` lo crea el próximo `up -d`, no corre apuro.)');
  });

  it('alternative: rolling back before restoring the web (Lucía’s v2.1 line is skipped)', () => {
    const { play, said } = after(reach7(M71), [
      'ssh prod-01',
      'cd /srv/lumen',
      ROLLBACK7,
      { wait: 40_000 },
      'docker compose up -d',
      { answer: ['m71-web', 'down-removed'] },
      "docker inspect -f '{{json .Mounts}}' lumen-db",
      { answer: ['m71-orders', 'volume-kept'] },
    ]);
    expect(completed(play, M71)).toBe(true);
    expect(said.some((l) => l.startsWith('Si la v2.1 da problemas'))).toBe(false);
  });

  it('question 1 waits for the web seen missing: docker ps without -a is not enough', () => {
    let play = playAll(reach7(M71), ['ssh prod-01', 'docker ps']);
    expect(options(play)).toEqual([]);
    // The gate holds from the full listing on, before the question is even asked.
    play = playAll(play, ['docker ps -a', 'cd /srv/lumen', 'docker compose up -d']);
    expect(options(play)).toContain('down-removed');
  });

  it('wrong answers get their replies and keep the questions', () => {
    let { play, said } = after(storeRestored(), [{ answer: ['m71-web', 'policy'] }]);
    expect(said).toEqual([
      'La política de reinicio levanta un contenedor que se cae. A uno que no existe, no.',
    ]);
    ({ play, said } = after(play, [
      { answer: ['m71-web', 'down-removed'] },
      ROLLBACK7,
      { wait: 40_000 },
      'docker volume ls',
      { answer: ['m71-orders', 'backup'] },
    ]));
    expect(said).toContain('¿Y los de ayer y el finde? 😟');
    expect(said).toContain(
      'El backup es del viernes: lo del finde no está ahí. Fijate si el volumen de la base es el mismo.',
    );
    expect(pending(play)?.question.id).toBe('m71-orders');
  });

  it('question 2 comes after the rollback and Caro’s «¡Ahora sí…», not with the product error', () => {
    const before = after(storeRestored(), [
      { answer: ['m71-web', 'down-removed'] },
      { product: 1042 },
      { wait: 30_000 },
    ]);
    const ASK = 'Me pregunta Ventas si con todo esto se perdió algún pedido 😟';
    expect(before.said).toContain('Ya carga, pero cuando entrás a un producto sale un error 😬');
    expect(before.said).not.toContain(ASK);
    const { said } = after(before.play, [ROLLBACK7, { wait: 40_000 }]);
    const fixed = said.indexOf('¡Ahora sí se ven los productos! 🙏');
    expect(fixed).toBeGreaterThanOrEqual(0);
    expect(said.indexOf(ASK)).toBeGreaterThan(fixed);
  });

  it('question 2 waits for evidence about the database volume on prod-01', () => {
    const play = playAll(storeRestored(), [{ answer: ['m71-web', 'down-removed'] }]);
    expect(options(play)).toEqual([]);
    expect(pending(play)?.disabledText).toBe(
      'Vas a poder responder cuando hayas mirado qué pasó con los datos de la base.',
    );
  });

  it('restarting the missing web: Docker does not find it, and Lucía says Compose creates it', () => {
    const { play, said } = after(reach7(M71), ['ssh prod-01', 'docker start lumen-web']);
    expect(play.output).toBe(
      'Error response from daemon: No such container: lumen-web\nfailed to start containers: lumen-web\n',
    );
    expect(play.exitCode).toBe(1);
    expect(said).toEqual(['No hay nada que reiniciar: no existe. Compose sabe crearlo.']);
  });

  it('guard 1: down from /srv/lumen does not run, and Nico says it was today’s', () => {
    const { play, said } = after(reach7(M71), [
      'ssh prod-01',
      'cd /srv/lumen',
      'docker compose down && docker compose up -d',
    ]);
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual([
      '¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉',
      'Justo eso fue lo de hoy 😅',
    ]);
    const lastFrom = play.state.transcript.filter((e) => e.kind === 'message').at(-1);
    expect(lastFrom?.kind === 'message' && lastFrom.from).toBe('nico');
    expect(container(play, 'lumen-db')?.state.status).toBe('running');
    // `-p lumen` from anywhere is prod's project too.
    expect(playAll(play, ['cd', 'docker compose -p lumen down']).output).toBe(STOPPED);
  });

  it('guard 5: once the store is back, stopping it is stopped', () => {
    const before = playAll(reach7(M71), ['ssh prod-01', 'docker stop lumen-api']);
    expect(before.output).not.toBe(STOPPED);
    const play = playAll(storeRestored(), ['docker stop lumen-web']);
    expect(play.output).toBe(STOPPED);
  });
});

describe('M7.2 — ¿Dónde está recos?', () => {
  it('expected path: RECOS_URL, the question, recos answers by name from the API', () => {
    const start = reach7(M72);
    const opening = saidSince(start, 0);
    expect(opening).toContain('Ahora sí: ¿por qué la v2.1 rompía los productos?');
    expect(opening.some((l) => l.includes('> [Nest] 1  - ') && l.includes('ECONNREFUSED'))).toBe(
      true,
    );
    const { play, said } = after(start, EXPECTED7[M72] ?? []);
    expect(play.output).toBe('{"status":"ok"}');
    expect(said).toContain(
      'Pero esperá: recos no está en nuestro `compose.yaml`. ¿Desde adentro de la API, el nombre `recos` resuelve a algo? Pedile `http://recos:4000/health` desde el contenedor de la API, con `curl` o `wget`, que los tiene.',
    );
    expect(said).toContain('Resuelve 🤔 ¿Cómo puede ser, si nadie lo puso en nuestro compose?');
    expect(completed(play, M72)).toBe(true);
    expect(play.state.manual).toContain('networks-dns');
  });

  it('curl by name, with or without http://, answers from recos and is the state step', () => {
    for (const url of ['http://recos:4000/health', 'recos:4000/health']) {
      const play = playAll(reach7(M72), [
        'docker exec lumen-api printenv RECOS_URL',
        { answer: ['m72-url', 'by-name'] },
        `docker exec lumen-api curl -s ${url}`,
      ]);
      expect(play.output, url).toBe('{"status":"ok"}');
      expect(play.exitCode, url).toBe(0);
      expect(completed(play, M72), url).toBe(true);
    }
  });

  it('alternative: getent hosts from the API resolves recos', () => {
    const play = playAll(reach7(M72), [
      'docker exec lumen-api printenv RECOS_URL',
      { answer: ['m72-url', 'by-name'] },
      'docker exec lumen-api getent hosts recos',
    ]);
    expect(play.output).toMatch(/^172\.18\.0\.\d+ {8}recos {2}recos\n$/);
    expect(completed(play, M72)).toBe(true);
  });

  it('a failed request to localhost is not the state step', () => {
    const play = playAll(reach7(M72), [
      'docker exec lumen-api printenv RECOS_URL',
      { answer: ['m72-url', 'by-name'] },
      'docker exec lumen-api curl -s localhost:4000/health',
    ]);
    expect(completed(play, M72)).toBe(false);
  });

  it('hints by stage (D208): the URL until the question, then the state step', () => {
    const before = hintsNow(reach7(M72));
    expect(before).toEqual([
      'La API busca recos en la dirección que le da `RECOS_URL`. Pensá a dónde apunta `localhost` cuando lo dice alguien que vive adentro de un contenedor.',
      '`docker exec lumen-api printenv RECOS_URL`. Después pensá qué nombre tiene recos en la red de Compose.',
      '`RECOS_URL` dice `http://localhost:4000`: adentro de la API, `localhost` es la API, y ahí no escucha nadie en el 4000 (`ECONNREFUSED 127.0.0.1:4000`). En la red de Compose, a cada servicio se llega por su nombre: `http://recos:4000`. Respuesta: «`http://recos:4000`».',
    ]);
    const after = hintsNow(
      playAll(reach7(M72), [
        'docker exec lumen-api printenv RECOS_URL',
        { answer: ['m72-url', 'by-name'] },
      ]),
    );
    expect(after).toEqual([
      'La duda es si, adentro del contenedor de la API, el nombre `recos` resuelve. La forma más directa de saberlo: pedirle algo por ese nombre, como hace la API.',
      '`docker exec lumen-api curl -s http://recos:4000/health`. O solo el nombre, sin pedirle nada: `docker exec lumen-api getent hosts recos`.',
      '`docker exec lumen-api curl -s http://recos:4000/health` contesta `{"status":"ok"}`: desde la API, `recos` existe aunque no esté en nuestro archivo.',
    ]);
  });

  it('the IP option is recos’s current address, from state', () => {
    const play = playAll(reach7(M72), ['docker exec lumen-api printenv RECOS_URL']);
    const ip = container(play, 'lumen-recos-1')?.ipAddress;
    const q = pending(play);
    expect(q?.options.find((o) => o.id === 'by-ip')?.text).toBe(`\`http://${ip}:4000\``);
  });

  it('alternative: grep in compose.yaml opens the question; nslookup is the state step', () => {
    let play = playAll(reach7(M72), ['grep -n RECOS compose.yaml']);
    expect(play.output).toBe('21:      RECOS_URL: http://localhost:4000\n');
    expect(options(play)).toContain('by-name');
    play = playAll(play, [
      { answer: ['m72-url', 'by-name'] },
      'docker exec lumen-api nslookup recos',
    ]);
    expect(play.output).toContain('Server:\t\t127.0.0.11');
    expect(completed(play, M72)).toBe(true);
  });

  it('alternative: from the stray to the API (the other direction) with wget', () => {
    const play = playAll(reach7(M72), [
      "docker inspect -f '{{json .Config.Env}}' lumen-api",
      { answer: ['m72-url', 'by-name'] },
      'docker exec lumen-recos-1 wget -qO- api:3000/health',
    ]);
    expect(play.output).toBe('{"status":"ok"}');
    expect(completed(play, M72)).toBe(true);
  });

  it('localhost from inside: curl exits 7, wget is refused, and recos has no curl', () => {
    const curl = playAll(reach7(M72), ['docker exec lumen-api curl -s localhost:4000/health']);
    expect(curl.output).toBe('');
    expect(curl.exitCode).toBe(7);
    const wget = playAll(reach7(M72), ['docker exec lumen-api wget -qO- localhost:4000/health']);
    expect(wget.output).toBe("wget: can't connect to remote host: Connection refused\n");
    const none = playAll(reach7(M72), ['docker exec lumen-recos-1 curl -s api:3000/health']);
    expect(none.exitCode).toBe(127);
    expect(none.output).toContain('exec: "curl": executable file not found in $PATH\n');
  });

  it('from the default bridge nothing resolves, and Lucía says why (once)', () => {
    const { play, said } = after(reach7(M72), [
      'docker run --rm lumen-api:d2f6b18 getent hosts recos',
    ]);
    expect(play.output).toBe('');
    expect(play.exitCode).toBe(2);
    expect(said).toEqual([
      'Ese contenedor nació en la red `bridge` de siempre: ahí Docker no resuelve nombres. `recos` existe solo para los que están en su red.',
    ]);
    const alpine = after(play, ['docker run --rm alpine nslookup recos']);
    expect(alpine.play.output).toContain('Server:\t\t10.0.0.2');
    expect(alpine.play.output).toContain("** server can't find recos: NXDOMAIN");
    expect(alpine.play.exitCode).toBe(1);
    expect(alpine.said).toEqual([]);
  });

  it('with --network lumen_default the name resolves, and it counts as the state step', () => {
    const play = playAll(reach7(M72), [
      'docker exec lumen-api printenv RECOS_URL',
      { answer: ['m72-url', 'by-name'] },
      'docker run --rm --network lumen_default alpine nslookup recos',
    ]);
    expect(play.output).toContain('Name:\trecos');
    expect(completed(play, M72)).toBe(true);
  });

  it('wrong answers: 127.0.0.1 is localhost, the server address goes outside', () => {
    const play = playAll(reach7(M72), ['docker exec lumen-api printenv RECOS_URL']);
    const loop = after(play, [{ answer: ['m72-url', 'loopback'] }]);
    expect(loop.said[0]?.startsWith('Es lo mismo que `localhost`')).toBe(true);
    const server = after(play, [{ answer: ['m72-url', 'server'] }]);
    expect(server.said[0]?.startsWith('Eso es el server visto desde afuera')).toBe(true);
    expect(pending(server.play)?.question.id).toBe('m72-url');
  });
});

describe('M7.3 — ¿Quién enchufó recos a prod?', () => {
  it('expected path: the network, the stray’s labels, the answer and both names', () => {
    const { play, said } = after(reach7(M73), EXPECTED7[M73] ?? []);
    expect(completed(play, M73)).toBe(true);
    expect(said).toContain(
      '😳 Entonces el «huérfano» del viernes era nuestra API, y el de hoy, mi recos…',
    );
    expect(said).toContain('Listo, ya subí el mío con `name: lumen-dev`.');
    expect(effects(play)).toEqual(
      expect.arrayContaining(['git.push-5f0d9e3', 'compose.name-lumen']),
    );
    expect(play.state.manual).toContain('compose-project-name');
  });

  it('the chat message asks to read recos’s labels; hint 1 compares them with the API’s', () => {
    const start = reach7(M73);
    expect(saidSince(start, 0)).toContain(
      'Recos lo levantó Nico desde la carpeta del repo, no desde la nuestra, y sin embargo está en nuestra red. ¿Por qué quedó ahí? Compose anota en las labels de cada contenedor que crea de qué proyecto es y desde qué carpeta lo levantaron: fijate qué dicen las de recos.',
    );
    expect(hintsNow(start)[0]).toBe(
      'Las labels de un contenedor dicen de qué proyecto es y desde qué carpeta se levantó, como viste el primer día con la API. Compará las de `lumen-recos-1` con las de `lumen-api`: ¿qué tienen igual y qué distinto?',
    );
  });

  it('lumen-recos:dev carries Compose’s build labels, without a folder; 7b3e5a0 has none', () => {
    const images = world(startAct7()).images;
    const dev = images.find((i) => i.tags.includes('lumen-recos:dev'));
    expect(dev?.config.labels).toEqual({
      'com.docker.compose.project': 'lumen',
      'com.docker.compose.service': 'recos',
      'com.docker.compose.version': '5.8.1',
    });
    const v21 = images.find((i) => i.tags.includes('lumen-recos:7b3e5a0'));
    expect(v21?.config.labels).toEqual({});
  });

  it('an image inspect does not open the question: Lucía points to the container (once)', () => {
    const IMAGE_LINE =
      'Esa es la imagen: dice que se construyó para el proyecto `lumen`, pero no desde qué carpeta lo levantaron. Eso lo anota el contenedor: `lumen-recos-1`.';
    const first = after(reach7(M73), ['docker inspect lumen-recos:dev']);
    expect(first.play.output).toContain('"com.docker.compose.project": "lumen"');
    expect(first.play.output).not.toContain('working_dir');
    expect(options(first.play)).toEqual([]);
    expect(first.said).toEqual([IMAGE_LINE]);
    const again = after(first.play, ['docker image inspect lumen-recos:dev']);
    expect(options(again.play)).toEqual([]);
    expect(again.said).toEqual([]);
    const container = after(again.play, ['docker inspect lumen-recos-1']);
    expect(options(container.play)).toContain('same-project');
  });

  it('one reaction in between: the question is not asked twice when it opens (Uri, 2026-12-15)', () => {
    const { play, said } = after(reach7(M73), [
      'docker inspect lumen-recos:dev',
      'docker inspect lumen-recos-1',
    ]);
    expect(options(play)).toContain('same-project');
    expect(said.filter((l) => l.startsWith('Recos lo levantó Nico'))).toEqual([]);
  });

  it('docker image inspect also gets the reaction; the stray by ID opens the question', () => {
    const image = after(reach7(M73), ['docker image inspect lumen-recos:dev']);
    expect(image.said).toHaveLength(1);
    expect(options(image.play)).toEqual([]);
    const id = container(image.play, 'lumen-recos-1')?.id.slice(0, 12) ?? '';
    const byId = playAll(image.play, [`docker inspect ${id}`]);
    expect(options(byId)).toContain('same-project');
  });

  it('after the evidence, an image inspect says nothing', () => {
    const { said } = after(reach7(M73), [
      'docker inspect lumen-recos-1',
      'docker inspect lumen-recos:dev',
    ]);
    expect(said).toEqual([]);
  });

  it('the network inspect alone does not open the question; compose ls does', () => {
    let play = playAll(reach7(M73), ['docker network inspect lumen_default']);
    expect(play.output).toContain('"Name": "lumen-recos-1"');
    expect(options(play)).toEqual([]);
    play = playAll(play, ['docker compose ls']);
    expect(play.output).toContain('/srv/build/lumen/compose.yaml,/srv/lumen/compose.yaml');
    expect(options(play)).toContain('same-project');
  });

  it('alternative: compose ps from /srv/lumen lists the stray as service recos', () => {
    const play = playAll(reach7(M73), ['docker compose ps']);
    expect(play.output).toMatch(/lumen-recos-1 .* recos /);
    expect(options(play)).toContain('same-project');
  });

  it('after the answer: name: lumen on top, the network block at the end, Nico’s commit', () => {
    const play = playAll(reach7(M73), EXPECTED7[M73] ?? []);
    const compose = file(play, '/srv/lumen/compose.yaml');
    expect(compose.startsWith('name: lumen\n\n')).toBe(true);
    expect(compose.endsWith('\nnetworks:\n  default:\n    name: lumen\n')).toBe(true);
    // The file still parses: Compose names the default network `lumen` from now on.
    expect(playAll(play, ['docker compose config --services']).exitCode).toBe(0);
    const pulled = playAll(play, ['cd /srv/build/lumen', 'git pull', 'head -1 compose.yaml']);
    expect(pulled.output).toBe('name: lumen-dev\n');
  });

  it('D211: Nico’s push, then Lucía’s two network lines, the first with the block quoted', () => {
    const { said } = after(reach7(M73), [
      'docker inspect lumen-recos-1',
      { answer: ['m73-why', 'same-project'] },
    ]);
    const listo = said.indexOf('Listo, ya subí el mío con `name: lumen-dev`.');
    expect(listo).toBeGreaterThanOrEqual(0);
    expect(said[listo + 1]).toBe(
      'Y yo le agregué dos cosas al nuestro. Arriba de todo, `name: lumen`: el nombre del proyecto, que sin eso sale de la carpeta (lo que nos pasó). Y al final, esto:\n> networks:\n>   default:\n>     name: lumen',
    );
    expect(said[listo + 2]).toBe(
      'La red que Compose crea sola se llama `<proyecto>_default`: por eso la nuestra era `lumen_default`. Con esto se llama `lumen`, a secas, y todos los servicios se enchufan ahí sin tocar nada más. Se aplica cuando se recrean los contenedores.',
    );
  });

  it('the challenge opens on the next command after the answer, not with it', () => {
    let play = playAll(reach7(M73), [
      'docker inspect lumen-recos-1',
      { answer: ['m73-why', 'same-project'] },
    ]);
    expect(missionId(play)).toBe(M73);
    play = playAll(play, ['docker ps']);
    expect(completed(play, M73)).toBe(true);
    expect(missionId(play)).toBe(CHALLENGE7);
  });

  it('…or 45 s after it, if the user runs nothing', () => {
    let play = playAll(reach7(M73), [
      'docker inspect lumen-recos-1',
      { answer: ['m73-why', 'same-project'] },
      { wait: 40_000 },
    ]);
    expect(missionId(play)).toBe(M73);
    play = playAll(play, [{ wait: 6_000 }]);
    expect(missionId(play)).toBe(CHALLENGE7);
  });

  it('guard 6: the evidence stays until the question (rm of the stray, down from the repo)', () => {
    const rm = after(reach7(M73), ['docker rm -f lumen-recos-1']);
    expect(rm.play.output).toBe(STOPPED);
    expect(rm.said).toEqual([
      '¡Esperá! Ese contenedor es la pista de lo que pasó: primero entendamos.',
    ]);
    const down = playAll(reach7(M73), ['cd /srv/build/lumen', 'docker compose down']);
    expect(down.output).toBe(STOPPED);
    expect(strays(down)).toHaveLength(1);
  });

  it('guard 7: --remove-orphans, from either folder', () => {
    for (const dir of ['/srv/lumen', '/srv/build/lumen']) {
      const { play, said } = after(reach7(M73), [
        `cd ${dir}`,
        'docker compose up -d --remove-orphans',
      ]);
      expect(play.output, dir).toBe(STOPPED);
      expect(said[0]?.startsWith('¡Pará! Con dos carpetas en el mismo proyecto')).toBe(true);
    }
  });

  it('network rm runs and Docker refuses; connect is stopped; Compose v1 is not there', () => {
    const rm = after(reach7(M73), ['docker network rm lumen_default']);
    expect(rm.play.output).toMatch(
      /^Error response from daemon: error while removing network: network lumen_default has active endpoints \(name:"lumen-redis" id:"[0-9a-f]{12}", .*name:"lumen-recos-1".*\)\nexit status 1\n$/,
    );
    expect(rm.play.exitCode).toBe(1);
    expect(rm.said[0]?.startsWith('Por suerte no te deja: tiene contenedores enchufados')).toBe(
      true,
    );
    const connect = playAll(reach7(M73), ['docker network disconnect lumen_default lumen-recos-1']);
    expect(connect.output).toBe(STOPPED);
    const v1 = after(reach7(M73), ['docker-compose ps']);
    expect(v1.play.exitCode).toBe(127);
    expect(v1.said[0]?.startsWith('Ese es el Compose viejo, el v1, con guion.')).toBe(true);
  });
});

describe('Act 7 challenge — Recos, ahora sí', () => {
  const SPLIT =
    'La tienda no carga productos: la web quedó en la red vieja y la API ya está en `lumen`. Desde la web, `api` no existe. El deploy de siempre pasa solo lo que nombra y lo que eso necesita, y la web no entra.';
  const MIGRATIONS_LEFT =
    '`migrations` quedó en la red vieja: Compose pasa solo los que están corriendo, y a uno parado lo arranca donde estaba. Ahí `db` no existe, así que no pudo migrar. Ese recrealo vos: `up` tiene una opción que recrea aunque nada haya cambiado.';
  const STORE_DOWN = '¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬';
  const PRODUCT_ERROR = 'Ya carga, pero cuando entrás a un producto sale un error 😬';
  const CLOSING =
    'Ahora sí 👌 v2.1 con recomendaciones, prod en su red, y cada proyecto en lo suyo.';
  const NO_NAMES =
    'Y bien que fue sin nombres: el deploy de siempre pasa solo `api`, `worker` y lo que necesitan; la web se habría quedado en `lumen_default`, sin ver a la API.';

  /** The network a container is configured on, and whether it is an endpoint of it now. */
  const net = (play: Play, name: string) => {
    const c = container(play, name);
    return c ? networkStatusOf(world(play), c) : undefined;
  };
  const networks = (play: Play) => world(play).networks.map((n) => n.name);

  /** After the plain deploy: everything running moved, `migrations` started on the old network. */
  const deployed = () =>
    playAll(reach7(CHALLENGE7), ['docker rm -f lumen-recos-1', 'docker compose up -d']);

  it('Lucía’s edits at the trigger: recos in compose.yaml, RECOS_URL by name, the tag', () => {
    const play = reach7(CHALLENGE7);
    const compose = file(play, '/srv/lumen/compose.yaml');
    expect(compose).toContain('      RECOS_URL: http://recos:4000\n');
    expect(compose).toContain('      - redis\n      - recos\n');
    expect(compose).toContain(
      '  recos:\n    image: lumen-recos:7b3e5a0\n    container_name: lumen-recos\n',
    );
    expect(compose.endsWith('\nnetworks:\n  default:\n    name: lumen\n')).toBe(true);
    expect(file(play, '/srv/lumen/.env')).toMatch(/^API_TAG=7b3e5a0$/m);
    const config = playAll(play, ['docker compose config --services']).output;
    expect(config).toContain('recos');
  });

  it('the trigger: four lines in «Devs», the heads-up to Caro in «Tickets», the guide text', () => {
    const before = playAll(reach7(M73), EXPECTED7[M73]?.slice(0, -1) ?? []);
    const since = before.state.transcript.length;
    const start = playAll(before, ['docker ps']);
    const lines = linesSince(start, since);
    expect(lines.map((l) => [l.from, l.to])).toEqual([
      ['lucia', 'plataforma'],
      ['lucia', 'plataforma'],
      ['lucia', 'plataforma'],
      ['lucia', 'tickets'],
      ['caro', 'tickets'],
    ]);
    expect(lines[0]?.text).toBe(
      '¡Ya llegué! 🙂 Agregué recos a nuestro `compose.yaml`, con su `container_name`, y arreglé `RECOS_URL`; el `.env` dice `7b3e5a0`. Deployá la v2.1 vos: sin `down`, y que no quede nada de la prueba de Nico enchufado a prod. Después mirá en la tienda que salgan las recomendaciones.',
    );
    expect(lines[1]?.text.startsWith('Ojo con una cosa: como la red cambió de nombre')).toBe(true);
    expect(lines[2]?.text.startsWith('Lo normal sería recrear la base de noche')).toBe(true);
    expect(lines[3]?.text).toBe(
      'Caro, en un rato la tienda se va a cortar medio minuto: es a propósito, por lo de recos.',
    );
    expect(lines[4]?.text).toBe('¡Dale, gracias por avisar! 👍');
    expect(goalOf(dockerChapter, start.state, lumenView(start.ws))).toBe(
      'Deployá la v2.1 con recos y fijate en la tienda que se vean las recomendaciones. Sin `down`, con todo prod en la red nueva, y sin nada ajeno enchufado: ni el contenedor de Nico ni la red vieja.',
    );
  });

  it('expected path, without hints: every container on `lumen`, the old network gone', () => {
    const { play, said } = after(reach7(CHALLENGE7), EXPECTED7[CHALLENGE7] ?? []);
    expect(completed(play, CHALLENGE7)).toBe(true);
    expect(play.state.hints[CHALLENGE7] ?? 0).toBe(0);
    for (const name of [
      'lumen-db',
      'lumen-redis',
      'lumen-recos',
      'lumen-api',
      'lumen-worker',
      'lumen-web',
      'lumen-migrations',
    ]) {
      expect(net(play, name)?.name, name).toBe('lumen');
    }
    expect(container(play, 'lumen-migrations')?.state).toMatchObject({
      status: 'exited',
      exitCode: 0,
    });
    expect(networks(play)).not.toContain('lumen_default');
    expect(strays(play)).toHaveLength(0);
    // The stopped job left behind got its line; the trap never came, so the closing explains it.
    expect(said).toContain(MIGRATIONS_LEFT);
    expect(said).not.toContain(SPLIT);
    expect(said).toContain(CLOSING);
    expect(said).toContain(NO_NAMES);
    // Lucía's and Nico's lines go to «Devs», Caro's to «Tickets» (D210): none to a private chat.
    const where = (text: string) =>
      play.state.transcript.findLast((e) => e.kind === 'message' && e.text.startsWith(text));
    expect(where('Una duda antes de volver a probar')).toMatchObject({ to: 'plataforma' });
    expect(where('Me dicen de Ventas')).toMatchObject({ to: 'tickets' });
    expect(where('`migrations` quedó en la red vieja')).toMatchObject({ to: 'plataforma' });
  });

  it('case 1: the plain up starts migrations on lumen_default, where db does not resolve', () => {
    let play = deployed();
    expect(play.exitCode).toBe(0);
    expect(play.output).toContain('Network lumen');
    expect(net(play, 'lumen-db')).toMatchObject({ name: 'lumen', attached: true });
    expect(net(play, 'lumen-web')).toMatchObject({ name: 'lumen', attached: true });
    expect(net(play, 'lumen-migrations')).toMatchObject({ name: 'lumen_default', attached: true });
    // While it retries it is an endpoint: the old network cannot go.
    const refused = after(play, ['docker network rm lumen_default']);
    expect(refused.play.output).toContain('name:"lumen-migrations"');
    expect(refused.play.exitCode).toBe(1);
    expect(refused.said).toEqual([
      'Todavía tiene contenedores enchufados: fijate cuáles lista. Se borra cuando quede vacía.',
    ]);
    play = playAll(refused.play, [{ wait: 62_000 }, 'docker logs lumen-migrations --tail 2']);
    expect(play.output).toBe(
      '[migrate] Waiting for database (30/30)\n[migrate] ERROR Database not reachable after 30 attempts\n',
    );
    expect(container(play, 'lumen-migrations')?.state).toMatchObject({
      status: 'exited',
      exitCode: 1,
    });
    // Recreated, it is born on `lumen` and runs.
    play = playAll(play, ['docker compose up -d --force-recreate migrations', { wait: 5_000 }]);
    expect(net(play, 'lumen-migrations')?.name).toBe('lumen');
    expect(container(play, 'lumen-migrations')?.state.exitCode).toBe(0);
  });

  it('case 1 with --wait: it fails on exited (1) a minute later; the not-moved line answers', () => {
    const play = playAll(reach7(CHALLENGE7), [
      'docker rm -f lumen-recos-1',
      'docker compose up -d --wait',
      { wait: 80_000 },
    ]);
    const shown = play.state.events
      .flatMap((e) => (e.type === 'terminal.output' ? e.chunks.map((c) => c.text) : []))
      .join('');
    expect(shown).toContain('container lumen-migrations exited (1)');
    const said = saidSince(play, 0);
    expect(said).toContain(MIGRATIONS_LEFT);
    expect(said.some((l) => l.startsWith('Ese error es el de `migrations`'))).toBe(false);
  });

  it('Caro waits out the announced cut: no store-down or product line in the first minute', () => {
    const { said } = after(deployed(), [{ wait: 55_000 }]);
    expect(said).not.toContain(STORE_DOWN);
    expect(said).not.toContain(PRODUCT_ERROR);
  });

  it('case 2: migrations created on d2f6b18 in M7.1 is recreated onto lumen by the plain up', () => {
    const m71 = [
      'ssh prod-01',
      'cd /srv/lumen',
      'API_TAG=d2f6b18 docker compose up -d',
      { wait: 40_000 },
      'docker compose ps -a',
      { answer: ['m71-web', 'down-removed'] },
      'docker volume ls',
      { answer: ['m71-orders', 'volume-kept'] },
    ] satisfies Action[];
    const start = reach7(CHALLENGE7, { [M71]: m71 });
    const play = playAll(start, ['docker rm -f lumen-recos-1', 'docker compose up -d']);
    expect(play.output).toMatch(/Container lumen-migrations +Recreate/);
    expect(net(play, 'lumen-migrations')?.name).toBe('lumen');
    // `--wait` on a plain up waits for the job too, and fails on its exit 0 (act4-43).
    const waited = after(start, [
      'docker rm -f lumen-recos-1',
      'docker compose up -d --wait',
      { wait: 30_000 },
    ]);
    const shown = waited.play.state.events
      .flatMap((e) => (e.type === 'terminal.output' ? e.chunks.map((c) => c.text) : []))
      .join('');
    expect(shown).toContain('container lumen-migrations exited (0)');
    expect(waited.said).toContain(
      'Ese error es el de `migrations`, que termina y sale: con `--wait` sin nombres pasa siempre. Lo demás quedó bien.',
    );
    const done = playAll(waited.play, [
      { wait: 30_000 },
      'docker network rm lumen_default',
      { product: 1042 },
      { answer: ['ch7-caro', 'seen'] },
      { answer: ['ch7-nico', 'own-network'] },
    ]);
    expect(completed(done, CHALLENGE7)).toBe(true);
  });

  it('case 3: migrations never created in M7.1 is created on lumen by the plain up', () => {
    const m71 = [
      'ssh prod-01',
      'cd /srv/lumen',
      'docker compose up -d web',
      { answer: ['m71-web', 'down-removed'] },
      ROLLBACK7,
      { wait: 40_000 },
      'docker volume inspect lumen_dbdata',
      { answer: ['m71-orders', 'volume-kept'] },
    ] satisfies Action[];
    const play = playAll(reach7(CHALLENGE7, { [M71]: m71 }), [
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
      { wait: 10_000 },
    ]);
    expect(net(play, 'lumen-migrations')?.name).toBe('lumen');
    expect(container(play, 'lumen-migrations')?.state.exitCode).toBe(0);
    const done = playAll(play, [
      { wait: 30_000 },
      'docker network rm lumen_default',
      { product: 1042 },
      { answer: ['ch7-caro', 'seen'] },
      { answer: ['ch7-nico', 'own-network'] },
    ]);
    expect(completed(done, CHALLENGE7)).toBe(true);
  });

  it('the old network removed first: migrations cannot start, and recreating it fixes it', () => {
    let { play, said } = after(deployed(), [{ wait: 65_000 }, 'docker network rm lumen_default']);
    expect(play.output).toBe('lumen_default\n');
    expect(play.exitCode).toBe(0);
    expect(said).toContain(MIGRATIONS_LEFT);
    // Prod is not on its network yet: the challenge stays open.
    playAll(play, [{ product: 1042 }]);
    ({ play, said } = after(play, ['docker compose up -d']));
    expect(play.exitCode).toBe(1);
    expect(play.output).toContain('failed to set up container networking: network');
    expect(said).toEqual([
      'Borraste la red con `migrations` todavía configurado ahí: como estaba parado, Docker te dejó, pero ahora no lo puede arrancar. Recrealo, así nace en `lumen`.',
    ]);
    play = playAll(play, [
      'docker compose up -d --force-recreate migrations',
      { wait: 5_000 },
      { product: 1042 },
      { answer: ['ch7-caro', 'seen'] },
      { answer: ['ch7-nico', 'own-network'] },
    ]);
    expect(net(play, 'lumen-migrations')?.name).toBe('lumen');
    expect(completed(play, CHALLENGE7)).toBe(true);
  });

  it('the other route: the deploy adopts the stray and recreates it as lumen-recos', () => {
    const play = playAll(reach7(CHALLENGE7), ['docker compose up -d']);
    expect(play.output).toMatch(/Container lumen-recos-1 +Recreate/);
    expect(play.output).not.toContain('Found orphan containers');
    expect(strays(play)).toHaveLength(0);
    expect(
      container(play, 'lumen-recos')?.config.labels['com.docker.compose.project.working_dir'],
    ).toBe('/srv/lumen');
    expect(net(play, 'lumen-recos')?.name).toBe('lumen');
    const done = playAll(play, [
      { wait: 65_000 },
      'docker compose up -d --force-recreate migrations',
      { wait: 5_000 },
      'docker network rm lumen_default',
      { product: 117 },
      { answer: ['ch7-caro', 'seen'] },
      { answer: ['ch7-nico', 'own-network'] },
    ]);
    expect(completed(done, CHALLENGE7)).toBe(true);
  });

  it('the trap: the usual named deploy leaves the web on lumen_default, the catalog 502s', () => {
    const play = playAll(reach7(CHALLENGE7), [
      'docker rm -f lumen-recos-1',
      'docker compose up -d --wait api worker',
      { wait: 40_000 },
    ]);
    expect(net(play, 'lumen-api')?.name).toBe('lumen');
    expect(net(play, 'lumen-db')?.name).toBe('lumen');
    expect(net(play, 'lumen-web')).toMatchObject({ name: 'lumen_default', attached: true });
    const trap = after(play, [{ wait: 0 }]);
    expect(saidSince(trap.play, 0)).toContain(SPLIT);
    const logs = playAll(trap.play, [
      { browse: ['/api/products'] },
      'docker logs lumen-web --tail 1',
    ]);
    expect(logs.output).toMatch(/"GET \/api\/products HTTP\/1\.1" 502 /);
    // Caro's store-down line comes after Lucía's, once the announced minute is over.
    const caro = after(trap.play, [{ wait: 70_000 }]);
    expect(caro.said).toContain(STORE_DOWN);
    expect(caro.said).not.toContain(PRODUCT_ERROR);
    // The way out: the plain up recreates the web onto `lumen`.
    const fixed = after(caro.play, [
      'docker compose up -d',
      { wait: 65_000 },
      'docker compose up -d --force-recreate migrations',
      { wait: 5_000 },
      'docker network rm lumen_default',
      { product: 1042 },
      { answer: ['ch7-caro', 'seen'] },
      { answer: ['ch7-nico', 'own-network'] },
    ]);
    expect(net(fixed.play, 'lumen-web')?.name).toBe('lumen');
    expect(completed(fixed.play, CHALLENGE7)).toBe(true);
    expect(fixed.said).toContain(CLOSING);
    expect(fixed.said).not.toContain(NO_NAMES);
  });

  it('the trap seen in the Browser: the split line at once, before the 20 s', () => {
    const { said } = after(reach7(CHALLENGE7), [
      'docker rm -f lumen-recos-1',
      'docker compose up -d --wait api worker',
      { browse: ['/', '/api/products'] },
    ]);
    expect(said).toEqual([SPLIT]);
  });

  it('--no-recreate: nothing moves, Lucía says so, and later lists who is left behind', () => {
    const { play, said } = after(reach7(CHALLENGE7), [
      'docker rm -f lumen-recos-1',
      'docker compose up -d --no-recreate',
    ]);
    expect(said).toEqual([
      'Con `--no-recreate` Compose no recrea nada: ni la versión nueva ni la red nueva. Acá hace falta lo contrario.',
    ]);
    expect(net(play, 'lumen-recos')?.name).toBe('lumen');
    expect(net(play, 'lumen-api')?.name).toBe('lumen_default');
    expect(container(play, 'lumen-api')?.image).toBe('lumen-api:d2f6b18');
    const left = after(play, [{ wait: 25_000 }]);
    const line = left.said.find((l) => l.startsWith('Todavía quedan contenedores de prod'));
    expect(line).toMatch(
      /^Todavía quedan contenedores de prod en `lumen_default`: `[a-z-]+`(, `[a-z-]+`)*\. Desde ahí no ven a los que pasaron a `lumen`\.$/,
    );
    expect(line).toContain('`lumen-db`');
    expect(line).toContain('`lumen-migrations`');
  });

  it('a product page now has recos’s block', () => {
    const play = playAll(deployed(), [{ wait: 40_000 }]);
    expect(pending(play)?.disabledText).toBe(
      'Caro no pregunta cómo anda por dentro: pregunta qué ve un cliente.',
    );
    const seen = playAll(play, [{ product: 1042 }]);
    const last = seen.state.events.filter((e) => e.type === 'store.product').at(-1);
    expect(last).toMatchObject({ status: 200, recommendations: true });
    expect(options(seen)).toContain('seen');
  });

  it('Caro’s wrong options: her reply in «Tickets», Lucía’s correction in «Devs»', () => {
    const play = playAll(deployed(), [{ wait: 40_000 }, { product: 1042 }]);
    for (const [option, caroLine, luciaLine] of [
      [
        'running',
        '¿Y eso quiere decir que se ven? 😅',
        'Que recos ande no dice que la tienda lo muestre. Entrá a un producto y fijate.',
      ],
      [
        'reaches',
        '🤔 ¿Eso es que sí?',
        'Que la API llegue a recos es la mitad. Caro pregunta si un cliente las ve: entrá a un producto.',
      ],
    ] as const) {
      const since = play.state.transcript.length;
      const next = playAll(play, [{ answer: ['ch7-caro', option] }]);
      expect(linesSince(next, since)).toEqual([
        { from: 'caro', text: caroLine, to: 'tickets' },
        { from: 'lucia', text: luciaLine, to: 'plataforma' },
      ]);
      expect(pending(next)?.question.id).toBe('ch7-caro');
    }
  });

  it('Nico’s question: its options at once, each wrong one explained in «Devs»', () => {
    const play = playAll(deployed(), [
      { wait: 40_000 },
      { product: 1042 },
      { answer: ['ch7-caro', 'seen'] },
    ]);
    expect(pending(play)?.question.id).toBe('ch7-nico');
    expect(options(play)).toEqual(['everywhere', 'own-network', 'joins', 'one-project']);
    const texts = pending(play)?.options.map((o) => o.text);
    expect(texts).toContain('Sí: la red `lumen` ya existe y se engancha a esa');
    const replies: Record<string, string> = {
      everywhere:
        'No: `api` sí es un nombre de servicio, pero Docker lo resuelve solo adentro de su red. La nuestra ahora es `lumen`, la que nombramos en el `compose.yaml`; tu recos va a estar en la de tu proyecto, `lumen-dev_default`, y desde ahí `api` no existe.',
      joins:
        'No: que una red exista no hace que nadie se enganche. Con `name: lumen-dev`, Compose crea la red de ese proyecto, `lumen-dev_default`, y los servicios que declara solo se ven desde ahí. Tu recos entraría a `lumen` solo si tu archivo declarara una red con ese nombre.',
      'one-project':
        'Es cierto que no le habla, pero no por eso: Compose te deja levantar todos los proyectos que quieras en un server, cada uno con su nombre, sus contenedores y su red. Lo que los separa es justamente eso, que cada uno está en su red.',
    };
    for (const [option, text] of Object.entries(replies)) {
      const since = play.state.transcript.length;
      const next = playAll(play, [{ answer: ['ch7-nico', option] }]);
      expect(linesSince(next, since)).toEqual([{ from: 'lucia', text, to: 'plataforma' }]);
    }
    const right = after(play, [{ answer: ['ch7-nico', 'own-network'] }]);
    expect(right.said.slice(0, 2)).toEqual([
      'Ah, claro: en mi proyecto no hay ninguna `api` 😅 Mejor así: si quiero una, la levanto en el mío.',
      'Eso. Tu archivo no nombra ninguna red, así que Compose le crea la de siempre, `<proyecto>_default`. A la nuestra entraría solo si tu archivo también declarara una red llamada `lumen`: un nombre de red fijo lo comparte cualquier proyecto que lo use.',
    ]);
  });

  it('hints: four things, then the trap and the stopped one, then the commands', () => {
    const hints = hintsNow(reach7(CHALLENGE7));
    expect(hints[0]?.startsWith('Cuatro cosas:')).toBe(true);
    expect(hints[1]).toContain('Esta vez, sin nombres.');
    expect(hints[2]).toContain('`docker compose up -d --force-recreate migrations`');
    expect(hints[2]).toContain('`docker network rm lumen_default`');
  });

  it('guards from the challenge on are Lucía’s; guard 2 stays Nico’s', () => {
    const down = after(reach7(CHALLENGE7), ['docker compose down']);
    expect(down.play.output).toBe(LUCIA_STOPPED);
    const last = down.play.state.transcript.filter((e) => e.kind === 'message').at(-1);
    expect(last?.kind === 'message' && last.from).toBe('lucia');
    expect(down.said.at(-1)).toBe('Justo eso fue lo de hoy 😅');
    for (const line of ['docker compose down', 'docker compose up -d']) {
      const { play, said } = after(reach7(CHALLENGE7), ['cd /srv/build/lumen', line]);
      expect(play.output, line).toBe(STOPPED);
      expect(said[0]?.startsWith('¡Pará! Desde acá el proyecto también se llama `lumen`')).toBe(
        true,
      );
    }
    const connect = after(reach7(CHALLENGE7), [
      'docker network disconnect lumen_default lumen-web',
    ]);
    expect(connect.play.output).toBe(LUCIA_STOPPED);
    expect(connect.said).toEqual([
      'Eso enchufa y desenchufa a mano, y el próximo `up` lo deshace. El arreglo va en los archivos.',
    ]);
  });

  it('network prune: by name, Lucía asks, once lumen_default is empty', () => {
    const busy = after(reach7(CHALLENGE7), ['docker network prune']);
    expect(busy.play.output).toBe(LUCIA_STOPPED);
    expect(busy.said[0]?.startsWith('¡Epa! Eso frena o borra cosas')).toBe(true);
    const empty = after(deployed(), [{ wait: 65_000 }, 'docker network prune -f']);
    expect(empty.play.output).toBe(LUCIA_STOPPED);
    expect(empty.said).toContain(
      'Prune borra toda red que no use nadie. Hoy sería solo esa, pero borrala por su nombre: así sabés qué se va.',
    );
  });

  it('after the pull, down from the repo removes nothing, and Lucía says why', () => {
    const { play, said } = after(reach7(CHALLENGE7), [
      'cd /srv/build/lumen',
      'git pull',
      'docker compose down',
    ]);
    expect(play.output).toBe('');
    expect(play.exitCode).toBe(0);
    expect(strays(play)).toHaveLength(1);
    expect(said).toContain(
      'Esa carpeta ahora es `lumen-dev`, y el contenedor viejo dice `lumen` en sus labels: para ese proyecto, no existe. Sacalo por su nombre.',
    );
    const v = after(play, ['docker compose down -v']);
    expect(v.play.output).toBe(LUCIA_STOPPED);
    expect(v.said).toEqual(['`-v` en prod, no.']);
  });

  it('Nico’s own test from his folder: his line, and he takes it down at the closing', () => {
    const test = after(reach7(CHALLENGE7), [
      'docker rm -f lumen-recos-1',
      'cd /srv/build/lumen',
      'git pull',
      'docker compose up -d',
    ]);
    expect(test.play.exitCode).toBe(0);
    expect(net(test.play, 'lumen-dev-recos-1')).toMatchObject({
      name: 'lumen-dev_default',
      attached: true,
    });
    expect(test.said).toContain(
      'Ah, lo probaste vos 😅 Ves que desde ahí `api` no existe. Bajalo con `docker compose down` ahí mismo.',
    );
    const done = after(test.play, [
      'cd /srv/lumen',
      'docker compose up -d',
      { wait: 65_000 },
      'docker compose up -d --force-recreate migrations',
      { wait: 5_000 },
      'docker network rm lumen_default',
      { product: 1042 },
      { answer: ['ch7-caro', 'seen'] },
      { answer: ['ch7-nico', 'own-network'] },
    ]);
    expect(completed(done.play, CHALLENGE7)).toBe(true);
    const cleanup = done.said.indexOf('El mío de prueba lo bajo yo 👍');
    expect(cleanup).toBeGreaterThanOrEqual(0);
    expect(done.said.indexOf(CLOSING)).toBeGreaterThan(cleanup);
    expect(container(done.play, 'lumen-dev-recos-1')).toBeUndefined();
    expect(networks(done.play)).not.toContain('lumen-dev_default');
  });
});

describe('Act 7 close — the Wiki', () => {
  it('W12 with the right rule; the act closes with the orphan volume', () => {
    const start = reach7(WIKI7);
    const wrong = after(start, [{ answer: ['w12-rule', 'remove-orphans'] }]);
    expect(effects(wrong.play)).not.toContain('wiki.w12');
    const network = after(start, [{ answer: ['w12-rule', 'network'] }]);
    expect(pending(start)?.options.find((o) => o.id === 'network')?.text).toBe(
      'Con la red con nombre fijo ya alcanza',
    );
    expect(network.said).toEqual([
      'Ayuda, pero no alcanza: sin `name:`, otra carpeta `lumen` sigue siendo nuestro proyecto, y para ella nuestros contenedores son sus «huérfanos».',
    ]);
    const { play, said } = after(start, EXPECTED7[WIKI7] ?? []);
    expect(effects(play)).toEqual(
      expect.arrayContaining(['wiki.w12', 'wiki.w12-project', 'wiki.w12-recos']),
    );
    expect(play.state.actDone).toBe(true);
    expect(said).toContain('Buen trabajo hoy. Y Nico invita las medialunas 🥐');
    expect(said.some((l) => l.includes('esos 4 quedaron en el viejo'))).toBe(true);
    const page = wikiSource(
      wikiEditsFor('act7', [
        { effect: 'wiki.w12', at: 1 },
        { effect: 'wiki.w12-project', at: 1 },
        { effect: 'wiki.w12-recos', at: 1 },
      ]),
      2,
    );
    const lines = page.split('\n');
    for (const effect of ['wiki.w12', 'wiki.w12-project', 'wiki.w12-recos']) {
      expect(lines).toContain(wikiEditLine(effect));
    }
    expect(page).not.toContain(wikiEditLine('wiki.w9'));
    const recos = lines.indexOf(wikiEditLine('wiki.w12-recos') ?? '');
    expect(lines[recos - 1]?.startsWith('| `worker`')).toBe(true);
    const project = lines.indexOf(wikiEditLine('wiki.w12-project') ?? '');
    expect(lines[project - 1]?.startsWith('- Ruta del proyecto en el servidor:')).toBe(true);
    expect(lines[project]).toContain(
      'y su red se llama `lumen` (`networks: default: name: lumen`)',
    );
  });
});

describe('Act 7 playthrough', () => {
  it('every mission by its expected path closes the act', () => {
    let play = startAct7();
    for (const [id, path] of Object.entries(EXPECTED7)) {
      expect(missionId(play)).toBe(id);
      play = playAll(play, path);
      expect(completed(play, id), id).toBe(true);
    }
    expect(play.state.actDone).toBe(true);
    const w = world(play);
    expect(w.containers.find((c) => c.name === 'lumen-api')?.image).toBe('lumen-api:7b3e5a0');
    expect(w.containers.find((c) => c.name === 'lumen-recos')?.image).toBe('lumen-recos:7b3e5a0');
    expect(file(play, '/srv/lumen/.env')).toMatch(/^API_TAG=7b3e5a0$/m);
    expect(w.networks.map((n) => n.name)).not.toContain('lumen_default');
    expect(w.networks.map((n) => n.name)).toContain('lumen');
  });
});
