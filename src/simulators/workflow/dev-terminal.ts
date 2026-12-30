/**
 * A terminal of the notebook, open on the repo: the generic shell for looking around, git over the
 * `Release`, and the scripts of the project (`npm run dev`, `npm test`). It keeps no project of its
 * own: it asks the `DevHost`, so what the panels of the editor do is the same.
 */
import {
  completePath,
  createFS,
  createShell,
  execute,
  finish,
  parse,
  promptText,
  splitWords,
  type Completion,
  type ExternalCommand,
  type NodeMeta,
  type ShellState,
} from '../shell';
import type { Project } from '../typescript/project';
import { git } from './git-cli';
import { buildLog, testsLog, typesLog, type Checked } from './pipeline';
import type { Release, WorkflowEvent } from './types';

export interface DevHost {
  /** The whole repo as it is on the disk: what is written and not saved is not there. */
  disk(): Project;
  /** Of those, the ones that git looks at because somebody here can change them. */
  own(): Project;
  release(): Release;
  /** A command changed something. */
  apply(release: Release, events: readonly WorkflowEvent[]): void;
  now(): number;
  /** Compiles and tests what is on the disk. */
  check(): Promise<Checked>;
  isRunning(): boolean;
  /** The local environment is up, or it was stopped. */
  setRunning(running: boolean): void;
  author: { name: string; email: string };
  emails: Readonly<Record<string, string>>;
}

/** What a terminal needs to go on after a reload. */
export interface SavedTerminal {
  cwd: string;
  /** What was on the screen. */
  screen: string;
  /** The local environment runs in this one. */
  runsDev: boolean;
}

const HOME = '/home/dev';
const REPO = `${HOME}/lumen`;
const MAX_SCREEN = 12_000;
/** What this shell offers of the generic one. */
const ALLOWED = ['cat', 'cd', 'clear', 'echo', 'git', 'grep', 'head', 'help', 'history', 'ls'];
const COMMANDS = [...ALLOWED, 'npm', 'pwd', 'tail', 'wc'];
const SCRIPTS = ['build', 'dev', 'typecheck'];

const HELP = `Lo que hay en esta terminal:

  npm run dev     levanta la tienda en tu máquina, en http://localhost:3000 (Ctrl+C la corta)
  npm test        corre los tests
  git status      qué cambiaste (\`git help\` muestra el resto)
  ls, cd, pwd     moverte por el proyecto
  cat, grep       leer un archivo, buscar en uno
  clear           limpia la pantalla
`;

const DEV: readonly { after: number; text: string }[] = [
  { after: 0, text: '\n> lumen@1.0.0 dev\n> node scripts/dev.js\n\n' },
  {
    after: 500,
    text: '[db]  Copia de producción, de anoche.\n[db]  Nada de acá llega a los clientes.\n',
  },
  { after: 700, text: '[api] Compilando api/src...\n' },
  { after: 900, text: '[api] Escuchando en el puerto 3001\n' },
  {
    after: 400,
    text: '[web] VITE v6.0.5  ready in 412 ms\n[web] ➜ http://localhost:3000/\n',
  },
];

export const WELCOME = `Estás en ~/lumen.
  npm run dev   levanta la tienda en tu máquina
  help          muestra qué más hay
`;

type Listener = (text: string, done: boolean) => void;

export class DevTerminal {
  private shell: ShellState;
  private screen: string;
  private busyWith: 'dev' | 'script' | null = null;
  private listener: Listener | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  /** Goes up when what runs is cut: a late answer is ignored. */
  private turn = 0;

  constructor(
    private readonly host: DevHost,
    saved?: SavedTerminal,
  ) {
    this.shell = createShell({
      user: 'dev',
      host: 'lumen-nb',
      home: HOME,
      fs: createFS({}, [REPO]),
    });
    this.shell = { ...this.shell, cwd: saved?.cwd ?? REPO };
    this.screen = saved?.screen ?? WELCOME;
    if (saved?.runsDev && host.isRunning()) this.busyWith = 'dev';
  }

  save = (): SavedTerminal => ({
    cwd: this.shell.cwd,
    screen: this.screen,
    runsDev: this.busyWith === 'dev' && this.host.isRunning(),
  });

  /** What was there when its window closed. */
  get shown(): string {
    return this.screen.replace(/\n$/, '');
  }

