import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { courses } from '../chapters/catalog';
import { dockerChapter, playgroundOpen } from '../chapters/docker';
import { solidChapter } from '../chapters/solid';
import { createEngine, startAct } from '../engine';
import { COURSES } from './courseDesktops';
import { actChoices } from './jumpToAct';

const src = join(process.cwd(), 'src');

/** The files a module loads with it: its static imports, and theirs. Types load nothing. */
function loadedWith(entry: string, seen = new Set<string>()): string[] {
  const path = ['', '.ts', '.tsx', '/index.ts'].map((e) => entry + e).find(isFile);
  if (!path || seen.has(path)) return [];
  seen.add(path);
  const code = readFileSync(path, 'utf8');
  for (const [, clause = '', from = ''] of code.matchAll(
    /^(?:import|export)\s([^;'"]*?from\s+)?'(\.[^']+)';/gm,
  ))
    if (!clause.startsWith('type ')) loadedWith(join(dirname(path), from), seen);
  return [...seen].map((p) => relative(src, p));
}
const isFile = (path: string) => /\.\w+$/.test(path) && existsSync(path);

describe('the available courses', () => {
  it('every available course can be opened', () => {
    const available = courses.filter((c) => c.status !== 'soon');
    for (const { slug, workspace } of available) {
      expect(COURSES[slug], slug).toBeDefined();
      expect(workspace, slug).toBeDefined();
    }
  });

  it('Docker’s acts and Playground in the catalog are the chapter’s', () => {
    const docker = COURSES['docker'];
    expect(docker?.acts).toEqual(actChoices(dockerChapter));
    const start = createEngine(dockerChapter);
    const at = docker?.playgroundAct ?? -1;
    const during = startAct(dockerChapter, start, at);
    expect(playgroundOpen(dockerChapter, during)).toBe(false);
    expect(playgroundOpen(dockerChapter, { ...during, actDone: true })).toBe(true);
  });

  it('SOLID’s acts in the catalog are the chapter’s', () => {
    expect(COURSES['solid']?.acts).toEqual(actChoices(solidChapter));
  });
});

describe('what loads with what', () => {
  it('the catalog loads no simulator and nothing of a course but its act cards', () => {
    const files = loadedWith(join(src, 'main'));
    expect(files).toContain('catalog/Catalog.tsx');
    expect(files.filter((f) => f.startsWith('simulators/'))).toEqual([]);
    expect(files.filter((f) => /^chapters\/\w+\//.test(f))).toEqual([
      'chapters/docker/actCards.ts',
      'chapters/solid/actCards.ts',
    ]);
  });

  it.each([
    'desktop/CourseSession',
    'desktop/useCourseStory',
    'desktop/Desktop',
    'desktop/jumpToAct',
    'desktop/apps/Chat',
    'desktop/apps/Guide',
    'desktop/apps/Browser',
    'desktop/apps/Wiki',
    'visualizations/index',
  ])('%s, which every course shares, loads no course and no simulator', (file) => {
    const files = loadedWith(join(src, file));
    expect(files.length).toBeGreaterThan(1);
    expect(files.filter((f) => /^simulators\/|^chapters\/\w+\/|docker/i.test(f))).toEqual([]);
  });
});
