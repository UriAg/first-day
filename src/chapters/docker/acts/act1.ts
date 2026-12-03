/**
 * Act 1 — Reconnaissance. Source of truth: chapters/docker/script.md, "ACT 1".
 * Filled in from the script's "Executable detail" blocks.
 */
import type { Act } from '../../../engine';
import type { DockerWorld } from '../../../simulators/docker';
import type { LumenEvent } from '../events';
import { act1World } from '../world/act1';
import { dockerOnNotebook, firstConnection, neverComposeDown, readOnly } from './shared';

export const act1: Act<DockerWorld, LumenEvent> = {
  id: 'act1',
  title: 'Acto 1 — Reconocimiento',
  initialState: act1World,
  transition: [],
  reactions: [dockerOnNotebook, firstConnection],
  guards: [neverComposeDown, readOnly],
  missions: [],
  closing: [],
  estimatedMinutes: 25,
};
