/**
 * `docker build` with BuildKit (Engine 29: `docker build` is `docker buildx build`), from a
 * Dockerfile and a context folder in the host's filesystem (reference/outputs/act4-*).
 *
 * The model: each step of a stage is a layer whose cache key is its parent's key plus the
 * instruction and its inputs (for `COPY`, the destination and the content of what it copies; for
 * `RUN`, the command and the environment). A step whose key is in the machine's build cache is
 * `CACHED` and reuses that layer, files and creation time included. `RUN` steps are not executed:
 * the chapter says what each command does (`BuildHooks.run`); a command it does not know fails the
 * build with the simulator's message. Every build, even a fully cached one, is a new image ID.
 */
import { simulatorMessage, normalizePath, walk, type NodeMeta, type VirtualFS } from '../shell';
import { headAt } from '../git';
import { advanceWorldEvents } from './clock';
import { freeBytes } from './disk';
import { ignored, parseDockerfile, parseDockerignore, type Instruction } from './dockerfile';
import { hexId, humanSize, shortId } from './format';
import { fullRef, lookupRegistry, withTag } from './pull';
import type { Out } from './output';
import type {
  Behaviors,
  BuildCache,
  CachedLayer,
  DockerWorld,
  HistoryEntry,
  Image,
  ImageConfig,
  RootFs,
  SimEvent,
} from './types';

// --- What the chapter tells the simulator ---

/** What a `RUN` step sees: the image's files so far, its working directory and environment. */
export interface RunStepContext {
  command: string;
  /** Every file of the image at that step, by absolute path. */
  files: Record<string, string>;
  workdir: string;
  env: Record<string, string>;
  /** Simulated time the step runs (a dependency published yesterday resolves today). */
  now: number;
  /** The build context folder on the host. */
  context: string;
  /**
   * Bytes free on the server's disk when the step runs (Infinity without a disk model). A step
   * that writes more than that gets ENOSPC: its program fails and says so its own way (the
   * chapter's output and exit code).
   */
  freeBytes: number;
}

export type RunStepResult =
  | {
      /** Files the step adds or changes, by absolute path. */
      files?: Record<string, string>;
      dirs?: string[];
      meta?: Record<string, NodeMeta>;
      /** Programs the step installs on the PATH (`apk add curl`). */
      binaries?: string[];
      /** Lines the command prints, at ms from the step's start (shown by `--progress=plain`). */
      output?: { at: number; text: string }[];
      /** How long the step takes (ms). */
      duration: number;
      /** Bytes of the layer, if not computed from its files. */
      size?: number;
    }
  | {
      /** The command failed: its exit code and its output. */
      exitCode: number;
      output?: { at: number; text: string }[];
      duration: number;
    };

export interface BuildHooks {
  /** What a `RUN` command does in a build. undefined: the simulator does not know it. */
  run?(ctx: RunStepContext): RunStepResult | undefined;
  /** Data of a built image the chapter decides: which app it runs, its sizes. */
  image?(image: Image): Partial<Pick<Image, 'apps' | 'size' | 'contentSize'>>;
}

// --- Requests and results ---

export interface BuildRequest {
  /** Absolute path of the context folder. */
  context: string;
  /** Absolute path of the Dockerfile (default: `<context>/Dockerfile`). */
  dockerfile?: string;
  /** References to name the image with (`repo:tag`; `repo` alone is `repo:latest`). */
  tags: string[];
  noCache?: boolean;
}

/** One line of BuildKit's progress: a vertex (`[2/7] RUN …`) or one of its sub-lines. */
interface Sub {
  /** Text in the TTY view while it runs, and when done. */
  running: string;
  done: string;
  /** Lines of the plain view (`transferring dockerfile: 267B done`). */
  plain: string[];
  start: number;
  end: number;
}

interface Vertex {
  name: string;
  start: number;
  end: number;
  cached: boolean;
  subs: Sub[];
  logs: { at: number; text: string }[];
  /** Plain lines that replace the subs' (the export's own layout). */
  error?: string;
}

export type BuildOutcome =
  | {
      ok: true;
      world: DockerWorld;
      events: SimEvent[];
      image: Image;
      vertices: Vertex[];
      start: number;
      end: number;
    }
  | {
      ok: false;
      world: DockerWorld;
      events: SimEvent[];
      /** BuildKit's text after `ERROR: failed to build: failed to solve: `. */
      error?: string;
      /** The simulator's own message (something it does not build). */
      simulator?: string;
      /** The Dockerfile excerpt BuildKit prints before the error, if a step failed. */
      excerpt?: string;
      vertices: Vertex[];
      start: number;
      end: number;
    };

// --- Filesystem of an image under construction ---

interface ImageFs {
  files: Record<string, string>;
  dirs: Set<string>;
  meta: Record<string, NodeMeta>;
  binaries: Set<string>;
  /**
   * Bytes a file stands for beyond its own content: a step that declares its real size (`npm
   * install`'s 41.2MB) writes small stand-in files, and a `COPY --from` of them carries those
   * bytes into its own layer.
   */
  weight: Record<string, number>;
}

const cloneFs = (fs: ImageFs): ImageFs => ({
  files: { ...fs.files },
  dirs: new Set(fs.dirs),
  meta: { ...fs.meta },
  binaries: new Set(fs.binaries),
  weight: { ...fs.weight },
});

