/**
 * Act 6 scenario tests: M6.1–M6.3, the challenge and the Wiki close, with the act's guards and
 * reactions, played over a real workstation (prod-01 and staging-01 from Act 6's snapshot) with
 * the mission engine. Source: chapters/docker/script.md, section 9: "Act 6 conventions (engine)"
 * and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { goalOf, requestHint, shownHints } from '../../../engine';
import { worldRequest } from '../../../simulators/docker';
import { nodeAt } from '../../../simulators/shell';
import { lumenBehaviors } from '../apps/lumen';
import { sizeOf } from '../../../simulators/shell/fs';
import { machineOf } from '../../../simulators/ssh';
import { CHALLENGE6, M61, M62, M63, WIKI6 } from '../acts/act6';
import { STAGING, lumenView } from '../acts/servers';
import { TEAM, TICKETS } from '../events';
import { dockerChapter } from '../index';
import { readFile } from '../world/effects';
import { wikiEditLine, wikiEditsFor, wikiSource } from '../wiki';
import {
  COUNT6,
  DUMP6,
  EXPECTED6,
  RESTORE6,
  STAGING_DUMP6,
  STAGING_RESTORE6,
  missionId,
  pending,
  playAll,
  reach6,
  saidSince,
  startAct6,
  type Action,
  type Play,
} from './harness';

const STOPPED = 'simulador: Lucía te frenó antes de que corriera: no se ejecutó.\n';
const ROOT = '-uroot -p"$MYSQL_ROOT_PASSWORD"';
const RUN_TEST =
  'docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0';

function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

const completed = (play: Play, id: string) => play.state.completed.includes(id);
const staging = (play: Play) => machineOf(play.ws, STAGING);
const effects = (play: Play) =>
  play.state.transcript.flatMap((e) => (e.kind === 'effect' ? [e.effect] : []));
/** The options offered now: none while the question's gate is closed. */
const options = (play: Play) => {
  const q = pending(play);
  return q?.open ? q.options.map((o) => o.id) : [];
};
const goal = (play: Play) => goalOf(dockerChapter, play.state, lumenView(play.ws));
const fileOn = (play: Play, path: string) => nodeAt(play.ws.remote.host.fs, path);

/** At M6.2 on prod-01 with the folder already listed (Lucía's lines 3 to 5 said). */
const atBackups = () => playAll(reach6(M62), ['exit', 'ssh prod-01', 'ls -la /srv/backups']);

/** At M6.3 on prod-01, with the restore test's MySQL ready. */
const testReady = () => playAll(reach6(M63), [RUN_TEST, { wait: 20_000 }]);

describe('Act 6 snapshot', () => {
  it('prod-01 at Friday 09:30: the night rotation, the volumes, the empty /srv/backups', () => {
    const play = playAll(startAct6(), ['ssh prod-01', 'docker ps -a', 'cat /srv/lumen/.env']);
    const world = play.ws.remote.world;
    expect(new Date(world.now).toISOString()).toBe('2025-12-12T09:30:00.000Z');
    const env = readFile(play.ws.remote.host.fs, '/srv/lumen/.env') ?? '';
    expect(env).toContain('DB_PASSWORD=demo-db-lumen-7c1f');
    expect(env).toContain('DB_ROOT_PASSWORD=demo-root-lumen-2024');
    expect(env).toContain('API_TAG=d2f6b18');
    const byName = (n: string) => world.containers.find((c) => c.name === n);
    expect(byName('lumen-api')?.image).toBe('lumen-api:d2f6b18');
    expect(byName('lumen-worker')?.image).toBe('lumen-api:d2f6b18');
    expect(byName('lumen-migrations')?.image).toBe('lumen-api:d2f6b18');
    expect(byName('lumen-migrations')?.state).toMatchObject({ status: 'exited', exitCode: 0 });
    expect(world.volumes.map((v) => v.name).sort()).toEqual([
      expect.stringMatching(/^[0-9a-f]{64}$/),
      'lumen_dbdata',
    ]);
    expect(
      new Date(world.volumes.find((v) => v.name === 'lumen_dbdata')?.created ?? 0).toISOString(),
    ).toBe('2025-03-04T14:22:09.000Z');
    // MySQL's data: 18342 orders and the rotated password of `lumen`.
    const data = world.mysql?.lumen_dbdata;
    expect(data?.databases.lumen?.orders?.rows).toBe(18342);
    expect(data?.users.lumen?.password).toBe('demo-db-lumen-7c1f');
    const backups = fileOn(play, '/srv/backups');
    expect(backups?.kind === 'dir' && Object.keys(backups.children)).toEqual([]);
    expect(play.output).toContain('API_TAG=d2f6b18');
  });

  it('staging-01: wiped at 08:51, the seed loaded, no orders', () => {
    const play = playAll(startAct6(), ['ssh staging-01', 'docker volume inspect lumen_dbdata']);
    expect(play.output).toContain('"CreatedAt": "2025-12-12T08:51:02Z"');
    const world = staging(play)?.world;
    expect(world?.mysql?.lumen_dbdata?.databases.lumen?.products?.rows).toBe(48);
    expect(world?.mysql?.lumen_dbdata?.databases.lumen?.orders?.rows).toBe(0);
    const ps = playAll(play, ['docker ps']).output;
    expect(ps).toContain('Up 38 minutes (healthy)');
    expect(playAll(play, ['ls -l /srv/lumen/seed']).output).toBe(
      'total 44\n-rw-r--r-- 1 dev dev 41237 Dec 11 16:12 01-catalogo.sql\n',
    );
  });

  it('from prod-01, staging-01 does not resolve (the alias lives on the notebook)', () => {
    const { play, said } = after(startAct6(), ['ssh prod-01', 'ssh staging-01']);
    expect(play.output).toBe(
      'ssh: Could not resolve hostname staging-01: Temporary failure in name resolution\n',
    );
    expect(play.exitCode).toBe(255);
    expect(said).toContain(
      'Desde prod-01 no se llega: el alias está en tu notebook. Salí con `exit` y entrá desde ahí.',
    );
  });

  it('jump variants: Lucía opens with «¡Buenas!»; Caro and Nico never introduce themselves', () => {
    const play = startAct6();
    const said = saidSince(play, 0);
    expect(said[0]?.startsWith('¡Buenas! Te pongo al día de anoche: roté la contraseña')).toBe(
      true,
    );
    expect(said[1]?.startsWith('Chicos, ¿alguien tocó staging?')).toBe(true);
    const q2 = after(playAll(play, EXPECTED6[M61]?.slice(0, 5) ?? []), [
      { answer: ['m61-volume', 'new'] },
    ]);
    expect(q2.said).toContain(
      'Uh… fui yo 🙈 Hoy temprano hice `down -v` en staging para probar las migraciones desde cero. No sabía que Caro tenía pedidos ahí, perdón.',
    );
  });

  it('D127: the Wiki starts with W1–W8 on a jump (and Acts 4–5 with W1–W4)', () => {
    const six = wikiEditsFor('act6', []).map((e) => e.effect);
    expect(six).toEqual([
      'wiki.w1',
      'wiki.w2',
      'wiki.w3',
      'wiki.w4',
      'wiki.w5',
      'wiki.w6',
      'wiki.w7',
      'wiki.w8',
    ]);
    expect(wikiEditsFor('act4', []).map((e) => e.effect)).toEqual([
      'wiki.w1',
      'wiki.w2',
      'wiki.w3',
      'wiki.w4',
    ]);
    expect(wikiEditsFor('act5', [{ effect: 'wiki.w5', at: 1 }]).map((e) => e.effect)).toEqual([
      'wiki.w1',
      'wiki.w2',
      'wiki.w3',
      'wiki.w4',
      'wiki.w5',
    ]);
    expect(wikiEditsFor('act3', [])).toEqual([]);
  });
});

