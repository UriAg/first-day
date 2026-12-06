/**
 * World effects of the chapter's missions (`Mission.effects`): Lucía edits `/srv/lumen/.env` (Act
 * 2) and `/srv/lumen/compose.yaml` (M3.4) from her own session when a trigger fires, before her
 * first line (script: "Act 2 conventions", "World effects at a trigger", "Lucía's two edits", and
 * "World details for Act 3"). The user never edits them. The Wiki's edits (MVP close) are effects
 * too, but of the company's Wiki, not of the server: see wiki.ts.
 *
 * The engine records each effect in the transcript; whoever owns the server's files applies it
 * there, with the server's time as the file's new modification time.
 */
import { removeNode, type DirNode, type FsNode, type VirtualFS } from '../../../simulators/shell';
import type { DockerWorld } from '../../../simulators/docker';
import { pushCommit } from '../../../simulators/git';
import { API_DIR, PUSHED, REMOTE } from './clone';
import { raiseWorkerMemory } from './files';

/** The new payment provider key (M2.3) and mail password (challenge). Fictional demo values. */
export const NEW_PAYMENT_KEY = 'demo-pay-7e4f9a2c';
export const NEW_SMTP_PASSWORD = 'demo-smtp-3c6b1e';

export const ENV_PATH = '/srv/lumen/.env';
export const COMPOSE_PATH = '/srv/lumen/compose.yaml';

const setVar = (content: string, key: string, value: string) =>
  content.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=${value}`);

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
   * M3.4's trigger: the worker's `mem_limit: 256m` becomes `512m`; nothing else changes (script:
   * "World details for Act 3", `compose.yaml`).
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
};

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

/** Applies a world effect to the Docker world (Nico's pushes); others leave it unchanged. */
export function applyWorldEffect(world: DockerWorld, effect: string): DockerWorld {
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
      const file = { ...child, content: edit.edit(child.content), mtime: now };
      return { ...dir, children: { ...dir.children, [name]: file } };
    }
    if (child.kind !== 'dir') return null;
    const inner = write(child, depth + 1);
    return inner ? { ...dir, children: { ...dir.children, [name]: inner } } : null;
  };
  const root = write(fs.root, 0);
  return root ? { root } : fs;
}
