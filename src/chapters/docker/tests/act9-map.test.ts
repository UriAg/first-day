/**
 * Act 9 on the Map: "The Map in Act 9" in chapters/docker/script.md. Memory comes from the user's
 * measurements, never live (D179).
 */
import { describe, expect, it } from 'vitest';
import { revealed } from '../../../engine';
import { M94 } from '../acts/act9';
import { dockerChapter } from '../index';
import { lumenMap } from '../map';
import { eventsOn } from '../map6';
import { COMPOSE_PATH, MEM_LIMITS, addMemLimits } from '../world/effects';
import { playAll, reach9, startAct9, type Play } from './harness';

const map = (play: Play) =>
  lumenMap({
    world: play.ws.remote.world,
    events: eventsOn(play.state.events, 'prod'),
    layers: revealed(dockerChapter, play.state),
    progress: play.state,
    fs: play.ws.remote.host.fs,
  });
const gauges = (play: Play) => map(play).frames.find((f) => f.kind === 'host')?.gauges ?? [];
const memory = (play: Play) => gauges(play).find((g) => g.label.startsWith('Memoria'));
const box = (play: Play, id: string) => map(play).nodes.find((n) => n.id === id);
const connected = () => playAll(startAct9(), ['ssh prod-01']);

describe('Act 9 on the Map', { timeout: 30_000 }, () => {
  it('no memory on the Map until the user measures it', () => {
    const play = playAll(connected(), ['docker ps']);
    expect(memory(play)).toBeUndefined();
    expect(box(play, 'lumen-recos')?.meter).toBeUndefined();
  });

  it('docker stats: bars in the boxes and one segment per container; recos has no ceiling', () => {
    const play = playAll(connected(), ['docker stats --no-stream']);
    expect(memory(play)?.label).toBe('Memoria · 8 GB');
    expect(memory(play)?.segments.map((s) => s.label)).toEqual(
      expect.arrayContaining(['recos', 'db', 'api']),
    );
    const meter = box(play, 'lumen-recos')?.meter;
    expect(meter?.label).toMatch(/^657 MiB · sin límite$/);
    expect(meter?.max).toBeUndefined();
    expect(box(play, 'lumen-worker')?.meter?.label).toBe('64 MiB / 512 MiB');
  });

  it('free: system, disk cache and what is not explained yet; the gauge sits above the disk', () => {
    const play = playAll(connected(), ['free -h']);
    const labels = memory(play)?.segments.map((s) => s.label);
    expect(labels).toEqual(['sistema', 'caché de disco', 'sin explicar']);
    expect(memory(play)?.free).toMatch(/libres$/);
    expect(gauges(play)[0]?.label).toMatch(/^Memoria/);
  });

  it('nothing moves between two measurements', () => {
    const play = playAll(connected(), ['docker stats --no-stream']);
    const before = box(play, 'lumen-recos')?.meter?.value;
    const later = playAll(play, [{ wait: 120_000 }, 'docker ps']);
    expect(box(later, 'lumen-recos')?.meter?.value).toBe(before);
  });

  it('two snapshots of the same run: ghost tick, chip, and red only past 30 s', () => {
    const near = playAll(connected(), [
      'docker stats --no-stream',
      { wait: 10_000 },
      'docker stats --no-stream',
    ]);
    expect(box(near, 'lumen-recos')?.meter?.ghost).toBeDefined();
    expect(box(near, 'lumen-recos')?.tone).not.toBe('error');
    const far = playAll(connected(), [
      'docker stats --no-stream',
      { wait: 60_000 },
      'docker stats --no-stream',
    ]);
    const meter = box(far, 'lumen-recos')?.meter;
    expect(meter?.chip).toBe('+22 MiB en 1 min');
    expect(box(far, 'lumen-recos')?.tone).toBe('error');
    expect(memory(far)?.segments.find((s) => s.label === 'recos')?.tone).toBe('error');
    // The database does not grow: no red.
    expect(box(far, 'lumen-db')?.tone).not.toBe('error');
  });

  it('the 14:52 replay comes with the kill line, once read', () => {
    let play = playAll(connected(), ['docker stats --no-stream']);
    expect(memory(play)?.replay).toBeUndefined();
    // The cgroup kind of line does not fire it; the server-wide one does.
    play = playAll(play, ['sudo journalctl -k | grep -i oom']);
    const replay = memory(play)?.replay;
    expect(replay?.label).toBe('14:52');
    expect(replay?.segments[0]).toMatchObject({ label: 'recos', tone: 'error' });
    expect(replay?.segments[0]?.text).toBe('6.4 GB');
    expect(box(play, 'lumen-recos')?.burst?.label).toBe('OOM del server · SIGKILL');
  });

  it('a local OOM bursts in its box only, and the bar waits for the next measurement', () => {
    const play = playAll(reach9('M9.3'), [
      'docker stats --no-stream',
      'docker update --memory 512m --memory-swap 512m lumen-recos',
      { wait: 3_000 },
    ]);
    const recos = box(play, 'lumen-recos');
    expect(recos?.burst?.label).toBe('OOM · SIGKILL (137)');
    expect(recos?.meter).toMatchObject({ label: 'sin medir', value: 0 });
    // The host gauge keeps the user's last numbers.
    expect(memory(play)?.segments.find((s) => s.label === 'recos')).toBeUndefined();
  });

  it('the ceilings line: the sum of the user’s file, once the limits are applied and seen', () => {
    const start = playAll(reach9(M94), [
      'cd /srv/lumen',
      { edit: [COMPOSE_PATH, (c) => addMemLimits(c, { ...MEM_LIMITS, api: '1g' })] },
      { wait: 9_000 },
      'docker stats --no-stream',
    ]);
    expect(memory(start)?.marker).toBeUndefined();
    const applied = playAll(start, [
      'docker compose up -d --no-deps web api worker recos',
      { wait: 6_000 },
    ]);
    expect(memory(applied)?.marker).toBeUndefined();
    // Before Nico's lines, and so before the mission closes.
    const seen = playAll(applied, ['docker stats --no-stream']);
    expect(memory(seen)?.marker).toEqual({ label: 'techos: 3.4 GB', value: 3456 * 2 ** 20 });
    const canonical = playAll(reach9('M9.challenge'), ['docker stats --no-stream']);
    expect(memory(canonical)?.marker?.label).toBe('techos: 2.9 GB');
  });
});