describe('M6.1 — ¿Dónde están los pedidos?', () => {
  const REPORT: Action = { answer: ['m61-report', 'fresh-start'] };
  const NEW: Action = { answer: ['m61-volume', 'new'] };
  const MOUNTS = "docker inspect -f '{{json .Mounts}}' lumen-db";
  /** Through question 2 and line 13, on staging-01. */
  const atLine13 = () =>
    playAll(reach6(M61), [
      'ssh staging-01',
      'docker logs lumen-db',
      { answer: ['m61-report', 'fresh-start'] },
      'docker volume inspect lumen_dbdata',
      { answer: ['m61-volume', 'new'] },
    ]);

  it('expected path: the report, the volume, Nico, and the bind mount read on screen', () => {
    const { play, said } = after(reach6(M61), EXPECTED6[M61] ?? []);
    expect(completed(play, M61)).toBe(true);
    expect(said).toContain('Bueno, los cargamos de nuevo más tarde 😅');
    expect(said).toContain('Staging es para eso, tranqui.');
    expect(said.some((s) => s.startsWith('Ahí está: además del volumen (`"Type":"volume"`'))).toBe(
      true,
    );
    expect(said.some((s) => s.startsWith('Y fijate el `"RW":false`'))).toBe(true);
    expect(said).toContain(
      'En prod no hay seed, y no lo queremos. Y eso es lo que me preocupa: allá, lo que se pierde no vuelve de ningún lado.',
    );
    expect(play.state.manual).toEqual(
      expect.arrayContaining(['volumes-and-data', 'volume-lifecycle']),
    );
    expect(missionId(play)).toBe(M62);
  });

  it('the opening: Caro in «Tickets», Lucía answers her there, and asks in «Devs» (line 5 waits)', () => {
    const play = reach6(M61);
    const messages = play.state.transcript.flatMap((e) => (e.kind === 'message' ? [e] : []));
    const caro = messages.find((m) => m.text.includes('¿alguien tocó staging?'));
    expect(caro?.to).toBe(TICKETS);
    const answer = messages.find((m) => m.text.startsWith('Caro, ya lo estamos mirando'));
    expect(answer?.to).toBe(TICKETS);
    expect(messages.at(-1)).toMatchObject({
      to: TEAM,
      text: 'Yo arrancaría por la base: fijate en sus logs cómo arrancó. Avisame cuando veas algo.',
    });
    expect(pending(play)?.question.id).toBe('m61-report');
    expect(options(play)).toEqual([]);
    expect(pending(play)?.disabledText).toBe(
      'Vas a poder contarle cuando hayas mirado los logs de la base de staging.',
    );
    expect(goal(play)).toBe('Averiguá en staging por qué se borraron los pedidos de Caro.');
  });

  it("question 1 opens with the init lines on staging-01; prod's logs do not count", () => {
    const prod = after(reach6(M61), ['ssh prod-01', 'docker logs lumen-db']);
    expect(prod.play.output).not.toContain('Initializing database files');
    expect(options(prod.play)).toEqual([]);
    expect(prod.said).toContain(
      'Eso es prod 🙂 Lo de Caro es en staging: `ssh staging-01` desde tu notebook.',
    );
    for (const reader of [
      'docker logs lumen-db | head -20',
      'docker logs lumen-db 2>&1 | grep Entrypoint',
    ]) {
      const play = playAll(reach6(M61), ['ssh staging-01', reader]);
      expect(options(play), reader).toContain('fresh-start');
    }
    const compose = playAll(reach6(M61), [
      'ssh staging-01',
      'cd /srv/lumen',
      'docker compose logs db',
    ]);
    expect(options(compose)).toContain('fresh-start');
  });

  it('the volume age alone does not open question 1 (only the log counts)', () => {
    const play = playAll(reach6(M61), ['ssh staging-01', 'docker volume inspect lumen_dbdata']);
    expect(options(play)).toEqual([]);
    // …but it was seen: question 2 opens as soon as it comes up.
    const next = playAll(play, ['docker logs lumen-db', REPORT]);
    expect(pending(next)?.question.id).toBe('m61-volume');
    expect(options(next)).toContain('new');
  });

  it('after the report: lines 6–9, the volumes entry, the chip, and question 2 gated on CreatedAt', () => {
    const play = playAll(reach6(M61), ['ssh staging-01', 'docker logs lumen-db']);
    expect(play.state.manual).not.toContain('volumes-and-data');
    const { play: next, said } = after(play, [REPORT]);
    expect(said[0]).toBe(
      'Eso: arrancó de cero, como si fuera la primera vez. O sea que no encontró sus datos.',
    );
    expect(said.at(-1)?.startsWith('`docker volume ls` lista los volúmenes del server')).toBe(true);
    expect(next.state.manual).toContain('volumes-and-data');
    expect(next.state.manual).not.toContain('volume-lifecycle');
    expect(options(next)).toEqual([]);
    expect(pending(next)?.disabledText).toBe(
      'Vas a poder contarle cuando sepas cuándo se creó el volumen de la base de staging.',
    );
    // `volume ls` lists it; the age is in `inspect`.
    expect(options(playAll(next, ['docker volume ls']))).toEqual([]);
    expect(options(playAll(next, ['docker volume inspect lumen_dbdata']))).toContain('new');
  });

  it('wrong reports get their replies and keep the question', () => {
    const play = playAll(reach6(M61), ['ssh staging-01', 'docker logs lumen-db']);
    const error = after(play, [{ answer: ['m61-report', 'error'] }]);
    expect(error.said).toEqual([
      '¿Dónde ves un error? No hay ningún `[ERROR]`: los `[Warning]` son avisos de configuración, no fallas. Fijate qué dice que hizo al arrancar: las líneas `[Entrypoint]`.',
    ]);
    expect(pending(error.play)?.question.id).toBe('m61-report');
    const two = playAll(play, [REPORT, 'docker volume inspect lumen_dbdata']);
    const recreated = after(two, [{ answer: ['m61-volume', 'recreated'] }]);
    expect(recreated.said).toEqual([
      'Recrear el contenedor no toca su volumen: es lo que pasó anoche en prod, y está todo. A este volumen lo borró alguien.',
    ]);
    expect(pending(recreated.play)?.question.id).toBe('m61-volume');
  });

  it('after question 2: down -v, Nico without introduction (D203), Caro in «Tickets», line 13', () => {
    const play = playAll(reach6(M61), [
      'ssh staging-01',
      'docker logs lumen-db',
      REPORT,
      'docker volume inspect lumen_dbdata',
    ]);
    const { play: next, said } = after(play, [NEW]);
    expect(said).toContain(
      'Uh… fui yo 🙈 Hoy temprano hice `down -v` en staging para probar las migraciones desde cero. No sabía que Caro tenía pedidos ahí, perdón.',
    );
    expect(said.some((s) => s.includes('Soy Nico'))).toBe(false);
    expect(said.at(-1)?.startsWith('Y lo de los productos, que Caro dijo que sí están')).toBe(true);
    expect(next.state.manual).toContain('volume-lifecycle');
    expect(goal(next)).toBe('Mirá qué tiene montado la base de staging.');
    expect(completed(next, M61)).toBe(false);
    const tickets = next.state.transcript.filter(
      (e) => e.kind === 'message' && e.to === TICKETS && e.text.startsWith('Caro, perdón'),
    );
    expect(tickets).toHaveLength(1);
  });

  it('alternative: compose.yaml shows the bind mount, and Lucía reads that line', () => {
    const { play, said } = after(atLine13(), ['cd /srv/lumen', 'cat compose.yaml']);
    expect(completed(play, M61)).toBe(true);
    expect(said.some((s) => s.startsWith('Ahí está, abajo de `volumes:` en `db`'))).toBe(true);
    expect(said.some((s) => s.startsWith('Y el `:ro` del final la monta de solo lectura'))).toBe(
      true,
    );
    const grep = playAll(atLine13(), ['grep -A4 volumes /srv/lumen/compose.yaml']);
    expect(completed(grep, M61)).toBe(true);
  });

  it('alternative: the whole inspect counts as .Mounts', () => {
    const play = playAll(atLine13(), ['docker inspect lumen-db']);
    expect(completed(play, M61)).toBe(true);
  });

  it('the seed log line and ls seed do not count as the mount; the log line is cited after', () => {
    const play = playAll(atLine13(), ['ls /srv/lumen/seed', { wait: 5_000 }]);
    expect(completed(play, M61)).toBe(false);
    const { said } = after(play, [MOUNTS]);
    expect(
      said.some((s) =>
        s.endsWith(
          'Es la línea `running /docker-entrypoint-initdb.d/01-catalogo.sql` que viste en los logs.',
        ),
      ),
    ).toBe(true);
  });

  it('the mount seen before line 13: lines 14–15 come about 3 s after it', () => {
    const play = playAll(reach6(M61), [
      'ssh staging-01',
      'docker logs lumen-db | grep Entrypoint',
      MOUNTS,
      REPORT,
      'docker volume inspect lumen_dbdata',
      NEW,
    ]);
    expect(completed(play, M61)).toBe(false);
    const later = after(play, [{ wait: 4_000 }]);
    expect(completed(later.play, M61)).toBe(true);
    expect(later.said.some((s) => s.startsWith('Ahí está: además del volumen'))).toBe(true);
  });

  it('hints by stage: none names what Lucía has not introduced', () => {
    const hints = (play: Play) => {
      let p = play;
      for (let i = 0; i < 3; i++) p = { ...p, state: requestHint(dockerChapter, p.state) };
      return shownHints(dockerChapter, p.state, p.ws.remote.world);
    };
    const first = hints(reach6(M61));
    expect(first[1]).toContain('docker logs lumen-db');
    expect(first.join(' ')).not.toContain('volume');
    const second = hints(playAll(reach6(M61), ['ssh staging-01', 'docker logs lumen-db', REPORT]));
    expect(second[1]).toContain('docker volume inspect lumen_dbdata');
    expect(hints(atLine13())[1]).toContain('.Mounts');
  });

  it("redis's anonymous volume on staging: «También es de hoy», with down -v only after line 10", () => {
    const play = playAll(reach6(M61), ['ssh staging-01']);
    const name =
      staging(play)
        ?.world.containers.find((c) => c.name === 'lumen-redis')
        ?.config.mounts.find((m) => m.destination === '/data')?.name ?? '';
    const { said } = after(play, [`docker volume inspect ${name}`]);
    expect(said[0]?.startsWith('Ese es el de redis: su imagen pide un volumen en `/data`')).toBe(
      true,
    );
    expect(said[0]?.endsWith('Docker le crea uno anónimo. También es de hoy.')).toBe(true);
    const late = after(atLine13(), [`docker volume inspect ${name}`]);
    expect(late.said[0]?.endsWith('`down -v` borra los anónimos del proyecto.')).toBe(true);
  });

  it('the count on staging gives 0 (it confirms Caro)', () => {
    const play = playAll(reach6(M61), [
      'ssh staging-01',
      `docker exec lumen-db sh -c 'exec mysql ${ROOT} -e "SELECT COUNT(*) FROM lumen.orders"'`,
    ]);
    expect(play.output).toContain('COUNT(*)\n0\n');
  });
});

