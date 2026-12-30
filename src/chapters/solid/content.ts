/**
 * What a chapter of this course gives the desktop: the engine's missions, and next to each one what
 * only this desktop has (places in the code, the team's solution, a pull request, the windows).
 */
import type { Act, Chapter } from '../../engine';
import type { LumenProjectEvent, AppId } from './events';
import type { Judgement } from './judge/types';
import type { SolutionId, StepId } from './project';
import type { Reviewer } from './publishing';
import type { ShopView } from './shop';
import type { SolidWorld } from './world';

export type SolidAct = Act<SolidWorld, LumenProjectEvent>;
export type SolidChapter = Chapter<SolidWorld, LumenProjectEvent>;

/** A button under a hint that opens a file. */
export interface HintPlace {
  /** The hint it goes with: 1, 2 or 3. */
  hint: 1 | 2 | 3;
  file: string;
  /** Opens at the first line with this text, wherever the player has left it. */
  find?: string;
}

/** The button of the last hint. */
export interface TeamSolution {
  id: SolutionId;
  /** The solution has a `red`: the button puts first the test that fails, and then the rest. */
  redFirst?: boolean;
}

/** The card of a pull request (`PULL_REQUESTS` has its two versions). */
export interface PullRequestCard {
  id: StepId;
  number: number;
  title: string;
  /** Who proposes it, by its id in the company. */
  author: string;
  /** Markdown. */
  description: string;
  /** The engine's question with the prediction. Answering it opens the decision. */
  question: string;
  /** The request that comes next: «El recibo de Vera». */
  request: string;
  /** «Lo que pasó», under the prediction. */
  outcome?: string;
  /** Under both costs. Markdown. */
  conclusion?: string;
}

/**
 * Something that a mission asks besides the checks of its step. The test panel shows it as one more
 * line, and `lineHolds` makes the mission wait for it.
 */
export interface ExtraLine {
  /** Its reaction in the script: `their-word`. */
  id: string;
  /** «La respuesta nueva se llama `pending`». */
  label: string;
  /** From what the last save gave. */
  holds: (judged: Judgement) => boolean;
}

/** What the desktop has for a mission, besides what the engine knows. */
export interface MissionDesk {
  /** The checks that the test panel lists before the first save, by id. */
  checks?: readonly string[];
  /** What else it asks. Its `complete` has to ask for it too, with `lineHolds`. */
  extra?: readonly ExtraLine[];
  /** A function, when its hints go by stage. */
  places?: readonly HintPlace[] | ((world: SolidWorld) => readonly HintPlace[]);
  /** The button of its last hint. A function, when it depends on what the player brings. */
  solution?: TeamSolution | ((world: SolidWorld) => TeamSolution | undefined);
  pullRequest?: PullRequestCard;
  /**
   * The player publishes the change of this mission, and this is what the reviewer decides of it.
   * With it, saving only tries the code in the notebook: the mission closes with `deployed()`.
   * Missing: the mission closes when what is saved passes its step, or there is nothing to change.
   */
  review?: Reviewer;
  /** An example of the message of its commit: `api: el carrito respeta el tope`. */
  commitExample?: string;
  /** The branch that «Cambios» suggests. Missing: one made from the message. */
  branch?: string;
  /** The hour when its request comes, if it is later than now: `12:20`. */
  arrivesAt?: string;
  /** What the description of its pull request says before the player writes in it. */
  pullTemplate?: string;
  /**
   * What the change cost, said in one sentence once it passes, by the files that it touched. Only
   * where it helps, and only about what the player did.
   */
  cost?: (touched: number) => string;
}

/**
 * A page of the store, in production and in the notebook at the same path. What it says comes from
 * running the code on its sample.
 */
export interface StorePage {
  /** `/carrito/7f3k`. */
  path: string;
  /**
   * `invoices`: the list of them, which only has what was saved. `sent`: an email that went out some
   * day, and that nobody kept.
   */
  kind: 'cart' | 'order' | 'email' | 'invoice' | 'invoices' | 'sent';
  /** By its id in `SAMPLES`. */
  sample?: string;
  /** Its name: «Carrito de Ana Ríos». */
  label: string;
  /** Only in the notebook: nobody buys with a customer's cart in production. */
  only?: 'local';
  /** Reached from another page: it is not in the list of the team's bar. */
  isUnlisted?: boolean;
  /** A cart that was bought already: the sample of that order. */
  bought?: string;
}

/** A picture in a message: what a customer saw, drawn with the pages of the store. */
export interface Attachment {
  /** The name of the file: `carrito.png`. */
  name: string;
  /** For whoever cannot see it. */
  alt: string;
  /** Where the picture was taken (`phone`). */
  device?: 'phone' | 'computer';
  /** The address on it. */
  address: string;
  /** A notice of the phone over the page: «Tu tarjeta: compra en LUMEN por $ 45.000». */
  notice?: string;
  view: Exclude<ShopView, { kind: 'invoices' | 'sent' }>;
}

export interface SolidContent {
  chapter: SolidChapter;
  /** Who reviews the pull requests, by its id in the company, and whose chat is there first. */
  lead: string;
  /** The pages of the store that each act has, by the act's id. */
  pages: Readonly<Record<string, readonly StorePage[]>>;
  /** By the id that a message names in `attachment`. */
  attachments: Readonly<Record<string, Attachment>>;
  /** By the mission's id: `M1.2`. */
  desks: Readonly<Record<string, MissionDesk>>;
  /** The windows that are open when the course opens in an act, by the act's id. Missing: `WORK`. */
  layouts: Readonly<Record<string, readonly AppId[]>>;
  /** On the card of the last act, once it closes. */
  end: string;
  /** Which window each step of a checklist points at, by the step's id. */
  stepApps: Readonly<Record<string, AppId>>;
}

/** The store and the code, side by side. The last one is in front. */
export const WORK: readonly AppId[] = ['navegador', 'proyecto'];

/**
 * The layers of the map that a mission can reveal (`mapReveal`), or an act can start with
 * (`mapStart`): the names of a folder or a file (`names:cart`) or all of them (`names`), where the
 * rule of the coupon is (`rule`), who asks for each module (`owners`, or only the ones of somebody:
 * `owners:Ventas`), what is outside the code (`outside`, or only one thing: `outside:clock`), and
 * which places the compiler watches (`watched`).
 */
export type MapLayer =
  | 'names'
  | `names:${string}`
  | 'rule'
  | 'owners'
  | `owners:${string}`
  | 'outside'
  | `outside:${string}`
  | 'watched';
