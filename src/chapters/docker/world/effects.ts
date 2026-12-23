/**
 * World effects of the chapter's missions (`Mission.effects`): Lucía edits `/srv/lumen/.env` (Act
 * 2) and `/srv/lumen/compose.yaml` (M3.4) from her own session when a trigger fires, before her
 * first line (script: "Act 2 conventions", "World effects at a trigger", "Lucía's two edits", and
 * "World details for Act 3"). The user edits both files too (D250). The Wiki's edits (MVP close) are effects
 * too, but of the company's Wiki, not of the server: see wiki.ts.
 *
 * The engine records each effect in the transcript; whoever owns the server's files applies it
 * there, with the server's time as the file's new modification time.
 */
import { removeNode, type DirNode, type FsNode, type VirtualFS } from '../../../simulators/shell';
import type { DockerWorld } from '../../../simulators/docker';
import { pushCommit } from '../../../simulators/git';
import { API_DIR, PUSHED, REMOTE, boundedCacheCommit, renameCommit } from './clone';
import { raiseWorkerMemory } from './files';

/** The new payment provider key (M2.3) and mail password (challenge). Fictional demo values. */
export const NEW_PAYMENT_KEY = 'demo-pay-7e4f9a2c';
export const NEW_SMTP_PASSWORD = 'demo-smtp-3c6b1e';

export const ENV_PATH = '/srv/lumen/.env';
export const COMPOSE_PATH = '/srv/lumen/compose.yaml';

/** Sets one line of an env file, whatever else the user changed; a deleted line comes back. */
const setVar = (content: string, key: string, value: string) => {
  const line = new RegExp(`^[ \\t]*(export\\s+)?${key}[ \\t]*=.*$`, 'm');
  if (line.test(content)) return content.replace(line, `${key}=${value}`);
  return `${content}${content === '' || content.endsWith('\n') ? '' : '\n'}${key}=${value}\n`;
};

/** A service's variable of `compose.yaml` back to `${KEY}`; a deleted line comes back. */
const setHole = (content: string, service: string, key: string) => {
  const from = content.indexOf(`container_name: lumen-${service}\n`);
  if (from === -1) return content;
  const next = content.indexOf('container_name:', from + 1);
  const end = next === -1 ? content.length : next;
  const block = content.slice(from, end);
  const line = new RegExp(`^([ \\t]*)${key}[ \\t]*:.*$`, 'm');
  const fixed = line.test(block)
    ? block.replace(line, (_, indent: string) => `${indent}${key}: \${${key}}`)
    : block.replace(/^ {4}environment:\n/m, (m) => `${m}      ${key}: \${${key}}\n`);
  return content.slice(0, from) + fixed + content.slice(end);
};

export interface FileEdit {
  path: string;
  edit: (content: string) => string;
}