  get runsDev(): boolean {
    return this.busyWith === 'dev';
  }

  prompt = (): string => (this.busyWith ? '' : promptText(this.shell));
  busy = (): boolean => this.busyWith !== null;

  subscribe = (listener: Listener): (() => void) => {
    this.listener = listener;
    return () => {
      if (this.listener === listener) this.listener = null;
    };
  };

  private keep(text: string): void {
    this.screen = (this.screen + text).slice(-MAX_SCREEN);
  }

  /** Output that comes later. `done`: the command ended, and the prompt is back. */
  private write(text: string, done = false): void {
    this.keep(text);
    if (done) this.busyWith = null;
    this.listener?.(text, done);
  }

  /** The local environment tells what it sees, while it runs here. */
  devLog(text: string): void {
    if (this.busyWith === 'dev' && this.host.isRunning()) this.write(text);
  }

  interrupt = (): void => {
    this.turn += 1;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    const wasDev = this.busyWith === 'dev' && this.host.isRunning();
    this.busyWith = null;
    this.keep('^C\n');
    if (wasDev) this.host.setRunning(false);
  };

  /** The window is gone for good (another act): nothing of it goes on. */
  dispose(): void {
    this.turn += 1;
    this.timers.forEach(clearTimeout);
    this.listener = null;
  }

  // --- A line ---

  run = (line: string, columns: number): { output: string; clear?: boolean } => {
    this.keep(`${this.prompt()}${line}\n`);
    const answer = this.answer(line, columns);
    if (answer.clear) this.screen = '';
    this.keep(answer.output);
    if (answer.output !== '' && !answer.output.endsWith('\n')) this.keep('\n');
    return answer;
  };

  private answer(line: string, columns: number): { output: string; clear?: boolean } {
    const script = scriptOf(line);
    if (script) {
      this.start(script);
      return { output: '' };
    }
    // The generic shell has its own, with commands that are not offered here.
    if (line.trim() === 'help') return { output: HELP };
    const refused = refuse(line);
    if (refused) return { output: refused };

    const mtime = this.host.now();
    const files = this.host.disk();
    const paths = Object.fromEntries(
      Object.entries(files).map(([path, text]) => [`${REPO}/${path}`, text]),
    );
    const mine: NodeMeta = { owner: 'dev', group: 'dev', mtime };
    const meta = Object.fromEntries(
      [HOME, REPO, ...foldersOf(Object.keys(paths)), ...Object.keys(paths)].map((path) => [
        path,
        mine,
      ]),
    );
    const { cwd } = this.shell;
    const state: ShellState = {
      ...this.shell,
      fs: createFS(paths, [REPO, `${REPO}/.git`], meta),
      now: mtime,
      env: { ...this.shell.env, COLUMNS: String(columns) },
    };
    // A folder that a deleted file left empty is gone, and the terminal was in it.
    const there = cwd === REPO || cwd === HOME || cwd in meta || !cwd.startsWith(REPO);
    const result = execute(line, there ? state : { ...state, cwd: REPO }, {
      git: this.gitCommand,
      npm: (args, _, inner) => ok(inner, npmText(args), args.length === 0 ? 0 : 1),
    });
    this.shell = { ...result.state, fs: this.shell.fs };
    const output = (result.output ?? []).map(({ text }) => text).join('');
    return { output, ...(result.clear ? { clear: true } : {}) };
  }

  private gitCommand: ExternalCommand = (args, _, state, { stdoutIsTTY }) => {
    const { host } = this;
    if (state.cwd !== REPO && !state.cwd.startsWith(`${REPO}/`))
      return ok(
        state,
        'fatal: not a git repository (or any of the parent directories): .git\n',
        128,
      );
    const answer = git(args, {
      release: host.release(),
      files: host.own(),
      cwd: state.cwd.slice(REPO.length + 1),
      author: host.author,
      emails: host.emails,
      now: host.now(),
      color: stdoutIsTTY,
    });
    if (answer.release) host.apply(answer.release, answer.events ?? []);
    return ok(state, answer.output, answer.exitCode);
  };

  // --- What takes time ---

