// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dockerChapter } from '../../chapters/docker';
import { createEngine, type EngineEvent, type EngineState } from '../../engine';
import { jumpToAct } from '../jumpToAct';
import { minutesRange, PAUSE_MS, readActive } from './activeTime';
import { measureFailures } from './failures';
import { stepsBetween } from './steps';
import { commandShape, measureUnsupported } from './unsupported';
import { useMeasuredCourse } from './useMeasuredCourse';

let sent: string[];
beforeEach(() => {
  sent = [];
  localStorage.clear();
  window.va = (_event, data) => {
    sent.push((data as { path: string }).path);
  };
});
afterEach(() => {
  delete window.va;
  vi.useRealTimers();
});

const base = createEngine(dockerChapter) as unknown as EngineState<never, EngineEvent>;

describe('steps of a course', () => {
  it('tells a mission closed, each hint and a wrong answer', () => {
    const after = {
      ...base,
      missionId: 'M1.2',
      completed: [...base.completed, 'M1.1'],
      hints: { 'M1.1': 2 },
      attempts: { 'm11-what': ['a'] },
    };
    expect(stepsBetween({ ...base, missionId: 'M1.1' }, after, 'act1')).toEqual([
      ['act1', 'M1.1', 'done'],
      ['act1', 'M1.1', 'hint1'],
      ['act1', 'M1.1', 'hint2'],
      ['act1', 'M1.1', 'wrong', 'm11-what'],
    ]);
  });

  it('tells the end of an act, of the course, and the next act', () => {
    const done = { ...base, actDone: true };
    expect(stepsBetween(base, done, 'act1')).toEqual([['act1', 'done']]);
    expect(stepsBetween(base, { ...done, finished: true }, 'act9')).toEqual([
      ['act9', 'done'],
      ['done'],
    ]);
    expect(stepsBetween(done, { ...base, act: done.act + 1 }, 'act2')).toEqual([['act2', 'start']]);
  });

  it('tells nothing when nothing was reached', () => {
    expect(stepsBetween(base, { ...base }, 'act1')).toEqual([]);
  });
});

it('a jump from the catalog counts under the id of the act, not its position', () => {
  const act5 = dockerChapter.acts.findIndex(({ id }) => id === 'act5');
  jumpToAct(dockerChapter, act5, () => undefined);
  expect(sent).toEqual(['/docker/act5/jump', '/docker/act5/start']);
  sent = [];
  jumpToAct(dockerChapter, 0, () => undefined);
  expect(sent).toEqual([]);
});

describe('a measured course', () => {
  const play = (state: typeof base, fresh = true) =>
    renderHook(({ now }) => useMeasuredCourse(dockerChapter as never, now, fresh), {
      initialProps: { now: state },
    });

  it('counts the start only when nothing was saved', () => {
    play(base);
    expect(sent).toEqual(['/docker/prologue/start']);
    sent = [];
    play(base, false);
    expect(sent).toEqual([]);
  });

  it('sends the played time as a range, without the long pauses, also after a reload', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const input = (after: number) => {
      vi.advanceTimersByTime(after);
      window.dispatchEvent(new Event('pointerdown'));
    };
    const first = play(base);
    input(0);
    for (let i = 0; i < 8; i += 1) input(60_000);
    input(60 * 60_000);
    expect(readActive('docker', 0)).toBe(8 * 60_000 + PAUSE_MS);
    first.unmount();

    const again = play(base, false);
    input(5000);
    again.rerender({ now: { ...base, actDone: true } });
    expect(sent).toEqual([
      '/docker/prologue/start',
      '/docker/prologue/done',
      '/docker/prologue/minutes/10-to-20',
    ]);
  });

  it('a restart is counted and the time starts over', () => {
    localStorage.setItem('primer-dia.active.docker', JSON.stringify({ act: 0, ms: 5000 }));
    const { result } = play(base, false);
    act(() => {
      result.current();
    });
    expect(sent).toEqual(['/docker/prologue/restart']);
    expect(readActive('docker', 0)).toBe(0);
  });

  it('works without the service and with a broken storage', () => {
    delete window.va;
    localStorage.setItem('primer-dia.active.docker', '{');
    expect(() => play(base)).not.toThrow();
  });
});

it('puts minutes in ranges', () => {
  expect([0, 9.9, 10, 29, 44, 45, 300].map((m) => minutesRange(m * 60_000))).toEqual([
    '0-to-10',
    '0-to-10',
    '10-to-20',
    '20-to-30',
    '30-to-45',
    '45-or-more',
    '45-or-more',
  ]);
});

describe('unsupported commands', () => {
  it.each([
    ['docker save -o shop.tar lumen-api', 'docker save -o'],
    ['docker run -p 80:80 --name=shop -e KEY=secret nginx save', 'docker run -p --name -e'],
    ['mysql -psecret -u root lumen', 'mysql -p -u'],
    ['docker login --password=hunter2', 'docker login --password'],
    ['docker compose -f mine.yml kill', 'docker compose -f'],
    ['docker ps | mail someone', 'docker ps'],
    ['KEY=secret docker ps', null],
    ['MyPassw0rd!', null],
  ])('%s → %s', (line, shape) => {
    expect(commandShape(line)).toBe(shape);
  });

  it('sends only what the simulator said it does not have', () => {
    measureUnsupported('docker', 'docker save x', [
      { text: 'simulador: docker save todavía no está disponible.\n' },
    ]);
    measureUnsupported('docker', 'docker ps -z', [{ text: "unknown shorthand flag: 'z'\n" }]);
    measureUnsupported('docker', null, [{ text: 'simulador: x todavía no está disponible.\n' }]);
    expect(sent).toEqual(['/docker/unsupported/docker%20save']);
  });
});

it('counts a failure once by its kind, never its message', () => {
  const stop = measureFailures();
  const fail = () =>
    window.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: new TypeError('user@mail.com') }),
    );
  fail();
  fail();
  stop();
  fail();
  expect(sent).toEqual(['/failure/typeerror']);
});
