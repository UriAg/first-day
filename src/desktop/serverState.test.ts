// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import type { DockerWorld } from '../simulators/docker';
import { createFS } from '../simulators/shell';
import { loadServer, saveServer } from './serverState';

const world = { now: 1 } as unknown as DockerWorld;
const files = createFS({ '/srv/lumen/.env': 'A=1\n' });

describe('the saved server', () => {
  beforeEach(() => localStorage.clear());

  it('comes back for its act', () => {
    saveServer('docker', { act: 2, world, files, effectSeq: 21 });
    expect(loadServer('docker', 2, 40)?.effectSeq).toBe(21);
    expect(loadServer('docker', 1, 40)).toBeNull();
  });

  it('is ignored when it applied effects the progress does not have yet', () => {
    saveServer('docker', { act: 2, world, files, effectSeq: 300 });
    expect(loadServer('docker', 2, 40)).toBeNull();
  });
});
