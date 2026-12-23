/**
 * B12 (Act 9, P9-2 to P9-5): the host's memory as a whole, the kernel log and the host tools that
 * read them. Formats are checked against reference/outputs/act9-*.txt (Ubuntu 24.04, procps-ng
 * 4.0.4, systemd 255, kernel 6.8).
 */
import { describe, expect, it } from 'vitest';
import { createFS, createShell } from '../shell';
import { COMPOSE_YAML, composeBehaviors, dotenv, emptyWorld, T0 } from './fixture-compose';
import { hostMemory, nextGlobalOom, pressureOf, split } from './hostmem';
import {
  ctimePrefix,
  journalPrefix,
  newKernel,
  renderMessage,
  rfc3339Prefix,
  taskLine,
  uptimePrefix,
} from './kernel';
import { parseJournalTime, renderFree, scaleSize } from './hosttools';
import { advance, composePlan, createMachine, run, type Machine } from './machine';
import { MIB } from './memory';
import type { AppBehavior, Behaviors, Container, HostRam, SimEvent } from './types';

const KB = 1024;

interface Shot {
  stdout: string;
  stderr: string;
  exit: number;
  machine: Machine;
  events: SimEvent[];
}

function sh(machine: Machine, line: string): Shot {
  const result = run(machine, line, {}, { tty: false });
  const text = (stream: string) =>
    result.output
      .filter((c) => c.stream === stream)
      .map((c) => c.text)
      .join('');
  return {
    stdout: text('stdout'),
    stderr: text('stderr'),
    exit: result.exitCode,
    machine: result.machine,
    events: result.events,
  };
}

