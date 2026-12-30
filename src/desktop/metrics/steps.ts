/**
 * What is worth counting between two states of the mission engine. It only knows the engine, so
 * it works for every course: nothing to add when a new one is built.
 */
import type { EngineEvent, EngineState } from '../../engine';

type Measured = Pick<
  EngineState<never, EngineEvent>,
  'act' | 'actDone' | 'finished' | 'completed' | 'hints' | 'attempts' | 'missionId'
>;

/** `act`: the id of the act `after` is in. */
export function stepsBetween(before: Measured, after: Measured, act: string): string[][] {
  const steps: string[][] = [];
  if (after.act !== before.act) steps.push([act, 'start']);

  for (const id of after.completed) {
    if (!before.completed.includes(id)) steps.push([act, id, 'done']);
  }
  for (const [id, level] of Object.entries(after.hints)) {
    for (let n = (before.hints[id] ?? 0) + 1; n <= level; n += 1) {
      steps.push([act, id, `hint${String(n)}`]);
    }
  }
  for (const [question, tried] of Object.entries(after.attempts)) {
    if (tried.length <= (before.attempts[question]?.length ?? 0)) continue;
    steps.push([act, before.missionId ?? 'mission', 'wrong', question]);
  }

  if (after.actDone && !before.actDone) steps.push([act, 'done']);
  if (after.finished && !before.finished) steps.push(['done']);
  return steps;
}