const fromRootFs = (rootfs: RootFs): ImageFs => ({
  files: { ...rootfs.files },
  dirs: new Set(rootfs.dirs ?? []),
  meta: { ...(rootfs.meta ?? {}) },
  binaries: new Set(rootfs.binaries),
  weight: {},
});

function ancestors(path: string): string[] {
  const out = ['/'];
  const parts = path.split('/').filter(Boolean);
  for (let i = 1; i < parts.length; i++) out.push('/' + parts.slice(0, i).join('/'));
  return out;
}

/**
 * Stacks a layer. A directory that several layers touch is an overlay merge: `ls -l` shows it
 * with 1 link (act4-13's `.` and `..`), modified when the last of them was made.
 */
function applyLayer(fs: ImageFs, layer: CachedLayer): void {
  Object.assign(fs.files, layer.files);
  for (const d of layer.dirs) fs.dirs.add(d);
  const touched = new Set<string>();
  for (const path of [...Object.keys(layer.files), ...layer.dirs]) {
    for (const a of ancestors(path)) touched.add(a);
  }
  for (const d of layer.dirs) touched.add(d);
  for (const d of touched) {
    const before = fs.meta[d];
    const merged = before !== undefined || d === '/' || (fs.dirs.has(d) && !layer.dirs.includes(d));
    fs.meta[d] = {
      ...before,
      mtime: layer.created,
      ...(merged ? { nlink: 1 } : {}),
    };
  }
  Object.assign(fs.meta, layer.meta);
  for (const b of layer.binaries) fs.binaries.add(b);
  // What the layer weighs beyond its files (see `ImageFs.weight`): shared among the files inside
  // the directories it made (`node_modules`, not the lockfile beside it), or all of them.
  const paths = Object.keys(layer.files);
  const inside = paths.filter((p) => layer.dirs.some((d) => p.startsWith(`${d}/`)));
  const heavy = inside.length > 0 ? inside : paths;
  const extra = layer.size - layerSize(layer.files, layer.dirs);
  for (const path of paths) delete fs.weight[path];
  if (extra > 0) for (const path of heavy) fs.weight[path] = extra / heavy.length;
}

/**
 * Bytes of a layer as Docker counts them (whole 4 KiB blocks): its files and every directory
 * it touches, root included. `WORKDIR /app` is 8.19kB, one small file in `/app` 12.3kB (act4-10).
 */
function layerSize(files: Record<string, string>, dirs: string[]): number {
  const touched = new Set<string>();
  let blocks = 0;
  for (const [path, content] of Object.entries(files)) {
    blocks += Math.max(1, Math.ceil(content.length / 4096));
    for (const a of ancestors(path)) touched.add(a);
  }
  for (const d of dirs) {
    touched.add(d);
    for (const a of ancestors(d)) touched.add(a);
  }
  return (blocks + touched.size) * 4096;
}

// --- Hashing ---

const hash = (...parts: string[]): string => hexId(parts.join('\u0000'));
/** The digest of an image's platform manifest (its ID is the manifest list's, containerd store). */ export const manifestDigest =
  (id: string): string => hash(id, 'manifest');

// --- Context ---

interface ContextFile {
  /** Path relative to the context. */
  path: string;
  content: string;
  meta: NodeMeta;
}

function readContext(
  fs: VirtualFS,
  context: string,
  patterns: string[],
): { files: ContextFile[]; dirs: ContextFile[] } {
  const files: ContextFile[] = [];
  const dirs: ContextFile[] = [];
  for (const { path, node } of walk(fs, context)) {
    if (ignored(path, patterns)) continue;
    const meta: NodeMeta = {};
    if (node.mode !== undefined) meta.mode = node.mode;
    if (node.mtime !== undefined) meta.mtime = node.mtime;
    if (node.kind === 'file') files.push({ path, content: node.content, meta });
    else dirs.push({ path, content: '', meta });
  }
  return { files, dirs };
}

/** BuildKit's sizes in the progress (`2.46kB`, `68B`): go-units `%.2f` of decimal bytes. */
function progressSize(bytes: number): string {
  if (bytes < 1000) return `${bytes}B`;
  const units = ['kB', 'MB', 'GB'];
  let value = bytes / 1000;
  let i = 0;
  while (value >= 1000 && i < units.length - 1) {
    value /= 1000;
    i++;
  }
  return `${value.toFixed(2)}${units[i] ?? 'kB'}`;
}

function fileAt(fs: VirtualFS, path: string): string | undefined {
  let node = fs.root as VirtualFS['root'] | VirtualFS['root']['children'][string] | undefined;
  for (const comp of path.split('/').filter(Boolean)) {
    node = node?.kind === 'dir' ? node.children[comp] : undefined;
  }
  return node?.kind === 'file' ? node.content : undefined;
}

// --- Stages ---

interface Stage {
  index: number;
  name: string;
  from: Extract<Instruction, { kind: 'FROM' }>;
  steps: Instruction[];
}

function stagesOf(instructions: Instruction[]): Stage[] {
  const stages: Stage[] = [];
  for (const ins of instructions) {
    if (ins.kind === 'FROM') {
      stages.push({
        index: stages.length,
        name: ins.as ?? `stage-${stages.length}`,
        from: ins,
        steps: [],
      });
    } else stages[stages.length - 1]?.steps.push(ins);
  }
  return stages;
}

