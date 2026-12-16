/**
 * Where real Compose races, the simulator fixes one order: the one of the capture the script
 * quotes for that case (chapters/docker/script.md, M7.4 and section 7's network rules; D223).
 * Compose runs these steps in parallel goroutines, so the order of interleaved lines and which of
 * two parallel starts fails first differ between runs (reference/README.md, Act 7 on v5.8.1).
 *
 * The orders are by service name, as in the reference stack (reference/compose.yaml: web, api,
 * worker, migrations, db, redis). A service a list does not name goes after the named ones, by
 * name. See docs/architecture/simplifications.md ("Fixed race orders").
 */

/**
 * One step of Compose 5.8.1's rename plan, in the order its line is printed:
 * `S`/`T` a container's ` Stopping`/` Stopped`, `NC`/`ND` the new network's ` Creating`/
 * ` Created`, `R`/`D` a recreation's ` Recreate`/` Recreated`, `RM` the old network's
 * ` Removing`, `RR` its ` Removed` (or its error).
 */
export type PlanStep =
  { kind: 'S' | 'T' | 'R' | 'D'; service: string } | { kind: 'NC' | 'ND' | 'RM' | 'RR' };

export interface PlanOrder {
  /** The capture the order comes from. */
  capture: string;
  force: boolean;
  /** The old network's removal fails (a running container outside the plan is attached). */
  fails: boolean;
  /** Only for `up --wait` (true) or only without it (false); missing: either. */
  wait?: boolean;
  steps: PlanStep[];
}

const parse = (text: string): PlanStep[] =>
  text
    .trim()
    .split(/\s+/)
    .map((t) => {
      const [kind = '', service = ''] = t.split(':');
      return kind === 'NC' || kind === 'ND' || kind === 'RM' || kind === 'RR'
        ? { kind }
        : { kind: kind as 'S' | 'T' | 'R' | 'D', service };
    });

/** The captured orders, the first that fits the plan wins (`renamePlanOrder`). */
export const RENAME_PLAN_ORDERS: PlanOrder[] = [
  {
    // State A with `migrations` recreated inside the plan (the script's quote for state A).
    capture: 'act7-net-53',
    force: false,
    fails: true,
    steps: parse(`S:api S:migrations S:redis NC S:db S:worker S:web T:migrations ND
      R:migrations D:migrations T:web T:db T:worker T:api T:redis RM RR`),
  },
  {
    // State A without a recreation.
    capture: 'act7-net-02',
    force: false,
    fails: true,
    steps: parse(`S:redis S:web S:worker NC S:migrations S:db S:api T:migrations ND T:web
      T:redis T:worker T:db T:api RM RR`),
  },
  {
    // State B with `migrations` recreated inside the plan.
    capture: 'act7-net-55',
    force: false,
    fails: false,
    steps: parse(`S:api S:redis S:db S:web S:migrations S:worker NC T:migrations ND
      R:migrations D:migrations T:web T:redis T:db T:api T:worker RM RR`),
  },
  {
    // State B (the script's quote).
    capture: 'act7-net-14',
    force: false,
    fails: false,
    steps: parse(`S:worker S:api S:db S:migrations S:redis S:web NC T:migrations ND T:web
      T:worker T:db T:redis T:api RM RR`),
  },
  {
    // The usual deploy with `--wait` (`up -d --wait api worker`).
    capture: 'act7-net-60',
    force: false,
    fails: true,
    wait: true,
    steps: parse(`S:api S:redis S:db S:worker NC ND T:api T:redis T:db T:worker RM RR`),
  },
  {
    // The same without `--wait`.
    capture: 'act7-net-15',
    force: false,
    fails: true,
    wait: false,
    steps: parse(`S:api S:worker S:db S:redis NC ND T:api T:redis T:worker T:db RM RR`),
  },
  {
    // `--force-recreate` with nothing else attached (the canonical path).
    capture: 'act7-net-20',
    force: true,
    fails: false,
    steps: parse(`S:db S:migrations S:api S:web S:worker S:redis NC T:migrations ND R:redis
      R:db T:web T:db D:db R:migrations T:worker D:migrations T:api T:redis RM D:redis R:worker
      R:api D:api R:web D:worker D:web RR`),
  },
  {
    // `--force-recreate` with the stray attached: state D. `api`'s recreation is cut after its
    // new container exists under the temporary name; `web` is never recreated.
    capture: 'act7-net-45',
    force: true,
    fails: true,
    steps: parse(`S:api S:migrations S:redis S:worker NC S:db S:web T:migrations ND R:redis
      R:db T:web T:redis D:redis T:db D:db R:api R:migrations R:worker T:worker D:worker
      D:migrations T:api RM RR`),
  },
];