export const WORLD_EFFECTS: Record<string, FileEdit> = {
  /** M2.3's trigger: the new key. Nothing else changes. */
  'env.payment-key': {
    path: ENV_PATH,
    edit: (c) => setVar(c, 'PAYMENT_API_KEY', NEW_PAYMENT_KEY),
  },
  /** The challenge's trigger: the new mail password. Nothing else changes. */
  'env.smtp-password': {
    path: ENV_PATH,
    edit: (c) => setVar(c, 'SMTP_PASSWORD', NEW_SMTP_PASSWORD),
  },
  /**
   * Act 2: the service takes the secret from `.env` again, whatever the user wrote instead of
   * the `${…}` (or if they deleted the line).
   */
  'compose.payment-key': { path: COMPOSE_PATH, edit: (c) => setHole(c, 'api', 'PAYMENT_API_KEY') },
  'compose.smtp-password': {
    path: COMPOSE_PATH,
    edit: (c) => setHole(c, 'worker', 'SMTP_PASSWORD'),
  },
  /**
   * The worker's `mem_limit: 256m` becomes `512m`, as the user writes it in M3.4 (D252): for the
   * snapshots after it and the tests, not a mission's effect.
   */
  'compose.worker-memory': { path: COMPOSE_PATH, edit: raiseWorkerMemory },
  /**
   * Act 5: Lucía writes the version in `.env` (script, section 5, "`.env` is not touched in Act
   * 4"): `c5a09f3` at M5.1's start, back to `4f2a91c` at M5.2's question 2, `d2f6b18` at the
   * challenge's tag question.
   */
  'env.api-tag-c5a09f3': { path: ENV_PATH, edit: (c) => setVar(c, 'API_TAG', 'c5a09f3') },
  'env.api-tag-4f2a91c': { path: ENV_PATH, edit: (c) => setVar(c, 'API_TAG', '4f2a91c') },
  'env.api-tag-d2f6b18': { path: ENV_PATH, edit: (c) => setVar(c, 'API_TAG', 'd2f6b18') },
  /** Act 7: the challenge's tag (M7.1's rollback reuses `env.api-tag-d2f6b18`). */
  'env.api-tag-7b3e5a0': { path: ENV_PATH, edit: (c) => setVar(c, 'API_TAG', '7b3e5a0') },
  /** M7.3: Lucía's `name: lumen` as the file's first line (nothing else, D214). */
  'compose.name-lumen': { path: COMPOSE_PATH, edit: nameLumen },
  /** M7.4's trigger: the top-level block that names the default network, at the file's end. */
  'compose.network-lumen': { path: COMPOSE_PATH, edit: (c) => nameNetwork(nameLumen(c)) },
  /** The challenge's trigger: recos in prod's `compose.yaml`, and `RECOS_URL` by its name. */
  'compose.recos-service': {
    path: COMPOSE_PATH,
    edit: (c) => addRecosService(nameNetwork(nameLumen(c))),
  },
  /** M8.2's trigger (D247): Lucía only removes `LOG_LEVEL: debug` from `api`. */
  'compose.no-debug': { path: COMPOSE_PATH, edit: (c) => removeDebug(c) },
  /**
   * The debug removal plus the four `logging` blocks the user writes in M8.2 (D247), as the
   * canonical file reads after a correct edit: for the snapshots after Act 8 (the Playground, Act
   * 9) and the tests, not a mission's effect.
   */
  'compose.logging': { path: COMPOSE_PATH, edit: addLogging },
  /** Act 9's morning (section 12, Thursday 09:58): the v2.2 in `.env`, recos's cache image. */
  'env.api-tag-3d8f0a6': { path: ENV_PATH, edit: (c) => setVar(c, 'API_TAG', '3d8f0a6') },
  'compose.recos-8a4c1f9': { path: COMPOSE_PATH, edit: (c) => setRecosImage(c, '8a4c1f9') },
  /** Act 9's challenge trigger: Lucía writes the fixed recos's tag before the image exists. */
  'compose.recos-f2d7a60': { path: COMPOSE_PATH, edit: (c) => setRecosImage(c, 'f2d7a60') },
  /**
   * M9.4, after its question: a `mem_limit` for every service but the database, and Lucía's
   * comment above `services:` (section 12, "Lucía's edit"; D242: the database's line is the
   * user's). The worker's is unchanged.
   */
  'compose.mem-limits': { path: COMPOSE_PATH, edit: (c) => addMemLimits(c, MEM_LIMITS) },
  /**
   * The database's `mem_limit` the user writes in M9.4 (D242), as the canonical file reads: for
   * the Playground after Act 9 and the tests, not a mission's effect.
   */
  'compose.db-mem-limit': { path: COMPOSE_PATH, edit: (c) => addDbMemLimit(c) },
};

/**
 * M9.4's limits Lucía writes, by service (section 12; D242: without the database's, which the user
 * writes). With the database's 1g the sum is 3,200 MiB, the worker's included.
 */
export const MEM_LIMITS: Record<string, string> = {
  web: '128m',
  api: '512m',
  worker: '512m',
  migrations: '256m',
  recos: '512m',
  redis: '256m',
};

/** The database's limit, agreed in M9.4's question and written by the user (D242). */
export const DB_MEM_LIMIT = '1g';

/** The user's line in M9.4 (D247): `mem_limit: 1g` under `db`, after its `restart:`. */
export const addDbMemLimit = (content: string): string =>
  addMemLimits(content, { db: DB_MEM_LIMIT });

/** Lucía's comment, above `services:`. */
export const MEM_LIMITS_COMMENT =
  '# Techos de memoria: lo que usa cada uno en su pico, con margen.\n' +
  '# La suma (3.1 GB) entra holgada en los 8 GB de prod-01.\n';

/**
 * Each service without a `mem_limit` gets one right after its `restart:` line (section 12: "after
 * `restart:` or where the file has its resource lines"); the worker keeps its own, where it is.
 */