const byName = (m: Machine, name: string): Container => {
  const found = m.world.containers.find((c) => c.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

/** A small server: 2 GiB, 650 MiB outside the containers, a 400 MiB page cache. */
const RAM: HostRam = {
  system: 650 * MIB,
  pageCache: 400 * MIB,
  hotCache: 300 * MIB,
  unreclaimable: 100 * MIB,
  minFree: 50 * MIB,
  shared: 12 * MIB,
};
const TOTAL = 2048 * MIB;
/** The containers' use at which the global OOM killer runs. */
const THRESHOLD = TOTAL - RAM.system - RAM.unreclaimable;

/** A worker whose memory grows `rate` MiB a second from 61.2 MiB, without a limit of its own. */
function grower(rate: number): AppBehavior {
  return {
    onStart(ctx) {
      ctx.log('Worker started', 'stdout', ctx.world.now + 100);
      return {
        memory: [
          { after: 0, bytes: 61.2 * MIB },
          { after: 600_000, bytes: 61.2 * MIB + rate * MIB * 600 },
        ],
      };
    },
  };
}

/** A database whose threads are MySQL's `connection` (D184). */
const quietDb: AppBehavior = {
  ...composeBehaviors.db,
  usage: () => ({ memory: 300 * MIB, cpu: 0.5, pids: 37 }),
  process: { comm: 'mysqld', uid: 999, thread: 'connection' },
};

function hostShell(yaml = COMPOSE_YAML, sudoer = true) {
  const fs = createFS(
    { '/srv/lumen/compose.yaml': yaml, '/srv/lumen/.env': dotenv('demo-pay-old') },
    ['/tmp', '/home/dev', '/var/log'],
  );
  return {
    ...createShell({ user: 'dev', host: 'prod-01', home: '/home/dev', cwd: '/srv/lumen', fs }),
    sudoer,
  };
}

/** The fixture project on a server with a RAM and kernel model, up at T0 − 1 h. */
function server(
  behaviors: Partial<Behaviors> = {},
  yaml = COMPOSE_YAML,
  withModel = true,
): Machine {
  const start = T0 - 3_600_000;
  const base = { ...emptyWorld(), now: start };
  const world = withModel
    ? {
        ...base,
        host: { names: ['prod-01'], memory: TOTAL, cpus: 2, swap: 0, ram: RAM },
        kernel: newKernel(start - 86_400_000, { at: start, next: 5000, rate: 0.1 }),
      }
    : base;
  const machine = createMachine(hostShell(yaml), world, {
    ...composeBehaviors,
    db: quietDb,
    worker: grower(0),
    ...behaviors,
  } as Behaviors);
  const up = run(machine, 'docker compose up -d', {}, { tty: false });
  if (up.exitCode !== 0) throw new Error(up.output.map((c) => c.text).join(''));
  return up.machine;
}

/** Advances until `name` stops running (in 50 ms steps: a restart comes 100 ms after). */
function untilDeath(machine: Machine, name: string): Machine {
  let m = machine;
  for (let i = 0; i < 4000; i++) {
    if (byName(m, name).state.status !== 'running') return m;
    m = advance(m, 50).machine;
  }
  throw new Error(`${name} did not die`);
}

/**
 * Advances to the next global OOM, with what happened on the way. The prediction is redone after
 * each step: something else may happen first (a job that ends frees its memory).
 */
function untilGlobalOom(machine: Machine): { machine: Machine; events: SimEvent[] } {
  let m = machine;
  const events: SimEvent[] = [];
  for (let i = 0; i < 20; i++) {
    const { now } = m.world;
    const at = nextGlobalOom(m.world, m.behaviors, now, now + 3_600_000);
    if (at === undefined) throw new Error('no global OOM ahead');
    const r = advance(m, at - now);
    m = r.machine;
    events.push(...r.events);
    if (r.events.some((e) => e.type === 'container.oom')) return { machine: m, events };
  }
  throw new Error('the global OOM never came');
}

describe('free (procps-ng 4.0.4)', () => {
  it('scale_size picks the shortest form that fits: 0B, 12Mi, 1.1Gi, 963Mi', () => {
    expect(scaleSize(0)).toBe('0B');
    expect(scaleSize(12 * 1024)).toBe('12Mi');
    expect(scaleSize(1153434)).toBe('1.1Gi');
    expect(scaleSize(986112)).toBe('963Mi');
    expect(scaleSize(8142192)).toBe('7.8Gi');
    expect(scaleSize(1536)).toBe('1.5Mi');
  });

  it("available is free plus 90 % of the cache, and used is total − available (Act 9's 15:20)", () => {
    // Section 12: containers 1,246.6 MiB + 650 MiB, cache 1,126.4 MiB on 8,142,192 kB.
    const ram: HostRam = { ...RAM, pageCache: 1126.4 * MIB, minFree: 66 * MIB };
    const memory = split(8_142_192 * KB, ram, 1246.6 * MIB);
    expect(renderFree(memory, 0, 'h', false)).toBe(
      '               total        used        free      shared  buff/cache   available\n' +
        'Mem:           7.8Gi       2.0Gi       4.8Gi        12Mi       1.1Gi       5.8Gi\n' +
        'Swap:             0B          0B          0B\n',
    );
  });

  it('prints kB by default and MiB with -m, in columns of 12', () => {
    const memory = split(8_142_192 * KB, { ...RAM, pageCache: 1126.4 * MIB }, 1000 * MIB);
    const kb = renderFree(memory, 0, 'k', false).split('\n')[1] ?? '';
    expect(kb.startsWith('Mem:         8142192 ')).toBe(true);
    const mib = renderFree(memory, 0, 'm', true).split('\n');
    expect(mib[1]?.startsWith('Mem:            7951 ')).toBe(true);
    expect(mib[3]?.startsWith('Total:          7951')).toBe(true);
  });

  it('the page cache shrinks to what is left when the containers need the room', () => {
    const memory = split(TOTAL, RAM, THRESHOLD - 10 * MIB);
    expect(memory.cache).toBe(110 * MIB - RAM.minFree);
    expect(memory.free).toBe(RAM.minFree);
  });
});

describe('the host memory model', () => {
  it('a host without a RAM model has no free, no pressure and no global OOM', () => {
    const m = server({}, COMPOSE_YAML, false);
    expect(hostMemory(m.world, m.behaviors)).toBeUndefined();
    expect(pressureOf(m.world, m.behaviors)).toBe(0);
    expect(nextGlobalOom(m.world, m.behaviors, m.world.now, m.world.now + 1e9)).toBeUndefined();
  });

  it('the server thrashes before the global OOM: pressure rises from 0 to 1', () => {
    const m = server({ worker: grower(20) });
    expect(pressureOf(m.world, m.behaviors)).toBe(0);
    // The hot cache stops fitting at containers = total − system − minFree − hotCache.
    const later = advance(m, 40_000).machine;
    const p = pressureOf(later.world, later.behaviors);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(1);
  });

  it('the global OOM killer kills the biggest process when the server runs out', () => {
    const m = server({ worker: grower(50) });
    const r = untilGlobalOom(m);
    const worker = byName(r.machine, 'lumen-worker');
    expect(worker.state.oomKilled).toBe(true);
    expect(worker.state.exitCode).toBe(137);
    expect(r.events).toContainEqual(
      expect.objectContaining({
        type: 'container.oom',
        id: worker.id,
        name: 'lumen-worker',
        cause: 'server',
      }),
    );
    // The database, not the victim, asked for the memory: its thread is the invoker.
    const text = r.machine.world.kernel?.messages.map((x) => x.text).join('\n') ?? '';
    expect(text).toContain('connection invoked oom-killer: gfp_mask=0x140cca');
    expect(text).toMatch(/oom-kill:constraint=CONSTRAINT_NONE,.*global_oom,task_memcg=/);
    expect(text).toMatch(/Out of memory: Killed process \d+ \(node\) total-vm:\d+kB/);
    expect(text).not.toContain('oom_reaper');
  });

  it('the global OOM happens at the same instant whatever the steps of the clock', () => {
    const m = server({ worker: grower(50) });
    const once = advance(m, 60_000).machine;
    let stepped = m;
    for (let i = 0; i < 60; i++) stepped = advance(stepped, 1000).machine;
    expect(byName(stepped, 'lumen-worker').state.finishedAt).toBe(
      byName(once, 'lumen-worker').state.finishedAt,
    );
  });

  it('a policy restart after an OOM keeps FinishedAt and clears OOMKilled and ExitCode', () => {
    const dead = untilGlobalOom(server({ worker: grower(50) })).machine;
    const died = byName(dead, 'lumen-worker').state.finishedAt;
    const back = advance(dead, 500).machine;
    const w = byName(back, 'lumen-worker');
    expect(w.state.status).toBe('running');
    expect(w.state.restartCount).toBe(1);
    expect(w.state.oomKilled).toBe(false);
    expect(w.state.exitCode).toBe(0);
    expect(w.state.finishedAt).toBe(died);
  });
});

describe('the kernel log', () => {
  const message = {
    us: Date.UTC(2025, 11, 18, 14, 52, 31) * 1000 + 418233,
    source: 'kernel',
    text: 'x',
  };

  it('renders the four prefixes as captured (C9-03, C9-07)', () => {
    expect(journalPrefix(message, 'prod-01')).toBe('Dec 18 14:52:31 prod-01 kernel: ');
    expect(ctimePrefix(message)).toBe('[Thu Dec 18 14:52:31 2025] ');
    // Booted Monday 17 November 08:50:00: 2,700,151 s before.
    expect(uptimePrefix(message, Date.UTC(2025, 10, 17, 8, 50))).toBe('[2700151.418233] ');
    expect(rfc3339Prefix(message, 'prod-01')).toBe(
      '2025-12-18T14:52:31.418233+00:00 prod-01 kernel: ',
    );
  });

  it("indents a message's continuation lines under its first (Mem-Info)", () => {
    expect(renderMessage('[    1.000000] ', 'active_anon:1\n active_file:0')).toBe(
      '[    1.000000] active_anon:1\n                active_file:0\n',
    );
  });

  it("prints a task row as the kernel's dump_task does", () => {
    expect(
      taskLine({
        pid: 383127,
        uid: 999,
        tgid: 383127,
        totalVm: 632104,
        rss: 98510,
        anon: 96112,
        file: 2398,
        shmem: 0,
        pgtables: 1077248,
        swap: 0,
        adj: 0,
        comm: 'mysqld',
      }),
    ).toBe(
      '[ 383127]   999 383127   632104    98510    96112     2398         0  1077248        0             0 mysqld',
    );
  });

  it("a container's start and stop leave the bridge's veth lines and systemd's scope lines", () => {
    const m = server();
    const kernel = m.world.kernel?.messages ?? [];
    const texts = kernel.map((x) => x.text);
    expect(
      texts.some((t) =>
        /^br-[0-9a-f]{12}: port \d\(veth[0-9a-f]{7}\) entered forwarding state$/.test(t),
      ),
    ).toBe(true);
    expect(texts.some((t) => /^eth0: renamed from veth[0-9a-f]{7}$/.test(t))).toBe(true);
    expect(
      kernel.some((x) => x.source === 'systemd[1]' && x.text.startsWith('Started docker-')),
    ).toBe(true);
    const stopped = advance(sh(m, 'docker stop lumen-web').machine, 1000).machine;
    const after = stopped.world.kernel?.messages.map((x) => x.text) ?? [];
    expect(after.some((t) => /\(unregistering\): left promiscuous mode$/.test(t))).toBe(true);
    expect(after.some((t) => t.endsWith('.scope: Deactivated successfully.'))).toBe(true);
  });

  it('a container process gets its PID from the host counter, after the last one', () => {
    const m = server();
    const pids = m.world.containers.filter((c) => c.state.pid > 0).map((c) => c.state.pid);
    expect(Math.min(...pids)).toBeGreaterThanOrEqual(5000);
    expect(new Set(pids).size).toBe(pids.length);
  });

  it('the kernel log only grows', () => {
    const m = server({ worker: grower(50) });
    const before = m.world.kernel?.messages ?? [];
    const after = advance(m, 60_000).machine.world.kernel?.messages ?? [];
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.length).toBeGreaterThan(before.length);
  });
});

describe('cgroup OOMs in the kernel log', () => {
  const LIMITED = COMPOSE_YAML.replace(
    '    command: ["node", "dist/worker.js"]\n',
    '    command: ["node", "dist/worker.js"]\n    mem_limit: 256m\n',
  );

  it('a container reaching its own limit: its process invokes, CONSTRAINT_MEMCG (C9-14)', () => {
    const m = untilDeath(server({ worker: grower(50) }, LIMITED), 'lumen-worker');
    const text = m.world.kernel?.messages.map((x) => x.text).join('\n') ?? '';
    expect(text).toContain('node invoked oom-killer: gfp_mask=0xcc0(GFP_KERNEL), order=0');
    expect(text).toMatch(/memory: usage 262144kB, limit 262144kB, failcnt \d+/);
    expect(text).toContain(' mem_cgroup_out_of_memory+0x145/0x170');
    expect(text).toMatch(
      /oom-kill:constraint=CONSTRAINT_MEMCG,.*cpuset=docker-[0-9a-f]{64}\.scope,/,
    );
    expect(text).toMatch(/Memory cgroup out of memory: Killed process \d+ \(node\)/);
  });

  it('docker update below the usage kills at once with systemd as the invoker (C9-06)', () => {
    const m = server({ worker: grower(10) });
    const grown = advance(m, 30_000).machine;
    const r = sh(grown, 'docker update --memory 100m --memory-swap 100m lumen-worker');
    expect(r.exit).toBe(0);
    const w = byName(r.machine, 'lumen-worker');
    expect(w.state.oomKilled).toBe(true);
    expect(w.state.status).toBe('restarting');
    expect(r.events).toContainEqual(
      expect.objectContaining({
        type: 'container.oom',
        id: w.id,
        name: 'lumen-worker',
        cause: 'update',
      }),
    );
    const text = r.machine.world.kernel?.messages.map((x) => x.text).join('\n') ?? '';
    expect(text).toContain('systemd invoked oom-killer: gfp_mask=0xcc0(GFP_KERNEL)');
    expect(text).toContain('Comm: systemd Not tainted');
    expect(text).toContain(' memory_max_write+0x11c/0x1f0');
    expect(text).toMatch(/memory: usage \d+kB, limit 102400kB, failcnt 0/);
    expect(text).toContain('swap: usage 0kB, limit 9007199254740988kB, failcnt 0');
    expect(text).toContain('cpuset=init.scope');
  });

  it('-m alone on a container without limits keeps the conflict error', () => {
    const r = sh(server(), 'docker update -m 100m lumen-worker');
    expect(r.exit).toBe(1);
    expect(r.stderr).toContain(
      'Memory limit should be smaller than already set memoryswap limit, update the memoryswap at the same time',
    );
  });

  it('updating a Restarting container works: the next start has the new limit', () => {
    const dead = untilDeath(server({ worker: grower(50) }, LIMITED), 'lumen-worker');
    expect(byName(dead, 'lumen-worker').state.status).toBe('restarting');
    const r = sh(dead, 'docker update --memory 512m --memory-swap 512m lumen-worker');
    expect(r.exit).toBe(0);
    expect(byName(r.machine, 'lumen-worker').config.memoryLimit).toBe(512 * MIB);
  });
});

describe('host tools', () => {
  it('free -h prints the table and reports what it measured', () => {
    const r = sh(server(), 'free -h');
    expect(r.exit).toBe(0);
    expect(r.stdout.split('\n')[0]).toBe(
      '               total        used        free      shared  buff/cache   available',
    );
    expect(r.stdout).toMatch(/^Mem: {11}2\.0Gi /m);
    expect(r.stdout).toContain('Swap:             0B          0B          0B\n');
    expect(r.events.some((e) => e.type === 'memory.free')).toBe(true);
  });

  it('without the model the shell answers as before (free not simulated)', () => {
    const r = sh(server({}, COMPOSE_YAML, false), 'free -h');
    expect(r.exit).toBe(127);
  });

  it('dmesg and journalctl without sudo are refused as on Ubuntu 24.04 (C9-07)', () => {
    const m = server();
    const d = sh(m, 'dmesg');
    expect([d.exit, d.stderr]).toEqual([
      1,
      'dmesg: read kernel buffer failed: Operation not permitted\n',
    ]);
    const j = sh(m, 'journalctl -k');
    expect(j.exit).toBe(1);
    expect(j.stdout).toBe('');
    expect(j.stderr).toBe(
      'Hint: You are currently not seeing messages from other users and the system.\n' +
        "      Users in groups 'adm', 'systemd-journal' can see all messages.\n" +
        '      Pass -q to turn off this notice.\n' +
        'No journal files were opened due to insufficient permissions.\n',
    );
    expect(sh(m, 'journalctl -k -q').stderr).toBe(
      'No journal files were opened due to insufficient permissions.\n',
    );
  });

  it('kern.log is syslog:adm 640: cat, grep and tail are refused with their own codes', () => {
    const m = server();
    const cat = sh(m, 'cat /var/log/kern.log');
    expect([cat.exit, cat.stderr]).toEqual([1, 'cat: /var/log/kern.log: Permission denied\n']);
    const grep = sh(m, 'grep oom /var/log/kern.log');
    expect([grep.exit, grep.stderr]).toEqual([2, 'grep: /var/log/kern.log: Permission denied\n']);
    const tail = sh(m, 'tail /var/log/kern.log');
    expect([tail.exit, tail.stderr]).toEqual([
      1,
      "tail: cannot open '/var/log/kern.log' for reading: Permission denied\n",
    ]);
    const ls = sh(m, 'ls -l /var/log/kern.log');
    expect(ls.stdout).toMatch(/^-rw-r----- 1 syslog adm /);
  });

  it('with sudo, the four renderings show the same kill line', () => {
    const m = advance(server({ worker: grower(50) }), 60_000).machine;
    const journal = sh(m, 'sudo journalctl -k --no-pager');
    expect(journal.stdout).toMatch(
      /^\w{3} \d{2} \d{2}:\d{2}:\d{2} prod-01 kernel: Out of memory: Killed process/m,
    );
    const read = journal.events.find((e) => e.type === 'kernel.read');
    expect(read && 'kills' in read ? read.kills : 0).toBeGreaterThan(0);
    expect(sh(m, 'sudo dmesg -T').stdout).toMatch(
      /^\[\w{3} \w{3} [ \d]\d \d{2}:\d{2}:\d{2} \d{4}\] Out of memory: Killed/m,
    );
    expect(sh(m, 'sudo dmesg').stdout).toMatch(/^\[ *\d+\.\d{6}\] Out of memory: Killed/m);
    expect(sh(m, 'sudo grep "Killed process" /var/log/kern.log').stdout).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}\+00:00 prod-01 kernel: Out of memory: Killed process/,
    );
  });

  it('journalctl without -k adds systemd scope lines; -g is case-sensitive with capitals', () => {
    const m = advance(server({ worker: grower(50) }), 60_000).machine;
    expect(sh(m, 'sudo journalctl -k').stdout).not.toContain('systemd[1]');
    expect(sh(m, 'sudo journalctl').stdout).toContain('systemd[1]: docker-');
    expect(sh(m, 'sudo journalctl').stdout).toContain(
      '.scope: A process of this unit has been killed by the OOM killer.',
    );
    expect(sh(m, 'sudo journalctl -k -g oom').stdout).toContain('Out of memory');
    const upper = sh(m, 'sudo journalctl -k --grep OOM');
    expect([upper.exit, upper.stdout]).toEqual([0, '-- No entries --\n']);
  });

  it('journalctl -n, --since and --until select entries', () => {
    const m = advance(server(), 1000).machine;
    const last = sh(m, 'sudo journalctl -k -n 2').stdout.trimEnd().split('\n');
    expect(last).toHaveLength(2);
    expect(sh(m, 'sudo journalctl -k --since "2030-01-01"').stdout).toBe('-- No entries --\n');
    const bad = sh(m, 'sudo journalctl -k --since ayer');
    expect([bad.exit, bad.stderr]).toEqual([1, 'Failed to parse timestamp: ayer\n']);
    expect(parseJournalTime('2025-12-18 14:52', 0)).toBe(Date.UTC(2025, 11, 18, 14, 52));
    expect(parseJournalTime('1 hour ago', 7_200_000)).toBe(3_600_000);
  });

  it('tools the act does not model answer honestly, never command not found', () => {
    const m = server();
    for (const line of [
      'top',
      'htop',
      'ps aux',
      'vmstat 1',
      'swapon --show',
      'uptime',
      'docker top lumen-db',
      'cat /proc/meminfo',
      'cat /proc/pressure/memory',
      'ls /sys/fs/cgroup/system.slice',
    ]) {
      const r = sh(m, line);
      expect(r.exit, line).toBe(1);
      expect(r.stderr, line).toMatch(
        /^simulador: .* todavía no está disponible: probá free -h o docker stats --no-stream\.\n$/,
      );
    }
    const unit = sh(m, 'sudo journalctl -u docker');
    expect(unit.stderr).toBe(
      'simulador: journalctl -u todavía no está disponible: probá sudo journalctl -k.\n',
    );
  });

  it('rebooting or shutting down the server never runs', () => {
    const m = server();
    for (const line of [
      'sudo reboot',
      'sudo shutdown -r now',
      'sudo poweroff',
      'sudo systemctl reboot',
    ]) {
      const r = sh(m, line);
      expect(r.exit, line).toBe(1);
      expect(r.stderr, line).toMatch(/^simulador: /);
      expect(
        r.machine.world.containers.every((c) => c.state.status === byName(m, c.name).state.status),
      ).toBe(true);
    }
  });
});