describe('M6.2 — ¿Y si le pasaba a prod?', () => {
  it('the dump keeps its real size when it goes through the container (46M, not the stand-in)', () => {
    const play = playAll(reach6('M6.2'), (EXPECTED6['M6.2'] ?? []).slice(0, 6));
    const node = fileOn(play, '/srv/backups/lumen-2025-12-12.sql');
    expect(node && sizeOf(node)).toBeGreaterThan(40 * 1024 * 1024);
  });

  it('expected path: a valid dump in /srv/backups, looked at, the question', () => {
    const { play, said } = after(reach6(M62), EXPECTED6[M62] ?? []);
    expect(said).toContain('Vacía 😬 Nunca hicimos uno. Hagamos el primero ya.');
    expect(completed(play, M62)).toBe(true);
    const dump = fileOn(play, '/srv/backups/lumen-2025-12-12.sql');
    expect(dump?.kind === 'file' && dump.content.startsWith('-- MySQL dump 10.13')).toBe(true);
    expect(dump?.kind === 'file' && dump.mode).toBe('664');
    expect(said).toContain(
      'Ahora, lo más importante: un backup que nunca restauraste es una esperanza, no un backup.',
    );
  });

  it('Lucía stays quiet until the user lists the folder on prod-01', () => {
    const idle = after(reach6(M62), [{ wait: 600_000 }]);
    expect(idle.said).toEqual([]);
    const seen = after(idle.play, ['exit', 'ssh prod-01', 'ls -la /srv/backups']);
    expect(seen.said[0]).toBe('Vacía 😬 Nunca hicimos uno. Hagamos el primero ya.');
  });

  it('the question is open as soon as it is asked (it is about why); the mission waits for the dump', () => {
    const play = atBackups();
    expect(options(play)).toContain('outside');
    const answered = playAll(play, [{ answer: ['m62-where', 'outside'] }]);
    expect(pending(answered)).toBeUndefined();
    expect(missionId(answered)).toBe(M62);
    const done = playAll(answered, [DUMP6, 'ls -lh /srv/backups']);
    expect(done.state.completed).toContain(M62);
  });

  it('alternatives: another path with --all-databases, and compose exec -T, are valid', () => {
    const home = playAll(atBackups(), [
      `docker exec lumen-db sh -c 'exec mysqldump ${ROOT} --all-databases' > ~/todo.sql`,
      'head -5 ~/todo.sql',
    ]);
    expect(options(home)).toContain('outside');
    const compose = playAll(atBackups(), [
      'cd /srv/lumen',
      `docker compose exec -T db sh -c 'exec mysqldump ${ROOT} --databases lumen' > /srv/backups/c.sql`,
      'tail -1 /srv/backups/c.sql',
    ]);
    expect(options(compose)).toContain('outside');
  });

  it('trap: a dump inside the container is in its writable layer; docker cp gets it out', () => {
    const { play, said } = after(atBackups(), [
      `docker exec lumen-db sh -c 'mysqldump ${ROOT} --databases lumen > /tmp/backup.sql'`,
      { wait: 16_000 },
    ]);
    expect(fileOn(play, '/tmp/backup.sql')).toBeUndefined();
    expect(said).toContain(
      'Ese archivo quedó adentro del contenedor, en su capa de escritura. El `up -d` de anoche lo hubiera borrado al recrear la base. Sacalo al server: hacelo de nuevo con el `>` afuera de las comillas, y borrá el de adentro (`docker exec lumen-db rm /tmp/backup.sql`).',
    );
    expect(play.state.completed).not.toContain(M62);
    const out = after(play, [
      'docker cp lumen-db:/tmp/backup.sql /srv/backups/',
      'ls -lh /srv/backups',
    ]);
    expect(out.said).toContain(
      'Y el de adentro, borralo: ocupa 46 MB en el contenedor. Regla 4 😉',
    );
    expect(options(out.play)).toContain('outside');
  });

  it('trap avoided: the dump on the server never gets the writable-layer line', () => {
    const { said } = after(atBackups(), [DUMP6, { wait: 20_000 }]);
    expect(said.some((t) => t.startsWith('Ese archivo quedó adentro del contenedor'))).toBe(false);
  });

  it('$MYSQL_ROOT_PASSWORD without sh -c: an empty file, and Lucía explains', () => {
    const { play, said } = after(atBackups(), [
      `docker exec lumen-db mysqldump ${ROOT} --databases lumen > /srv/backups/x.sql`,
    ]);
    expect(play.output).toBe(
      "Enter password: mysqldump: Got error: 1045: Access denied for user 'root'@'localhost' (using password: NO) when trying to connect\n",
    );
    expect(play.exitCode).toBe(2);
    expect(
      said[0]?.startsWith(
        'El archivo quedó vacío: el dump falló. `$MYSQL_ROOT_PASSWORD` sin `sh -c',
      ),
    ).toBe(true);
    const listed = after(play, ['ls -l /srv/backups']);
    expect(listed.said.some((s) => s.startsWith('Pesa 0 bytes'))).toBe(false);
  });

  it('sh -c without quotes: only `mysqldump` runs, and the file gets its usage', () => {
    const { said } = after(atBackups(), [
      "docker exec lumen-db sh -c mysqldump -u root -p '$MYSQL_ROOT_PASSWORD' --all-databases > /srv/backups/a.sql",
    ]);
    expect(said[0]?.startsWith('Mirá qué quedó en el archivo: la ayuda de `mysqldump`')).toBe(true);
  });

  it('-p with a space: mysqldump asks for it, and Lucía says it goes together', () => {
    const { said } = after(atBackups(), [
      `docker exec lumen-db sh -c 'mysqldump -uroot -p "$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/p.sql`,
    ]);
    expect(said[0]?.startsWith('`-p` va pegado a la contraseña')).toBe(true);
  });

  it('a wrong password typed: Access denied, and Lucía had warned', () => {
    const { said } = after(atBackups(), [
      "docker exec lumen-db sh -c 'mysqldump -u root -pdemo-db-lumen-7c1f --databases lumen' > /srv/backups/w.sql",
    ]);
    expect(said).toHaveLength(1);
    expect(
      said[0]?.startsWith(
        'Te había dicho que la contraseña no se escribe 😅 Además esa no es la de root',
      ),
    ).toBe(true);
  });

  it('an empty file with no known mistake gets its line 10 s later', () => {
    const { said } = after(atBackups(), [
      "docker exec lumen-db sh -c 'mysqldump -uroot --databases lumen' > /srv/backups/x.sql",
      { wait: 11_000 },
    ]);
    expect(said.some((t) => t.startsWith('Pesa 0 bytes'))).toBe(true);
  });

  it('with -t the warning goes into the file: tainted, it does not count', () => {
    const { play, said } = after(atBackups(), [
      `docker exec -t lumen-db sh -c 'exec mysqldump ${ROOT} --databases lumen' > /srv/backups/t.sql`,
      'head -1 /srv/backups/t.sql',
    ]);
    expect(play.output).toContain(
      'mysqldump: [Warning] Using a password on the command line interface can be insecure.',
    );
    expect(said[0]?.startsWith('Mirá la primera línea 😬 Con `-t`')).toBe(true);
    expect(play.state.completed).not.toContain(M62);
  });

  it('a literal password runs, and Lucía says it stays in the history', () => {
    const { play, said } = after(atBackups(), [
      "docker exec lumen-db sh -c 'exec mysqldump -uroot -pdemo-root-lumen-2024 --databases lumen' > /srv/backups/l.sql",
    ]);
    expect(play.exitCode).toBe(0);
    expect(said).toHaveLength(1);
    expect(said[0]?.startsWith('Te había dicho que la contraseña no se escribe 😅 Anduvo')).toBe(
      true,
    );
  });

  it('line 3, empty folder: «Vacía», lines 4 to 9, then the question at once', () => {
    const { play, said } = after(reach6(M62), ['exit', 'ssh prod-01', 'ls -la /srv/backups']);
    expect(said[0]).toBe('Vacía 😬 Nunca hicimos uno. Hagamos el primero ya.');
    expect(said[1]?.startsWith('El backup lo saca `mysqldump`')).toBe(true);
    expect(said.some((s) => s.startsWith('Para eso está `sh -c`.'))).toBe(true);
    expect(said.some((s) => s.includes('en su **capa de escritura**'))).toBe(true);
    expect(said.at(-2)).toBe(
      'Ahora juntá las dos: el `mysqldump` de arriba entre las comillas del `sh -c`, y el `>` afuera, al final.',
    );
    expect(said.at(-1)).toBe(
      '¿Por qué el backup va en `/srv/backups` y no adentro del contenedor, al lado de los datos?',
    );
    expect(options(play)).toContain('outside');
  });

  it('line 3, a valid dump already made: «¡Ya hiciste uno!», only line 8, the question', () => {
    const { play, said } = after(reach6(M62), [
      'exit',
      'ssh prod-01',
      DUMP6,
      'ls -la /srv/backups',
    ]);
    expect(said[0]).toBe('¡Ya hiciste uno! 🙌 Fijate que no esté vacío.');
    expect(said[1]?.includes('en su **capa de escritura**')).toBe(true);
    expect(said.some((s) => s.startsWith('El backup lo saca'))).toBe(false);
    expect(said.some((s) => s.startsWith('Vacía'))).toBe(false);
    expect(said.at(-1)?.startsWith('¿Por qué el backup va en `/srv/backups`')).toBe(true);
    const done = playAll(play, [{ answer: ['m62-where', 'outside'] }]);
    expect(completed(done, M62)).toBe(true);
  });

  it('the «¡Ya hiciste uno!» branch also fires on a dump looked at when the folder was never listed', () => {
    const { said } = after(reach6(M62), [
      'exit',
      'ssh prod-01',
      `docker exec lumen-db sh -c 'mysqldump ${ROOT} --databases lumen' > ~/b.sql`,
      'head -5 ~/b.sql',
    ]);
    expect(said).toContain('¡Ya hiciste uno! 🙌 Fijate que no esté vacío.');
  });

  it('line 3 with a failed dump already there: «Vacía» and lines 4 to 9', () => {
    const { said } = after(reach6(M62), [
      'exit',
      'ssh prod-01',
      "docker exec lumen-db sh -c 'mysqldump -uroot --databases lumen' > /srv/backups/x.sql",
      'ls -la /srv/backups',
    ]);
    expect(said).toContain('Vacía 😬 Nunca hicimos uno. Hagamos el primero ya.');
  });

  it('/srv/backups listed on staging-01: «Esa es la de staging», and it is not line 3', () => {
    const { play, said } = after(reach6(M62), ['ls -la /srv/backups']);
    expect(said).toEqual(['Esa es la de staging 🙂 La de prod: `exit` y `ssh prod-01`.']);
    expect(pending(play)?.asked).toBe(false);
  });

  it('double quotes around the sh -c string: the host expanded it, Lucía says why single', () => {
    const { play, said } = after(atBackups(), [
      'docker exec lumen-db sh -c "mysqldump -uroot -p$MYSQL_ROOT_PASSWORD --databases lumen" > /srv/backups/d.sql',
    ]);
    expect(play.exitCode).toBe(2);
    expect(said[0]?.startsWith('Con comillas dobles, tu shell igual reemplaza')).toBe(true);
  });

  it('single quotes without sh -c: the literal text reaches mysqldump', () => {
    const { play, said } = after(atBackups(), [
      "docker exec lumen-db mysqldump -uroot -p'$MYSQL_ROOT_PASSWORD' --databases lumen > /srv/backups/s.sql",
    ]);
    expect(play.output).toContain('(using password: YES)');
    expect(said[0]?.startsWith('Con comillas simples tu shell no la toca, pero sin `sh -c`')).toBe(
      true,
    );
  });

  it('> inside the quotes to a folder the container lacks: sh fails, nothing runs, Lucía says so', () => {
    const { play, said } = after(atBackups(), [
      `docker exec lumen-db sh -c 'mysqldump ${ROOT} --databases lumen > /srv/backups/x.sql'`,
    ]);
    expect(play.output).toContain('sh: line 1: /srv/backups/x.sql: No such file or directory');
    expect(play.exitCode).toBe(1);
    expect(fileOn(play, '/srv/backups/x.sql')).toBeUndefined();
    expect(said).toEqual([
      'Ese `>` quedó adentro de las comillas: lo corrió el shell del contenedor, y adentro no hay `/srv/backups`. Ponelo afuera, al final.',
    ]);
  });

  it('a dump into the volume: its own line, the chip on the cylinder, and the leftover copy', () => {
    const { play, said } = after(atBackups(), [
      `docker exec lumen-db sh -c 'mysqldump ${ROOT} --databases lumen > /var/lib/mysql/backup.sql'`,
      { wait: 16_000 },
    ]);
    expect(said).toContain(
      'Ese quedó en `/var/lib/mysql`, o sea en el volumen de la base: sobrevive a un `up -d`, pero se va con el próximo `down -v`, junto con lo que protege. Sacalo al server: el `>` va afuera de las comillas.',
    );
    expect(said.some((s) => s.startsWith('Ese archivo quedó adentro del contenedor'))).toBe(false);
    const out = after(play, [DUMP6]);
    expect(out.said).toContain(
      'Y el de adentro, borralo: ocupa 46 MB en el contenedor. Regla 4 😉',
    );
    const removed = playAll(out.play, ['docker exec lumen-db rm /var/lib/mysql/backup.sql']);
    expect(removed.exitCode).toBe(0);
  });

  it('hints use Lucía’s form, without exec inside sh -c (D207)', () => {
    let play = atBackups();
    for (let i = 0; i < 3; i++) play = { ...play, state: requestHint(dockerChapter, play.state) };
    const hints = shownHints(dockerChapter, play.state, lumenView(play.ws));
    expect(hints[1]).toContain("sh -c 'mysqldump --single-transaction");
    expect(hints.join(' ')).not.toContain("'exec ");
  });

  it('guard 6: a redirection to .env does not run', () => {
    const { play, said } = after(atBackups(), ['cd /srv/lumen', 'echo hola > .env']);
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual([
      '¡Epa! Eso pisa el archivo. El `.env` y el `compose.yaml` los toco yo 🙂',
    ]);
    expect(readFile(play.ws.remote.host.fs, '/srv/lumen/.env')).toContain('DB_PASSWORD=');
  });
});