/** Steps that show in the progress and count in `[n/N]`: the ones that make a layer. */
const isLayerStep = (ins: Instruction): boolean =>
  ins.kind === 'RUN' || ins.kind === 'COPY' || ins.kind === 'WORKDIR';

function instructionText(ins: Instruction): string {
  switch (ins.kind) {
    case 'FROM':
      return `FROM ${ins.image}`;
    case 'RUN':
      return `RUN ${ins.command}`;
    case 'COPY':
      return `COPY ${ins.text}`;
    case 'WORKDIR':
      return `WORKDIR ${ins.path}`;
    case 'ENV':
      return `ENV ${ins.pairs.map(([k, v]) => `${k}=${v}`).join(' ')}`;
    case 'USER':
      return `USER ${ins.user}`;
    case 'EXPOSE':
      return `EXPOSE ${ins.ports.join(' ')}`;
    case 'CMD':
    case 'ENTRYPOINT':
      return `${ins.kind} [${ins.argv.map((a) => JSON.stringify(a)).join(' ')}]`;
  }
}

/** `docker history`'s CREATED BY for a step (`RUN /bin/sh -c npm install # buildkit`). */
function historyText(ins: Instruction): string {
  switch (ins.kind) {
    case 'RUN':
      return `RUN /bin/sh -c ${ins.command} # buildkit`;
    case 'COPY':
      // `COPY --from=build /app/dist ./dist` shows without `--from` (act4-18).
      return `COPY ${ins.sources.join(' ')} ${ins.dest} # buildkit`;
    case 'CMD':
    case 'ENTRYPOINT':
      return ins.shellForm
        ? `${ins.kind} [${ins.argv.map((a) => JSON.stringify(a)).join(' ')}]`
        : `${ins.kind} [${ins.argv.map((a) => JSON.stringify(a)).join(' ')}]`;
    default:
      return instructionText(ins);
  }
}

// --- The build ---

const MS = {
  definition: 30,
  metadata: 300,
  dockerignore: 100,
  context: 100,
  workdir: 100,
  copy: 100,
};

/** Base image of a stage, as BuildKit resolves it: from the registry, pinned by digest. */
function resolveBase(world: DockerWorld, ref: string): { image: Image; digest: string } | string {
  const found = lookupRegistry(world, ref);
  const image = found.ok ? found.image : world.images.find((i) => i.tags.includes(withTag(ref)));
  if (!image) {
    const full = fullRef(withTag(ref));
    return `${ref}: failed to resolve source metadata for ${full}: ${full}: not found`;
  }
  return { image, digest: image.pull?.digest ?? hexId(`digest/${image.tags[0] ?? image.id}`) };
}

function newId(world: DockerWorld, salt: string): string {
  return hexId(`build/${world.now}/${world.images.length}/${salt}`);
}

/**
 * Builds an image: pure, over a world and the host's files. Usable by snapshot builders (build
 * at a past `world.now` to seed the cache and the images of earlier deploys).
 */
