/**
 * The Manual (Primer Día, outside the story): read from the script, its source of truth
 * (chapters/docker/script.md, "Manual entries"), so the text never drifts from it.
 *
 * Each entry is a heading `#### \`id\` — "Title" _(where)_` followed by a quoted block.
 */
import script from '../../../chapters/docker/script.md?raw';

export interface ManualEntry {
  id: string;
  title: string;
  /** The act whose mission unlocks it: 0 for the Prologue, 1 for M1.x, and so on. */
  act: number;
  /** Markdown. */
  body: string;
}

const HEADING = /^#### `([a-z0-9-]+)` — "(.+?)"(?:\s+_\((.+?)\)_)?/;

/** `_(Prologue, …)_` → 0, `_(M2.3)_` → 2, `_(Act 4's close)_` → 4. */
function actOf(where: string | undefined): number {
  const mission = /\bM(\d+)\./.exec(where ?? '') ?? /\bAct (\d+)\b/.exec(where ?? '');
  return mission ? Number(mission[1]) : 0;
}

export function parseManual(source: string): ManualEntry[] {
  const entries: ManualEntry[] = [];
  let current: { id: string; title: string; act: number; lines: string[] } | null = null;
  const flush = () => {
    if (current) {
      const { id, title, act, lines } = current;
      entries.push({ id, title, act, body: lines.join('\n').trim() });
    }
    current = null;
  };
  for (const line of source.split('\n')) {
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      current = {
        id: heading[1] ?? '',
        title: heading[2] ?? '',
        act: actOf(heading[3]),
        lines: [],
      };
    } else if (line.startsWith('#')) {
      flush();
    } else if (current && line.startsWith('>')) {
      current.lines.push(line.replace(/^>\s?/, ''));
    }
  }
  flush();
  return entries;
}

export const MANUAL: ManualEntry[] = parseManual(script);

/**
 * An entry whose last paragraph waits for a later one: `compose-up`'s names the editor, which the
 * course uses from M3.4 on (script, after the entry), that is, once M3.3's entry is unlocked.
 */
const LAST_PARAGRAPH_AFTER: Record<string, string> = { 'compose-up': 'docker-update' };

/** An entry as the Manual shows it, with the entries unlocked so far (missing: the whole text). */
export function manualEntry(id: string, unlocked?: readonly string[]): ManualEntry | undefined {
  const entry = MANUAL.find((e) => e.id === id);
  const after = LAST_PARAGRAPH_AFTER[id];
  if (!entry || !after || !unlocked || unlocked.includes(after)) return entry;
  return { ...entry, body: entry.body.slice(0, entry.body.lastIndexOf('\n\n')) };
}