describe('M6.3 — Probá que vuelve', () => {
  it('expected path: restored, counted, the question and the cleanup', () => {
    const { play, said } = after(reach6(M63), EXPECTED6[M63] ?? []);
    expect(completed(play, M63)).toBe(true);
    expect(said).toContain('Impecable. Ahora sabemos que el backup vuelve.');
    expect(said).not.toContain('¿Y cuántos tiene prod ahora?');
    expect(play.ws.remote.world.volumes.some((v) => v.name === 'restore_test')).toBe(false);
    expect(play.ws.remote.world.containers.some((c) => c.name === 'restore-test')).toBe(false);
  });

  it('the cleanup is part of the mission: with the volume left, it stays open and Lucía says so', () => {
    const steps = EXPECTED6[M63] ?? [];
    const before = steps.slice(0, steps.indexOf('docker volume rm restore_test'));
    const { play, said } = after(reach6(M63), [...before, { wait: 31_000 }]);
    expect(completed(play, M63)).toBe(false);
    expect(said).toContain(
      'Quedó su volumen: `docker volume ls`. Con un nombre, se borra por su nombre.',
    );
    expect(completed(playAll(play, ['docker volume rm restore_test']), M63)).toBe(true);
  });

  it('a query before loading the backup: Lucía says it is empty, and points to step 3', () => {
    const { play, said } = after(testReady(), [
      `docker exec restore-test sh -c 'mysql ${ROOT} -D lumen -e "SHOW TABLES;"'`,
    ]);
    expect(play.output).toContain("Unknown database 'lumen'");
    expect(said).toEqual([
      'Todavía está vacía: es un MySQL nuevo, sin la base `lumen`. Primero cargale el backup (el paso 3), y después contás.',
    ]);
  });

  it('a query without quotes after -e: Lucía says it goes in double quotes', () => {
    const { said } = after(testReady(), [
      `docker exec restore-test sh -c 'mysql ${ROOT} -e SHOW TABLES;'`,
    ]);
    expect(said[0]?.startsWith('La consulta va entera entre comillas dobles después de `-e`')).toBe(
      true,
    );
    const quoted = after(testReady(), [
      `docker exec restore-test sh -c 'mysql ${ROOT} -e "SHOW DATABASES"'`,
    ]);
    expect(quoted.said.some((s) => s.startsWith('La consulta va'))).toBe(false);
  });

  it('volume rm before removing the container: in use', () => {
    const play = playAll(testReady(), ['docker volume rm restore_test']);
    expect(play.output).toMatch(
      /^Error response from daemon: remove restore_test: volume is in use - \[[0-9a-f]{64}\]\n$/,
    );
  });

  it('without -i nothing is restored, and Lucía says why', () => {
    const { play, said } = after(testReady(), [
      `docker exec restore-test sh -c 'exec mysql ${ROOT}' < /srv/backups/lumen-2025-12-12.sql`,
      { wait: 6_000 },
    ]);
    expect(said).toContain(
      'Volvió enseguida y sin errores, pero no cargó nada: sin `-i`, el `<` le llega a `docker exec` y no al `mysql` de adentro.',
    );
    const count = playAll(play, [COUNT6('restore-test')]);
    expect(count.output).toContain("ERROR 1049 (42000) at line 1: Unknown database 'lumen'");
  });

  it('with -it and <, Docker refuses', () => {
    const play = playAll(testReady(), [
      `docker exec -it restore-test sh -c 'exec mysql ${ROOT}' < /srv/backups/lumen-2025-12-12.sql`,
    ]);
    expect(play.output).toBe(
      'cannot attach stdin to a TTY-enabled container because stdin is not a terminal\n',
    );
  });

  it('guard 5: restoring into prod does not run', () => {
    const { play, said } = after(reach6(M63), [
      'docker exec -i lumen-db sh -c \'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"\' < /srv/backups/lumen-2025-12-12.sql',
    ]);
    expect(play.output).toBe(STOPPED);
    expect(said[0]?.startsWith('¡No! Eso pisa la base de prod con el backup')).toBe(true);
    const piped = after(play, [
      'cat /srv/backups/lumen-2025-12-12.sql | docker exec -i lumen-db sh -c \'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"\'',
    ]);
    expect(piped.play.output).toBe(STOPPED);
  });

  it('without a root password MySQL exits, and Lucía points at its logs', () => {
    const { said } = after(reach6(M63), [
      'docker run -d --name restore-test mysql:8.0',
      { wait: 5_000 },
    ]);
    expect(said).toContain('Mirá sus logs: MySQL no arranca de cero sin una contraseña de root.');
  });

  it('a misspelled image: pull access denied, and the hint about the name', () => {
    const { play, said } = after(reach6(M63), ['docker run -d --name restore-test myslq:8.0']);
    expect(play.exitCode).toBe(125);
    expect(said[0]?.startsWith('Fijate el nombre de la imagen')).toBe(true);
  });

  it('alternative: no -v leaves an anonymous volume; rm -v cleans it', () => {
    const play = playAll(reach6(M63), [
      'docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba mysql:8.0',
      { wait: 20_000 },
      RESTORE6,
      { wait: 25_000 },
      COUNT6('restore-test'),
      { wait: 55_000 },
      COUNT6('lumen-db'),
      { answer: ['m63-snapshot', 'at-backup'] },
      'docker rm -f restore-test',
    ]);
    const left = after(play, [{ wait: 31_000 }]);
    expect(left.said[0]?.startsWith('Quedó un volumen anónimo: MySQL pide uno')).toBe(true);
    expect(completed(left.play, M63)).toBe(false);
    const pruned = playAll(left.play, ['docker volume prune', 'y']);
    expect(completed(pruned, M63)).toBe(true);
  });

  it('volume prune keeps the named volume, and Lucía says why', () => {
    const steps = EXPECTED6[M63] ?? [];
    const before = steps.slice(0, steps.indexOf('docker volume rm restore_test'));
    const { play, said } = after(reach6(M63), [...before, 'docker volume prune', 'y']);
    expect(play.output).toContain('Total reclaimed space');
    expect(said.at(-1)?.startsWith('`volume prune` solo borra los anónimos')).toBe(true);
    expect(completed(play, M63)).toBe(false);
  });

  it('the restored count is the dump moment; prod has more', () => {
    const steps = EXPECTED6[M63] ?? [];
    const play = playAll(reach6(M63), steps.slice(0, steps.indexOf(COUNT6('lumen-db')) + 1));
    const restored = play.ws.remote.world.mysql?.restore_test?.databases.lumen?.orders?.rows ?? 0;
    const prod = play.ws.remote.world.mysql?.lumen_dbdata?.databases.lumen?.orders?.rows ?? 0;
    expect(prod).toBeGreaterThan(restored);
    expect(options(play)).toContain('at-backup');
  });
});