export function buildImage(
  world: DockerWorld,
  behaviors: Behaviors,
  hostFs: VirtualFS,
  hooks: BuildHooks | undefined,
  request: BuildRequest,
): BuildOutcome {
  const t0 = world.now;
  const vertices: Vertex[] = [];
  const context = normalizePath(request.context);
  const dockerfilePath = normalizePath(request.dockerfile ?? `${context}/Dockerfile`);
  const dockerfileName = dockerfilePath.slice(dockerfilePath.lastIndexOf('/') + 1);
  const dockerfile = fileAt(hostFs, dockerfilePath);

  const definition: Vertex = {
    name: `[internal] load build definition from ${dockerfileName}`,
    start: t0,
    end: t0 + MS.definition,
    cached: false,
    subs: [],
    logs: [],
  };
  const size = dockerfile === undefined ? 2 : dockerfile.length + 39;
  definition.subs.push({
    running: 'transferring dockerfile:',
    done: `transferring dockerfile: ${progressSize(size)}`,
    plain: [`transferring dockerfile: ${progressSize(size)} done`],
    start: t0,
    end: definition.end,
  });
  vertices.push(definition);
  const cache: BuildCache = world.buildCache ?? { layers: [], transfers: {} };
  const layers = [...cache.layers];
  // A failed build took its time too, and the steps that finished stay in the cache.
  const fail = (
    fields: { error?: string; simulator?: string; excerpt?: string },
    end: number,
  ): BuildOutcome => {
    const advanced = advanceWorldEvents(world, behaviors, end - t0);
    return {
      ok: false,
      world: { ...advanced.world, buildCache: { ...cache, layers } },
      events: advanced.events,
      vertices,
      start: t0,
      end,
      ...fields,
    };
  };

  if (dockerfile === undefined) {
    return fail(
      { error: `failed to read dockerfile: open ${dockerfileName}: no such file or directory` },
      definition.end,
    );
  }
  const parsed = parseDockerfile(dockerfile);
  if (!parsed.ok) {
    if ('unsupported' in parsed) {
      return fail(
        {
          simulator: `el Dockerfile usa ${parsed.unsupported}, que este simulador todavía no construye: no se construyó la imagen.`,
        },
        definition.end,
      );
    }
    return fail({ error: parsed.error }, definition.end);
  }
  const stages = stagesOf(parsed.instructions);
  const multi = stages.length > 1;

  // Base images, resolved once per reference (`load metadata for …`).
  const bases = new Map<string, { image: Image; digest: string }>();
  let t = definition.end;
  for (const stage of stages) {
    const ref = stage.from.image;
    if (stages.some((s) => s.name === ref && s.index < stage.index) || bases.has(ref)) continue;
    const base = resolveBase(world, ref);
    const vertex: Vertex = {
      name: `[internal] load metadata for ${fullRef(withTag(ref))}`,
      start: t,
      end: t + MS.metadata,
      cached: false,
      subs: [],
      logs: [],
    };
    vertices.push(vertex);
    if (typeof base === 'string') {
      vertex.error = base;
      return fail({ error: base }, vertex.end);
    }
    bases.set(ref, base);
  }
  t += MS.metadata;

  // .dockerignore, then the files the COPY steps ask for.
  const ignoreText = fileAt(hostFs, `${context}/.dockerignore`);
  const patterns = ignoreText === undefined ? [] : parseDockerignore(ignoreText);
  const ignoreSize = ignoreText === undefined ? 2 : ignoreText.length + 40;
  vertices.push({
    name: '[internal] load .dockerignore',
    start: t,
    end: t + MS.dockerignore,
    cached: false,
    subs: [
      {
        running: 'transferring context:',
        done: `transferring context: ${progressSize(ignoreSize)}`,
        plain: [`transferring context: ${progressSize(ignoreSize)} done`],
        start: t,
        end: t + 20,
      },
    ],
    logs: [],
  });
  t += MS.dockerignore;

  const ctx = readContext(hostFs, context, patterns);
  const copySources = stages.flatMap((s) =>
    s.steps.flatMap((i) => (i.kind === 'COPY' && i.from === undefined ? i.sources : [])),
  );
  const wanted = (path: string) =>
    copySources.some((src) => {
      const s = normalizePath(src, '/').slice(1);
      return s === '' || path === s || path.startsWith(`${s}/`) || globMatch(s, path);
    });
  const sent = ctx.files.filter((f) => wanted(f.path));
  const previous = cache.transfers[context] ?? {};
  const transfer: Record<string, string> = {};
  let bytes = 2;
  for (const f of sent) {
    const h = hash(f.content, f.meta.mode ?? '');
    transfer[f.path] = h;
    bytes += previous[f.path] === h ? 0 : f.content.length + 96;
  }

  // FROM vertices: one per base, labelled with the first stage that uses it.
  const fromStart = t;
  for (const [ref, base] of bases) {
    const users = stages.filter((s) => s.from.image === ref);
    const first = users[0];
    if (!first) continue;
    const total = 1 + first.steps.filter(isLayerStep).length;
    const label = multi ? `[${first.name} 1/${total}]` : `[1/${total}]`;
    const pinned = `${fullRef(withTag(ref))}@sha256:${base.digest}`;
    vertices.push({
      name: `${label} FROM ${pinned}`,
      start: t,
      end: t,
      // A base shared by several stages shows as CACHED (act4-17).
      cached: users.length > 1,
      subs: [
        {
          running: `resolve ${pinned}`,
          done: `resolve ${pinned}`,
          plain: [`resolve ${pinned} 0.0s done`],
          start: t,
          end: t,
        },
      ],
      logs: [],
    });
  }
  const contextVertex: Vertex = {
    name: '[internal] load build context',
    start: fromStart,
    end: fromStart + MS.context,
    cached: false,
    subs: [
      {
        running: 'transferring context:',
        done: `transferring context: ${progressSize(bytes)}`,
        plain: [`transferring context: ${progressSize(bytes)} done`],
        start: fromStart,
        end: fromStart + MS.context - 20,
      },
    ],
    logs: [],
  };
  vertices.push(contextVertex);
  t = contextVertex.end;

  // The stages, in order.
  const results = new Map<
    string,
    { fs: ImageFs; key: string; config: ImageConfig; history: HistoryEntry[] }
  >();
  const findLayer = (key: string) =>
    request.noCache ? undefined : layers.find((l) => l.key === key);
  let newLayers = 0;
  const cachedSteps: string[] = [];
  // New layers take the disk's free space as they are made.
  let free = freeBytes(world);
  let last: { fs: ImageFs; config: ImageConfig; history: HistoryEntry[]; stage: Stage } | undefined;

  for (const stage of stages) {
    const parentStage = results.get(stage.from.image);
    const base = bases.get(stage.from.image);
    let fs: ImageFs;
    let key: string;
    let config: ImageConfig;
    let history: HistoryEntry[];
    if (parentStage) {
      fs = cloneFs(parentStage.fs);
      key = parentStage.key;
      config = structuredClone(parentStage.config);
      history = [...parentStage.history];
    } else if (base) {
      fs = fromRootFs(base.image.rootfs);
      key = `from:${base.digest}`;
      config = structuredClone(base.image.config);
      history = [...(base.image.history ?? [])];
    } else continue;
    const total = 1 + stage.steps.filter(isLayerStep).length;
    let n = 1;
    let workdir = config.workingDir || '/';
    for (const ins of stage.steps) {
      const env = Object.fromEntries(
        config.env.map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]),
      );
      if (!isLayerStep(ins)) {
        if (ins.kind === 'ENV') {
          for (const [k, v] of ins.pairs) {
            config.env = [...config.env.filter((p) => !p.startsWith(`${k}=`)), `${k}=${v}`];
          }
        } else if (ins.kind === 'USER') config.user = ins.user;
        else if (ins.kind === 'EXPOSE')
          config.exposedPorts = [...new Set([...config.exposedPorts, ...ins.ports])];
        else if (ins.kind === 'CMD') config.cmd = ins.argv;
        else if (ins.kind === 'ENTRYPOINT') {
          config.entrypoint = ins.argv;
          config.cmd = [];
        }
        const below = history[history.length - 1];
        history.push({
          created: below?.created ?? t,
          createdBy: historyText(ins),
          size: 0,
          empty: true,
          comment: 'buildkit.dockerfile.v0',
        });
        continue;
      }
      n++;
      const label = multi ? `[${stage.name} ${n}/${total}]` : `[${n}/${total}]`;
      const name = `${label} ${instructionText(ins)}`;
      const vertex: Vertex = { name, start: t, end: t, cached: false, subs: [], logs: [] };
      vertices.push(vertex);

      // The step's key and, if it is not cached, the layer it makes.
      let stepKey: string;
      let make: () => Made;
      if (ins.kind === 'WORKDIR') {
        const path = normalizePath(ins.path, workdir);
        workdir = path;
        config.workingDir = path;
        stepKey = hash(key, 'WORKDIR', path);
        make = () => {
          const dirs = fs.dirs.has(path) ? [] : [path];
          return {
            layer: layerOf(stepKey, t, {}, dirs, dirMeta(dirs, t), [], MS.workdir),
            logs: [],
          };
        };
      } else if (ins.kind === 'COPY') {
        const copied = copyFiles(ins, workdir, ctx, results, context);
        if (typeof copied === 'string') {
          vertex.end = t + 20;
          vertex.error = copied;
          return fail(
            {
              error: `failed to compute cache key: ${copied}`,
              excerpt: excerpt(dockerfile, ins.line),
            },
            vertex.end,
          );
        }
        stepKey = hash(
          key,
          'COPY',
          ...Object.keys(copied.files)
            .sort()
            .map((p) => `${p}${copied.files[p] ?? ''}${copied.meta[p]?.mode ?? ''}`),
          ...[...copied.dirs].sort(),
        );
        make = () => {
          const created = copied.newDirs.filter((d) => !fs.dirs.has(d));
          const meta: Record<string, NodeMeta> = { ...copied.meta, ...dirMeta(created, t) };
          for (const d of new Set(Object.keys(copied.files).map(parentOf))) {
            if (fs.dirs.has(d) && !meta[d]) meta[d] = { ...fs.meta[d], mtime: t };
          }
          const bytesCopied = Object.values(copied.files).reduce((sum, c) => sum + c.length, 0);
          const duration = MS.copy + Math.floor(bytesCopied / 200);
          const dirs = [...copied.dirs, ...created];
          const layer = layerOf(stepKey, t, copied.files, dirs, meta, [], duration);
          layer.size += Math.round(copied.weight);
          return { layer, logs: [] };
        };
      } else {
        const command = ins.kind === 'RUN' ? ins.command : '';
        stepKey = hash(key, 'RUN', command, ...config.env);
        make = () => {
          const result = hooks?.run?.({
            command,
            files: { ...fs.files },
            workdir,
            env,
            now: t,
            context,
            freeBytes: free,
          });
          if (!result) {
            return {
              simulator: `este escenario no sabe qué hace "RUN ${command}" en un build: no se construyó la imagen.`,
            };
          }
          if ('exitCode' in result) {
            return {
              error: `process "/bin/sh -c ${command}" did not complete successfully: exit code: ${result.exitCode}`,
              logs: result.output ?? [],
              duration: result.duration,
            };
          }
          const files = result.files ?? {};
          const dirs = result.dirs ?? [];
          const meta = { ...dirMeta(dirs, t), ...(result.meta ?? {}) };
          const layer = layerOf(
            stepKey,
            t,
            files,
            dirs,
            meta,
            result.binaries ?? [],
            result.duration,
          );
          if (result.size !== undefined) layer.size = result.size;
          if (layer.size > free) {
            // What the step writes does not fit: its process gets ENOSPC and fails.
            // TODO(reference): BuildKit's chain when a step runs out of space (C8-09).
            return {
              error: `process "/bin/sh -c ${command}" did not complete successfully: exit code: 1`,
              logs: [],
              duration: result.duration,
            };
          }
          return { layer, logs: result.output ?? [] };
        };
      }

      let layer = findLayer(stepKey);
      if (layer) {
        vertex.cached = true;
        cachedSteps.push(name);
        // BuildKit keeps when each record was last used and how many times.
        const used = layers.findIndex((l) => l.key === stepKey);
        const found = layers[used];
        if (found) layers[used] = { ...found, lastUsed: t, usage: (found.usage ?? 1) + 1 };
      } else {
        const made = make();
        if ('simulator' in made) return fail({ simulator: made.simulator }, t);
        if ('error' in made) {
          vertex.end = t + made.duration;
          vertex.logs = made.logs.map((l) => ({ at: vertex.start + l.at, text: l.text }));
          vertex.error = made.error;
          return fail({ error: made.error, excerpt: excerpt(dockerfile, ins.line) }, vertex.end);
        }
        vertex.logs = made.logs.map((l) => ({ at: vertex.start + l.at, text: l.text }));
        layer = {
          ...made.layer,
          created: t + made.layer.duration,
          output: made.logs.map((l) => l.text),
        };
        vertex.end = t + layer.duration;
        t = vertex.end;
        free -= layer.size;
        const replaced = layers.findIndex((l) => l.key === stepKey);
        if (replaced === -1) layers.push(layer);
        else layers[replaced] = layer;
        newLayers++;
      }
      applyLayer(fs, layer);
      key = stepKey;
      history.push({
        created: layer.created,
        createdBy: historyText(ins),
        size: layer.size,
        empty: false,
        comment: 'buildkit.dockerfile.v0',
      });
    }
    results.set(stage.name, { fs, key, config, history });
    last = { fs, config, history, stage };
  }
  if (!last) return fail({ error: 'no build stage in current context' }, t);

  // Exporting: a new image every time (the provenance attestation has its own timestamp).
  const exportStart = t;
  const layersMs = newLayers ? 100 + 100 * newLayers : 20;
  const unpackMs = newLayers ? 100 + 50 * newLayers : 20;
  const id = newId(world, `${context}/${request.tags.join(',')}/${t}`);
  const manifest = manifestDigest(id);
  const configDigest = hash(id, 'config');
  const attestation = hash(id, 'attestation');
  const names = request.tags.length
    ? request.tags.map((r) => fullRef(withTag(r)))
    : [`moby-dangling@sha256:${id}`];
  let s = exportStart;
  const sub = (text: string, ms: number, split = false): Sub => {
    const item: Sub = {
      running: text,
      done: text,
      plain: split
        ? [text, `${text} ${(ms / 1000).toFixed(1)}s done`]
        : [`${text} ${(ms / 1000).toFixed(1)}s done`],
      start: s,
      end: s + ms,
    };
    s += ms;
    return item;
  };
  const exportSubs = [
    sub('exporting layers', layersMs),
    sub(`exporting manifest sha256:${manifest}`, 0),
    sub(`exporting config sha256:${configDigest}`, 0),
    sub(`exporting attestation manifest sha256:${attestation}`, 10),
    sub(`exporting manifest list sha256:${id}`, 0, true),
    ...names.map((n) => sub(`naming to ${n}`, 0)),
    ...names.map((n) => sub(`unpacking to ${n}`, unpackMs, true)),
  ];
  const exportVertex: Vertex = {
    name: 'exporting to image',
    start: exportStart,
    end: s,
    cached: false,
    subs: exportSubs,
    logs: [],
  };
  vertices.push(exportVertex);
  const end = s;

  // The world moves on during the build (apps keep running), then the image appears.
  const advanced = advanceWorldEvents(world, behaviors, end - t0);
  let current = advanced.world;
  const final = last;
  const commit = headAt(world.git, context);
  let image: Image = {
    id,
    tags: [],
    created: end,
    size: 0,
    architecture: 'amd64',
    os: 'linux',
    config: final.config,
    rootfs: {
      shell: 'busybox',
      files: final.fs.files,
      dirs: [...final.fs.dirs].sort(),
      meta: final.fs.meta,
      binaries: [...final.fs.binaries].sort(),
    },
    history: final.history,
    origin: {
      context,
      dockerfile: dockerfilePath,
      ...(commit !== undefined ? { commit } : {}),
      builtAt: end,
      noCache: request.noCache ?? false,
      cachedSteps,
    },
  };
  const base = bases.get(stages[stages.length - 1]?.from.image ?? '') ?? [...bases.values()][0];
  if (base) {
    image.rootfs.shell = base.image.rootfs.shell;
    if (base.image.apps) image.apps = base.image.apps;
  }
  const layerBytes = image.history?.reduce((a, h) => a + h.size, 0) ?? 0;
  image.size = layerBytes || (base?.image.size ?? 0);
  image = { ...image, ...(hooks?.image?.(image) ?? {}) };

  // Tags move to the new image. An image that loses its only tag this way is removed, not left
  // as <untagged> (act8-23, D165); its content stays for the containers that still run on it.
  // Only a build without -t leaves an <untagged> image.
  const refs = request.tags.map(withTag);
  const replaced = current.images.filter(
    (i) => i.id !== image.id && i.tags.length > 0 && i.tags.every((tag) => refs.includes(tag)),
  );
  const inUse = replaced.filter((i) => current.containers.some((c) => c.imageId === i.id));
  current = {
    ...current,
    images: [
      ...current.images
        .filter((i) => !replaced.includes(i))
        .map((i) => ({ ...i, tags: i.tags.filter((tag) => !refs.includes(tag)) })),
      { ...image, tags: refs },
    ],
    ...(inUse.length
      ? {
          retiredImages: [
            ...(current.retiredImages ?? []),
            ...inUse.map((i) => ({ ...i, tags: [] })),
          ],
        }
      : {}),
    buildCache: { layers, transfers: { ...cache.transfers, [context]: transfer } },
  };
  image = { ...image, tags: refs };
  return { ok: true, world: current, events: advanced.events, image, vertices, start: t0, end };
}