function addMemLimits(content: string, limits: Record<string, string>): string {
  const lines = content.split('\n');
  const limited = new Set<string>();
  let service: string | undefined;
  for (const line of lines) {
    const header = /^ {2}([a-z][\w-]*):$/.exec(line);
    if (header) service = header[1];
    else if (/^\S/.test(line)) service = undefined;
    else if (service && /^ {4}mem_limit:/.test(line)) limited.add(service);
  }
  const out: string[] = [];
  service = undefined;
  for (const line of lines) {
    if (/^services:$/.test(line) && !content.includes(MEM_LIMITS_COMMENT)) {
      out.push(...MEM_LIMITS_COMMENT.trimEnd().split('\n'));
    }
    out.push(line);
    const header = /^ {2}([a-z][\w-]*):$/.exec(line);
    if (header) service = header[1];
    else if (/^\S/.test(line)) service = undefined;
    const limit = service ? limits[service] : undefined;
    if (service && limit && !limited.has(service) && /^ {4}restart:/.test(line)) {
      out.push(`    mem_limit: ${limit}`);
      limited.add(service);
    }
  }
  return out.join('\n');
}

/** recos's `image:` line in prod's `compose.yaml`, with another tag. */
const setRecosImage = (compose: string, tag: string): string =>
  compose.replace(/^( {4}image: lumen-recos:)\S+$/m, `$1${tag}`);

/** The `logging` block of M8.2's edit, verbatim. */
export const LOGGING_BLOCK = `    logging:
      driver: json-file
      options:
        max-size: '10m'
        max-file: '3'
`;

/** The services Lucía gives rotation to (the database and redis are left as they are). */
export const ROTATED_SERVICES = ['api', 'worker', 'web', 'recos'];

/**
 * script gap: where the block goes inside each service is not given; after its `container_name`,
 * the same place in the four.
 */
export function addLogging(content: string): string {
  let next = removeDebug(content);
  for (const service of ROTATED_SERVICES) {
    const line = new RegExp(`^( {4}container_name: lumen-${service}\\n)(?! {4}logging:)`, 'm');
    next = next.replace(line, (m) => `${m}${LOGGING_BLOCK}`);
  }
  return next;
}

/** Lucía's part of M8.2 (D247): the API's `LOG_LEVEL: debug` out, nothing else. */
const removeDebug = (content: string): string => content.replace(/^ {6}LOG_LEVEL: debug\n/m, '');

/** M7.3's network block (D211): the project's default network gets the fixed name `lumen`. */
export const NETWORK_BLOCK = 'networks:\n  default:\n    name: lumen\n';

/** M7.3 (D213): `name: lumen` and a blank line on top (once). */
function nameLumen(content: string): string {
  return content.startsWith('name: lumen\n') ? content : `name: lumen\n\n${content}`;
}

/** M7.4 (D214): at the file's end, the top-level block that names the default network (once). */
function nameNetwork(content: string): string {
  return /^networks:$/m.test(content)
    ? content
    : `${content.replace(/\n*$/, '\n')}\n${NETWORK_BLOCK}`;
}

/** Lucía's recos service (section 10, the challenge's `compose.yaml`), after the last service. */
export const RECOS_SERVICE = `  recos:
    image: lumen-recos:7b3e5a0
    container_name: lumen-recos
    environment:
      API_URL: http://api:3000
    restart: unless-stopped
`;

const REDIS_DEP = '      - redis\n';

/**
 * The challenge's edit: `RECOS_URL` by the service's name, `recos` among `api`'s dependencies, and
 * the service itself. script gap: "# …" hides where recos goes among the services; after the
 * last one (`db`), before the top-level `volumes:`.
 */
function addRecosService(content: string): string {
  let next = content.replace(/^( {6}RECOS_URL: )http:\/\/localhost:4000$/m, '$1http://recos:4000');
  if (!/^ {6}RECOS_URL:/m.test(next)) {
    next = next.replace(
      '      PAYMENT_API_KEY: ${PAYMENT_API_KEY}\n',
      (m) => `${m}      RECOS_URL: http://recos:4000\n`,
    );
  }
  // `api`'s depends_on: the first `- redis` after `container_name: lumen-api`.
  const api = next.indexOf('container_name: lumen-api');
  const redis = next.indexOf(REDIS_DEP, api);
  if (api >= 0 && redis >= 0 && !next.slice(redis, redis + 40).includes('- recos')) {
    const at = redis + REDIS_DEP.length;
    next = `${next.slice(0, at)}      - recos\n${next.slice(at)}`;
  }
  if (!/^ {2}recos:$/m.test(next)) next = next.replace(/\n(volumes:\n)/, `\n${RECOS_SERVICE}\n$1`);
  return next;
}

