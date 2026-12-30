/**
 * The time each chat message arrived ("09:05"), by transcript seq, in localStorage. The engine's
 * transcript has no clock, so without this a reload would show every earlier message at the
 * resume time.
 */
import { storage } from './storage';

const key = (slug: string) => `primer-dia.chat-times.${slug}`;

export type ChatTimes = Record<number, string>;

export function loadChatTimes(slug: string): ChatTimes {
  try {
    const raw = storage()?.getItem(key(slug));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed !== null && typeof parsed === 'object' ? (parsed as ChatTimes) : {};
  } catch {
    return {};
  }
}

export function saveChatTimes(slug: string, times: ChatTimes): void {
  try {
    storage()?.setItem(key(slug), JSON.stringify(times));
  } catch {
    // Full or blocked storage: a reload shows the resume time.
  }
}

/** Forgets the course's message and edit times: a new run of the course numbers its messages again. */
export function forgetTimes(slug: string): void {
  try {
    storage()?.removeItem(key(slug));
    storage()?.removeItem(effectsKey(slug));
    storage()?.removeItem(readKey(slug));
  } catch {
    // Nothing to forget.
  }
}

const effectsKey = (slug: string) => `primer-dia.effect-times.${slug}`;

/** When each world effect of the transcript happened (simulated ms), by seq: the Wiki's edits. */
export type EffectTimes = Record<number, number>;

export function loadEffectTimes(slug: string): EffectTimes {
  try {
    const raw = storage()?.getItem(effectsKey(slug));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed !== null && typeof parsed === 'object' ? (parsed as EffectTimes) : {};
  } catch {
    return {};
  }
}

export function saveEffectTimes(slug: string, times: EffectTimes): void {
  try {
    storage()?.setItem(effectsKey(slug), JSON.stringify(times));
  } catch {
    // Full or blocked storage: a reload dates the edits at the resume time.
  }
}

const readKey = (slug: string) => `primer-dia.chat-read.${slug}`;

/** Per conversation, the seq of the last message that the player had in front. */
export type ChatReads = Record<string, number>;

/** Null when nobody kept it: a save from before. */
export function loadChatReads(slug: string): ChatReads | null {
  try {
    const raw = storage()?.getItem(readKey(slug));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed !== null && typeof parsed === 'object' ? (parsed as ChatReads) : null;
  } catch {
    return null;
  }
}

export function saveChatReads(slug: string, reads: ChatReads): void {
  try {
    storage()?.setItem(readKey(slug), JSON.stringify(reads));
  } catch {
    // A reload takes everything as read.
  }
}
