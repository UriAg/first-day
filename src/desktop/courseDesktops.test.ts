import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { courses } from '../chapters/catalog';
import { dockerChapter, playgroundOpen } from '../chapters/docker';
import { allActs, solidChapter } from '../chapters/solid';
import { ACTS_OFFERED } from '../chapters/solid/actCards';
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

  it('SOLID offers its first acts, and the Playground only with all of them', () => {
    const { acts = [], playgroundAct } = COURSES['solid'] ?? {};
    expect(acts).toHaveLength(ACTS_OFFERED);
    // The Prologue goes with Act 1.
    expect(solidChapter.acts).toEqual(allActs.acts.slice(0, ACTS_OFFERED + 1));
    const isWhole = solidChapter.acts.length === allActs.acts.length;
    expect(playgroundAct !== undefined).toBe(isWhole);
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

  it('SOLID loads nothing of Docker', () => {
    const files = loadedWith(join(src, 'desktop/solidCourse'));
    expect(files).toContain('desktop/terminal/Terminal.tsx');
    expect(files.filter((f) => /docker|simulators\/ssh/i.test(f))).toEqual([]);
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