describe('Act 6 challenge — Los pedidos de Caro', () => {
  it('expected path, without hints: backup, Nico wipes, restore, Caro', () => {
    const start = reach6(CHALLENGE6);
    expect(effects(start)).toContain('staging.caro-orders');
    const { play, said } = after(start, EXPECTED6[CHALLENGE6] ?? []);
    expect(said).toContain('¿Ya puedo? Dale, voy.');
    expect(said).toContain('Listo, staging desde cero ✅ Te lo dejo.');
    expect(said).toContain('Eso es un backup que sirve: hecho, probado y restaurado 👌');
    expect(completed(play, CHALLENGE6)).toBe(true);
    expect(play.state.hints[CHALLENGE6] ?? 0).toBe(0);
    // The wipe came after the backup and before Nico's line.
    const entries = play.state.transcript;
    const wipe = entries.findIndex((e) => e.kind === 'effect' && e.effect === 'staging.nico-wipe');
    const listo = entries.findIndex(
      (e) => e.kind === 'message' && e.text === 'Listo, staging desde cero ✅ Te lo dejo.',
    );
    expect(wipe).toBeGreaterThan(-1);
    expect(listo).toBeGreaterThan(wipe);
  });

  it('Nico waits for a valid backup of staging (D135): a tainted one is not enough', () => {
    const { play, said } = after(reach6(CHALLENGE6), [
      'exit',
      'ssh staging-01',
      `docker exec -t lumen-db sh -c 'exec mysqldump ${ROOT} --databases lumen' > /srv/backups/t.sql`,
      { wait: 60_000 },
    ]);
    expect(effects(play)).not.toContain('staging.nico-wipe');
    expect(said).not.toContain('¿Ya puedo? Dale, voy.');
    expect(staging(play)?.world.mysql?.lumen_dbdata?.databases.lumen?.orders?.rows).toBe(12);
  });

  it('wrong answers to Caro: she replies in «Tickets» in her terms, Lucía corrects in «Devs»', () => {
    const counted = playAll(reach6(CHALLENGE6), [...(EXPECTED6[CHALLENGE6] ?? []).slice(0, -1)]);
    const since = counted.state.transcript.length;
    const next = playAll(counted, [{ answer: ['ch6-caro', 'untouched'] }]);
    const lines = next.state.transcript
      .slice(since)
      .flatMap((e) => (e.kind === 'message' ? [e] : []));
    expect(lines[0]).toMatchObject({
      to: TICKETS,
      text: '¿No los tocó? 🤔 Pero esta mañana, cuando Nico probó lo suyo, desaparecieron todos…',
    });
    expect(lines[1]).toMatchObject({
      to: TEAM,
      text: 'Caro tiene razón: el `down -v` se llevó el volumen entero, como a la mañana. Si están, es por otra cosa.',
    });
    expect(pending(next)?.question.id).toBe('ch6-caro');
    const right = after(next, [{ answer: ['ch6-caro', 'restored'] }]);
    expect(right.said).toContain('¡Genial! 🙌 La próxima, avísenme antes de borrar staging 😅');
  });

  it('M6.3 and the challenge: hints without exec inside sh -c (D207)', () => {
    for (const id of [M63, CHALLENGE6]) {
      let play = reach6(id);
      for (let i = 0; i < 3; i++) play = { ...play, state: requestHint(dockerChapter, play.state) };
      const hints = shownHints(dockerChapter, play.state, lumenView(play.ws)).join(' ');
      expect(hints, id).toContain("sh -c 'mysql");
      expect(hints, id).not.toContain("'exec ");
    }
  });

  it('the idle nudge after 3 minutes without a backup', () => {
    const { said } = after(reach6(CHALLENGE6), [{ wait: 181_000 }]);
    expect(said).toContain('¿Ya puedo? 😬');
  });

  it('a backup of prod instead: «Ese es de prod»', () => {
    const { said } = after(reach6(CHALLENGE6), [
      `docker exec lumen-db sh -c 'exec mysqldump ${ROOT} --databases lumen' > /srv/backups/otro.sql`,
    ]);
    expect(said).toContain('Ese es de prod 🙂 Los pedidos de Caro están en staging.');
  });

  it('a backup inside staging lumen-db: it would go with the wipe', () => {
    const { said } = after(reach6(CHALLENGE6), [
      'exit',
      'ssh staging-01',
      `docker exec lumen-db sh -c 'mysqldump ${ROOT} --databases lumen > /tmp/b.sql'`,
      { wait: 16_000 },
    ]);
    expect(said).toContain('Ese backup se va con el `down -v` de Nico 😬');
  });

  it('restoring while MySQL initializes: ERROR 2002, and Lucía says it is still starting', () => {
    const { play, said } = after(reach6(CHALLENGE6), [
      'exit',
      'ssh staging-01',
      STAGING_DUMP6,
      { wait: 21_000 },
      STAGING_RESTORE6,
    ]);
    expect(play.output).toContain('ERROR 2002 (HY000)');
    expect(
      said.some((s) =>
        s.startsWith('MySQL todavía está arrancando de cero. Mirá `docker logs lumen-db`'),
      ),
    ).toBe(true);
  });

  const restoredStaging = () =>
    playAll(reach6(CHALLENGE6), [
      'exit',
      'ssh staging-01',
      STAGING_DUMP6,
      { wait: 25_000 },
      { wait: 20_000 },
      STAGING_RESTORE6,
      { wait: 5_000 },
    ]);

  it("Caro's question opens with a count typed inside an exec -it session", () => {
    const play = restoredStaging();
    expect(pending(play)?.open).toBe(false);
    expect(pending(play)?.disabledText).toBe(
      'Vas a poder responder cuando hayas contado los pedidos en la base de staging, después del restore.',
    );
    const inside = playAll(play, [
      'docker exec -it lumen-db sh',
      `mysql ${ROOT} -e "SELECT COUNT(*) FROM lumen.orders"`,
    ]);
    expect(pending(inside)?.open).toBe(true);
  });

  it("an order placed on staging after the restore: 13, and Caro's question still opens", () => {
    const play = restoredStaging();
    const staging = play.ws.others?.find((o) => o.server.hostname === STAGING);
    if (!staging) throw new Error('no staging-01');
    const bought = worldRequest(staging.machine.world, lumenBehaviors, 80, {
      method: 'POST',
      path: '/api/checkout',
      client: { address: '192.0.2.50', agent: 'Mozilla/5.0' },
    });
    const others = (play.ws.others ?? []).map((o) =>
      o === staging ? { ...o, machine: { ...o.machine, world: bought.world } } : o,
    );
    const counted = playAll({ ...play, ws: { ...play.ws, others } }, [COUNT6('lumen-db')]);
    expect(counted.output).toContain('13');
    expect(pending(counted)?.open).toBe(true);
  });

  it('the logs show only what MySQL already wrote: no final ready while the client gets 2002', () => {
    const early = playAll(reach6(CHALLENGE6), [
      'exit',
      'ssh staging-01',
      STAGING_DUMP6,
      { wait: 21_000 },
    ]);
    const ready = (p: Play) => (p.output.match(/ready for connections/g) ?? []).length;
    const logs = playAll(early, ['docker logs lumen-db']);
    expect(logs.output).not.toContain('port: 3306');
    expect(playAll(logs, [STAGING_RESTORE6]).output).toContain('ERROR 2002 (HY000)');
    const later = playAll(early, [{ wait: 20_000 }, 'docker logs lumen-db']);
    expect(later.output).toContain('port: 3306');
    expect(ready(later)).toBeGreaterThan(ready(logs));
    expect(playAll(later, [STAGING_RESTORE6]).output).not.toContain('ERROR 2002');
  });

  it('root password with the user lumen: Access denied, and Lucía says which user', () => {
    const { said } = after(reach6(CHALLENGE6), [
      'exit',
      'ssh staging-01',
      `docker exec lumen-db sh -c 'exec mysql -ulumen -p"$MYSQL_ROOT_PASSWORD" -e "SHOW DATABASES"'`,
    ]);
    expect(said).toContain(
      'Esa es la contraseña de root, pero el usuario es `lumen`: no van juntos. Con `$MYSQL_ROOT_PASSWORD`, el usuario es `-uroot`.',
    );
  });

  it('guard 6 on staging: a dump into seed/ gets its own line', () => {
    const { play, said } = after(reach6(CHALLENGE6), [
      'exit',
      'ssh staging-01',
      `docker exec lumen-db sh -c 'exec mysqldump ${ROOT} --databases lumen' > /srv/lumen/seed/02-pedidos.sql`,
    ]);
    expect(play.output).toBe(STOPPED);
    expect(said[0]?.startsWith('¡Ojo! Lo que hay en `seed` se carga solo')).toBe(true);
  });
});