type Made =
  | { layer: CachedLayer; logs: { at: number; text: string }[] }
  | { error: string; logs: { at: number; text: string }[]; duration: number }
  | { simulator: string };

function parentOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}

function dirMeta(dirs: string[], at: number): Record<string, NodeMeta> {
  return Object.fromEntries(dirs.map((d) => [d, { mtime: at }]));
}

function layerOf(
  key: string,
  created: number,
  files: Record<string, string>,
  dirs: string[],
  meta: Record<string, NodeMeta>,
  binaries: string[],
  duration: number,
): CachedLayer {
  return {
    key,
    created,
    size: layerSize(files, dirs),
    files,
    dirs,
    meta,
    binaries,
    output: [],
    duration,
  };
}

function globMatch(pattern: string, path: string): boolean {
  if (!/[*?]/.test(pattern)) return false;
  const re = new RegExp(
    '^' +
      pattern
        .split('')
        .map((c) =>
          c === '*' ? '[^/]*' : c === '?' ? '[^/]' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&'),
        )
        .join('') +
      '(/.*)?$',
  );
  return re.test(path);
}

interface Copied {
  files: Record<string, string>;
  meta: Record<string, NodeMeta>;
  /** Directories copied as such (their metadata comes along). */
  dirs: string[];
  /** Directories the copy creates (the destination and its parents). */
  newDirs: string[];
  /** Bytes the copied files stand for beyond their content (a `--from` of installed modules). */
  weight: number;
}

