/**
 * The server's state in localStorage: its Docker world and its disk, so a reload in the middle
 * of an act that changes things (Act 2 recreates containers, Lucía edits `.env`) comes back to
 * the same server. Saved apart from the engine's progress, under its own key.
 */
import type { DockerWorld } from '../simulators/docker';
import type { VirtualFS } from '../simulators/shell';
import { storage } from './storage';

const VERSION = 1;
const key = (slug: string) => `primer-dia.server.${slug}`;

/** staging-01's server (Act 6 on) is saved apart, next to prod-01's. */
export const stagingSlugOf = (slug: string) => `${slug}-staging`;

export interface SavedServer {
  /** Index of the act the server belongs to: another act starts from its own snapshot. */
  act: number;
  world: DockerWorld;
  files: VirtualFS;
  /** Seq of the last world effect of the transcript already applied to `files`. */
  effectSeq: number;
}

/**
 * The saved server of `act`, or null. `seq` is the progress's last transcript seq: a server that
 * already applied effects past it was saved by some other progress (reset, replaced) and is
 * ignored, so the act's edits are applied again from its snapshot.
 */
export function loadServer(slug: string, act: number, seq: number): SavedServer | null {
  try {
    const raw = storage()?.getItem(key(slug));
    if (!raw) return null;
    const saved = JSON.parse(raw) as { version?: number } & Partial<SavedServer>;
    if (saved.version !== VERSION || saved.act !== act || !saved.world || !saved.files) return null;
    if ((saved.effectSeq ?? 0) > seq) return null;
    return {
      act,
      world: saved.world,
      files: saved.files,
      effectSeq: saved.effectSeq ?? 0,
    };
  } catch {
    return null;
  }
}

/**
 * The Playground's saved server, whatever milestone it is from (D126): `act` holds the
 * milestone (0, from before there were milestones, is Act 3's).
 */
export function loadPlayground(slug: string): SavedServer | null {
  try {
    const raw = storage()?.getItem(key(slug));
    if (!raw) return null;
    const saved = JSON.parse(raw) as { version?: number } & Partial<SavedServer>;
    if (saved.version !== VERSION || !saved.world || !saved.files) return null;
    return {
      act: saved.act === 5 || saved.act === 8 || saved.act === 9 ? saved.act : 3,
      world: saved.world,
      files: saved.files,
      effectSeq: 0,
    };
  } catch {
    return null;
  }
}

export function saveServer(slug: string, server: SavedServer): void {
  try {
    storage()?.setItem(key(slug), JSON.stringify({ version: VERSION, ...server }));
  } catch {
    // No room: the server saved before is older than the progress, and would pass as good.
    forgetServer(slug);
  }
}

export function forgetServer(slug: string): void {
  try {
    storage()?.removeItem(key(slug));
  } catch {
    // Nothing to forget.
  }
}

/** The Playground's server is saved apart from the course's acts, under this slug. */
export const PLAYGROUND_SLUG = 'docker-playground';
