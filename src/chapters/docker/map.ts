/**
 * Lumen's Map: what the user has discovered on prod-01, drawn from the world. Source of truth:
 * chapters/docker/script.md, the "Map:" line of each Act 1 mission.
 *
 * - Containers, images, the published port, the network and the volume appear when they show up
 *   in a command's output (`entity.discovered`).
 * - Layers are revealed when a mission closes (`mapReveal`): `details` (health and restart
 *   policy, M1.4), `db-link` (api → db, M1.6), `compose` (the project frame, M1.7) and `all` (the
 *   act closed: the map is complete).
 * - The store's requests animate notebook → :80 → web → api (M1.5).
 * - With the project frame comes its compose.yaml: picking a service highlights its box (M1.7).
 *   The YAML the user reads is in the Terminal, where nothing can be clicked, so the Map shows
 *   the file's services next to the boxes.
 * - Act 2 (script: the "Map:" lines of M2.1–M2.4 and the challenge, and "The frozen envelope"):
 *   a checkout's outcome flashes on the web → api hop; a box restarted in place pulses
 *   ("Reiniciado: mismo ID"); after M2.2 the `.env` file appears with a dashed edge to the API
 *   and the API carries a red badge while its key is empty; the frozen envelopes (mapEnvelope.ts).
 */
import type { Container, DockerWorld } from '../../simulators/docker';
import type {
  MapBadge,
  MapEdge,
  MapFrame,
  MapLegend,
  MapModel,
  MapNode,
  MapTone,
} from '../../engine';
import type { LumenEvent } from './events';
import { envelopes, type MapProgress } from './mapEnvelope';

const COLUMN = 206;
const ROW = { images: 0, containers: 210, volumes: 420 };
/** The notebook goes over the published port, in the images row. */
const PORT_X = -COLUMN - 20;

/** Column of each container; images go over the container they feed, volumes under. */
const CONTAINER_COLUMN: Record<string, number> = {
  'lumen-web': 0,
  'lumen-api': 1,
  'lumen-worker': 2,
  'lumen-migrations': 3,
  'lumen-redis': 4,
  'lumen-db': 5,
};
const IMAGE_COLUMN: Record<string, number> = {
  'lumen-web:4f2a91c': 0,
  'lumen-api:9c1d2e0': 1,
  'lumen-api:4f2a91c': 2,
  'lumen-web:9c1d2e0': 3,
  'redis:7.2': 4,
  'mysql:8.0': 5,
};

const CLIENT = 'client';
const portId = (port: number) => `port:${port}`;
const imageNodeId = (id: string) => `image:${id}`;

export interface LumenMapInput {
  world: DockerWorld;
  /** Events of the current act, in order. */
  events: readonly LumenEvent[];
  /** Layers revealed by closed missions (`mapReveal`). */
  layers: ReadonlySet<string>;
  /** The engine's state (Act 2: envelopes, the `.env` node's pulse). */
  progress?: MapProgress;
  /** `/srv/lumen/.env` as it is on the server's disk now (Act 2: envelopes). */
  envFile?: string;
}

const ENV_NODE = 'file:/srv/lumen/.env';

/** How many times each container (by ID) was restarted in place (started again after a stop). */
function restartsInPlace(events: readonly LumenEvent[]): Map<string, number> {
  const last = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const e of events) {
    if (e.type === 'container.stopped' || e.type === 'container.created') last.set(e.id, e.type);
    else if (e.type === 'container.started') {
      if (last.get(e.id) === 'container.stopped') counts.set(e.id, (counts.get(e.id) ?? 0) + 1);
      last.set(e.id, e.type);
    }
  }
  return counts;
}

function statusText(c: Container): string {
  switch (c.state.status) {
    case 'running':
      return 'Up';
    case 'exited':
      return `Exited (${c.state.exitCode})`;
    default:
      return c.state.status[0]?.toUpperCase() + c.state.status.slice(1);
  }
}

function tone(c: Container): MapTone {
  if (c.state.health === 'unhealthy') return 'error';
  if (c.state.status === 'restarting') return 'warn';
  if (c.state.status !== 'running') return c.state.exitCode === 0 ? 'muted' : 'error';
  return 'ok';
}

