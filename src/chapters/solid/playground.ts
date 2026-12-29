/** The Playground, «El Proyecto, sin pedidos» (script, section 8): the project as the course left it. */
import type { Playground } from '../../engine';
import { solution, teamSolution } from './project';
import { SAMPLES } from './samples';
import { MANUAL } from './texts';
import { createWorld, type SolidWorld } from './world';

const now = '2027-01-29T18:00:00Z';

export const solidPlayground: Playground<SolidWorld> & { start: number; welcome: string } = {
  start: Date.parse(now),
  initialState: () => ({
    ...createWorld('act5', { now, files: solution(teamSolution('act5/challenge')) }),
    // The code of the course never learns `in_review`: that order would look wrong for ever.
    orders: Object.keys(SAMPLES).filter((id) => id !== 'card-in-review'),
  }),
  manual: MANUAL.map(({ id }) => id),
  mapLayers: ['names', 'rule', 'owners', 'outside', 'watched'],
  effects: [],
  notices: [
    'Este es el proyecto como quedó. Cambiá lo que quieras: no hay pedidos ni nadie que escriba.',
    'Si querés probar algo: agregá el envío `drone`, un cupón que sirva solo los viernes, o un tercer proveedor de pagos. Después fijate cuántos lugares tocaste.',
  ],
  resetConfirm:
    'Se borran tus cambios y el proyecto vuelve a como estaba al final del curso. ¿Seguimos?',
  welcome: 'El Proyecto, sin pedidos: cambiá lo que quieras. Las ideas están en Primer Día.',
};
