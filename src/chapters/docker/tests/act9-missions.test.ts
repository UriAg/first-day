/**
 * Act 9 scenario tests: M9.1–M9.4, the challenge and the Wiki close (the chapter's last), with the
 * act's guards and reactions, played over a real workstation (prod-01 with `sudo`, staging-01)
 * with the mission engine. Source: chapters/docker/script.md, section 12: "Act 9 conventions
 * (engine)" and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { MIB } from '../../../simulators/docker';
import {
  CHALLENGE9,
  GUARD8_DEPS_TEXT,
  GUARD8_DIRECT_TEXT,
  M91,
  M92,
  M93,
  M94,
  WIKI9,
  act9,
  limitsApplied,
  memoryUpdate,
  recosCapped,
} from '../acts/act9';
import { dockerChapter, isLastAct } from '../index';
import { MANUAL } from '../manual';
import { wikiEditsFor, wikiSource } from '../wiki';
import { act9World } from '../world/act9';
import { MEM_LIMITS_COMMENT, applyEffect, readFile } from '../world/effects';
import { serverFiles } from '../world/files';
import { createFS } from '../../../simulators/shell';
import {
  EXPECTED9,
  linesSince,
  missionId,
  pending,
  playAll,
  reach9,
  saidSince,
  startAct9,
  type Action,
  type Play,
} from './harness';

const STOPPED = 'simulador: Lucía te frenó antes de que corriera: no se ejecutó.\n';

function after(play: Play, actions: Action[]): { play: Play; said: string[] } {
  const since = play.state.transcript.length;
  const next = playAll(play, actions);
  return { play: next, said: saidSince(next, since) };
}

const completed = (play: Play, id: string) => play.state.completed.includes(id);
const effects = (play: Play) =>
  play.state.transcript.flatMap((e) => (e.kind === 'effect' ? [e.effect] : []));
const open = (play: Play) => pending(play)?.open === true;
const options = (play: Play) => {
  const q = pending(play);
  return q?.open ? q.options : [];
};
const world = (play: Play) => play.ws.remote.world;
const file = (play: Play, path: string) => readFile(play.ws.remote.host.fs, path) ?? '';
const container = (play: Play, name: string) => world(play).containers.find((c) => c.name === name);

/** Plays are immutable: each mission's start is computed once. */
const memo = <T>(make: () => T): (() => T) => {
  let value: T | undefined;
  return () => (value ??= make());
};
const atM91 = memo(() => playAll(startAct9(), ['ssh prod-01']));
const atM92 = memo(() => reach9(M92));
const atM93 = memo(() => reach9(M93));
const atM94 = memo(() => reach9(M94));
/** M9.4 after Lucía's edit, in `/srv/lumen`. */
const edited = memo(() =>
  playAll(atM94(), ['docker stats --no-stream', { answer: ['m94-db', '1g'] }, 'cd /srv/lumen']),
);
const atChallenge = memo(() => reach9(CHALLENGE9));
const atWiki = memo(() => reach9(WIKI9));