/** Lucía's August `.env` in the clone, deleted at Act 4's close. */
export const STRAY_ENV_PATH = `${API_DIR}/.env`;

/** Effects that remove a file of the server. */
const REMOVALS: Record<string, string> = { 'clone.remove-env': STRAY_ENV_PATH };

/**
 * Effects on the Docker world, not on the disk: Nico pushes a commit to the remote (the clone
 * gets it with `git pull`). Script: end of M4.2 (`c5a09f3`) and end of M5.3 (`d2f6b18`).
 */
const PUSHES: Record<string, string> = {
  'git.push-c5a09f3': PUSHED.fix,
  'git.push-d2f6b18': PUSHED.lockfile,
};

/** M7.3: Nico pushes `5f0d9e3` (`name: lumen-dev`), dated 2 minutes before the push. */
export const PUSH_RENAME = 'git.push-5f0d9e3';

/** Act 9's challenge: Nico pushes `f2d7a60` (the bounded cache), dated 2 minutes before. */
export const PUSH_BOUNDED = 'git.push-f2d7a60';

/**
 * Act 7's challenge closing (D211): Nico takes his own test down if it is still up, so the act
 * ends the same way: `lumen-dev`'s containers and its network `lumen-dev_default` go.
 */
export const REMOVE_LUMEN_DEV = 'docker.remove-lumen-dev';

function removeLumenDev(world: DockerWorld): DockerWorld {
  const gone = (labels: Record<string, string>) =>
    labels['com.docker.compose.project'] === 'lumen-dev';
  return {
    ...world,
    containers: world.containers.filter((c) => !gone(c.config.labels)),
    networks: world.networks.filter((n) => n.name !== 'lumen-dev_default'),
  };
}

/** Applies a world effect to the Docker world (Nico's pushes); others leave it unchanged. */
export function applyWorldEffect(world: DockerWorld, effect: string): DockerWorld {
  if (effect === REMOVE_LUMEN_DEV) return removeLumenDev(world);
  const dated =
    effect === PUSH_RENAME
      ? renameCommit
      : effect === PUSH_BOUNDED
        ? boundedCacheCommit
        : undefined;
  if (dated && world.git) {
    const commit = dated(world.now);
    const git = { ...world.git, commits: { ...world.git.commits, [commit.sha]: commit } };
    return { ...world, git: pushCommit(git, REMOTE, commit.sha) };
  }
  const sha = PUSHES[effect];
  if (sha === undefined || !world.git) return world;
  return { ...world, git: pushCommit(world.git, REMOTE, sha) };
}

/** The file's content in a filesystem, or undefined. */
export function readFile(fs: VirtualFS, path: string): string | undefined {
  let node: FsNode | undefined = fs.root;
  for (const part of path.split('/').filter(Boolean)) {
    node = node?.kind === 'dir' ? node.children[part] : undefined;
  }
  return node?.kind === 'file' ? node.content : undefined;
}

/**
 * Applies an effect to a filesystem: a new filesystem (the given one is not touched) with the
 * file's content edited and its mtime set to `now`. Unknown effects and missing files: unchanged.
 */
export function applyEffect(fs: VirtualFS, effect: string, now: number): VirtualFS {
  const removed = REMOVALS[effect];
  if (removed !== undefined) return removeNode(fs, removed);
  const edit = WORLD_EFFECTS[effect];
  if (!edit) return fs;
  const parts = edit.path.split('/').filter(Boolean);
  const write = (dir: DirNode, depth: number): DirNode | null => {
    const name = parts[depth] ?? '';
    const child = dir.children[name];
    if (!child) return null;
    if (depth === parts.length - 1) {
      if (child.kind !== 'file') return null;
      const content = edit.edit(child.content);
      if (content === child.content) return dir;
      const file = { ...child, content, mtime: now };
      return { ...dir, children: { ...dir.children, [name]: file } };
    }
    if (child.kind !== 'dir') return null;
    const inner = write(child, depth + 1);
    return inner ? { ...dir, children: { ...dir.children, [name]: inner } } : null;
  };
  const root = write(fs.root, 0);
  return root ? { root } : fs;
}
