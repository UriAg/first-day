/**
 * The course, from chapters/solid/script.md, its source of truth: the Prologue and Acts 1 and 2.
 * Each act is a file in `acts/`, with its missions and what the desktop has for each one. Another
 * act is one more file there, its card in `actCards.ts` and its two names here.
 */
import { act1, act1Desks } from './acts/act1';
import { act2, act2Desks } from './acts/act2';
import { prologue } from './acts/prologue';
import type { SolidChapter, SolidContent } from './content';
import { solidPlayground } from './playground';

export const solidChapter: SolidChapter = {
  slug: 'solid',
  title: 'SOLID',
  clock: (world) => world.now,
  acts: [prologue, act1, act2],
  playground: solidPlayground,
};

export const solidContent: SolidContent = {
  chapter: solidChapter,
  desks: { ...act1Desks, ...act2Desks },
  // It opens on a real order, with the problem in view.
  layouts: { prologue: ['pedidos'] },
  end: 'Hasta acá llega lo que está armado de este curso.',
  stepApps: {
    order: 'pedidos',
    project: 'proyecto',
    wiki: 'navegador',
    manual: 'primer-dia',
    red: 'proyecto',
    done: 'proyecto',
  },
};
