import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { javascript } from '@codemirror/lang-javascript';
import {
  bracketMatching,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from '@codemirror/language';
import { lintGutter, lintKeymap, setDiagnostics, type Diagnostic } from '@codemirror/lint';
import {
  highlightSelectionMatches,
  openSearchPanel,
  search,
  searchKeymap,
} from '@codemirror/search';
import { Annotation, EditorState, type StateEffect, type Text } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  tooltips,
} from '@codemirror/view';
import { codeHighlighter } from './highlight';
import type { Problem } from './types';

/** Marks a change that came from outside the editor: it must not be told back as an edit. */
const fromOutside = Annotation.define<boolean>();

const PHRASES = {
  Find: 'Buscar en este archivo',
  Replace: 'Reemplazar por',
  next: 'siguiente',
  previous: 'anterior',
  all: 'todas',
  'match case': 'mayúsculas',
  'by word': 'palabra entera',
  regexp: 'expresión regular',
  replace: 'reemplazar',
  'replace all': 'reemplazar todas',
  close: 'cerrar',
  'current match': 'coincidencia actual',
  'on line': 'en la línea',
  'replaced match on line $': 'reemplazada en la línea $',
  'replaced $ matches': '$ reemplazadas',
  'Go to line': 'Ir a la línea',
  go: 'ir',
  Diagnostics: 'Problemas',
  'No diagnostics': 'Sin problemas',
};

export interface Range {
  line: number;
  column?: number;
  endColumn?: number;
}

/**
 * The files open in the editor. Each one keeps its own state (undo, cursor, scroll) while another
 * is on screen, which is why this lives outside React: only the visible one has a view.
 */
export class EditorSession {
  private view: EditorView | null = null;
  private path: string | null = null;
  private readonly states = new Map<string, EditorState>();
  private readonly scrolls = new Map<string, StateEffect<unknown>>();
  /** Edits already told, waiting to come back as the file's text. */
  private told: string[] = [];
  private onEdit: (path: string, text: string) => void = () => undefined;

  listen(onEdit: (path: string, text: string) => void) {
    this.onEdit = onEdit;
  }

  mount(parent: HTMLElement) {
    this.view = new EditorView({ parent });
  }

  /** The states stay: mounting and opening again goes on where it was. */
  unmount() {
    this.stash();
    this.view?.destroy();
    this.view = null;
    this.path = null;
  }

  /** Shows a file with this text. For the visible one, it only takes what changed outside. */
  open(path: string, text: string, readOnly = false) {
    const { view } = this;
    if (!view) return;
    if (path !== this.path) {
      this.stash();
      this.path = path;
      this.told = [];
      view.setState(this.states.get(path) ?? this.createState(text, readOnly));
      const scroll = this.scrolls.get(path);
      if (scroll) view.dispatch({ effects: scroll });
    }
    // An old edit coming back while newer ones are on their way: the editor is ahead, not wrong.
    const echo = this.told.indexOf(text);
    this.told = echo < 0 ? [] : this.told.slice(echo + 1);
    if (echo >= 0) return;
    const change = changeBetween(view.state.doc.toString(), text);
    if (!change) return;
    view.dispatch({ changes: change, annotations: fromOutside.of(true) });
    // Its lines are other ones: being far to the right of the old ones hides their start.
    view.scrollDOM.scrollLeft = 0;
  }

  rename(from: string, to: string) {
    if (this.path === from) {
      this.stash();
      this.path = to;
    }
    const state = this.states.get(from);
    if (state) this.states.set(to, state);
    this.states.delete(from);
  }

  /** A deleted file: if the name comes back, it starts from nothing. */
  forget(path: string) {
    this.states.delete(path);
    this.scrolls.delete(path);
    if (this.path === path) this.path = null;
  }

  mark(problems: readonly Problem[]) {
    if (!this.view) return;
    const { doc } = this.view.state;
    this.view.dispatch(
      setDiagnostics(
        this.view.state,
        problems.map((p) => toDiagnostic(doc, p)),
      ),
    );
  }

