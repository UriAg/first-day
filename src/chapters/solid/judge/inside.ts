/** The entry of the sandbox: `import('./inside.ts?sandboxed')` gives all of it as text. */
import { judgeWith } from '../../../simulators/typescript/judge/inside';
import { judge } from './course';

export const start = judgeWith(judge);