function badges(c: Container): MapBadge[] {
  const out: MapBadge[] = [];
  if (c.state.health === 'healthy') out.push({ icon: '♥ healthy', label: 'Salud: healthy' });
  else if (c.state.health === 'unhealthy')
    out.push({ icon: '✚ unhealthy', label: 'Salud: unhealthy', tone: 'error' });
  else if (c.state.health === 'starting')
    out.push({ icon: '… starting', label: 'Salud: starting', tone: 'warn' });
  const policy = c.config.restartPolicy.name;
  out.push({
    icon: `↻ ${policy}`,
    label: `Política de reinicio: ${policy}`,
    tone: policy === 'no' ? 'muted' : 'ok',
  });
  return out;
}

function hostPorts(c: Container): string {
  return c.config.ports.map((p) => `:${p.hostPort}→${p.containerPort}`).join(' ');
}

export function lumenMap({ world, events, layers, progress, envFile }: LumenMapInput): MapModel {
  const all = layers.has('all');
  const found = new Set<string>();
  for (const e of events) if (e.type === 'entity.discovered') found.add(`${e.kind}:${e.id}`);
  const seen = (kind: string, id: string) => all || found.has(`${kind}:${id}`);

  const nodes: MapNode[] = [];
  const edges: MapEdge[] = [];
  const frames: MapFrame[] = [];

  // --- Containers ---
  const containers = world.containers.filter((c) => seen('container', c.name));
  const restarts = restartsInPlace(events);
  const envFileShown = layers.has('env-file');
  let extra = Object.keys(CONTAINER_COLUMN).length;
  for (const c of containers) {
    // By ID: a container recreated with the same name is a new one, not restarted.
    const restarted = restarts.get(c.id);
    const noKey =
      envFileShown &&
      c.config.labels['com.docker.compose.service'] === 'api' &&
      !c.config.env.some((e) => e.startsWith('PAYMENT_API_KEY=') && e.length > 16);
    const boxBadges = layers.has('details') || all ? badges(c) : [];
    if (noKey)
      boxBadges.push({
        icon: 'PAYMENT_API_KEY (vacía)',
        label: 'PAYMENT_API_KEY (vacía)',
        tone: 'error',
      });
    const column = CONTAINER_COLUMN[c.name] ?? extra++;
    const ports = c.state.status === 'running' ? hostPorts(c) : '';
    const oneOff =
      c.config.restartPolicy.name === 'no' && c.state.status === 'exited' && c.state.exitCode === 0;
    nodes.push({
      id: c.name,
      kind: 'container',
      label: c.name,
      detail: [statusText(c), ports].filter(Boolean).join(' · '),
      tone: tone(c),
      ...(oneOff ? { note: 'tarea de una sola vez' } : {}),
      ...(boxBadges.length ? { badges: boxBadges } : {}),
      ...(restarted ? { pulse: { label: 'Reiniciado: mismo ID', seq: restarted } } : {}),
      x: column * COLUMN,
      y: ROW.containers,
    });
  }
  const shown = new Set(containers.map((c) => c.name));

  // --- Images: one box per image ID, with every tag that points to it ---
  let extraImage = Object.keys(IMAGE_COLUMN).length;
  for (const image of world.images) {
    const refs = image.tags.length ? image.tags : [image.id];
    if (!refs.some((r) => seen('image', r)) && !seen('image', image.id)) continue;
    const [first] = refs;
    const repo = image.tags[0]?.split(':')[0] ?? '<none>';
    const tags = image.tags.map((t) => t.split(':')[1]).join(', ');
    const users = world.containers.filter((c) => c.imageId === image.id);
    const column =
      image.tags.map((t) => IMAGE_COLUMN[t]).find((c) => c !== undefined) ?? extraImage++;
    nodes.push({
      id: imageNodeId(image.id),
      kind: 'image',
      label: repo,
      detail: `${tags || '<none>'} · ${image.id.replace('sha256:', '').slice(0, 12)}`,
      tone: users.length ? 'ok' : 'muted',
      ...(users.length ? {} : { note: 'sin contenedores' }),
      x: column * COLUMN,
      y: ROW.images,
    });
    for (const c of users) {
      if (shown.has(c.name)) {
        edges.push({
          id: `${first}->${c.name}`,
          from: imageNodeId(image.id),
          to: c.name,
          kind: 'image',
        });
      }
    }
  }

  // --- The published port and the requests from the notebook's Browser ---
  const requests = events.filter(
    (e): e is Extract<LumenEvent, { type: 'http.request' }> => e.type === 'http.request',
  );
  let entryRequests: typeof requests = [];
  for (const c of containers) {
    if (c.state.status !== 'running') continue;
    for (const p of c.config.ports) {
      if (!seen('port', String(p.hostPort))) continue;
      nodes.push({
        id: portId(p.hostPort),
        kind: 'port',
        label: `prod-01 :${p.hostPort}`,
        detail: `${p.hostIp}:${p.hostPort} → ${c.name}:${p.containerPort}`,
        x: PORT_X,
        y: ROW.containers,
      });
      edges.push({
        id: `port-${p.hostPort}`,
        from: portId(p.hostPort),
        to: c.name,
        kind: 'traffic',
      });
      // Requests that came in through the published port (the outer request of a page load).
      const incoming = requests.filter((r) => r.to === c.name && r.from === r.to);
      if (incoming.length && !nodes.some((n) => n.id === CLIENT)) {
        entryRequests = incoming;
        nodes.push({
          id: CLIENT,
          kind: 'client',
          label: 'Tu notebook',
          detail: 'Navegador → lumen.example',
          x: PORT_X,
          y: ROW.images,
        });
        edges.push({
          id: 'client',
          from: CLIENT,
          to: portId(p.hostPort),
          kind: 'traffic',
          route: 'down',
        });
      }
    }
  }
  // Container-to-container requests (web → api) once both are on the map.
  const hops = new Set<string>();
  for (const r of requests) {
    if (r.from !== r.to && shown.has(r.from) && shown.has(r.to)) hops.add(`${r.from}->${r.to}`);
  }
  for (const hop of hops) {
    const [from = '', to = ''] = hop.split('->');
    edges.push({ id: `http:${hop}`, from, to, kind: 'traffic' });
  }

  let traffic: MapModel['traffic'];
  if (entryRequests.length) {
    // The last page load: up to the last three requests (page, catalog, and the api behind it).
    const last = requests.slice(-3);
    const path = ['client'];
    const entry = edges.find((e) => e.id.startsWith('port-'));
    if (entry) path.push(entry.id);
    for (const r of last) {
      const id = `http:${r.from}->${r.to}`;
      if (edges.some((e) => e.id === id) && !path.includes(id)) path.push(id);
    }
    // A purchase from the store: its outcome on the web → api hop (M2.1 red "500", M2.4 green "201").
    const outer = requests.at(-1);
    const hop = 'http:lumen-web->lumen-api';
    const flash =
      outer && outer.from === outer.to && outer.path === '/api/checkout' && path.includes(hop)
        ? {
            edge: hop,
            label: String(outer.status),
            tone: (outer.status >= 500 ? 'error' : 'ok') as MapTone,
          }
        : undefined;
    traffic = { seq: entryRequests.length, edges: path, ...(flash ? { flash } : {}) };
  }

  // --- Who talks to the database (M1.6): DB_HOST names another container on the network ---
  if (layers.has('db-link') || all) {
    for (const c of containers) {
      for (const pair of c.config.env) {
        const at = pair.indexOf('=');
        const key = pair.slice(0, at);
        const value = pair.slice(at + 1);
        if (key !== 'DB_HOST' || c.state.status !== 'running') continue;
        const target = containers.find(
          (t) => t !== c && t.config.networks.some((n) => n.aliases.includes(value)),
        );
        if (target) {
          edges.push({
            id: `link:${c.name}->${target.name}`,
            from: c.name,
            to: target.name,
            label: `${key}=${value}`,
            kind: 'link',
          });
        }
      }
    }
  }

  // --- The project's .env (Act 2, from M2.2): a file that gives boxes their secrets ---
  if (envFileShown) {
    const edits = progress?.transcript.filter((e) => e.kind === 'effect').length ?? 0;
    nodes.push({
      id: ENV_NODE,
      kind: 'file',
      label: '/srv/lumen/.env',
      ...(edits ? { pulse: { label: 'editado recién', seq: edits } } : {}),
      // Under the API, in the volumes row: between images and containers there is no room.
      x: COLUMN,
      y: ROW.volumes,
    });
    if (shown.has('lumen-api')) {
      edges.push({
        id: 'config:api',
        from: ENV_NODE,
        to: 'lumen-api',
        label: 'PAYMENT_API_KEY',
        kind: 'config',
      });
    }
    // The worker's edge only once it is recreated in the challenge: the Map does not answer "who uses it".
    const from = progress?.starts?.['M2.challenge'];
    const workerRecreated =
      from !== undefined &&
      events.slice(from).some((e) => e.type === 'container.created' && e.name === 'lumen-worker');
    if (workerRecreated && shown.has('lumen-worker')) {
      edges.push({
        id: 'config:worker',
        from: ENV_NODE,
        to: 'lumen-worker',
        label: 'SMTP_PASSWORD',
        kind: 'config',
      });
    }
  }

  // --- Volumes, under the container that mounts them ---
  for (const volume of world.volumes) {
    if (!seen('volume', volume.name)) continue;
    const owner = containers.find((c) => c.config.mounts.some((m) => m.name === volume.name));
    const ownerNode = owner && nodes.find((n) => n.id === owner.name);
    const destination = owner?.config.mounts.find((m) => m.name === volume.name)?.destination;
    nodes.push({
      id: `volume:${volume.name}`,
      kind: 'volume',
      label: volume.name,
      ...(destination ? { detail: destination } : {}),
      x: ownerNode ? ownerNode.x : (CONTAINER_COLUMN['lumen-db'] ?? 0) * COLUMN,
      y: ROW.volumes,
    });
    if (owner) {
      edges.push({
        id: `volume:${owner.name}`,
        from: owner.name,
        to: `volume:${volume.name}`,
        kind: 'volume',
      });
    }
  }

  // --- The network, as a frame around the containers on it ---
  for (const network of world.networks) {
    if (!seen('network', network.name) && !layers.has('compose')) continue;
    const members = containers.filter((c) =>
      c.config.networks.some((n) => n.name === network.name),
    );
    if (members.length) {
      frames.push({
        id: `network:${network.name}`,
        kind: 'network',
        label: `red ${network.name}`,
        nodes: members.map((c) => c.name),
      });
    }
  }

  // --- The Compose project (M1.7): its frame, and its compose.yaml with one entry per service ---
  let legend: MapLegend | undefined;
  if (layers.has('compose') || all) {
    const projects = new Map<string, string[]>();
    for (const c of containers) {
      const project = c.config.labels['com.docker.compose.project'];
      if (project) projects.set(project, [...(projects.get(project) ?? []), c.name]);
    }
    for (const [project, members] of projects) {
      const volumes = nodes
        .filter((n) => n.kind === 'volume')
        .filter(
          (n) =>
            world.volumes.find((v) => `volume:${v.name}` === n.id)?.labels[
              'com.docker.compose.project'
            ] === project,
        )
        .map((n) => n.id);
      const files = nodes.some((n) => n.id === ENV_NODE) ? [ENV_NODE] : [];
      frames.push({
        id: `project:${project}`,
        kind: 'project',
        label: `proyecto ${project} — compose.yaml`,
        nodes: [...members, ...volumes, ...files],
      });
      const services = containers
        .filter((c) => c.config.labels['com.docker.compose.project'] === project)
        // In the file's order, which is also the boxes' order from left to right.
        .sort((a, b) => (CONTAINER_COLUMN[a.name] ?? 99) - (CONTAINER_COLUMN[b.name] ?? 99))
        .map((c) => ({ service: c.config.labels['com.docker.compose.service'] ?? c.name, c }));
      legend = {
        title: `${project} · compose.yaml`,
        items: services.map(({ service, c }) => ({
          id: service,
          label: `${service}:`,
          detail: `→ ${c.name}`,
          nodes: [c.name],
        })),
      };
    }
  }

  const cards = progress && envFile !== undefined ? envelopes(world, progress, envFile) : [];
  return {
    nodes,
    edges,
    frames,
    ...(traffic ? { traffic } : {}),
    ...(legend ? { legend } : {}),
    ...(cards.length ? { envelopes: cards.filter((e) => shown.has(e.node)) } : {}),
  };
}
