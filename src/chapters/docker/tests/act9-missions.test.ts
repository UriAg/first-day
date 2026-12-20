/**
 * Act 9 scenario tests: M9.1–M9.4, the challenge and the Wiki close (the chapter's last), with the
 * act's guards and reactions, played over a real workstation (prod-01 with `sudo`, staging-01)
 * with the mission engine. Source: chapters/docker/script.md, section 12: "Act 9 conventions
 * (engine)" and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { requestHint, shownHints } from '../../../engine';
import { MIB } from '../../../simulators/docker';
import {
  CHALLENGE9,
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
import {
  COMPOSE_PATH,
  MEM_LIMITS_COMMENT,
  addDbMemLimit,
  applyEffect,
  readFile,
} from '../world/effects';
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
const STATEMENT =
  'Ahí está: a recos lo crearon a la mañana con el deploy, y está arriba desde poco antes de las tres. Algo lo tiró y Docker lo volvió a arrancar. ¿Qué lo tiró?';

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
/** The user's `db` line (D247), as the hints give it. */
const DB_LINE: Action = { edit: [COMPOSE_PATH, addDbMemLimit] };
/** M9.4 with the user's `db` line saved and Lucía's two lines said. */
const written = memo(() => playAll(edited(), [DB_LINE, { wait: 9_000 }]));
const atChallenge = memo(() => reach9(CHALLENGE9));
const hintsFor = (play: Play) => shownHints(dockerChapter, play.state, world(play));
const hint = (play: Play, n: number): Play => {
  let next = play;
  for (let i = 0; i < n; i++) next = { ...next, state: requestHint(dockerChapter, next.state) };
  return next;
};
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
    for (const limit of ['128m', '256m']) expect(compose).toContain(`mem_limit: ${limit}`);
    // D242, D247: the database's line is the user's.
    expect(compose).not.toContain('mem_limit: 1g');
    expect(compose.match(/mem_limit: /g)).toHaveLength(6);
    expect(compose.match(/mem_limit: 512m/g)).toHaveLength(3);
    const both = readFile(applyEffect(fs, 'compose.db-mem-limit', act9World().now), COMPOSE_PATH);
    expect(both?.match(/mem_limit: /g)).toHaveLength(7);
    expect(both).toMatch(/ {2}db:\n(?: {4}.*\n)*? {4}mem_limit: 1g\n/);
  });

  it('D236: the preview names the symptom, not the cause', () => {
    expect(act9.preview?.summary).toBe(
      'La tienda se arrastró media hora y volvió sola, sin que nadie tocara nada. Averiguás qué pasó antes de que se repita a la noche.',
    );
  });

  it('D221: act-wide reactions and guards are said in «Devs»', () => {
    const kernel = after(atM91(), ['dmesg']);
    expect(
      kernel.play.state.transcript.findLast(
        (e) => e.kind === 'message' && e.text.startsWith('El log del kernel es de root.'),
      ),
    ).toMatchObject({ to: 'plataforma' });
    const guarded = after(atM91(), ['sudo reboot']);
    expect(guarded.play.output).toBe(STOPPED);
    expect(guarded.play.state.transcript.filter((e) => e.kind === 'message').at(-1)).toMatchObject({
      from: 'lucia',
      to: 'plataforma',
    });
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

  it('D218, D221: Caro in «Tickets», answered there; Lucía’s private part in «Devs»', () => {
    expect(linesSince(startAct9(), 0)).toEqual([
      {
        from: 'caro',
        text: '¡Hola! 👋 Hoy después del almuerzo la tienda anduvo lentísima, como media hora. Hubo compras que fallaron 😬',
        to: 'tickets',
      },
      {
        from: 'caro',
        text: 'Ahora anda bien, y nadie sabe por qué. ¿Lo pueden mirar?',
        to: 'tickets',
      },
      {
        from: 'lucia',
        text: 'Caro, estuve en una reunión con Ventas y no vi nada 😅 Ya lo miramos.',
        to: 'tickets',
      },
      {
        from: 'lucia',
        text: 'Nadie tocó prod: el deploy de Nico fue a la mañana y anduvo bien. Fijate en prod-01 qué pasó.',
        to: 'plataforma',
      },
    ]);
  });

  it('Lucía’s statement, which is also the question, is sent on the listing (D218)', () => {
    expect(pending(atM91())?.question.id).toBe('m91-why');
    expect(pending(atM91())?.asked).toBe(false);
    const listed = after(atM91(), ['docker ps']);
    expect(listed.said).toEqual([STATEMENT]);
    expect(linesSince(listed.play, atM91().state.transcript.length).at(-1)?.to).toBe('plataforma');
    expect(pending(listed.play)?.disabledText).toBe(
      'Vas a poder responder cuando hayas mirado sus logs y su ficha.',
    );
  });

  it('the question waits for the listing, the logs and a limit sign', () => {
    expect(open(atM91())).toBe(false);
    let play = playAll(atM91(), ['docker ps']);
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
      'docker compose logs recos',
      'docker inspect lumen-recos',
      { answer: ['m91-why', 'memory-forgotten'] },
    ]);
    expect(completed(play, M91)).toBe(true);
  });

  it('the right answer: the trimmed reply (D221)', () => {
    const ready = playAll(atM91(), (EXPECTED9[M91] ?? []).slice(0, -1));
    expect(after(ready, [{ answer: ['m91-why', 'memory-forgotten'] }]).said[0]).toBe(
      'Eso. El log se corta en seco, como el del worker. Pero Docker borra `OOMKilled` al rearrancarlo, y recos ni tiene límite. Docker ya no se acuerda: hay que mirar más abajo.',
    );
    expect(after(ready, [{ answer: ['m91-why', 'over-limit'] }]).said).toEqual([
      '¿Qué límite? `HostConfig.Memory` en `0` quiere decir que no tiene.',
    ]);
  });

  it("trap: OOMKilled false gets Lucía's warning", () => {
    const { said } = after(atM91(), ["docker inspect -f '{{.State.OOMKilled}}' lumen-recos"]);
    expect(said).toContain(
      'Ojo: eso habla de la última vez que terminó, y Docker lo limpia cada vez que lo vuelve a arrancar. Como con el worker.',
    );
  });

  it("the API's logs show the symptoms, only before Lucía's statement", () => {
    const SYMPTOMS =
      'Esos son los síntomas: la API esperando a la base. Pero la base no se cayó… ¿quién sí?';
    const { said } = after(atM91(), ['docker logs lumen-api --since 1h']);
    expect(said).toContain(SYMPTOMS);
    expect(after(atM91(), ['docker ps', 'docker logs lumen-api --since 1h']).said).not.toContain(
      SYMPTOMS,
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
    expect(pending(atM92())?.disabledText).toBe(
      'Vas a poder responder cuando hayas leído lo que anotó el kernel a esa hora.',
    );
    let play = playAll(atM92(), ['sudo dmesg -T | grep -i oom']);
    expect(open(play)).toBe(true);
    play = playAll(play, [{ answer: ['m92-kernel', 'biggest'] }]);
    expect(pending(play)?.question.id).toBe('m92-slow');
    expect(open(play)).toBe(false);
    play = playAll(play, ['free -m', { answer: ['m92-slow', 'one-memory'] }, { wait: 11_000 }]);
    expect(completed(play, M92)).toBe(true);
  });

  it('D218, D221: two-message replies; question 2 on the next command or 10 s', () => {
    const SLOW =
      '¿Y por qué se arrastró toda la tienda media hora antes, si el que crecía era recos?';
    const read = playAll(atM92(), ['sudo journalctl -k | grep -i oom']);
    const right = after(read, [{ answer: ['m92-kernel', 'biggest'] }]);
    expect(right.said).toEqual([
      'Eso: `Out of memory` a secas y `global_oom`: no se quedó sin memoria recos, sino todo el server. Sin límites, el kernel mata al que más usa: ese `node` de 6.4 GB era recos.',
      'Hoy el más grande era el culpable. Si la base hubiera sido más grande, moría la base.',
    ]);
    expect(pending(right.play)?.asked).toBe(false);
    expect(after(right.play, [{ wait: 8_000 }]).said).toEqual([]);
    expect(after(right.play, [{ wait: 11_000 }]).said).toEqual([SLOW]);
    const next = after(right.play, ['free -h']);
    expect(next.said).toEqual([SLOW]);
    expect(
      next.play.state.transcript.findLast((e) => e.kind === 'message' && e.text === SLOW),
    ).toMatchObject({ to: 'plataforma' });
    // The reply's two messages; M9.3 on the next command or 10 s after them (D238).
    const answered = after(next.play, [{ answer: ['m92-slow', 'one-memory'] }]);
    expect(answered.said).toEqual([
      'Eso. `buff/cache` es memoria que Linux usa de caché del disco. Antes de matar, el kernel la tira, y todos tienen que ir al disco a buscar lo que tenían a mano: se arrastra todo.',
      'Y `Swap` en `0B`: no hay de dónde más sacar. Cuando no queda caché para tirar, mata.',
    ]);
    expect(missionId(answered.play)).toBe(M92);
    expect(missionId(playAll(answered.play, [{ wait: 11_000 }]))).toBe(M93);
    expect(missionId(playAll(answered.play, ['docker ps']))).toBe(M93);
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
  it('D218: the opening is also the question; its disabled text', () => {
    const before = playAll(atM92(), EXPECTED9[M92]?.slice(0, -2) ?? []);
    const since = before.state.transcript.length;
    const start = playAll(before, [{ answer: ['m92-slow', 'one-memory'] }, { wait: 11_000 }]);
    expect(missionId(start)).toBe(M93);
    expect(saidSince(start, since).slice(-2)).toEqual([
      'Lo de las 14:52 ya pasó. Lo que me preocupa es esta noche, que hay más tráfico.',
      'Medí cómo viene recos ahora: ¿va a volver a pasar?',
    ]);
    expect(pending(start)?.disabledText).toBe(
      'Vas a poder responder cuando sepas si recos crece o se queda quieto.',
    );
  });

  it('after the right answer: one request, no «le aviso a Nico» (D218)', () => {
    const measured = playAll(atM93(), EXPECTED9[M93]?.slice(0, 3) ?? []);
    expect(after(measured, [{ answer: ['m93-again', 'growing'] }]).said).toEqual([
      'Eso. Una foto engaña; dos, no. Unos 20 MB por minuto: a la noche, con el pico, llena el server de nuevo.',
      'Ponele un techo ya, sin recrearlo: 512 MB, como el worker. Ojo: ya usa más, así que el kernel lo mata en el acto y Docker lo levanta vacío y con techo. Un segundo sin recomendaciones; prefiero eso a esta noche.',
    ]);
  });

  it('measuring, said (D239): «Esa es una foto» 10 s after the first snapshot, once', () => {
    const ONE = 'Esa es una foto. Medí de nuevo en un rato y compará.';
    const one = playAll(atM93(), ['docker stats --no-stream']);
    expect(after(one, [{ wait: 8_000 }]).said).not.toContain(ONE);
    expect(after(one, [{ wait: 11_000 }]).said).toEqual([ONE]);
    // Once: a second look 25 s later opens the question, and the line is not repeated.
    const grown = after(one, [{ wait: 11_000 }, { wait: 14_000 }, 'docker stats --no-stream']);
    expect(open(grown.play)).toBe(true);
    expect(grown.said.filter((l) => l === ONE)).toHaveLength(1);
    // Seen growing before 10 s passed since the trigger's snapshot: never said.
    const before: Action[] = [
      ...(EXPECTED9[M92]?.slice(0, -2) ?? []),
      'docker stats --no-stream',
      { wait: 25_000 },
      'docker stats --no-stream',
      { answer: ['m92-slow', 'one-memory'] },
      { wait: 11_000 },
      { wait: 15_000 },
    ];
    expect(saidSince(playAll(atM92(), before), 0)).not.toContain(ONE);
  });

  it('too soon (D239): a second look under 20 s; a third later opens it', () => {
    const SOON = 'Dale un poco más de tiempo entre una y otra.';
    const soon = after(atM93(), [
      'docker stats --no-stream lumen-recos',
      { wait: 5_000 },
      'docker stats --no-stream lumen-recos',
    ]);
    expect(soon.said).toEqual([SOON]);
    expect(open(soon.play)).toBe(false);
    // The earliest snapshot of the run counts as the first: 16 s more is enough.
    const later = playAll(soon.play, [{ wait: 16_000 }, 'docker stats --no-stream']);
    expect(open(later)).toBe(true);
  });

  it('seen recos grow at any point in the act (D239): snapshots before M9.3 count', () => {
    const early: Action[] = [
      ...(EXPECTED9[M92]?.slice(0, -2) ?? []),
      'docker stats --no-stream',
      { wait: 25_000 },
      'docker stats --no-stream',
      { answer: ['m92-slow', 'one-memory'] },
      { wait: 11_000 },
    ];
    const start = playAll(atM92(), early);
    expect(missionId(start)).toBe(M93);
    expect(open(start)).toBe(true);
  });

  it('M9.4 opens on the next command after the closing, or 10 s (D238)', () => {
    const closed = playAll(atM93(), EXPECTED9[M93]?.slice(0, -1) ?? []);
    expect(completed(closed, M93)).toBe(false);
    expect(missionId(playAll(closed, ['docker ps']))).toBe(M94);
    expect(missionId(playAll(closed, [{ wait: 11_000 }]))).toBe(M94);
  });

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
    expect(said).toContain('Y ya le pusiste techo: te adelantaste 😉 512 MB, en caliente.');
    expect(said.some((l) => l.includes('Y le aviso a Nico'))).toBe(false);
  });

  it('emptied, then capped under its usage: no death, the other closing', () => {
    const { play, said } = after(atM93(), [
      'docker restart lumen-recos',
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
      { answer: ['m93-again', 'growing'] },
      'docker update --memory 512m --memory-swap 512m lumen-recos',
      'docker ps',
    ]);
    expect(said).toContain(
      'Lo vaciaste: arranca de cero y ganamos unas horas. Pero sin techo, vuelve a crecer igual.',
    );
    expect(said).toContain('Ponele un techo ya, sin recrearlo: 512 MB, como el worker.');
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
    expect(file(play, '/srv/lumen/compose.yaml').match(/mem_limit: /g)).toHaveLength(7);
    expect(said.some((s) => s.startsWith('Bien el `--no-deps`'))).toBe(true);
    expect(said).toContain('Dame un minuto que miro el código 👀');
    expect(play.state.manual).toContain('node-memory');
  });

  it("the question waits for the database's usage, seen at any point in the act (D218)", () => {
    // The expected path's M9.3 snapshots include the database's row.
    expect(open(atM94())).toBe(true);
    const recosOnly = [
      'docker stats --no-stream lumen-recos',
      { wait: 60_000 },
      'docker stats --no-stream lumen-recos',
      { answer: ['m93-again', 'growing'] },
      'docker update --memory 512m --memory-swap 512m lumen-recos',
      { wait: 3_000 },
      'cd /srv/lumen',
    ] satisfies Action[];
    const start = reach9(M94, { [M93]: recosOnly });
    expect(missionId(start)).toBe(M94);
    expect(open(start)).toBe(false);
    expect(pending(start)?.disabledText).toBe(
      'Vas a poder responder cuando hayas visto cuánto usa la base.',
    );
    expect(open(playAll(start, ['docker stats --no-stream lumen-db']))).toBe(true);
  });

  it('the right answer: the reply and the user’s line; the two lines after the db line (D247)', () => {
    const { play, said } = after(atM94(), [{ answer: ['m94-db', '1g'] }]);
    expect(said).toEqual([
      'Eso: más del doble de lo que usa, para los picos. Con los demás suma 3.1 GB: entra holgada en los 8 del server.',
      'Los demás ya están en el archivo. El de la base, ponelo vos: un `mem_limit` abajo de `db`, con lo que dijimos.',
    ]);
    const saved = after(play, [DB_LINE]);
    expect(saved.play.output).toBe('');
    // The editor on compose.yaml here is not Lucía's file (D247).
    expect(saved.said).toEqual([
      'Listo, un `mem_limit` en cada servicio. Aplicalo ahora solo a los que no guardan datos: web, api, worker y recos. Si justo alguien carga una página, le falla, recarga y anda.',
    ]);
    expect(after(saved.play, [{ wait: 9_000 }]).said).toEqual([
      'La base y redis, esta noche tarde, con backup antes: recrear la base corta las compras unos segundos, y hay una sola. Con recos encerrado, aguantan quietas hasta entonces.',
    ]);
  });

  it('the db line in every form Compose reads as 1 GiB; deploy’s string with its remark', () => {
    for (const value of ['1G', '1gb', '1024m', '1073741824', "'1g'"]) {
      const { said } = after(edited(), [
        {
          edit: [
            COMPOSE_PATH,
            (c) => addDbMemLimit(c).replace('mem_limit: 1g', `mem_limit: ${value}`),
          ],
        },
      ]);
      expect(said[0], value).toMatch(/^Listo, un `mem_limit` en cada servicio/);
    }
    const deploy = after(edited(), [
      {
        edit: [
          COMPOSE_PATH,
          (c) =>
            c.replace(
              /^( {2}db:\n)/m,
              '$1    deploy:\n      resources:\n        limits:\n          memory: 1g\n',
            ),
        ],
      },
    ]);
    expect(deploy.said).toEqual([
      'También vale. En este archivo usamos `mem_limit`, como los demás: dejalo igual, así se lee parejo.',
      'Listo, un `mem_limit` en cada servicio. Aplicalo ahora solo a los que no guardan datos: web, api, worker y recos. Si justo alguien carga una página, le falla, recarga y anda.',
    ]);
  });

  it('the db line’s mistakes (D247): another value, the wrong service, inside environment', () => {
    const other = after(edited(), [
      { edit: [COMPOSE_PATH, (c) => addDbMemLimit(c).replace('mem_limit: 1g', 'mem_limit: 2g')] },
    ]);
    expect(other.said).toEqual(['Quedamos en 1g 😉']);
    const redis = after(edited(), [
      {
        edit: [
          COMPOSE_PATH,
          (c) => c.replace(/^( {2}redis:\n(?: {4}.*\n)*? {4}mem_limit: )256m$/m, '$11g'),
        ],
      },
    ]);
    expect(redis.said).toEqual([
      'Ese quedó en `redis`, no en la base. Fijate abajo de qué servicio lo pusiste.',
    ]);
    const env = after(edited(), [
      {
        edit: [
          COMPOSE_PATH,
          (c) => c.replace(/^( {6}MYSQL_ROOT_PASSWORD: .*\n)/m, '$1      mem_limit: 1g\n'),
        ],
      },
    ]);
    expect(env.said).toEqual([
      'Ojo: quedó adentro de `environment`. Así es una variable de entorno más, no un límite. ¿A qué altura va?',
    ]);
    // Not validated: 60 s of silence after a save.
    expect(after(env.play, [{ wait: 61_000 }]).said).toContain(
      '¿Pudiste? Es una línea, abajo de `db`, a la altura de su `image:`.',
    );
  });

  it('the db line at the wrong level: Compose’s schema errors and Lucía’s lines', () => {
    const top = after(edited(), [
      { edit: [COMPOSE_PATH, (c) => `${c}\nmem_limit: 1g\n`] },
      'docker compose config',
    ]);
    expect(top.play.exitCode).toBe(1);
    expect(top.said).toContain(
      'Quedó afuera de los servicios, y Compose no sabe de quién es. ¿A qué nivel van `image` y `environment`?',
    );
    const number = after(edited(), [
      {
        edit: [
          COMPOSE_PATH,
          (c) =>
            c.replace(
              /^( {2}db:\n)/m,
              '$1    deploy:\n      resources:\n        limits:\n          memory: 1073741824\n',
            ),
        ],
      },
      'docker compose config',
    ]);
    expect(number.play.output).toContain(
      'validating /srv/lumen/compose.yaml: services.db.deploy.resources.limits.memory must be a string',
    );
    expect(number.said).toContain(
      'Ahí Compose quiere el valor como texto, con unidad. ¿Cómo escribiste los demás techos?',
    );
  });

  it('hints before the db line (D247), then the mission’s', () => {
    const before = hintsFor(hint(edited(), 3));
    expect(before).toEqual([
      'Es una línea en el servicio de la base, a la misma altura que su `image:`.',
      '`nano /srv/lumen/compose.yaml`; abajo de `db:`, con la sangría de `image:`, agregá `mem_limit: 1g`. Guardá.',
      'Quedaría `db:`, después `image: mysql:8.0`, …, y `mem_limit: 1g` alineado con `image`. Guardá y cerrá.',
    ]);
    expect(hintsFor(hint(atM94(), 1))[0]).toBe(
      'Para decidir un techo, primero mirá cuánto usa. Después, el `compose.yaml`: ¿cómo se aplica un cambio del archivo solo a algunos servicios, y qué pasa con los que ellos necesitan?',
    );
  });

  it('the closing: Lucía’s handover, Nico 20 s later, the challenge on the next command', () => {
    const applied = playAll(written(), [
      'docker compose up -d --no-deps web api worker recos',
      { wait: 6_000 },
    ]);
    const closed = after(applied, ['docker stats --no-stream']);
    expect(closed.said).toEqual([
      'Bien el `--no-deps`: sin él, Compose recreaba también la base y redis, porque la API y el worker dependen de ellas y a ellas también les cambió el archivo.',
      'Contenido 👌 Si uno de estos se desboca, muere solo contra su techo y el resto ni se entera. Pero el techo no arregla la pérdida: la encierra. Nico, recos pierde memoria: ¿lo mirás?',
      // The wait, said (D239).
      'Dame un minuto que miro el código 👀',
    ]);
    expect(after(closed.play, [{ wait: 15_000 }]).said).toEqual([]);
    const nicoLines = after(closed.play, [{ wait: 21_000 }]);
    expect(nicoLines.said).toEqual([
      '🙈 Ya lo encontré: es mi caché. Cada entrada guarda una copia del catálogo entero, unos 300 KB, y nunca borro ninguna.',
      'Lo que no entendía es por qué Node no se cayó antes, si el heap tiene tope. Las copias son Buffers, y los Buffers viven fuera del heap: el tope nunca saltó. Ya lo arreglo.',
    ]);
    for (const e of nicoLines.play.state.transcript.slice(closed.play.state.transcript.length)) {
      if (e.kind === 'message') expect(e.to).toBe('plataforma');
    }
    expect(missionId(nicoLines.play)).toBe(M94);
    expect(missionId(playAll(nicoLines.play, ['docker ps']))).toBe(CHALLENGE9);
    expect(missionId(playAll(nicoLines.play, [{ wait: 46_000 }]))).toBe(CHALLENGE9);
  });

  it('D218, D221: a docker update matching the file is not a shortcut', () => {
    const byHand = playAll(written(), [
      'docker update -m 128m --memory-swap 256m lumen-web',
      'docker update -m 512m --memory-swap 1g lumen-api',
      'docker update -m 512m --memory-swap 1g lumen-recos',
      'docker stats --no-stream',
      { wait: 25_000 },
    ]);
    expect(limitsApplied(world(byHand))).toBe(true);
    expect(saidSince(byHand, 0).some((l) => l.startsWith('Contenido 👌'))).toBe(false);
    // Recreated from the file, it closes.
    const fixed = after(byHand, [
      'docker compose up -d --no-deps --force-recreate web api recos',
      { wait: 6_000 },
      'docker stats --no-stream',
    ]);
    expect(fixed.said.some((l) => l.startsWith('Contenido 👌'))).toBe(true);
  });

  it('D221: a docker update on the worker after the file breaks it until recreated', () => {
    const play = playAll(written(), [
      'docker update -m 512m --memory-swap 1g lumen-worker',
      'docker compose up -d --no-deps web api worker recos',
      { wait: 6_000 },
      'docker stats --no-stream',
      { wait: 25_000 },
    ]);
    expect(saidSince(play, 0).some((l) => l.startsWith('Contenido 👌'))).toBe(false);
  });

  it('wrong limits get their replies, and no edit', () => {
    const { play, said } = after(atM94(), [
      'docker stats --no-stream',
      { answer: ['m94-db', '256m'] },
    ]);
    expect(said.at(-1)).toMatch(/^La base ya usa unos 385 MB/);
    expect(effects(play)).not.toContain('compose.mem-limits');
  });

  it('the edit: Lucía’s six limits; the user’s db line makes seven', () => {
    const compose = file(edited(), '/srv/lumen/compose.yaml');
    expect(compose).not.toContain('mem_limit: 1g');
    expect(compose.match(/mem_limit: /g)).toHaveLength(6);
    expect(file(written(), '/srv/lumen/compose.yaml').match(/mem_limit: /g)).toHaveLength(7);
  });

  const CUT =
    'Uh, se recrearon también la base y redis 😬 Fueron unos segundos de compras cortadas, en plena tarde y sin backup antes.';
  const DEPS_DOUBT =
    'No las nombraste: ¿por qué las tocó Compose? Fijate de qué dependen la API y el worker en el `compose.yaml`.';
  const DEPS_WHY =
    'Eso: la API depende de la base y de redis, y a ellas también les cambió el archivo. Al nombrar la API, Compose recrea las dependencias que cambiaron. Con `--no-deps`, toca solo las que nombrás.';

  it('D242: the named up without --no-deps runs; db and redis recreated; the cost, the doubt, the why', () => {
    const db = container(written(), 'lumen-db')?.id;
    // Lucía speaks once the `up` is over (about 6 s from the recreation).
    const ran = after(written(), ['docker compose up -d web api worker recos', { wait: 7_000 }]);
    expect(ran.play.output).not.toBe(STOPPED);
    expect(ran.play.exitCode).toBe(0);
    expect(container(ran.play, 'lumen-db')?.id).not.toBe(db);
    expect(container(ran.play, 'lumen-db')?.config.memoryLimit).toBe(1024 * MIB);
    expect(ran.said).toEqual([CUT]);
    const doubt = after(ran.play, [{ wait: 5_000 }]);
    expect(doubt.said).toEqual([DEPS_DOUBT]);
    // The why after the user looks at depends_on…
    expect(after(doubt.play, ['cat compose.yaml']).said).toContain(DEPS_WHY);
    // …or 30 s later.
    expect(after(doubt.play, [{ wait: 25_000 }]).said).toEqual([]);
    expect(after(doubt.play, [{ wait: 31_000 }]).said).toContain(DEPS_WHY);
  });

  it('D242: a plain up gets the other doubt and why', () => {
    const ran = after(written(), ['docker compose up -d', { wait: 7_000 }, { wait: 5_000 }]);
    expect(ran.said).toEqual([
      CUT,
      'Un `up -d` así aplica todo lo que cambió en el archivo. ¿Qué más cambió, además de los cuatro?',
    ]);
    expect(after(ran.play, [{ wait: 31_000 }]).said).toContain(
      'Eso: `up -d` sin nombres recrea todo lo que difiere del archivo, la base y redis incluidas. Para aplicar solo algunos: nombrarlos, con `--no-deps`.',
    );
  });

  it('D242: only redis, before the db line: the lines name it alone', () => {
    const ran = after(edited(), [
      'docker compose up -d --wait api worker',
      { wait: 7_000 },
      { wait: 5_000 },
    ]);
    expect(ran.said.slice(0, 2)).toEqual([
      'Uh, se recreó también redis 😬 Fueron unos segundos de compras cortadas, en plena tarde y sin backup antes.',
      'No lo nombraste: ¿por qué lo tocó Compose? Fijate de qué dependen la API y el worker en el `compose.yaml`.',
    ]);
  });

  it('D242: the closing after the why, with its variant; the act ends with the other line', () => {
    const play = playAll(written(), [
      'docker compose up -d web api worker recos',
      { wait: 7_000 },
      { wait: 5_000 },
      'cat compose.yaml',
    ]);
    const { said } = after(play, ['docker stats --no-stream']);
    expect(said.slice(0, 3)).toEqual([
      'Bueno: la base y redis ya tienen su techo, aunque no a la hora que queríamos 😅',
      'Contenido 👌 Si uno de estos se desboca, muere solo contra su techo y el resto ni se entera. Pero el techo no arregla la pérdida: la encierra. Nico, recos pierde memoria: ¿lo mirás?',
      'Dame un minuto que miro el código 👀',
    ]);
    expect(said.some((s) => s.startsWith('Bien el `--no-deps`'))).toBe(false);
  });

  it('D242: in the challenge, an up that recreates them gets the challenge’s line', () => {
    const { said } = after(atChallenge(), [
      'git pull',
      'cd recos',
      'docker build -t lumen-recos:f2d7a60 .',
      'cd /srv/lumen',
      'docker compose up -d',
    ]);
    expect(said).toContain(
      'Uh, la base y redis 😬 Mismo corte de la tarde. ¿Qué le faltó a ese `up`?',
    );
    expect(said.some((l) => l.startsWith('Uh, se recrearon también'))).toBe(false);
  });

  it('D247: the editor on compose.yaml after Lucía’s edit gets no «lo toco yo» line', () => {
    const { said } = after(edited(), [DB_LINE]);
    expect(said.some((l) => l.includes('lo toco yo'))).toBe(false);
  });

  it('not complete until the limits are seen', () => {
    const play = playAll(written(), [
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
    const play = playAll(written(), [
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

  it('the trigger: Nico pushed the fix and Lucía wrote its tag; her lines merged (D218)', () => {
    const said = saidSince(atChallenge(), 0);
    expect(said.slice(-2)).toEqual([
      'Ya subí el arreglo 🙏 Con la v2.2 la API manda el carrito, así que casi cada pedido era una clave nueva. Ahora es una caché de 500 entradas, que borra las más viejas, y sin copias del catálogo.',
      'Ya puse `f2d7a60` en el `compose.yaml`. Construila y deployala vos, y confirmame dos cosas: que ya no crece y que no se murió desde el deploy.',
    ]);
    expect(pending(atChallenge())?.asked).toBe(false);
    expect(pending(atChallenge())?.disabledText).toBe(
      'Vas a poder responder cuando recos corra el arreglo, lo hayas medido y sepas si se murió desde el deploy.',
    );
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
    // Alternative: its RestartCount instead of the kernel log. The question is sent then (D218).
    const checked = after(play, ["docker inspect -f '{{.RestartCount}}' lumen-recos"]);
    expect(checked.said).toEqual(['¿Cómo quedó recos?']);
    play = checked.play;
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

  it('measured, not checked for a death: Lucía asks 30 s after the second snapshot (D221)', () => {
    const NUDGE = 'Que no crece, ya lo vi. ¿Y cómo sabés que no se murió desde el deploy?';
    const measured = playAll(built(), [
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
    ]);
    expect(after(measured, [{ wait: 20_000 }]).said).not.toContain(NUDGE);
    expect(after(measured, [{ wait: 31_000 }]).said).toContain(NUDGE);
    expect(
      after(measured, ['sudo journalctl -k | grep -i oom', { wait: 31_000 }]).said,
    ).not.toContain(NUDGE);
  });

  it('the closing: Nico and Lucía in «Devs», then Caro answered in «Tickets» (D218)', () => {
    const play = playAll(atChallenge(), EXPECTED9[CHALLENGE9] ?? []);
    const caro = play.state.transcript.findLast(
      (e) => e.kind === 'message' && e.text.startsWith('Caro, ya está'),
    );
    expect(caro).toMatchObject({
      from: 'lucia',
      to: 'tickets',
      text: 'Caro, ya está: un servicio se comía la memoria del server. Lo encerramos y Nico lo arregló 🙏',
    });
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
  it('W16’s decoy (D244): the act’s first instinct, right but not enough', () => {
    expect(options(atWiki()).map((o) => o.id)).toEqual(['logs-inspect', 'measure', 'more-memory']);
    expect(after(atWiki(), [{ answer: ['w16-runbook', 'logs-inspect'] }]).said).toEqual([
      'Sirve, pero hoy los dos se olvidaron de lo que pasó. ¿Quién se acordaba?',
    ]);
  });

  it('D242: when the database and Redis were recreated in the act, the last line says so', () => {
    const recreated = [
      'docker stats --no-stream',
      { answer: ['m94-db', '1g'] },
      DB_LINE,
      { wait: 9_000 },
      'docker compose up -d web api worker recos',
      { wait: 7_000 },
      { wait: 5_000 },
      'cat compose.yaml',
      'docker stats --no-stream',
      { wait: 21_000 },
      'cd /srv/build/lumen',
    ] satisfies Action[];
    const start = reach9(WIKI9, { [M94]: recreated });
    const { said } = after(start, EXPECTED9[WIKI9] ?? []);
    expect(said.at(-1)).toBe(
      'La base y redis ya tienen el suyo, así que prod-01 ya no depende de que nadie se desboque. Por hoy, listo: andá a descansar 😄',
    );
  });

  it('W17 at the open, W16 with the answer, and the chapter ends', () => {
    expect(effects(atWiki())).toContain('wiki.w17');
    const { play, said } = after(atWiki(), EXPECTED9[WIKI9] ?? []);
    expect(effects(play)).toContain('wiki.w16');
    expect(play.state.finished).toBe(true);
    expect(said).toContain('Y alertas de memoria: a la lista 😅');
    expect(said.at(-1)).toMatch(/^Esta noche les pongo el techo a la base y a redis/);
    expect(said.slice(-3, -1)).toEqual([
      'Y alertas de memoria: a la lista 😅',
      'Hace diez días mirabas `docker ps` por primera vez. Hoy bajaste hasta el kernel para entender por qué se cayó un contenedor 🙌',
    ]);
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
