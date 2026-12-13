/**
 * Terminal line editor: interprets the keys xterm sends (onData) and keeps the buffer,
 * the cursor and the history. It is pure, testable logic; the Terminal component only
 * writes each action's text to xterm.
 */

/** What the editor needs to know about the terminal to draw the line. */
export interface EditorView {
  prompt: string;
  /** Terminal width in columns. */
  cols: number;
}

/**
 * Each action carries in `text` the ANSI sequence to write, computed at the moment it
 * happened. That way a multi-line paste draws correctly even when processed at once.
 */
export type EditorAction =
  | { type: 'render'; text: string }
  | { type: 'submit'; line: string; text: string }
  | { type: 'interrupt'; line: string; text: string }
  | { type: 'clear'; text: string }
  /** Ctrl+D on an empty line: end of input. The shell exits (and the terminal closes on the host). */
  | { type: 'eof'; text: string };

/** What Tab completion returns for the word at the cursor. */
export interface CompletionResult {
  /** Replacement for the word: the common prefix of the candidates. */
  word: string;
  /** Single candidate: a space is added after it. */
  unique: boolean;
  candidates: string[];
}

export type Completer = (before: string) => CompletionResult | null;

const ESC = '\x1b';

const KEYS: Record<string, string> = {
  '\x1b[A': 'up',
  '\x1b[B': 'down',
  '\x1b[C': 'right',
  '\x1b[D': 'left',
  '\x1b[H': 'home',
  '\x1bOH': 'home',
  '\x1b[1~': 'home',
  '\x1b[F': 'end',
  '\x1bOF': 'end',
  '\x1b[4~': 'end',
  '\x1b[3~': 'delete',
};
const ESCAPES = Object.keys(KEYS).sort((a, b) => b.length - a.length);

const DEFAULT_VIEW: EditorView = { prompt: '', cols: 80 };

export class LineEditor {
  buffer = '';
  cursor = 0;
  private history: string[] = [];
  private historyIndex = 0;
  /** The open shells, outermost first, each with its history (see {@link scope}). */
  private scopes: { key: string; history: string[] }[] = [{ key: '', history: this.history }];
  /** Histories of shells that keep one between sessions (a server's login shell). */
  private kept = new Map<string, string[]>();
  private draft = '';
  /** Row (relative to the prompt start) where the cursor was left in the last render. */
  private renderedRow = 0;
  /** Last row taken by the rendered line. */
  private renderedEnd = 0;
  /** The previous key was a Tab that could not complete further: a second one lists. */
  private lastWasTab = false;
  /** Tab completion, provided by whoever knows the shell. Without one, Tab does nothing. */
  completer: Completer | null = null;

  /**
   * The shell that takes the lines now. A deeper one starts with its own history (a container's
   * shell starts empty; a login shell gets back the one it had); leaving it brings back the
   * history of the shell it was opened from.
   */
  scope(key: string, keepsHistory = false): void {
    const current = this.scopes[this.scopes.length - 1];
    if (!current || current.key === key) return;
    const below = this.scopes.findIndex((s) => s.key === key);
    if (below !== -1) this.scopes.length = below + 1;
    else {
      const history = keepsHistory ? (this.kept.get(key) ?? []) : [];
      if (keepsHistory) this.kept.set(key, history);
      // Opened from the first one (no key yet): it is that shell, not a new one.
      if (current.key === '' && this.scopes.length === 1) {
        this.scopes[0] = { key, history: current.history };
        if (keepsHistory) this.kept.set(key, current.history);
      } else this.scopes.push({ key, history });
    }
    this.history = this.scopes[this.scopes.length - 1]?.history ?? [];
    this.historyIndex = this.history.length;
    this.draft = '';
  }

