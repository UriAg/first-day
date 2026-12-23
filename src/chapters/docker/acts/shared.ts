/**
 * Rules shared by the Prologue and Act 1. Source of truth: chapters/docker/script.md,
 * "Act 1 conventions (engine)".
 */
import type { ChatMessage, Ctx, Guard, Reaction } from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import { simulatorMessage } from '../../../simulators/shell';
import { lucia, type LumenEvent } from '../events';

const firstWord = (line: string) => line.trim().split(/\s+/)[0] ?? '';

/** Any `docker …` on the notebook gets a nudge to connect first. At most once per mission. */
export const dockerOnNotebook: Reaction<DockerWorld, LumenEvent> = {
  id: 'docker-on-notebook',
  once: 'mission',
  when: (e) => e.type === 'shell.line' && e.place === 'notebook' && firstWord(e.line) === 'docker',
  say: [
    lucia(
      'Ojo, esa terminal está en tu notebook 🙂 Docker está en prod-01: entrá primero con `ssh prod-01`.',
    ),
  ],
};

/**
 * The same nudge, naming the server the mission happens on (playtest 2026-12-19: in Act 6's
 * staging missions it sent the user to prod-01).
 */
export const dockerOnNotebookAt = (
  host: (ctx: Ctx<DockerWorld, LumenEvent>) => string,
): Reaction<DockerWorld, LumenEvent> => ({
  ...dockerOnNotebook,
  say: (ctx) => [
    lucia(
      `Ojo, esa terminal está en tu notebook 🙂 Docker está en ${host(ctx)}: entrá primero con \`ssh ${host(ctx)}\`.`,
    ),
  ],
});

/** The first connection to prod-01 unlocks the SSH entry of the Manual. */
export const firstConnection: Reaction<DockerWorld, LumenEvent> = {
  id: 'first-connection',
  when: (e) =>
    e.type === 'ssh.connected' ||
    (e.type === 'command.executed' && e.argv[0] === 'ssh' && e.exitCode === 0),
  say: [],
  unlocks: ['ssh-notebook-vs-server'],
};

/** Saving a project file in Act 1: nothing can apply it. Once per act. */
export const onlyLooking: Reaction<DockerWorld, LumenEvent> = {
  id: 'only-looking',
  when: (e) =>
    e.type === 'file.saved' &&
    e.place === 'server' &&
    ['/srv/lumen/.env', '/srv/lumen/compose.yaml'].includes(e.path),
  say: [lucia('Hoy solo miramos 🙂 Dejalo como estaba.')],
};

/** Commands that change containers, images, networks or volumes (script: Act 1 conventions). */
const WRITE_COMMANDS = new Set([
  'restart',
  'stop',
  'start',
  'kill',
  'pause',
  'unpause',
  'rm',
  'rename',
  'run',
  'create',
  'update',
  'rmi',
  'pull',
  'tag',
]);
const WRITE_COMPOSE = new Set([
  'up',
  'restart',
  'stop',
  'start',
  'down',
  'rm',
  'kill',
  'pause',
  'create',
  'pull',
  'run',
]);
/** Groups whose subcommands change things: `docker image rm`, `docker volume prune`… */
const WRITE_IN_GROUP: Record<string, Set<string>> = {
  container: new Set([...WRITE_COMMANDS, 'prune']),
  image: new Set(['rm', 'remove', 'prune', 'pull', 'tag']),
  volume: new Set(['rm', 'remove', 'prune', 'create']),
  network: new Set(['rm', 'remove', 'prune', 'create', 'connect', 'disconnect']),
  system: new Set(['prune']),
  builder: new Set(['prune']),
};
/** Global `docker compose` options with a value, skipped when finding the subcommand. */
const COMPOSE_VALUE_OPTIONS = new Set([
  '-p',
  '--project-name',
  '-f',
  '--file',
  '--project-directory',
  '--env-file',
  '--profile',
]);

const firstOperand = (words: string[], withValue = new Set<string>()): string | undefined => {
  for (let i = 0; i < words.length; i++) {
    const w = words[i] ?? '';
    if (withValue.has(w)) i++;
    else if (!w.startsWith('-')) return w;
  }
  return undefined;
};

/**
 * The docker words of a line, wherever it runs: `docker …`, `ssh prod-01 docker …`, and each
 * part of `a && b`, `a; b` or `a | b`.
 */
