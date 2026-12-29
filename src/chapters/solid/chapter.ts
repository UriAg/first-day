/**
 * The course, from chapters/solid/script.md, its source of truth: the Prologue and five acts.
 * Each act is a file in `acts/`, with its missions and what the desktop has for each one.
 */
import { act1, act1Desks } from './acts/act1';
import { act2, act2Desks } from './acts/act2';
import { act3, act3Desks } from './acts/act3';
import { act4, act4Desks } from './acts/act4';
import { act5, act5Desks } from './acts/act5';
import { prologue } from './acts/prologue';
import type { SolidChapter, SolidContent } from './content';
import { solidPlayground } from './playground';

export const solidChapter: SolidChapter = {
  slug: 'solid',
  title: 'SOLID',
  clock: (world) => world.now,
  acts: [prologue, act1, act2, act3, act4, act5],
  playground: solidPlayground,
};

export const solidContent: SolidContent = {
  chapter: solidChapter,
  desks: { ...act1Desks, ...act2Desks, ...act3Desks, ...act4Desks, ...act5Desks },
  // It opens on a real order, with the problem in view.
  layouts: { prologue: ['pedidos'] },
  end: 'Terminaste el curso. El proyecto queda como lo dejó el equipo, para probar lo que quieras.',
  stepApps: {
    order: 'pedidos',
    project: 'proyecto',
    wiki: 'navegador',
    manual: 'primer-dia',
    red: 'proyecto',
    done: 'proyecto',
  },
};
