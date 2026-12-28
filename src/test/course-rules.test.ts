/**
 * The rules every course follows that a machine can measure. The recipe: docs/process/new-course.md.
 * A course breaks one only with an exception, and its why, in chapters/<slug>/course.json.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Act, Chapter, ChatMessage, EngineEvent, Mission } from '../engine';
import { courses } from '../chapters/catalog';

type AnyChapter = Chapter<unknown, EngineEvent>;
type AnyAct = Act<unknown, EngineEvent>;
type AnyMission = Mission<unknown, EngineEvent>;

const STAGES = ['outline', 'first-act', 'acts', 'published'] as const;
const RULES = [
  'deliverable',
  'length',
  'closing-challenge',
  'preview',
  'recap',
  'hints',
  'completable',
  'words',
  'in-a-row',
  'outside-command',
] as const;
type Rule = (typeof RULES)[number];

const MAX_MINUTES = 25;
const MAX_WORDS = 45;
const MAX_IN_A_ROW = 3;

interface CourseFile {
  slug: string;
  stage: (typeof STAGES)[number];
  proposal: string | null;
  tool: { name: string; versions: string[] };
  assumes: string[];
  outsideCommands: string[];
  reference: string;
  exceptions: { rule: Rule; where: string; why: string }[];
}

interface Finding {
  rule: Rule;
  where: string;
  detail: string;
}

const root = process.cwd();
const folders = (path: string) =>
  readdirSync(join(root, path), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

const read = (slug: string) =>
  JSON.parse(readFileSync(join(root, 'chapters', slug, 'course.json'), 'utf8')) as CourseFile;

const reached = (course: CourseFile, stage: (typeof STAGES)[number]) =>
  STAGES.indexOf(course.stage) >= STAGES.indexOf(stage);

const wordCount = (text: string) => text.trim().split(/\s+/).length;

/** The files a course must have by its stage. */
function missingFiles(course: CourseFile): Finding[] {
  const design = join('chapters', course.slug);
  const required: [string, string][] = [
    ['research.md', join(design, 'research.md')],
    ['outline.md', join(design, 'outline.md')],
  ];
  // `first-act` starts empty: its files are due once Uri has played it.
  if (reached(course, 'acts'))
    required.push(
      ['script.md', join(design, 'script.md')],
      ['iterations.md', join(design, 'iterations.md')],
      ['reference', course.reference],
      ['code', join('src', 'chapters', course.slug, 'index.ts')],
    );
  return required
    .filter(([, path]) => !existsSync(join(root, path)))
    .map(([where, path]) => ({ rule: 'deliverable', where, detail: `${path} does not exist` }));
}

/** What the acts say and how they are built. Texts made by a function are not read. */
export function contentFindings(chapter: AnyChapter, outsideCommands: string[] = []): Finding[] {
  const found: Finding[] = [];
  const add = (rule: Rule, where: string, detail: string) => found.push({ rule, where, detail });

  const said = (where: string, say: unknown) => {
    if (!Array.isArray(say)) return;
    const messages = say as ChatMessage[];
    if (messages.length > MAX_IN_A_ROW) add('in-a-row', where, `${messages.length} messages`);
    for (const { text } of messages)
      if (wordCount(text) > MAX_WORDS) add('words', where, `${wordCount(text)} words`);
  };

  const asked = (where: string, text: unknown) => {
    if (typeof text !== 'string') return;
    for (const command of outsideCommands)
      if (text.includes(command)) add('outside-command', where, command);
  };

  const mission = (m: AnyMission) => {
    said(`${m.id} trigger`, m.trigger);
    said(`${m.id} closing`, m.closing);
    asked(`${m.id} goal`, m.goal);
    m.hints.forEach((hint, i) => asked(`${m.id} hint ${i + 1}`, hint));
    for (const reaction of m.reactions ?? []) said(`${m.id} reaction ${reaction.id}`, reaction.say);
    for (const question of m.questions ?? []) {
      said(`${m.id} question ${question.id}`, question.ask);
      if (Array.isArray(question.options))
        for (const option of question.options)
          said(`${m.id} reply ${question.id}/${option.id}`, option.reply);
    }
    // A tour is guided by its steps, and a challenge gives only a conceptual hint.
    const hints = m.type === 'tour' ? 0 : m.type === 'challenge' ? 1 : 3;
    if (m.hints.length < hints) add('hints', m.id, `${m.hints.length} of ${hints}`);
    if (!m.complete && !m.steps?.length && !m.questions?.length)
      add('completable', m.id, 'no condition, steps or questions');
  };

  const act = (a: AnyAct, position: number) => {
    said(`${a.id} transition`, a.transition);
    said(`${a.id} closing`, a.closing);
    said(`${a.id} recap`, a.recap);
    for (const reaction of a.reactions ?? []) said(`${a.id} reaction ${reaction.id}`, reaction.say);
    for (const m of [...a.missions, a.challenge, a.epilogue]) if (m) mission(m);
    if (a.estimatedMinutes > MAX_MINUTES) add('length', a.id, `${a.estimatedMinutes} minutes`);
    // Position 0 is the Prologue, which only shows the interface.
    if (position === 0) return;
    if (!a.challenge) add('closing-challenge', a.id, 'no challenge');
    if (!a.preview) add('preview', a.id, 'no preview');
    if (position > 1 && !(a.recap?.length && a.assumes)) add('recap', a.id, 'no recap or assumes');
  };

  chapter.acts.forEach(act);
  return found;
}

