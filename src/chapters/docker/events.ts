/**
 * What the Docker chapter's missions can observe: the simulator's events (commands, lines,
 * HTTP requests, the ssh connection) and the desktop's (an app opened, the Wiki read, a page
 * visited in the Browser). The desktop emits the second group; it never decides a mission.
 */
import {
  happened,
  inChannel,
  type ChatMessage,
  type Condition,
  type EngineEvent,
  type Mission,
} from '../../engine';
import { LUMEN } from '../../companies/lumen';
import { dockerArgs, type CommandEvent, type DockerWorld } from '../../simulators/docker';
import type { Place, WorkstationEvent } from '../../simulators/ssh';

export type AppId = 'terminal' | 'navegador' | 'charla' | 'primer-dia';

export type DesktopEvent =
  | { type: 'app.opened'; app: AppId }
  /** The reader reached the end of a Wiki page. */
  | { type: 'wiki.read'; url: string }
  /**
   * The Browser loaded a page (and with it, its requests to the server). For prod-01's addresses
   * (M3.5) it also says what happened (`browseServer` builds it): the outcome, and the container
   * that served the page, as it was then.
   */
  | {
      type: 'browser.visit';
      url: string;
      outcome?: BrowserOutcome;
      status?: number;
      served?: ServedBy;
    }
  /** A purchase from the Browser's store: the HTTP status, or null if the site did not answer. */
  | { type: 'store.checkout'; status: number | null }
  /**
   * A product page of the Browser's store (Act 7): `GET /api/products/<id>` through lumen-web. The
   * HTTP status (null if the site did not answer), and whether the page showed recos's block (the
   * API's answer had `recommendations`).
   */
  | { type: 'store.product'; product: number; status: number | null; recommendations: boolean }
  /** Charla is in front and every message so far has arrived. */
  | { type: 'chat.caughtUp' }
  /**
   * The user left Charla (another window in front, or Charla minimized or closed) while a question
   * was asked and waiting: they went to look for the answer.
   */
  | { type: 'chat.left'; question: string }
  /** Ctrl+C stopped a command that held a Terminal (a `logs -f`, an `up --wait`). */
  | { type: 'terminal.interrupted' }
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

/**
 * What the Browser got: a page, a refused connection, an unknown host (`prod-01`, an ssh alias),
 * or a TLS error (`https://` on a plain HTTP port).
 */
export type BrowserOutcome = 'page' | 'refused' | 'unknown-host' | 'tls';

/** The container that served a page from a published port. */
export interface ServedBy {
  id: string;
  name: string;
  /** The reference it was created from (`nginx`, `nginx:1.27`, `lumen-web:4f2a91c`). */
  image: string;
  /** Created without Compose (`docker run`): no project label. */
  standalone: boolean;
}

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

/** The support channel in Charla, with everyone: Caro reports there (D196). */
export const TICKETS = LUMEN.channels.tickets.id;

/** A line from Caro, from Support: always in «Tickets», where she reports (D196). */
export const caro = (text: string): ChatMessage => ({
  from: LUMEN.people.caro.id,
  text,
  to: TICKETS,
});

/** The same line, said in «Tickets» (an answer to Caro, in her own terms). */
export const inTickets = (m: ChatMessage): ChatMessage => ({ ...m, to: TICKETS });

/** A line from Nico, from the API team (his own conversation in Charla, from Act 4). */
export const nico = (text: string): ChatMessage => ({ from: LUMEN.people.nico.id, text });

/** «Devs», the developers' channel in Charla, where they talk a problem through with the user. */
export const TEAM = LUMEN.channels.team.id;

/** The same line, said in the team's channel. */
export const inTeam = (m: ChatMessage): ChatMessage => ({ ...m, to: TEAM });

/**
 * A mission whose conversation happens in «Devs»: characters answer each other, so every line
 * (and its questions) goes there (D195), except the ones already said elsewhere (Caro's, in
 * «Tickets»).
 */
export const teamMission = <W, E extends EngineEvent>(m: Mission<W, E>): Mission<W, E> =>
  inChannel(TEAM, m);