/**
 * What a COPY puts in the image: from the context (or another stage with `--from`), into `dest`
 * relative to the working directory. Files keep their mode and modification time; the owner is
 * root. Returns BuildKit's "not found" text for a missing source.
 */
function copyFiles(
  ins: Extract<Instruction, { kind: 'COPY' }>,
  workdir: string,
  ctx: { files: ContextFile[]; dirs: ContextFile[] },
  stages: Map<string, { fs: ImageFs }>,
  context: string,
): Copied | string {
  const out: Copied = { files: {}, meta: {}, dirs: [], newDirs: [], weight: 0 };
  let weights: Record<string, number> = {};
  const destDir = ins.dest.endsWith('/') || ins.sources.length > 1 || ins.dest === '.';
  const dest = normalizePath(ins.dest, workdir);
  let source: { files: ContextFile[]; dirs: ContextFile[] };
  if (ins.from !== undefined) {
    const stage = stages.get(ins.from.toLowerCase());
    if (!stage) return `failed to resolve source: ${ins.from}: not found`;
    weights = stage.fs.weight;
    source = {
      files: Object.entries(stage.fs.files).map(([p, content]) => ({
        path: p.slice(1),
        content,
        meta: stage.fs.meta[p] ?? {},
      })),
      dirs: [...stage.fs.dirs].map((d) => ({
        path: d.slice(1),
        content: '',
        meta: stage.fs.meta[d] ?? {},
      })),
    };
  } else source = ctx;
  const ref = hexId(`ref/${context}`).slice(0, 25);
  for (const src of ins.sources) {
    const rel = normalizePath(src, '/').slice(1);
    const isDir = rel === '' || source.dirs.some((d) => d.path === rel);
    const globbed = /[*?]/.test(rel);
    const matches = source.files.filter((f) =>
      rel === ''
        ? true
        : globbed
          ? globMatch(rel, f.path)
          : f.path === rel || f.path.startsWith(`${rel}/`),
    );
    if (!isDir && matches.length === 0) {
      return `failed to calculate checksum of ref ${ref}::${hexId(`ref2/${context}`).slice(0, 25)}: "/${rel}": not found`;
    }
    const target = (f: ContextFile): string => {
      if (isDir) return normalizePath(f.path.slice(rel === '' ? 0 : rel.length + 1), dest);
      if (globbed || destDir) return normalizePath(f.path.slice(f.path.lastIndexOf('/') + 1), dest);
      return dest;
    };
    for (const f of matches) {
      const to = target(f);
      out.weight += weights[`/${f.path}`] ?? 0;
      out.files[to] = f.content;
      out.meta[to] = { ...f.meta, owner: 'root', group: 'root' };
    }
    if (isDir) {
      for (const d of source.dirs) {
        if (rel !== '' && d.path !== rel && !d.path.startsWith(`${rel}/`)) continue;
        const to =
          d.path === rel
            ? dest
            : normalizePath(d.path.slice(rel === '' ? 0 : rel.length + 1), dest);
        out.dirs.push(to);
        out.meta[to] = { ...d.meta, owner: 'root', group: 'root' };
      }
    }
  }
  const destParent = destDir || ins.sources.length > 1 ? dest : parentOf(dest);
  out.newDirs = [...ancestors(destParent).slice(1), destParent].filter(
    (d, i, all) => d !== '/' && all.indexOf(d) === i && !out.dirs.includes(d),
  );
  return out;
}

