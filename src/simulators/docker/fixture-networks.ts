/**
 * The setup of reference/capture-act7.sh: two compose files in two folders that both end in
 * `lumen` (`/srv/lumen` with db, api and worker; `/srv/build/lumen` with recos), on `alpine:3.20`
 * stand-ins running `sleep`. Independent of the chapter's world, so the tests pin down Compose's
 * project rules and Docker's networking against the captures.
 */
import { createFS, createShell, type ShellState } from '../shell';
import { alpineImage } from './alpine';
import { createMachine, run, type Machine } from './machine';
import type { DockerWorld, Image } from './types';

export const T0 = Date.UTC(2026, 11, 6, 16, 55, 50);

export const PROD_YAML = `services:
  db:
    image: alpine:3.20
    container_name: lumen-db
    command: sleep 36000
  api:
    image: alpine:3.20
    container_name: lumen-api
    command: sleep 36000
    depends_on: [db]
    healthcheck:
      test: ["CMD", "true"]
      interval: 2s
  worker:
    image: alpine:3.20
    container_name: lumen-worker
    command: sleep 36000
    depends_on: [db]
`;

export const MONOREPO_YAML = `services:
  recos:
    image: alpine:3.20
    command: sleep 36000
`;

export const alpine320: Image = alpineImage({
  tags: ['alpine:3.20'],
  version: '3.20.8',
  created: Date.UTC(2026, 9, 8, 18, 4, 0),
  size: 7_805_440,
});

/** An image with curl, for the in-container curl checks. */
export const toolsImage: Image = {
  ...alpine320,
  id: '7'.repeat(64),
  tags: ['tools:1'],
  rootfs: { ...alpine320.rootfs, binaries: [...alpine320.rootfs.binaries, 'curl'] },
};

export function networksWorld(): DockerWorld {
  return {
    now: T0,
    images: [alpine320, toolsImage],
    containers: [],
    networks: [],
    volumes: [],
    registry: [alpine320],
    // Docker Desktop's resolver, as in act7-14.
    host: { names: [], memory: 8_337_600_512, cpus: 2, swap: 0, nameservers: ['192.168.65.7'] },
  };
}

export function networksHost(): ShellState {
  const fs = createFS(
    { '/srv/lumen/compose.yaml': PROD_YAML, '/srv/build/lumen/compose.yaml': MONOREPO_YAML },
    ['/home/dev', '/tmp'],
    {
      '/srv/lumen': { owner: 'dev', group: 'dev', mode: '775' },
      '/srv/lumen/compose.yaml': { owner: 'dev', group: 'dev', mode: '664' },
      '/srv/build': { owner: 'dev', group: 'dev', mode: '775' },
      '/srv/build/lumen': { owner: 'dev', group: 'dev', mode: '775' },
      '/srv/build/lumen/compose.yaml': { owner: 'dev', group: 'dev', mode: '664' },
      '/home/dev': { owner: 'dev', group: 'dev', mode: '750' },
      '/tmp': { mode: '1777' },
    },
  );
  return createShell({ user: 'dev', host: 'prod-01', home: '/home/dev', cwd: '/srv/lumen', fs });
}

/** Runs lines without a terminal (as the capture script), failing on a non-zero exit. */
export function given(m: Machine, ...lines: string[]): Machine {
  let current = m;
  for (const line of lines) {
    const r = run(current, line, {}, { tty: false });
    if (r.exitCode !== 0) throw new Error(`${line}: ${r.output.map((c) => c.text).join('')}`);
    current = r.machine;
  }
  return current;
}

/** Prod's project up, then (a second later) the monorepo's recos in the same project. */
export function sharedProject(): Machine {
  const m = createMachine(networksHost(), networksWorld(), {});
  const prod = given(m, 'docker compose up -d');
  const later = { ...prod, world: { ...prod.world, now: prod.world.now + 1000 } };
  return given(later, 'cd /srv/build/lumen', 'docker compose up -d', 'cd /srv/lumen');
}