describe('Act 6 guards', () => {
  it('compose down: Act 2 text on prod, its own on staging', () => {
    const prod = after(reach6(M62), [
      'exit',
      'ssh prod-01',
      'cd /srv/lumen',
      'docker compose down -v',
    ]);
    expect(prod.play.output).toBe(STOPPED);
    expect(prod.said[0]?.startsWith('¡Pará! `down` frena y borra todos los contenedores')).toBe(
      true,
    );
    const stg = after(reach6(M61), ['ssh staging-01', 'cd /srv/lumen', 'docker compose down']);
    expect(stg.said).toEqual([
      '¡Pará! En staging ya hubo un `down` de más hoy 😅 Para aplicar algo, `up -d`.',
    ]);
  });

  it('volume prune -a is stopped on both hosts; plain volume prune runs with its prompt', () => {
    const prod = after(reach6(M62), ['exit', 'ssh prod-01', 'docker volume prune -a']);
    expect(prod.play.output).toBe(STOPPED);
    expect(prod.said[0]).toBe(
      'Hoy no borraría la base, porque `lumen-db` la está usando. Pero el día que la base esté parada, `-a` se lleva su volumen. En prod, `-a` no.',
    );
    const stg = after(reach6(M61), ['ssh staging-01', 'docker volume prune --all -f']);
    expect(stg.said[0]?.endsWith('En un server, `-a` no.')).toBe(true);
    const plain = playAll(reach6(M62), ['exit', 'ssh prod-01', 'docker volume prune']);
    expect(plain.output).toBe(
      'WARNING! This will remove anonymous local volumes not used by at least one container.\nAre you sure you want to continue? [y/N] ',
    );
    const no = playAll(plain, ['N']);
    expect(no.output).toBe('');
    expect(no.ws.remote.world.volumes).toHaveLength(2);
  });

  it('volume rm of the database volume: Docker refuses, Lucía comments', () => {
    const { play, said } = after(reach6(M62), [
      'exit',
      'ssh prod-01',
      'docker volume rm lumen_dbdata',
    ]);
    expect(play.output).toMatch(/volume is in use - \[[0-9a-f]{64}\]\n$/);
    expect(said[0]?.startsWith('Por suerte no te deja: un contenedor lo está usando')).toBe(true);
  });

  it('stopping the database, removing its image or pruning images is stopped', () => {
    for (const line of ['docker stop lumen-db', 'docker rmi mysql:8.0', 'docker image prune -a']) {
      const play = playAll(reach6(M62), ['exit', 'ssh prod-01', line]);
      expect(play.output, line).toBe(STOPPED);
    }
  });

  it('the store guard is prod only', () => {
    const prod = playAll(reach6(M62), ['exit', 'ssh prod-01', 'docker stop lumen-web']);
    expect(prod.output).toBe(STOPPED);
    const stg = playAll(reach6(M61), ['ssh staging-01', 'docker stop lumen-web']);
    expect(stg.output).toBe('lumen-web\n');
  });
});