/** BuildKit's Dockerfile excerpt around a failing line. */
function excerpt(dockerfile: string, line: number): string {
  const lines = dockerfile.replace(/\n$/, '').split('\n');
  const from = Math.max(1, line - 2);
  const to = Math.min(lines.length, line + 2);
  const body: string[] = [];
  for (let i = from; i <= to; i++) {
    body.push(`${String(i).padStart(4)} | ${i === line ? '>>> ' : '    '}${lines[i - 1] ?? ''}`);
  }
  return `Dockerfile:${line}\n--------------------\n${body.join('\n')}\n--------------------\n`;
}

// --- Output ---

const ESC = '\x1b';
const FRAME_MS = 150;

const secs = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

/** The plain progress (`--progress=plain`, or no terminal), act4-03's layout. */
function writePlain(out: Out, outcome: BuildOutcome): void {
  out.write('stderr', '#0 building with "default" instance using docker driver\n\n', outcome.start);
  outcome.vertices.forEach((v, i) => {
    const n = i + 1;
    const sep = i === 0 ? '' : '\n';
    out.write('stderr', `${sep}#${n} ${v.name}\n`, v.start);
    let text = '';
    for (const s of v.subs) for (const line of s.plain) text += `#${n} ${line}\n`;
    if (v.cached) {
      text += `#${n} CACHED\n`;
    } else {
      for (const l of v.logs) text += `#${n} ${((l.at - v.start) / 1000).toFixed(3)} ${l.text}\n`;
      if (v.error !== undefined) text += `#${n} ERROR: ${v.error}\n`;
      else text += `#${n} DONE ${secs(v.end - v.start)}\n`;
    }
    out.write('stderr', text, v.end);
  });
}

