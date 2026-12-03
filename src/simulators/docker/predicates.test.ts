import { describe, expect, it } from 'vitest';
import { testWorld } from './fixture';
import { container, dockerArgs, image } from './predicates';

describe('Docker predicates', () => {
  it('container state, health, env and image', () => {
    const w = testWorld();
    expect(container('demo-app').isRunning(w)).toBe(true);
    expect(container('demo-app').isHealthy(w)).toBe(true);
    expect(container('demo-job').hasStatus('exited')(w)).toBe(true);
    expect(container('nope').exists(w)).toBe(false);
    expect(container('demo-cache').hasEnv('CACHE_HOST')(w)).toBe(true);
    expect(container('demo-cache').hasEnv('CACHE_HOST=cache')(w)).toBe(true);
    expect(container('demo-cache').hasEnv('CACHE_HOST=other')(w)).toBe(false);
    expect(container('demo-app').runsImage('demo-app:latest')(w)).toBe(true);
    expect(container('demo-app').runsImage('demo-app:v1')(w)).toBe(false);
  });

  it('recreation is a new ID under the same name', () => {
    const before = testWorld();
    const after = {
      ...before,
      containers: before.containers.map((c) =>
        c.name === 'demo-app' ? { ...c, id: 'f'.repeat(64) } : c,
      ),
    };
    expect(container('demo-app').idChangedSince(before)(before)).toBe(false);
    expect(container('demo-app').idChangedSince(before)(after)).toBe(true);
  });

  it('images present and in use', () => {
    const w = testWorld();
    expect(image('demo-app:v1').exists(w)).toBe(true);
    expect(image('demo-app:v1').inUse(w)).toBe(false);
    expect(image('demo-app:v2').inUse(w)).toBe(true);
  });

  it('dockerArgs normalizes management commands', () => {
    const ev = (...argv: string[]) => ({
      type: 'command.executed' as const,
      raw: argv.join(' '),
      argv,
      exitCode: 0,
    });
    expect(dockerArgs(ev('docker', 'container', 'ls', '-a'))).toEqual(['ps', '-a']);
    expect(dockerArgs(ev('docker', 'image', 'ls'))).toEqual(['images']);
    expect(dockerArgs(ev('docker', 'compose', 'ps'))).toEqual(['compose', 'ps']);
    expect(dockerArgs(ev('ssh', 'prod-01'))).toBeNull();
  });
});
