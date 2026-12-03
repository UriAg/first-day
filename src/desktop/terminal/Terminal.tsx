import { useEffect, useRef } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { LineEditor } from './lineEditor';

export interface TerminalRunResult {
  output: string;
  clear?: boolean;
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
}

const toCrlf = (text: string) => text.replace(/\r?\n/g, '\r\n');

export function Terminal({ prompt, run, banner, focused = true }: TerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<XTerm | null>(null);
  // The functions change between renders; xterm is created once and always reads the latest.
  const handlers = useRef({ prompt, run });
  useEffect(() => {
    handlers.current = { prompt, run };
  }, [prompt, run]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const term = new XTerm({
      cursorBlink: true,
      convertEol: false,
      fontFamily: '"Cascadia Mono", "JetBrains Mono", Menlo, Consolas, monospace',
      fontSize: 14,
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
    const view = () => ({ prompt: handlers.current.prompt(), cols: term.cols });
    if (banner) term.write(toCrlf(banner) + '\r\n');
    term.write(editor.render(view()));

    const handleChunk = (chunk: string) => {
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
          case 'submit': {
            term.write(action.text);
            const result = handlers.current.run(action.line, term.cols);
            if (result.clear) {
              term.clear();
              term.write('\x1b[H\x1b[2J');
            }
            if (result.output) {
              const out = toCrlf(result.output);
              term.write(out.endsWith('\r\n') ? out : out + '\r\n');
            }
            term.write(editor.render(view()));
            break;
          }
        }
      }
    };

    // A paste can bring several lines and a `cd` changes the prompt: each line is processed
    // separately so the next one is drawn with the new prompt.
    const disposable = term.onData((data) => {
      for (const chunk of data.match(/[^\r\n]*(\r\n|\r|\n)|[^\r\n]+$/g) ?? []) handleChunk(chunk);
    });

    const resize = new ResizeObserver(refit);
    resize.observe(container);

    return () => {
      resize.disconnect();
      disposable.dispose();
      termRef.current = null;
      term.dispose();
    };
  }, [banner]);

  useEffect(() => {
    if (focused) termRef.current?.focus();
  }, [focused]);

  return <div className="console" ref={containerRef} aria-label="Terminal" />;
}
