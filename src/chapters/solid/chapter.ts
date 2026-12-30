/**
 * The course, from chapters/solid/script.md, its source of truth: the Prologue and five acts.
 * Each act is a file in `acts/`, with its missions and what the desktop has for each one.
 */
import { LUMEN } from '../../companies/lumen';
import { ACTS_OFFERED } from './actCards';
import { act1, act1Desks } from './acts/act1';
import { act2, act2Desks } from './acts/act2';
import { act3, act3Desks } from './acts/act3';
import { act4, act4Desks } from './acts/act4';
import { act5, act5Desks } from './acts/act5';
import { attachments, pages } from './acts/pages';
import { prologue } from './acts/prologue';
import type { SolidChapter, SolidContent } from './content';
import { solidPlayground } from './playground';

/** Every act there is, also the ones that nobody can reach yet: for their tests. */
export const allActs: SolidChapter = {
  slug: 'solid',
  title: 'SOLID',
  clock: (world) => world.now,
  acts: [prologue, act1, act2, act3, act4, act5],
  playground: solidPlayground,
};

/** The course as it is played: the Prologue, and the acts that it offers. */
export const solidChapter: SolidChapter = {
  ...allActs,
  acts: allActs.acts.slice(0, ACTS_OFFERED + 1),
};

const isWhole = solidChapter.acts.length === allActs.acts.length;

export const solidContent: SolidContent = {
  chapter: solidChapter,
  lead: LUMEN.people.marina.id,
  desks: { ...act1Desks, ...act2Desks, ...act3Desks, ...act4Desks, ...act5Desks },
  pages,
  attachments,
  // The first day begins with an empty desktop and a message.
  layouts: { prologue: [] },
  end: isWhole
    ? 'Terminaste el curso. El proyecto queda como lo dejó el equipo, para probar lo que quieras.'
    : 'Hasta acá llega el curso por ahora. El próximo acto se está preparando: tu progreso queda guardado.',
  stepApps: {
    chat: 'charla',
    project: 'proyecto',
    wiki: 'navegador',
    manual: 'primer-dia',
    // The way of a change (Act 1).
    local: 'proyecto',
    fix: 'proyecto',
    email: 'navegador',
    pull: 'proyecto',
    review: 'navegador',
    merge: 'navegador',
    november: 'navegador',
    january: 'navegador',
  },
};
