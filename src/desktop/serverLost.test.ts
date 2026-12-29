// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dockerChapter, stagingFor } from '../chapters/docker';
import type { LumenEvent } from '../chapters/docker/events';
import { createEngine, saveProgress, startAct } from '../engine';
import { createFS } from '../simulators/shell';
import { serverLost } from './serverLost';
import { saveServer, stagingSlugOf } from './serverState';

const { slug } = dockerChapter;
const indexOf = (id: string) => dockerChapter.acts.findIndex((a) => a.id === id);

/** Leaves the course saved in an act, after `lines` on prod-01; returns what its server would be saved with. */
function leaveAt(id: string, mission: number, lines: string[] = []) {
  const events = lines.map((line): LumenEvent => ({
    type: 'shell.line',
    place: 'server',
    line,
    cwd: '/srv/lumen',
    exitCode: 0,
    host: 'prod-01',
  }));
  const started = startAct(dockerChapter, createEngine(dockerChapter), indexOf(id));
  const state = { ...started, mission, events };
  saveProgress(localStorage, slug, state, [], 1);
  return { act: state.act, world: state.initial, files: createFS({}), effectSeq: 0 };
}

describe('the server the saved progress stands on', () => {
  beforeEach(() => localStorage.clear());

  it('is not missed without progress, at the start of an act, or in the read-only ones', () => {
    expect(serverLost()).toBe(false);
    leaveAt('act5', 0);
    expect(serverLost()).toBe(false);
    leaveAt('act1', 3, ['docker ps']);
    expect(serverLost()).toBe(false);
  });

  it('is missed in the middle of an act, from the first command on', () => {
    leaveAt('act5', 0, ['nano /srv/lumen/.env']);
    expect(serverLost()).toBe(true);
    leaveAt('act5', 2);
    expect(serverLost()).toBe(true);
  });

  it('is there when it was saved for that act', () => {
    saveServer(slug, leaveAt('act5', 2));
    expect(serverLost()).toBe(false);
    leaveAt('act3', 2);
    expect(serverLost()).toBe(true);
  });

  it('is missed when the browser had no room for the latest one', () => {
    const saved = leaveAt('act5', 2);
    saveServer(slug, saved);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    saveServer(slug, saved);
    full.mockRestore();
    expect(serverLost()).toBe(true);
  });

  it('includes staging-01 where the act has it', () => {
    const saved = leaveAt('act6', 1);
    saveServer(slug, saved);
    expect(stagingFor('act6')).toBeDefined();
    expect(serverLost()).toBe(true);
    saveServer(stagingSlugOf(slug), saved);
    expect(serverLost()).toBe(false);
  });
});
