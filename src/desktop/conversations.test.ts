import { describe, expect, it } from 'vitest';
import type { Company } from '../companies';
import { conversationOf, latestSeqs, senderOf, unreadCounts, type Team } from './conversations';
import type { PlayedMessage } from './useMissions';

const look = { initials: 'XX', color: '#000' };
const company: Company = {
  slug: 'toy',
  name: 'Toy',
  business: 'juguetes',
  color: '#000',
  machine: 'Notebook de Toy',
  user: 'dev',
  people: {
    ana: { id: 'ana', name: 'Ana', title: 'Tech lead', ...look },
    beto: { id: 'beto', name: 'Beto', title: 'Dev', ...look },
  },
  channels: { team: { id: 'devs', name: 'Devs', subtitle: 'Todos', ...look } },
  sites: {},
};
const team: Team = { company, lead: 'ana' };

const said = (seq: number, from: string, to?: string): PlayedMessage => ({
  seq,
  from,
  text: `m${seq}`,
  time: '09:00',
  ...(to ? { to } : {}),
});
const played = [said(1, 'ana'), said(2, 'me'), said(3, 'beto', 'devs'), said(4, 'beto', 'devs')];

describe('the company chat', () => {
  it('a message goes to its channel, its author, or the person the user answered', () => {
    expect(conversationOf(team, { from: 'beto', to: 'devs' })).toBe('devs');
    expect(conversationOf(team, { from: 'beto' })).toBe('beto');
    expect(conversationOf(team, { from: 'me', to: 'beto' })).toBe('beto');
    expect(conversationOf(team, { from: 'me' })).toBe('ana');
  });

  it('names the sender, and the channel if it was said in one', () => {
    expect(senderOf(team, { from: 'beto' })).toBe('Beto');
    expect(senderOf(team, { from: 'beto', to: 'devs' })).toBe('Beto · Devs');
  });

  it('counts as unread what came after the last one read, except in the conversation in front', () => {
    expect(latestSeqs(team, played)).toEqual({ ana: 1, devs: 4 });
    expect(unreadCounts(team, played, {}, null)).toEqual({ ana: 1, beto: 0, devs: 2 });
    expect(unreadCounts(team, played, { devs: 3 }, null)).toEqual({ ana: 1, beto: 0, devs: 1 });
    expect(unreadCounts(team, played, {}, 'devs')).toEqual({ ana: 1, beto: 0, devs: 0 });
  });
});
