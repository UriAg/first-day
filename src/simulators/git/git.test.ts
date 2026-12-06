import { describe, expect, it } from 'vitest';
import { buildMachine, gitWorld } from '../docker/fixture-build';
import { run, type Machine } from '../docker/machine';
import { pushCommit } from './git';
import type { GitWorld } from './types';

const text = (r: { output: { text: string }[] }) => r.output.map((c) => c.text).join('');
const stderr = (r: { output: { stream: string; text: string }[] }) =>
  r.output
    .filter((c) => c.stream === 'stderr')
    .map((c) => c.text)
    .join('');
const plain = (m: Machine, line: string) => run(m, line, {}, { tty: false });

const HEAD = Object.keys(gitWorld().commits)[0] ?? '';
const NEXT = 'c5a09f3' + 'e'.repeat(33);

/** The remote gets a commit (someone else's push) that adds `.dockerignore`. */
function pushed(m: Machine): Machine {
  const git = m.world.git as GitWorld;
  const withCommit: GitWorld = {
    ...git,
    commits: {
      ...git.commits,
      [NEXT]: {
        sha: NEXT,
        parent: HEAD,
        author: { name: 'Nico', email: 'nico@demo.example' },
        date: Date.UTC(2025, 11, 11, 10, 40),
        message: 'api: .dockerignore',
        changes: { 'api/.dockerignore': { content: '.env\n.git\nnode_modules\ndist\n' } },
      },
    },
  };
  return {
    ...m,
    world: { ...m.world, git: pushCommit(withCommit, git.remotes[0]?.url ?? '', NEXT) },
  };
}

describe('git in the clone', () => {
  it('rev-parse --short HEAD and $(…) in a docker build tag', () => {
    const m = buildMachine();
    expect(text(plain(m, 'git rev-parse --short HEAD'))).toBe('b81e4d7\n');
    expect(text(plain(m, 'git rev-parse HEAD'))).toBe(`${HEAD}\n`);
    const r = plain(m, 'docker build -q -t demo-api:$(git rev-parse --short HEAD) .');
    expect(r.exitCode).toBe(0);
    expect(r.machine.world.images[0]?.tags).toEqual(['demo-api:b81e4d7']);
  });

  it('log --oneline with decorations', () => {
    // Piped: no colors (in a terminal git paints the hash and the decorations).
    expect(text(plain(buildMachine(), 'git log --oneline -1 | cat'))).toBe(
      'b81e4d7 (HEAD -> main, origin/main) api: v2\n',
    );
  });

  it('status: clean and up to date', () => {
    expect(text(plain(buildMachine(), 'git status'))).toBe(
      "On branch main\nYour branch is up to date with 'origin/main'.\n\nnothing to commit, working tree clean\n",
    );
  });

  it('pull: nothing new is "Already up to date."', () => {
    expect(text(plain(buildMachine(), 'git pull'))).toBe('Already up to date.\n');
  });

  it('pull brings what the remote has now: files, stat, and HEAD moves', () => {
    const r = plain(pushed(buildMachine()), 'git pull');
    expect(stderr(r)).toBe(
      'From git.demo.example:demo/demo\n   b81e4d7..c5a09f3  main       -> origin/main\n',
    );
    expect(text(r)).toContain(
      'Updating b81e4d7..c5a09f3\nFast-forward\n api/.dockerignore | 4 ++++\n 1 file changed, 4 insertions(+)\n create mode 100644 api/.dockerignore\n',
    );
    expect(text(plain(r.machine, 'cat .dockerignore'))).toBe('.env\n.git\nnode_modules\ndist\n');
    expect(text(plain(r.machine, 'git rev-parse --short HEAD'))).toBe('c5a09f3\n');
  });

  it('outside a working copy: fatal, exit 128', () => {
    const r = plain(buildMachine(), 'cd /tmp 2>&1; cd /home/dev && git status');
    expect(stderr(r)).toContain(
      'fatal: not a git repository (or any of the parent directories): .git\n',
    );
    expect(r.exitCode).toBe(128);
  });

  it('a subcommand outside the scenario gets the simulator message', () => {
    const r = plain(buildMachine(), 'git checkout main');
    expect(stderr(r)).toBe('simulador: git checkout todavía no está disponible.\n');
    expect(r.exitCode).toBe(1);
  });

  it('a build records the commit HEAD was at when it ran', () => {
    const m = plain(pushed(buildMachine()), 'git pull').machine;
    const built = plain(m, 'docker build -q -t demo-api:next .').machine;
    expect(built.world.images[0]?.origin?.commit).toBe(NEXT);
  });
});
