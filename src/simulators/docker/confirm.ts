/**
 * The Docker CLI's `[y/N]` questions (`docker volume prune`, `image prune`, `system prune`…).
 * Only `y` or `Y` confirms; anything else, or nothing, leaves things as they are (exit 0).
 * On a terminal the command stops at the question (`out.asked`): the machine keeps the line
 * pending and the next line typed is the answer. Through a pipe, the first line of stdin is.
 */
import type { CommandEnv, Out } from './output';

/**
 * Reads the answer to a `[y/N]` question: typed after the question (`context.answer`), or the
 * first line of a pipe. `undefined`: the terminal must ask.
 */
export function promptAnswer(env: CommandEnv): string | undefined {
  if (env.context.answer !== undefined) return env.context.answer;
  if (env.context.stdinIsTTY) return undefined;
  return env.stdin.split('\n')[0] ?? '';
}

/** The CLI's rule: only `y` or `Y` confirms. */
export const confirms = (answer: string): boolean => /^[yY]$/.test(answer.trim());

/**
 * Prints the question (unless it was already asked) and returns the answer, or undefined after
 * asking the terminal (the command stops there: `out.asked`).
 */
export function confirm(
  env: CommandEnv,
  out: Out,
  argv: string[],
  question: string,
  about?: string,
): boolean | undefined {
  if (env.context.answer === undefined) out.out(question);
  const answer = promptAnswer(env);
  if (answer === undefined) {
    out.asked = { argv, ...(about !== undefined ? { about } : {}) };
    return undefined;
  }
  // Typed or piped (`echo y | …`): the engine's guards hear it here (D148).
  const confirmed = confirms(answer);
  out.events.push({ type: 'prompt.answered', argv, answer, confirmed });
  return confirmed;
}
