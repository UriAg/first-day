import type { EngineState } from '../../engine';
import type { DockerWorld } from '../../simulators/docker';
import type { LumenEvent } from './events';

/**
 * What the Map needs from the engine's state. Everything on the Map is derived from the act's
 * history (events, reactions fired, answers, where each mission started) and the world, so the
 * Map never needs its own state.
 */
export type MapProgress = Pick<
  EngineState<DockerWorld, LumenEvent>,
  'initial' | 'events' | 'fired' | 'answers' | 'completed' | 'transcript'
> &
  Partial<Pick<EngineState<DockerWorld, LumenEvent>, 'missionId' | 'starts'>>;
