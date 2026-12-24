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

/** At M6.2 on prod-01 with the folder already listed (Lucía's lines 3 to 5 said, D241). */
const atBackups = () =>
  playAll(reach6(M62), [
    'exit',
    'ssh prod-01',
    'ls -la /srv/backups',
    { wait: 5_000 },
    { wait: 9_000 },
  ]);
const LINE_5 =
  'La contraseña no la escribas: ya la tiene la base, en `$MYSQL_ROOT_PASSWORD`. Probá, y fijate cuánto pesa el archivo.';
const LINE_8 =
  'Y fijate que el `>` quedó afuera de las comillas: el archivo lo escribió tu shell, en prod-01.';
const QUESTION = '¿Y si lo dejabas en `/tmp` de `lumen-db`?';
const NOT_LOOKED = '¿Y cuánto pesa? Un backup de 0 bytes también es un archivo.';
const SH_C_WHY =
  "Para eso está `sh -c '…'`: corre un shell adentro del contenedor, y con comillas simples la variable la completa ese shell, que sí la tiene.";
const VACIA =
  'Vacía 😬 Nunca hicimos uno. Hagamos el primero ya: un backup de la base de prod, en un archivo de `/srv/backups`.';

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
      { answer: ['m61-volume', 'deleted'] },
      { wait: 11_000 },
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
  const DELETED: Action = { answer: ['m61-volume', 'deleted'] };
  const LINE_6 =
    'Ahí está: arrancó de cero, como si fuera la primera vez. O sea que no encontró sus datos.';
  const LINE_9 =
    'Fijate si el volumen de la base de staging es el de ayer: Docker sabe cuándo creó cada uno.';
  const MOUNTS = "docker inspect -f '{{json .Mounts}}' lumen-db";
  /** Through the question and line 13, on staging-01. */
  const atLine13 = () =>
    playAll(reach6(M61), [
      'ssh staging-01',
      'docker logs lumen-db',
      'docker volume inspect lumen_dbdata',
      { answer: ['m61-volume', 'deleted'] },
      { wait: 11_000 },
      { wait: 11_000 },
    ]);
  /** Lines 14–15, then the closing on the next command or 10 s, then M6.2 on the next one. */
  const closed = (play: Play) =>
    completed(playAll(play, [{ wait: 11_000 }, { wait: 11_000 }]), M61);

  it('expected path: the report, the volume, Nico, and the bind mount read on screen', () => {
    const { play, said } = after(reach6(M61), EXPECTED6[M61] ?? []);
    expect(completed(play, M61)).toBe(true);
    expect(said).toContain('Bueno, los cargamos de nuevo más tarde 😅');
    expect(said).toContain('Staging es para eso, tranqui.');
    expect(said.some((s) => s.startsWith('Ahí está: además del volumen, tiene'))).toBe(true);
    expect(said).toContain(
      'Se parece a un volumen, pero la carpeta es tuya, no de Docker: no la maneja ni la borra nunca. Por eso el `down -v` no la tocó.',
    );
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
      text: 'Yo arrancaría por la base: fijate en sus logs qué hizo al arrancar.',
    });
    // No question yet: the first report is a state step (v0.19).
    expect(pending(play)?.asked).toBe(false);
    expect(goal(play)).toBe('Averiguá en staging por qué se borraron los pedidos de Caro.');
  });

  it("the state step: the init lines on staging-01, with any reader; prod's logs do not count", () => {
    const prod = after(reach6(M61), ['ssh prod-01', 'docker logs lumen-db']);
    expect(prod.play.output).not.toContain('Initializing database files');
    expect(prod.said).not.toContain(LINE_6);
    expect(prod.said).toContain(
      'Eso es prod 🙂 Lo de Caro es en staging: `ssh staging-01` desde tu notebook.',
    );
    for (const reader of [
      'docker logs lumen-db | head -20',
      'docker logs lumen-db 2>&1 | grep Entrypoint',
      'docker compose -f /srv/lumen/compose.yaml logs db',
    ]) {
      const { said } = after(reach6(M61), ['ssh staging-01', reader]);
      expect(said, reader).toContain(LINE_6);
    }
  });

  it('the log without its init lines: the end, or a filter that printed nothing (once)', () => {
    const END = 'Eso es el final. Lo que hizo al arrancar está al principio.';
    const EMPTY = 'Así no ves cómo arrancó: eso está al principio del log.';
    const tail = after(reach6(M61), ['ssh staging-01', 'docker logs --tail 1 lumen-db']);
    expect(tail.said).toContain(END);
    const nothing = after(reach6(M61), [
      'ssh staging-01',
      'docker logs lumen-db 2>&1 | grep pedidos-de-caro',
      { wait: 2_000 },
    ]);
    expect(nothing.said).toContain(EMPTY);
    const then = after(nothing.play, ['docker logs --tail 1 lumen-db', 'docker logs lumen-db']);
    expect(then.said).not.toContain(END);
    expect(then.said).toContain(LINE_6);
  });

  it('the volume age seen first: line 9 is skipped, and the question comes with line 8', () => {
    const play = playAll(reach6(M61), ['ssh staging-01', 'docker volume inspect lumen_dbdata']);
    expect(pending(play)?.asked).toBe(false);
    const { play: next, said } = after(play, ['docker logs lumen-db', { wait: 11_000 }]);
    expect(said).toContain(LINE_6);
    expect(said).not.toContain(LINE_9);
    expect(options(next)).toEqual(['deleted', 'mysql-emptied', 'recreated']);
  });

  it('after the init lines: 6–7, then 8–9 on the next command (D238), the question with CreatedAt', () => {
    const start = playAll(reach6(M61), ['ssh staging-01']);
    expect(start.state.manual).not.toContain('volumes-and-data');
    const reply = after(start, ['docker logs lumen-db']);
    expect(reply.said).toHaveLength(2);
    expect(reply.said[0]).toBe(LINE_6);
    expect(pending(reply.play)?.asked).toBe(false);
    // Line 9 does not dictate `volume ls`/`inspect` (D237): they are hint 2's.
    const { play: next, said } = after(reply.play, ['docker ps']);
    expect(said[0]?.startsWith('Lo importante es que el volumen **sobrevive al contenedor**')).toBe(
      true,
    );
    expect(said.at(-1)).toBe(LINE_9);
    expect(said.join(' ')).not.toContain('docker volume');
    // …or 10 s after line 7 without a command.
    expect(after(reply.play, [{ wait: 11_000 }]).said.at(-1)).toBe(LINE_9);
    expect(next.state.manual).toContain('volumes-and-data');
    expect(next.state.manual).not.toContain('volume-lifecycle');
    // `volume ls` lists it; the age is in `inspect`. The question is sent with its options open.
    expect(pending(playAll(next, ['docker volume ls']))?.asked).toBe(false);
    const seen = after(next, ['docker volume inspect lumen_dbdata']);
    expect(seen.said).toEqual(['¿Qué pasó con el volumen de ayer?']);
    expect(options(seen.play)).toContain('deleted');
  });

  it('wrong answers get their replies and keep the question', () => {
    const play = playAll(reach6(M61), [
      'ssh staging-01',
      'docker logs lumen-db',
      'docker volume inspect lumen_dbdata',
    ]);
    const emptied = after(play, [{ answer: ['m61-volume', 'mysql-emptied'] }]);
    expect(emptied.said).toEqual([
      'MySQL no crea ni borra volúmenes: eso lo hace Docker. Y mirá `CreatedAt`: este volumen es de hoy, no el de ayer vaciado.',
    ]);
    const recreated = after(emptied.play, [{ answer: ['m61-volume', 'recreated'] }]);
    expect(recreated.said).toEqual([
      'Recrear el contenedor no toca su volumen: es lo que pasó anoche en prod, y está todo. ¿Qué más pudo pasar?',
    ]);
    expect(pending(recreated.play)?.question.id).toBe('m61-volume');
  });

  it('after the question: down -v, then Nico (D203), then Caro and line 13 in two messages (D238)', () => {
    const play = playAll(reach6(M61), [
      'ssh staging-01',
      'docker logs lumen-db',
      'docker volume inspect lumen_dbdata',
    ]);
    const reply = after(play, [DELETED]);
    expect(reply.said).toHaveLength(2);
    expect(reply.said[1]?.startsWith('Hay un comando que hace justo eso')).toBe(true);
    const nico = after(reply.play, ['docker ps']);
    expect(nico.said).toHaveLength(3);
    const { play: next, said: last } = after(nico.play, [{ wait: 11_000 }]);
    expect(last).toEqual([
      'Bueno, los cargamos de nuevo más tarde 😅',
      'Y lo de los productos, que Caro dijo que sí están, tiene sentido. Los pedidos los cargó su equipo a mano: vivían solamente en el volumen.',
      'Los productos los carga un archivo que Nico dejó en el server, en `/srv/lumen/seed`. ¿Cómo llega a la base? Fijate qué tiene montado `lumen-db`.',
    ]);
    const said = [...nico.said, ...last];
    expect(said).toContain(
      'Uh… fui yo 🙈 Hoy temprano hice `down -v` en staging para probar las migraciones desde cero. No sabía que Caro tenía pedidos ahí, perdón.',
    );
    expect(said.some((s) => s.includes('Soy Nico'))).toBe(false);
    expect(next.state.manual).toContain('volume-lifecycle');
    expect(goal(next)).toBe('Mirá qué tiene montado la base de staging.');
    expect(completed(next, M61)).toBe(false);
    const tickets = next.state.transcript.filter(
      (e) => e.kind === 'message' && e.to === TICKETS && e.text.startsWith('Caro, perdón'),
    );
    expect(tickets).toHaveLength(1);
  });

  it('alternative: compose.yaml shows the bind mount, and Lucía reads that line', () => {
    const { play, said } = after(atLine13(), [
      'cd /srv/lumen',
      'cat compose.yaml',
      { wait: 11_000 },
    ]);
    expect(closed(play)).toBe(true);
    expect(said.some((s) => s.startsWith('Ahí está, abajo de `volumes:` en `db`'))).toBe(true);
    expect(said.some((s) => s.startsWith('Se parece a un volumen, pero la carpeta es tuya'))).toBe(
      true,
    );
    const grep = playAll(atLine13(), ['grep -A4 volumes /srv/lumen/compose.yaml']);
    expect(closed(grep)).toBe(true);
  });

  it('alternative: the whole inspect counts as .Mounts', () => {
    const play = playAll(atLine13(), ['docker inspect lumen-db']);
    expect(closed(play)).toBe(true);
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
      'docker volume inspect lumen_dbdata',
      DELETED,
      { wait: 11_000 },
      { wait: 11_000 },
    ]);
    expect(completed(play, M61)).toBe(false);
    const later = after(play, [{ wait: 4_000 }]);
    expect(later.said.some((s) => s.startsWith('Ahí está: además del volumen'))).toBe(true);
    expect(closed(later.play)).toBe(true);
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
    const second = hints(
      playAll(reach6(M61), ['ssh staging-01', 'docker logs lumen-db', 'docker ps']),
    );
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
    expect(said).toContain(VACIA);
    expect(said).toContain(
      "Salió de una 👏 ¿Sabés por qué anda? El `sh -c '…'` hace que la variable la lea el shell del contenedor, que la tiene.",
    );
    expect(said.indexOf(LINE_8)).toBeLessThan(said.indexOf(QUESTION));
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
    expect(seen.said).toEqual([VACIA]);
    // Line 4, 4 s after line 3; line 5, 8 s after line 4 (26 words, D238).
    const four = after(seen.play, [{ wait: 5_000 }]);
    expect(four.said[0]?.startsWith('El backup lo saca `mysqldump`, que viene con MySQL')).toBe(
      true,
    );
    expect(after(four.play, [{ wait: 9_000 }]).said).toEqual([LINE_5]);
  });

  it('the question comes after the first valid dump (D241), open at once; the mission waits for the look', () => {
    expect(pending(atBackups())?.asked).toBe(false);
    const play = playAll(atBackups(), [DUMP6, { wait: 5_000 }, { wait: 5_000 }]);
    expect(options(play)).toContain('recreated');
    const answered = playAll(play, [{ answer: ['m62-where', 'recreated'] }]);
    expect(pending(answered)).toBeUndefined();
    expect(missionId(answered)).toBe(M62);
    const done = playAll(answered, ['ls -lh /srv/backups', { wait: 11_000 }, { wait: 11_000 }]);
    expect(done.state.completed).toContain(M62);
  });

  it('pacing (D238): the closing second line and M6.3 each wait for the next command or 10 s', () => {
    const steps = EXPECTED6[M62] ?? [];
    const answered = playAll(reach6(M62), steps.slice(0, -2));
    const first = after(answered, []);
    expect(first.play.state.transcript.at(-1)).toMatchObject({
      text: 'Primer backup de Lumen 🎉 Y que viva en `/srv/backups`, con la fecha en el nombre.',
    });
    const second = after(answered, ['pwd']);
    expect(second.said).toEqual([
      'Ahora, lo más importante: un backup que nunca restauraste es una esperanza, no un backup.',
    ]);
    expect(missionId(second.play)).toBe(M62);
    const m63 = after(second.play, ['pwd']);
    expect(missionId(m63.play)).toBe(M63);
    expect(m63.said).toHaveLength(2);
  });

  it('first try with sh -c and no > : the dump on screen, and Lucía explains > (D241)', () => {
    const { play, said } = after(atBackups(), [
      `docker exec lumen-db sh -c 'mysqldump ${ROOT} --databases lumen'`,
    ]);
    expect(play.output).toMatch(/simulador: \(…\d+ MB de SQL en pantalla/);
    expect(said).toContain(
      'La base entera, en pantalla 😅 Para guardarla: `comando > archivo`. Ojo dónde va: afuera de las comillas lo hace tu shell, en prod-01; adentro, el del contenedor.',
    );
    const fixed = after(play, [DUMP6]);
    expect(fixed.said[0]).toBe('Ahora sí 🙌 Fijate cuánto pesa.');
    expect(after(fixed.play, [{ wait: 5_000 }]).said).toEqual([LINE_8]);
  });

  it('worked after failing, listed before line 3: «¡Ya hiciste uno!» and «Pesa lo que tiene que pesar»', () => {
    const { said } = after(reach6(M62), [
      'exit',
      'ssh prod-01',
      `docker exec lumen-db mysqldump ${ROOT} --databases lumen > /srv/backups/x.sql`,
      DUMP6,
      'ls -lh /srv/backups',
    ]);
    expect(said).toContain('¡Ya hiciste uno! 🙌 Fijate que no esté vacío.');
    expect(said).toContain('Ahora sí 🙌 Pesa lo que tiene que pesar.');
  });

  it('the idle doubt 90 s after line 5 with no try, once', () => {
    const { said } = after(atBackups(), [{ wait: 91_000 }]);
    expect(said).toEqual([
      '¿Por dónde vas? Una duda que te va a servir: ¿dónde existe `$MYSQL_ROOT_PASSWORD`, en prod-01 o adentro de `lumen-db`?',
    ]);
    const tried = after(playAll(atBackups(), [DUMP6]), [{ wait: 91_000 }]);
    expect(tried.said.some((s) => s.startsWith('¿Por dónde vas?'))).toBe(false);
  });

  it('alternatives: another path with --all-databases, and compose exec -T, are valid', () => {
    const home = playAll(atBackups(), [
      `docker exec lumen-db sh -c 'exec mysqldump ${ROOT} --all-databases' > ~/todo.sql`,
      'head -5 ~/todo.sql',
    ]);
    expect(options(home)).toContain('recreated');
    const compose = playAll(atBackups(), [
      'cd /srv/lumen',
      `docker compose exec -T db sh -c 'exec mysqldump ${ROOT} --databases lumen' > /srv/backups/c.sql`,
      'tail -1 /srv/backups/c.sql',
    ]);
    expect(options(compose)).toContain('recreated');
  });

  it('trap: a dump inside the container is in its writable layer; docker cp gets it out', () => {
    const { play, said } = after(atBackups(), [
      `docker exec lumen-db sh -c 'mysqldump ${ROOT} --databases lumen > /tmp/backup.sql'`,
      { wait: 16_000 },
      { wait: 5_000 },
    ]);
    expect(fileOn(play, '/tmp/backup.sql')).toBeUndefined();
    // D241: this reaction names the writable layer, in two messages 4 s apart.
    expect(said).toEqual([
      'Ese archivo quedó adentro del contenedor, en su **capa de escritura**: la que se va con él cuando se recrea. El `up -d` de anoche lo hubiera borrado.',
      'Sacalo al server: el `>` afuera de las comillas lo hace tu shell, en prod-01. Y borrá el de adentro.',
    ]);
    expect(play.state.completed).not.toContain(M62);
    let hinted = play;
    for (let i = 0; i < 2; i++)
      hinted = { ...hinted, state: requestHint(dockerChapter, hinted.state) };
    expect(shownHints(dockerChapter, hinted.state, lumenView(hinted.ws))[1]).toContain(
      'Y el de adentro: `docker exec lumen-db rm /tmp/backup.sql`.',
    );
    const out = after(play, [
      'docker cp lumen-db:/tmp/backup.sql /srv/backups/',
      'ls -lh /srv/backups',
      { wait: 5_000 },
    ]);
    expect(out.said).toContain(
      'Y el de adentro, borralo: ocupa 46 MB en el contenedor. Regla 4 😉',
    );
    // The layer was named on the user's own file: no line 8 and no question (v0.19).
    expect(out.said).not.toContain(LINE_8);
    expect(out.said).not.toContain(QUESTION);
    expect(pending(out.play)).toBeUndefined();
    expect(completed(playAll(out.play, [{ wait: 11_000 }, { wait: 11_000 }]), M62)).toBe(true);
  });

  it('the question: wrong answers, and the writable layer in the right one', () => {
    const play = playAll(atBackups(), [DUMP6, { wait: 5_000 }, { wait: 5_000 }]);
    const wrong = after(play, [
      { answer: ['m62-where', 'in-volume'] },
      { answer: ['m62-where', 'restart'] },
    ]);
    expect(wrong.said).toEqual([
      'El volumen está montado en `/var/lib/mysql`. ¿`/tmp` está ahí adentro?',
      'Un `restart` es el mismo contenedor, con todo lo suyo. ¿Cuándo deja de ser el mismo?',
    ]);
    const right = after(wrong.play, [{ answer: ['m62-where', 'recreated'] }]);
    expect(right.said[0]?.startsWith('Eso. Cae en su **capa de escritura**')).toBe(true);
    // Not looked at yet: 20 s later Lucía asks for its size.
    expect(after(right.play, [{ wait: 21_000 }]).said).toEqual([NOT_LOOKED]);
    expect(after(right.play, ['ls -lh /srv/backups', { wait: 21_000 }]).said).not.toContain(
      NOT_LOOKED,
    );
  });

  it('trap avoided: the dump on the server never gets the writable-layer line', () => {
    const { said } = after(atBackups(), [DUMP6, { wait: 20_000 }]);
    expect(said.some((t) => t.startsWith('Ese archivo quedó adentro del contenedor'))).toBe(false);
    expect(said).toContain(LINE_8);
  });

  it('$MYSQL_ROOT_PASSWORD without sh -c, the first time: two lines explain sh -c (D241)', () => {
    const { play, said } = after(atBackups(), [
      `docker exec lumen-db mysqldump ${ROOT} --databases lumen > /srv/backups/x.sql`,
      { wait: 5_000 },
    ]);
    expect(play.output).toBe(
      "Enter password: mysqldump: Got error: 1045: Access denied for user 'root'@'localhost' (using password: NO) when trying to connect\n",
    );
    expect(play.exitCode).toBe(2);
    expect(said).toEqual([
      'Pesa 0 bytes, y el error dice `using password: NO`: a `mysqldump` le llegó la contraseña vacía. ¿Por qué? `$MYSQL_ROOT_PASSWORD` existe adentro de `lumen-db`, no en prod-01.',
      `Y tu shell la reemplazó antes de mandar el comando. ${SH_C_WHY}`,
    ]);
    const listed = after(play, ['ls -l /srv/backups', { wait: 11_000 }]);
    expect(listed.said.some((s) => s.startsWith('Pesa 0 bytes: el `>`'))).toBe(false);
    // Later failures of the same kind get the shorter line.
    const again = after(play, [
      `docker exec lumen-db mysqldump ${ROOT} --databases lumen > /srv/backups/y.sql`,
    ]);
    expect(
      again.said[0]?.startsWith(
        'El archivo quedó vacío: el dump falló. `$MYSQL_ROOT_PASSWORD` sin `sh -c',
      ),
    ).toBe(true);
  });

  it('without > the first message starts at «El error dice»', () => {
    const { said } = after(atBackups(), [
      `docker exec lumen-db mysqldump ${ROOT} --databases lumen`,
    ]);
    expect(said[0]).toBe(
      'El error dice `using password: NO`: a `mysqldump` le llegó la contraseña vacía. ¿Por qué? `$MYSQL_ROOT_PASSWORD` existe adentro de `lumen-db`, no en prod-01.',
    );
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

  it('no -p at all (the verifier): the first message says no password arrived; with sh -c, no second', () => {
    const shC = after(atBackups(), [
      "docker exec lumen-db sh -c 'mysqldump -uroot --databases lumen' > /srv/backups/x.sql",
      { wait: 11_000 },
    ]);
    expect(shC.play.output).toBe(
      "mysqldump: Got error: 1045: Access denied for user 'root'@'localhost' (using password: NO) when trying to connect\n",
    );
    expect(shC.said).toEqual([
      'Pesa 0 bytes, y el error dice `using password: NO`: a `mysqldump` no le llegó ninguna contraseña. Está en `$MYSQL_ROOT_PASSWORD`, adentro de `lumen-db`, no en prod-01.',
    ]);
    const plain = after(atBackups(), [
      'docker exec lumen-db mysqldump -uroot --databases lumen > /srv/backups/x.sql',
      { wait: 5_000 },
    ]);
    expect(plain.said[1]).toBe(SH_C_WHY);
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
    // script gap: the «first try worked» variant explains the variable; here only its first words.
    expect(said[0]).toBe('Salió de una 👏');
    expect(said[1]?.startsWith('Te había dicho que la contraseña no se escribe 😅 Anduvo')).toBe(
      true,
    );
  });

  it('line 3, empty folder: «Vacía» and lines 4–5 only; nothing on sh -c or > before the try (D241)', () => {
    const { play, said } = after(reach6(M62), [
      'exit',
      'ssh prod-01',
      'ls -la /srv/backups',
      { wait: 5_000 },
      { wait: 9_000 },
    ]);
    expect(said).toHaveLength(3);
    expect(said[0]).toBe(VACIA);
    expect(said[2]).toBe(LINE_5);
    expect(said.some((s) => s.includes('capa de escritura'))).toBe(false);
    expect(pending(play)?.asked).toBe(false);
  });

  it('line 3, a valid dump already made: «¡Ya hiciste uno!», only line 8, the question', () => {
    const { play, said } = after(reach6(M62), [
      'exit',
      'ssh prod-01',
      DUMP6,
      'ls -la /srv/backups',
    ]);
    expect(said[0]).toBe('¡Ya hiciste uno! 🙌 Fijate que no esté vacío.');
    expect(said[1]?.startsWith('Salió de una 👏')).toBe(true);
    const later = after(play, [{ wait: 5_000 }, { wait: 5_000 }]);
    expect(later.said).toEqual([LINE_8, QUESTION]);
    expect(said.some((s) => s.startsWith('El backup lo saca'))).toBe(false);
    expect(said.some((s) => s.startsWith('Vacía'))).toBe(false);
    const done = playAll(later.play, [
      { answer: ['m62-where', 'recreated'] },
      { wait: 11_000 },
      { wait: 11_000 },
      { wait: 11_000 },
    ]);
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
    expect(said).toContain(VACIA);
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
    expect(said).toEqual(['¡Epa! Eso pisa el archivo entero. Para cambiar una línea, `nano`.']);
    expect(readFile(play.ws.remote.host.fs, '/srv/lumen/.env')).toContain('DB_PASSWORD=');
  });
});

describe('M6.3 — Probá que vuelve', () => {
  const MORE = 'Prod tiene más: un backup es una foto. Lo que entró después no está.';
  const OFTEN = 'Por eso se hacen seguido: cuánto podés perder es lo que pasa entre uno y otro.';
  const CLEAN_UP =
    'Anduvo 🙌 Ahora, regla 4: que no quede nada de la prueba. Ni el contenedor ni su volumen.';

  it('the steps by situation (D238, D239): run, ready, restored', () => {
    const open = reach6(M63);
    const opening = saidSince(open, open.state.transcript.length - 2);
    expect(opening[1]?.startsWith('**1. Levantalo**')).toBe(true);
    const idle = after(open, [{ wait: 60_000 }]);
    expect(idle.said).toEqual([]);
    const run = after(open, [RUN_TEST]);
    expect(run.said).toHaveLength(1);
    expect(run.said[0]?.startsWith('**2. Esperá** a que esté listo')).toBe(true);
    const ready = after(run.play, [{ wait: 20_000 }]);
    expect(ready.said).toHaveLength(1);
    expect(ready.said[0]?.startsWith('**3. Cargale el backup.**')).toBe(true);
    const restored = after(ready.play, [RESTORE6, { wait: 25_000 }]);
    expect(restored.said.some((s) => s.startsWith('**4. Contá los pedidos**'))).toBe(true);
  });

  it('a restore that failed: step 4 comes 10 s later', () => {
    const { said } = after(testReady(), [
      `docker exec -it restore-test sh -c 'exec mysql ${ROOT}' < /srv/backups/lumen-2025-12-12.sql`,
      { wait: 11_000 },
    ]);
    expect(said.some((s) => s.startsWith('**4. Contá los pedidos**'))).toBe(true);
  });

  it('a step already done is skipped: the test MySQL ready before M6.3, no «Esperá»', () => {
    const steps = EXPECTED6[M62] ?? [];
    const early = playAll(reach6(M62), [...steps.slice(0, -4), RUN_TEST, { wait: 30_000 }]);
    const { said } = after(early, [
      { answer: ['m62-where', 'recreated'] },
      { wait: 11_000 },
      { wait: 11_000 },
      { wait: 11_000 },
      { wait: 1_000 },
    ]);
    expect(said.some((s) => s.startsWith('**2. Esperá**'))).toBe(false);
    expect(said.some((s) => s.startsWith('**3. Cargale el backup.**'))).toBe(true);
  });

  it('pacing (D238): the challenge opens on the next command or 10 s after the closing', () => {
    const steps = EXPECTED6[M63] ?? [];
    const clean = playAll(reach6(M63), steps.slice(0, -2));
    expect(missionId(clean)).toBe(M63);
    expect(clean.state.transcript.at(-1)).toMatchObject({
      text: 'Impecable. Ahora sabemos que el backup vuelve.',
    });
    expect(missionId(playAll(clean, ['pwd']))).toBe(CHALLENGE6);
  });

  it('expected path: restored, counted (no question), and the cleanup', () => {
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
    expect(completed(playAll(play, ['docker volume rm restore_test', { wait: 11_000 }]), M63)).toBe(
      true,
    );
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
      'docker rm -f restore-test',
    ]);
    const left = after(play, [{ wait: 31_000 }]);
    expect(left.said[0]?.startsWith('Quedó un volumen anónimo: MySQL pide uno')).toBe(true);
    expect(completed(left.play, M63)).toBe(false);
    const pruned = playAll(left.play, ['docker volume prune', 'y', { wait: 11_000 }]);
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
    const said = saidSince(play, 0);
    expect(said.slice(-2)).toEqual([MORE, OFTEN]);
    // The cleanup is asked on the next command or 10 s after; not if it is already done.
    expect(after(play, [{ wait: 11_000 }]).said).toEqual([CLEAN_UP]);
    const done = after(play, ['docker rm -fv restore-test && docker volume rm restore_test']);
    expect(done.said).not.toContain(CLEAN_UP);
    expect(done.said).toContain('Impecable. Ahora sabemos que el backup vuelve.');
  });

  it('only one counted: a minute later Lucía asks for the other', () => {
    const loaded = playAll(testReady(), [RESTORE6, { wait: 25_000 }]);
    const restored = after(loaded, [COUNT6('restore-test'), { wait: 61_000 }]);
    expect(restored.said).toContain('¿Y cuántos tiene prod ahora?');
    const prod = after(loaded, [COUNT6('lumen-db'), { wait: 61_000 }]);
    expect(prod.said).toContain('¿Y en la de prueba?');
    expect(prod.said).not.toContain(MORE);
    expect(after(prod.play, [COUNT6('restore-test')]).said).toContain(OFTEN);
  });
});

