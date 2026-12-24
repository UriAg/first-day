/**
 * The user takes the store down (script, section 0, D261): the command runs, Caro despairs in
 * «Tickets», Lucía corrects, and both say so when the store is back. In every act.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  ctrlC,
  playAll,
  reach2,
  reach3,
  reach4,
  reach5,
  reach6,
  reach7,
  reach8,
  reach9,
  sh,
  wait,
  EXPECTED2,
  EXPECTED3,
  type Play,
} from './harness';

// Reaching the later acts replays several missions: slow when the whole suite runs at once.
vi.setConfig({ testTimeout: 20_000 });

const FELL = '¿Se cayó la tienda? 😱 No le carga a nadie.';
const AGAIN = 'Me explota el teléfono 😭 Nadie puede comprar. ¿Falta mucho?';
const BACK = '¡Volvió! 🙏 Les aviso a los clientes.';
const CTRL_C =
  'Fue tu Ctrl+C: sin `-d`, `up` queda pegado a tu terminal, y al cortarlo frena los contenedores. ¡Levantalos ya, y con `-d`!';
const STOPPED_API =
  'Frenaste `lumen-api`, y sin eso no hay tienda. ¡Levantalo ya! Después vemos qué buscabas.';
const OLD = '¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬';

const texts = (play: Play, from = 0) =>
  play.state.transcript.slice(from).flatMap((e) => (e.kind === 'message' ? [e.text] : []));
const byName = (play: Play, name: string) =>
  play.ws.remote.world.containers.find((c) => c.name === name);
const channelOf = (play: Play, text: string) =>
  play.state.transcript.flatMap((e) => (e.kind === 'message' && e.text === text ? [e.to] : []))[0];
const onProd = (play: Play) => playAll(play, ['exit', 'exit', 'ssh prod-01', 'cd /srv/lumen']);

const ACTS: [string, () => Play][] = [
  ['Act 2', () => onProd(reach2('M2.3'))],
  ['Act 3', () => onProd(reach3('M3.3'))],
  ['Act 4', () => onProd(reach4('M4.1'))],
  ['Act 5', () => onProd(reach5('M5.1'))],
  ['Act 6', () => onProd(reach6('M6.2'))],
  ['Act 7', () => onProd(reach7('M7.2'))],
  ['Act 8', () => onProd(reach8('M8.1'))],
  ['Act 9', () => onProd(reach9('M9.3'))],
];

describe.each(ACTS)('%s: the store down by the user', (_act, at) => {
  it('attached up, Ctrl+C: everything falls, they react, and it comes back', () => {
    const start = at();
    const from = start.state.transcript.length;
    const up = sh(start, 'docker compose up');
    expect(up.output).toMatch(/Attaching to /);
    const cut = ctrlC(up);
    for (const name of ['lumen-web', 'lumen-api', 'lumen-db'])
      expect(byName(cut, name)?.state.status, name).toBe('exited');
    const alarm = wait(cut, 12_000);
    expect(texts(alarm, from)).toEqual(expect.arrayContaining([FELL, CTRL_C]));
    expect(channelOf(alarm, FELL)).toBe('tickets');
    const worse = wait(alarm, 30_000);
    expect(texts(worse, from)).toContain(AGAIN);
    expect(texts(worse, from)).not.toContain(OLD);
    const back = wait(sh(worse, 'docker compose up -d'), 5_000);
    expect(byName(back, 'lumen-api')?.state.status).toBe('running');
    expect(texts(back, from)).toContain(BACK);
    // Once each, also when the Ctrl+C closed a mission (M3.3's worker).
    for (const line of [FELL, CTRL_C, AGAIN, BACK])
      expect(texts(back, from).filter((x) => x === line)).toHaveLength(1);
  });

  it('stop of the API: it runs, with the same consequences', () => {
    const start = at();
    const from = start.state.transcript.length;
    const down = sh(start, 'docker stop lumen-api');
    expect(down.output).toBe('lumen-api\n');
    const alarm = wait(down, 12_000);
    expect(texts(alarm, from)).toEqual(expect.arrayContaining([FELL, STOPPED_API]));
    const back = wait(sh(alarm, 'docker start lumen-api'), 5_000);
    expect(texts(back, from)).toContain(BACK);
  });
});

describe('around the outage', () => {
  it('Act 3 goes on after it: the mission still completes', () => {
    let play = wait(sh(onProd(reach3('M3.4')), 'docker compose stop api'), 15_000);
    play = wait(sh(play, 'docker compose start api'), 5_000);
    play = playAll(play, EXPECTED3['M3.4'] ?? []);
    expect(play.state.completed).toContain('M3.4');
  });

  it('back before anybody noticed: only the reminder about `-d`', () => {
    const start = onProd(reach2('M2.3'));
    const cut = ctrlC(sh(start, 'docker compose up'));
    const said = texts(
      playAll(cut, ['docker compose up -d', { wait: 5_000 }]),
      start.state.transcript.length,
    );
    expect(said.filter((s) => s.startsWith('Ojo: sin `-d`'))).toHaveLength(1);
    expect(said).not.toContain(FELL);
  });

  it('the worker’s evidence is still protected (M3.1), and recos’s (M9.1)', () => {
    for (const start of [reach3('M3.1'), reach9('M9.1')]) {
      const play = sh(onProd(start), 'docker compose up');
      expect(play.output).toMatch(/te frenó/);
    }
  });
});

describe('the close of Act 2 and the `restart` trap', () => {
  const close = (m23: (typeof EXPECTED2)[string]) => {
    const play = playAll(reach2('M2.challenge', { 'M2.3': m23 }), EXPECTED2['M2.challenge'] ?? []);
    expect(play.state.actDone).toBe(true);
    return texts(play);
  };
  const TRAP = 'Y lo del `restart`: esa trampa nos pasó a todos';

  it('is only told to who restarted', () => {
    const expected = EXPECTED2['M2.3'] ?? [];
    expect(close(expected).some((t) => t.startsWith(TRAP))).toBe(false);
    expect(close(['docker restart lumen-api', ...expected]).some((t) => t.startsWith(TRAP))).toBe(
      true,
    );
  });
});
