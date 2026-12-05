/**
 * Act 3's pieces of Lumen's Map. Source of truth: chapters/docker/script.md, "The Map in Act 3"
 * and the "Map:" line of M3.1–M3.5.
 *
 * Each piece appears when the user discovers it with a command in the act (layer `act3`), or at
 * once with layer `resources` (the act closed, and the Playground):
 *
 * - The loop on the worker box: blinking while `Restarting (137)` with the live countdown of the
 *   next attempt, a ↻ pulse on each restart by the policy. By the first listing or inspect that
 *   shows the worker.
 * - The restart counter "↻ 503", live, with a "reset" flash after a manual restart. By an inspect
 *   that shows `RestartCount`.
 * - Memory bars: the worker's ("memoria 198 / 256 MiB") by memory evidence (`OOMKilled` true,
 *   `HostConfig.Memory`, or a `docker stats` row of it), with the OOM explosion; any other box's
 *   by a `docker stats` row of it ("118 MiB · sin límite").
 * - The email queue on `lumen-redis` ("queue:emails · 287"), by an `llen queue:emails` or
 *   `keys`; with it, the outgoing "✉ smtp.lumen.example" and the dots api → redis (paid orders)
 *   and redis → worker → smtp (emails sent).
 * - The machine (`prod-01` frame, its published ports as sockets), a `docker run` container
 *   that could not bind ("✖ ocupado", a dashed red wire to the port), the policy badge
 *   "⏸ frenado a mano".
 */
import {
  MIB,
  containerStats,
  storeKey,
  type Behaviors,
  type Container,
  type DockerWorld,
} from '../../simulators/docker';
import type { MapBadge, MapEdge, MapFrame, MapNode } from '../../engine';
import { WORKER, type LumenCtx } from './acts/incident';
import { listingShows, names, showsField } from './acts/look';
import {
  lineLooks,
  lookedAtQueue,
  printed,
  runContainers,
  sawOomTrue,
  statsNow,
} from './acts/resources';
import type { LumenEvent } from './events';
import type { MapProgress } from './mapEnvelope';

const REDIS = 'lumen-redis';
const API = 'lumen-api';
const QUEUE = 'queue:emails';
const OOM = 'OOM · SIGKILL (137)';
const SMTP_NODE = 'external:smtp';

export interface Act3MapInput {
  world: DockerWorld;
  events: readonly LumenEvent[];
  progress?: MapProgress | undefined;
  behaviors: Behaviors;
  /** Every piece shown, without discovery. */
  all: boolean;
}

/** The pieces' discovery, read from the act's events. */
interface Discovered {
  loop: boolean;
  counter: Set<string>;
  memory: Set<string>;
  queue: boolean;
}

function discover({ world, events, progress, all }: Act3MapInput): Discovered {
  const found: Discovered = { loop: all, counter: new Set(), memory: new Set(), queue: all };
  if (all) {
    for (const c of world.containers) {
      found.counter.add(c.name);
      found.memory.add(c.name);
    }
    return found;
  }
  const ctx: LumenCtx = {
    world,
    initial: progress?.initial ?? world,
    events: [...events],
    missionEvents: [],
    answers: progress?.answers ?? {},
    fired: progress?.fired ?? [],
  };
  events.forEach((e, i) => {
    if (e.type !== 'terminal.output') return;
    for (const l of lineLooks(ctx, i)) {
      if (l.event.exitCode !== 0) continue;
      const listing =
        listingShows(l, '.Status', '.State', '.RunningFor') && printed(e).includes(WORKER);
      const inspected = l.kind === 'inspect' && names(l, WORKER);
      if (listing || (inspected && showsField(l, '.State'))) found.loop = true;
      if (l.kind === 'inspect') {
        for (const name of l.containers) {
          if (showsField(l, '.RestartCount')) found.counter.add(name);
          if (showsField(l, '.HostConfig.Memory', 'json .HostConfig}}', '.HostConfig}}'))
            found.memory.add(name);
        }
      }
    }
    for (const row of statsNow(e)) found.memory.add(row.name);
  });
  if (sawOomTrue(ctx)) found.memory.add(WORKER);
  found.queue = lookedAtQueue(ctx);
  return found;
}

const mib = (bytes: number) => Math.round(bytes / MIB);

/** "próximo intento en 41 s": the restart manager's wait, live. */
function countdown(world: DockerWorld, c: Container): string | undefined {
  if (c.state.status !== 'restarting' || c.state.restartAt === undefined) return undefined;
  return `próximo intento en ${Math.max(0, Math.ceil((c.state.restartAt - world.now) / 1000))} s`;
}

/** Policy restarts and manual ones of a container (by ID) in the act's events, in order. */
function restartsOf(events: readonly LumenEvent[], id: string) {
  const out: { policy: boolean }[] = [];
  for (const e of events) if (e.type === 'container.restarted' && e.id === id) out.push(e);
  return out;
}

