import { countChanges, lineDiff, splitLines, type LineOp } from './runtime/line-diff';

/** A project is its files: path (`src/pay.ts`) to text. Every operation returns a new project. */
export type Project = Readonly<Record<string, string>>;

export type ProjectErrorCode = 'bad-path' | 'exists' | 'missing';

export class ProjectError extends Error {
  override readonly name = 'ProjectError';
  constructor(
    readonly code: ProjectErrorCode,
    readonly path: string,
  ) {
    super(`${code}: ${path}`);
  }
}

/** Relative, with `/`, no `.` or `..` parts, and no name that means something to an object. */
export function isValidPath(path: string): boolean {
  return path
    .split('/')
    .every(
      (part) =>
        /^[\w@$. -]+$/.test(part) && !/^(\.{1,2}|__proto__)$/.test(part) && part === part.trim(),
    );
}

export function hasFile(project: Project, path: string): boolean {
  return Object.hasOwn(project, path);
}

export function readFile(project: Project, path: string): string | undefined {
  return hasFile(project, path) ? project[path] : undefined;
}

/** Writes the whole text of a file, new or not. */
export function writeFile(project: Project, path: string, text: string): Project {
  if (!isValidPath(path)) throw new ProjectError('bad-path', path);
  return { ...project, [path]: text };
}

export function createFile(project: Project, path: string, text = ''): Project {
  if (hasFile(project, path)) throw new ProjectError('exists', path);
  return writeFile(project, path, text);
}

/** Moves a file, like `mv`: the imports that named it are not changed. */
export function renameFile(project: Project, from: string, to: string): Project {
  const text = readFile(project, from);
  if (text === undefined) throw new ProjectError('missing', from);
  if (from === to) return project;
  if (hasFile(project, to)) throw new ProjectError('exists', to);
  return writeFile(deleteFile(project, from), to, text);
}

export function deleteFile(project: Project, path: string): Project {
  if (!hasFile(project, path)) throw new ProjectError('missing', path);
  return Object.fromEntries(Object.entries(project).filter(([name]) => name !== path));
}

export interface SearchMatch {
  file: string;
  /** From 1, like the compiler's. */
  line: number;
  column: number;
  /** The whole line. */
  text: string;
}

/** Finds a literal text; one match per occurrence, by file and line. */
export function searchProject(
  project: Project,
  query: string,
  options: { caseSensitive?: boolean } = {},
): SearchMatch[] {
  if (query === '') return [];
  const pattern = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    options.caseSensitive ? 'g' : 'gi',
  );
  return Object.keys(project)
    .sort()
    .flatMap((file) =>
      splitLines(project[file] ?? '').flatMap((text, index) =>
        [...text.matchAll(pattern)].map((match) => ({
          file,
          line: index + 1,
          column: match.index + 1,
          text,
        })),
      ),
    );
}

export interface FileChange {
  path: string;
  status: 'added' | 'removed' | 'changed' | 'renamed';
  /** Only when renamed: the old path. A rename is seen when the text did not change. */
  from?: string;
  /** Lines added and removed, counted as `git diff --stat` does. */
  added: number;
  removed: number;
  lines: LineOp[];
}

export interface ProjectDiff {
  files: FileChange[];
  added: number;
  removed: number;
}

export function diffProject(baseline: Project, project: Project): ProjectDiff {
  const gone = Object.keys(baseline).filter((path) => !hasFile(project, path));
  const files: FileChange[] = [];
  for (const path of Object.keys(project)) {
    const after = project[path] ?? '';
    const before = readFile(baseline, path);
    if (before === after) continue;
    if (before === undefined) {
      const source = gone.findIndex((old) => after !== '' && baseline[old] === after);
      if (source >= 0) {
        const [from = ''] = gone.splice(source, 1);
        files.push({ path, from, status: 'renamed', added: 0, removed: 0, lines: [] });
        continue;
      }
    }
    files.push(changeOf(path, before === undefined ? 'added' : 'changed', before ?? '', after));
  }
  for (const path of gone) files.push(changeOf(path, 'removed', baseline[path] ?? '', ''));
  files.sort((a, b) => (a.path < b.path ? -1 : 1));
  return {
    files,
    added: files.reduce((sum, file) => sum + file.added, 0),
    removed: files.reduce((sum, file) => sum + file.removed, 0),
  };
}

function changeOf(
  path: string,
  status: FileChange['status'],
  before: string,
  after: string,
): FileChange {
  const lines = lineDiff(splitLines(before), splitLines(after));
  return { path, status, ...countChanges(lines), lines };
}