describe('Act 9 — wiring', () => {
  it("is the chapter's last act, after Act 8, with its intro, premise and assumes", () => {
    const ids = dockerChapter.acts.map((a) => a.id);
    expect(ids.at(-1)).toBe('act9');
    expect(ids.indexOf('act9')).toBe(ids.indexOf('act8') + 1);
    expect(isLastAct(ids.indexOf('act9'))).toBe(true);
    expect(act9.title).toBe('Acto 9 — Sin techo');
    expect(act9.intro).toBe('El jueves');
    expect(act9.premise).toMatch(/^Jueves\. A la mañana Nico deployó la v2\.2/);
    expect(act9.assumes).toMatch(/^Este acto asume que ya sabés usar `docker ps`/);
    expect(act9.estimatedMinutes).toBe(27);
  });

  it("starts with every Manual entry up to Act 8, and gives Act 9's along the way", () => {
    expect(act9.manual).toEqual(MANUAL.filter((e) => e.act <= 8).map((e) => e.id));
    const given = act9.missions.flatMap((m) => m.manual ?? []);
    expect(given).toEqual([
      'no-limit',
      'kernel-log',
      'global-oom',
      'memory-over-time',
      'live-limit',
      'limits-for-all',
      'node-memory',
    ]);
    for (const id of given) expect(MANUAL.find((e) => e.id === id)?.act).toBe(9);
  });

  it('declares its Map pieces', () => {
    expect(act9.mapStart).toContain('act8-done');
    expect(act9.mapStart).toContain('act9');
    expect(act9.missions.flatMap((m) => m.mapReveal ?? [])).toEqual([
      'act9-restarts',
      'act9-replay',
      'act9-live-limit',
      'act9-ceilings',
    ]);
    expect(act9.mapReveal).toEqual(['act9-done']);
  });

  it('the Wiki starts at W1–W15, «hace 1 día»', () => {
    const edits = wikiEditsFor('act9', []);
    expect(edits.map((e) => e.effect)).toContain('wiki.w15');
    expect(edits.map((e) => e.effect)).not.toContain('wiki.w16');
    const page = wikiSource(edits, act9World().now);
    expect(page).toContain('Última edición: hace 1 día');
    expect(page).not.toContain('- **Memoria:**');
    // The first test to build the Act 9 snapshot pays for it.
  }, 30_000);

  it("Lucía's edit gives every service a mem_limit, the worker's unchanged", () => {
    const { files, dirs, meta } = serverFiles('act9');
    const fs = applyEffect(createFS(files, dirs, meta), 'compose.mem-limits', act9World().now);
    const compose = readFile(fs, '/srv/lumen/compose.yaml') ?? '';
    expect(compose).toContain(MEM_LIMITS_COMMENT.trimEnd());
    expect(compose.indexOf(MEM_LIMITS_COMMENT.trimEnd())).toBeLessThan(
      compose.indexOf('services:'),
    );
    for (const limit of ['128m', '256m', '1g']) expect(compose).toContain(`mem_limit: ${limit}`);
    expect(compose.match(/mem_limit: /g)).toHaveLength(7);
    expect(compose.match(/mem_limit: 512m/g)).toHaveLength(3);
  });

  it("reads docker update's memory flags in every form", () => {
    expect(memoryUpdate(['docker', 'update', '-m', '512m', 'lumen-recos'])).toEqual({
      memory: 512 * MIB,
      containers: ['lumen-recos'],
    });
    expect(
      memoryUpdate(['docker', 'container', 'update', '--memory=1g', '--memory-swap=-1', 'x']),
    ).toEqual({ memory: 1024 * MIB, swap: -1, containers: ['x'] });
    expect(memoryUpdate(['docker', 'update', '--cpus', '2', 'x'])).toBeNull();
  });
});

