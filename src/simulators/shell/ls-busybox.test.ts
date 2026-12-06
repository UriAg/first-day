import { describe, expect, it } from 'vitest';
import { createFS } from './fs';
import { createShell, execute } from './shell';
import { formatDate } from './builtins/ls';

const NOW = Date.UTC(2026, 11, 11, 9, 30);

describe('ls -l dates', () => {
  it('a file older than six months shows its year instead of the time', () => {
    expect(formatDate(Date.UTC(2025, 7, 14, 16, 2), NOW)).toBe('Aug 14  2025');
    expect(formatDate(Date.UTC(2026, 10, 18, 11, 29), NOW)).toBe('Nov 18 11:29');
  });
});

describe('BusyBox ls -l (Alpine images, act4-13)', () => {
  it('fixed columns: links in 4, owner and group in 8, size in 9', () => {
    const fs = createFS({ '/app/package.json': '{}\n' }, [], {
      '/app': { nlink: 1, mtime: NOW },
      '/app/package.json': { mtime: NOW },
    });
    const state = {
      ...createShell({ user: 'root', host: 'c1', home: '/root', cwd: '/app', fs }),
      toolset: 'busybox' as const,
      now: NOW,
    };
    expect(execute('ls -l', state).stdout).toBe(
      'total 4\n-rw-r--r--    1 root     root             3 Dec 11 09:30 package.json\n',
    );
  });
});
