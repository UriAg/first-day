/**
 * Act 7 on Lumen's Map. Source of truth: chapters/docker/script.md, "The Map in Act 7". Each piece
 * appears when the user discovers it (layer `act7`, from the act's start):
 *
 * - Missing boxes: the services of `/srv/lumen/compose.yaml` with no container, as dashed ghosts
 *   in the project frame ("no existe"), once the user saw the file's services. A `docker ps -a`
 *   that lacks them is not enough: absence is not discovery.
 * - The stray box: Nico's container (project `lumen`, folder `/srv/build/lumen`) outside the
 *   project frame, from its first listing. Once its labels were seen, a red chip with its project
 *   and folder, and the project frame's title says it spans two folders.
 * - `RECOS_URL`: the API's value once read; from M7.2's line 3 on, the red
 *   "`localhost` = la API misma".
 * - DNS arrows: the last line's name resolutions from inside a container, dotted, to the box the
 *   name led to (its current IP); on the default bridge, a grey "sin DNS".
 * - The orphan cylinder: an anonymous volume no container mounts, on `docker volume ls`.
 *
 * The network itself is the `red lumen_default` frame around the boxes attached to it (Act 1's),
 * which the stray joins: its members are the "plugs". M7.4's second band (D211, D214, D223) is the
 * same frame for the network `lumen`, drawn by `map.ts` for every network of the world: a box
 * moved by Compose 5.8.1's rename plan (the same container, stopped) leaves the old frame for the
 * new one with a hollow plug (the badge "○ sin nombre": the network does not know its name) and
 * the tag "creado para `lumen_default`" (its `NetworkMode`); a start that fails on it marks it
 * "✖ busca `lumen_default`"; a recreated box is a new container there, with neither. A box left on
 * `lumen_default` keeps the old frame (so a split project shows); a half-recreated leftover
 * (`<12-hex>_lumen-api`) is muted, "a medio recrear"; a box created and never started has the
 * chip "creado, sin arrancar". A failed lookup of a box without its name ends in "✖ sin nombre".
 * The old frame goes when the network is removed (by Compose during an `up`, or by `docker
 * network rm`). Not drawn (the Map's contract has no tone for a frame, nor dashed boxes): the old
 * band dimming when nothing runs on it, and the leftovers' dashed outline.
 */
import { networkStatusOf, type Container, type DockerWorld } from '../../simulators/docker';
import { readFile } from './world/effects';
import type { VirtualFS } from '../../simulators/shell';
import type { MapEdge, MapFrame, MapNode } from '../../engine';
import { shown } from './acts/incident';
import type { LumenEvent } from './events';

const PROJECT_DIR = '/srv/lumen';
const NICO_DIR = '/srv/build/lumen';
const COLUMN = 206;
const ROW = { containers: 210, volumes: 420 };
/** The columns `map.ts` gives these boxes when they exist. */
const GHOST_COLUMN: Record<string, number> = { 'lumen-web': 0, 'lumen-migrations': 3 };

export interface Act7Input {
  world: DockerWorld;
  events: readonly LumenEvent[];
  layers: ReadonlySet<string>;
  fs: VirtualFS;
  /** The reactions fired so far (M7.2's line 3 reveals where `localhost` points). */
  fired?: readonly string[];
}

type Line = Extract<LumenEvent, { type: 'shell.line' }>;
const lines = (events: readonly LumenEvent[]): Line[] =>
  events.filter((e): e is Line => e.type === 'shell.line');

