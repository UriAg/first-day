import { describe, expect, it } from 'vitest';
import { reachableModules, type ImportGraph } from './graph';
import {
  createFile,
  deleteFile,
  diffProject,
  isValidPath,
  ProjectError,
  renameFile,
  searchProject,
  writeFile,
} from './project';

const project = { 'src/a.ts': 'const a = 1;\nconst b = 2;\n', 'src/b.ts': 'export {};\n' };

describe('files', () => {
  it('each operation returns a new project and leaves the old one alone', () => {
    const copy = { ...project };
    expect(writeFile(project, 'src/a.ts', 'x')['src/a.ts']).toBe('x');
    expect(createFile(project, 'src/c.ts')).toHaveProperty(['src/c.ts'], '');
    expect(Object.keys(renameFile(project, 'src/a.ts', 'src/z.ts'))).toEqual([
      'src/b.ts',
      'src/z.ts',
    ]);
    expect(Object.keys(deleteFile(project, 'src/a.ts'))).toEqual(['src/b.ts']);
    expect(project).toEqual(copy);
  });

  it('refuses to lose a file: creating or renaming over another one is an error', () => {
    const codeOf = (action: () => unknown) => {
      try {
        action();
      } catch (error) {
        return error instanceof ProjectError ? error.code : error;
      }
      return undefined;
    };
    expect(codeOf(() => createFile(project, 'src/a.ts'))).toBe('exists');
    expect(codeOf(() => renameFile(project, 'src/a.ts', 'src/b.ts'))).toBe('exists');
    expect(codeOf(() => renameFile(project, 'nope.ts', 'src/z.ts'))).toBe('missing');
    expect(codeOf(() => deleteFile(project, 'toString'))).toBe('missing');
    expect(codeOf(() => createFile(project, '../x.ts'))).toBe('bad-path');
  });

  it('paths are relative and simple', () => {
    expect(['src/a.ts', 'README.md', 'src/pay.test.ts'].every(isValidPath)).toBe(true);
    expect(['', '/a.ts', 'a/', 'a//b', './a', 'a/../b', '__proto__', 'a:b'].some(isValidPath)).toBe(
      false,
    );
  });
});

describe('search', () => {
  it('gives file, line and column of each occurrence, and takes the text literally', () => {
    expect(searchProject(project, 'CONST')).toHaveLength(2);
    expect(searchProject(project, 'CONST', { caseSensitive: true })).toEqual([]);
    expect(searchProject(project, 'b = 2;')).toEqual([
      { file: 'src/a.ts', line: 2, column: 7, text: 'const b = 2;' },
    ]);
    expect(searchProject(project, '.*')).toEqual([]);
    expect(searchProject(project, '')).toEqual([]);
  });
});

describe('diff', () => {
  it('counts files and lines as git does', () => {
    const after = {
      'src/a.ts': 'const a = 1;\nconst b = 3;\nconst c = 4;\n',
      'src/new.ts': 'one\ntwo\n',
    };
    const diff = diffProject(project, after);
    expect(diff).toMatchObject({ added: 4, removed: 2 });
    expect(
      diff.files.map(({ path, status, added, removed }) => [path, status, added, removed]),
    ).toEqual([
      ['src/a.ts', 'changed', 2, 1],
      ['src/b.ts', 'removed', 0, 1],
      ['src/new.ts', 'added', 2, 0],
    ]);
  });

  it('nothing changed is an empty diff, and a file moved as it was is a rename with no lines', () => {
    expect(diffProject(project, { ...project }).files).toEqual([]);
    expect(diffProject(project, renameFile(project, 'src/a.ts', 'src/z.ts'))).toMatchObject({
      files: [{ path: 'src/z.ts', from: 'src/a.ts', status: 'renamed' }],
      added: 0,
      removed: 0,
    });
  });
});

describe('reachable modules', () => {
  const edge = (from: string, to: string | null, typeOnly = false) =>
    ({ from, to, typeOnly, specifier: '', line: 1, kind: 'import' }) as const;
  const graph: ImportGraph = {
    modules: ['a', 'b', 'c', 'd', 'e'],
    edges: [edge('a', 'b'), edge('b', 'a'), edge('b', 'c', true), edge('d', 'a'), edge('a', null)],
  };

  it('follows imports through cycles, with or without the ones of types', () => {
    expect(reachableModules(graph, 'a')).toEqual(['a', 'b', 'c']);
    expect(reachableModules(graph, 'a', { includeTypes: false })).toEqual(['a', 'b']);
    expect(reachableModules(graph, 'nope')).toEqual([]);
  });
});
