import { ACT1 } from './act1.ts';
import { ACT2 } from './act2.ts';
import { ACT3 } from './act3.ts';
import { ACT4 } from './act4.ts';
import { ACT5 } from './act5.ts';
import type { Step } from './types.ts';

export const STEPS: Step[] = [...ACT1, ...ACT2, ...ACT3, ...ACT4, ...ACT5];