describe('M9.1 — Se arregló sola', () => {
  it('expected path, without hints', () => {
    const play = playAll(startAct9(), EXPECTED9[M91] ?? []);
    expect(completed(play, M91)).toBe(true);
    expect(play.state.hints[M91] ?? 0).toBe(0);
    expect(missionId(play)).toBe(M92);
  });

  it('jump variants: Caro and Lucía introduce themselves in an empty Charla', () => {
    const said = saidSince(startAct9(), 0);
    expect(said[0]).toBe(
      '¡Hola! Soy Caro, de Soporte. Hoy después del almuerzo la tienda anduvo lentísima, como media hora. Hubo compras que fallaron 😬',
    );
    expect(said).toContain(
      '¡Buenas! Te cuento: estuve toda la tarde en una reunión con Ventas y no vi nada 😅 Nadie tocó prod: el deploy de Nico fue a la mañana y anduvo bien.',
    );
  });

  it('question 1 waits for a listing with STATUS; question 2 for the logs and a limit sign', () => {
    expect(open(atM91())).toBe(false);
    let play = playAll(atM91(), ['docker ps', { answer: ['m91-found', 'policy'] }]);
    expect(pending(play)?.question.id).toBe('m91-why');
    expect(open(play)).toBe(false);
    play = playAll(play, ['docker logs lumen-recos']);
    expect(open(play)).toBe(false);
    // Alternative: the stats row is the limit sign (LIMIT is the server's RAM).
    play = playAll(play, ['docker stats --no-stream']);
    expect(open(play)).toBe(true);
    play = playAll(play, [{ answer: ['m91-why', 'memory-forgotten'] }]);
    expect(completed(play, M91)).toBe(true);
  });

  it('alternative: docker compose ps and a full inspect', () => {
    const play = playAll(atM91(), [
      'cd /srv/lumen',
      'docker compose ps',
      { answer: ['m91-found', 'policy'] },
      'docker compose logs recos',
      'docker inspect lumen-recos',
      { answer: ['m91-why', 'memory-forgotten'] },
    ]);
    expect(completed(play, M91)).toBe(true);
  });

  it('wrong answers get their replies', () => {
    const { said } = after(atM91(), ['docker ps', { answer: ['m91-found', 'by-hand'] }]);
    expect(said).toContain(
      'Un `docker restart` deja `RestartCount` en 0. Mirá cuánto dice su ficha.',
    );
  });

  it("trap: OOMKilled false gets Lucía's warning", () => {
    const { said } = after(atM91(), ["docker inspect -f '{{.State.OOMKilled}}' lumen-recos"]);
    expect(said).toContain(
      'Ojo: eso habla de la última vez que terminó, y Docker lo limpia cada vez que lo vuelve a arrancar. Como con el worker.',
    );
  });

  it("the API's logs show the symptoms", () => {
    const { said } = after(atM91(), ['docker logs lumen-api --since 1h']);
    expect(said).toContain(
      'Esos son los síntomas: la API esperando a la base. Pero la base no se cayó… ¿quién sí?',
    );
  });

  it('guard 6: restarting or recreating recos is stopped while it is evidence', () => {
    const text =
      '¡Pará! Si lo reiniciás, el contador vuelve a cero, y si lo recreás, se van sus logs: es lo único que Docker guarda de lo de hoy. Regla de oro número 1 😉';
    for (const line of [
      'docker restart lumen-recos',
      'cd /srv/lumen && docker compose restart',
      'cd /srv/lumen && docker compose up -d --force-recreate recos',
    ]) {
      const { play, said } = after(atM91(), [line]);
      expect(play.output).toBe(STOPPED);
      expect(said).toContain(text);
    }
    expect(container(atM91(), 'lumen-recos')?.state.restartCount).toBe(1);
  });

  it('guard 4: stopping recos is stopped', () => {
    const { play, said } = after(atM91(), ['docker stop lumen-recos']);
    expect(play.output).toBe(STOPPED);
    expect(said).toContain(
      'Sin recos, cada página de producto da error. Hay que ponerle techo, no apagarlo.',
    );
    expect(container(play, 'lumen-recos')?.state.status).toBe('running');
  });

  it('guard 3: no cleanup today, and no limit on the data', () => {
    for (const line of [
      'docker rmi lumen-recos:dev',
      'docker image prune -f',
      'docker system prune',
    ]) {
      const { play, said } = after(atM91(), [line]);
      expect(play.output).toBe(STOPPED);
      expect(said).toContain('Hoy no estamos limpiando 😉');
    }
    const { play, said } = after(atM91(), ['docker update --memory 256m lumen-db']);
    expect(play.output).toBe(STOPPED);
    expect(said[0]).toMatch(/^¡Pará! Esos guardan datos/);
    expect(container(play, 'lumen-db')?.config.memoryLimit).toBe(0);
  });

  it('guard 7: rebooting the server is stopped', () => {
    for (const line of ['sudo reboot', 'sudo systemctl reboot', 'sudo shutdown -r now']) {
      const { play, said } = after(atM91(), [line]);
      expect(play.output).toBe(STOPPED);
      expect(said).toContain(
        'Reiniciar el server vacía la memoria, sí… y corta la tienda entera. Y en unas horas, lo mismo.',
      );
    }
  });

  it("the kernel log without sudo: the refusal, and Lucía's line once", () => {
    const { play, said } = after(atM91(), ['dmesg', 'journalctl -k', 'cat /var/log/kern.log']);
    expect(play.exitCode).toBe(1);
    expect(said.filter((s) => s.startsWith('El log del kernel es de root.'))).toHaveLength(1);
  });
});