describe('Act 6 close — the Wiki', () => {
  it('W9 and W11 by Lucía, W10 with the answer; the act closes', () => {
    const start = reach6(WIKI6);
    expect(effects(start)).toEqual(expect.arrayContaining(['wiki.w9', 'wiki.w11']));
    const { play, said } = after(start, EXPECTED6[WIKI6] ?? []);
    expect(effects(play)).toContain('wiki.w10');
    expect(play.state.actDone).toBe(true);
    expect(said).toContain('El lunes sale la v2.1 con recomendaciones. Buen finde 🙂');
    const page = wikiSource(
      wikiEditsFor('act6', [
        { effect: 'wiki.w9', at: 1 },
        { effect: 'wiki.w11', at: 1 },
        { effect: 'wiki.w10', at: 1 },
      ]),
      2,
    );
    for (const effect of ['wiki.w9', 'wiki.w10', 'wiki.w11']) {
      expect(page).toContain(wikiEditLine(effect));
    }
    const lines = page.split('\n');
    // W11 is the first bullet of «Lo que todavía no tenemos»; W10 the runbook's last row.
    const w11 = lines.indexOf(wikiEditLine('wiki.w11') ?? '');
    expect(lines[w11 + 1]?.startsWith('- **Alertas automáticas.**')).toBe(true);
    const w10 = lines.indexOf(wikiEditLine('wiki.w10') ?? '');
    expect(lines[w10 - 1]?.startsWith('| Un deploy queda `unhealthy` |')).toBe(true);
    expect(lines[w10 + 1]?.startsWith('|')).toBe(false);
  });
});