/** Act 3's pieces, applied to the boxes already laid out. */
export function act3Pieces(
  input: Act3MapInput,
  nodes: MapNode[],
  edges: MapEdge[],
  frames: MapFrame[],
): void {
  const { world, events, behaviors } = input;
  const found = discover(input);
  const node = (name: string) => nodes.find((n) => n.id === name);

  for (const c of world.containers) {
    const box = node(c.name);
    if (!box) continue;
    const badges: MapBadge[] = [...(box.badges ?? [])];

    // The loop: blinking with its countdown, a ↻ pulse on each restart by the policy.
    if (c.name === WORKER && found.loop) {
      if (c.state.status === 'restarting') {
        box.blink = true;
        box.detail = `Restarting (${c.state.exitCode})`;
        const left = countdown(world, c);
        if (left) box.countdown = left;
      } else if (c.state.status === 'running') {
        const up = Math.floor((world.now - c.state.startedAt) / 1000);
        if (up < 60) box.detail = box.detail?.replace(/^Up\b/, `Up ${up} s`) ?? `Up ${up} s`;
      }
      const restarts = restartsOf(events, c.id);
      const last = restarts.at(-1);
      if (last?.policy) box.pulse = { label: '↻', seq: restarts.length };
      else if (last && box.pulse) box.pulse = { ...box.pulse, seq: restarts.length };
    }

    // A manual stop the policy respects.
    const alive = c.state.status === 'running' || c.state.status === 'restarting';
    if (c.state.manuallyStopped && !alive && c.config.restartPolicy.name !== 'no') {
      badges.push({ icon: '⏸ frenado a mano', label: 'Frenado a mano', tone: 'muted' });
    }

    // The restart counter, with a "reset" flash after a manual restart.
    if (found.counter.has(c.name)) {
      const manual = restartsOf(events, c.id).filter((r) => !r.policy).length;
      badges.push({
        icon: `↻ ${c.state.restartCount}`,
        label: `Reinicios: ${c.state.restartCount}`,
        tone: c.state.restartCount > 0 ? 'warn' : 'muted',
        ...(manual > 0 ? { flash: { label: 'reset', seq: manual } } : {}),
      });
    }

    // Memory: the bar, and the OOM explosion.
    if (found.memory.has(c.name)) {
      const used = containerStats(world, behaviors, c).memory;
      const limit = c.config.memoryLimit;
      box.meter =
        limit > 0
          ? {
              label: `memoria ${mib(used)} / ${mib(limit)} MiB`,
              value: used,
              max: limit,
              ...(used / limit > 0.9 ? { tone: 'error' as const } : {}),
            }
          : { label: `${mib(used)} MiB · sin límite`, value: used };
      const ooms = events.filter((e) => e.type === 'container.oom' && e.id === c.id).length;
      if (ooms > 0) box.burst = { label: OOM, seq: ooms };
    }

    // The email queue.
    if (c.name === REDIS && found.queue) {
      const length = world.redis?.[storeKey(c)]?.[QUEUE]?.length ?? 0;
      badges.push({ icon: `${QUEUE} · ${length}`, label: `${QUEUE} · ${length}` });
    }

    if (badges.length) box.badges = badges;
  }

  // The queue's traffic: orders in (api → redis), emails out (redis → worker → smtp).
  const worker = world.containers.find((c) => c.name === WORKER);
  if (found.queue && node(REDIS)) {
    const orders = events.filter(
      (e) => e.type === 'http.request' && e.to === API && e.path === '/checkout' && e.status < 300,
    ).length;
    if (node(API)) {
      edges.push({ id: 'queue:api', from: API, to: REDIS, kind: 'traffic', flow: orders });
    }
    if (worker && node(WORKER)) {
      const sent = worker.logs.filter((l) => /Sent \d+ order confirmation email/.test(l.text));
      const smtp = worker.config.env
        .find((pair) => pair.startsWith('SMTP_HOST='))
        ?.slice('SMTP_HOST='.length);
      edges.push({
        id: 'queue:worker',
        from: REDIS,
        to: WORKER,
        kind: 'traffic',
        flow: sent.length,
      });
      if (smtp) {
        const box = node(WORKER);
        nodes.push({
          id: SMTP_NODE,
          kind: 'external',
          label: `✉ ${smtp}`,
          x: box?.x ?? 0,
          y: (box?.y ?? 0) + 210,
        });
        edges.push({
          id: 'smtp',
          from: WORKER,
          to: SMTP_NODE,
          kind: 'traffic',
          flow: sent.length,
        });
      }
    }
  }

  // A `docker run` that could not take its host port: a dashed red wire to it, "✖ ocupado".
  const ctx: LumenCtx = {
    world,
    initial: input.progress?.initial ?? world,
    events: [...events],
    missionEvents: [],
    answers: {},
    fired: [],
  };
  const standalone = new Set(runContainers(ctx));
  for (const e of events) {
    if (e.type !== 'port.bind.failed') continue;
    const c = world.containers.find((x) => x.name === e.container);
    if (!c || c.state.status !== 'created' || !node(c.name) || !node(`port:${e.port}`)) continue;
    const id = `bind-failed:${c.name}:${e.port}`;
    if (edges.some((x) => x.id === id)) continue;
    edges.push({
      id,
      from: c.name,
      to: `port:${e.port}`,
      label: '✖ ocupado',
      kind: 'traffic',
      tone: 'error',
      dashed: true,
    });
  }
  // Sockets of standalone containers are green.
  for (const c of world.containers) {
    if (!standalone.has(c.id) || c.state.status !== 'running') continue;
    for (const p of c.config.ports) {
      const socket = node(`port:${p.hostPort}`);
      if (socket) socket.tone = 'ok';
    }
  }

  // The machine: everything on it, its ports as sockets on its edge.
  const inside = nodes.filter((n) => n.kind !== 'client' && n.kind !== 'external').map((n) => n.id);
  if (inside.length)
    frames.push({ id: 'host:prod-01', kind: 'host', label: 'prod-01', nodes: inside });
}