describe('M9.2 — Lo que anotó el kernel', () => {
  it('expected path, without hints', () => {
    const play = playAll(atM92(), EXPECTED9[M92] ?? []);
    expect(completed(play, M92)).toBe(true);
  });

  it('question 1 waits for the kill line; question 2 for free', () => {
    expect(open(atM92())).toBe(false);
    let play = playAll(atM92(), ['sudo dmesg -T | grep -i oom']);
    expect(open(play)).toBe(true);
    play = playAll(play, [{ answer: ['m92-kernel', 'biggest'] }]);
    expect(pending(play)?.question.id).toBe('m92-slow');
    expect(open(play)).toBe(false);
    play = playAll(play, ['free -m', { answer: ['m92-slow', 'one-memory'] }]);
    expect(completed(play, M92)).toBe(true);
  });

  it('alternative: kern.log with sudo', () => {
    const play = playAll(atM92(), ['sudo grep -i -A1 oom /var/log/kern.log']);
    expect(open(play)).toBe(true);
  });

  it('trap: blaming the database gets its reply', () => {
    const { said } = after(atM92(), [
      'sudo journalctl -k | grep -i oom',
      { answer: ['m92-kernel', 'db-asked'] },
    ]);
    expect(said.at(-1)).toMatch(/^Ese `connection` es un hilo de la base/);
  });

  it("matching the scope with recos's ID, and recos's new pid", () => {
    const { said } = after(atM92(), [
      'sudo journalctl -k | grep -i oom',
      "docker inspect -f '{{.Id}}' lumen-recos",
      "docker inspect -f '{{.State.Pid}}' lumen-recos",
    ]);
    expect(said.some((s) => s.startsWith('Eso: el `docker-<id>.scope` del log'))).toBe(true);
    expect(said.some((s) => s.startsWith('Ese es el `node` de ahora'))).toBe(true);
  });
});