  private start(script: Script): void {
    const { host } = this;
    this.turn += 1;
    const { turn } = this;
    if (script === 'dev') {
      this.busyWith = 'dev';
      const taken = host.isRunning();
      let at = 0;
      const steps = taken ? [...DEV.slice(0, 1), { after: 400, text: TAKEN }] : DEV;
      this.timers = steps.map(({ after, text }, i) => {
        at += after;
        return setTimeout(() => {
          const last = i === steps.length - 1;
          this.write(text, last && taken);
          if (last && !taken) host.setRunning(true);
        }, at);
      });
      return;
    }
    this.busyWith = 'script';
    const isLate = () => turn !== this.turn;
    const print = (text: string) => {
      if (!isLate()) this.write(text, true);
    };
    if (script === 'build') {
      this.timers = [setTimeout(() => print(buildLog()), 900)];
      return;
    }
    host.check().then(
      (checked) => print(script === 'test' ? testsLog(checked) : typesLog(checked)),
      () =>
        print('simulador: no pudimos traer el compilador. Fijate la conexión y probá de nuevo.\n'),
    );
  }

  // --- Tab ---

  complete = (before: string): Completion | null => {
    const { words, current } = splitWords(before);
    if (words.length === 0) return finish(current, COMMANDS);
    if (words[0] === 'git' && words.length === 1)
      return finish(current, [
        'add',
        'branch',
        'commit',
        'diff',
        'log',
        'push',
        'status',
        'switch',
      ]);
    if (words[0] === 'npm') {
      if (words.length === 1) return finish(current, ['run', 'test']);
      return words[1] === 'run' ? finish(current, [...SCRIPTS, 'test']) : null;
    }
    const files = Object.entries(this.host.disk()).map(([path, text]) => [`${REPO}/${path}`, text]);
    const fs = createFS(Object.fromEntries(files), [REPO]);
    const path = completePath({ ...this.shell, fs }, current, words[0] === 'cd');
    // Git's paths are the ones of the folder too.
    return path;
  };

  historyScope = (): string => 'dev';
}

const TAKEN = `Error: listen EADDRINUSE: address already in use :::3000\nYa hay un entorno local corriendo, en otra terminal.\n`;

type Script = 'dev' | 'test' | 'typecheck' | 'build';

function scriptOf(line: string): Script | null {
  const [, name] =
    /^\s*npm\s+(?:run(?:-script)?\s+)?(dev|test|typecheck|build)\s*$/.exec(line) ??
    /^\s*npm\s+(t)\s*$/.exec(line) ??
    [];
  if (name === undefined) return null;
  if (name === 't') return 'test';
  // `npm dev` does not exist: only `test` has a shortcut.
  return name === 'test' || /\srun/.test(line) ? (name as Script) : null;
}

const npmText = (args: readonly string[]): string =>
  args.length === 0 || (args[0] === 'run' && args.length === 1)
    ? 'Scripts de lumen@1.0.0:\n  dev\n    node scripts/dev.js\n  test\n    vitest run --passWithNoTests\n  typecheck\n    tsc --noEmit -p api\n  build\n    npm run build --workspaces\n'
    : `simulador: \`npm ${args.join(' ')}\` no está en este curso. Hay \`npm run dev\`, \`npm test\`, \`npm run typecheck\` y \`npm run build\`, cada uno solo en su línea.\n`;

/** What this terminal does not have says so, instead of pretending. */
function refuse(line: string): string | null {
  const parsed = parse(line);
  if (!parsed.ok) return null;
  for (const { pipeline } of parsed.items) {
    for (const { words, redirects = [], assignments = [] } of pipeline.commands) {
      if (redirects.some(({ op }) => op !== '2>&1' && op !== '>&2') || assignments.length > 0)
        return 'simulador: en esta terminal no se escriben archivos ni variables. Para cambiar un archivo está el editor.\n';
      const [first] = words;
      const name = first?.segments.map((one) => (one.kind === 'text' ? one.text : '')).join('');
      if (name && !COMMANDS.includes(name))
        return `simulador: \`${name}\` no está en esta terminal. Con \`help\` ves lo que hay.\n`;
    }
  }
  return null;
}

const ok = (state: ShellState, stdout: string, exitCode = 0) => ({
  state,
  stdout,
  stderr: '',
  exitCode,
});

function foldersOf(paths: readonly string[]): string[] {
  const found = new Set<string>();
  for (const path of paths) {
    for (let end = path.lastIndexOf('/'); end > 0; end = path.lastIndexOf('/', end - 1))
      found.add(path.slice(0, end));
  }
  return [...found];
}
