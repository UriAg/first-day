import { courses, coursesByTopic } from '../chapters/catalog';
import { companies } from '../companies';
import { describe, expect, it } from 'vitest';
import { HOME, normalizeUrl } from './apps/url';
import { formatClock, formatLongDate, formatMonth, monthGrid } from './clock';

describe('panel clock', () => {
  it('uses the short Spanish format', () => {
    expect(formatClock(new Date(Date.UTC(2026, 11, 3, 16, 16)))).toBe('jue 3 de dic, 16:16');
    expect(formatClock(new Date(Date.UTC(2026, 0, 5, 9, 5)))).toBe('lun 5 de ene, 09:05');
  });
});

describe('calendar', () => {
  it('builds the weeks from Monday to Sunday', () => {
    // December 2026 starts on a Tuesday and has 31 days.
    const weeks = monthGrid(2026, 11);
    expect(weeks[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
    expect(weeks.at(-1)).toEqual([28, 29, 30, 31, null, null, null]);
    expect(weeks.flat().filter((d) => d !== null)).toHaveLength(31);
  });

  it('names the day and the month in Spanish', () => {
    expect(formatLongDate(new Date(Date.UTC(2026, 11, 3)))).toBe('jueves, 3 de diciembre');
    expect(formatMonth(new Date(Date.UTC(2026, 11, 3)))).toBe('diciembre de 2026');
  });
});

describe('address bar', () => {
  it('adds https:// and strips the trailing slash', () => {
    expect(normalizeUrl('lumen.example/')).toBe('https://lumen.example');
    expect(normalizeUrl(' http://wiki.lumen.example/x ')).toBe('http://wiki.lumen.example/x');
    expect(normalizeUrl('')).toBe(HOME);
    // A port or an internal host: plain HTTP, as a browser falls back to it.
    expect(normalizeUrl('prod-01.lumen.example:8080')).toBe('http://prod-01.lumen.example:8080');
    expect(normalizeUrl('localhost:8080/')).toBe('http://localhost:8080');
    expect(normalizeUrl('prod-01')).toBe('http://prod-01');
  });
});

describe('coursesByTopic', () => {
  it('groups courses by topic, in order of appearance', () => {
    const groups = coursesByTopic();
    expect(groups.map((g) => g.topic)).toEqual([
      'Contenedores y orquestación',
      'Diseño de software',
    ]);
    expect(groups[0]?.courses.map((c) => c.slug)).toEqual(['docker', 'kubernetes']);
  });

  it('every course with a company points to an existing company', () => {
    for (const course of courses) {
      if (course.company) expect(companies[course.company]).toBeDefined();
    }
  });
});