describe('M9.3 — ¿Y a la noche?', () => {
  it('expected path, without hints: the update kills recos at once', () => {
    const { play, said } = after(atM93(), EXPECTED9[M93] ?? []);
    expect(completed(play, M93)).toBe(true);
    expect(recosCapped(world(play))).toBe(true);
    expect(said).toContain(
      '¿Viste? Murió en el acto, como dijimos, contra su techo (`Memory cgroup out of memory` en el log del kernel), y nadie más se enteró. Docker ya lo levantó, vacío y con los 512.',
    );
  });

  it('two snapshots: one is not enough, nor two 10 s apart', () => {
    let play = playAll(atM93(), ['docker stats --no-stream']);
    expect(open(play)).toBe(false);
    play = playAll(play, [{ wait: 10_000 }, 'docker stats --no-stream lumen-recos']);
    expect(open(play)).toBe(false);
    play = playAll(play, [{ wait: 25_000 }, "docker stats --no-stream --format '{{.MemUsage}}'"]);
    expect(open(play)).toBe(true);
  });

  it('a restart between the snapshots is not the same run', () => {
    const play = playAll(atM93(), [
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker restart lumen-recos',
      'docker stats --no-stream',
    ]);
    expect(open(play)).toBe(false);
  });

  it("the «small» option names the last snapshot's size", () => {
    const play = playAll(atM93(), [
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
    ]);
    const small = options(play).find((o) => o.id === 'small');
    expect(small?.text).toMatch(/^No: usa unos \d+0 MB, es poco al lado de 8 GB$/);
  });

  it('capped before answering: Lucía notices', () => {
    const { said } = after(atM93(), [
      'docker update --memory 512m --memory-swap 512m lumen-recos',
      { wait: 3_000 },
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
      { answer: ['m93-again', 'growing'] },
    ]);
    expect(said).toContain(
      'Y ya le pusiste techo: te adelantaste 😉 512 MB, en caliente. El archivo lo preparo yo, con calma. Y le aviso a Nico.',
    );
  });

  it('emptied, then capped under its usage: no death, the other closing', () => {
    const { play, said } = after(atM93(), [
      'docker restart lumen-recos',
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
      { answer: ['m93-again', 'growing'] },
      'docker update --memory 512m --memory-swap 512m lumen-recos',
    ]);
    expect(said).toContain(
      'Lo vaciaste: arranca de cero y ganamos unas horas. Pero sin techo, vuelve a crecer igual.',
    );
    expect(completed(play, M93)).toBe(true);
    expect(said.some((s) => s.startsWith('Listo. Cuando llegue a ese techo'))).toBe(true);
  });

  it('a limit too low, too high or too small to start gets its line', () => {
    expect(after(atM93(), ['docker update -m 128m --memory-swap 128m lumen-recos']).said).toContain(
      'Muy finito: así se va a morir cada pocos minutos, como el worker en su loop. Probá 512.',
    );
    expect(after(atM93(), ['docker update -m 2g --memory-swap 2g lumen-recos']).said).toContain(
      'Con eso protege poco: sigue pudiendo comerse buena parte del server. 512, como el worker.',
    );
    expect(after(atM93(), ['docker update -m 20m --memory-swap 20m lumen-recos']).said).toContain(
      'No llega ni a arrancar: queda en loop y cada página de producto da error. Dale 512.',
    );
  });

  it('recreating recos instead gets its line', () => {
    const { said } = after(atM93(), ['cd /srv/lumen', 'docker compose up -d recos']);
    expect(said).toContain(
      'Recrearlo lo arma con lo que dice el archivo, y el archivo todavía no tiene techo para recos. Para hoy, en caliente: `update`.',
    );
  });

  it("guard 4: a limit under the API's usage is stopped; above it runs", () => {
    const low = after(atM93(), ['docker update --memory 10m --memory-swap 10m lumen-api']);
    expect(low.play.output).toBe(STOPPED);
    expect(low.said[0]).toMatch(/^¡Pará! Ese ya usa más que eso/);
    const high = after(atM93(), ['docker update --memory 1g --memory-swap 1g lumen-api']);
    expect(high.play.output).not.toBe(STOPPED);
    expect(container(high.play, 'lumen-api')?.config.memoryLimit).toBe(1024 * MIB);
  });
});

