/**
 * The Playground after Act 9 (script, section 12, "The Playground after Act 9"; D175, D190).
 */
import { describe, expect, it } from 'vitest';
import { createEngine, startAct } from '../../../engine';
import { run } from '../../../simulators/docker';
import { dockerChapter } from '../index';
import { MANUAL } from '../manual';
import { dockerPlayground9, playgroundAt, playgroundMilestone } from '../playground';
import { stagingFor } from '../world/act6';
import { prodSudoer } from '../world/act8';
import { PLAYGROUND9_ID, playground9Prod } from '../world/playground9';

const actIndex = (id: string) => dockerChapter.acts.findIndex((a) => a.id === id);
const at = (index: number) =>
  startAct(dockerChapter, { ...createEngine(dockerChapter), transcript: [] }, index);
const byName = (name: string) => playground9Prod().world.containers.find((c) => c.name === name);

describe('The Playground after Act 9', { timeout: 60_000 }, () => {
  it('the fourth milestone: Act 8’s until Act 9 is done', () => {
    expect(playgroundMilestone(dockerChapter, at(actIndex('act9')))).toBe(8);
    expect(playgroundMilestone(dockerChapter, { ...at(actIndex('act9')), actDone: true })).toBe(9);
    expect(playgroundAt(9)).toBe(dockerPlayground9);
    expect(dockerPlayground9.id).toBe(PLAYGROUND9_ID);
  });

  it('Thursday 16:30, every Manual entry, both hosts, dev a sudoer on prod-01', () => {
    const w = dockerPlayground9.initialState();
    expect(new Date(w.now).toISOString()).toBe('2025-12-18T16:30:00.000Z');
    expect(dockerPlayground9.manual).toEqual(MANUAL.map((e) => e.id));
    expect(stagingFor(PLAYGROUND9_ID)).toBeDefined();
    expect(prodSudoer(PLAYGROUND9_ID)).toBe(true);
  });

  it('recos runs the fix with its ceiling; the database and Redis still have none (D191)', () => {
    const recos = byName('lumen-recos');
    expect(recos?.state.status).toBe('running');
    expect(recos?.image).toBe('lumen-recos:f2d7a60');
    expect(recos?.config.memoryLimit).toBe(512 * 2 ** 20);
    for (const name of ['lumen-web', 'lumen-api', 'lumen-worker']) {
      expect(byName(name)?.config.memoryLimit).toBeGreaterThan(0);
    }
    expect(byName('lumen-db')?.config.memoryLimit).toBe(0);
    expect(byName('lumen-redis')?.config.memoryLimit).toBe(0);
    const stats = run(playground9Prod(), 'docker stats --no-stream', {}, { tty: false });
    expect(stats.output.map((c) => c.text).join('')).toMatch(
      /lumen-recos\s+\S+\s+44\.8MiB \/ 512MiB/,
    );
  });
});
