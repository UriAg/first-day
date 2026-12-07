/**
 * Act 8's shape on the reference Compose stack (fixture-compose): a 20 GB disk almost full, the
 * user `dev` with `sudo`, and `lumen-api` writing logs without rotation. Independent of the
 * chapter's world, so the tests pin down the disk's, the log driver's and the prunes' rules.
 */
import { composeBehaviors, composeMachine } from './fixture-compose';
import { calibrateDisk } from './disk';
import type { Machine } from './machine';
import type { Behaviors } from './types';

/** The root filesystem's size in bytes (`df` shows 20G). */
export const DISK_SIZE = 20_894_705_664;
/** Free bytes when the fixture starts (`df -h` shows 312M). */
export const DISK_FREE = 327_155_712;
/** Bytes per second `lumen-api` writes to its log. */
export const API_LOG_RATE = 1000;

export const diskBehaviors: Behaviors = {
  ...composeBehaviors,
  api: { ...composeBehaviors.api, logRate: () => API_LOG_RATE },
};

/** The compose machine with a disk model, `sudo` for `dev`, and a noisy API. */
export function diskMachine(free = DISK_FREE): Machine {
  const base = composeMachine();
  const world = calibrateDisk(base.world, base.host.fs, { size: DISK_SIZE, free });
  return { ...base, world, behaviors: diskBehaviors, host: { ...base.host, sudoer: true } };
}
