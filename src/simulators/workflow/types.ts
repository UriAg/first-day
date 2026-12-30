/**
 * How a change goes from a developer's notebook to production: commits on a branch, a pull request
 * with its CI and its reviews, and the deploy. Plain data that can be saved at any point: whatever
 * takes time says when it started, and `advance` moves it on. No course and no company in here.
 */
import type { Project } from '../typescript/project';

export interface Commit {
  /** 40 hex digits. */
  sha: string;
  /** The subject, and a body after a blank line if it has one. */
  message: string;
  author: string;
  /** Simulated time, in ms. */
  at: number;
  /** By path, its new text, or `null` for a deleted file. Old commits do not say what changed. */
  changes: Readonly<Record<string, string | null>>;
  /** When it left the notebook. Null: nobody else has it yet. */
  pushedAt: number | null;
}

/** One step of a run: `npx tsc`, `npm test`… */
export interface Step {
  id: string;
  label: string;
  /** How long it takes, in ms. */
  ms: number;
  /** Null until it is known what the code gives. */
  ok: boolean | null;
  log: string;
}

/** The CI on a commit, or a deploy. */
export interface Run {
  sha: string;
  startedAt: number;
  steps: readonly Step[];
  /** The step in progress: the ones before are done. */
  current: number;
  /** When the step in progress began. */
  since: number;
  result: 'running' | 'passed' | 'failed' | 'cancelled';
}

/** What a step gave. */
export type StepResult = Pick<Step, 'id' | 'ok' | 'log'>;

/** A comment of the reviewer on a line of the pull request. */
export interface ReviewNote {
  /** What it is about, to know later that it was already said. */
  id?: string;
  file: string;
  /** From 1. */
  line: number;
  /** Markdown; a blank line starts another paragraph. */
  text: string;
}

/** A note with the lines it was written on, which the next push may change. */
export interface PlacedNote extends ReviewNote {
  lines: readonly { number: number; text: string }[];
}

export interface QuestionOption {
  id: string;
  text: string;
  correct?: boolean;
  /** What the reviewer says to it. */
  reply?: string;
}

/** What the reviewer decides. Data, so that a pull request can be saved while she reads it. */
export type Verdict =
  | { kind: 'changes'; summary: string; notes?: readonly ReviewNote[] }
  | {
      kind: 'approved';
      summary: string;
      notes?: readonly ReviewNote[];
      /** Who merges. Missing: the reviewer, at once. */
      merges?: 'author';
    }
  | {
      /** It has to be answered before what comes `then`. */
      kind: 'question';
      /** By which it is known who already answered. In the chat, the engine's question. */
      id: string;
      summary: string;
      notes?: readonly ReviewNote[];
      /** To answer in the pull request itself. Missing: it is asked in the chat. */
      options?: readonly QuestionOption[];
      then: Verdict;
    };

export interface Review {
  kind: Verdict['kind'];
  at: number;
  sha: string;
  summary: string;
  notes: readonly PlacedNote[];
  question?: {
    id: string;
    options?: readonly QuestionOption[];
    /** What was tried, in order. */
    tried: readonly string[];
    answered: boolean;
  };
}

export interface PullRequest {
  number: number;
  title: string;
  /** Markdown. */
  description: string;
  branch: string;
  author: string;
  reviewer: string;
  openedAt: number;
  status: 'open' | 'merged' | 'closed';
  /** When it was merged or closed. */
  endedAt: number | null;
  /** The project it starts from, and how it leaves it. */
  base: Project;
  head: Project;
  commits: readonly Commit[];
  runs: readonly Run[];
  reviews: readonly Review[];
  /** The reviewer is reading: what she will say, and when. */
  next: { verdict: Verdict; at: number | null } | null;
  /** Approved, and its author has to merge it. */
  canMerge: boolean;
  /** The commit it became in `main`. */
  mergedAs: string | null;
  mergedBy: string | null;
  deploy: Run | null;
}

export interface Release {
  /** `lumen/lumen`, `https://git.lumen.example`. */
  repo: { name: string; url: string; site: string; service: string };
  /** The files of `main` that somebody here can change. */
  main: Project;
  /** The commits of `main`, the last one first. */
  log: readonly Commit[];
  production: { files: Project; sha: string; at: number };
  /** The player's branch, from its first commit to its merge. Null: the notebook is on `main`. */
  branch: { name: string; commits: readonly Commit[] } | null;
  /** What `git add` took, by path. */
  staged: Readonly<Record<string, string | null>>;
  pulls: readonly PullRequest[];
  nextPull: number;
  /** How many commits were made: each one gets its own number. */
  seq: number;
}

/** What others can hear of. */
export type WorkflowEvent =
  | { type: 'commit.pushed'; branch: string; sha: string; files: string[] }
  | { type: 'pr.opened'; number: number }
  /** `failed`: the step that did. */
  | { type: 'ci.finished'; number: number; ok: boolean; failed: string | null }
  | { type: 'review.changesRequested'; number: number; notes: string[] }
  | { type: 'review.asked'; number: number; question: string; where: 'pr' | 'chat' }
  | { type: 'review.answered'; number: number; question: string; option: string | null }
  | { type: 'review.approved'; number: number }
  | { type: 'deployed'; number: number; sha: string }
  | { type: 'local.started' | 'local.stopped' };

export interface Moved {
  release: Release;
  events: WorkflowEvent[];
}
