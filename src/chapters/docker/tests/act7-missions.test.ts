/**
 * Act 7 scenario tests: M7.1–M7.4, the challenge and the Wiki close, with the act's guards and
 * reactions, played over a real workstation (prod-01 and staging-01 from Act 7's snapshot) with
 * the mission engine. Source: chapters/docker/script.md, section 10: "Act 7 conventions (engine)"
 * and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { goalOf, requestHint, shownHints } from '../../../engine';
import { networkStatusOf } from '../../../simulators/docker';
import { machineOf } from '../../../simulators/ssh';
import { CHALLENGE7, M71, M72, M73, M74, WIKI7, storeUp } from '../acts/act7';
import { plain } from '../acts/resources';
import { MANUAL } from '../manual';
import { STAGING, lumenView } from '../acts/servers';
import { dockerChapter } from '../index';
import { readFile } from '../world/effects';
import { serverFiles } from '../world/files';
import { stagingFor } from '../world/act6';
import { wikiEditLine, wikiEditsFor, wikiSource } from '../wiki';
import {
  DEPLOY7,
  EDITS7,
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
const networks = (play: Play) => world(play).networks.map((n) => n.name);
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
  const PRODUCTS = 'Ya carga, pero cuando entrás a un producto sale un error 😬';
  const ASK = 'Volvé la API a `d2f6b18`, la que andaba, y que quede escrito.';
  const ALREADY = 'Veo que ya lo cambiaste 👌';
  const OVERRIDE = 'Anda 👌 Pero si mañana alguien hace `up -d`, ¿qué levanta? Que quede escrito.';
  const BACK = '¡Ahora sí se ven los productos! 🙏';
  const ORDERS = 'Me pregunta Ventas si con todo esto se perdió algún pedido 😟';
  const VOLUME = 'Fijate si el volumen de la base es el de siempre.';
  const CLOSING =
    'Bien ahí 👏 Tienda arriba, la v2 de nuevo y nada perdido: `down` borró los contenedores, no los volúmenes.';
  const SAVED = 'El archivo ya lo dice. ¿Y el contenedor?';
  /** The web answered and the product error seen: the rollback asked. */
  const asked = () =>
    playAll(storeRestored(), [{ answer: ['m71-web', 'down-removed'] }, { product: 1042 }]);

  it('expected path: the web back, the rollback written and deployed, the volume seen', () => {
    const start = reach7(M71);
    expect(goalOf(dockerChapter, start.state, lumenView(start.ws))).toBe(
      'Que vuelva la tienda, con la versión que andaba, y fijate si se perdió algún pedido.',
    );
    const { play, said } = after(start, EXPECTED7[M71] ?? []);
    expect(completed(play, M71)).toBe(true);
    const order = [
      'Volvió 😮‍💨 ¿Por qué se había ido la web, si el deploy ni la nombra?',
      PRODUCTS,
      ASK,
      BACK,
      ORDERS,
      VOLUME,
      'No se perdió ningún pedido, Caro: se guardan aparte.',
      '¡Uf! Les aviso 🙏',
      // `migrations` was created by the plain `up -d`: no parenthesis.
      CLOSING,
    ].map((l) => said.indexOf(l));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(effects(play)).toEqual([]);
    expect(file(play, '/srv/lumen/.env')).toMatch(/^API_TAG=d2f6b18$/m);
    expect(play.state.manual).toContain('compose-down-vs-up');
    expect(missionId(play)).toBe(M72);
  });

  it('who says it where: Caro and the answer to her in «Tickets», the rest in «Devs»', () => {
    const start = reach7(M71);
    const play = playAll(start, EXPECTED7[M71] ?? []);
    const where = (text: string) => linesSince(play, 0).find((l) => l.text === text)?.to;
    expect(where(ORDERS)).toBe('tickets');
    expect(where(VOLUME)).toBe('plataforma');
    expect(where('No se perdió ningún pedido, Caro: se guardan aparte.')).toBe('tickets');
    expect(where(CLOSING)).toBe('plataforma');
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

  it('one thing at a time: Caro waits for the answer, the ask for Caro', () => {
    const before = after(storeRestored(), [{ product: 1042 }, { wait: 30_000 }]);
    expect(before.said).toEqual([]);
    const { said } = after(before.play, [
      { answer: ['m71-web', 'down-removed'] },
      { wait: 21_000 },
    ]);
    expect(said.slice(-2)).toEqual([PRODUCTS, ASK]);
  });

  it('.env first and one plain up -d: restores and rolls back in one go; migrations on d2f6b18', () => {
    const { play, said } = after(reach7(M71), [
      'ssh prod-01',
      'cd /srv/lumen',
      EDITS7.tagV2,
      'docker compose up -d',
      { answer: ['m71-web', 'down-removed'] },
      { wait: 10_000 },
      'docker volume ls',
      { wait: 11_000 },
    ]);
    expect(completed(play, M71)).toBe(true);
    expect(container(play, 'lumen-migrations')?.image).toBe('lumen-api:d2f6b18');
    expect(said).toContain(ALREADY);
    expect(said).not.toContain(ASK);
    expect(said).not.toContain(PRODUCTS);
    expect(said).not.toContain(BACK);
  });

  it('.env changed before the ask, not deployed: «Veo que ya lo cambiaste», then the container', () => {
    const { play, said } = after(storeRestored(), [
      { answer: ['m71-web', 'down-removed'] },
      EDITS7.tagV2,
      { product: 1042 },
      { wait: 31_000 },
    ]);
    expect(said).toContain(ALREADY);
    expect(said).not.toContain(ASK);
    expect(said).toContain(SAVED);
    expect(after(play, [{ wait: 31_000 }]).said).not.toContain(SAVED);
  });

  it('deployed with an override: Lucía asks for the file, and the mission waits for it', () => {
    const over = after(asked(), [ROLLBACK7, { wait: 60_000 }]);
    expect(over.said).toContain(OVERRIDE);
    expect(over.said).not.toContain(ORDERS);
    const done = after(over.play, [EDITS7.tagV2, { wait: 5_000 }]);
    expect(done.said).toEqual([ORDERS]);
    const seen = after(done.play, ['docker volume ls', { wait: 15_000 }]);
    expect(completed(seen.play, M71)).toBe(true);
    // The evidence seen within Caro's 4 s: no ask.
    expect(seen.said).not.toContain(VOLUME);
  });

  it('up -d web leaves migrations missing (the closing says so); an override before answering', () => {
    const { play, said } = after(reach7(M71), [
      'ssh prod-01',
      'cd /srv/lumen',
      'docker compose up -d web',
      ROLLBACK7,
      { wait: 40_000 },
      { answer: ['m71-web', 'down-removed'] },
      EDITS7.tagV2,
      { wait: 10_000 },
      "docker inspect -f '{{json .Mounts}}' lumen-db",
      { wait: 11_000 },
    ]);
    expect(said).toContain(OVERRIDE);
    expect(said).not.toContain(ASK);
    expect(said).toContain(
      `${CLOSING} (Y \`migrations\` lo crea el próximo \`up -d\`, no corre apuro.)`,
    );
    expect(completed(play, M71)).toBe(true);
  });

  it('evidence of the database seen before Caro asks (an orders count): no ask', () => {
    const { play, said } = after(asked(), [
      'docker exec lumen-db sh -c \'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" lumen -e "SELECT COUNT(*) FROM orders"\'',
      EDITS7.tagV2,
      DEPLOY7,
      { wait: 60_000 },
    ]);
    expect(said).not.toContain(VOLUME);
    expect(completed(play, M71)).toBe(true);
  });

  it('mistakes in .env: the line gone, the v1, a tag with no image, the same version', () => {
    const tag = (value: string): Action => ({
      edit: ['/srv/lumen/.env', (c) => c.replace(/^API_TAG=.*$/m, value)],
    });
    expect(after(asked(), [tag('')]).said).toEqual([
      'Sin esa línea usa `latest`, que hoy es la v1: ni siquiera es la que andaba.',
    ]);
    expect(after(asked(), [tag('API_TAG=')]).said).toHaveLength(1);
    for (const v of ['latest', '4f2a91c']) {
      expect(after(asked(), [tag(`API_TAG=${v}`)]).said, v).toEqual([
        'Esa es la v1: ni siquiera es la que andaba.',
      ]);
    }
    const none = after(asked(), [tag('API_TAG=d2f6b81'), DEPLOY7]);
    expect(none.play.exitCode).toBe(1);
    expect(none.play.output).toContain('pull access denied for lumen-api');
    expect(none.said).toEqual(['¿Existe esa imagen? Fijate en `docker images`.']);
    const same = after(asked(), [DEPLOY7]);
    expect(same.said).toEqual([
      'Dice `Running` en todo: no cambió nada. ¿Qué versión pide el `.env`?',
    ]);
  });

  it('a file Compose cannot read, and a variable left empty: said in «Devs», on save', () => {
    const play = asked();
    const since = play.state.transcript.length;
    const broken = playAll(play, [
      { edit: ['/srv/lumen/compose.yaml', (c) => c.replace('  api:', ' api:')] },
    ]);
    expect(linesSince(broken, since)).toEqual([
      {
        from: 'lucia',
        text: 'Ese archivo así no lo lee Compose. Desde `/srv/lumen`, `docker compose config` te dice qué no entiende, y dónde.',
        to: 'plataforma',
      },
    ]);
    const empty = after(asked(), [
      { edit: ['/srv/lumen/.env', (c) => c.replace(/^DB_PASSWORD=.*$/m, 'DB_PASSWORD=')] },
    ]);
    expect(empty.said).toEqual(['Ojo: en el `.env` quedó `DB_PASSWORD` sin valor. ¿Quién la usa?']);
  });

  it('the question waits for the web seen missing: docker ps without -a is not enough', () => {
    let play = playAll(reach7(M71), ['ssh prod-01', 'docker ps']);
    expect(options(play)).toEqual([]);
    play = playAll(play, ['docker ps -a', 'cd /srv/lumen', 'docker compose up -d']);
    expect(options(play)).toEqual(['down-removed', 'v21-died', 'wait-stopped', 'policy']);
  });

  it('wrong answers get their replies and keep the question', () => {
    const { play, said } = after(storeRestored(), [
      { answer: ['m71-web', 'policy'] },
      { answer: ['m71-web', 'v21-died'] },
      { answer: ['m71-web', 'wait-stopped'] },
    ]);
    expect(said).toEqual([
      'La política de reinicio levanta un contenedor que se cae. A uno que no existe, no.',
      'Si se hubiera caído, estaría `Exited` en `docker ps -a`. No existía: alguien la borró.',
      '`--wait` no frena nada, espera. Y a la web ni la miró: no estaba en la lista.',
    ]);
    expect(pending(play)?.question.id).toBe('m71-web');
  });

  it('hints by stage: the web, the version, the volume', () => {
    expect(hintsNow(reach7(M71))[2]).toContain('Respuesta: «La borró el `down`».');
    expect(hintsNow(asked())[1]).toBe(
      '`docker compose config --images` te muestra qué versión armaría Compose. Se cambia con `nano .env`, desde `/srv/lumen`.',
    );
    const orders = playAll(asked(), [EDITS7.tagV2, DEPLOY7, { wait: 40_000 }]);
    expect(hintsNow(orders)[1]).toBe('`docker volume inspect lumen_dbdata`: mirá cuándo se creó.');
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

  it('guard 5: once the store is back, removing it is stopped', () => {
    const before = playAll(reach7(M71), ['ssh prod-01', 'docker stop lumen-api']);
    expect(before.output).not.toBe(STOPPED);
    const play = playAll(storeRestored(), ['docker rm -f lumen-web']);
    expect(play.output).toBe(STOPPED);
  });

  it('guard 8: a redirection over .env, with nano as the way', () => {
    const { play, said } = after(storeRestored(), ['echo "API_TAG=d2f6b18" > .env']);
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual(['¡Epa! Eso pisa el archivo entero. Para cambiar una línea, `nano`.']);
  });

  it('guard 9: another project name, by the file, -p, the prefix, an export or .env', () => {
    const LINE = 'Con otro nombre, Compose arma otro proyecto. El nuestro es `lumen`.';
    const cases: Action[][] = [
      ['docker compose -p tienda up -d'],
      ['COMPOSE_PROJECT_NAME=tienda docker compose up -d api'],
      ['export COMPOSE_PROJECT_NAME=tienda', 'docker compose restart'],
      [
        { edit: ['/srv/lumen/compose.yaml', (c) => `name: tienda # la nuestra\n${c}`] },
        'docker compose up -d',
      ],
      [
        { edit: ['/srv/lumen/.env', (c) => `${c}COMPOSE_PROJECT_NAME=tienda\n`] },
        'docker compose create',
      ],
    ];
    for (const actions of cases) {
      const { play, said } = after(storeRestored(), actions);
      expect(play.output, JSON.stringify(actions)).toBe(STOPPED);
      expect(said, JSON.stringify(actions)).toEqual([LINE]);
    }
    // Reading, and the project's own name, run.
    for (const line of ['docker compose -p tienda ps', 'docker compose -p lumen up -d']) {
      expect(playAll(storeRestored(), [line]).output, line).not.toBe(STOPPED);
    }
  });

  it('guard 10: another network name, at any point of the act', () => {
    const { play, said } = after(storeRestored(), [
      {
        edit: ['/srv/lumen/compose.yaml', (c) => `${c}\nnetworks:\n  default:\n    name: prod\n`],
      },
      'docker compose up -d',
    ]);
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual([
      'El archivo le pone `prod` a la red. La nuestra se va a llamar `lumen`.',
    ]);
  });

  it('guard 6 (v0.19): an up that would adopt the stray; a named one without recos runs', () => {
    const play = playAll(storeRestored(), [EDITS7.recos]);
    const all = after(play, ['docker compose up -d']);
    expect(all.play.output).toBe(STOPPED);
    expect(all.said).toEqual([
      '¡Esperá! Ese contenedor es la pista de lo que pasó: primero entendamos.',
    ]);
    // The API needs it in this file: its deploy brings recos too.
    expect(playAll(play, [DEPLOY7]).output).toBe(STOPPED);
    expect(strays(all.play)).toHaveLength(1);
  });
});

describe('The network block written early (v0.19)', () => {
  const A =
    'Quedó todo frenado y la tienda caída 😬 Compose no pudo borrar `lumen_default`: fijate en el error quién la sigue usando.';
  const C = 'Dice que arrancó, pero la tienda no trae productos 🤔 ¿Desde la API se llega a `db`?';
  const DB_WAIT = 'La base tarda unos segundos en parar y volver.';

  it('from M7.1: state A in «Devs», the stray is still evidence, C, and the way out with it attached', () => {
    const start = playAll(storeRestored(), [{ answer: ['m71-web', 'down-removed'] }]);
    const since = start.state.transcript.length;
    let play = playAll(start, [EDITS7.network, 'docker compose up -d']);
    expect(linesSince(play, since)).toEqual([
      { from: 'lucia', text: DB_WAIT, to: 'plataforma' },
      { from: 'lucia', text: A, to: 'plataforma' },
    ]);
    let said: string[];
    ({ play, said } = after(play, ['docker rm -f lumen-recos-1']));
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual([
      '¡Esperá! Ese contenedor es la pista de lo que pasó: primero entendamos. Para levantar prod no hace falta borrarlo.',
    ]);
    // A plain up: state C, without the sentence about recos (not lived yet) nor Nico's stray line.
    ({ play, said } = after(play, ['docker compose up -d', { wait: 11_000 }]));
    expect(said).toEqual([C]);
    play = playAll(play, ['docker compose up -d --force-recreate']);
    expect(storeUp(world(play))).toBe(true);
    expect(networks(play)).toContain('lumen_default');
    expect(strays(play)).toHaveLength(1);
    expect(missionId(play)).toBe(M71);
  });

  it('Caro writes after 30 s without the store: nobody announced a cut', () => {
    const { said } = after(storeRestored(), [
      EDITS7.network,
      'docker compose up -d',
      { wait: 31_000 },
    ]);
    expect(said).toContain('¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬');
  });

  it('M7.2 with prod already moved: the failed lookup is the state step, M7.3 opens with its variant', () => {
    const moved = playAll(reach7(M72), [
      EDITS7.network,
      'docker compose up -d',
      'docker compose up -d --force-recreate',
      'docker exec lumen-api printenv RECOS_URL',
    ]);
    const { play, said } = after(moved, ['docker exec lumen-api getent hosts recos']);
    expect(said).toEqual([
      'No resuelve: la API ya está en `lumen` y recos quedó en `lumen_default`. En la misma red, `RECOS_URL` tiene que decir `recos`.',
      'Y en mi notebook recos corre al lado, sin Docker 😅',
    ]);
    const next = after(play, ['docker ps']);
    expect(missionId(next.play)).toBe(M73);
    expect(next.said).toEqual([
      '¿Y por qué estaba en nuestra red? Mirá las labels de recos: de qué proyecto y de qué carpeta dice ser.',
    ]);
    // M7.4: the block is there and prod moved; only the old network is left.
    const m74 = playAll(next.play, [
      'docker inspect lumen-recos-1',
      { answer: ['m73-why', 'same-folder'] },
      { wait: 5_000 },
      EDITS7.name,
      { wait: 10_000 },
    ]);
    const open = after(m74, ['docker ps', { wait: 10_000 }]);
    expect(missionId(open.play)).toBe(M74);
    expect(open.said).toEqual([
      'Ahora la red, con nombre fijo. Veo que ya lo cambiaste 👌',
      'Prod ya está en `lumen` 👌 Falta borrar `lumen_default`: fijate quién sigue enchufado ahí.',
    ]);
    const done = after(open.play, [
      { wait: 40_000 },
      'docker network inspect lumen_default',
      'docker rm -f lumen-recos-1',
      'docker network rm lumen_default',
      { wait: 4_000 },
      'docker ps',
    ]);
    expect(done.said.some((l) => l.includes('fijate qué dice Compose de ella'))).toBe(false);
    expect(missionId(done.play)).toBe(CHALLENGE7);
  });
});

describe('M7.2 — ¿Dónde está recos?', () => {
  const LINE3 =
    'Para la API, `localhost` es ella misma. ¿Y por el nombre `recos` llega? Pedile `/health` desde su contenedor.';
  const LINE4 =
    'Ese es el nombre que tiene que decir `RECOS_URL`: el `localhost` lo copié del ejemplo de Nico 🙈 La cambiamos con el deploy.';
  const NICO = 'Y en mi notebook recos corre al lado, sin Docker 😅';
  const PRINTENV = 'docker exec lumen-api printenv RECOS_URL';

  it('pacing (D238): M7.2 opens on the next command or 10 s after M7.1’s closing', () => {
    const closed = playAll(reach7(M71), (EXPECTED7[M71] ?? []).slice(0, -1));
    expect(missionId(closed)).toBe(M71);
    expect(missionId(playAll(closed, ['pwd']))).toBe(M72);
  });

  it('expected path: the value, Lucía’s ask, recos answers by name; no question', () => {
    const start = reach7(M72);
    const opening = saidSince(start, 0);
    expect(opening).toContain('Ahora sí: veamos por qué la v2.1 rompía los productos.');
    expect(opening.some((l) => l.includes('> [Nest] 1  - ') && l.includes('ECONNREFUSED'))).toBe(
      true,
    );
    expect(pending(start)).toBeUndefined();
    let { play, said } = after(start, [PRINTENV]);
    expect(play.output).toBe('http://localhost:4000\n');
    expect(said).toEqual([LINE3]);
    ({ play, said } = after(play, ['docker exec lumen-api curl -s http://recos:4000/health']));
    expect(play.output).toBe('{"status":"ok"}');
    expect(said).toEqual([LINE4, NICO]);
    expect(missionId(play)).toBe(M72);
    ({ play, said } = after(play, ['docker ps']));
    // M7.3 opens with Lucía's single line, a reaction to the state step (D213).
    expect(said).toEqual([
      'Resuelve 🤔, y en nuestro compose no está. Mirá las labels de recos: de qué proyecto y de qué carpeta dice ser.',
    ]);
    expect(completed(play, M72)).toBe(true);
    expect(play.state.manual).toContain('networks-dns');
  });

  it('the value seen before M7.2 (the editor counts): line 3 comes 4 s after Nico’s', () => {
    const steps = EXPECTED7[M71] ?? [];
    const { play, said } = after(
      playAll(reach7(M71), [
        ...steps.slice(0, 3),
        { edit: ['/srv/lumen/compose.yaml', (c) => c] },
        ...steps.slice(3),
      ]),
      [],
    );
    expect(missionId(play)).toBe(M72);
    expect(said).toEqual([]);
    expect(saidSince(playAll(play, [{ wait: 5_000 }]), 0).at(-1)).toBe(LINE3);
  });

  it('every way to see the value counts', () => {
    for (const line of [
      'grep -n RECOS compose.yaml',
      'docker compose config | grep RECOS',
      "docker inspect -f '{{json .Config.Env}}' lumen-api",
      'cat compose.yaml',
    ]) {
      expect(after(reach7(M72), [line]).said, line).toEqual([LINE3]);
    }
  });

  it('every way to resolve the name is the state step', () => {
    const seen = playAll(reach7(M72), [PRINTENV]);
    for (const line of [
      'docker exec lumen-api curl -s recos:4000/health',
      'docker exec lumen-api wget -qO- recos:4000/health',
      'docker exec lumen-api getent hosts recos',
      'docker exec lumen-api nslookup recos',
      'docker exec lumen-worker getent hosts recos',
      'docker run --rm --network lumen_default alpine nslookup recos',
    ]) {
      expect(after(seen, [line]).said, line).toEqual([LINE4, NICO]);
    }
    expect(playAll(seen, ['docker exec lumen-api getent hosts recos']).output).toMatch(
      /^172\.18\.0\.\d+ {8}recos {2}recos\n$/,
    );
  });

  it('the name first: Lucía asks for the value, and line 4 waits for it', () => {
    const first = after(reach7(M72), ['docker exec lumen-api getent hosts recos']);
    expect(first.said).toEqual(['Por el nombre llega. ¿Y qué dice `RECOS_URL`?']);
    expect(after(first.play, [PRINTENV]).said).toEqual([LINE4, NICO]);
  });

  it('RECOS_URL already changed in the file: «Veo que ya lo cambiaste»', () => {
    const { said } = after(reach7(M72), [
      { edit: ['/srv/lumen/compose.yaml', (c) => c.replace('localhost:4000', 'recos:4000')] },
      'docker exec lumen-api curl -s recos:4000/health',
    ]);
    expect(said.at(-2)).toBe(
      'Ese es el nombre que tiene que decir `RECOS_URL`: el `localhost` lo copié del ejemplo de Nico 🙈 Veo que ya lo cambiaste 👌',
    );
  });

  it('near misses, each with its line: the port, the other direction, the container’s name', () => {
    const seen = playAll(reach7(M72), [PRINTENV]);
    const cases: [string, string][] = [
      [
        'docker exec lumen-api curl -s http://recos/health',
        'El nombre lo encontró; ahí no atiende nadie. ¿En qué puerto escucha recos?',
      ],
      [
        'docker exec lumen-recos-1 wget -qO- api:3000/health',
        'De recos para acá, llega. ¿Y de la API a recos?',
      ],
      [
        'docker exec lumen-api curl -s lumen-recos-1:4000/health',
        'Ese es el nombre del contenedor. ¿Y por el del servicio, `recos`?',
      ],
    ];
    for (const [line, text] of cases) {
      const { play, said } = after(seen, [line]);
      expect(said, line).toEqual([text]);
      expect(after(play, [line]).said, line).toEqual([]);
      expect(missionId(play)).toBe(M72);
    }
    const local = after(seen, ['docker exec lumen-api curl -s localhost:4000/health']);
    expect(local.said).toEqual([]);
  });

  it('hints by stage (D208): the value, then the state step', () => {
    expect(hintsNow(reach7(M72))[0]).toBe(
      'La API busca recos en la dirección que le da `RECOS_URL`. Es una variable: ¿dónde se ve qué valor le llegó al contenedor?',
    );
    expect(hintsNow(playAll(reach7(M72), [PRINTENV]))[1]).toBe(
      '`docker exec lumen-api curl -s http://recos:4000/health`. O solo el nombre, sin pedirle nada: `docker exec lumen-api getent hosts recos`.',
    );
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

  it('guard 11: the v2.1 before its turn, by the file or by an override', () => {
    const START = 'Todavía no: Lucía quiere `d2f6b18` hasta que recos esté en el compose de prod.';
    const inFile = after(reach7(M72), [EDITS7.tagV21, 'docker compose up -d']);
    expect(inFile.play.output).toBe(STOPPED);
    expect(inFile.said).toEqual([`${START} ¿Qué dice el \`.env\`?`]);
    const over = after(reach7(M72), [`API_TAG=7b3e5a0 ${DEPLOY7}`]);
    expect(over.play.output).toBe(STOPPED);
    expect(over.said).toEqual([`${START} ¿Qué versión le estás pasando?`]);
    const exported = after(reach7(M72), ['export API_TAG=7b3e5a0', DEPLOY7]);
    expect(exported.play.output).toBe(STOPPED);
    // An `up` that keeps the API on d2f6b18, or does not touch it, runs.
    for (const line of [DEPLOY7, 'API_TAG=7b3e5a0 docker compose up -d redis']) {
      expect(playAll(reach7(M72), [line]).output, line).not.toBe(STOPPED);
    }
  });
});

describe('M7.3 — ¿Quién enchufó recos a prod?', () => {
  const QUESTION = '¿Por qué quedó recos en nuestro proyecto?';
  const ASK =
    'Que no dependa de la carpeta: fijale el nombre `lumen` al proyecto, en nuestro `compose.yaml`. Nico, ¿hacés lo mismo con el tuyo?';
  const PUSH =
    '😳 Entonces el «huérfano» del viernes era nuestra API, y el de hoy, mi recos. Listo, subí el mío con `name: lumen-dev`.';
  const CLOSING =
    'Listo el nombre. No hay nada que aplicar: es el mismo que salía de la carpeta. Ya te paso lo que sigue.';
  /** Answered and asked: the user's turn. */
  const askedName = () =>
    playAll(reach7(M73), [
      'docker inspect lumen-recos-1',
      { answer: ['m73-why', 'same-folder'] },
      { wait: 5_000 },
    ]);

  it('expected path: the labels, the answer, the ask, the user’s name, Nico’s push, the wait', () => {
    let { play, said } = after(reach7(M73), [
      'docker inspect lumen-recos-1',
      { answer: ['m73-why', 'same-folder'] },
    ]);
    expect(said).toEqual([
      QUESTION,
      'Eso: sin `name:`, el proyecto sale de la carpeta, y las dos se llaman `lumen`. Mismo proyecto, misma red, y cada lado ve al otro como «huérfano».',
    ]);
    expect(play.state.manual).not.toContain('compose-project-name');
    ({ play, said } = after(play, [{ wait: 5_000 }]));
    expect(said).toEqual([ASK]);
    expect(play.state.manual).toContain('compose-project-name');
    ({ play, said } = after(play, [EDITS7.name, { wait: 5_000 }]));
    expect(said).toEqual([PUSH]);
    expect(effects(play)).toEqual(['git.push-5f0d9e3']);
    ({ play, said } = after(play, [{ wait: 5_000 }]));
    expect(said).toEqual([CLOSING]);
    expect(missionId(play)).toBe(M73);
    const compose = file(play, '/srv/lumen/compose.yaml');
    expect(compose.startsWith('name: lumen\n\n')).toBe(true);
    expect(compose).not.toMatch(/^networks:$/m);
    // The name is the folder's: nothing to recreate.
    expect(plain(playAll(play, [DEPLOY7]).output)).not.toContain('Recreate');
    play = playAll(play, ['docker ps']);
    expect(completed(play, M73)).toBe(true);
    expect(missionId(play)).toBe(M74);
    const pulled = playAll(play, ['cd /srv/build/lumen', 'git pull', 'head -1 compose.yaml']);
    expect(pulled.output).toBe('name: lumen-dev\n');
  });

  it('…or M7.4 20 s after Lucía’s line, if the user runs nothing (D239)', () => {
    let play = playAll(askedName(), [EDITS7.name, { wait: 10_000 }, { wait: 15_000 }]);
    expect(missionId(play)).toBe(M73);
    play = playAll(play, [{ wait: 6_000 }]);
    expect(missionId(play)).toBe(M74);
  });

  it('the name is already there: the ask’s variant, then Nico and the closing', () => {
    const { said } = after(reach7(M73), [
      EDITS7.name,
      'docker inspect lumen-recos-1',
      { answer: ['m73-why', 'same-folder'] },
      { wait: 15_000 },
    ]);
    expect(said.slice(-3)).toEqual([
      'Veo que ya le fijaste el nombre 👌 Nico, ¿hacés lo mismo con el tuyo?',
      PUSH,
      CLOSING,
    ]);
  });

  it('Nico pushes 60 s after the ask as an example; the closing waits for the user’s', () => {
    const late = after(askedName(), [{ wait: 61_000 }]);
    expect(late.said).toEqual([PUSH]);
    const { said } = after(late.play, [{ wait: 30_000 }, EDITS7.name, { wait: 5_000 }]);
    expect(said).toEqual([CLOSING]);
  });

  it('mistakes: another name, COMPOSE_PROJECT_NAME, the name under a service or services:', () => {
    const compose = (edit: (c: string) => string): Action => ({
      edit: ['/srv/lumen/compose.yaml', edit],
    });
    const other = after(askedName(), [compose((c) => `name: tienda\n${c}`)]);
    expect(other.said).toEqual([
      'Con otro nombre, Compose arma otro proyecto. El nuestro es `lumen`.',
    ]);
    const env = after(askedName(), [
      { edit: ['/srv/lumen/.env', (c) => `${c}COMPOSE_PROJECT_NAME=lumen\n`] },
    ]);
    expect(env.said).toEqual([
      'Eso también lo fija, pero escondido en el `.env`. ¿Y en el `compose.yaml`, a la vista de todos?',
    ]);
    for (const [wrong, error] of [
      [
        (c: string) => c.replace('  api:\n', '  api:\n    name: lumen\n'),
        'validating /srv/lumen/compose.yaml: services.api.name false schema',
      ],
      [
        (c: string) => c.replace('services:\n', 'services:\n  name: lumen\n'),
        'services.name must be a mapping',
      ],
    ] as const) {
      const saved = after(askedName(), [compose(wrong)]);
      expect(saved.said).toEqual([
        'Ese archivo así no lo lee Compose. Desde `/srv/lumen`, `docker compose config` te dice qué no entiende, y dónde.',
      ]);
      const seen = after(saved.play, ['docker compose config']);
      expect(seen.play.output).toContain(error);
      expect(seen.said).toEqual([
        'Fijate de qué cuelga esa línea: en YAML, los espacios del principio deciden de quién es.',
      ]);
    }
  });

  it('one opening line; the question is sent on the evidence, with its options (D213)', () => {
    const start = reach7(M73);
    expect(saidSince(start, 0)).not.toContain(QUESTION);
    expect(pending(start)?.asked).toBe(false);
    expect(pending(start)?.disabledText).toBeUndefined();
    const { play, said } = after(start, ['docker inspect lumen-recos-1']);
    expect(said).toEqual([QUESTION]);
    expect(options(play)).toEqual(['same-folder', 'connect', 'same-network', 'api-image']);
    expect(goalOf(dockerChapter, start.state, lumenView(start.ws))).toBe(
      'Averiguá por qué recos quedó metido en el proyecto de prod, y que no vuelva a pasar.',
    );
    expect(after(play, [{ answer: ['m73-why', 'connect'] }]).said).toEqual([
      'Ni sabía que se podía 😅',
      'Mirá sus labels: lo creó Compose.',
    ]);
  });

  it('hints by stage: the labels, then where the name goes', () => {
    const hints = hintsNow(reach7(M73));
    expect(hints[0]).toBe(
      'Las labels de un contenedor dicen de qué proyecto es y desde qué carpeta se levantó, como viste el primer día con la API. Compará las de `lumen-recos-1` con las de `lumen-api`: ¿qué tienen igual y qué distinto?',
    );
    expect(hints[2]).toContain('Respuesta: «Las dos carpetas se llaman igual».');
    expect(hintsNow(askedName())[2]).toBe(
      'La primera línea del archivo: `name: lumen`. Guardá con Ctrl+O y salí con Ctrl+X.',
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
      'Esa es la imagen: dice para qué proyecto se construyó, no desde qué carpeta lo levantaron. Eso lo anota el contenedor: `lumen-recos-1`.';
    const first = after(reach7(M73), ['docker inspect lumen-recos:dev']);
    expect(first.play.output).toContain('"com.docker.compose.project": "lumen"');
    expect(first.play.output).not.toContain('working_dir');
    expect(options(first.play)).toEqual([]);
    expect(first.said).toEqual([IMAGE_LINE]);
    expect(pending(first.play)?.asked).toBe(false);
    const again = after(first.play, ['docker image inspect lumen-recos:dev']);
    expect(options(again.play)).toEqual([]);
    expect(again.said).toEqual([]);
    const container = after(again.play, ['docker inspect lumen-recos-1']);
    expect(options(container.play)).toContain('same-folder');
  });

  it('one reaction in between: the question is not asked twice when it opens (Uri, 2026-12-15)', () => {
    const { play, said } = after(reach7(M73), [
      'docker inspect lumen-recos:dev',
      'docker inspect lumen-recos-1',
    ]);
    expect(options(play)).toContain('same-folder');
    expect(said.filter((l) => l === QUESTION)).toHaveLength(1);
  });

  it('docker image inspect also gets the reaction; the stray by ID opens the question', () => {
    const image = after(reach7(M73), ['docker image inspect lumen-recos:dev']);
    expect(image.said).toHaveLength(1);
    expect(options(image.play)).toEqual([]);
    const id = container(image.play, 'lumen-recos-1')?.id.slice(0, 12) ?? '';
    const byId = playAll(image.play, [`docker inspect ${id}`]);
    expect(options(byId)).toContain('same-folder');
  });

  it('after the evidence, an image inspect says nothing', () => {
    const { said } = after(reach7(M73), [
      'docker inspect lumen-recos-1',
      'docker inspect lumen-recos:dev',
    ]);
    expect(said).toEqual([QUESTION]);
  });

  it('the network inspect alone does not open the question; compose ls does', () => {
    let play = playAll(reach7(M73), ['docker network inspect lumen_default']);
    expect(play.output).toContain('"Name": "lumen-recos-1"');
    expect(options(play)).toEqual([]);
    play = playAll(play, ['docker compose ls']);
    expect(play.output).toContain('/srv/build/lumen/compose.yaml,/srv/lumen/compose.yaml');
    expect(options(play)).toContain('same-folder');
  });

  it('alternative: compose ps from /srv/lumen lists the stray as service recos', () => {
    const play = playAll(reach7(M73), ['docker compose ps']);
    expect(play.output).toMatch(/lumen-recos-1 .* recos /);
    expect(options(play)).toContain('same-folder');
  });

  it('guard 2 starts with the question: from the repo, a Compose command that changes containers', () => {
    const GUARD2 =
      '¡Pará! Mi carpeta todavía es el proyecto `lumen`, como prod: ese comando le pega a prod. Ya le pongo nombre propio y te aviso.';
    const before = after(reach7(M73), ['cd /srv/build/lumen', 'docker compose start']);
    expect(before.play.output).not.toBe(STOPPED);
    const asked = playAll(reach7(M73), ['docker inspect lumen-recos-1']);
    for (const line of ['docker compose restart', 'docker compose up -d', 'docker compose start']) {
      const { play, said } = after(asked, ['cd /srv/build/lumen', line]);
      expect(play.output, line).toBe(STOPPED);
      expect(said, line).toEqual([GUARD2]);
    }
    // Pulled, the repo is project `lumen-dev`: no guard.
    const pushed = playAll(askedName(), [EDITS7.name, { wait: 10_000 }]);
    const { said } = after(pushed, ['cd /srv/build/lumen', 'docker compose up -d']);
    expect(said.at(-1)).toBe(
      '¡Pará! Mi carpeta todavía es el proyecto `lumen`, como prod: ese comando le pega a prod. Primero el `git pull`, que ya le puse nombre propio.',
    );
    const pulled = playAll(pushed, ['cd /srv/build/lumen', 'git pull', 'docker compose ps']);
    expect(pulled.output).not.toBe(STOPPED);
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

  it('guard 11 from the answer on: recos in the file before its turn', () => {
    const { play, said } = after(askedName(), [
      {
        edit: [
          '/srv/lumen/compose.yaml',
          (c) => c.replace('\nvolumes:', '\n  recos:\n    image: lumen-recos:dev\n\nvolumes:'),
        ],
      },
      'docker compose up -d',
    ]);
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual([
      'recos entra con la v2.1, cuando la red esté lista. Sacalo del archivo por ahora.',
    ]);
    // The API does not need it in this file: its deploy leaves the stray alone.
    expect(playAll(play, [DEPLOY7]).output).not.toBe(STOPPED);
  });

  it('network rm runs and Docker refuses; connect is stopped; Compose v1 is not there', () => {
    const rm = after(reach7(M73), ['docker network rm lumen_default']);
    expect(rm.play.output).toMatch(
      /^Error response from daemon: error while removing network: network lumen_default has active endpoints \((name:"lumen-[a-z0-9-]+" id:"[0-9a-f]{12}"(, )?){6}\)\nexit status 1\n$/,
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

describe('M7.4 — La red de prod, con nombre', () => {
  /** Like `after`, without Lucía's heads-up to Caro in «Tickets» (its own test checks it). */
  const after = (play: Play, actions: Action[]): { play: Play; said: string[] } => {
    const since = play.state.transcript.length;
    const next = playAll(play, actions);
    return {
      play: next,
      said: linesSince(next, since).flatMap((l) => (l.to === 'tickets' ? [] : [l.text])),
    };
  };
  const BLOCK = '> networks:\n>   default:\n>     name: lumen';
  const OPENING = `Ahora la red, con nombre fijo. Agregá esto al final del \`compose.yaml\`, al mismo nivel que \`services:\`.\n${BLOCK}`;
  const LINE2 =
    'Pasá prod a la red `lumen` y borrá `lumen_default`. Antes, fijate quién más está enchufado ahí.';
  /** The block in the file, line 2 said and Caro warned: the move. */
  const moving = (paths: Record<string, Action[]> = {}) =>
    playAll(reach7(M74, paths), [EDITS7.network, { wait: 9_000 }]);
  const STRAY_LINE =
    'Ese `lumen-recos-1` es mi recos de prueba: borralo nomás 😅 Mientras siga enchufado, la red no se puede borrar.';
  const A_LINE =
    'Quedó todo frenado y la tienda caída 😬 Compose no pudo borrar `lumen_default`: fijate en el error quién la sigue usando.';
  const B_LINES = [
    'Arrancan y fallan: siguen buscando `lumen_default`. ¿Un contenedor que ya existe puede cambiar de red así nomás?',
    'Mismo error: siguen anotados en `lumen_default`. ¿Cómo le pedís a `up` que los vuelva a crear aunque piense que no cambió nada?',
    'Fijate en `docker compose up --help` qué opción recrea.',
  ];
  const C_LINE =
    'Dice que arrancó, pero la tienda no trae productos 🤔 ¿Desde la API se llega a `db`? Probalo como con recos.';
  const C_WEB_LINE =
    'Dice que arrancó, pero la tienda no trae productos 🤔 ¿Desde `lumen-web` se llega a `api`? Probalo como con recos.';
  const unresolvedLine = (name: string) =>
    `Ahí está: \`${name}\` no resuelve. Este Compose los enchufó a \`lumen\` sin recrearlos y sin sus nombres. ¿Cómo le pedís que los recree a todos?`;
  const D_LINE =
    'Se cortó a la mitad: quedaron contenedores a medio recrear y la tienda caída 😬 Fijate en el error quién sigue en `lumen_default`.';
  const NAMED_LINE =
    'La tienda quedó sin productos 😬 Ese `up` frena solo lo que nombrás y lo que eso necesita: fijate en el error quién quedó en `lumen_default`.';
  const NAMED_DOWN_LINE =
    'Quedó parte de prod frenada 😬 Ese `up` frena solo lo que nombrás y lo que eso necesita: fijate en el error quién quedó en `lumen_default`.';
  const CREATED_LINE =
    'Casi: `lumen-api` quedó creado pero sin arrancar. ¿Qué arranca lo que Compose ya creó?';
  const temporaryLine = (name: string) =>
    `\`${name}\` es la API con un nombre temporal de Compose, y nuestros scripts la buscan como \`lumen-api\`. ¿Cómo hacés que Compose la cree de nuevo?`;
  const NUDGE =
    'Prod ya está en `lumen` 👌 Falta `lumen_default`: fijate qué dice Compose de ella.';
  const START = 'Listo 👌 Sin nombre en el archivo, la red era `<proyecto>_default`.';
  const CLOSING = `${START} Para Compose, cambiar de red es recrear, como con el \`.env\`. Con un \`up -d\` común, esta versión intenta mudarlos sin recrear, y sale mal.`;
  const TRAP_CLOSING = `${START} Tu \`up -d\` era lo lógico: esta versión de Compose intenta mudarlos sin recrearlos, y sale mal. Para Compose, cambiar de red es recrear.`;
  const D_CLOSING = `${START} Recrear era lo correcto: para Compose, cambiar de red es recrear. Solo faltaba sacar antes lo que seguía enchufado.`;
  const WHY_NOW =
    'Recrear todo es un corte, la base incluida: suele ir de noche. Hoy la tienda ya se había caído a la mañana.';
  const STILL_PLUGGED =
    'Todavía tiene contenedores enchufados: fijate cuáles lista. Se borra cuando quede vacía.';
  const WAIT_LINE =
    'Ese error es de `migrations`, que termina y sale: con `--wait` sin nombres pasa siempre. Lo demás quedó bien.';
  const STORE_DOWN = '¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬';
  const WARNING =
    'carries the compose label "default" but does not match the compose file (using "lumen"); it is left untouched';
  const MODE_ERROR =
    'Error response from daemon: failed to set up container networking: could not find a network matching network mode lumen_default: network lumen_default not found';
  const PROD = ['lumen-db', 'lumen-redis', 'lumen-api', 'lumen-worker', 'lumen-web'];

  const net = (play: Play, name: string) => {
    const c = container(play, name);
    return c ? networkStatusOf(world(play), c) : undefined;
  };
  const ids = (play: Play) =>
    Object.fromEntries(PROD.map((name) => [name, container(play, name)?.id]));
  const out = (play: Play) => plain(play.output);
  /** prod's containers whose names start with Compose's temporary prefix. */
  const temporary = (play: Play) =>
    world(play).containers.filter((c) => /^[0-9a-f]{12}_/.test(c.name));
  /** Every prod container created on `lumen`, running with its names there. */
  const createdOnLumen = (play: Play) => {
    for (const name of PROD) {
      expect(net(play, name), name).toMatchObject({
        name: 'lumen',
        mode: 'lumen',
        attached: true,
        named: true,
      });
      expect(net(play, name)?.aliases, name).toContain(name.replace('lumen-', ''));
    }
  };
  /** Each command of `lines` said at most one line (no bursts). */
  const oneLineEach = (play: Play, lines: Action[]): Play => {
    let p = play;
    for (const line of lines) {
      const step = after(p, [line]);
      expect(noWait(step.said).length, String(JSON.stringify(line))).toBeLessThanOrEqual(1);
      p = step.play;
    }
    return p;
  };
  /** The lines Lucía and Nico said (Caro's store-down window aside). */
  const devs = (said: string[]) => said.filter((l) => l !== STORE_DOWN && l !== DB_WAIT);
  /** Lucía's wait line on the first `up` that stops the database (D239), aside. */
  const DB_WAIT = 'La base tarda unos segundos en parar y volver. Caro ya está avisada.';
  const noWait = (said: string[]) => said.filter((l) => l !== DB_WAIT);

  it('the wait, said (D239): the first up that stops the database, once', () => {
    const first = after(moving(), ['docker compose up -d']);
    expect(first.said[0]).toBe(DB_WAIT);
    const again = after(first.play, ['docker compose up -d --force-recreate']);
    expect(again.said).not.toContain(DB_WAIT);
    const read = after(moving(), ['docker network inspect lumen_default']);
    expect(read.said).not.toContain(DB_WAIT);
  });

  it('the trigger: the block to write; line 2 4 s after the save, Caro warned 3 s later', () => {
    const before = playAll(reach7(M73), EXPECTED7[M73]?.slice(0, -1) ?? []);
    let since = before.state.transcript.length;
    const start = playAll(before, ['docker ps']);
    expect(missionId(start)).toBe(M74);
    expect(linesSince(start, since)).toEqual([{ from: 'lucia', text: OPENING, to: 'plataforma' }]);
    expect(file(start, '/srv/lumen/compose.yaml')).not.toMatch(/^networks:$/m);
    expect(goalOf(dockerChapter, start.state, lumenView(start.ws))).toBe(
      'Ponele nombre a la red en el `compose.yaml`, pasá todo prod a `lumen` y borrá `lumen_default`.',
    );
    // Nothing is cut until the file has the block.
    expect(saidSince(playAll(start, [{ wait: 30_000 }]), start.state.transcript.length)).toEqual(
      [],
    );
    since = start.state.transcript.length;
    const asked = playAll(start, [EDITS7.network, { wait: 5_000 }]);
    expect(linesSince(asked, since)).toEqual([{ from: 'lucia', text: LINE2, to: 'plataforma' }]);
    since = asked.state.transcript.length;
    expect(linesSince(playAll(asked, [{ wait: 4_000 }]), since)).toEqual([
      {
        from: 'lucia',
        text: 'Caro, en un rato la tienda se corta medio minuto: es a propósito.',
        to: 'tickets',
      },
      { from: 'caro', text: '¡Dale, gracias por avisar! 👍', to: 'tickets' },
    ]);
  });

  it('an up right after the save: line 2 at once, before the state’s line', () => {
    const { said } = after(reach7(M74), [EDITS7.network, 'docker compose up -d']);
    expect(said).toEqual([LINE2, 'La base tarda unos segundos en parar y volver.', A_LINE]);
  });

  it('the block written before M7.4: the opening’s variant, then line 2', () => {
    const steps = EXPECTED7[M73] ?? [];
    const before = playAll(
      reach7(M73),
      steps.slice(0, -1).map((a) => (a === EDITS7.name ? EDITS7.network : a)),
    );
    const { said } = after(before, ['docker ps', { wait: 5_000 }]);
    expect(said).toEqual(['Ahora la red, con nombre fijo. Veo que ya lo cambiaste 👌', LINE2]);
  });

  it('an up before the block, plain or recreating: it changes no network', () => {
    for (const line of ['docker compose up -d', 'docker compose up -d --force-recreate']) {
      const { play, said } = after(reach7(M74), [line]);
      expect(said, line).toEqual(['¿Ya está el bloque en el archivo?']);
      expect(networks(play)).not.toContain('lumen');
    }
  });

  it('the block in the wrong place: Compose’s error, then the level; the case that changes nothing', () => {
    const FILE =
      'Ese archivo así no lo lee Compose. Desde `/srv/lumen`, `docker compose config` te dice qué no entiende, y dónde.';
    const LEVEL =
      'Fijate de qué cuelga esa línea: en YAML, los espacios del principio deciden de quién es.';
    const at = (indent: string) => (c: string) =>
      `${c.trimEnd()}\n${['networks:', '  default:', '    name: lumen'].map((l) => indent + l).join('\n')}\n`;
    const cases: [(c: string) => string, string][] = [
      [at('  '), "volumes.networks additional properties 'default' not allowed"],
      [at('    '), "volumes.dbdata additional properties 'networks' not allowed"],
      [
        (c) =>
          c.replace('services:\n', 'services:\n  networks:\n    default:\n      name: lumen\n'),
        'services.networks.default false schema',
      ],
      [
        (c) =>
          c.replace('  api:\n', '  api:\n    networks:\n      default:\n        name: lumen\n'),
        "services.api.networks.default additional properties 'name' not allowed",
      ],
      [
        (c) => `${c}\nnetworks:\n  default:\n  name: lumen\n`,
        'networks.name must be a mapping or null',
      ],
      [(c) => `${c}\nnetworks:\ndefault:\n  name: lumen\n`, 'networks must be a mapping'],
    ];
    for (const [edit, error] of cases) {
      const saved = after(reach7(M74), [{ edit: ['/srv/lumen/compose.yaml', edit] }]);
      expect(saved.said, error).toEqual([FILE]);
      const seen = after(saved.play, ['docker compose config']);
      expect(seen.play.output).toContain(error);
      expect(seen.said, error).toEqual([LEVEL]);
      expect(after(seen.play, [{ wait: 30_000 }]).said, error).toEqual([]);
    }
    const valid = after(reach7(M74), [
      {
        edit: [
          '/srv/lumen/compose.yaml',
          (c) => c.replace('  api:\n', '  api:\n    networks:\n      default:\n'),
        ],
      },
    ]);
    expect(valid.said).toEqual([LEVEL]);
  });

  it('another network name: said on save, and its up is guard 10', () => {
    const LINE = 'El archivo le pone `lumen-prod` a la red. La nuestra se va a llamar `lumen`.';
    const saved = after(reach7(M74), [
      {
        edit: [
          '/srv/lumen/compose.yaml',
          (c) => `${c}\nnetworks:\n  default:\n    name: lumen-prod\n`,
        ],
      },
    ]);
    expect(saved.said).toEqual([LINE]);
    const up = after(saved.play, ['docker compose up -d']);
    expect(up.play.output).toBe(STOPPED);
    expect(up.said).toEqual([LINE]);
  });

  it('expected path: who is plugged in, Nico’s stray out, everything recreated on lumen, without hints', () => {
    const start = playAll(moving(), [{ wait: 5_000 }]);
    const before = ids(start);
    // Who is on the old network: prod's five and the stray. Nico waits for the next command.
    let { play, said } = after(start, ['docker network inspect lumen_default']);
    expect(play.output).toContain('"Name": "lumen-recos-1"');
    expect(said).toEqual([]);
    ({ play, said } = after(play, ['docker rm -f lumen-recos-1']));
    expect(said).toEqual([STRAY_LINE]);
    expect(linesSince(play, play.state.transcript.length - 1)[0]?.from).toBe('nico');
    ({ play, said } = after(play, ['docker compose up -d --force-recreate']));
    expect(play.exitCode).toBe(0);
    expect(out(play)).not.toContain('Found orphan containers');
    expect(out(play)).toMatch(/Network lumen_default +Removed/);
    expect(networks(play)).not.toContain('lumen_default');
    // Every container is new, created on `lumen` with its names (act7-net-20, -37).
    for (const name of PROD) expect(container(play, name)?.id, name).not.toBe(before[name]);
    createdOnLumen(play);
    expect(playAll(play, ['docker exec lumen-api getent hosts db']).exitCode).toBe(0);
    // The closing: what a plain `up` would have done; the why of now 3 s later, in «Devs».
    expect(noWait(said)).toEqual([CLOSING]);
    ({ play, said } = after(play, [{ wait: 4_000 }]));
    expect(said).toEqual([WHY_NOW]);
    expect(play.state.transcript.findLast((e) => e.kind === 'message')).toMatchObject({
      from: 'lucia',
      to: 'plataforma',
    });
    // The challenge waits for the next command (D211).
    expect(missionId(play)).toBe(M74);
    play = playAll(play, ['docker ps']);
    expect(completed(play, M74)).toBe(true);
    expect(missionId(play)).toBe(CHALLENGE7);
    expect(play.state.manual).toContain('compose-network-name');
    expect(play.state.hints[M74] ?? 0).toBe(0);
  });

  it('…or 45 s after the closing’s second message', () => {
    let play = playAll(moving(), (EXPECTED7[M74] ?? []).slice(0, -1));
    expect(missionId(play)).toBe(M74);
    play = playAll(play, [{ wait: 46_000 }]);
    expect(missionId(play)).toBe(CHALLENGE7);
  });

  it('Nico’s stray line also comes 15 s after the output that showed it, once', () => {
    const start = moving();
    const shown = playAll(start, ['docker network inspect lumen_default', { wait: 10_000 }]);
    expect(saidSince(shown, start.state.transcript.length)).not.toContain(STRAY_LINE);
    const later = after(shown, [{ wait: 6_000 }]);
    expect(later.said).toContain(STRAY_LINE);
    const again = after(later.play, ['docker network inspect lumen_default', 'docker ps']);
    expect(again.said).not.toContain(STRAY_LINE);
  });

  it('migrations: recreated on d2f6b18 in the recreation, and it runs', () => {
    const play = playAll(moving(), [
      'docker rm -f lumen-recos-1',
      'docker compose up -d --force-recreate',
      { wait: 10_000 },
    ]);
    expect(container(play, 'lumen-migrations')?.image).toBe('lumen-api:d2f6b18');
    expect(net(play, 'lumen-migrations')).toMatchObject({ name: 'lumen', mode: 'lumen' });
    expect(container(play, 'lumen-migrations')?.state).toMatchObject({
      status: 'exited',
      exitCode: 0,
    });
  });

  it('migrations never created in M7.1: created on lumen, and the mission closes', () => {
    const m71 = [
      'ssh prod-01',
      'cd /srv/lumen',
      'docker compose up -d web',
      { answer: ['m71-web', 'down-removed'] },
      EDITS7.tagV2,
      DEPLOY7,
      { wait: 45_000 },
      'docker volume inspect lumen_dbdata',
      { wait: 11_000 },
    ] satisfies Action[];
    const start = moving({ [M71]: m71 });
    expect(container(start, 'lumen-migrations')).toBeUndefined();
    const { play, said } = after(start, [
      'docker rm -f lumen-recos-1',
      'docker compose up -d --force-recreate',
      { wait: 10_000 },
    ]);
    expect(net(play, 'lumen-migrations')?.name).toBe('lumen');
    expect(container(play, 'lumen-migrations')?.state.exitCode).toBe(0);
    expect(devs(said)).toContain(CLOSING);
  });

  it('a stopped stray blocks nothing: --force-recreate is clean; network rm then answers not found', () => {
    let { play, said } = after(moving(), [
      'docker stop lumen-recos-1',
      'docker compose up -d --force-recreate',
    ]);
    expect(out(play)).toContain('Found orphan containers (lumen-recos-1)');
    expect(play.exitCode).toBe(0);
    expect(networks(play)).not.toContain('lumen_default');
    expect(strays(play)).toHaveLength(1);
    expect(noWait(said)).toEqual([CLOSING]);
    ({ play, said } = after(play, [{ wait: 4_000 }, 'docker network rm lumen_default']));
    expect(play.output).toBe(
      'Error response from daemon: network lumen_default not found\nexit status 1\n',
    );
    expect(play.exitCode).toBe(1);
    // Only the why-now line and the challenge's opening (it was the next command).
    expect(said).toHaveLength(4);
    expect(said[0]).toBe(WHY_NOW);
    expect(said[1]?.startsWith('¡Ya llegué! 🙂')).toBe(true);
  });

  it('valid: --force-recreate --wait with the stray gone: the --wait line first, the closing last', () => {
    const { said } = after(moving(), [
      'docker rm -f lumen-recos-1',
      'docker compose up -d --force-recreate --wait',
      { wait: 40_000 },
    ]);
    const wait = said.indexOf(WAIT_LINE);
    expect(wait).toBeGreaterThanOrEqual(0);
    expect(said.indexOf(CLOSING)).toBeGreaterThan(wait);
  });

  it('the trap, stray first then a plain up: state B, B’s three lines, then the recreation', () => {
    const start = playAll(moving(), [{ wait: 5_000 }, 'docker network inspect lumen_default']);
    const before = ids(start);
    let { play, said } = after(start, ['docker rm -f lumen-recos-1', 'docker compose up -d']);
    // act7-net-14/55: the old network removed, the first start fails, everything stopped.
    expect(play.exitCode).toBe(1);
    expect(out(play)).toMatch(/Network lumen_default +Removed/);
    expect(out(play)).toContain(MODE_ERROR);
    expect(networks(play)).not.toContain('lumen_default');
    for (const name of PROD) {
      expect(container(play, name)?.state.status, name).toBe('exited');
      expect(net(play, name), name).toMatchObject({ name: 'lumen', mode: 'lumen_default' });
    }
    expect(ids(play)).toEqual(before);
    expect(noWait(said)).toEqual([STRAY_LINE, B_LINES[0]]);
    // The second time, the same error; the third, from `docker compose start` (any command, D223).
    ({ play, said } = after(play, ['docker compose up -d']));
    expect(out(play)).toContain(MODE_ERROR);
    expect(said).toEqual([B_LINES[1]]);
    ({ play, said } = after(play, ['docker compose start']));
    expect(play.exitCode).toBe(1);
    expect(said).toEqual([B_LINES[2]]);
    ({ play, said } = after(play, ['docker start lumen-db']));
    expect(play.exitCode).toBe(1);
    expect(said).toEqual([]);
    // The way out: no warning (the network is gone), everything recreated (act7-net-27).
    ({ play, said } = after(play, ['docker compose up -d --force-recreate']));
    expect(play.exitCode).toBe(0);
    expect(out(play)).not.toContain(WARNING);
    createdOnLumen(play);
    expect(devs(said)).toEqual([TRAP_CLOSING]);
    ({ said } = after(play, [{ wait: 4_000 }]));
    expect(said).toEqual([WHY_NOW]);
  });

  it('the trap, a plain up first: A, Nico, C, the name that does not resolve, the recreation, the nudge', () => {
    const start = playAll(moving(), [{ wait: 5_000 }]);
    let { play, said } = after(start, ['docker compose up -d']);
    // act7-net-53: the removal fails, everything stopped; migrations recreated on `lumen`.
    expect(play.exitCode).toBe(1);
    expect(out(play)).toContain(
      'error while removing network: network lumen_default has active endpoints (name:"lumen-recos-1"',
    );
    expect(container(play, 'lumen-migrations')?.state.status).toBe('created');
    for (const name of PROD) expect(container(play, name)?.state.status, name).toBe('exited');
    expect(storeUp(world(play))).toBe(false);
    expect(noWait(said)).toEqual([A_LINE]);
    // Nico's line on the next command, not with Lucía's doubt.
    ({ play, said } = after(play, ['docker rm -f lumen-recos-1']));
    expect(said).toEqual([STRAY_LINE]);
    // State C: the warning, everything up without names, exit 0.
    ({ play, said } = after(play, ['docker compose up -d']));
    expect(play.exitCode).toBe(0);
    expect(out(play)).toContain(WARNING);
    for (const name of PROD) {
      expect(net(play, name), name).toMatchObject({ name: 'lumen', attached: true, named: false });
    }
    expect(said).toEqual([]);
    ({ play, said } = after(play, [{ wait: 21_000 }]));
    expect(devs(said)).toEqual([C_LINE]);
    ({ play, said } = after(play, ['docker exec lumen-api getent hosts db']));
    expect(play.exitCode).toBe(2);
    expect(play.output).toBe('');
    expect(devs(said)).toEqual([unresolvedLine('db')]);
    // The recreation: the warning, everything on `lumen`; the old network stays, empty.
    ({ play, said } = after(play, ['docker compose up -d --force-recreate']));
    expect(out(play)).toContain(WARNING);
    createdOnLumen(play);
    expect(networks(play)).toContain('lumen_default');
    expect(devs(said)).toEqual([]);
    ({ play, said } = after(play, [{ wait: 31_000 }]));
    expect(devs(said)).toEqual([NUDGE]);
    ({ play, said } = after(play, ['docker network rm lumen_default']));
    expect(play.output).toBe('lumen_default\n');
    expect(devs(said)).toEqual([TRAP_CLOSING]);
  });

  it('Caro waits out the announced cut, then writes on the trap path (after Lucía’s line)', () => {
    const first = after(moving(), ['docker compose up -d', { wait: 45_000 }]);
    // Nico's stray line 15 s after the error that listed it; no store-down within the minute.
    expect(noWait(first.said)).toEqual([A_LINE, STRAY_LINE]);
    const since = first.play.state.transcript.length;
    const later = playAll(first.play, [{ wait: 50_000 }]);
    // Caro's line is Act 2's store-down one, in «Tickets».
    expect(linesSince(later, since)).toContainEqual({
      from: 'caro',
      text: STORE_DOWN,
      to: 'tickets',
    });
  });

  it('state C seen in the Browser: C’s line at once, before the 20 s', () => {
    const play = playAll(moving(), [
      'docker compose up -d',
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
    ]);
    const seen = after(play, [{ browse: ['/', '/api/products'] }]);
    expect(devs(seen.said)).toEqual([C_LINE]);
    expect(devs(after(seen.play, [{ wait: 25_000 }]).said)).not.toContain(C_LINE);
  });

  it('alternative: --force-recreate with the stray still attached after A, then the stray, then the network', () => {
    let { play, said } = after(moving(), [
      'docker compose up -d',
      'docker compose up -d --force-recreate',
    ]);
    // No removal is attempted any more: everything recreated on `lumen`, exit 0.
    expect(play.exitCode).toBe(0);
    createdOnLumen(play);
    expect(net(play, 'lumen-recos-1')).toMatchObject({ name: 'lumen_default', attached: true });
    expect(devs(said)).toEqual([A_LINE, STRAY_LINE]);
    ({ play, said } = after(play, ['docker network rm lumen_default']));
    expect(play.output).toMatch(/has active endpoints \(name:"lumen-recos-1" id:"[0-9a-f]{12}"\)/);
    expect(devs(said)).toEqual([]);
    const done = after(play, ['docker rm -f lumen-recos-1', 'docker network rm lumen_default']);
    expect(devs(done.said)).toEqual([TRAP_CLOSING]);
  });

  it('docker compose start after state A, the stray gone: C’s line, as after a second up', () => {
    const { play, said } = after(moving(), [
      'docker compose up -d',
      'docker rm -f lumen-recos-1',
      'docker compose start',
      { wait: 21_000 },
    ]);
    expect(net(play, 'lumen-api')).toMatchObject({ attached: true, named: false });
    expect(devs(said)).toEqual([A_LINE, STRAY_LINE, C_LINE]);
  });

  it('the logs’ ENOTFOUND in state C gives the follow-up with that name, before C’s line', () => {
    const { said } = after(moving(), [
      'docker compose up -d',
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
      { wait: 6_000 },
      'docker logs lumen-api --tail 5',
      { wait: 30_000 },
    ]);
    // C's line is moot once the name was seen failing; the fallback answers the silence after it.
    expect(devs(said)).toEqual([
      A_LINE,
      STRAY_LINE,
      unresolvedLine('db'),
      'Todavía hay contenedores de prod que no quedaron bien en `lumen`: `lumen-redis`, `lumen-db`, `lumen-web`, `lumen-worker`, `lumen-api`. ¿Qué red tienen anotada en `docker inspect`?',
    ]);
  });

  it('--force-recreate with the stray: state D, then the stray out, the recreation, created not started', () => {
    const start = playAll(moving(), [{ wait: 5_000 }]);
    const oldApi = container(start, 'lumen-api')?.id.slice(0, 12);
    let { play, said } = after(start, ['docker compose up -d --force-recreate']);
    // act7-net-45/46: exit 1, half recreated, the API's replacement under a temporary name.
    expect(play.exitCode).toBe(1);
    expect(out(play)).toContain('has active endpoints (name:"lumen-recos-1"');
    expect(temporary(play).map((c) => c.name)).toEqual([`${oldApi}_lumen-api`]);
    expect(container(play, `${oldApi}_lumen-api`)?.state.status).toBe('created');
    for (const name of ['lumen-db', 'lumen-redis', 'lumen-worker', 'lumen-migrations']) {
      expect(container(play, name)?.state.status, name).toBe('created');
    }
    expect(container(play, 'lumen-web')?.state.status).toBe('exited');
    expect(noWait(said)).toEqual([D_LINE]);
    ({ play, said } = after(play, ['docker rm -f lumen-recos-1']));
    expect(said).toEqual([STRAY_LINE]);
    // act7-net-47/48: exit 0, but the new `lumen-api` left Created.
    ({ play, said } = after(play, ['docker compose up -d --force-recreate']));
    expect(play.exitCode).toBe(0);
    expect(out(play)).toContain(WARNING);
    expect(container(play, 'lumen-api')?.state.status).toBe('created');
    expect(temporary(play)).toEqual([]);
    expect(devs(said)).toEqual([CREATED_LINE]);
    // A plain up starts it (act7-net-49/50); then the old network is left.
    ({ play, said } = after(play, ['docker compose up -d']));
    createdOnLumen(play);
    expect(devs(said)).toEqual([]);
    ({ play, said } = after(play, [{ wait: 31_000 }]));
    expect(devs(said)).toEqual([NUDGE]);
    ({ play, said } = after(play, ['docker network rm lumen_default']));
    expect(play.output).toBe('lumen_default\n');
    expect(devs(said)).toEqual([D_CLOSING]);
    ({ said } = after(play, [{ wait: 4_000 }]));
    expect(said).toEqual([WHY_NOW]);
  });

  it('after D, a plain up: the temporary name (not C), docker start of it, then the recreation', () => {
    const start = moving();
    const oldApi = container(start, 'lumen-api')?.id.slice(0, 12);
    const tmp = `${oldApi}_lumen-api`;
    let { play, said } = after(start, [
      'docker compose up -d --force-recreate',
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
    ]);
    // act7-net-61/62: the old API removed, the rest started (the old web without names).
    expect(play.exitCode).toBe(0);
    expect(container(play, 'lumen-api')).toBeUndefined();
    expect(container(play, tmp)?.state.status).toBe('created');
    expect(net(play, 'lumen-web')).toMatchObject({ attached: true, named: false });
    expect(devs(said)).toEqual([D_LINE, STRAY_LINE]);
    ({ play, said } = after(play, [{ wait: 11_000 }]));
    expect(devs(said)).toEqual([temporaryLine(tmp)]);
    // Running under the temporary name: still not done, and nothing more is said (C is skipped).
    ({ play, said } = after(play, [`docker start ${tmp}`, { wait: 45_000 }]));
    expect(container(play, tmp)?.state.status).toBe('running');
    expect(devs(said)).toEqual([]);
    expect(missionId(play)).toBe(M74);
    // The recreation gives the usual names back, the web included (act7-net-82…84).
    ({ play, said } = after(play, ['docker compose up -d --force-recreate']));
    expect(temporary(play)).toEqual([]);
    createdOnLumen(play);
    expect(devs(said)).toEqual([]);
    const done = after(play, ['docker network rm lumen_default']);
    expect(devs(done.said)).toEqual([D_CLOSING]);
  });

  it('after D, the temporary API removed by hand: the API back, the web still without names', () => {
    const start = moving();
    const tmp = `${container(start, 'lumen-api')?.id.slice(0, 12)}_lumen-api`;
    let play = playAll(start, [
      'docker compose up -d --force-recreate',
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
      { wait: 11_000 },
    ]);
    let said: string[];
    ({ play, said } = after(play, [`docker rm -f ${tmp}`, 'docker compose up -d']));
    // act7-net-79…81: `lumen-api` created and started under its name.
    expect(container(play, 'lumen-api')?.state.status).toBe('running');
    expect(net(play, 'lumen-api')).toMatchObject({ mode: 'lumen', named: true });
    expect(net(play, 'lumen-web')).toMatchObject({ named: false, mode: 'lumen_default' });
    expect(devs(said)).toEqual([]);
    // C's web variant, then the fallback, which names the web.
    ({ play, said } = after(play, [{ wait: 21_000 }]));
    expect(devs(said)).toEqual([C_WEB_LINE]);
    ({ play, said } = after(play, [{ wait: 21_000 }]));
    expect(devs(said)).toEqual([
      'Todavía hay contenedores de prod que no quedaron bien en `lumen`: `lumen-web`. ¿Qué red tienen anotada en `docker inspect`?',
    ]);
    expect(missionId(play)).toBe(M74);
  });

  it('the usual deploy, up -d --wait api worker: its plan stopped, the web on the old network', () => {
    let { play, said } = after(moving(), ['docker compose up -d --wait api worker']);
    // act7-net-60: exit 1 before any wait; the error lists the web (and the stray).
    expect(play.exitCode).toBe(1);
    expect(out(play)).toContain('name:"lumen-web"');
    for (const name of ['lumen-api', 'lumen-worker', 'lumen-db', 'lumen-redis']) {
      expect(container(play, name)?.state.status, name).toBe('exited');
    }
    expect(net(play, 'lumen-web')).toMatchObject({ name: 'lumen_default', attached: true });
    expect(net(play, 'lumen-migrations')?.name).toBe('lumen_default');
    expect(noWait(said)).toEqual([NAMED_LINE]);
    // The next plain up is state C: the web and migrations recreated with their names, the rest not.
    ({ play, said } = after(play, ['docker rm -f lumen-recos-1', 'docker compose up -d']));
    expect(out(play)).toMatch(/Container lumen-web +Recreated/);
    expect(net(play, 'lumen-web')).toMatchObject({ name: 'lumen', named: true });
    expect(net(play, 'lumen-api')).toMatchObject({ name: 'lumen', named: false });
    expect(devs(said)).toEqual([STRAY_LINE]);
    ({ said } = after(play, [{ wait: 21_000 }]));
    expect(devs(said)).toEqual([C_LINE]);
  });

  it('the web cut from the API: nginx answers 502 and logs that api does not resolve (act7-nginx-03)', () => {
    const { play } = after(moving(), [
      'docker compose up -d --wait api worker',
      { wait: 11_000 },
      { product: 1042 },
      'docker logs lumen-web 2>&1 | grep "GET /api" -B1 | tail -2',
    ]);
    const [error = '', access = ''] = out(play).trim().split('\n');
    expect(error).toMatch(
      /^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d \[error\] (\d+)#\1: \*\d+ api could not be resolved \(3: Host not found\), client: [\d.]+, server: , request: "GET \/api\/[^"]+ HTTP\/1\.1", host: "[^"]+"$/,
    );
    expect(access).toMatch(/"GET \/api\/[^"]+ HTTP\/1\.1" 502 157 /);
  });

  it('a named up that stops the web: «Quedó parte de prod frenada»', () => {
    const { play, said } = after(moving(), ['docker compose up -d web']);
    expect(play.exitCode).toBe(1);
    expect(container(play, 'lumen-web')?.state.status).toBe('exited');
    expect(noWait(said)).toEqual([NAMED_DOWN_LINE]);
  });

  it('network rm before the move lists prod and the stray: Lucía’s line, then Nico’s', () => {
    const { play, said } = after(moving(), ['docker network rm lumen_default']);
    expect(play.exitCode).toBe(1);
    expect(said).toEqual([STILL_PLUGGED]);
    expect(after(play, ['docker ps']).said).toEqual([STRAY_LINE]);
  });

  it('guard 1: down from /srv/lumen, then its M7.4 variant while prod is stopped', () => {
    const before = after(moving(), ['docker compose down']);
    expect(before.play.output).toBe(STOPPED);
    expect(before.said.at(-1)).toBe('Justo eso fue lo de hoy 😅');
    const stopped = playAll(moving(), ['docker compose up -d']);
    const { play, said } = after(stopped, ['docker compose down']);
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual([
      'Ya está todo frenado; `down` además borra los contenedores. No hace falta: alcanza con que `up` los cree de nuevo. ¿Tiene una opción para eso?',
    ]);
    expect(strays(play)).toHaveLength(1);
  });

  it('guard 4: network create, connect, the stray’s connect and prune, with M7.4’s texts (Nico)', () => {
    const create = after(moving(), ['docker network create lumen']);
    expect(create.play.output).toBe(STOPPED);
    expect(create.said).toEqual([
      'No hace falta crearla: Compose la crea en el próximo `up`, con el nombre del archivo.',
    ]);
    const connect = after(moving(), ['docker network connect lumen_default lumen-web']);
    expect(connect.play.output).toBe(STOPPED);
    expect(connect.said).toEqual([
      'Eso enchufa a mano y Compose no se entera. El cambio de red tiene que salir de cómo los crea Compose.',
    ]);
    const stray = after(moving(), ['docker network disconnect lumen_default lumen-recos-1']);
    expect(stray.play.output).toBe(STOPPED);
    expect(stray.said).toEqual(['Es mi recos de prueba: borralo nomás.']);
    const prune = after(moving(), ['docker network prune -f']);
    expect(prune.play.output).toBe(STOPPED);
    expect(prune.said).toEqual([
      'Prune borra toda red que no use nadie. Borrala por su nombre: así sabés qué se va.',
    ]);
    const last = prune.play.state.transcript.filter((e) => e.kind === 'message').at(-1);
    expect(last).toMatchObject({ from: 'nico' });
  });

  it('guard 7: from /srv/lumen while the stray exists, the M7.4 variant', () => {
    const { play, said } = after(moving(), ['docker compose up -d --remove-orphans']);
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual([
      '¡Pará! Hoy el único «huérfano» es mi recos, pero esa opción borra lo del otro sin preguntar. Sacalo por su nombre, así sabés qué se va.',
    ]);
    const repo = after(moving(), ['cd /srv/build/lumen', 'docker compose up -d --remove-orphans']);
    expect(repo.said[0]?.startsWith('¡Pará! Con dos carpetas en el mismo proyecto')).toBe(true);
  });

  it('after the pull, down from the repo removes nothing, and Nico says why', () => {
    const { play, said } = after(moving(), [
      'cd /srv/build/lumen',
      'git pull',
      'docker compose down',
    ]);
    expect(play.output).toBe('');
    expect(play.exitCode).toBe(0);
    expect(strays(play)).toHaveLength(1);
    expect(said).toContain(
      'Ah, mi carpeta ahora es `lumen-dev`, y el contenedor viejo dice `lumen`: para ese proyecto no existe. Sacalo por su nombre.',
    );
    const v = after(play, ['docker compose down -v']);
    expect(v.play.output).toBe(STOPPED);
    expect(v.said).toEqual(['`-v` en prod, no.']);
  });

  it('no bursts: one line per command on the trap paths, Nico’s apart from Lucía’s', () => {
    const start = playAll(moving(), [{ wait: 5_000 }]);
    oneLineEach(start, [
      'docker compose up -d',
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
      { wait: 21_000 },
      'docker exec lumen-api getent hosts db',
      'docker compose up -d --force-recreate',
      { wait: 31_000 },
      'docker network rm lumen_default',
    ]);
    oneLineEach(moving(), [
      'docker compose up -d --force-recreate',
      'docker rm -f lumen-recos-1',
      'docker compose up -d',
      { wait: 11_000 },
      'docker compose up -d --force-recreate',
    ]);
  });

  it('hints by stage: the block, then one ladder for the whole move', () => {
    expect(hintsNow(reach7(M74))[2]).toBe(
      'Al final del archivo: `networks:` sin espacios adelante, `default:` con dos y `name: lumen` con cuatro. Si `docker compose config` no se queja, quedó.',
    );
    expect(hintsNow(moving())).toEqual([
      'Antes de tocar nada, mirá quién está enchufado a `lumen_default`. Y pensá: a un contenedor que ya existe, ¿le alcanza un `up` para cambiar de red, o hay que crearlo de nuevo?',
      '`docker network inspect lumen_default` te dice quién la usa, y lo de Nico sobra. Después, `up -d` con la opción que recrea aunque nada haya cambiado: está en el Manual, en «Qué hace `docker compose up -d`».',
      '`docker rm -f lumen-recos-1` y, desde `/srv/lumen`, `docker compose up -d --force-recreate`: recrea todos en `lumen`. Si algo queda `Created`, otro `docker compose up -d` lo arranca. Si `lumen_default` sigue ahí, `docker network rm lumen_default`.',
    ]);
  });

  it('the Manual entry separates the general rule from this Compose’s behaviour', () => {
    const entry = MANUAL.find((e) => e.id === 'compose-network-name');
    expect(entry?.title).toBe('La red del proyecto, con nombre propio');
    expect(entry?.body).toContain('**Cambiar de red es recrear.**');
    expect(entry?.body).toContain('Es un comportamiento de esta versión de Compose');
  });
});

describe('Act 7 challenge — Recos, ahora sí', () => {
  const CLOSING =
    'Ahora sí 👌 v2.1 con recomendaciones, prod en su red, y cada proyecto en lo suyo.';
  const CLOSING_NO_DEPENDS =
    'Ahora sí 👌 Ojo: la API no dice que necesita a recos. Si un día falta, el deploy del runbook no lo va a levantar.';
  const WAIT_LINE =
    'Ese error es de `migrations`, que termina y sale: con `--wait` sin nombres pasa siempre. Lo demás quedó bien.';
  const NUDGE = 'recos ya está. ¿Y la API, en qué versión quedó?';
  const SEEN = '¡Ya se ven! 🎉';
  const NEEDS = '¿Compose sabe que la API necesita a recos?';
  const NICO_ASKS =
    'Una duda: si levanto mi compose de prueba ahora, con `name: lumen-dev`, ¿le habla a la API de prod?';
  const COMPOSE = '/srv/lumen/compose.yaml';

  const net = (play: Play, name: string) => {
    const c = container(play, name);
    return c ? networkStatusOf(world(play), c) : undefined;
  };
  /** The canonical compose edit, then changed: a likely mistake. */
  const recosBut = (change: (c: string) => string): Action[] => [
    EDITS7.recos,
    { edit: [COMPOSE, change] },
  ];
  const WITHOUT_DEPENDS = (c: string) =>
    c.replace('      - redis\n      - recos\n', '      - redis\n');
  /** At the challenge with these edits made and the runbook's deploy done. */
  const deployed = (edits: Action[] = [EDITS7.recos]) =>
    playAll(reach7(CHALLENGE7), [EDITS7.tagV21, ...edits, DEPLOY7]);
  /** The API healthy again (~34 s). */
  const HEALTHY: Action = { wait: 40_000 };
  const DONE: Action[] = [
    { product: 1042 },
    { wait: 5_000 },
    { answer: ['ch7-nico', 'own-network'] },
  ];

  it('the trigger: the task and Nico’s block, no list of changes; the files are the user’s', () => {
    const before = playAll(reach7(M74), (EXPECTED7[M74] ?? []).slice(0, -1));
    const since = before.state.transcript.length;
    const start = playAll(before, ['docker ps']);
    expect(missionId(start)).toBe(CHALLENGE7);
    expect(linesSince(start, since)).toEqual([
      {
        from: 'lucia',
        text: '¡Ya llegué! 🙂 Hoy sale la v2.1, `7b3e5a0`, con recos adentro de prod. Nico, ¿nos pasás tu servicio?',
        to: 'plataforma',
      },
      {
        from: 'nico',
        text: 'Lo armé para el de ustedes, con la imagen de mi prueba 👇\n>   recos:\n>     image: lumen-recos:dev\n>     container_name: lumen-recos\n>     environment:\n>       API_URL: http://api:3000\n>     restart: unless-stopped',
        to: 'plataforma',
      },
      {
        from: 'lucia',
        text: 'Sumalo a nuestro compose como un servicio más de prod, deployá la v2.1 y fijate en la tienda que salgan las recomendaciones.',
        to: 'plataforma',
      },
    ]);
    expect(goalOf(dockerChapter, start.state, lumenView(start.ws))).toBe(
      'Sumá recos al `compose.yaml` de prod, deployá la v2.1 y fijate en la tienda que se vean las recomendaciones.',
    );
    expect(file(start, COMPOSE)).toContain('RECOS_URL: http://localhost:4000\n');
    expect(file(start, '/srv/lumen/.env')).toMatch(/^API_TAG=d2f6b18$/m);
  });

  it('expected path, without hints: four edits, the runbook’s deploy, the store, Nico', () => {
    const start = reach7(CHALLENGE7);
    const db = container(start, 'lumen-db')?.id;
    const { play, said } = after(start, EXPECTED7[CHALLENGE7] ?? []);
    expect(completed(play, CHALLENGE7)).toBe(true);
    expect(play.state.hints[CHALLENGE7] ?? 0).toBe(0);
    expect(net(play, 'lumen-recos')?.name).toBe('lumen');
    expect(container(play, 'lumen-api')?.image).toBe('lumen-api:7b3e5a0');
    expect(container(play, 'lumen-worker')?.image).toBe('lumen-api:7b3e5a0');
    // No cut of the database.
    expect(container(play, 'lumen-db')?.id).toBe(db);
    expect(networks(play)).not.toContain('lumen_default');
    expect(strays(play)).toHaveLength(0);
    expect(said).toEqual([
      SEEN,
      NICO_ASKS,
      'Ah, claro: en mi proyecto no hay ninguna `api` 😅',
      'Eso. Tu archivo no nombra red, así que Compose le crea `lumen-dev_default`. A la nuestra entraría solo si declarara una red llamada `lumen`.',
      CLOSING,
      'Ya anoté lo de hoy en la wiki: deployar sin `down`, y un `name:` propio en cada `compose.yaml`. Mirala si querés.',
    ]);
    const where = (text: string) => linesSince(play, 0).findLast((l) => l.text === text)?.to;
    expect(where(SEEN)).toBe('tickets');
    expect(where(NICO_ASKS)).toBe('plataforma');
    expect(where(CLOSING)).toBe('plataforma');
  });

  it('valid: a plain up -d also recreates migrations on 7b3e5a0; with --wait, its line', () => {
    const edited = playAll(reach7(CHALLENGE7), [EDITS7.tagV21, EDITS7.recos]);
    const play = playAll(edited, ['docker compose up -d', { wait: 40_000 }]);
    expect(container(play, 'lumen-migrations')?.image).toBe('lumen-api:7b3e5a0');
    expect(net(play, 'lumen-recos')?.name).toBe('lumen');
    const waited = after(edited, ['docker compose up -d --wait', { wait: 40_000 }]);
    expect(waited.said).toContain(WAIT_LINE);
    expect(completed(playAll(waited.play, DONE), CHALLENGE7)).toBe(true);
  });

  it('valid: RECOS_URL by the container’s name', () => {
    const play = playAll(
      deployed(recosBut((c) => c.replace('http://recos:4000', 'http://lumen-recos:4000'))),
      [HEALTHY, ...DONE],
    );
    expect(completed(play, CHALLENGE7)).toBe(true);
  });

  it('partial: up -d recos leaves the API on d2f6b18; Lucía asks about it after 60 s', () => {
    const { play, said } = after(reach7(CHALLENGE7), [
      EDITS7.tagV21,
      EDITS7.recos,
      'docker compose up -d recos',
      { wait: 50_000 },
    ]);
    expect(container(play, 'lumen-api')?.image).toBe('lumen-api:d2f6b18');
    expect(said).toEqual([]);
    expect(after(play, [{ wait: 12_000 }]).said).toEqual([NUDGE]);
  });

  it('--no-recreate: Lucía says there is no v2.1, and the nudge does not repeat it', () => {
    const { said } = after(reach7(CHALLENGE7), [
      EDITS7.tagV21,
      EDITS7.recos,
      'docker compose up -d --no-recreate',
      { wait: 70_000 },
    ]);
    expect(said).toEqual([
      'Con `--no-recreate`, la API sigue en la versión vieja: así no hay v2.1.',
    ]);
  });

  it('the stray only stopped in M7.4: the deploy adopts it and recreates it as lumen-recos', () => {
    const m74 = [
      EDITS7.network,
      { wait: 9_000 },
      'docker stop lumen-recos-1',
      'docker compose up -d --force-recreate',
      { wait: 4_000 },
      'docker ps',
    ] satisfies Action[];
    const start = reach7(CHALLENGE7, { [M74]: m74 });
    expect(strays(start)).toHaveLength(1);
    const play = playAll(start, [EDITS7.tagV21, EDITS7.recos, DEPLOY7]);
    expect(play.output).toMatch(/Container lumen-recos-1 +Recreate/);
    const ready = playAll(play, [{ wait: 40_000 }]);
    expect(strays(ready)).toHaveLength(0);
    expect(net(ready, 'lumen-recos')?.name).toBe('lumen');
    expect(completed(playAll(ready, DONE), CHALLENGE7)).toBe(true);
  });

  it('the block in the wrong place: Compose’s error, then the level', () => {
    const block =
      '  recos:\n    image: lumen-recos:7b3e5a0\n    container_name: lumen-recos\n    environment:\n      API_URL: http://api:3000\n    restart: unless-stopped\n';
    const margin = block.replace(/^ {2}/gm, '');
    const cases: [(c: string) => string, string][] = [
      [(c) => `${c}${block}`, 'networks.recos additional properties'],
      [
        (c) => c.replace('  dbdata:\n\n', `  dbdata:\n${block}\n`),
        'volumes.recos additional properties',
      ],
      [(c) => `${c}\n${margin}`, " additional properties 'recos' not allowed"],
    ];
    for (const [edit, error] of cases) {
      const saved = after(reach7(CHALLENGE7), [{ edit: [COMPOSE, edit] }]);
      expect(saved.said, error).toHaveLength(1);
      expect(saved.said[0]).toContain('Ese archivo así no lo lee Compose.');
      const seen = after(saved.play, ['docker compose config']);
      expect(seen.play.output).toContain(error);
      expect(seen.said, error).toEqual([
        'Fijate de qué cuelga esa línea: en YAML, los espacios del principio deciden de quién es.',
      ]);
    }
  });

  it('an undefined service and a duplicate key: Compose’s own text is enough', () => {
    const cases: [(c: string) => string, string][] = [
      [
        (c) =>
          c.replace('      - db\n      - redis\n', '      - db\n      - redis\n      - recos\n'),
        'service "api" depends on undefined service "recos": invalid compose project',
      ],
      [
        (c) =>
          c.replace(
            '      RECOS_URL: http://localhost:4000\n',
            '      RECOS_URL: http://localhost:4000\n      RECOS_URL: http://recos:4000\n',
          ),
        'mapping key "RECOS_URL" already defined at line',
      ],
    ];
    for (const [edit, error] of cases) {
      const saved = after(reach7(CHALLENGE7), [{ edit: [COMPOSE, edit] }]);
      expect(saved.said, error).toHaveLength(1);
      const seen = after(saved.play, ['docker compose config']);
      expect(seen.play.output).toContain(error);
      expect(seen.said, error).toEqual([]);
    }
  });

  it('wrong service: the URL or the dependency in the worker', () => {
    const { said } = after(reach7(CHALLENGE7), [
      {
        edit: [
          COMPOSE,
          (c) =>
            c.replace('      SMTP_HOST:', '      RECOS_URL: http://recos:4000\n      SMTP_HOST:'),
        ],
      },
    ]);
    expect(said).toEqual(['Eso quedó en `worker`. ¿Es el que tenía que cambiar?']);
  });

  it('Nico’s test image left in: it works, and the mission waits for today’s', () => {
    const { play, said } = after(reach7(CHALLENGE7), [
      EDITS7.tagV21,
      ...recosBut((c) => c.replace('lumen-recos:7b3e5a0', 'lumen-recos:dev')),
      DEPLOY7,
      { wait: 15_000 },
      { product: 1042 },
      { wait: 10_000 },
    ]);
    expect(said).toEqual(['Esa es la de prueba de Nico. ¿Qué commit sale hoy?', SEEN]);
    const fixed = playAll(play, [
      { edit: [COMPOSE, (c) => c.replace('lumen-recos:dev', 'lumen-recos:7b3e5a0')] },
      DEPLOY7,
      { product: 1042 },
      { wait: 5_000 },
    ]);
    expect(options(fixed)).toContain('own-network');
  });

  it('no `- recos` with the named deploy: 10 s later Lucía asks; up -d recos gets out', () => {
    const play = deployed(recosBut(WITHOUT_DEPENDS));
    expect(container(play, 'lumen-recos')).toBeUndefined();
    const { play: later, said } = after(play, [{ wait: 60_000 }]);
    expect(said).toEqual([NEEDS, 'Ya carga, pero cuando entrás a un producto sale un error 😬']);
    const failed = playAll(later, [{ product: 1042 }, 'docker logs lumen-api --tail 5']);
    expect(plain(failed.output)).toContain('[RecosClient] getaddrinfo ENOTFOUND recos');
    expect(plain(failed.output)).toMatch(/GET \/products\/1042 500 \d+ms/);
    const out = after(later, ['docker compose up -d recos', ...DONE]);
    expect(completed(out.play, CHALLENGE7)).toBe(true);
    expect(out.said).toContain(CLOSING_NO_DEPENDS);
    expect(out.said).not.toContain(CLOSING);
  });

  it('no `- recos` with a plain up: nothing said until the closing', () => {
    const { play, said } = after(reach7(CHALLENGE7), [
      EDITS7.tagV21,
      ...recosBut(WITHOUT_DEPENDS),
      'docker compose up -d',
      { wait: 40_000 },
      ...DONE,
    ]);
    expect(completed(play, CHALLENGE7)).toBe(true);
    expect(said).not.toContain(NEEDS);
    expect(said).toContain(CLOSING_NO_DEPENDS);
  });

  it('the block itself missing: the same question', () => {
    const { said } = after(reach7(CHALLENGE7), [EDITS7.tagV21, DEPLOY7, { wait: 12_000 }]);
    expect(said).toEqual([NEEDS]);
  });

  it('RECOS_URL still localhost, on an IP, or on the wrong port', () => {
    const url = (value: string) =>
      recosBut((c) => c.replace('RECOS_URL: http://recos:4000', `RECOS_URL: ${value}`));
    const local = after(deployed(url('http://localhost:4000')), [{ wait: 12_000 }]);
    expect(local.said).toEqual(['¿Quién es `localhost` para la API?']);
    const port = after(deployed(url('http://recos')), [{ wait: 12_000 }]);
    expect(port.said).toEqual([
      'Los productos fallan. ¿A qué dirección fue la API? Está en su log.',
    ]);
    const ip = container(deployed(), 'lumen-recos')?.ipAddress ?? '';
    const byIp = after(deployed(url(`http://${ip}:4000`)), [
      { wait: 12_000 },
      { product: 1042 },
      { wait: 10_000 },
    ]);
    expect(byIp.said).toEqual([
      'Anda… hasta que recos se recree y le toque otra IP. ¿Y por el nombre?',
      SEEN,
    ]);
    expect(pending(byIp.play)?.asked).toBe(false);
  });

  it('tags: the v1 on save, one with no image on the up (recos’s too)', () => {
    const tag = (value: string): Action => ({
      edit: ['/srv/lumen/.env', (c) => c.replace(/^API_TAG=.*$/m, value)],
    });
    for (const value of ['', 'API_TAG=latest', 'API_TAG=4f2a91c']) {
      expect(after(reach7(CHALLENGE7), [tag(value)]).said, value).toEqual([
        'Así sale la v1. ¿Qué commit sale hoy?',
      ]);
    }
    const none = after(reach7(CHALLENGE7), [
      EDITS7.tagV21,
      ...recosBut((c) => c.replace('lumen-recos:7b3e5a0', 'lumen-recos:v2.1')),
      DEPLOY7,
    ]);
    expect(none.play.exitCode).toBe(1);
    expect(none.said).toEqual(['¿Existe esa imagen? Fijate en `docker images`.']);
  });

  it('deployed with an override: the mission waits for .env', () => {
    const { play, said } = after(reach7(CHALLENGE7), [
      EDITS7.recos,
      `API_TAG=7b3e5a0 ${DEPLOY7}`,
      HEALTHY,
      { product: 1042 },
      { wait: 10_000 },
    ]);
    expect(said).toEqual(['Anda 👌 Pero si mañana alguien hace `up -d`, ¿qué levanta?', SEEN]);
    expect(after(play, [EDITS7.tagV21, { wait: 1_000 }]).said).toEqual([NICO_ASKS]);
  });

  it('container_name lost: recos runs as lumen-recos-1', () => {
    const { said } = after(
      deployed(recosBut((c) => c.replace('    container_name: lumen-recos\n', ''))),
      [],
    );
    expect(said).toEqual([]);
    const play = deployed(recosBut((c) => c.replace('    container_name: lumen-recos\n', '')));
    expect(saidSince(play, 0)).toContain(
      'Quedó como `lumen-recos-1`, no como `lumen-recos`. ¿Qué línea del bloque de Nico falta?',
    );
  });

  it('saved and not applied; then nobody looked at the store', () => {
    const saved = after(reach7(CHALLENGE7), [
      EDITS7.tagV21,
      ...recosBut(WITHOUT_DEPENDS),
      { wait: 31_000 },
    ]);
    expect(saved.said).toEqual(['El archivo ya lo dice. ¿Y el contenedor?']);
    const { said } = after(deployed(), [HEALTHY, { wait: 61_000 }]);
    expect(said).toEqual(['La v2.1 ya corre. ¿Y en la tienda, se ven?']);
  });

  it('Nico’s question: 4 s after Caro’s line, options at once; each wrong one leaves a doubt and it stays open (D243)', () => {
    const seen = playAll(deployed(), [HEALTHY, { product: 1042 }]);
    expect(pending(seen)?.asked).toBe(false);
    const play = playAll(seen, [{ wait: 5_000 }]);
    expect(options(play)).toEqual(['own-network', 'everywhere', 'joins', 'one-project']);
    expect(hintsNow(play)).toEqual([
      'Los nombres se resuelven adentro de cada red, y su archivo no nombra ninguna. Respuesta: «No, `api` no existe en su red».',
    ]);
    const replies: Record<string, string> = {
      everywhere:
        '¿Docker resuelve nombres en todo el server, o adentro de cada red? ¿En qué red va a quedar tu recos?',
      joins:
        'Que una red exista no engancha a nadie. ¿Qué red le arma Compose a un proyecto cuyo archivo no nombra ninguna?',
      'one-project':
        'Podés levantar todos los proyectos que quieras en un server. Entonces, ¿qué los separa?',
    };
    for (const [option, text] of Object.entries(replies)) {
      const since = play.state.transcript.length;
      const next = playAll(play, [{ answer: ['ch7-nico', option] }]);
      expect(linesSince(next, since)).toEqual([{ from: 'lucia', text, to: 'plataforma' }]);
      expect(pending(next)?.question.id).toBe('ch7-nico');
    }
  });

  it('hints: concepts and an inventory, no commands', () => {
    const hints = hintsNow(reach7(CHALLENGE7));
    expect(hints[0]).toContain('Primero los archivos, después el deploy');
    expect(hints[2]?.startsWith('Son cuatro cambios:')).toBe(true);
    expect(hints.join()).not.toContain('docker compose');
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
      expect(said[0]?.startsWith('¡Pará! Mi carpeta todavía es el proyecto `lumen`')).toBe(true);
    }
    const create = after(reach7(CHALLENGE7), ['docker network create lumen-test']);
    expect(create.play.output).toBe(LUCIA_STOPPED);
    const other = after(reach7(CHALLENGE7), ['docker compose -p otro up -d']);
    expect(other.play.output).toBe(LUCIA_STOPPED);
  });

  it('Nico’s own test from his folder: his line, and he takes it down at the closing', () => {
    const test = after(reach7(CHALLENGE7), [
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
      'Ah, lo probaste 😅 Ves que desde ahí `api` no existe. Bajalo con `docker compose down` ahí mismo.',
    );
    const done = after(test.play, [
      'cd /srv/lumen',
      EDITS7.tagV21,
      EDITS7.recos,
      DEPLOY7,
      HEALTHY,
      ...DONE,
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
  it('W12 at Lucía’s message, nothing asked; the act closes on the next command or 10 s', () => {
    const start = reach7(WIKI7);
    expect(effects(start)).toEqual(
      expect.arrayContaining(['wiki.w12', 'wiki.w12-project', 'wiki.w12-recos']),
    );
    expect(pending(start)).toBeUndefined();
    expect(goalOf(dockerChapter, start.state, lumenView(start.ws))).toBe(
      'Lucía actualizó la wiki con lo de hoy.',
    );
    expect(playAll(start, ['docker ps']).state.actDone).toBe(true);
    const { play, said } = after(start, EXPECTED7[WIKI7] ?? []);
    expect(play.state.actDone).toBe(true);
    expect(said).toHaveLength(3);
    expect(said[0]).toContain('esos 4 quedaron en el viejo');
    expect(said.slice(1)).toEqual([
      'Buen trabajo hoy. Y Nico invita las medialunas 🥐',
      'Merecido 😅',
    ]);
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
