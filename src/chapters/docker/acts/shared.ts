/**
 * Rules shared by the Prologue and Act 1. Source of truth: chapters/docker/script.md,
 * "Act 1 conventions (engine)".
 */
import type { Guard, Reaction } from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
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

/** The first connection to prod-01 unlocks the SSH entry of the Manual. */
export const firstConnection: Reaction<DockerWorld, LumenEvent> = {
  id: 'first-connection',
  when: (e) =>
    e.type === 'ssh.connected' ||
    (e.type === 'command.executed' && e.argv[0] === 'ssh' && e.exitCode === 0),
  say: [],
  unlocks: ['ssh-notebook-vs-server'],
};

const WRITE_COMMANDS = new Set(['restart', 'stop', 'start', 'kill', 'rm', 'run', 'update']);
const WRITE_COMPOSE = new Set(['up', 'restart', 'stop', 'down']);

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

/** `docker restart …`, `docker container rm …`, `docker compose down`… */
export function changesTheSystem(words: string[]): 'compose-down' | boolean {
  let [, sub, next] = words;
  if (sub === 'container') [sub, next] = [next, undefined];
  if (sub === 'compose') {
    const action = words.slice(2).find((w) => !w.startsWith('-'));
    if (action === 'down') return 'compose-down';
    return action !== undefined && WRITE_COMPOSE.has(action);
  }
  return sub !== undefined && WRITE_COMMANDS.has(sub);
}

const READ_ONLY = lucia(
  '¡Epa! Hoy es de reconocimiento: mirá todo lo que quieras, pero no toques nada todavía. Regla de oro número 1 de la wiki 😉',
);
const NEVER_DOWN = lucia('Y ese en particular, nunca en prod sin avisar: baja todo, incluida la base.');

/** Act 1 is read-only: commands that change the system do not run. */
export const readOnly: Guard<DockerWorld, LumenEvent> = {
  id: 'read-only',
  matches: (line) => dockerInvocations(line).some((w) => changesTheSystem(w) !== false),
  say: [READ_ONLY],
};

/** `docker compose down` gets the extra warning. Listed before `readOnly`, which it replaces. */
export const neverComposeDown: Guard<DockerWorld, LumenEvent> = {
  id: 'never-compose-down',
  matches: (line) => dockerInvocations(line).some((w) => changesTheSystem(w) === 'compose-down'),
  say: [READ_ONLY, NEVER_DOWN],
};