function fitLine(text: string, time: string, columns: number): string {
  const width = columns - 1 - 4 - 6;
  const cut = text.length > width ? text.slice(0, width) : text.padEnd(width);
  return ` => ${cut}${time.padStart(6)}`;
}

/** The TTY view: frames redrawn in place, finished lines in blue (act4-01, act4-09, act4-17). */
function writeTty(out: Out, outcome: BuildOutcome, columns: number): void {
  const { start, end, vertices } = outcome;
  const definition = vertices[0];
  const metadataEnd = Math.max(
    definition?.end ?? start,
    ...vertices.filter((v) => v.name.startsWith('[internal] load metadata')).map((v) => v.end),
  );
  const times: number[] = [start];
  for (let at = start + FRAME_MS; at < end; at += FRAME_MS) times.push(at);
  times.push(end);
  let previous: string[] = [];
  const frame = (time: number, finished: boolean): string[] => {
    const visible = vertices.filter((v) => v.start <= time);
    const known = finished
      ? vertices.length
      : time < (definition?.end ?? start)
        ? 1
        : time < metadataEnd
          ? 2
          : vertices.filter((v) => v.name !== 'exporting to image' || v.start <= time).length;
    const done = visible.filter((v) => v.end <= time && v.error === undefined).length;
    const elapsed = secs(time - start);
    const head = `[+] Building ${elapsed} (${done}/${known})${finished ? ' FINISHED' : ''}`;
    const right = 'docker:default';
    const lines = [
      head + ' '.repeat(Math.max(1, columns - 1 - head.length - right.length)) + right,
    ];
    for (const v of visible) {
      const isDone = v.end <= time;
      const label = v.cached ? `CACHED ${v.name}` : v.name;
      const line = fitLine(label, secs((isDone ? v.end : time) - v.start), columns);
      lines.push(isDone ? `${ESC}[34m${line}` : line);
      for (const s of v.subs) {
        if (s.start > time) continue;
        const subDone = s.end <= time;
        const subLine = fitLine(
          `=> ${subDone ? s.done : s.running}`,
          secs((subDone ? s.end : time) - s.start),
          columns,
        );
        lines.push(subDone ? `${ESC}[34m${subLine}` : subLine);
      }
      if (v.error !== undefined && isDone) lines.push(`${ESC}[31m => ERROR ${v.name}`);
    }
    return lines;
  };
  times.forEach((time, i) => {
    const finished = i === times.length - 1 && outcome.ok;
    const lines = frame(time, finished);
    let text = i === 0 ? `${ESC}[1A${ESC}[1B` : `${ESC}[?25h` + `${ESC}[1A`.repeat(previous.length);
    text += `${ESC}[0G${ESC}[?25l`;
    text += lines
      .map((l, j) => {
        const colored = l.startsWith(ESC);
        if (previous[j] === l && j > 0) return '\n';
        return colored ? `${l}\n${ESC}[0m` : `${l}\n`;
      })
      .join('');
    if (i === times.length - 1) text += `${ESC}[?25h`;
    out.write('stderr', text, time);
    previous = lines;
  });
}

// --- The command ---

export interface BuildCommandOptions {
  columns: number;
}

/** Prints the outcome as BuildKit would and returns the exit code. */
export function writeBuild(
  out: Out,
  outcome: BuildOutcome,
  mode: 'tty' | 'plain' | 'quiet',
  options: BuildCommandOptions,
): number {
  if (mode === 'tty') writeTty(out, outcome, options.columns);
  else if (mode === 'plain') writePlain(out, outcome);
  if (outcome.ok) {
    if (mode === 'quiet') out.write('stdout', `sha256:${outcome.image.id}\n`, outcome.end);
    return 0;
  }
  if (outcome.simulator !== undefined) {
    out.write('stderr', simulatorMessage(outcome.simulator), outcome.end);
    return 1;
  }
  const failed = outcome.vertices.find((v) => v.error !== undefined && v.name.startsWith('['));
  let text = '';
  if (failed && outcome.excerpt) {
    text += `------\n > ${failed.name}:\n`;
    for (const l of failed.logs.slice(-6))
      text += `${((l.at - failed.start) / 1000).toFixed(3)} ${l.text}\n`;
    text += `------\n${outcome.excerpt}`;
  }
  text += `ERROR: failed to build: failed to solve: ${outcome.error ?? ''}\n`;
  out.write('stderr', text, outcome.end);
  return 1;
}

export { shortId, humanSize };
