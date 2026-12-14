import { describe, expect, it } from 'vitest';
import { writtenBy } from './logs';
import type { Container, LogLine } from './types';

const line = (time: number, text: string): LogLine => ({ time, stream: 'stdout', text });
const withLogs = (logs: LogLine[]) => ({ logs }) as unknown as Container;

describe('writtenBy: what a container has written by now', () => {
  it('a start laid out ahead: only the lines whose time has come', () => {
    const c = withLogs([line(0, 'init'), line(5_000, 'temporary ready'), line(15_000, 'ready')]);
    expect(writtenBy(c, 6_000).map((l) => l.text)).toEqual(['init', 'temporary ready']);
    expect(writtenBy(c, 15_000)).toHaveLength(3);
  });

  it('lines a few ms ahead followed by one written now: all written (the file is in order)', () => {
    const c = withLogs([line(10, 'nginx start'), line(12, 'workers'), line(0, 'GET /')]);
    expect(writtenBy(c, 0)).toHaveLength(3);
  });
});