describe('M9.4 — Un techo para cada uno', () => {
  it('expected path, without hints', () => {
    const { play, said } = after(atM94(), EXPECTED9[M94] ?? []);
    expect(completed(play, M94)).toBe(true);
    expect(limitsApplied(world(play))).toBe(true);
    expect(container(play, 'lumen-db')?.config.memoryLimit).toBe(0);
    expect(effects(play)).toContain('compose.mem-limits');
    expect(said.some((s) => s.startsWith('Bien el `--no-deps`'))).toBe(true);
    expect(play.state.manual).toContain('node-memory');
  });

  it("the question waits for the database's usage", () => {
    expect(open(atM94())).toBe(false);
    expect(open(playAll(atM94(), ['docker stats --no-stream lumen-db']))).toBe(true);
  });

  it('wrong limits get their replies, and no edit', () => {
    const { play, said } = after(atM94(), [
      'docker stats --no-stream',
      { answer: ['m94-db', '256m'] },
    ]);
    expect(said.at(-1)).toMatch(/^La base ya usa unos 385 MB/);
    expect(effects(play)).not.toContain('compose.mem-limits');
  });

  it('the edit: the file carries every limit', () => {
    const compose = file(edited(), '/srv/lumen/compose.yaml');
    expect(compose).toContain('mem_limit: 1g');
    expect(compose.match(/mem_limit: /g)).toHaveLength(7);
  });

  it('guard 8, pulled in as dependencies: the deploy command is stopped', () => {
    for (const line of [
      'docker compose up -d --wait api worker',
      'docker compose up -d web api worker recos',
    ]) {
      const { play, said } = after(edited(), [line]);
      expect(play.output).toBe(STOPPED);
      expect(said).toEqual([GUARD8_DEPS_TEXT]);
    }
  });

  it('guard 8, plain or named: the other text', () => {
    for (const line of ['docker compose up -d', 'docker compose up -d db']) {
      const { play, said } = after(edited(), [line]);
      expect(play.output).toBe(STOPPED);
      expect(said).toEqual([GUARD8_DIRECT_TEXT]);
    }
  });

  it('guard 8 is off before the edit', () => {
    const { said } = after(atM94(), ['cd /srv/lumen', 'docker compose up -d --wait api worker']);
    expect(said).not.toContain(GUARD8_DEPS_TEXT);
  });

  it('after guard 8, the closing skips the --no-deps line', () => {
    const { play, said } = after(edited(), [
      'docker compose up -d web api worker recos',
      'docker compose up -d --no-deps web api worker recos',
      { wait: 6_000 },
      'docker stats --no-stream',
    ]);
    expect(completed(play, M94)).toBe(true);
    expect(said.some((s) => s.startsWith('Bien el `--no-deps`'))).toBe(false);
    expect(said.some((s) => s.startsWith('Contenido 👌'))).toBe(true);
  });

  it('not complete until the limits are seen', () => {
    const play = playAll(edited(), [
      'docker compose up -d --no-deps web api worker recos',
      { wait: 6_000 },
    ]);
    expect(limitsApplied(world(play))).toBe(true);
    expect(completed(play, M94)).toBe(false);
  });

  it('leaving one out gets its line', () => {
    const { said } = after(edited(), ['docker compose up -d --no-deps api worker recos']);
    expect(said).toContain('Falta `web`: a ese no le llegó. Nombralo también.');
  });

  it('a restart instead, and a limit changed by hand, get their lines', () => {
    expect(after(edited(), ['docker compose restart worker']).said).toContain(
      'Reiniciar no le cambia la configuración, ya lo sabés: la memoria se fija al crear el contenedor.',
    );
    const play = playAll(edited(), [
      'docker compose up -d --no-deps web api worker recos',
      { wait: 6_000 },
    ]);
    const { play: changed, said } = after(play, [
      'docker update -m 400m --memory-swap 400m lumen-worker',
    ]);
    expect(said.some((s) => s.startsWith('Ese techo lo cambiaste a mano'))).toBe(true);
    expect(limitsApplied(world(changed))).toBe(false);
  });

  it("reading the leak first: Nico's line notices", () => {
    const { said } = after(atM94(), [
      'cat /srv/build/lumen/recos/server.js',
      ...(EXPECTED9[M94] ?? []),
    ]);
    expect(said.some((s) => s.endsWith('Y veo que ya lo leíste 🙈'))).toBe(true);
  });
});

