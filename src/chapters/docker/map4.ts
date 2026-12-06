/**
 * Acts 4 and 5 on Lumen's Map. Source of truth: chapters/docker/script.md, "The Map in Act 4" and
 * "The Map in Act 5". Each piece appears when the user discovers it with a command; with layer
 * `images` (Act 4 closed, and all of Act 5) the Act 4 pieces are shown for what exists.
 *
 * Act 4 (layer `act4`, or `images`):
 * - The build bench: a frame "/srv/build/lumen/api" with its `Dockerfile`, a greyed `.env`
 *   ("ignorado por git") once a listing of the folder shows it, and `.dockerignore` with the
 *   `.env` crossed out once the user discovers the file (`cat`/`ls`, or a build that loads it).
 * - Layer stacks over the images built from the clone (at the end of their build) and over any
 *   image the user ran `docker history` on: one bar per Dockerfile step, gray from the cache
 *   (with its age), green when new. `COPY` bars of a multi-stage image say what crossed from the
 *   build stage.
 * - The leaked file: a red chip ".env · contraseñas" on A's image once the user saw `.env` inside
 *   it, pinned to the `COPY . .` bar when A's stack is there.
 * - Tags as pointers: an image with no tag keeps its box, "sin nombre" (map.ts).
 * - The staging ghost (`staging`, gray with `staging-gone`): told, not simulated.
 *
 * Act 5 (layer `act5`, or `deploy`):
 * - `API_TAG` from `.env` to the boxes whose image it names (the link, never the value).
 * - Health dots on the API box (its last three checks) and the outcome of the last `--wait`.
 * - The version envelope: what runs against what an `up -d` would bring, revealed by M5.2's
 *   gate (or later). A one-off `API_TAG=… docker compose …` pulses on the API box.
 * - Dependency chips: `dbpool-lite`'s version seen inside an image.
 */
import type { DockerWorld, HistoryEntry, Image } from '../../simulators/docker';
import type { MapEdge, MapEnvelope, MapFrame, MapNode, MapStackBar } from '../../engine';
import { boxHeight, boxWidth } from '../../engine/mapModel';
import { API, MIGRATIONS, WORKER, type LumenCtx } from './acts/incident';
import {
  A_SHA,
  apiTagOf,
  composeRuns,
  isBuiltFrom,
  looksInside,
  resolveImage,
  sawEnvInside,
  builtToday,
} from './acts/images';
import { ROLLED_BACK, checkedWhatComposeWouldDeploy, lastApiCreation } from './acts/act5';
import { dockerCall } from './acts/lines';
import { printed } from './acts/resources';
import type { LumenEvent } from './events';
import type { MapProgress } from './mapEnvelope';
import { API_DIR } from './world/clone';

const COLUMN = 206;
const ENV_NODE = 'file:/srv/lumen/.env';
const BENCH = {
  dockerfile: 'bench:Dockerfile',
  env: 'bench:.env',
  ignore: 'bench:.dockerignore',
};
const STAGING = 'external:staging-01';
/** The version the lockfile pins (Act 5): any other seen inside an image is red. */
const LOCKED_DBPOOL = '2.3.1';

export interface Act4MapInput {
  world: DockerWorld;
  events: readonly LumenEvent[];
  layers: ReadonlySet<string>;
  progress?: MapProgress | undefined;
  /** `/srv/lumen/.env` on disk now. */
  envFile?: string | undefined;
  /** `/srv/lumen/compose.yaml` on disk now. */
  composeFile?: string | undefined;
}

const imageNodeId = (id: string) => `image:${id}`;
const stackId = (id: string) => `layers:${id}`;

/** "hace 3 semanas": the age of a layer, in the words the Map uses. */
function age(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 14) return days === 1 ? 'hace 1 día' : `hace ${days} días`;
  return `hace ${Math.round(days / 7)} semanas`;
}