/** The services of a compose file, with their `container_name` if they set one. */
export function composeServices(content: string): { service: string; name?: string }[] {
  const out: { service: string; name?: string }[] = [];
  let inServices = false;
  for (const raw of content.split('\n')) {
    const line = raw.replace(/\s+#.*$/, '');
    if (/^\S/.test(line)) inServices = /^services:\s*$/.test(line);
    if (!inServices) continue;
    const service = /^ {2}([A-Za-z0-9_.-]+):\s*$/.exec(line)?.[1];
    if (service) out.push({ service });
    const name = /^ {4}container_name:\s*["']?([^"'\s]+)/.exec(line)?.[1];
    const last = out.at(-1);
    if (name && last) last.name = name;
  }
  return out;
}

/** The user saw the project file's services: the file itself, `config`, or `ps -a`. */
function sawServices(events: readonly LumenEvent[]): boolean {
  return lines(events).some((e) => {
    const inProject = e.cwd === PROJECT_DIR || e.line.includes(`${PROJECT_DIR}/compose.y`);
    if (/\b(cat|less|more|head|tail)\b.*compose\.ya?ml/.test(e.line) && inProject) return true;
    if (/\bdocker\s+compose\b.*\bconfig\b/.test(e.line) && inProject) return true;
    return /\bdocker\s+compose\b.*\bps\b.*(\s-a\b|--all\b)/.test(e.line) && inProject;
  });
}

/** prod's containers: project `lumen` from `/srv/lumen`. */
const isProd = (labels: Record<string, string>) =>
  labels['com.docker.compose.project'] === 'lumen' &&
  labels['com.docker.compose.project.working_dir'] === PROJECT_DIR;

/** Compose's temporary name while it recreates a container (D223). */
const isTemporary = (c: Container) => /^[0-9a-f]{12}_/.test(c.name);

/** The error of a start whose container still names a removed network (M7.4's state B). */
const MODE_ERROR = 'could not find a network matching network mode';

const isStray = (labels: Record<string, string>) =>
  labels['com.docker.compose.project'] === 'lumen' &&
  labels['com.docker.compose.project.working_dir'] === NICO_DIR;

export function act7Pieces(
  { world, events, layers, fs, fired = [] }: Act7Input,
  nodes: MapNode[],
  edges: MapEdge[],
  frames: MapFrame[],
): void {
  const found = new Set<string>();
  for (const e of events) if (e.type === 'entity.discovered') found.add(`${e.kind}:${e.id}`);
  const outputs = events.flatMap((e) =>
    e.type === 'terminal.output' && e.line !== null ? [{ line: e.line, text: shown(e) }] : [],
  );
  const project = frames.find((f) => f.id === 'project:lumen');

  // --- The stray: out of the project frame, only once listed ---
  for (const c of world.containers.filter((x) => isStray(x.config.labels))) {
    const index = nodes.findIndex((n) => n.id === c.name);
    if (index < 0) continue;
    if (!found.has(`container:${c.name}`)) {
      nodes.splice(index, 1);
      for (let i = edges.length - 1; i >= 0; i--) {
        if (edges[i]?.from === c.name || edges[i]?.to === c.name) edges.splice(i, 1);
      }
      for (const f of frames) f.nodes = f.nodes.filter((n) => n !== c.name);
      continue;
    }
    const node = nodes[index] as MapNode;
    const right = Math.max(...nodes.filter((n) => n.y === ROW.containers).map((n) => n.x));
    node.x = Math.max(right, node.x) + COLUMN + 40;
    if (project) project.nodes = project.nodes.filter((n) => n !== c.name);
    const labelsSeen =
      outputs.some(
        (o) => o.line.includes(c.name) && o.text.includes('com.docker.compose.project'),
      ) ||
      outputs.some(
        (o) =>
          /\bdocker\s+compose\s+ls\b/.test(o.line) &&
          o.text.includes(PROJECT_DIR) &&
          o.text.includes(NICO_DIR),
      ) ||
      layers.has('act7-project');
    if (labelsSeen) {
      const chip = `proyecto: lumen · desde ${NICO_DIR}`;
      node.badges = [...(node.badges ?? []), { icon: chip, label: chip, tone: 'error' }];
      if (project) project.label = 'proyecto lumen · 2 carpetas';
    }
  }

  // --- Missing boxes: the file's services without a container ---
  const file = readFile(fs, `${PROJECT_DIR}/compose.yaml`);
  if (file !== undefined && sawServices(events)) {
    const prod = world.containers.filter(
      (c) => c.config.labels['com.docker.compose.project'] === 'lumen' && !isStray(c.config.labels),
    );
    for (const { service, name } of composeServices(file)) {
      const box = name ?? `lumen-${service}-1`;
      const exists = prod.some((c) => c.config.labels['com.docker.compose.service'] === service);
      if (exists || nodes.some((n) => n.id === box)) continue;
      const id = `missing:${service}`;
      // Its own column when it has one (web, migrations); else after the row's end.
      const row = nodes.filter((n) => n.y === ROW.containers).map((n) => n.x);
      const column = GHOST_COLUMN[box];
      nodes.push({
        id,
        kind: 'container',
        label: box,
        detail: `servicio ${service}`,
        note: 'no existe',
        tone: 'muted',
        x: column !== undefined ? column * COLUMN : Math.max(0, ...row) + COLUMN,
        y: ROW.containers,
      });
      if (project) project.nodes.push(id);
    }
  }

  // --- RECOS_URL, and where `localhost` points ---
  const api = nodes.find((n) => n.id === 'lumen-api');
  // `printenv RECOS_URL` prints the bare value; `printenv`, `inspect` or `config` the pair.
  const value = [...outputs]
    .reverse()
    .map((o) =>
      /printenv\s+RECOS_URL/.test(o.line) && o.text.trim()
        ? o.text.trim()
        : /RECOS_URL[=:]\s*"?([^\s",]+)/.exec(o.text)?.[1],
    )
    .find((v) => v !== undefined);
  if (api && value) {
    api.badges = [
      ...(api.badges ?? []),
      { icon: `RECOS_URL=${value}`, label: 'RECOS_URL de la API', tone: 'muted' },
    ];
    // Lucía's line 3 said it (or the mission is over).
    if (
      (layers.has('act7-dns') || fired.includes('m72-line3')) &&
      /localhost|127\.0\.0\.1/.test(value)
    ) {
      api.badges.push({
        icon: '↺ localhost = la API misma',
        label: 'localhost adentro de un contenedor es el propio contenedor',
        tone: 'error',
      });
    }
  }

  // --- DNS arrows: the last line's resolutions from inside a container ---
  const last = events.findLastIndex((e) => e.type === 'shell.line');
  events.slice(last + 1).forEach((e, i) => {
    if (e.type !== 'dns.lookup' || !nodes.some((n) => n.id === e.from)) return;
    if (e.ok && e.to && nodes.some((n) => n.id === e.to)) {
      edges.push({
        id: `dns:${i}:${e.from}`,
        from: e.from,
        to: e.to,
        kind: 'link',
        dashed: true,
        label: `${e.name} → ${e.ip ?? '?'} · DNS de la red`,
      });
    } else if (!e.ok && e.network !== 'bridge') {
      // A box on that network that answers to the name, but was moved without it (D223).
      const target = world.containers.find(
        (c) =>
          c.state.status === 'running' &&
          c.config.networks.some((n) => n.name === e.network) &&
          (c.name === e.name || c.config.labels['com.docker.compose.service'] === e.name) &&
          !networkStatusOf(world, c).named,
      );
      if (!target || !nodes.some((n) => n.id === target.name)) return;
      edges.push({
        id: `dns:${i}:${e.from}`,
        from: e.from,
        to: target.name,
        kind: 'link',
        dashed: true,
        tone: 'error',
        label: `${e.name} ✖ sin nombre`,
      });
    } else if (!e.ok && e.network === 'bridge') {
      const id = `nodns:${e.from}`;
      if (!nodes.some((n) => n.id === id)) {
        const from = nodes.find((n) => n.id === e.from) as MapNode;
        nodes.push({
          id,
          kind: 'external',
          label: `✖ ${e.name}`,
          detail: 'sin DNS',
          tone: 'muted',
          x: from.x,
          y: from.y + 150,
        });
      }
      edges.push({
        id: `dns:${i}:${e.from}`,
        from: e.from,
        to: id,
        kind: 'link',
        dashed: true,
        tone: 'muted',
        label: 'sin DNS',
      });
    }
  });

  // --- M7.4: boxes moved without being recreated, failed starts, leftovers (D223) ---
  // eslint-disable-next-line no-control-regex
  const lastOutput = (outputs.at(-1)?.text ?? '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
  for (const c of world.containers.filter((x) => isProd(x.config.labels))) {
    const node = nodes.find((n) => n.id === c.name);
    if (!node) continue;
    const status = networkStatusOf(world, c);
    const badges = node.badges ?? [];
    if (c.config.networks.length > 0 && status.mode !== status.name) {
      const tag = `creado para ${status.mode}`;
      badges.push({ icon: tag, label: `HostConfig.NetworkMode: ${status.mode}`, tone: 'warn' });
    }
    if (status.exists && !status.named) {
      badges.push({
        icon: '○ sin nombre',
        label: `enchufado a ${status.name} sin sus nombres: nadie lo encuentra por nombre`,
        tone: 'warn',
      });
    }
    if (
      !status.modeExists &&
      c.state.status !== 'running' &&
      lastOutput.includes(MODE_ERROR) &&
      (new RegExp(`Container ${c.name} +Error`).test(lastOutput) || lastOutput.includes(c.id))
    ) {
      const chip = `✖ busca ${status.mode}`;
      badges.push({ icon: chip, label: 'no arranca: su red ya no existe', tone: 'error' });
    }
    if (isTemporary(c)) {
      node.note = 'a medio recrear';
      node.tone = 'muted';
    } else if (c.state.status === 'created') {
      const chip = 'creado, sin arrancar';
      badges.push({ icon: chip, label: chip, tone: 'muted' });
    }
    if (badges.length) node.badges = badges;
  }

  // --- The orphan cylinder: an anonymous volume no container mounts ---
  const listed = lines(events).some((e) => /\bdocker\s+volume\s+ls\b/.test(e.line));
  if (listed) {
    const mounted = new Set(
      world.containers.flatMap((c) =>
        c.config.mounts.filter((m) => m.type === 'volume').map((m) => m.name),
      ),
    );
    const shelf = nodes.filter((n) => n.y === ROW.volumes).map((n) => n.x);
    let x = (shelf.length ? Math.max(...shelf) : 0) + COLUMN;
    for (const v of world.volumes) {
      if (v.labels['com.docker.volume.anonymous'] === undefined || mounted.has(v.name)) continue;
      const id = `volume:${v.name}`;
      const label = 'anónimo · sin contenedor';
      const existing = nodes.find((n) => n.id === id);
      if (existing) {
        Object.assign(existing, { label, tone: 'muted' });
        continue;
      }
      nodes.push({
        id,
        kind: 'volume',
        label,
        detail: v.name.slice(0, 12),
        tone: 'muted',
        x,
        y: ROW.volumes,
      });
      x += COLUMN;
    }
  }
}
