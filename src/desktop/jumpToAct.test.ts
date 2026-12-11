// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { dockerChapter } from '../chapters/docker';
import { ACT3_START } from '../chapters/docker/world/act3';
import { loadProgress } from '../engine';
import { saveChatTimes } from './chatTimes';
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
    jumpToAct(dockerChapter, 3);
    const loaded = loadProgress(localStorage, 'docker');
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') return;
    expect(loaded.progress.engine.act).toBe(3);
    expect(loaded.progress.now).toBe(ACT3_START);
    const people = loaded.progress.engine.transcript.flatMap((e) =>
      e.kind === 'message' ? [e.from] : [],
    );
    expect(people[0]).toBe('caro');
    expect(localStorage.getItem('primer-dia.server.docker')).toBeNull();
    expect(localStorage.getItem('primer-dia.chat-times.docker')).toBeNull();
    expect(jumpedTo('docker')).toBe(3);
    clearJump('docker');
    expect(jumpedTo('docker')).toBeNull();
  });

  it('back to the beginning forgets the saved progress', () => {
    jumpToAct(dockerChapter, 3);
    jumpToAct(dockerChapter, 0);
    expect(loadProgress(localStorage, 'docker').status).toBe('none');
    expect(jumpedTo('docker')).toBeNull();
  });
});