  /** Processes the data of a key press or a paste and returns the resulting actions. */
  handle(data: string, view: EditorView = DEFAULT_VIEW): EditorAction[] {
    const actions: EditorAction[] = [];
    let i = 0;
    while (i < data.length) {
      if (data[i] === ESC) {
        const seq = ESCAPES.find((s) => data.startsWith(s, i));
        if (seq) {
          this.special(KEYS[seq] as string);
          actions.push(this.renderAction(view));
          i += seq.length;
        } else {
          i += 1; // unknown sequence: the ESC is ignored
        }
        continue;
      }
      const ch = data[i] as string;
      i += 1;
      const afterTab = this.lastWasTab;
      this.lastWasTab = false;
      switch (ch) {
        case '\r':
        case '\n': {
          // \r\n from a paste counts as a single Enter
          if (ch === '\r' && data[i] === '\n') i += 1;
          const text = this.leaveLine() + '\r\n';
          actions.push({ type: 'submit', line: this.submit(), text });
          break;
        }
        case '\x7f':
        case '\b':
          if (this.cursor > 0) {
            this.buffer = this.buffer.slice(0, this.cursor - 1) + this.buffer.slice(this.cursor);
            this.cursor -= 1;
          }
          actions.push(this.renderAction(view));
          break;
        case '\x03': {
          const line = this.buffer;
          const text = this.leaveLine() + '^C\r\n';
          this.reset();
          actions.push({ type: 'interrupt', line, text });
          break;
        }
        case '\x0c':
          this.renderedRow = 0;
          actions.push({ type: 'clear', text: `${ESC}[H${ESC}[2J` + this.render(view) });
          break;
        case '\x01':
          this.cursor = 0;
          actions.push(this.renderAction(view));
          break;
        case '\x05':
          this.cursor = this.buffer.length;
          actions.push(this.renderAction(view));
          break;
        case '\x15':
          this.buffer = this.buffer.slice(this.cursor);
          this.cursor = 0;
          actions.push(this.renderAction(view));
          break;
        case '\t': {
          const action = this.completeWord(view, afterTab);
          if (action) actions.push(action);
          break;
        }
        case '\x04':
          // Like bash: on an empty line it is end of input; otherwise it deletes the next character.
          if (this.buffer === '') {
            const text = this.leaveLine() + '\r\n';
            this.reset();
            actions.push({ type: 'eof', text });
          } else {
            this.buffer = this.buffer.slice(0, this.cursor) + this.buffer.slice(this.cursor + 1);
            actions.push(this.renderAction(view));
          }
          break;
        default:
          if (ch >= ' ') {
            this.buffer = this.buffer.slice(0, this.cursor) + ch + this.buffer.slice(this.cursor);
            this.cursor += 1;
            actions.push(this.renderAction(view));
          }
      }
    }
    return actions;
  }

  /**
   * ANSI sequence that redraws the current line with its prompt, taking into account that a
   * long line spans several terminal rows. It also writes the prompt of a new line.
   * Assumes width-1 characters and a prompt without escape sequences.
   */
  render({ prompt, cols }: EditorView): string {
    const width = Math.max(1, cols);
    let out = this.renderedRow > 0 ? `${ESC}[${this.renderedRow}A` : '';
    out += `\r${ESC}[J${prompt}${this.buffer}`;

    const target = prompt.length + this.cursor;
    const targetRow = Math.floor(target / width);
    let row = endRow(prompt.length + this.buffer.length, width);
    if (targetRow > row) {
      // The line exactly filled the last row: move down by hand to place the cursor.
      out += '\r\n';
      row = targetRow;
    }
    this.renderedEnd = row;
    if (row > targetRow) out += `${ESC}[${row - targetRow}A`;
    out += `${ESC}[${(target % width) + 1}G`;

    this.renderedRow = targetRow;
    return out;
  }

