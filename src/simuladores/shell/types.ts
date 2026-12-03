/**
 * Tipos públicos del shell simulado. Ver docs/arquitectura/diseno-tecnico.md §2.5.
 */

/**
 * Metadatos de un nodo. Todos son opcionales; si faltan, se usan los valores por defecto:
 * - `mode`: permisos en octal (`'644'` para archivos, `'755'` para directorios). Acepta 4 dígitos
 *   (`'1777'`) para setuid, setgid y sticky.
 * - `owner` y `group`: `'root'`.
 * - `mtime`: milisegundos desde epoch (UTC). Por defecto, `DEFAULT_MTIME`.
 */
export interface NodeMeta {
  mode?: string;
  owner?: string;
  group?: string;
  mtime?: number;
}

export interface FileNode extends NodeMeta {
  kind: 'file';
  content: string;
}

export interface DirNode extends NodeMeta {
  kind: 'dir';
  children: Record<string, FsNode>;
}

export type FsNode = FileNode | DirNode;

export interface VirtualFS {
  root: DirNode;
}

export interface ShellState {
  user: string;
  host: string;
  home: string;
  /** Ruta absoluta y normalizada. */
  cwd: string;
  fs: VirtualFS;
  /** Líneas ejecutadas, tal como se escribieron (sin las que son solo espacios). */
  history: string[];
  /** Variables de entorno. `PWD` y `OLDPWD` las mantiene `cd`; `COLUMNS` define el ancho de `ls`. */
  env: Record<string, string>;
}

/** Un fragmento de salida, en el orden en que se produjo. */
export interface OutputChunk {
  stream: 'stdout' | 'stderr';
  text: string;
}

export interface ShellResult {
  state: ShellState;
  /** Texto con '\n'; la UI convierte a '\r\n'. */
  stdout: string;
  stderr: string;
  exitCode: number;
  /** true si hay que limpiar la pantalla (clear). La salida que viene después ya está en stdout. */
  clear?: boolean;
  /**
   * stdout y stderr intercalados en el orden real (por ejemplo, `ls; cat nope; ls`).
   * `execute` siempre lo completa; la UI debería preferirlo a `stdout` + `stderr`.
   * Un comando externo puede completarlo; si no lo hace, se asume stdout y después stderr.
   */
  output?: OutputChunk[];
}

/**
 * Comando externo (p. ej. `docker` en B2). Recibe argv sin el nombre, stdin (de un pipe; `''` si
 * no hay pipe) y el estado.
 *
 * Diseño abierto: en B2 el resultado podrá sumar un campo opcional de stream (`logs -f`) sin
 * romper este tipo. Hoy no se implementa.
 */
export type ExternalCommand = (
  args: string[],
  stdin: string,
  state: ShellState,
) => Omit<ShellResult, 'clear'>;
