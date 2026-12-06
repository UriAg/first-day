/**
 * Initial state of Act 2: prod-01 on Tuesday at 09:20. On Monday afternoon the team rotated the
 * payment provider's key, the new one did not get pasted into `.env` (the line was left empty),
 * and the change was applied with `docker compose up -d`: Compose recreated only `lumen-api`, now
 * with `PAYMENT_API_KEY=` empty, and started `lumen-migrations` again. Nobody tried a purchase.
 * Source of truth: chapters/docker/script.md, "World details for Act 2".
 */
import type { Container, DockerWorld } from '../../../simulators/docker';
import { historicTraffic, workerLines } from '../apps/lumen';
import {
  API_LOGS_AFTER,
  API_READY_AFTER,
  MIGRATIONS_EXIT_AFTER,
  apiStartLogs,
  migrationLogs,
  nginxStartLogs,
  out,
  workerStartLogs,
} from '../apps/startup';
import { DEPLOY, IMAGES, at, composeContainer, envVars, lumenNetwork } from './base';
import { passwordsOf, withVolumes } from './database';
import { PROD01_HOST, REGISTRY } from './registry';
import { FRIDAY, baseContainers } from './act1';
import { act2EnvFile, envFile } from './files';

/** Tuesday 9 December, 09:20. */
export const ACT2_START = at(9, 9, 20);

/** Monday's rotation, pinned so the snapshot is deterministic. */
export const MONDAY = {
  /** `docker compose up -d`. */
  up: at(8, 18, 47, 5),
  /** The old `lumen-api` stopped (freeing 172.18.0.5). */
  oldApiStopped: at(8, 18, 47, 5, 400),
  apiCreated: at(8, 18, 47, 5, 900),
  apiStarted: at(8, 18, 47, 8, 900),
  migrationsStarted: at(8, 18, 47, 9, 0),
};

/**
 * How the API answered the store's visits: the old container with its key until it stopped, no
 * answer while it was being replaced (nginx logs 502), and without the key since.
 */
const apiOnMonday = (time: number) =>
  time < MONDAY.oldApiStopped
    ? 'paid'
    : time < MONDAY.apiStarted + API_READY_AFTER
      ? 'down'
      : 'no-key';

export function act2World(): DockerWorld {
  const traffic = historicTraffic(FRIDAY.web + 1000, ACT2_START, apiOnMonday);

  const containers: Container[] = [
    ...baseContainers(act2EnvFile),
    // The same container as Friday's: Compose started it again, it did not recreate it.
    composeContainer({
      service: 'migrations',
      env: act2EnvFile,
      created: DEPLOY,
      started: MONDAY.migrationsStarted,
      ip: '',
      pid: 0,
      exited: { at: MONDAY.migrationsStarted + MIGRATIONS_EXIT_AFTER, code: 0 },
      logs: [...migrationLogs(FRIDAY.migrations), ...migrationLogs(MONDAY.migrationsStarted)],
    }),
    // Recreated on Monday with the empty key; it got .4, the lowest free address.
    composeContainer({
      service: 'api',
      env: act2EnvFile,
      created: MONDAY.apiCreated,
      started: MONDAY.apiStarted,
      ip: '172.18.0.4',
      pid: 3127,
      logs: [
        ...apiStartLogs(MONDAY.apiStarted + API_LOGS_AFTER),
        ...traffic.api.filter((l) => l.time >= MONDAY.apiStarted),
      ],
    }),
    // worker and web: Friday's containers, created with Friday's `.env`.
    composeContainer({
      service: 'worker',
      env: envFile,
      created: DEPLOY + 160,
      started: FRIDAY.worker,
      ip: '172.18.0.6',
      pid: 2925,
      logs: [
        ...workerStartLogs(FRIDAY.worker),
        ...workerLines(FRIDAY.worker + 1000, ACT2_START).map((l) => out(l.time, l.text)),
      ],
    }),
    composeContainer({
      service: 'web',
      env: envFile,
      created: DEPLOY + 170,
      started: FRIDAY.web,
      ip: '172.18.0.7',
      pid: 2988,
      logs: [...nginxStartLogs(FRIDAY.web), ...traffic.web.map((l) => out(l.time, l.text))],
    }),
  ];

  const world: DockerWorld = {
    now: ACT2_START,
    images: IMAGES,
    registry: REGISTRY,
    host: PROD01_HOST,
    containers,
    networks: [lumenNetwork()],
    volumes: [],
  };
  return withVolumes(world, containers, passwordsOf(envVars(act2EnvFile)));
}
