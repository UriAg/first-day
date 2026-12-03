/**
 * Editor de línea de la terminal: interpreta las teclas que manda xterm (onData)
 * y mantiene el buffer, el cursor y el historial. Es lógica pura y testeable;
 * el componente Terminal solo escribe en xterm el texto de cada acción.
 */

/** Lo que el editor necesita saber de la terminal para dibujar la línea. */
export interface EditorView {
  prompt: string;
  /** Ancho de la terminal en columnas. */
  cols: number;
}

/**
 * Cada acción trae en `text` la secuencia ANSI a escribir, calculada en el momento en que
 * ocurrió. Así un pegado con varias líneas se dibuja bien aunque se procese de una vez.
 */
export type EditorAction =
  | { type: 'render'; text: string }
  | { type: 'submit'; line: string; text: string }
  | { type: 'interrupt'; line: string; text: string }
  | { type: 'clear'; text: string };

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
  private draft = '';
  /** Fila (relativa al inicio del prompt) donde quedó el cursor en el último dibujo. */
  private renderedRow = 0;
  /** Última fila que ocupa la línea dibujada. */
  private renderedEnd = 0;

  /** Procesa los datos de una tecla o de un pegado y devuelve las acciones resultantes. */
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
          i += 1; // secuencia desconocida: se ignora el ESC
        }
        continue;
      }
      const ch = data[i] as string;
      i += 1;
      switch (ch) {
        case '\r':
        case '\n': {
          // \r\n de un pegado cuenta como un solo Enter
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
        case '\t':
          break; // autocompletado: pendiente (deseable, no obligatorio en el MVP)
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
   * Secuencia ANSI para redibujar la línea actual con su prompt, contemplando que una
   * línea larga ocupa varias filas de la terminal. También sirve para escribir el prompt
   * de una línea nueva. Supone caracteres de ancho 1 y un prompt sin secuencias de escape.
   */
  render({ prompt, cols }: EditorView): string {
    const width = Math.max(1, cols);
    let out = this.renderedRow > 0 ? `${ESC}[${this.renderedRow}A` : '';
    out += `\r${ESC}[J${prompt}${this.buffer}`;

    const target = prompt.length + this.cursor;
    const targetRow = Math.floor(target / width);
    let row = endRow(prompt.length + this.buffer.length, width);
    if (targetRow > row) {
      // La línea llenó justo la última fila: hay que bajar a mano para dejar el cursor.
      out += '\r\n';
      row = targetRow;
    }
    this.renderedEnd = row;
    if (row > targetRow) out += `${ESC}[${row - targetRow}A`;
    out += `${ESC}[${(target % width) + 1}G`;

    this.renderedRow = targetRow;
    return out;
  }

  private renderAction(view: EditorView): EditorAction {
    return { type: 'render', text: this.render(view) };
  }

  /** Baja el cursor hasta la última fila de la línea, para que lo que sigue no la pise. */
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

  /** Línea nueva: el cursor queda al principio de una fila vacía. */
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

/** Fila en la que queda el cursor después de escribir `length` caracteres desde la columna 0. */
function endRow(length: number, width: number): number {
  // Si el texto llena justo la fila, la terminal queda en "wrap pendiente" sobre esa misma fila.
  return length > 0 && length % width === 0 ? length / width - 1 : Math.floor(length / width);
}
