import { describe, expect, it } from 'vitest';
import { complete } from './complete';
import { testMachine } from './fixture';
import { run, type Machine } from './machine';

const at = (line: string, machine: Machine = testMachine()) => complete(machine, line);

describe('Tab completion', () => {
  it('command names in command position', () => {
    expect(at('dock')).toEqual({ word: 'docker', unique: true, candidates: ['docker'] });
    expect(at('h')?.candidates).toEqual(['head', 'help', 'history', 'hostname']);
    expect(at('h')?.word).toBe('h');
    expect(at('ls | gr')?.word).toBe('grep');
    expect(at('zzz')).toBeNull();
  });

  it('docker subcommands, including the real ones that come later', () => {
    expect(at('docker ima')).toMatchObject({ word: 'image', unique: false });
    expect(at('docker ima')?.candidates).toEqual(['image', 'images']);
    expect(at('docker ex')?.candidates).toEqual(['exec', 'export']);
    expect(at('docker compose p')?.candidates).toEqual(['pause', 'port', 'ps', 'pull', 'push']);
    expect(at('docker container l')?.candidates).toEqual(['list', 'logs', 'ls']);
  });

  it('container names where docker expects them', () => {
    expect(at('docker logs demo-')?.candidates).toEqual(['demo-app', 'demo-cache', 'demo-job']);
    expect(at('docker logs -f --tail 5 demo-j')?.word).toBe('demo-job');
    // exec only offers running containers.
    expect(at('docker exec -it demo-')?.candidates).toEqual(['demo-app', 'demo-cache']);
    expect(at('docker container inspect demo-c')?.word).toBe('demo-cache');
  });

  it('after the exec container, the binaries of its image', () => {
    expect(at('docker exec demo-app pri')?.word).toBe('printenv');
    expect(at('docker exec -it demo-app ba')).toBeNull();
  });

  it('images for docker images and inspect', () => {
    expect(at('docker images ca')?.word).toBe('cache:7');
    expect(at('docker inspect demo-app:')?.candidates).toEqual([
      'demo-app:latest',
      'demo-app:v1',
      'demo-app:v2',
    ]);
    expect(at('docker image inspect cache')?.word).toBe('cache:7');
  });

  it('paths: files get completed, directories end in / and keep going', () => {
    expect(at('cat /srv/demo/comp')).toMatchObject({
      word: '/srv/demo/compose.yaml',
      unique: true,
    });
    expect(at('cd /sr')).toMatchObject({ word: '/srv/', unique: false });
    expect(at('ls /')?.candidates).toEqual(['/home/', '/srv/', '/tmp/']);
    const inProject = run(testMachine(), 'cd /srv/demo').machine;
    expect(at('cat c', inProject)?.word).toBe('compose.yaml');
    expect(at('docker compose -f /srv/demo/c')?.word).toBe('/srv/demo/compose.yaml');
  });

  it('inside an exec -it session: the image binaries and the container filesystem', () => {
    const inside = run(testMachine(), 'docker exec -it demo-app sh').machine;
    expect(at('no', inside)?.word).toBe('node');
    expect(at('exi', inside)?.word).toBe('exit');
    expect(at('cat ser', inside)?.word).toBe('server.js');
    // There is no docker inside the container.
    expect(at('dock', inside)).toBeNull();
  });

  it('flags are not completed', () => {
    expect(at('docker ps --a')).toBeNull();
  });
});
