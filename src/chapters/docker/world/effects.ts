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
import type { DirNode, FsNode, VirtualFS } from '../../../simulators/shell';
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
};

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