describe('docker stats --format (C9-02)', () => {
  it('table with Name, MemUsage, MemPerc and CPUPerc prints its own headers', () => {
    const r = sh(
      server(),
      'docker stats --no-stream --format "table {{.Name}}\\t{{.MemUsage}}\\t{{.MemPerc}}\\t{{.CPUPerc}}"',
    );
    expect(r.exit).toBe(0);
    const lines = r.stdout.split('\n');
    expect(lines[0]).toMatch(/^NAME {3,}MEM USAGE \/ LIMIT {3}MEM % {5}CPU %$/);
    expect(lines.some((l) => /^lumen-db +300MiB \/ 2GiB +14\.65% +\d+\.\d{2}%$/.test(l))).toBe(
      true,
    );
    expect(r.events).toContainEqual(expect.objectContaining({ type: 'memory.stats' }));
  });

  it('a plain template prints one line per container; .Container is the name given', () => {
    const r = sh(
      server(),
      'docker stats --no-stream --format "{{.Container}} {{.MemUsage}}" lumen-db',
    );
    expect(r.stdout).toBe('lumen-db 300MiB / 2GiB\n');
  });
});

describe('the plan of a Compose command (P9-15)', () => {
  it('lists what would change without changing anything', () => {
    const m = server();
    const edited = {
      ...m,
      host: {
        ...m.host,
        fs: createFS(
          {
            '/srv/lumen/compose.yaml': COMPOSE_YAML.replace(
              'container_name: lumen-api\n',
              'container_name: lumen-api\n    mem_limit: 512m\n',
            ),
            '/srv/lumen/.env': dotenv('demo-pay-old'),
          },
          ['/tmp', '/home/dev', '/var/log'],
        ),
      },
    };
    const plan = composePlan(edited, 'docker compose up -d api');
    expect(plan).toEqual([
      {
        project: 'lumen',
        service: 'api',
        name: 'lumen-api',
        action: 'recreate',
        image: byName(m, 'lumen-api').image,
      },
    ]);
    // The machine itself did not move.
    expect(byName(edited, 'lumen-api').id).toBe(byName(m, 'lumen-api').id);
  });
});

describe('restart timing on a kernel host (C9-04)', () => {
  it("a policy restart starts runc's process 0.341 s after the death, not 0.1 s", () => {
    const dead = untilGlobalOom(server({ worker: grower(50) })).machine;
    const w = byName(dead, 'lumen-worker');
    expect(w.state.restartAt).toBe(w.state.finishedAt + 100 + 241);
  });
});
