/**
 * Initial state of Act 1: Lumen's prod-01 on Monday at 09:40, after Friday's deploy of 4f2a91c.
 * Source of truth: chapters/docker/script.md, section 0 ("Lumen's system" and "World details
 * for Act 1"). IDs and sizes are implementation data: deterministic and consistent.
 */
import type { Container, DockerWorld } from '../../../simulators/docker';
import { historicTraffic, workerLines } from '../apps/lumen';
import {
  API_LOGS_AFTER,
  MIGRATIONS_EXIT_AFTER,
  apiStartLogs,
  migrationLogs,
  mysqlStartLogs,
  nginxStartLogs,
  out,
  redisStartLogs,
  workerStartLogs,
} from '../apps/startup';
import {
  BASE_UP,
  DEPLOY,
  IMAGES,
  at,
  composeContainer,
  imageId,
  lumenNetwork,
  envVars,
} from './base';
import { passwordsOf, withVolumes } from './database';
import { envFile } from './files';
import { PROD01_HOST, REGISTRY } from './registry';

export { DEPLOY } from './base';

/** Monday, 09:40. */
export const ACT1_START = at(8, 9, 40);

/** Friday's deploy: when each container started (the same offsets every act reuses). */
export const FRIDAY = {
  migrations: DEPLOY + 820,
  api: DEPLOY + 1340,
  worker: DEPLOY + 1360,
  web: DEPLOY + 2010,
};

/** redis and db, created three weeks before and never touched by a deploy. */
export function baseContainers(env: string): Container[] {
  return [
    composeContainer({
      service: 'db',
      env,
      created: BASE_UP - 400,
      started: BASE_UP,
      ip: '172.18.0.2',
      pid: 2214,
      logs: mysqlStartLogs(BASE_UP),
    }),
    composeContainer({
      service: 'redis',
      env,
      created: BASE_UP - 380,
      started: BASE_UP + 20,
      ip: '172.18.0.3',
      pid: 2236,
      logs: redisStartLogs(BASE_UP + 20),
    }),
  ];
}

export function act1World(): DockerWorld {
  const traffic = historicTraffic(FRIDAY.web + 1000, ACT1_START);

  const containers: Container[] = [
    ...baseContainers(envFile),
    composeContainer({
      service: 'migrations',
      env: envFile,
      created: DEPLOY,
      started: FRIDAY.migrations,
      ip: '172.18.0.4',
      pid: 0,
      exited: { at: FRIDAY.migrations + MIGRATIONS_EXIT_AFTER, code: 0 },
      logs: migrationLogs(FRIDAY.migrations),
    }),
    composeContainer({
      service: 'api',
      env: envFile,
      created: DEPLOY + 150,
      started: FRIDAY.api,
      ip: '172.18.0.5',
      pid: 2911,
      logs: [...apiStartLogs(FRIDAY.api + API_LOGS_AFTER), ...traffic.api],
    }),
    composeContainer({
      service: 'worker',
      env: envFile,
      created: DEPLOY + 160,
      started: FRIDAY.worker,
      ip: '172.18.0.6',
      pid: 2925,
      logs: [
        ...workerStartLogs(FRIDAY.worker),
        ...workerLines(FRIDAY.worker + 1000, ACT1_START).map((l) => out(l.time, l.text)),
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
    now: ACT1_START,
    images: IMAGES,
    registry: REGISTRY,
    host: PROD01_HOST,
    containers,
    networks: [lumenNetwork()],
    volumes: [],
  };
  return withVolumes(world, containers, passwordsOf(envVars(envFile)));
}

export { imageId };
