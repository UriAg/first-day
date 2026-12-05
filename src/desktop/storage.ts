/** The browser's localStorage, or null where it is missing or blocked (the game still runs). */
export const storage = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

const NOTICES_KEY = 'primer-dia.notices';

/** Primer Día notices shown once per browser ("the first time a follow stream starts"). */
export function noticeSeen(id: string): boolean {
  try {
    const seen = JSON.parse(storage()?.getItem(NOTICES_KEY) ?? '[]') as unknown;
    return Array.isArray(seen) && seen.includes(id);
  } catch {
    return false;
  }
}

export function markNoticeSeen(id: string): void {
  const store = storage();
  if (!store || noticeSeen(id)) return;
  try {
    const seen = JSON.parse(store.getItem(NOTICES_KEY) ?? '[]') as unknown;
    store.setItem(NOTICES_KEY, JSON.stringify([...(Array.isArray(seen) ? seen : []), id]));
  } catch {
    // Without storage the notice may show again; nothing else depends on it.
  }
}
