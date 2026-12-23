/**
 * Act 9 scenario tests: M9.1–M9.4, the challenge and the Wiki close (the chapter's last), with the
 * act's guards and reactions, played over a real workstation (prod-01 with `sudo`, staging-01)
 * with the mission engine. Source: chapters/docker/script.md, section 12: "Act 9 conventions
 * (engine)" and each mission's "Executable detail".
 */
import { describe, expect, it } from 'vitest';
import { goalOf, requestHint, shownHints } from '../../../engine';
import { MIB } from '../../../simulators/docker';
import {
  CHALLENGE9,
  M91,
  M92,
  M93,
  M94,
  WIKI9,
  act9,
  memoryUpdate,
  recosCapped,
} from '../acts/act9';
import { lumenView } from '../acts/servers';
import { dockerChapter, isLastAct } from '../index';
import { MANUAL } from '../manual';
import { wikiEditsFor, wikiSource } from '../wiki';
import { act9World } from '../world/act9';
import {
  COMPOSE_PATH,
  MEM_LIMITS,
  addMemLimits,
  applyEffect,
  readFile,
  setRecosImage,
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
/** M9.4 with Lucía's two lines said, in `/srv/lumen`. */
const asked = memo(() => playAll(atM94(), ['cd /srv/lumen', { wait: 5_000 }]));
/** The user's limits in the file, saved once: the hints' values, with the given ones instead. */
const write = (change: Record<string, string> = {}): Action => ({
  edit: [COMPOSE_PATH, (c) => addMemLimits(c, { ...MEM_LIMITS, ...change })],
});
const isEdit = (a: Action): boolean => typeof a === 'object' && 'edit' in a;
/** M9.4 with a valid file and Lucía's two lines on it said. */
const written = memo(() => playAll(asked(), [write(), { wait: 9_000 }]));
/** The challenge's edit. */
const FIX_IN_FILE: Action = { edit: [COMPOSE_PATH, (c) => setRecosImage(c, 'f2d7a60')] };
const RECOS_512 = /^( {2}recos:\n(?: {4}.*\n)*? {4}mem_limit: )512m$/m;
const atChallenge = memo(() => reach9(CHALLENGE9));
const goal = (play: Play) => goalOf(dockerChapter, play.state, lumenView(play.ws));
const hintsFor = (play: Play) => shownHints(dockerChapter, play.state, lumenView(play.ws));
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
    expect(act9.estimatedMinutes).toBe(28);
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

  it('the canonical limits: every service but migrations, the worker’s unchanged', () => {
    const { files, dirs, meta } = serverFiles('act9');
    const fs = applyEffect(createFS(files, dirs, meta), 'compose.mem-limits', act9World().now);
    const compose = readFile(fs, COMPOSE_PATH) ?? '';
    expect(compose.match(/mem_limit: /g)).toHaveLength(6);
    expect(compose.match(/mem_limit: 512m/g)).toHaveLength(3);
    expect(compose).toMatch(/ {2}db:\n(?: {4}.*\n)*? {4}mem_limit: 1g\n/);
    expect(compose).not.toMatch(/ {2}migrations:\n(?: {4}.*\n)*? {4}mem_limit/);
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

  it('guard 6 (v0.19): an up that would recreate recos because the user edited it keeps the edit', () => {
    const early = playAll(atM91(), [write({ db: '2g' }), 'cd /srv/lumen']);
    const recos = container(early, 'lumen-recos')?.id;
    for (const line of [
      'docker compose up -d',
      'docker compose up -d recos',
      'docker compose up -d --wait api worker',
    ]) {
      const { play, said } = after(early, [line]);
      expect(play.output, line).toBe(STOPPED);
      expect(said).toEqual([
        '¡Pará! El cambio puede estar bien, pero si lo recreás ahora se va la evidencia. Primero, qué pasó.',
      ]);
      expect(container(play, 'lumen-recos')?.id).toBe(recos);
      expect(file(play, COMPOSE_PATH)).toContain('mem_limit: 2g');
    }
    // Nothing edited and nothing to recreate: it runs.
    const plain = after(atM91(), ['cd /srv/lumen', 'docker compose up -d recos']);
    expect(plain.play.output).not.toBe(STOPPED);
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
  const TAKEAWAY = 'Lo mató el kernel, y no por su límite: se quedó sin memoria el server.';
  const VICTIM =
    'El `connection` de la primera línea solo pidió memoria cuando no quedaba. El que murió fue el más grande: el `node` de recos.';
  const SLOW = '¿Por qué se arrastró toda la tienda, si el que crecía era recos?';

  it('expected path, without hints', () => {
    const play = playAll(atM92(), EXPECTED9[M92] ?? []);
    expect(completed(play, M92)).toBe(true);
    expect(play.state.hints[M92] ?? 0).toBe(0);
  });

  it('opens with the kernel and the task; nothing is asked until the kill line is read', () => {
    expect(saidSince(atM92(), 0).slice(-2)).toEqual([
      'El que mata procesos cuando falta memoria no es Docker: es el kernel. Y el kernel anota lo que hace en su propio log.',
      'Es de root: para eso tenés `sudo` desde el martes. Buscá qué anotó cuando se cayó recos.',
    ]);
    expect(pending(atM92())?.asked).toBe(false);
    expect(after(atM92(), ['docker ps', { wait: 30_000 }]).said).toEqual([]);
    expect(goal(atM92())).toBe('Buscá en el log del kernel qué pasó cuando se cayó recos.');
  });

  it('the takeaway on the kill line, who died 4 s later, the question on the next command or 10 s', () => {
    const read = after(atM92(), ['sudo journalctl -k | grep -i oom']);
    expect(read.said).toEqual([TAKEAWAY]);
    const victim = after(read.play, [{ wait: 4_000 }]);
    expect(victim.said).toEqual([VICTIM]);
    expect(after(victim.play, [{ wait: 8_000 }]).said).toEqual([]);
    expect(after(victim.play, [{ wait: 11_000 }]).said).toEqual([SLOW]);
    const asked = after(victim.play, ['free -h']);
    expect(asked.said).toEqual([SLOW]);
    expect(open(asked.play)).toBe(true);
    expect(options(asked.play).map((o) => o.text)).toEqual([
      'Comparten la memoria',
      'Recos ocupaba la CPU',
      'La base estaba caída',
      'La API esperaba a recos',
    ]);
    expect(goal(asked.play)).toBe(
      'Mirá la memoria del server y fijate por qué se arrastró toda la tienda.',
    );
    const answered = after(asked.play, [{ answer: ['m92-slow', 'one-memory'] }]);
    expect(answered.said).toEqual([
      'Eso. `buff/cache` es memoria que Linux usa de caché del disco. Antes de matar, el kernel la tira, y todos tienen que ir al disco a buscar lo que tenían a mano: se arrastra todo.',
      'Y `Swap` en `0B`: no hay de dónde más sacar. Cuando no queda caché para tirar, mata.',
    ]);
    // M9.3 on the next command or 10 s after the reply (D238).
    expect(missionId(answered.play)).toBe(M92);
    expect(missionId(playAll(answered.play, [{ wait: 11_000 }]))).toBe(M93);
    expect(missionId(playAll(answered.play, ['docker ps']))).toBe(M93);
  });

  it('every way to the kill line counts: dmesg, kern.log, the unfiltered log', () => {
    for (const line of [
      'sudo dmesg -T | grep -i oom',
      'sudo grep -i oom /var/log/kern.log',
      'sudo journalctl -k',
      'sudo journalctl -k --since "14:50"',
    ]) {
      expect(after(atM92(), [line]).said, line).toEqual([TAKEAWAY]);
    }
  });

  it('without the block’s first line, the other text for who died', () => {
    const { said } = after(atM92(), ['sudo dmesg -T | grep "Killed process"', { wait: 5_000 }]);
    expect(said).toEqual([
      TAKEAWAY,
      'El kernel no busca al culpable: mata al más grande. Esta vez era el `node` de recos.',
    ]);
  });

  it('only the first line: 20 s later, who died?', () => {
    const NUDGE = 'Esa línea dice quién pidió memoria. ¿A quién mataron?';
    const first = playAll(atM92(), ['sudo dmesg -T | grep invoked']);
    expect(after(first, [{ wait: 15_000 }]).said).toEqual([]);
    expect(after(first, [{ wait: 21_000 }]).said).toEqual([NUDGE]);
    expect(after(first, ['sudo dmesg -T | grep -i oom', { wait: 30_000 }]).said).not.toContain(
      NUDGE,
    );
  });

  it('memory not looked at: 45 s after the question; the options wait for free', () => {
    const NUDGE = 'Fijate cuánta memoria le queda al server entero, y en qué la usa.';
    const asked = playAll(atM92(), [
      'sudo journalctl -k | grep -i oom',
      { wait: 5_000 },
      'docker ps',
    ]);
    expect(pending(asked)?.asked).toBe(true);
    expect(open(asked)).toBe(false);
    expect(pending(asked)?.disabledText).toBe(
      'Vas a poder responder cuando hayas mirado la memoria del server.',
    );
    expect(after(asked, [{ wait: 46_000 }]).said).toEqual([NUDGE]);
    expect(after(asked, ['free -m', { wait: 46_000 }]).said).not.toContain(NUDGE);
    // free before the takeaway also counts.
    const early = playAll(atM92(), [
      'free',
      'sudo journalctl -k | grep -i oom',
      { wait: 5_000 },
      'docker ps',
    ]);
    expect(open(early)).toBe(true);
  });

  it('straight to the kernel in M9.1 (v0.19): the question is withdrawn, and M9.2 opens knowing it', () => {
    for (const before of [[], ['docker ps', 'docker logs lumen-recos']] as Action[][]) {
      const start = playAll(atM91(), before);
      const { play, said } = after(start, ['sudo journalctl -k | grep -i oom', { wait: 1_000 }]);
      expect(completed(play, M91)).toBe(true);
      expect(missionId(play)).toBe(M92);
      expect(said).toEqual([
        'Fuiste directo al log del kernel 👌 El que mata procesos cuando falta memoria es él, no Docker.',
        TAKEAWAY,
      ]);
      expect(completed(playAll(play, (EXPECTED9[M92] ?? []).slice(1)), M92)).toBe(true);
    }
  });

  it('guard 6 ends with the takeaway', () => {
    const line = 'docker restart lumen-recos';
    expect(after(atM92(), [line]).play.output).toBe(STOPPED);
    const read = playAll(atM92(), ['sudo journalctl -k | grep -i oom']);
    expect(after(read, [line]).play.output).not.toBe(STOPPED);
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
  const OPENING = 'Lo de las 14:52 ya pasó. Lo que me preocupa es esta noche, que hay más tráfico.';
  const MEASURE = 'Medí si recos sigue creciendo o se quedó quieto.';
  const GROWS = 'Sigue creciendo. A la noche pasa de nuevo.';
  const WARNED =
    'Ponele un techo ya, sin recrearlo: 512 MB, como el worker. Ojo: ya usa más, así que el kernel lo mata en el acto y Docker lo levanta vacío y con techo. Un segundo sin recomendaciones; prefiero eso a esta noche.';
  const CAP = 'docker update --memory 512m --memory-swap 512m lumen-recos';
  const LIVES_HERE =
    'Y ojo: ese techo vive en este contenedor. En el próximo `up -d` que lo recree, chau techo 😉 Ahora va al archivo.';
  const GROWN: Action[] = [
    'docker stats --no-stream',
    { wait: 30_000 },
    'docker stats --no-stream',
  ];
  /** M9.2's end with recos already seen growing. */
  const grownBefore: Action[] = [
    ...(EXPECTED9[M92]?.slice(0, -2) ?? []),
    'docker stats --no-stream',
    { wait: 25_000 },
    'docker stats --no-stream',
    { answer: ['m92-slow', 'one-memory'] },
    { wait: 11_000 },
  ];

  it('opens with the task, no question', () => {
    expect(saidSince(atM93(), 0).slice(-2)).toEqual([OPENING, MEASURE]);
    expect(pending(atM93())).toBeUndefined();
  });

  it('seen growing: the takeaway, and the request 4 s later with its warning', () => {
    const { play, said } = after(atM93(), GROWN);
    expect(said.at(-1)).toBe(GROWS);
    expect(said).not.toContain(WARNED);
    expect(after(play, [{ wait: 5_000 }]).said).toEqual([WARNED]);
  });

  it('seen growing before M9.3 (D239): the task is skipped and the takeaway follows', () => {
    const start = playAll(atM92(), grownBefore);
    expect(missionId(start)).toBe(M93);
    const said = saidSince(playAll(start, [{ wait: 1_000 }]), 0);
    expect(said).not.toContain(MEASURE);
    expect(said.slice(-2)).toEqual([OPENING, GROWS]);
  });

  it('measuring, said (D239): «Esa es una foto» 10 s after the first snapshot, once', () => {
    const ONE = 'Esa es una foto. Medí de nuevo en un rato y compará.';
    const one = playAll(atM93(), ['docker stats --no-stream']);
    expect(after(one, [{ wait: 8_000 }]).said).not.toContain(ONE);
    expect(after(one, [{ wait: 11_000 }]).said).toEqual([ONE]);
    const grown = after(one, [{ wait: 25_000 }, 'docker stats --no-stream']);
    expect(grown.said).toEqual([ONE, GROWS]);
  });

  it('too soon (D239): a second look under 20 s; a third later opens it', () => {
    const SOON = 'Dale un poco más de tiempo entre una y otra.';
    const soon = after(atM93(), [
      'docker stats --no-stream lumen-recos',
      { wait: 5_000 },
      'docker stats --no-stream lumen-recos',
    ]);
    expect(soon.said).toEqual([SOON]);
    // The earliest snapshot of the run counts as the first: 16 s more is enough.
    expect(
      after(soon.play, [{ wait: 16_000 }, "docker stats --no-stream --format '{{.MemUsage}}'"])
        .said,
    ).toContain(GROWS);
  });

  it('a restart between the snapshots is not the same run', () => {
    const { said } = after(atM93(), [
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker restart lumen-recos',
      'docker stats --no-stream',
    ]);
    expect(said).not.toContain(GROWS);
  });

  it('M9.4 opens on the next command after the closing, or 10 s (D238)', () => {
    const closed = playAll(atM93(), EXPECTED9[M93]?.slice(0, -1) ?? []);
    expect(completed(closed, M93)).toBe(false);
    expect(missionId(playAll(closed, ['docker ps']))).toBe(M94);
    expect(missionId(playAll(closed, [{ wait: 11_000 }]))).toBe(M94);
  });

  it('expected path, without hints: the update kills recos at once, as said', () => {
    const { play, said } = after(atM93(), EXPECTED9[M93] ?? []);
    expect(completed(play, M93)).toBe(true);
    expect(play.state.hints[M93] ?? 0).toBe(0);
    expect(recosCapped(world(play))).toBe(true);
    expect(said).toContain(
      '¿Viste? Murió en el acto, como dijimos, contra su techo (`Memory cgroup out of memory` en el log del kernel), y nadie más se enteró. Docker ya lo levantó, vacío y con los 512.',
    );
    expect(said).toContain(LIVES_HERE);
  });

  it('capped before being asked: Lucía notices, and nothing was «said»', () => {
    const { said } = after(atM93(), [CAP, { wait: 3_000 }, ...GROWN, { wait: 5_000 }]);
    expect(said).toContain(
      'Sigue creciendo. Con el techo que ya tiene va a morir cada tanto, pero no se lleva el server.',
    );
    expect(said.slice(-3)).toEqual([
      'Y ya le pusiste techo: te adelantaste 😉 512 MB.',
      '¿Viste? Murió en el acto, contra su techo (`Memory cgroup out of memory` en el log del kernel), y nadie más se enteró. Docker ya lo levantó, vacío y con los 512.',
      LIVES_HERE,
    ]);
  });

  it('emptied, then capped above its usage: no warning, no death, the other closing', () => {
    const { play, said } = after(atM93(), [
      'docker restart lumen-recos',
      ...GROWN,
      { wait: 5_000 },
      CAP,
      'docker ps',
    ]);
    expect(said).toContain(
      'Lo vaciaste: arranca de cero y ganamos unas horas. Pero sin techo, vuelve a crecer igual.',
    );
    expect(said).toContain('Ponele un techo ya, sin recrearlo: 512 MB, como el worker.');
    expect(completed(play, M93)).toBe(true);
    expect(said).toContain(
      'Listo. Cuando llegue a ese techo, el kernel lo mata a él solo y Docker lo levanta. Si le hubiéramos puesto menos de lo que ya usaba, lo mataba en el acto: el techo se aplica en el momento.',
    );
  });

  it('the other route (v0.19): the limit written in the file and applied with an up', () => {
    const { play, said } = after(atM93(), [
      ...GROWN,
      { wait: 5_000 },
      { edit: [COMPOSE_PATH, (c) => addMemLimits(c, { recos: '512m' })] },
      'cd /srv/lumen',
      'docker compose up -d recos',
      { wait: 3_000 },
    ]);
    expect(play.output).not.toBe(STOPPED);
    expect(said.slice(-2)).toEqual([
      'Listo. Cuando llegue a ese techo, el kernel lo mata a él solo y Docker lo levanta.',
      'Y ese ya está en el archivo 👌 Faltan los demás.',
    ]);
    expect(said.some((l) => l.startsWith('Recrearlo lo arma'))).toBe(false);
    expect(missionId(playAll(play, ['docker ps']))).toBe(M94);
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

  it('recreating recos instead, with no limit in the file, gets its line', () => {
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
  const RULE =
    'A recos, los 512 de hoy: como crece, el doble no dice nada. Y que la suma entre holgada en los 8 GB. El worker ya tiene el suyo.';
  const TONIGHT =
    'La base y redis, esta noche tarde, con backup antes: recrear la base corta las compras unos segundos, y hay una sola. Con recos encerrado, aguantan quietas hasta entonces.';
  const apply = (sum: string) =>
    `Listo: suman ${sum} GB y entran en los 8. Aplicalo ahora solo a los que no guardan datos: web, api, worker y recos. Si alguien justo carga una página, recarga y anda.`;
  const NO_DEPS = 'docker compose up -d --no-deps web api worker recos';

  it('expected path, without hints', () => {
    const { play, said } = after(atM94(), EXPECTED9[M94] ?? []);
    expect(completed(play, M94)).toBe(true);
    expect(play.state.hints[M94] ?? 0).toBe(0);
    for (const s of ['web', 'api', 'worker', 'recos']) {
      expect(container(play, `lumen-${s}`)?.config.memoryLimit, s).toBeGreaterThan(0);
    }
    expect(container(play, 'lumen-db')?.config.memoryLimit).toBe(0);
    expect(container(play, 'lumen-redis')?.config.memoryLimit).toBe(0);
    // Nobody but the user edits the file.
    expect(effects(play).filter((e) => e.startsWith('compose.'))).toEqual([]);
    expect(said.some((s) => s.startsWith('Bien el `--no-deps`'))).toBe(true);
    expect(play.state.manual).toContain('node-memory');
  });

  it('opens with the rule, no question; recos’s part 4 s later', () => {
    expect(saidSince(atM94(), 0).at(-1)).toBe(
      'Ponele un techo a cada uno en el `compose.yaml`: el doble de lo que usa, más o menos, y nunca menos de 64 MB.',
    );
    expect(pending(atM94())).toBeUndefined();
    expect(after(atM94(), [{ wait: 5_000 }]).said).toEqual([RULE]);
  });

  it('recos’s part names today’s limit, whatever the user gave it', () => {
    const path = (EXPECTED9[M93] ?? []).map((a) =>
      typeof a === 'string' ? a.replaceAll('512m', '600m') : a,
    );
    const { said } = after(reach9(M94, { [M93]: path }), [{ wait: 5_000 }]);
    expect(said[0]).toMatch(/^A recos, los 600 de hoy:/);
  });

  it('a valid file: the sum, what to apply now, and 8 s later what waits for tonight', () => {
    const saved = after(asked(), [write()]);
    expect(saved.said).toEqual([apply('2.9')]);
    expect(after(saved.play, [{ wait: 7_000 }]).said).toEqual([]);
    expect(after(saved.play, [{ wait: 9_000 }]).said).toEqual([TONIGHT]);
  });

  it('ranges, not one number: the least and the most that count, and the sum with migrations', () => {
    const least = { web: '64m', api: '192m', recos: '256m', redis: '64m', db: '640m' };
    // 64 + 192 + 512 + 256 + 64 + 640 = 1,728 MiB.
    expect(after(asked(), [write(least)]).said).toEqual([apply('1.7')]);
    expect(after(asked(), [write({ recos: '1g' })]).said).toEqual([apply('3.4')]);
    const max = after(asked(), [write({ db: '4224m' })]);
    expect(max.said).toEqual([apply('6.0')]);
    const migrations = (value: string): Action => ({
      edit: [
        COMPOSE_PATH,
        (c) => addMemLimits(c).replace(/^( {2}migrations:\n)/m, `$1    mem_limit: ${value}\n`),
      ],
    });
    expect(after(asked(), [migrations('256m')]).said).toEqual([apply('3.1')]);
    expect(after(asked(), [migrations('4g')]).said).toEqual([
      'Sumá los techos: ¿cuánto le queda al server?',
    ]);
  });

  it('every way to write a size that Compose reads', () => {
    for (const value of ['1G', '1gb', '1GiB', '1024m', '1073741824', "'1g'", '"1g"']) {
      expect(after(asked(), [write({ db: value })]).said, value).toEqual([apply('2.9')]);
    }
  });

  it('the saved file’s mistakes: one line per save, the first that applies', () => {
    const line = (change: Record<string, string>) => after(asked(), [write(change)]).said;
    expect(line({ db: '512' })).toEqual(['¿512 qué? Sin unidad son bytes.']);
    expect(line({ db: '256m' })).toEqual(['`db` ya usa 385 MB: con ese techo lo mata el kernel.']);
    expect(line({ db: '512m' })).toEqual([
      '`db` usa 385 MB y le diste 512 MB: queda muy justo. ¿Y en un pico?',
    ]);
    expect(line({ api: '100m' })[0]).toMatch(
      /^`api` ya usa 1[12]\d MB: con ese techo lo mata el kernel\.$/,
    );
    expect(line({ web: '32m' })).toEqual([
      '`web` usa 6 MB y le diste 32 MB: queda muy justo. ¿Y en un pico?',
    ]);
    expect(line({ recos: '128m' })).toEqual([
      'Con 128 MB, recos se muere cada pocos minutos. Dejale los 512 de hoy.',
    ]);
    expect(line({ recos: '2g' })).toEqual([
      'Con 2 GB protege poco: puede comerse buena parte del server. Los 512 de hoy.',
    ]);
    expect(line({ db: '6g' })).toEqual(['Sumá los techos: ¿cuánto le queda al server?']);
  });

  it('several mistakes: each save brings the next one not said yet; fixed, the mission goes on', () => {
    const wrong = write({ db: '256m', recos: '2g' });
    const again: Action = { edit: [COMPOSE_PATH, (c) => `${c}\n`] };
    const { play, said } = after(asked(), [wrong, again]);
    expect(said).toEqual([
      '`db` ya usa 385 MB: con ese techo lo mata el kernel.',
      'Con 2 GB protege poco: puede comerse buena parte del server. Los 512 de hoy.',
    ]);
    const fixed = after(play, [
      {
        edit: [
          COMPOSE_PATH,
          (c) =>
            c
              .replace('mem_limit: 256m\n    volumes', 'mem_limit: 1g\n    volumes')
              .replace('mem_limit: 2g', 'mem_limit: 512m')
              .replace(/^( {2}db:\n(?: {4}.*\n)*? {4}mem_limit: )\S+$/m, '$11g'),
        ],
      },
    ]);
    expect(fixed.said).toEqual([apply('2.9')]);
  });

  it('the worker lowered or left without its limit', () => {
    const WORKER =
      'El worker ya tenía el suyo, y lo necesita para las facturas. Dejalo como estaba.';
    const worker = (next: string): Action => ({
      edit: [
        COMPOSE_PATH,
        (c) =>
          addMemLimits(c).replace(/^( {2}worker:\n(?: {4}.*\n)*?) {4}mem_limit: 512m\n/m, next),
      ],
    });
    expect(after(asked(), [worker('$1    mem_limit: 256m\n')]).said).toEqual([WORKER]);
    expect(after(asked(), [worker('$1')]).said).toEqual([WORKER]);
    expect(after(asked(), [worker('$1    mem_limit: 768m\n')]).said).toEqual([apply('3.1')]);
  });

  it('inside environment, and under deploy with a string', () => {
    const env = after(asked(), [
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
    const others = Object.fromEntries(Object.entries(MEM_LIMITS).filter(([k]) => k !== 'db'));
    const deploy = after(asked(), [
      {
        edit: [
          COMPOSE_PATH,
          (c) =>
            addMemLimits(c, others).replace(
              /^( {2}db:\n)/m,
              '$1    deploy:\n      resources:\n        limits:\n          memory: 1g\n',
            ),
        ],
      },
    ]);
    expect(deploy.said).toEqual([
      'También vale. En este archivo usamos `mem_limit`: mejor todos iguales, así se lee parejo.',
      apply('2.9'),
    ]);
  });

  it('what Compose refuses: Lucía on the save, and the question once its error is read', () => {
    const BROKEN =
      'Ese archivo así no lo lee Compose. Desde `/srv/lumen`, `docker compose config` te dice qué no entiende, y dónde.';
    const LEVEL = 'Ese techo quedó a otra altura. ¿A qué nivel van `image` y `restart`?';
    const underDb = (block: string): Action => ({
      edit: [COMPOSE_PATH, (c) => c.replace(/^( {2}db:\n)/m, `$1${block}`)],
    });
    const cases: [Action, string, string | undefined][] = [
      [{ edit: [COMPOSE_PATH, (c) => `${c}\nmem_limit: 1g\n`] }, 'additional properties', LEVEL],
      [underDb('    deploy:\n      mem_limit: 1g\n'), 'services.db.deploy additional', LEVEL],
      [
        underDb('    deploy:\n      resources:\n        limits:\n          memory: 1073741824\n'),
        'services.db.deploy.resources.limits.memory must be a string',
        'Ahí Compose quiere el valor como texto, con unidad.',
      ],
      [
        underDb('   mem_limit: 1g\n'),
        'yaml:',
        'En YAML la sangría manda: ¿la línea que dice el error está alineada con las de arriba?',
      ],
      [underDb('    mem_limit: 512mm\n'), "invalid suffix: 'mm'", undefined],
    ];
    for (const [action, error, said] of cases) {
      const saved = after(asked(), [action]);
      expect(saved.said, error).toEqual([BROKEN]);
      const read = after(saved.play, ['docker compose config']);
      expect(read.play.exitCode).not.toBe(0);
      expect(read.play.output).toContain(error);
      expect(read.said, error).toEqual(said === undefined ? [] : [said]);
    }
  });

  it('some still without one, 60 s after a save; nothing saved, 90 s after the rule', () => {
    const some = playAll(asked(), [
      { edit: [COMPOSE_PATH, (c) => addMemLimits(c, { web: '128m', api: '512m', recos: '512m' })] },
    ]);
    expect(after(some, [{ wait: 50_000 }]).said).toEqual([]);
    expect(after(some, [{ wait: 61_000 }]).said).toEqual(['Todavía sin techo: `redis` y `db`.']);
    const NOTHING = '¿Pudiste? Es una línea en cada servicio, a la altura de su `image:`.';
    expect(after(asked(), [{ wait: 80_000 }]).said).not.toContain(NOTHING);
    expect(after(asked(), [{ wait: 91_000 }]).said).toContain(NOTHING);
  });

  it('guard 3 (v0.19): an up that would create them under what they use does not run', () => {
    const low = playAll(asked(), [write({ db: '256m' })]);
    const db = container(low, 'lumen-db')?.id;
    for (const line of [
      'docker compose up -d',
      'docker compose up -d db',
      'docker compose up -d web api worker recos',
    ]) {
      const { play, said } = after(low, [line]);
      expect(play.output, line).toBe(STOPPED);
      expect(said).toEqual([
        '¡Pará! `db` ya usa 385 MB: con ese techo lo mata el kernel. Corregilo en el archivo primero.',
      ]);
      expect(container(play, 'lumen-db')?.id).toBe(db);
    }
    // Without touching the database, it runs.
    expect(after(low, [NO_DEPS]).play.output).not.toBe(STOPPED);
    const api = after(playAll(asked(), [write({ api: '100m' })]), [NO_DEPS]);
    expect(api.play.output).toBe(STOPPED);
    expect(api.said[0]).toMatch(/^¡Pará! `api` ya usa 1[12]\d MB/);
  });

  it('written before being asked: Lucía notices, and it is only left to apply it', () => {
    const early = reach9(M94, { [M93]: [write(), ...(EXPECTED9[M93] ?? [])] });
    const said = saidSince(playAll(early, [{ wait: 1_000 }]), 0);
    expect(said.slice(-2)).toEqual(['Veo que ya le pusiste techo a cada uno 👌', apply('2.9')]);
    const play = playAll(
      early,
      (EXPECTED9[M94] ?? []).filter((a) => !isEdit(a)),
    );
    expect(completed(play, M94)).toBe(true);
    expect(saidSince(play, 0)).not.toContain(RULE);
  });

  it('written and applied before being asked: nothing left to apply', () => {
    const early = reach9(M94, {
      [M93]: [
        ...(EXPECTED9[M93]?.slice(0, 4) ?? []),
        write(),
        'cd /srv/lumen',
        NO_DEPS,
        { wait: 6_000 },
        { wait: 11_000 },
      ],
    });
    const { play, said } = after(early, [{ wait: 1_000 }, 'docker stats --no-stream']);
    expect(said.some((l) => l.startsWith('Listo: suman'))).toBe(false);
    expect(said.some((l) => l.startsWith('Contenido 👌'))).toBe(true);
    expect(completed(playAll(play, [{ wait: 21_000 }, 'docker ps']), M94)).toBe(true);
  });

  it('saved, not applied: 30 s after the last line; never for the database and Redis', () => {
    const NUDGE = 'El archivo ya lo dice. ¿Y los contenedores?';
    expect(after(written(), [{ wait: 25_000 }]).said).toEqual([]);
    expect(after(written(), [{ wait: 31_000 }]).said).toEqual([NUDGE]);
    const applied = playAll(written(), [NO_DEPS, { wait: 6_000 }]);
    expect(after(applied, [{ wait: 60_000 }]).said).not.toContain(NUDGE);
  });

  it('applied, not checked: 45 s', () => {
    const NUDGE = '¿Y cómo quedaron? Fijate qué techo tiene cada uno.';
    const applied = playAll(written(), [NO_DEPS, { wait: 6_000 }]);
    expect(completed(applied, M94)).toBe(false);
    expect(after(applied, [{ wait: 46_000 }]).said).toEqual([NUDGE]);
    expect(after(applied, ['docker stats --no-stream', { wait: 46_000 }]).said).not.toContain(
      NUDGE,
    );
  });

  it('hints: a ladder until the file is valid, another to apply it, and only the check at the end', () => {
    expect(hintsFor(hint(atM94(), 3))).toEqual([
      'Para decidir un techo, primero mirá cuánto usa cada uno. Después, es una línea en cada servicio del `compose.yaml`, a la altura de su `image:`. El worker ya tiene la suya: mirala.',
      '`docker stats --no-stream`, columna MEM USAGE: el doble de eso, y nunca menos de 64 MB. Después, `nano /srv/lumen/compose.yaml` y un `mem_limit:` en `web`, `api`, `recos`, `redis` y `db`.',
      'Por ejemplo: `mem_limit: 128m` en `web`, `512m` en `api`, `512m` en `recos`, `256m` en `redis` y `1g` en `db`. Con los 512 del worker suman 2.9 GB, en un server de 8. Ctrl+O guarda y Ctrl+X sale.',
    ]);
    const saved = playAll(hint(atM94(), 3), [write()]);
    expect(hintsFor(saved)).toEqual([]);
    expect(hintsFor(hint(saved, 3))[2]).toMatch(
      /^`docker compose up -d --no-deps web api worker recos`\./,
    );
    const applied = playAll(written(), [NO_DEPS, { wait: 6_000 }]);
    expect(hintsFor(hint(applied, 3))).toEqual([
      '`docker stats --no-stream`: mirá la columna LIMIT.',
    ]);
  });

  it('the closing: Lucía’s handover, Nico 20 s later, the challenge on the next command', () => {
    const applied = playAll(written(), [NO_DEPS, { wait: 6_000 }]);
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

  it('one service at a time, seen with inspects, with the user’s own numbers', () => {
    const { play, said } = after(asked(), [
      write({ web: '100m', api: '300m' }),
      { wait: 9_000 },
      ...['recos', 'api', 'web'].flatMap((s): Action[] => [
        `docker compose up -d --no-deps ${s}`,
        { wait: 4_000 },
      ]),
      ...['web', 'api', 'worker', 'recos'].map(
        (s) => `docker inspect -f '{{.HostConfig.Memory}}' lumen-${s}`,
      ),
    ]);
    expect(container(play, 'lumen-web')?.config.memoryLimit).toBe(100 * MIB);
    expect(said.some((l) => l.startsWith('Contenido 👌'))).toBe(true);
  });

  it('D218, D221: a docker update matching the file is not a shortcut', () => {
    const byHand = playAll(written(), [
      'docker update -m 128m --memory-swap 256m lumen-web',
      'docker update -m 512m --memory-swap 1g lumen-api',
      'docker update -m 512m --memory-swap 1g lumen-recos',
      'docker stats --no-stream',
      { wait: 25_000 },
    ]);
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
      NO_DEPS,
      { wait: 6_000 },
      'docker stats --no-stream',
      { wait: 25_000 },
    ]);
    expect(saidSince(play, 0).some((l) => l.startsWith('Contenido 👌'))).toBe(false);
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
      'Ese `up -d` aplicó también lo que cambió en ellas. ¿Qué dice el archivo ahora, y cómo aplicás solo una parte?',
    ]);
    expect(after(ran.play, [{ wait: 31_000 }]).said).toContain(
      'Eso: `up -d` sin nombres recrea todo lo que difiere del archivo, la base y redis incluidas. Para aplicar solo algunos: nombrarlos, con `--no-deps`.',
    );
  });

  it('D242: only redis’s limit written: the lines name it alone', () => {
    const ran = after(asked(), [
      { edit: [COMPOSE_PATH, (c) => addMemLimits(c, { redis: '256m' })] },
      'docker compose up -d --wait api worker',
      { wait: 7_000 },
      { wait: 5_000 },
    ]);
    expect(ran.said.slice(0, 2)).toEqual([
      'Uh, se recreó también redis 😬 Fueron unos segundos de compras cortadas, en plena tarde y sin backup antes.',
      'No lo nombraste: ¿por qué lo tocó Compose? Fijate de qué dependen la API y el worker en el `compose.yaml`.',
    ]);
  });

  it('the database and Redis recreated before M9.4 (v0.19: the whole act), and not without an edit', () => {
    const early = after(atM93(), [
      write(),
      'cd /srv/lumen',
      'docker compose up -d',
      { wait: 7_000 },
    ]);
    expect(early.said).toContain(CUT);
    // --force-recreate with nothing changed is not that.
    const forced = after(atM93(), [
      'cd /srv/lumen',
      'docker compose up -d --force-recreate',
      { wait: 7_000 },
    ]);
    expect(forced.said).not.toContain(CUT);
  });

  it('D242: the closing after the why, with its variant', () => {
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
  });

  it('applied at once, before the line about tonight: that line is skipped when they were recreated', () => {
    const { said } = after(asked(), [
      write(),
      'docker compose up -d web api worker recos',
      { wait: 15_000 },
    ]);
    expect(said).not.toContain(TONIGHT);
  });

  it('D242: in the challenge, an up that recreates them gets the challenge’s line', () => {
    const { said } = after(atChallenge(), [
      'git pull',
      'cd recos',
      'docker build -t lumen-recos:f2d7a60 .',
      FIX_IN_FILE,
      'cd /srv/lumen',
      'docker compose up -d',
    ]);
    expect(said).toContain(
      'Uh, la base y redis 😬 Mismo corte de la tarde. ¿Qué le faltó a ese `up`?',
    );
    expect(said.some((l) => l.startsWith('Uh, se recrearon también'))).toBe(false);
  });

  it('leaving one out gets its line, with --no-deps or without', () => {
    const LINE = 'Falta `web`: a ese no le llegó. Nombralo también.';
    expect(after(written(), ['docker compose up -d --no-deps api worker recos']).said).toContain(
      LINE,
    );
    expect(after(written(), ['docker compose up -d api worker recos']).said).toContain(LINE);
    // recos comes as the API's dependency.
    expect(
      after(written(), ['docker compose up -d web api worker']).said.some((l) =>
        l.startsWith('Falta '),
      ),
    ).toBe(false);
  });

  it('a restart instead, and a limit changed by hand, get their lines', () => {
    expect(after(written(), ['docker compose restart worker']).said).toContain(
      'Reiniciar no le cambia la configuración, ya lo sabés: la memoria se fija al crear el contenedor.',
    );
    const play = playAll(written(), [NO_DEPS, { wait: 6_000 }]);
    const { play: changed, said } = after(play, [
      'docker update -m 400m --memory-swap 400m lumen-worker',
    ]);
    expect(said.some((s) => s.startsWith('Ese techo lo cambiaste a mano'))).toBe(true);
    expect(
      after(changed, ['docker stats --no-stream']).said.some((l) => l.startsWith('Contenido')),
    ).toBe(false);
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
  const STILL = 'La memoria, quieta 👌';

  it('expected path, without hints, in the team channel', () => {
    const since = atChallenge().state.transcript.length;
    const play = playAll(atChallenge(), EXPECTED9[CHALLENGE9] ?? []);
    expect(completed(play, CHALLENGE9)).toBe(true);
    expect(play.state.hints[CHALLENGE9] ?? 0).toBe(0);
    expect(container(play, 'lumen-recos')?.config.memoryLimit).toBe(512 * MIB);
    const all = linesSince(play, since);
    const end = all.findIndex((l) => l.text.startsWith('Nada que perdonar'));
    const lines = all.slice(0, end + 1);
    expect(end).toBeGreaterThan(0);
    expect(lines.every((l) => l.to === 'plataforma')).toBe(true);
  });

  it('the trigger: Nico pushed the fix; Lucía 8 s later; the file is the user’s to change', () => {
    expect(saidSince(atChallenge(), 0).at(-1)).toBe(
      'Ya subí el arreglo 🙏 Con la v2.2 la API manda el carrito, así que casi cada pedido era una clave nueva. Ahora es una caché de 500 entradas, que borra las más viejas, y sin copias del catálogo.',
    );
    expect(after(atChallenge(), [{ wait: 9_000 }]).said).toEqual([
      'Construilo y deployalo vos, y confirmá que ya no crece.',
    ]);
    expect(effects(atChallenge()).filter((e) => e.startsWith('compose.'))).toEqual([]);
    expect(file(atChallenge(), COMPOSE_PATH)).toContain('image: lumen-recos:8a4c1f9');
    expect(pending(atChallenge())?.asked).toBe(false);
  });

  const imaged = memo(() =>
    playAll(atChallenge(), [
      { wait: 9_000 },
      'cd /srv/build/lumen',
      'git pull',
      'cd recos',
      'docker build -t lumen-recos:f2d7a60 .',
      'cd /srv/lumen',
    ]),
  );
  const built = memo(() =>
    playAll(imaged(), [FIX_IN_FILE, 'docker compose up -d recos', { wait: 3_000 }]),
  );

  it('two snapshots of the new run, 30 s apart: the takeaway, and Nico’s question 4 s later', () => {
    const NICO = 'Ahora que está arreglado, ¿le saco el `mem_limit` a recos?';
    const near = after(built(), [
      'docker stats --no-stream',
      { wait: 10_000 },
      'docker stats --no-stream',
    ]);
    expect(near.said).toEqual([]);
    const still = after(near.play, [{ wait: 21_000 }, 'docker stats --no-stream lumen-recos']);
    expect(still.said).toEqual([STILL]);
    const asked9 = after(still.play, [{ wait: 5_000 }]);
    expect(asked9.said).toEqual([NICO]);
    expect(options(asked9.play).map((o) => o.text)).toEqual([
      'No, por el próximo error',
      'Sí, ya no pierde memoria',
      'Sí, el kernel elige igual',
      'No, Node lo necesita',
    ]);
    expect(after(asked9.play, [{ answer: ['ch9-limit', 'fixed'] }]).said).toEqual([
      'Hoy no. ¿Y el próximo bug? El techo no es por este error, es por el siguiente.',
    ]);
    const done = playAll(asked9.play, [{ answer: ['ch9-limit', 'keep'] }]);
    expect(completed(done, CHALLENGE9)).toBe(true);
  });

  it('snapshots of the old recos do not count', () => {
    const { said } = after(atChallenge(), [
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
    ]);
    expect(said).not.toContain(STILL);
  });

  it('other routes: the edit before the build, the deploy command, another limit in range', () => {
    const early = playAll(atChallenge(), [
      { edit: [COMPOSE_PATH, (c) => setRecosImage(c, 'f2d7a60').replace(RECOS_512, '$1768m')] },
      'cd /srv/build/lumen',
      'git pull',
      'cd recos',
      'docker build -t lumen-recos:f2d7a60 .',
      'cd /srv/lumen',
      'docker compose up -d --wait api worker',
      { wait: 15_000 },
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
      { wait: 5_000 },
      { answer: ['ch9-limit', 'keep'] },
    ]);
    expect(container(early, 'lumen-recos')?.config.memoryLimit).toBe(768 * MIB);
    expect(completed(early, CHALLENGE9)).toBe(true);
  });

  it('deployed the old one: the file still asks for it', () => {
    const LINE =
      'Dice `Running`: recos sigue con la imagen de antes. ¿Qué versión pide el `compose.yaml`?';
    expect(after(imaged(), ['docker compose up -d recos']).said).toEqual([LINE]);
    expect(after(imaged(), ['docker compose up -d --no-deps recos']).said).toEqual([LINE]);
  });

  it('another version in the file, or API_TAG instead', () => {
    for (const tag of ['7b3e5a0', 'latest', 'f2d7a6']) {
      expect(
        after(imaged(), [{ edit: [COMPOSE_PATH, (c) => setRecosImage(c, tag)] }]).said,
        tag,
      ).toEqual(['¿Esa es la que subió Nico hoy? Fijate en el `git log`.']);
    }
    expect(
      after(imaged(), [
        { edit: ['/srv/lumen/.env', (c) => c.replace(/^API_TAG=.*$/m, 'API_TAG=f2d7a60')] },
      ]).said,
    ).toEqual([
      '`API_TAG` es de la API. La versión de recos está en otro lado: buscá su `image:`.',
    ]);
  });

  it('saved, not applied: 30 s, once the image exists', () => {
    const NUDGE = 'El archivo ya lo dice. ¿Y el contenedor?';
    expect(after(imaged(), [FIX_IN_FILE, { wait: 25_000 }]).said).toEqual([]);
    expect(after(imaged(), [FIX_IN_FILE, { wait: 31_000 }]).said).toEqual([NUDGE]);
    expect(after(atChallenge(), [FIX_IN_FILE, { wait: 60_000 }]).said).not.toContain(NUDGE);
    expect(after(built(), [{ wait: 40_000 }]).said).not.toContain(NUDGE);
  });

  it('not measured, or measured once: 45 s', () => {
    const NONE = 'Ya corre el arreglo. ¿Y la memoria?';
    const ONE = 'Una foto sola no dice si crece.';
    expect(after(built(), [{ wait: 46_000 }]).said).toEqual([NONE]);
    const once = playAll(built(), ['docker stats --no-stream']);
    expect(after(once, [{ wait: 40_000 }]).said).toEqual([]);
    expect(after(once, [{ wait: 46_000 }]).said).toEqual([ONE]);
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

  it('deploying before the image exists gets its line, and nothing is touched', () => {
    const { play, said } = after(atChallenge(), [
      FIX_IN_FILE,
      'cd /srv/lumen',
      'docker compose up -d recos',
    ]);
    expect(play.exitCode).toBe(1);
    expect(said).toContain(
      '¿Ya la construiste? Acá no hay registry: las imágenes se hacen en prod-01.',
    );
    expect(container(play, 'lumen-recos')?.id).toBe(container(atChallenge(), 'lumen-recos')?.id);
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

  it('deploying around recos gets its line', () => {
    expect(after(imaged(), [FIX_IN_FILE, 'docker compose up -d --no-deps api']).said).toEqual([
      'recos no estaba en la lista 😉',
    ]);
  });

  it('taking its limit off, in the file or with an update; the fix needs it back', () => {
    const LINE = '¿Y el techo? 😉';
    expect(
      after(atChallenge(), ['docker update -m 4g --memory-swap 4g lumen-recos']).said,
    ).toContain(LINE);
    const off: Action = {
      edit: [
        COMPOSE_PATH,
        (c) =>
          setRecosImage(c, 'f2d7a60').replace(
            /^( {2}recos:\n(?: {4}.*\n)*?) {4}mem_limit: .*\n/m,
            '$1',
          ),
      ],
    };
    const { play, said } = after(imaged(), [
      off,
      'docker compose up -d recos',
      { wait: 3_000 },
      'docker stats --no-stream',
      { wait: 30_000 },
      'docker stats --no-stream',
    ]);
    expect(said).toContain(LINE);
    expect(said).not.toContain(STILL);
    expect(container(play, 'lumen-recos')?.config.memoryLimit).toBe(0);
    expect(
      after(imaged(), [{ edit: [COMPOSE_PATH, (c) => c.replace(RECOS_512, '$12g')] }]).said,
    ).toEqual([LINE]);
  });

  it('a local OOM, seen: recos dies against its limit and nobody else notices', () => {
    const { play, said } = after(atChallenge(), [{ wait: 22 * 60_000 }, 'docker ps']);
    expect(container(play, 'lumen-api')?.state.status).toBe('running');
    expect(said).toContain(
      '¿Viste? Se murió recos, contra su techo, y nadie más se enteró. Eso es lo que queríamos: que pierda solo él.',
    );
  }, 60_000);
});

describe('Act close — the Wiki (W16–W17)', () => {
  const LAST = [
    'Hace diez días mirabas `docker ps` por primera vez. Hoy bajaste hasta el kernel para entender por qué se cayó un contenedor 🙌',
    'Esta noche les aplico a la base y a redis los techos que escribiste, y prod-01 ya no depende de que nadie se desboque. Por hoy, listo: andá a descansar 😄',
  ];

  it('Lucía applies both entries and asks nothing (D258); the last lines on a command or 10 s', () => {
    expect(effects(atWiki())).toEqual(expect.arrayContaining(['wiki.w16', 'wiki.w17']));
    expect(pending(atWiki())).toBeUndefined();
    expect(goal(atWiki())).toBe('Lucía actualizó la wiki con lo de hoy.');
    expect(saidSince(atWiki(), 0).slice(-2)).toEqual([
      'Sí, ya sé que ayer dije que era la última wiki de la semana 😅 Una más: los techos, y qué mirar cuando la tienda se arrastra.',
      'Y alertas de memoria: a la lista 😅',
    ]);
    expect(after(atWiki(), [{ wait: 8_000 }]).said).toEqual([]);
    for (const action of [{ wait: 11_000 }, 'docker ps'] satisfies Action[]) {
      const { play, said } = after(atWiki(), [action]);
      expect(said).toEqual(LAST);
      expect(play.state.finished).toBe(true);
    }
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

  it('D242: when the database and Redis were recreated in the act, the last line says so', () => {
    const recreated = [
      'docker stats --no-stream',
      write(),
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
});