const modules = import.meta.glob<Record<string, unknown>>('../chapters/*/index.ts', {
  eager: true,
});

function chapterOf(slug: string): AnyChapter | undefined {
  const exported = Object.values(modules[`../chapters/${slug}/index.ts`] ?? {});
  return exported.find(
    (value): value is AnyChapter =>
      typeof value === 'object' && value !== null && 'acts' in value && 'slug' in value,
  );
}

describe.each(folders('chapters'))('course %s', (slug) => {
  const course = read(slug);
  const chapter = chapterOf(slug);

  it('has a complete course.json', () => {
    expect(course.slug).toBe(slug);
    expect(STAGES).toContain(course.stage);
    expect(course.tool.name).not.toBe('');
    expect(course.tool.versions.length).toBeGreaterThan(0);
    expect(course.assumes.length).toBeGreaterThan(0);
    expect(Array.isArray(course.outsideCommands)).toBe(true);
    for (const { rule, why } of course.exceptions) {
      expect(RULES).toContain(rule);
      expect(why.length, 'an exception needs its why').toBeGreaterThan(10);
    }
  });

  it('has no code before the outline is approved', () => {
    if (course.stage === 'outline')
      expect(existsSync(join(root, 'src', 'chapters', slug))).toBe(false);
  });

  it('is offered in the catalog only when published', () => {
    const offered = courses.find((c) => c.slug === slug)?.status === 'available';
    expect(offered).toBe(course.stage === 'published');
  });

  it('follows the rules, except where it says why not', () => {
    if (reached(course, 'acts')) expect(chapter, 'src/chapters exports no chapter').toBeDefined();
    const found = [
      ...missingFiles(course),
      ...(chapter ? contentFindings(chapter, course.outsideCommands) : []),
    ];
    const key = (f: { rule: string; where: string }) => `${f.rule}: ${f.where}`;
    const excused = new Set(course.exceptions.map(key));
    const broken = found.filter((f) => !excused.has(key(f))).map((f) => `${key(f)} (${f.detail})`);
    expect(broken, 'rules broken without an exception').toEqual([]);
    const real = new Set(found.map(key));
    expect(
      [...excused].filter((k) => !real.has(k)),
      'exceptions no longer needed',
    ).toEqual([]);
  });
});

it('every course with code has its design in chapters/', () => {
  const designed = folders('chapters');
  expect(folders('src/chapters').filter((slug) => !designed.includes(slug))).toEqual([]);
});

it('finds what breaks a rule', () => {
  const long = Array.from({ length: MAX_WORDS + 1 }, () => 'palabra').join(' ');
  const say = (text: string) => ({ from: 'lucia', text });
  const bad: AnyMission = {
    id: 'M1.1',
    title: 'Mal',
    type: 'repair',
    trigger: [say(long), say('a'), say('b'), say('c')],
    goal: 'Mirá la cola',
    hints: ['Usá redis-cli'],
    closing: [],
  };
  const act = { initialState: () => ({}), transition: [], closing: [], estimatedMinutes: 30 };
  const chapter: AnyChapter = {
    slug: 'x',
    title: 'X',
    acts: [
      { ...act, id: 'prologue', title: '', missions: [], estimatedMinutes: 3 },
      { ...act, id: 'act1', title: '', missions: [bad] },
      { ...act, id: 'act2', title: '', missions: [], estimatedMinutes: 20 },
    ],
  };
  const rules = new Set(contentFindings(chapter, ['redis-cli']).map((f) => f.rule));
  expect([...rules].sort()).toEqual(RULES.filter((r) => r !== 'deliverable').sort());
});