describe('Challenge — Que deje de crecer', () => {
  it('expected path, without hints, in the team channel', () => {
    const since = atChallenge().state.transcript.length;
    const play = playAll(atChallenge(), EXPECTED9[CHALLENGE9] ?? []);
    expect(completed(play, CHALLENGE9)).toBe(true);
    expect(container(play, 'lumen-recos')?.config.memoryLimit).toBe(512 * MIB);
    const all = linesSince(play, since);
    const end = all.findIndex((l) => l.text.startsWith('Nada que perdonar'));
    const lines = all.slice(0, end + 1);
    expect(end).toBeGreaterThan(0);
    expect(lines.every((l) => l.to === 'plataforma')).toBe(true);
  });

  it('the trigger: Nico pushed the fix and Lucía wrote its tag', () => {
    expect(effects(atChallenge())).toContain('compose.recos-f2d7a60');
    expect(file(atChallenge(), '/srv/lumen/compose.yaml')).toContain('lumen-recos:f2d7a60');
  });

  const built = memo(() =>
    playAll(atChallenge(), [
      'cd /srv/build/lumen',
      'git pull',
      'cd recos',
      'docker build -t lumen-recos:f2d7a60 .',
      'cd /srv/lumen',
      'docker compose up -d recos',
      { wait: 3_000 },
    ]),
  );

  it('the question waits for two snapshots of the new run and a death check', () => {
    let play = playAll(built(), [
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
    ]);
    expect(open(play)).toBe(false);
    // Alternative: its RestartCount instead of the kernel log.
    play = playAll(play, ["docker inspect -f '{{.RestartCount}}' lumen-recos"]);
    expect(open(play)).toBe(true);
    const killed = options(play).find((o) => o.id === 'killed');
    expect(killed?.text).toMatch(/^No crece, pero el kernel lo mató a las \d\d:\d\d$/);
  });

  it('a kernel read that starts after the deploy does not count', () => {
    const play = playAll(built(), [
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
      'sudo journalctl -k --since "10 sec ago"',
    ]);
    expect(open(play)).toBe(false);
  });

  it('deploying before the image exists gets its line', () => {
    const { said } = after(atChallenge(), ['cd /srv/lumen', 'docker compose up -d recos']);
    expect(said).toContain('Primero la imagen 😉 Acá no hay registry: se construye en prod-01.');
  });

  it('building before pulling: the tag would lie', () => {
    const { play, said } = after(atChallenge(), [
      'cd /srv/build/lumen/recos',
      'docker build -t lumen-recos:f2d7a60 .',
    ]);
    expect(play.output).toBe(STOPPED);
    expect(said[0]).toMatch(/^¡Pará! Ese tag dice un commit/);
  });

  it('wrong folder, no tag, latest: their lines', () => {
    const pulled = playAll(atChallenge(), ['cd /srv/build/lumen', 'git pull']);
    expect(after(pulled, ['cd api', 'docker build -t lumen-recos:f2d7a60 .']).said).toContain(
      'Esa es la carpeta de la API 🙂 recos está en `recos/`.',
    );
    expect(after(pulled, ['cd recos', 'docker build .']).said).toContain('¿Y su nombre? 😉');
    expect(after(pulled, ['cd recos', 'docker build -t lumen-recos:latest .']).said).toContain(
      '`latest` se volvió a mover 😉',
    );
  });

  it('deploying around recos, and taking its limit off, get their lines', () => {
    expect(
      after(atChallenge(), ['cd /srv/lumen', 'docker compose up -d --no-deps api']).said,
    ).toContain('recos no estaba en la lista 😉');
    expect(
      after(atChallenge(), ['docker update -m 4g --memory-swap 4g lumen-recos']).said,
    ).toContain('¿Y el techo? 😉');
  });

  it('a local OOM, seen: recos dies against its limit and nobody else notices', () => {
    const { play, said } = after(atChallenge(), [{ wait: 22 * 60_000 }, 'docker ps']);
    expect(container(play, 'lumen-api')?.state.status).toBe('running');
    expect(said).toContain(
      '¿Viste? Se murió recos, contra su techo, y nadie más se enteró. Eso es lo que queríamos: que pierda solo él.',
    );
  }, 60_000);

  it("Nico's question: removing the limit is the wrong answer", () => {
    const play = playAll(atChallenge(), (EXPECTED9[CHALLENGE9] ?? []).slice(0, -1));
    const { said } = after(play, [{ answer: ['ch9-limit', 'fixed'] }]);
    expect(said).toContain(
      'Hoy no. ¿Y el próximo bug? El techo no es por este error, es por el siguiente.',
    );
    expect(completed(play, CHALLENGE9)).toBe(false);
  });
});

describe('Act close — the Wiki (W16–W17)', () => {
  it('W17 at the open, W16 with the answer, and the chapter ends', () => {
    expect(effects(atWiki())).toContain('wiki.w17');
    const { play, said } = after(atWiki(), EXPECTED9[WIKI9] ?? []);
    expect(effects(play)).toContain('wiki.w16');
    expect(play.state.finished).toBe(true);
    expect(said).toContain('Y alertas de memoria: a la lista 😅');
    expect(said.at(-1)).toMatch(/^Esta noche les pongo el techo a la base y a redis/);
    const page = wikiSource(
      wikiEditsFor('act9', [
        { effect: 'wiki.w17', at: act9World().now },
        { effect: 'wiki.w16', at: act9World().now },
      ]),
      act9World().now,
    );
    expect(page).toContain('- **Memoria:** todo servicio lleva `mem_limit`');
    expect(page).toContain('| La tienda se arrastra, o un contenedor se reinició solo |');
  });
});