/** An instruction as the bar shows it: `RUN npm install`, `COPY . .`. */
const instruction = (entry: HistoryEntry): string =>
  entry.createdBy
    .replace(/^RUN \/bin\/sh -c /, 'RUN ')
    .replace(/\s+# buildkit$/, '')
    .replace(/\s+/g, ' ');

/**
 * Where the base image's history ends: by an image on the machine whose history the image starts
 * with, or else after the base's `CMD` (the last one before the image's own last entry).
 */
function baseOf(world: DockerWorld, image: Image): { length: number; name?: string } {
  const history = image.history ?? [];
  let found: { length: number; name?: string } | undefined;
  for (const other of world.images) {
    const theirs = other.history ?? [];
    if (other.id === image.id || other.origin || theirs.length >= history.length) continue;
    if (
      theirs.length > (found?.length ?? 0) &&
      theirs.every((h, i) => h.createdBy === history[i]?.createdBy)
    ) {
      found = { length: theirs.length, ...(other.tags[0] ? { name: other.tags[0] } : {}) };
    }
  }
  if (found) return found;
  for (let i = history.length - 2; i >= 0; i--) {
    if (/^CMD /.test(history[i]?.createdBy ?? '')) return { length: i + 1 };
  }
  return { length: 0 };
}

function stackOf(world: DockerWorld, image: Image, leaked: boolean): MapStackBar[] {
  const builtAt = image.origin?.builtAt ?? image.created;
  const multiStage = (image.history ?? []).some((h) => /^COPY \/app\//.test(h.createdBy));
  const base = baseOf(world, image);
  const own = (image.history ?? []).slice(base.length).filter((h) => !h.empty);
  const bars = own.map((h): MapStackBar => {
    const label = instruction(h);
    const cached = h.created < builtAt - 60_000;
    const fromBuild = multiStage && /^COPY \/app\//.test(h.createdBy);
    const bar: MapStackBar = {
      label: fromBuild ? `COPY --from=build ${label.slice(5)}` : label,
      tone: cached ? 'muted' : 'ok',
      note: cached ? `caché · ${age(world.now - h.created)}` : 'nueva',
    };
    if (leaked && label === 'COPY . .') {
      bar.tone = 'error';
      bar.chip = '.env · contraseñas';
    }
    return bar;
  });
  if (base.length === 0) return bars;
  return [
    { label: base.name ? `FROM ${base.name}` : 'FROM', tone: 'muted', note: 'imagen base' },
    ...bars,
  ];
}

const ctxOf = ({ world, events, progress }: Act4MapInput): LumenCtx => ({
  world,
  initial: progress?.initial ?? world,
  events: [...events],
  missionEvents: [],
  answers: progress?.answers ?? {},
  fired: progress?.fired ?? [],
});

/** The text printed by the line at `index` (its `terminal.output`, right after it). */
function outputOf(events: readonly LumenEvent[], index: number): string {
  for (let i = index + 1; i < events.length; i++) {
    const e = events[i];
    if (e?.type === 'terminal.output') return printed(e);
    if (e?.type === 'shell.line') return '';
  }
  return '';
}

interface BenchSeen {
  bench: boolean;
  env: boolean;
  ignore: boolean;
}

/** What of the build bench the user discovered (script: "The build bench"). */
function benchSeen(input: Act4MapInput, builtHere: boolean): BenchSeen {
  const { events, layers } = input;
  const seen: BenchSeen = { bench: builtHere, env: false, ignore: layers.has('images') };
  if (layers.has('images')) return { bench: true, env: false, ignore: true };
  events.forEach((e, i) => {
    if (e.type === 'shell.line' && e.place === 'server') {
      const here = e.cwd === API_DIR || e.line.includes(API_DIR);
      if (here) seen.bench = true;
      const text = outputOf(events, i);
      if (here && /^\s*ls\b/.test(e.line) && /\s\.env$/m.test(text)) seen.env = true;
      if (here && /\.dockerignore/.test(e.line) && /^\s*(cat|ls)\b/.test(e.line) && text) {
        seen.ignore = true;
      }
      if (here && /^\s*ls\b/.test(e.line) && /\s\.dockerignore$/m.test(text)) seen.ignore = true;
      if (/load \.dockerignore[\s\S]*?transferring context: (\d+)B/.test(text)) {
        const bytes = /load \.dockerignore[\s\S]*?transferring context: (\d+)B/.exec(text)?.[1];
        if (Number(bytes) > 2) seen.ignore = true;
      }
    }
  });
  return seen;
}

/** Images the user ran `docker history` on, by ID. */
function historied(world: DockerWorld, events: readonly LumenEvent[]): Set<string> {
  const ids = new Set<string>();
  for (const e of events) {
    if (e.type !== 'command.executed' || e.exitCode !== 0) continue;
    const call = dockerCall(e.argv);
    if (!call || call.sub !== 'history' || (call.group !== '' && call.group !== 'image')) continue;
    const ref = call.operands[0];
    const image = ref ? resolveImage(world, ref) : undefined;
    if (image) ids.add(image.id);
  }
  return ids;
}

/**
 * The last `docker compose up` line, if it waited: still waiting (the wait streams: frames come in
 * until it ends, and the API is not healthy yet), failed on `unhealthy`, or cut (`Ctrl+C`,
 * `--wait-timeout`).
 */
function lastWait(
  events: readonly LumenEvent[],
  healthy: boolean,
): 'waiting' | 'failed' | 'cut' | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type !== 'shell.line' || e.place !== 'server') continue;
    const up = composeRuns(e.line).find((r) => r.call.sub === 'up');
    if (!up) continue;
    if (!up.call.args.some((a) => a.startsWith('--wait'))) return undefined;
    let text = '';
    let interrupted = false;
    let over = false;
    for (const x of events.slice(i + 1)) {
      if (x.type === 'shell.line') over = true;
      if (x.type === 'terminal.interrupted' && !over) interrupted = true;
      if (x.type === 'terminal.output' && !over) text += printed(x);
    }
    if (text.includes('is unhealthy')) return 'failed';
    if (interrupted || text.includes('not healthy after') || text.includes('^C')) return 'cut';
    return over || healthy ? undefined : 'waiting';
  }
  return undefined;
}

