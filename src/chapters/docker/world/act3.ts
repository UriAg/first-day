/**
 * Initial state of Act 3: prod-01 on Wednesday 10 December at 09:00, and the Playground's pinned
 * end of Act 3 (Wednesday 09:30). Source of truth: chapters/docker/script.md, "World details for
 * Act 3" and "Playground".
 *
 * Nothing the user did in Act 2 carries over: the snapshot plays Act 2's canonical ending on the
 * simulator (the two keys applied with `docker compose up -d` at the pinned times), then the
 * night: at midnight the invoicing job queues a batch of 5000 that the worker cannot hold in its
 * 256 MB, and the restart policy loops it until 09:00. The simulator's own rules (restart manager,
 * OOM, IPs, logs) give every value the script lists, so the snapshot is built by running them.
 */
import {
  advance,
  createMachine,
  run,
  withRedis,
  type DockerWorld,
  type Machine,
} from '../../../simulators/docker';
import { createFS, createShell } from '../../../simulators/shell';
import {
  EMAIL_QUEUE,
  INVOICE_QUEUE,
  emailItem,
  invoiceBatchItem,
  lumenBehaviors,
} from '../apps/lumen';
import { orderNumber } from '../apps/traffic';
import { at } from './base';
import { applyEffect } from './effects';
import { ACT3_ENV_MTIME, PLAYGROUND_COMPOSE_MTIME, act2Files, act2Meta, baseDirs } from './files';
import { act2World } from './act2';

/** Wednesday 10 December, 09:00. */
export const ACT3_START = at(10, 9, 0);

/** The Playground's pinned snapshot: Wednesday 09:30 (script: "Playground", D97). */
export const PLAYGROUND_START = at(10, 9, 30);

/** Act 2's canonical ending, pinned (script: "World details for Act 3"). */
export const TUESDAY = {
  /** M2.3: `docker compose up -d` with the new payment key. */
  apiUp: at(9, 9, 31, 40),
  /** The challenge: Lucía's edit of `.env` and `docker compose up -d`. */
  smtpEdit: ACT3_ENV_MTIME,
  workerUp: at(9, 9, 41, 30),
};

/** Midnight: the nightly invoicing job queues the day's batch (5000, a promo day). */
export const MIDNIGHT = at(10, 0, 0);
export const BATCH_INVOICES = 5000;
/** Pending confirmation emails at 09:00: every paid order since midnight (script value). */
export const EMAILS_AT_START = 287;

/** The Playground's canonical M3.4: the user's edit and `docker compose up -d worker`. */
export const WEDNESDAY = {
  composeEdit: PLAYGROUND_COMPOSE_MTIME,
  workerUp: at(10, 9, 12),
};

const to = (m: Machine, t: number): Machine =>
  t > m.world.now ? advance(m, t - m.world.now).machine : m;

/** A line run in prod-01's shell without a terminal (as Compose's plain output). */
const sh = (m: Machine, line: string): Machine => run(m, line, {}, { tty: false }).machine;

/** The server's disk gets an edit (Lucía's or the user's) at the machine's time. */
const edit = (m: Machine, effect: string): Machine => ({
  ...m,
  host: { ...m.host, fs: applyEffect(m.host.fs, effect, m.world.now) },
});

/** prod-01 on Tuesday, from Act 2's snapshot, with Act 2's files. */
function tuesday(): Machine {
  const host = createShell({
    user: 'dev',
    host: 'prod-01',
    home: '/home/dev',
    fs: createFS(act2Files, baseDirs, act2Meta),
  });
  return sh(createMachine(host, act2World(), lumenBehaviors), 'cd /srv/lumen');
}

/** Pending emails as the API queues them: the orders since midnight. */
const backlog = (count: number): string[] => {
  const first = orderNumber(MIDNIGHT);
  return Array.from({ length: count }, (_, i) => emailItem(first + i));
};

/** Wednesday 09:00 as a machine (the Playground goes on from it). */
function act3Machine(): Machine {
  // Act 2's canonical ending: M2.3 at 09:31:40 and the challenge at 09:41:30 (lumen-migrations
  // runs on each `up -d`, so its logs end up with four runs).
  let m = to(tuesday(), TUESDAY.apiUp);
  m = sh(edit(m, 'env.payment-key'), 'docker compose up -d');
  m = edit(to(m, TUESDAY.smtpEdit), 'env.smtp-password');
  m = sh(to(m, TUESDAY.workerUp), 'docker compose up -d');
  // The night: the batch at midnight, and the loop until 09:00.
  m = to(m, MIDNIGHT);
  m = {
    ...m,
    world: withRedis(m.world, 'lumen-redis', (r) => {
      r.rpush(INVOICE_QUEUE, invoiceBatchItem(BATCH_INVOICES));
    }),
  };
  m = to(m, ACT3_START);
  // The deterministic traffic of the night gives fewer paid orders than the script's 287: the
  // queue is set to the script's value (the items are not visible, only their count).
  return {
    ...m,
    world: withRedis(m.world, 'lumen-redis', (r) => {
      r.del(EMAIL_QUEUE);
      r.rpush(EMAIL_QUEUE, ...backlog(EMAILS_AT_START));
    }),
  };
}

let act3Cache: Machine | undefined;
/** Built once: the world is immutable data, and building it runs a whole night (~0.2 s). */
const act3Built = (): Machine => (act3Cache ??= act3Machine());

/** Act 3's snapshot: Wednesday 09:00, the worker in its loop (`RestartCount` 503). */
export const act3World = (): DockerWorld => act3Built().world;

function playgroundMachine(): Machine {
  // The canonical M3.4 (only the worker touched) and M3.5 (cleaned up, no nginx image).
  let m = edit(to(act3Built(), WEDNESDAY.composeEdit), 'compose.worker-memory');
  // script gap: the Playground pins the worker's start-up at 09:12:00 and the batch at 09:12:01;
  // Compose's recreation takes ~3 s (stop, create, start), so `up -d worker` runs at 09:12:00 and
  // the new container's lines start a few seconds later.
  m = sh(to(m, WEDNESDAY.workerUp), 'docker compose up -d worker');
  m = to(m, PLAYGROUND_START);
  // "0 at 09:30:00": the worker's 15-minute cycle runs at :00.812, so the orders since 09:15 are
  // still waiting at :00.000; the snapshot takes them as just sent.
  return { ...m, world: withRedis(m.world, 'lumen-redis', (r) => void r.del(EMAIL_QUEUE)) };
}

let playgroundCache: Machine | undefined;

/** The Playground's snapshot: the canonical end of Act 3, Wednesday 09:30. */
export const playgroundWorld = (): DockerWorld => (playgroundCache ??= playgroundMachine()).world;