describe('Act 6 challenge — Los pedidos de Caro', () => {
  const CARO_ASKS = '¿Ya están mis pedidos? 👀';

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

  it('Caro asks when they are back; the count answers her in «Tickets» (no question)', () => {
    const play = restoredStaging();
    const asked = saidSince(play, 0);
    expect(asked.at(-1)).toBe(CARO_ASKS);
    expect(pending(play)).toBeUndefined();
    const waited = after(play, [{ wait: 61_000 }]);
    expect(waited.said).toEqual(['¿Y cuántos hay? Contalos antes de decirle que sí.']);
    const since = play.state.transcript.length;
    const next = playAll(play, [COUNT6('lumen-db')]);
    const lines = next.state.transcript
      .slice(since)
      .flatMap((e) => (e.kind === 'message' ? [e] : []));
    expect(lines[0]).toMatchObject({
      to: TICKETS,
      text: 'Caro, ya está: los recuperamos de un backup.',
    });
    expect(lines[1]).toMatchObject({
      to: TICKETS,
      text: '¡Están los 12! 🙌 La próxima, avísenme antes 😅',
    });
    expect(completed(next, CHALLENGE6)).toBe(true);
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

  it('a count typed inside an exec -it session answers Caro too', () => {
    const inside = playAll(restoredStaging(), [
      'docker exec -it lumen-db sh',
      `mysql ${ROOT} -e "SELECT COUNT(*) FROM lumen.orders"`,
    ]);
    expect(completed(inside, CHALLENGE6)).toBe(true);
  });

  it('an order placed on staging after the restore: 13, and the challenge still completes', () => {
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
    expect(completed(counted, CHALLENGE6)).toBe(true);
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
    const prod = playAll(reach6(M62), ['exit', 'ssh prod-01', 'docker rm -f lumen-web']);
    expect(prod.output).toBe(STOPPED);
    const stg = playAll(reach6(M61), ['ssh staging-01', 'docker rm -f lumen-web']);
    expect(stg.output).toBe('lumen-web\n');
  });
});

describe('Act 6 close — the Wiki', () => {
  it('W9 to W11 applied with one line, no question; the act closes', () => {
    const start = reach6(WIKI6);
    expect(effects(start)).toEqual(expect.arrayContaining(['wiki.w9', 'wiki.w10', 'wiki.w11']));
    const { play, said } = after(start, EXPECTED6[WIKI6] ?? []);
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

describe('Act 6 v0.19: the evidence guard and the files', () => {
  const EVIDENCE =
    '¡Pará! El cambio puede estar bien, pero si lo recreás ahora se va la evidencia. Primero, qué pasó.';
  const COMPOSE = '/srv/lumen/compose.yaml';
  const FORCE = 'docker compose up -d --force-recreate db';

  it("recreating staging's lumen-db before its init lines were read is stopped; after, it runs", () => {
    const { play, said } = after(reach6(M61), ['ssh staging-01', 'cd /srv/lumen', FORCE]);
    expect(play.output).toBe(STOPPED);
    expect(said).toEqual([EVIDENCE]);
    const read = after(play, ['docker logs lumen-db', FORCE]);
    expect(read.play.output).not.toBe(STOPPED);
    expect(read.said).not.toContain(EVIDENCE);
    // Through compose.yaml too: `db` would be recreated by the change.
    const edited = after(reach6(M61), [
      'ssh staging-01',
      'cd /srv/lumen',
      { edit: [COMPOSE, (text) => text.replace('./seed:', './otra:')] },
      'docker compose up -d',
    ]);
    expect(edited.said).toContain(EVIDENCE);
  });

  it('a restart runs, a plain up -d runs, and prod is not affected', () => {
    for (const line of ['docker restart lumen-db', 'docker compose up -d']) {
      const { play, said } = after(reach6(M61), ['ssh staging-01', 'cd /srv/lumen', line]);
      expect(play.output, line).not.toBe(STOPPED);
      expect(said, line).not.toContain(EVIDENCE);
    }
    const prod = after(reach6(M61), ['ssh prod-01', 'cd /srv/lumen', FORCE]);
    expect(prod.said).not.toContain(EVIDENCE);
  });

  it('a broken compose.yaml or an emptied variable gets a line on both hosts', () => {
    for (const host of ['prod-01', 'staging-01']) {
      const start = playAll(reach6(M61), [`ssh ${host}`]);
      const broken = after(start, [
        { edit: [COMPOSE, (text) => text.replace('services:', 'services')] },
      ]);
      expect(broken.said, host).toEqual([
        'Ese archivo así no lo lee Compose. Desde `/srv/lumen`, `docker compose config` te dice qué no entiende, y dónde.',
      ]);
      const empty = after(start, [
        {
          edit: ['/srv/lumen/.env', (text) => text.replace(/^DB_PASSWORD=.*$/m, 'DB_PASSWORD=')],
        },
      ]);
      expect(empty.said, host).toEqual([
        'Ojo: en el `.env` quedó `DB_PASSWORD` sin valor. ¿Quién la usa?',
      ]);
    }
  });
});
