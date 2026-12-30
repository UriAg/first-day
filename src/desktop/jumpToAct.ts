/**
 * "Jump to an act" from the catalog: the course starts again at that act, as if the earlier ones
 * had been played. Its saved progress, server and message times are replaced; the Playground's
 * server is not touched.
 */
import {
  actManual,
  clearProgress,
  createEngine,
  saveProgress,
  startAct,
  type ActPreview,
  type Chapter,
  type ChatMessage,
  type EngineEvent,
  type EngineState,
  type TranscriptEntry,
} from '../engine';
import { forgetTimes } from './chatTimes';
import { forgetServer, stagingSlugOf } from './serverState';
import { markNoticeSeen, storage } from './storage';
import { send } from './metrics/send';

/** An act the catalog offers to jump to. `index` is its place in `chapter.acts`. */
export interface ActChoice {
  index: number;
  title: string;
  /** What it assumes the user already knows (none for the first act). */
  assumes?: string;
  preview?: ActPreview;
}

/**
 * The acts to jump to: the first one (with the acts that flow into it, as the Prologue flows
 * into Act 1) and every act that starts on its own.
 */
export function actChoices<W, E extends EngineEvent>(chapter: Chapter<W, E>): ActChoice[] {
  return chapter.acts.flatMap((act, index): ActChoice[] => {
    if (index > 0 && chapter.acts[index - 1]?.flowsIntoNext) return [];
    const next = act.flowsIntoNext ? chapter.acts[index + 1] : undefined;
    const title = next ? next.title : act.title;
    // The Prologue has none of its own: it shows the act it flows into.
    const preview = (next ?? act).preview;
    return [
      {
        index,
        title,
        ...(act.assumes ? { assumes: act.assumes } : {}),
        ...(preview ? { preview } : {}),
      },
    ];
  });
}

/** Leaves the course saved at the start of act `index` (0: from the beginning, nothing saved). */
export function jumpToAct<W, E extends EngineEvent>(chapter: Chapter<W, E>, index: number): void {
  const store = storage();
  if (!store) return;
  clearProgress(store, chapter.slug);
  forgetServer(chapter.slug);
  forgetServer(stagingSlugOf(chapter.slug));
  forgetTimes(chapter.slug);
  clearJump(chapter.slug);
  // The first act opens as new and counts its own start (useMeasuredCourse).
  if (index === 0) return;
  const measured = chapter.acts[index]?.id ?? 'act';
  send(chapter.slug, measured, 'jump');
  send(chapter.slug, measured, 'start');
  // A fresh engine has already started the first act: its welcome would read as this morning's
  // chat, so the jumped act starts with an empty one and its own messages arrive as new.
  const state = withRecap(
    startAct(chapter, { ...createEngine(chapter), transcript: [] }, index),
    chapter.acts[index]?.recap,
  );
  // The earlier acts count as played: their Manual entries are not new (no red dot).
  for (const act of chapter.acts.slice(0, index))
    for (const id of actManual(act)) markNoticeSeen(`manual:${id}`);
  const now = chapter.clock?.(state.initial);
  if (now === undefined) return;
  saveProgress(store, chapter.slug, state, [], now);
  try {
    store.setItem(jumpKey(chapter.slug), String(index));
  } catch {
    // Without the mark the act still starts; it just opens like a resumed one.
  }
}

/**
 * The act's recap first, before its own messages (D246): they were already computed for an empty
 * chat (a first line's jump variant), so the recap is put in front and every entry moves along.
 */
function withRecap<W, E extends EngineEvent>(
  state: EngineState<W, E>,
  recap: ChatMessage[] | undefined,
): EngineState<W, E> {
  if (!recap?.length) return state;
  const shift = recap.length;
  const entries = recap.map((m, i): TranscriptEntry => ({
    kind: 'message',
    seq: i + 1,
    from: m.from,
    text: m.text,
    ...(m.to ? { to: m.to } : {}),
  }));
  return {
    ...state,
    seq: state.seq + shift,
    transcript: [...entries, ...state.transcript.map((e) => ({ ...e, seq: e.seq + shift }))],
  };
}

const jumpKey = (slug: string) => `primer-dia.jumped.${slug}`;

/**
 * The act the user just jumped to, until the desktop has opened it once: its first messages play
 * as new ones and Primer Día says what the act assumes. Null when the course was resumed.
 */
export function jumpedTo(slug: string): number | null {
  try {
    const act = Number(storage()?.getItem(jumpKey(slug)) ?? NaN);
    return Number.isInteger(act) ? act : null;
  } catch {
    return null;
  }
}

export function clearJump(slug: string): void {
  try {
    storage()?.removeItem(jumpKey(slug));
  } catch {
    // Nothing to clear.
  }
}