/** `API_TAG` as Compose resolves it from `.env` and the default, without the user's shell. */
function wouldDeploy(envFile: string | undefined, composeFile: string | undefined): string {
  const fromEnv = /^API_TAG=(.*)$/m.exec(envFile ?? '')?.[1]?.trim();
  if (fromEnv) return fromEnv;
  return /\$\{API_TAG:-([^}]*)\}/.exec(composeFile ?? '')?.[1] ?? 'latest';
}

export function act4Pieces(
  input: Act4MapInput,
  nodes: MapNode[],
  edges: MapEdge[],
  frames: MapFrame[],
): MapEnvelope[] {
  const { world, events, layers } = input;
  const act4 = layers.has('act4') || layers.has('images');
  const act5 = layers.has('act5') || layers.has('deploy');
  if (!act4 && !act5) return [];
  const ctx = ctxOf(input);
  const node = (id: string) => nodes.find((n) => n.id === id);
  const cards: MapEnvelope[] = [];

  // --- Layer stacks over their images ---
  const built = world.images.filter((i) => i.origin?.context === API_DIR && builtToday(i));
  const looked = historied(world, events);
  const leaked = sawEnvInside(ctx);
  const stacked = world.images.filter((i) => built.includes(i) || looked.has(i.id));
  const stackNodes: MapNode[] = [];
  for (const image of stacked) {
    const box = node(imageNodeId(image.id));
    if (!box) continue;
    const isA = isBuiltFrom(image, A_SHA);
    const bars = stackOf(world, image, leaked && isA);
    if (!bars.length) continue;
    const height = boxHeight({ stack: bars });
    const tag = image.tags[0]?.split(':')[1];
    stackNodes.push({
      id: stackId(image.id),
      kind: 'layers',
      label: tag ? `lumen-api:${tag}` : 'sin nombre',
      detail: image.id.slice(0, 12),
      stack: bars,
      x: box.x - (boxWidth({ stack: bars }) - 176) / 2,
      y: -40 - height,
    });
    edges.push({
      id: `stack->${image.id}`,
      from: stackId(image.id),
      to: imageNodeId(image.id),
      kind: 'image',
    });
  }
  // Stacks are wider than a column: side by side, each as close over its image as it fits.
  stackNodes.sort((a, b) => a.x - b.x);
  stackNodes.forEach((n, i) => {
    const prev = stackNodes[i - 1];
    if (prev) n.x = Math.max(n.x, prev.x + boxWidth(prev) + 24);
  });
  nodes.push(...stackNodes);

  // --- The leaked file, on A's image while its stack is not there ---
  if (leaked) {
    for (const image of world.images.filter((i) => isBuiltFrom(i, A_SHA))) {
      const box = node(imageNodeId(image.id));
      if (!box || stackNodes.some((s) => s.id === stackId(image.id))) continue;
      box.badges = [
        ...(box.badges ?? []),
        { icon: '.env · contraseñas', label: '.env · contraseñas', tone: 'error' },
      ];
      box.tone = 'error';
    }
  }

  // --- Dependency chips: dbpool-lite's version seen inside an image ---
  for (const look of looksInside(ctx)) {
    if (!look.dbpool || !look.image) continue;
    const box = node(imageNodeId(look.image.id));
    if (!box) continue;
    const chip = `dbpool-lite ${look.dbpool}`;
    if (box.badges?.some((b) => b.label === chip)) continue;
    box.badges = [
      ...(box.badges ?? []),
      { icon: chip, label: chip, tone: look.dbpool === LOCKED_DBPOOL ? 'ok' : 'error' },
    ];
  }

  // --- The build bench ---
  const top = Math.min(0, ...stackNodes.map((n) => n.y)) - 40 - 112 - 52;
  const bench = benchSeen(input, built.length > 0);
  if (act4 && bench.bench) {
    const members = [BENCH.dockerfile];
    nodes.push({
      id: BENCH.dockerfile,
      kind: 'file',
      label: 'Dockerfile',
      detail: 'cómo se arma la imagen',
      x: 0,
      y: top,
    });
    if (bench.env && !layers.has('images')) {
      members.push(BENCH.env);
      nodes.push({
        id: BENCH.env,
        kind: 'file',
        label: '.env',
        detail: bench.ignore ? 'no entra: .dockerignore' : 'ignorado por git',
        tone: 'muted',
        ...(bench.ignore ? { struck: true } : {}),
        x: COLUMN,
        y: top,
      });
    }
    if (bench.ignore) {
      members.push(BENCH.ignore);
      nodes.push({
        id: BENCH.ignore,
        kind: 'file',
        label: '.dockerignore',
        detail: 'lo que no entra al build',
        x: 2 * COLUMN,
        y: top,
      });
    }
    frames.push({ id: 'bench', kind: 'project', label: API_DIR, nodes: members });
  }

  // --- The staging ghost (told by Lucía; gone in Act 5) ---
  if (layers.has('staging') && !layers.has('images')) {
    const a = world.images.find((i) => isBuiltFrom(i, A_SHA) && node(imageNodeId(i.id)));
    const right = Math.max(0, ...nodes.map((n) => n.x)) + COLUMN;
    const gone = layers.has('staging-gone');
    nodes.push({
      id: STAGING,
      kind: 'external',
      label: 'staging-01',
      detail: gone ? 'la imagen ya no está' : 'Lucía subió esta imagen',
      tone: 'muted',
      x: right,
      y: 0,
    });
    if (a) {
      edges.push({
        id: `staging<-${a.id}`,
        from: imageNodeId(a.id),
        to: STAGING,
        kind: 'link',
        dashed: true,
        ...(gone ? { tone: 'muted' as const } : {}),
      });
    }
  }

  if (!act5) return cards;

  // --- Where the version comes from: API_TAG names the image of these boxes ---
  if (node(ENV_NODE)) {
    for (const name of [API, WORKER, MIGRATIONS]) {
      if (!node(name)) continue;
      edges.push({
        id: `api-tag->${name}`,
        from: ENV_NODE,
        to: name,
        kind: 'config',
        label: name === API ? 'API_TAG · arma el nombre de la imagen' : 'API_TAG',
      });
    }
  }

  // --- Health on deploy ---
  const api = world.containers.find((c) => c.name === API);
  const apiBox = node(API);
  if (api && apiBox) {
    const checks = (api.state.healthLog ?? []).slice(-3);
    if (checks.length) {
      apiBox.badges = [
        ...(apiBox.badges ?? []),
        ...checks.map((h, i) => ({
          icon: h.exitCode === 0 ? '✔' : '✖',
          label: `Chequeo de salud ${i + 1}: ${h.exitCode === 0 ? 'ok' : 'falló'}`,
          tone: h.exitCode === 0 ? ('ok' as const) : ('error' as const),
        })),
      ];
    }
    const wait = lastWait(events, api.state.health === 'healthy');
    if (wait === 'waiting') apiBox.countdown = '⌛ --wait: esperando que esté sana';
    if (wait === 'failed') apiBox.note = '✖ --wait falló: la v1 ya no está';
    if (wait === 'cut') apiBox.note = '--wait cortado: el deploy sigue';

    // A one-off override, on the last line that ran Compose.
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e?.type !== 'shell.line' || e.place !== 'server') continue;
      const runs = composeRuns(e.line);
      if (!runs.length) continue;
      const prefix = runs.find((r) => r.prefix !== undefined)?.prefix;
      if (prefix !== undefined && !apiBox.pulse) {
        apiBox.pulse = { label: `API_TAG=${prefix} · solo este comando`, seq: i };
      }
      break;
    }
  }

  // --- The version envelope ---
  const answered = input.progress?.answers['m52-next-up'] !== undefined;
  const revealed =
    layers.has('deploy') ||
    answered ||
    (ctx.fired.includes(ROLLED_BACK) && checkedWhatComposeWouldDeploy(ctx, lastApiCreation(ctx)));
  if (revealed && api && apiBox) {
    const running = apiTagOf(world) ?? api.image;
    const worker = apiTagOf(world, WORKER);
    const runs = worker && worker !== running ? `${running} (worker: ${worker})` : running;
    const would = wouldDeploy(input.envFile, input.composeFile);
    cards.push({
      node: API,
      title: 'Sobre de la versión',
      columns: ['Lo que corre', 'Lo que levantaría un up -d'],
      rows: [{ name: 'API_TAG', left: runs, right: would, differs: runs !== would }],
      open: true,
    });
  }
  return cards;
}