  /**
   * Tab: completes the word at the cursor up to the common prefix of the candidates. If it
   * cannot advance, a second Tab lists them below and redraws the line, like bash.
   */
  private completeWord(view: EditorView, afterTab: boolean): EditorAction | null {
    const before = this.buffer.slice(0, this.cursor);
    const result = this.completer?.(before);
    if (!result) return null;
    const start = before.length - (/\S*$/.exec(before)?.[0].length ?? 0);
    const current = before.slice(start);
    const after = this.buffer.slice(this.cursor);
    const insert = result.word + (result.unique && !after.startsWith(' ') ? ' ' : '');
    if (insert !== current && insert.length >= current.length) {
      this.buffer = before.slice(0, start) + insert + after;
      this.cursor = start + insert.length;
      return this.renderAction(view);
    }
    if (result.candidates.length < 2) return null;
    if (!afterTab) {
      this.lastWasTab = true;
      return null;
    }
    this.lastWasTab = true;
    const names = result.candidates.map((c) => c.slice(c.lastIndexOf('/', c.length - 2) + 1));
    let text = this.leaveLine() + '\r\n' + columns(names, view.cols).replace(/\n/g, '\r\n');
    this.renderedRow = 0;
    this.renderedEnd = 0;
    text += this.render(view);
    return { type: 'render', text };
  }

  private renderAction(view: EditorView): EditorAction {
    return { type: 'render', text: this.render(view) };
  }

  /** Moves the cursor down to the last row of the line, so what follows does not overwrite it. */
  private leaveLine(): string {
    const down = this.renderedEnd - this.renderedRow;
    return down > 0 ? `${ESC}[${down}B` : '';
  }

  private special(key: string) {
    switch (key) {
      case 'left':
        this.cursor = Math.max(0, this.cursor - 1);
        break;
      case 'right':
        this.cursor = Math.min(this.buffer.length, this.cursor + 1);
        break;
      case 'home':
        this.cursor = 0;
        break;
      case 'end':
        this.cursor = this.buffer.length;
        break;
      case 'delete':
        this.buffer = this.buffer.slice(0, this.cursor) + this.buffer.slice(this.cursor + 1);
        break;
      case 'up':
        if (this.historyIndex > 0) {
          if (this.historyIndex === this.history.length) this.draft = this.buffer;
          this.historyIndex -= 1;
          this.setBuffer(this.history[this.historyIndex] ?? '');
        }
        break;
      case 'down':
        if (this.historyIndex < this.history.length) {
          this.historyIndex += 1;
          this.setBuffer(
            this.historyIndex === this.history.length
              ? this.draft
              : (this.history[this.historyIndex] ?? ''),
          );
        }
        break;
    }
  }

  private submit(): string {
    const line = this.buffer;
    if (line.trim() !== '' && this.history[this.history.length - 1] !== line) {
      this.history.push(line);
    }
    this.reset();
    return line;
  }

  /** New line: the cursor ends at the start of an empty row. */
  private reset() {
    this.buffer = '';
    this.cursor = 0;
    this.renderedRow = 0;
    this.renderedEnd = 0;
    this.draft = '';
    this.historyIndex = this.history.length;
  }

  private setBuffer(value: string) {
    this.buffer = value;
    this.cursor = value.length;
  }
}

/** Lays names out in columns like bash's completion list (column-major, two spaces apart). */
export function columns(names: string[], cols: number): string {
  const width = Math.max(...names.map((n) => n.length)) + 2;
  const perRow = Math.max(1, Math.floor(cols / width));
  const rows = Math.ceil(names.length / perRow);
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const row: string[] = [];
    for (let c = 0; c < perRow; c++) {
      const name = names[c * rows + r];
      if (name !== undefined) row.push(name.padEnd(width));
    }
    lines.push(row.join('').trimEnd());
  }
  return lines.join('\n') + '\n';
}

/** Row where the cursor ends after writing `length` characters from column 0. */
function endRow(length: number, width: number): number {
  // If the text exactly fills the row, the terminal stays in "pending wrap" on that same row.
  return length > 0 && length % width === 0 ? length / width - 1 : Math.floor(length / width);
}
