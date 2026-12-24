import { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { LineEditor, type Completer } from './lineEditor';
import { endsLine } from './output';

export interface TerminalRunResult {
  output: string;
  /**
   * The same output split in time, for commands that take seconds (`docker compose up -d`
   * draws its progress): each piece is written `delay` ms after the line ran. The prompt comes
   * back after the last one; until then the terminal only draws.
   */
  timed?: { text: string; delay: number }[];
  clear?: boolean;
  /** The shell ended: no new prompt (the window is closing). */
  close?: boolean;
  /** The line opened a file in the editor (`nano`). */
  edit?: EditTarget;
}

/** A file open in the terminal's editor. */
export interface EditTarget {
  path: string;
  /** As the user typed it. */
  name: string;
  content: string;
  writable: boolean;
  existed: boolean;
}

export interface TerminalProps {
  /** Current prompt text (changes with the directory). */
  prompt: () => string;
  /** Runs a line and returns the output (with '\n'). */
  run: (line: string, columns: number) => TerminalRunResult;
  /** Message shown when the terminal opens. */
  banner?: string;
  /** When the window comes to the front, the terminal takes keyboard focus. */
  focused?: boolean;
  /** True while a command keeps running (`logs -f`): only Ctrl+C is accepted. */
  busy?: () => boolean;
  /** Ctrl+C while busy. */
  onInterrupt?: () => void;
  /**
   * Output that arrives later, while busy. The callback gets the text and whether the command
   * ended on its own. Returns the unsubscribe function.
   */
  subscribe?: (write: (text: string, done: boolean) => void) => () => void;
  /** Tab completion for the line up to the cursor. */
  complete?: Completer;
  /**
   * The shell taking the lines (its history is its own): a key per shell, `/` for one opened
   * inside another (a container's), whose history starts empty and is gone when it ends.
   */
  historyScope?: () => string;
  /**
   * Ctrl+D on an empty line: the shell gets end of input. Returns what to print and whether
   * the terminal closes (the login shell ended).
   */
  onEof?: () => { output: string; close: boolean };
  /** The editor's Save: returns nano's error, if the file could not be written. */
  onSave?: (content: string) => string | undefined;
  /** The editor closed. */
  onCloseEditor?: () => void;
}

const toCrlf = (text: string) => text.replace(/\r?\n/g, '\r\n');

export function Terminal({
  prompt,
  run,
  banner,
  focused = true,
  busy,
  onInterrupt,
  subscribe,
  complete,
  onEof,
  historyScope,
  onSave,
  onCloseEditor,
}: TerminalProps) {
  const [edit, setEdit] = useState<EditTarget | null>(null);
  // Set while xterm lives: draws the prompt again when the editor closes.
  const resume = useRef<(() => void) | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Read once when xterm is created; the subscription lives as long as the terminal.
  const subscribeRef = useRef(subscribe);
  const termRef = useRef<XTerm | null>(null);
  // The functions change between renders; xterm is created once and always reads the latest.
  const handlers = useRef({ prompt, run, busy, onInterrupt, complete, onEof, historyScope });
  useEffect(() => {
    handlers.current = { prompt, run, busy, onInterrupt, complete, onEof, historyScope };
  }, [prompt, run, busy, onInterrupt, complete, onEof, historyScope]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new XTerm({
      cursorBlink: true,
      convertEol: false,
      fontFamily:
        '"Cascadia Mono", "JetBrains Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace',
      fontSize: 14,
      // At 1.0 the `_` falls below the cell with some Linux fonts (playtest 2026-12-19: API_TAG).
      lineHeight: 1.15,
      theme: { background: '#0f1419', foreground: '#d6dde6', cursor: '#7fd1b9' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    termRef.current = term;
    // Minimized, the window measures 0: fitting then would leave the terminal with 1 column.
    const refit = () => {
      if (container.clientWidth > 0 && container.clientHeight > 0) fit.fit();
    };
    refit();

    const editor = new LineEditor();
    editor.completer = (before) => handlers.current.complete?.(before) ?? null;
    // A command waiting for an answer (`[y/N]`) leaves its question unfinished on the line and no
    // prompt: the question is drawn as the prompt, so the answer is typed right after it.
    let question = '';
    const view = () => {
      const prompt = handlers.current.prompt();
      return { prompt: prompt === '' ? question : prompt, cols: term.cols };
    };
    if (banner) term.write(toCrlf(banner) + '\r\n');
    term.write(editor.render(view()));

    // A command whose output is still being drawn in time owns the terminal.
    let playing = false;
    const held: [text: string, done: boolean][] = [];
    const timers: ReturnType<typeof setTimeout>[] = [];
    const isBusy = () => playing || (handlers.current.busy?.() ?? false);
    // What is typed while a command runs waits for the prompt, as in a real terminal (playtest
    // 2026-12-23: `docker run` lost its first letters during a build).
    let ahead: string[] = [];
    const flush = () => {
      while (ahead.length > 0 && !isBusy()) handleChunk(ahead.shift() ?? '');
    };

    const handleChunk = (chunk: string) => {
      if (isBusy()) {
        // A running command (`logs -f`) owns the terminal: only Ctrl+C stops it. It also drops
        // what was typed ahead.
        if (chunk.includes('\x03')) {
          ahead = [];
          if (!playing) {
            handlers.current.onInterrupt?.();
            // An attached `docker compose up` still has to say what it stopped: its prompt comes
            // with the end of the output.
            term.write('^C\r\n' + (isBusy() ? '' : editor.render(view())));
          }
        } else ahead.push(chunk);
        return;
      }
      const scope = handlers.current.historyScope?.();
      if (scope !== undefined) editor.scope(scope, !scope.includes('/'));
      const current = view();
      for (const action of editor.handle(chunk, current)) {
        switch (action.type) {
          case 'render':
            term.write(action.text);
            break;
          case 'interrupt':
            term.write(action.text + editor.render(current));
            break;
          case 'clear':
            term.clear();
            term.write(action.text);
            break;
          case 'eof': {
            term.write(action.text);
            const result = handlers.current.onEof?.() ?? { output: '', close: false };
            if (result.output) term.write(toCrlf(result.output));
            if (!result.close) term.write(editor.render(view()));
            break;
          }
          case 'submit': {
            term.write(action.text);
            const result = handlers.current.run(action.line, term.cols);
            if (result.edit) {
              // The editor takes the window; the prompt comes back when it closes.
              setEdit(result.edit);
              break;
            }
            if (result.clear) {
              term.clear();
              term.write('\x1b[H\x1b[2J');
            }
            const finish = (output: string) => {
              question = '';
              if (output) {
                const out = toCrlf(output);
                if (!endsLine(out) && handlers.current.prompt() === '') {
                  question = out.slice(out.lastIndexOf('\n') + 1);
                  term.write(out.slice(0, out.length - question.length));
                } else term.write(endsLine(out) ? out : out + '\r\n');
              }
              if (!isBusy() && !result.close) term.write(editor.render(view()));
            };
            const timed = result.timed ?? [];
            if (timed.some((piece) => piece.delay > 0)) {
              playing = true;
              timed.forEach((piece, i) => {
                const last = i === timed.length - 1;
                timers.push(
                  setTimeout(() => {
                    if (!last) {
                      term.write(toCrlf(piece.text));
                      return;
                    }
                    playing = false;
                    finish(piece.text);
                    for (const [text, done] of held.splice(0)) follow(text, done);
                    flush();
                  }, piece.delay),
                );
              });
            } else finish(result.output);
            break;
          }
        }
      }
    };

    resume.current = () => {
      term.write(editor.render(view()));
      term.focus();
    };

    const follow = (text: string, done: boolean) => {
      if (text) term.write(toCrlf(text));
      if (done) {
        term.write(editor.render(view()));
        flush();
      }
    };
    const unsubscribe = subscribeRef.current?.((text, done) => {
      // Still drawing the command's own output (Compose's live view): what follows waits.
      if (playing) held.push([text, done]);
      else follow(text, done);
    });

    // A paste can bring several lines and a `cd` changes the prompt: each line is processed
    // separately so the next one is drawn with the new prompt.
    const disposable = term.onData((data) => {
      for (const chunk of data.match(/[^\r\n]*(\r\n|\r|\n)|[^\r\n]+$/g) ?? []) handleChunk(chunk);
    });

    const resize = new ResizeObserver(refit);
    resize.observe(container);

    return () => {
      for (const timer of timers) clearTimeout(timer);
      unsubscribe?.();
      resize.disconnect();
      disposable.dispose();
      termRef.current = null;
      term.dispose();
    };
  }, [banner]);

  useEffect(() => {
    if (focused && !edit) termRef.current?.focus();
  }, [focused, edit]);

  return (
    <div className="console-wrap">
      {/* Inert under the editor: nothing can type into the shell behind it. */}
      <div className="console" ref={containerRef} aria-label="Terminal" inert={edit !== null} />
      {edit && (
        <NanoEditor
          key={edit.path}
          target={edit}
          focused={focused}
          onSave={(content) => onSave?.(content)}
          onClose={() => {
            onCloseEditor?.();
            setEdit(null);
            resume.current?.();
          }}
        />
      )}
    </div>
  );
}

/**
 * The terminal's editor, drawn like nano 7.2 (Ubuntu 24.04): title bar, the text, a status line
 * and the shortcuts. Ctrl+O or Ctrl+S saves, Ctrl+X exits (asking first if something changed).
 */
function NanoEditor({
  target,
  focused,
  onSave,
  onClose,
}: {
  target: EditTarget;
  focused: boolean;
  onSave: (content: string) => string | undefined;
  onClose: () => void;
}) {
  const [text, setText] = useState(target.content);
  const [saved, setSaved] = useState(target.content);
  const [status, setStatus] = useState(
    target.writable
      ? target.existed
        ? `[ Read ${lines(lineCount(target.content))} ]`
        : '[ New File ]'
      : `[ File '${target.name}' is unwritable ]`,
  );
  const [failed, setFailed] = useState(!target.writable);
  const [asking, setAsking] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (focused) area.current?.focus();
  }, [focused]);
  const name = target.path.split('/').pop() ?? target.path;

  const save = (): boolean => {
    const error = onSave(text);
    if (error !== undefined) {
      setStatus(`[ Error writing ${target.name}: ${error.replace(/^.*: /, '')} ]`);
      setFailed(true);
      return false;
    }
    setSaved(text);
    setFailed(false);
    // What nano wrote: the text plus the final newline it adds.
    setStatus(
      `[ Wrote ${lines(lineCount(text === '' || text.endsWith('\n') ? text : `${text}\n`))} ]`,
    );
    return true;
  };
  const exit = () => {
    if (text === saved) onClose();
    else setAsking(true);
  };

  return (
    <div
      className="nano"
      role="dialog"
      aria-label={`Editor: ${target.path}`}
      // A click on its bars keeps the keyboard in the text.
      onClick={() => area.current?.focus()}
      onKeyDown={(e) => {
        const key = e.key.toLowerCase();
        if (asking) {
          if (key === 'y' || key === 's') {
            e.preventDefault();
            if (save()) onClose();
            setAsking(false);
          } else if (key === 'n') {
            e.preventDefault();
            onClose();
          } else if (key === 'escape' || (e.ctrlKey && key === 'c')) {
            e.preventDefault();
            setAsking(false);
            setStatus('[ Cancelled ]');
          }
          // The question takes the keyboard: nothing goes to the text.
          else e.preventDefault();
          return;
        }
        if (e.ctrlKey && (key === 'o' || key === 's')) {
          e.preventDefault();
          save();
        } else if (e.ctrlKey && key === 'x') {
          e.preventDefault();
          exit();
        }
      }}
    >
      <div className="nano__title">
        <span>GNU nano 7.2</span>
        <span>{name}</span>
        <span>{text === saved ? '' : 'Modified'}</span>
      </div>
      <textarea
        ref={area}
        className="nano__text"
        value={text}
        spellCheck={false}
        aria-label={target.path}
        onChange={(e) => setText(e.target.value)}
      />
      <div
        className={failed && !asking ? 'nano__status nano__status--error' : 'nano__status'}
        role="status"
      >
        {asking ? 'Save modified buffer?  Y Yes   N No   ^C Cancel' : status}
      </div>
      <div className="nano__keys">
        <button type="button" title="Guardar (Ctrl+O o Ctrl+S)" onClick={() => save()}>
          <kbd>^O</kbd> Write Out
        </button>
        <button type="button" title="Salir (Ctrl+X)" onClick={exit}>
          <kbd>^X</kbd> Exit
        </button>
      </div>
    </div>
  );
}

const lines = (n: number): string => `${n} ${n === 1 ? 'line' : 'lines'}`;

const lineCount = (text: string): number =>
  text === '' ? 0 : text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