/** The services a list of steps names for a kind. */
const named = (steps: PlanStep[], kind: PlanStep['kind']): string[] =>
  steps.flatMap((s) => (s.kind === kind && 'service' in s ? [s.service] : []));

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/**
 * The order of a rename plan over `services` (those with a container), recreating `recreated`
 * inside it: a captured one that covers exactly these services and recreations, or else a
 * generic one (the stops, the network, each container's stop then its recreation, the removal).
 * A captured failure may cut recreations short (state D); a generic one never does.
 */
export function renamePlanOrder(
  services: string[],
  recreated: string[],
  options: { force: boolean; fails: boolean; wait: boolean },
): PlanOrder {
  const fits = (o: PlanOrder) =>
    o.force === options.force &&
    o.fails === options.fails &&
    (o.wait === undefined || o.wait === options.wait) &&
    sameSet(named(o.steps, 'S'), services) &&
    sameSet(named(o.steps, 'T'), services) &&
    (o.fails
      ? named(o.steps, 'R').every((s) => recreated.includes(s)) &&
        named(o.steps, 'D').every((s) => named(o.steps, 'R').includes(s))
      : sameSet(named(o.steps, 'R'), recreated) && sameSet(named(o.steps, 'D'), recreated));
  const found = RENAME_PLAN_ORDERS.find(fits);
  if (found) return found;
  const sorted = [...services].sort();
  return {
    capture: 'generic',
    ...options,
    steps: [
      ...sorted.map((service) => ({ kind: 'S' as const, service })),
      { kind: 'NC' },
      { kind: 'ND' },
      ...sorted.flatMap((service) =>
        recreated.includes(service)
          ? [
              { kind: 'T' as const, service },
              { kind: 'R' as const, service },
              { kind: 'D' as const, service },
            ]
          : [{ kind: 'T' as const, service }],
      ),
      { kind: 'RM' },
      { kind: 'RR' },
    ],
  };
}

/**
 * A failed start: which of the starts in flight reports the error (`first`), and the order of the
 * ` not started: interrupted by the failure of …` lines (`notStarted`).
 */
export interface StartFailureOrder {
  capture: string;
  first: string[];
  notStarted: string[];
}

export const START_FAILURE_ORDERS = {
  /** The start phase right after a rename plan that removed the old network (state B). */
  plan: {
    capture: 'act7-net-14',
    first: ['db', 'redis'],
    notStarted: ['worker', 'api', 'migrations', 'web'],
  },
  /** The same, when the plan recreated a container (`migrations` with a changed hash). */
  planRecreated: {
    capture: 'act7-net-55',
    first: ['db', 'redis'],
    notStarted: ['worker', 'web', 'api', 'migrations'],
  },
  /** A later `up` (state B repeated). */
  up: {
    capture: 'act7-net-26',
    first: ['db', 'redis'],
    notStarted: ['worker', 'migrations', 'web', 'api'],
  },
  /** `docker compose start`. */
  start: {
    capture: 'act7-net-58',
    first: ['redis', 'db'],
    notStarted: ['worker', 'api', 'web', 'migrations'],
  },
} satisfies Record<string, StartFailureOrder>;

/** `docker compose restart`: its ` Restarting` lines, and whose error it reports (act7-net-44). */
export const RESTART_ORDER = {
  capture: 'act7-net-44',
  lines: ['worker', 'redis', 'migrations', 'web', 'db', 'api'],
  first: ['db'],
};

/** Sorts by position in `list`; the rest after it, by name. */
export function byList<T>(list: string[], key: (x: T) => string): (a: T, b: T) => number {
  const rank = (x: T) => {
    const i = list.indexOf(key(x));
    return i < 0 ? list.length : i;
  };
  return (a, b) => rank(a) - rank(b) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
}
