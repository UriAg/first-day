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
