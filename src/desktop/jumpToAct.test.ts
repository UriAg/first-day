// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { dockerChapter } from '../chapters/docker';
import { allActs } from '../chapters/solid';
import { ACT3_START } from '../chapters/docker/world/act3';
import { createEngine, loadProgress, nextAct, restartAct, startAct } from '../engine';
import { saveChatTimes } from './chatTimes';
import { dockerCourse } from './dockerCourse';
import { actChoices, clearJump, jumpedTo, jumpToAct } from './jumpToAct';
import { saveServer } from './serverState';

describe('jumping to an act', () => {
  beforeEach(() => localStorage.clear());

  it('offers the beginning (Prologue and Act 1 together) and every act that starts on its own', () => {
    const choices = actChoices(dockerChapter);
    expect(choices.map((c) => c.index)).toEqual([0, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(choices[0]?.title).toMatch(/^Acto 1/);
    expect(choices[0]?.assumes).toBeUndefined();
    expect(choices[2]?.assumes).toMatch(/política de reinicio/);
  });

  it('leaves the course at the start of the act, at its time, with an empty chat', () => {
    saveServer('docker', {
      act: 1,
      world: {} as never,
      files: {} as never,
      effectSeq: 0,
    });
    saveChatTimes('docker', { 3: '09:41' });
    dockerCourse.jump(3);
    const loaded = loadProgress(localStorage, 'docker');
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') return;
    expect(loaded.progress.engine.act).toBe(3);
    expect(loaded.progress.now).toBe(ACT3_START);
    const people = loaded.progress.engine.transcript.flatMap((e) =>
      e.kind === 'message' ? [e.from] : [],
    );
    // The recap first (D246), then the act's own opening, Caro's.
    expect(people.slice(0, 4)).toEqual(['lucia', 'lucia', 'lucia', 'caro']);
    expect(localStorage.getItem('primer-dia.server.docker')).toBeNull();
    expect(localStorage.getItem('primer-dia.chat-times.docker')).toBeNull();
    expect(jumpedTo('docker')).toBe(3);
    clearJump('docker');
    expect(jumpedTo('docker')).toBeNull();
  });

  it('D246: every jumpable act has a recap of two or three lines, first, in Lucía’s chat', () => {
    for (const { index } of actChoices(dockerChapter).slice(1)) {
      localStorage.clear();
      dockerCourse.jump(index);
      const loaded = loadProgress(localStorage, 'docker');
      if (loaded.status !== 'ok') throw new Error(`act ${index}: ${loaded.status}`);
      const recap = dockerChapter.acts[index]?.recap ?? [];
      expect(recap.length, `act ${index}`).toBeGreaterThanOrEqual(2);
      expect(recap.length, `act ${index}`).toBeLessThanOrEqual(3);
      const messages = loaded.progress.engine.transcript.flatMap((e) =>
        e.kind === 'message' ? [e] : [],
      );
      expect(messages.slice(0, recap.length).map((m) => m.text)).toEqual(recap.map((m) => m.text));
      expect(messages.slice(0, recap.length).every((m) => m.from === 'lucia' && !m.to)).toBe(true);
      const seqs = loaded.progress.engine.transcript.map((e) => e.seq);
      expect(new Set(seqs).size).toBe(seqs.length);
      expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    }
  }, 30_000);

  it('SOLID: Act 1 says who is who and how work is done, and then brings its first ticket', () => {
    jumpToAct(allActs, 1, () => undefined);
    const loaded = loadProgress(localStorage, 'solid');
    if (loaded.status !== 'ok') throw new Error('Nothing saved');
    const { transcript, missionId, manual } = loaded.progress.engine;
    const said = transcript.flatMap((entry) => (entry.kind === 'message' ? [entry] : []));
    expect(said.map(({ from }) => from)).toEqual([
      'marina',
      'marina',
      'caro',
      ...Array.from({ length: 4 }, () => 'marina'),
    ]);
    expect(said[0]?.text).toMatch(/^¡Hola! Soy Marina, la tech lead del equipo API de Lumen/);
    expect(said[2]?.text).toMatch(/^Ticket #1187/);
    expect(missionId).toBe('M1.1');
    expect(manual).toContain('how-a-change-ships');
  });

  it('D246: the jump variant of the first line stays after the recap (Act 5)', () => {
    dockerCourse.jump(5);
    const loaded = loadProgress(localStorage, 'docker');
    if (loaded.status !== 'ok') throw new Error(loaded.status);
    const texts = loaded.progress.engine.transcript.flatMap((e) =>
      e.kind === 'message' ? [e.text] : [],
    );
    expect(texts[3]).toBe(
      '¡Buenas! Staging quedó vacío, así que la v2 la probamos acá. Te cuento lo que preparé ayer.',
    );
  });

  it('D246: no recap when the act follows the previous one, nor on «Reiniciar el acto»', () => {
    const recap = new Set((dockerChapter.acts[3]?.recap ?? []).map((m) => m.text));
    const followed = nextAct(dockerChapter, {
      ...startAct(dockerChapter, createEngine(dockerChapter), 2),
      actDone: true,
    });
    const restarted = restartAct(dockerChapter, followed);
    for (const state of [followed, restarted]) {
      expect(state.act).toBe(3);
      expect(state.transcript.some((e) => e.kind === 'message' && recap.has(e.text))).toBe(false);
    }
  });

  it('back to the beginning forgets the saved progress', () => {
    dockerCourse.jump(3);
    dockerCourse.jump(0);
    expect(loadProgress(localStorage, 'docker').status).toBe('none');
    expect(jumpedTo('docker')).toBeNull();
  });
});
