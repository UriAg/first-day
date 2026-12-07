/**
 * Compose's own warnings go through logrus's text formatter, on stderr (act7-02/03):
 * - without a terminal: `time="2026-12-06T16:55:56Z" level=warning msg="Found orphan …"`, the
 *   message quoted as Go's `%q` does;
 * - when stderr is a terminal: `WARN[0000] Found orphan … ` with `WARN` in yellow, the seconds
 *   since the program started in brackets and the message padded to 44 columns plus a space.
 * The format depends on the terminal, not on Compose's `--progress`.
 */
import { goQuote } from './format';
import type { CommandEnv, Out } from './output';

const ESC = '\x1b';

/** RFC 3339 in UTC, to the second, as logrus prints `time=`. */
const logrusTime = (ms: number): string => new Date(ms).toISOString().slice(0, 19) + 'Z';

export function composeWarning(env: CommandEnv, out: Out, message: string, at?: number): void {
  const time = at ?? out.world.now;
  const tty = env.tty && env.context.stderrIsTTY;
  const text = tty
    ? `${ESC}[33mWARN${ESC}[0m[0000] ${message.padEnd(44)} \n`
    : `time="${logrusTime(time)}" level=warning msg=${goQuote(message)}\n`;
  out.write('stderr', text, at);
}
