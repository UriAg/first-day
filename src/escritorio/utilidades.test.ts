import { courses, coursesByTopic } from '../capitulos/catalogo';
import { companies } from '../empresas';
import { describe, expect, it } from 'vitest';
import { HOME, normalizeUrl } from './apps/url';
import { formatClock, formatLongDate, formatMonth, monthGrid } from './reloj';

describe('reloj del panel', () => {
  it('usa el formato corto en español', () => {
    expect(formatClock(new Date(2026, 11, 3, 16, 16))).toBe('jue 3 de dic, 16:16');
    expect(formatClock(new Date(2026, 0, 5, 9, 5))).toBe('lun 5 de ene, 09:05');
  });
});

describe('calendario', () => {
  it('arma las semanas de lunes a domingo', () => {
    // Diciembre de 2026 empieza un martes y tiene 31 días.
    const weeks = monthGrid(2026, 11);
    expect(weeks[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
    expect(weeks.at(-1)).toEqual([28, 29, 30, 31, null, null, null]);
    expect(weeks.flat().filter((d) => d !== null)).toHaveLength(31);
  });

  it('nombra el día y el mes en español', () => {
    expect(formatLongDate(new Date(2026, 11, 3))).toBe('jueves, 3 de diciembre');
    expect(formatMonth(new Date(2026, 11, 3))).toBe('diciembre de 2026');
  });
});

describe('barra de direcciones', () => {
  it('agrega https:// y saca la barra final', () => {
    expect(normalizeUrl('lumen.example/')).toBe('https://lumen.example');
    expect(normalizeUrl(' http://wiki.lumen.example/x ')).toBe('http://wiki.lumen.example/x');
    expect(normalizeUrl('')).toBe(HOME);
  });
});

describe('coursesByTopic', () => {
  it('agrupa los cursos por tema, en el orden en que aparecen', () => {
    const groups = coursesByTopic();
    expect(groups.map((g) => g.topic)).toEqual([
      'Contenedores y orquestación',
      'Diseño de software',
    ]);
    expect(groups[0]?.courses.map((c) => c.slug)).toEqual(['docker', 'kubernetes']);
  });

  it('cada curso con empresa apunta a una empresa que existe', () => {
    for (const course of courses) {
      if (course.company) expect(companies[course.company]).toBeDefined();
    }
  });
});
