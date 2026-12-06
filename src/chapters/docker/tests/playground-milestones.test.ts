/**
 * The Playground's milestones (D126): Act 3's end, then Act 5's (script, section 6, "The
 * Playground after Act 5").
 */
import { describe, expect, it } from 'vitest';
import { createEngine, startAct } from '../../../engine';
import { dockerChapter } from '../index';
import { MANUAL } from '../manual';
import {
  dockerPlayground,
  dockerPlayground5,
  playgroundAt,
  playgroundMilestone,
} from '../playground';
import { serverFiles } from '../world/files';
import { readFile } from '../world/effects';
import { createFS } from '../../../simulators/shell';

const actIndex = (id: string) => dockerChapter.acts.findIndex((a) => a.id === id);
const at = (index: number) =>
  startAct(dockerChapter, { ...createEngine(dockerChapter), transcript: [] }, index);

describe('Playground milestones', () => {
  it("opens at Act 3's end until Act 5 is done, then at Act 5's", () => {
    expect(playgroundMilestone(dockerChapter, at(actIndex('act4')))).toBe(3);
    expect(playgroundMilestone(dockerChapter, at(actIndex('act5')))).toBe(3);
    expect(playgroundMilestone(dockerChapter, { ...at(actIndex('act5')), actDone: true })).toBe(5);
    expect(playgroundMilestone(dockerChapter, at(actIndex('act6')))).toBe(5);
    expect(playgroundAt(3)).toBe(dockerPlayground);
    expect(playgroundAt(5)).toBe(dockerPlayground5);
  });

  it("Act 5's end: Thursday 15:30, the v2 up on d2f6b18, only prod-01", () => {
    const world = dockerPlayground5.initialState();
    expect(world.now).toBe(Date.UTC(2025, 11, 11, 15, 30));
    expect(world.now).toBe(dockerPlayground5.start);
    const api = world.containers.find((c) => c.name === 'lumen-api');
    expect(api?.image).toBe('lumen-api:d2f6b18');
    expect(api?.state.status).toBe('running');
    const tags = world.images.flatMap((i) => i.tags);
    for (const tag of ['4f2a91c', '9c1d2e0', 'c5a09f3', 'd2f6b18']) {
      expect(tags).toContain(`lumen-api:${tag}`);
    }
    const { files, dirs, meta } = serverFiles(dockerPlayground5.id);
    const fs = createFS(files, dirs, meta);
    expect(readFile(fs, '/srv/lumen/.env')).toMatch(/^API_TAG=d2f6b18$/m);
    // Before the night's rotation: the password is still Act 5's.
    expect(readFile(fs, '/srv/lumen/.env')).not.toContain('demo-db-lumen-7c1f');
  });

  it('has every Manual entry up to Act 5, the Wiki W1–W8 and the whole Map of Acts 4 and 5', () => {
    expect(dockerPlayground5.manual).toEqual(MANUAL.filter((e) => e.act <= 5).map((e) => e.id));
    expect(dockerPlayground5.effects).toEqual([
      'wiki.w1',
      'wiki.w2',
      'wiki.w3',
      'wiki.w4',
      'wiki.w5',
      'wiki.w6',
      'wiki.w7',
      'wiki.w8',
    ]);
    for (const layer of ['all', 'images', 'act5', 'deploy']) {
      expect(dockerPlayground5.mapLayers).toContain(layer);
    }
  });
});
