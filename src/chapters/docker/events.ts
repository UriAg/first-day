/**
 * What the Docker chapter's missions can observe: the simulator's events (commands, lines,
 * HTTP requests, the ssh connection) and the desktop's (an app opened, the Wiki read, a page
 * visited in the Browser). The desktop emits the second group; it never decides a mission.
 */
import { happened, type ChatMessage, type Condition } from '../../engine';
import { LUMEN } from '../../companies/lumen';
import { dockerArgs, type CommandEvent, type DockerWorld } from '../../simulators/docker';
import type { Place, WorkstationEvent } from '../../simulators/ssh';

export type AppId = 'terminal' | 'navegador' | 'charla' | 'primer-dia';

export type DesktopEvent =
  | { type: 'app.opened'; app: AppId }
  /** The reader reached the end of a Wiki page. */
  | { type: 'wiki.read'; url: string }
  /** The Browser loaded a page (and with it, its requests to the server). */
  | { type: 'browser.visit'; url: string }
  /** A purchase from the Browser's store: the HTTP status, or null if the site did not answer. */
  | { type: 'store.checkout'; status: number | null }
  /** Charla is in front and every message so far has arrived. */
  | { type: 'chat.caughtUp' }
  /** A tab of Primer Día was opened. */
  | { type: 'guide.tab'; tab: 'mission' | 'map' | 'manual' }
  /**
   * What a Terminal showed: the output of a line (`line`), or new output of a command that keeps
   * printing, like `docker logs -f` (`line: null`). Missions that depend on what was on screen
   * (an error line in the logs) read it here, never the text the user typed.
   */
  | {
      type: 'terminal.output';
      line: string | null;
      chunks: { stream: 'stdout' | 'stderr'; text: string }[];
    };

export type LumenEvent = WorkstationEvent | DesktopEvent;

export type LumenCondition = Condition<DockerWorld, LumenEvent>;

const isCommand = (e: LumenEvent): e is CommandEvent => e.type === 'command.executed';

/**
 * A docker command ran (successfully, unless `anyExit`) and its arguments match. Matches by
 * meaning: `docker container ls` counts as `docker ps`.
 */
export const ranDocker = (
  match: (args: string[], event: CommandEvent) => boolean,
  options: { scope?: 'act' | 'mission'; anyExit?: boolean } = {},
): LumenCondition =>
  happened((e) => {
    if (!isCommand(e) || (!options.anyExit && e.exitCode !== 0)) return false;
    const args = dockerArgs(e);
    return args !== null && match(args, e);
  }, options.scope ?? 'mission');

/** A line ran in that place (and matched, if given). */
export const ranLine = (
  place: Place,
  match: (line: string) => boolean = () => true,
  scope: 'act' | 'mission' = 'mission',
): LumenCondition =>
  happened((e) => e.type === 'shell.line' && e.place === place && match(e.line.trim()), scope);

/** `-a`/`--all` among the flags, in any order or combined (`-aq`). */
export const hasFlag = (args: string[], short: string, long: string): boolean =>
  args.some(
    (a) =>
      a === `--${long}` ||
      a.startsWith(`--${long}=`) ||
      (/^-[a-zA-Z]+$/.test(a) && a.includes(short)),
  );

/** The first argument that is not a flag (nor a flag's value, for the flags given). */
export const positional = (args: string[], withValue: string[] = []): string[] => {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (withValue.includes(a)) i++;
    else if (!a.startsWith('-')) out.push(a);
  }
  return out;
};

/** A line from Lucía. */
export const lucia = (text: string): ChatMessage => ({ from: LUMEN.people.lucia.id, text });

/** A line from Caro, from Support (her own conversation in Charla). */
export const caro = (text: string): ChatMessage => ({ from: LUMEN.people.caro.id, text });