  reveal({ line, column = 1, endColumn }: Range) {
    const { view } = this;
    if (!view) return;
    const { doc } = view.state;
    const anchor = offsetOf(doc, line, column);
    const head = endColumn === undefined ? anchor : offsetOf(doc, line, endColumn);
    view.dispatch({
      selection: { anchor, head },
      effects: EditorView.scrollIntoView(anchor, { y: 'center' }),
    });
    view.focus();
  }

  focus() {
    this.view?.focus();
  }

  /** After being hidden: its size was unknown while it was. */
  measure() {
    this.view?.requestMeasure();
  }

  find() {
    if (!this.view) return;
    this.view.focus();
    openSearchPanel(this.view);
  }

  /** What is selected, if it fits in one line: the start of a search. */
  selectedText(): string {
    if (!this.view) return '';
    const { state } = this.view;
    const text = state.sliceDoc(state.selection.main.from, state.selection.main.to);
    return text.includes('\n') ? '' : text;
  }

  private stash() {
    if (!this.view || this.path === null) return;
    this.states.set(this.path, this.view.state);
    this.scrolls.set(this.path, this.view.scrollSnapshot());
  }

  private createState(doc: string, readOnly: boolean) {
    return EditorState.create({
      doc,
      extensions: [
        EditorState.readOnly.of(readOnly),
        lineNumbers(),
        lintGutter(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSelectionMatches(),
        history(),
        drawSelection(),
        indentOnInput(),
        indentUnit.of('  '),
        EditorState.tabSize.of(2),
        // Beside the browser there is no room for the longest lines of the project.
        EditorView.lineWrapping,
        bracketMatching(),
        closeBrackets(),
        search({ top: true }),
        // The message of an error stays over the code, not over the buttons.
        tooltips({ tooltipSpace: (view) => view.scrollDOM.getBoundingClientRect() }),
        javascript({ typescript: true }),
        syntaxHighlighting(codeHighlighter),
        EditorState.phrases.of(PHRASES),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...lintKeymap,
          indentWithTab,
        ]),
        EditorView.theme({}, { dark: true }),
        EditorView.contentAttributes.of(() => ({
          'aria-label': `Código de ${this.path ?? ''}. Para salir con el teclado: Escape y después Tab.`,
        })),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged || this.path === null) return;
          if (update.transactions.some((tr) => tr.annotation(fromOutside))) return;
          const text = update.state.doc.toString();
          this.told.push(text);
          this.onEdit(this.path, text);
        }),
      ],
    });
  }
}

/** The smallest replacement that turns a text into another, so the cursor stays where it was. */
export function changeBetween(before: string, after: string) {
  if (before === after) return null;
  let from = 0;
  while (from < before.length && before[from] === after[from]) from++;
  let to = before.length;
  let end = after.length;
  while (to > from && end > from && before[to - 1] === after[end - 1]) {
    to--;
    end--;
  }
  return { from, to, insert: after.slice(from, end) };
}

/** The compiler may talk about a text that is one edit old: any place is brought inside. */
function offsetOf(doc: Text, line: number, column: number): number {
  const { from, to } = doc.line(Math.min(Math.max(line, 1), doc.lines));
  return Math.min(from + Math.max(column, 1) - 1, to);
}

function toDiagnostic(doc: Text, problem: Problem): Diagnostic {
  const from = offsetOf(doc, problem.line, problem.column);
  const to = Math.max(from, offsetOf(doc, problem.endLine, problem.endColumn));
  return {
    from,
    to,
    severity: 'error',
    message: problem.message,
    renderMessage() {
      const box = document.createElement('div');
      const message = box.appendChild(document.createElement('div'));
      message.className = 'project-hint__message';
      message.lang = 'en';
      message.textContent = problem.message;
      if (problem.explanation) {
        const explanation = box.appendChild(document.createElement('div'));
        explanation.className = 'project-hint__explanation';
        explanation.textContent = problem.explanation;
      }
      return box;
    },
  };
}
