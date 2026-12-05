// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { loadChatTimes, saveChatTimes } from './chatTimes';

describe('the saved chat times', () => {
  beforeEach(() => localStorage.clear());

  it('come back by seq', () => {
    saveChatTimes('docker', { 3: '09:41', 7: '09:52' });
    expect(loadChatTimes('docker')).toEqual({ 3: '09:41', 7: '09:52' });
  });

  it('are empty when missing or broken', () => {
    expect(loadChatTimes('docker')).toEqual({});
    localStorage.setItem('primer-dia.chat-times.docker', '{nope');
    expect(loadChatTimes('docker')).toEqual({});
  });
});
