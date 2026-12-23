import { describe, expect, it } from 'vitest';
import { currentMission } from '../../../engine';
import { dockerChapter } from '../index';
import { playAll, reach, sh, type Play } from './harness';

const inProject = () => sh(reach('M1.1'), 'cd /srv/lumen');
const missionOf = (play: Play) => currentMission(dockerChapter, play.state)?.id;

describe('docker compose config', () => {
  it('prints the project with .env interpolated and every default spelled out', () => {
    const play = sh(inProject(), 'docker compose config');
    expect(play.exitCode).toBe(0);
    expect(play.output).toMatchSnapshot();
    expect(play.output).toMatch(/^name: lumen\nservices:\n {2}api:\n/);
    // .env values show up in clear, as in the real command.
    expect(play.output).toContain('      PAYMENT_API_KEY: demo-pay-0a1b2c3d\n');
    expect(play.output).toContain('    restart: "no"\n');
    expect(play.output).toContain('    mem_limit: "268435456"\n');
    expect(play.output).toContain(
      '      - mode: ingress\n        target: 80\n        published: "80"\n        protocol: tcp\n',
    );
    expect(play.output).toContain('volumes:\n  dbdata:\n    name: lumen_dbdata\n');
  });

  it('--services lists the services; without a compose file it fails like Compose', () => {
    expect(sh(inProject(), 'docker compose config --services').output).toBe(
      'web\napi\nworker\nmigrations\nredis\ndb\n',
    );
    const home = sh(reach('M1.1'), 'docker compose config');
    expect(home.exitCode).toBe(1);
    expect(home.output).toBe('no configuration file provided: not found\n');
  });
});

describe('docker compose logs', () => {
  it('puts the container name before each line, padded like Compose', () => {
    const play = sh(reach('M1.1'), 'docker compose -p lumen logs --tail 1 api redis');
    const lines = play.output.trimEnd().split('\n');
    expect(lines).toHaveLength(2);
    // Padded to one more than the longest name (lumen-redis), container by container, as in
    // reference/outputs/27-compose-logs.txt.
    expect(lines[0]).toMatch(/^lumen-api {4}\| /);
    expect(lines[1]).toMatch(/^lumen-redis {2}\| /);
  });

  it('an unknown service is an error', () => {
    const play = sh(inProject(), 'docker compose logs nope');
    expect(play.exitCode).toBe(1);
    expect(play.output).toBe('no such service: nope\n');
  });

  it('logs -f api closes M1.5 when the store is used', () => {
    const play = playAll(reach('M1.5'), [
      'cd /srv/lumen',
      'docker compose logs -f api',
      { browse: ['/', '/api/products'] },
    ]);
    expect(missionOf(play)).toBe('M1.6');
  });
});

describe('docker compose exec', () => {
  it('runs in the service container', () => {
    const play = sh(inProject(), 'docker compose exec api printenv DB_HOST');
    expect(play.exitCode).toBe(0);
    expect(play.output).toBe('db\n');
  });

  it('a stopped service is not running', () => {
    const play = sh(inProject(), 'docker compose exec migrations ls');
    expect(play.exitCode).toBe(1);
    expect(play.output).toBe('service "migrations" is not running\n');
  });
});
