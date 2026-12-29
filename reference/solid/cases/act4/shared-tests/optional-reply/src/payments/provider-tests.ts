import { describe, expect, test } from 'vitest';
import { sampleOrder } from '../orders/samples';
import type { PaymentProvider, Post } from './payment';

type Reply = Record<string, string>;

/** What each provider answers, in its own words. */
export interface Replies {
  captured: Reply;
  refused: Reply;
  waiting?: Reply;
}

export function testProvider(
  name: string,
  create: (post: Post) => PaymentProvider,
  replies: Replies,
) {
  describe(name, () => {
    test('says paid when the money was captured', () => {
      expect(create(() => replies.captured).charge(sampleOrder)).toBe('paid');
    });

    test('says rejected when there will be no money', () => {
      expect(create(() => replies.refused).charge(sampleOrder)).toBe('rejected');
    });

    test('says pending while the money may still come', () => {
      if (!replies.waiting) return;
      const waiting = replies.waiting;
      expect(create(() => waiting).charge(sampleOrder)).toBe('pending');
    });
  });
}