export function dockerInvocations(line: string): string[][] {
  return line
    .split(/&&|\|\||;|\|/)
    .map((part) => part.trim().split(/\s+/).filter(Boolean))
    .map((words) => {
      if (words[0] === 'ssh') {
        const at = words.indexOf('docker');
        return at >= 0 ? words.slice(at) : [];
      }
      return words;
    })
    .filter((words) => words[0] === 'docker');
}

/** `docker restart …`, `docker image prune`, `docker compose -p lumen down`… */
export function changesTheSystem(words: string[]): 'compose-down' | boolean {
  const args = words.slice(1);
  const sub = firstOperand(args);
  if (sub === undefined) return false;
  const rest = args.slice(args.indexOf(sub) + 1);
  if (sub === 'compose') {
    const action = firstOperand(rest, COMPOSE_VALUE_OPTIONS);
    if (action === 'down') return 'compose-down';
    return action !== undefined && WRITE_COMPOSE.has(action);
  }
  const group = WRITE_IN_GROUP[sub];
  if (group) {
    const action = firstOperand(rest);
    return action !== undefined && group.has(action);
  }
  // `docker exec -d` leaves a process running in the background.
  if (sub === 'exec') return rest.some((w) => w === '--detach' || /^-[a-z]*d[a-z]*$/.test(w));
  return WRITE_COMMANDS.has(sub);
}

/** What the Terminal prints instead (outside the story). */
const DISABLED = simulatorMessage('en el Acto 1 este comando está deshabilitado: no se ejecutó.');

const READ_ONLY = lucia(
  '¡Epa! Hoy es de reconocimiento: mirá todo lo que quieras, pero no toques nada todavía. Regla de oro número 1 de la wiki 😉',
);
const NEVER_DOWN = lucia(
  'Y ese en particular, nunca en prod sin avisar: baja todo, incluida la base.',
);

/** Act 1 is read-only: commands that change the system do not run. */
export const readOnly: Guard<DockerWorld, LumenEvent> = {
  id: 'read-only',
  matches: (line) => dockerInvocations(line).some((w) => changesTheSystem(w) !== false),
  say: [READ_ONLY],
  notice: DISABLED,
};

/** `docker compose down` gets the extra warning. Listed before `readOnly`, which it replaces. */
export const neverComposeDown: Guard<DockerWorld, LumenEvent> = {
  id: 'never-compose-down',
  matches: (line) => dockerInvocations(line).some((w) => changesTheSystem(w) === 'compose-down'),
  say: [READ_ONLY, NEVER_DOWN],
  notice: DISABLED,
};

type LumenCtx = Ctx<DockerWorld, LumenEvent>;

/**
 * A mission that opens after another one's closing waits for the user's next command (any line
 * that ran; a guarded one does not) or `wait` ms (45 s by default), whichever comes first (D211,
 * D217, D220): markers keyed by `id`, counted from the moment `from` holds. Acts 7 to 9.
 */
export function nextCommandOr45s(
  id: string,
  from: (ctx: LumenCtx) => boolean,
  wait = 45_000,
): { reactions: Reaction<DockerWorld, LumenEvent>[]; done: (ctx: LumenCtx) => boolean } {
  const next = `${id}-next-command`;
  const waited = `${id}-waited`;
  return {
    reactions: [
      { id: next, when: (e, ctx) => e.type === 'shell.line' && from(ctx), say: [] },
      { id: waited, holds: from, for: wait, say: [] },
    ],
    done: (ctx) => ctx.fired.includes(next) || ctx.fired.includes(waited),
  };
}

/**
 * A mission's closing said by a reaction once the mission is done, so the next mission can wait
 * for the next command or `wait` ms after it (45 s by default, D217; 10 s since D238): the reactions (the closing, then the markers; put
 * them last in the mission's reactions) and the mission's `complete`.
 */
export function closingThenWait(
  id: string,
  done: (ctx: LumenCtx) => boolean,
  say: (ctx: LumenCtx) => ChatMessage[],
  wait = 45_000,
): { reactions: Reaction<DockerWorld, LumenEvent>[]; complete: (ctx: LumenCtx) => boolean } {
  const closed = `${id}-closed`;
  const after = nextCommandOr45s(id, (ctx) => ctx.fired.includes(closed), wait);
  return {
    reactions: [{ id: closed, holds: done, say }, ...after.reactions],
    complete: after.done,
  };
}
