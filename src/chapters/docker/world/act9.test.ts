/**
 * The Act 9 snapshot (section 12, "The Act 9 snapshot") and the apps it runs: the v2.2 sending
 * carts, recos's two caches, the thrash and the server-wide OOM of 14:52.
 */
import { describe, expect, it } from 'vitest';
import {
  advance,
  composePlan,
  MIB,
  networkStatusOf,
  run,
  type Container,
  type Machine,
} from '../../../simulators/docker';
import { lumenBuildHooks } from '../apps/build';
import {
  RECOS_BOUNDED_MEMORY,
  RECOS_GROWTH_PER_MIN,
  RECOS_START_MEMORY,
  logQueryTimeout,
} from '../apps/lumen';
import { ACT9_START, PROD_BOOT, act9Prod, act9Staging } from './act9';
import { PROD_SUDOER } from './act8';
import {
  RECOS_CACHE_COMMIT,
  RECOS_SERVERS,
  V22_COMMIT,
  boundedCacheCommit,
  fullSha,
} from './clone';
import { COMPOSE_PATH, applyEffect } from './effects';

const at = (h: number, m: number, s = 0) => Date.UTC(2025, 11, 18, h, m, s);

function sh(machine: Machine, line: string) {
  const r = run(machine, line, {}, { tty: false });
  const text = (stream: string) =>
    r.output
      .filter((c) => c.stream === stream)
      .map((c) => c.text)
      .join('');
  return {
    stdout: text('stdout'),
    stderr: text('stderr'),
    exit: r.exitCode,
    machine: r.machine,
    events: r.events,
  };
}

const byName = (m: Machine, name: string): Container => {
  const found = m.world.containers.find((c) => c.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

/** A log line's text without Nest's colours. */
const plain = (text: string) => text.replaceAll(String.fromCharCode(27), '').replace(/\[\d+m/g, '');

describe('Act 9 snapshot: prod-01 at Thursday 15:20', () => {
  const m = act9Prod();
  const recos = byName(m, 'lumen-recos');

  it('is Thursday 15:20:00 with dev as a sudoer', () => {
    expect(m.world.now).toBe(ACT9_START);
    expect(m.host.sudoer).toBe(true);
    expect(PROD_SUDOER.act9).toBe(true);
    expect(act9Staging().host.sudoer).toBe(false);
  });

  it('recos runs 8a4c1f9 and was restarted once by its policy at about 14:52', () => {
    expect(recos.image).toBe('lumen-recos:8a4c1f9');
    expect(recos.behavior).toBe('recos-cache');
    expect(recos.state.restartCount).toBe(1);
    expect(recos.state.startedAt).toBeGreaterThan(at(14, 52, 20));
    expect(recos.state.startedAt).toBeLessThan(at(14, 52, 40));
    // Docker forgets why, not when (C9-04).
    expect(recos.state.oomKilled).toBe(false);
    expect(recos.state.exitCode).toBe(0);
    expect(recos.state.finishedAt).toBeLessThan(recos.state.startedAt);
    expect(recos.state.startedAt - recos.state.finishedAt).toBeLessThan(1000);
    expect(recos.config.memoryLimit).toBe(0);
  });

  it('the v2.2 and the worker run 3d8f0a6 since 10:00, the rest as Act 8 left them', () => {
    const api = byName(m, 'lumen-api');
    expect(api.image).toBe('lumen-api:3d8f0a6');
    expect(api.behavior).toBe('api-v22');
    expect(api.state.startedAt).toBeGreaterThanOrEqual(at(10, 0));
    expect(api.state.startedAt).toBeLessThan(at(10, 1));
    expect(byName(m, 'lumen-db').state.restartCount).toBe(0);
    expect(byName(m, 'lumen-migrations').state.status).toBe('exited');
    expect(byName(m, 'lumen-worker').config.memoryLimit).toBe(512 * MIB);
  });

  it('D211, D219: everything on the network `lumen`; db and redis created Monday 09:36, up since M7.4’s move at 10:05', () => {
    expect(m.world.networks.map((n) => n.name)).not.toContain('lumen_default');
    for (const c of m.world.containers) {
      expect(networkStatusOf(m.world, c).name, c.name).toBe('lumen');
    }
    for (const name of ['lumen-db', 'lumen-redis']) {
      expect(new Date(byName(m, name).state.startedAt).toISOString().slice(0, 16), name).toBe(
        '2025-12-15T10:05',
      );
      expect(new Date(byName(m, name).created).toISOString().slice(0, 16), name).toBe(
        '2025-12-15T09:36',
      );
    }
    const ps = sh(m, 'docker ps').stdout;
    expect(ps).toMatch(/3 days ago +Up 3 days +3306\/tcp, 33060\/tcp +lumen-db\n/);
    expect(ps).toMatch(/Up 3 days +6379\/tcp +lumen-redis\n/);
  });

  it("docker stats shows recos at about 656.9 MiB of the server's 7.765GiB", () => {
    const r = sh(m, 'docker stats --no-stream');
    const row = r.stdout.split('\n').find((l) => l.includes('lumen-recos')) ?? '';
    const used = Number(/ ([\d.]+)MiB \/ 7\.765GiB/.exec(row)?.[1]);
    expect(used).toBeGreaterThan(650);
    expect(used).toBeLessThan(664);
  });

  it('free -h shows the section 12 figures', () => {
    expect(sh(m, 'free -h').stdout).toBe(
      '               total        used        free      shared  buff/cache   available\n' +
        'Mem:           7.8Gi       2.0Gi       4.8Gi        12Mi       1.1Gi       5.8Gi\n' +
        'Swap:             0B          0B          0B\n',
    );
  });

  it('the kernel log has the global OOM block once, invoked by a MySQL connection thread', () => {
    const r = sh(m, 'sudo journalctl -k --no-pager');
    expect(r.exit).toBe(0);
    const kills = r.stdout.split('\n').filter((l) => l.includes('Killed process'));
    expect(kills).toHaveLength(1);
    expect(kills[0]).toMatch(
      /^Dec 18 14:52:\d\d prod-01 kernel: Out of memory: Killed process \d+ \(node\) total-vm:\d+kB, anon-rss:\d+kB/,
    );
    const rss = Number(/anon-rss:(\d+)kB/.exec(kills[0] ?? '')?.[1]);
    // About 6,590 MiB (section 12: 6,748,160 kB).
    expect(rss / 1024).toBeGreaterThan(6550);
    expect(rss / 1024).toBeLessThan(6620);
    expect(r.stdout).toMatch(/kernel: connection invoked oom-killer: gfp_mask=0x140cca/);
    expect(r.stdout).toContain(`cpuset=docker-${byName(m, 'lumen-db').id}.scope`);
    expect(r.stdout).toContain(`task_memcg=/system.slice/docker-${recos.id}.scope`);
  });

  it("dmesg counts the seconds from prod-01's boot (Monday 17 November 08:50)", () => {
    const line =
      sh(m, 'sudo dmesg')
        .stdout.split('\n')
        .find((l) => l.includes('Killed process')) ?? '';
    const seconds = Number(/^\[ *(\d+)\.\d{6}\]/.exec(line)?.[1]);
    expect(seconds).toBe(Math.floor((recos.state.finishedAt - PROD_BOOT) / 1000));
  });

  it("recos's logs show both runs, with no error between them", () => {
    const logs = sh(m, 'docker logs lumen-recos').stdout.split('\n');
    expect(
      logs.filter((l) => l === 'LOG [Recos] listening on 4000 (response cache on)'),
    ).toHaveLength(2);
    const t = sh(m, 'docker logs -t lumen-recos').stdout;
    expect(t).toMatch(
      /^2025-12-18T14:52:\d\d\.\d{9}Z LOG \[Recos\] listening on 4000 \(response cache on\)$/m,
    );
  });

  it('six checkouts timed out between 14:31 and 14:52, with the Database timeout line', () => {
    const api = byName(m, 'lumen-api');
    const timeouts = api.logs.filter((l) =>
      plain(l.text).includes('[Database] Query timeout after 10000ms'),
    );
    expect(timeouts).toHaveLength(6);
    for (const l of timeouts) {
      expect(l.stream).toBe('stderr');
      expect(l.time).toBeGreaterThan(at(14, 31));
      expect(l.time).toBeLessThan(at(14, 53));
    }
    expect(
      api.logs.filter((l) => plain(l.text).includes('POST /checkout 500 10004ms')),
    ).toHaveLength(6);
  });

  it('the API saw ECONNRESET then ECONNREFUSED at the kill, never ENOTFOUND recos', () => {
    const api = byName(m, 'lumen-api');
    const errors = api.logs
      .filter((l) => plain(l.text).includes('[RecosClient]'))
      .map((l) => plain(l.text));
    expect(errors.some((e) => e.endsWith('read ECONNRESET'))).toBe(true);
    expect(errors.some((e) => e.endsWith(`connect ECONNREFUSED ${recos.ipAddress}:4000`))).toBe(
      true,
    );
    expect(errors.some((e) => e.includes('ENOTFOUND recos'))).toBe(false);
  });

  it('recos keeps growing 22.4 MiB a minute while the v2.2 sends carts', () => {
    const a = sh(m, 'docker stats --no-stream lumen-recos').stdout;
    const later = advance(m, 60_000).machine;
    const b = sh(later, 'docker stats --no-stream lumen-recos').stdout;
    const mib = (s: string) => Number(/ ([\d.]+)MiB \//.exec(s)?.[1]);
    expect(mib(b) - mib(a)).toBeCloseTo(RECOS_GROWTH_PER_MIN / MIB, 0);
  });

  it('recos stops growing while no v2.2 runs', () => {
    const stopped = advance(sh(m, 'docker stop lumen-api').machine, 5_000).machine;
    const a = sh(stopped, 'docker stats --no-stream lumen-recos').stdout;
    const b = sh(advance(stopped, 120_000).machine, 'docker stats --no-stream lumen-recos').stdout;
    const row = (s: string) => / ([\d.]+)MiB \//.exec(s)?.[1];
    expect(row(b)).toBe(row(a));
  });

  it('capping recos below its use kills it at once, and the policy brings it back capped', () => {
    const r = sh(m, 'docker update --memory 512m --memory-swap 512m lumen-recos');
    expect(r.exit).toBe(0);
    expect(r.events).toContainEqual(
      expect.objectContaining({
        type: 'container.oom',
        id: recos.id,
        name: 'lumen-recos',
        cause: 'update',
      }),
    );
    const back = advance(r.machine, 1000).machine;
    const c = byName(back, 'lumen-recos');
    expect(c.state.status).toBe('running');
    expect(c.state.restartCount).toBe(2);
    const stats = sh(back, 'docker stats --no-stream lumen-recos').stdout;
    expect(stats).toMatch(/ 4\d\.\d+MiB \/ 512MiB/);
  });

  it('the server-wide OOM comes again if nothing is done (about 292 minutes after 14:52)', () => {
    const later = advance(m, at(19, 50) - m.world.now).machine;
    expect(byName(later, 'lumen-recos').state.restartCount).toBe(2);
  });

  it("guard 8's plan: a named up without --no-deps would recreate db and redis after M9.4's edit", () => {
    const edited = {
      ...m,
      host: {
        ...m.host,
        fs: applyEffect(m.host.fs, 'compose.recos-f2d7a60', m.world.now),
      },
    };
    const content = edited.host.fs;
    expect(content).toBeDefined();
    const plan = composePlan(
      sh(edited, 'cd /srv/lumen').machine,
      'docker compose up -d --no-deps api',
    );
    expect(plan.map((s) => s.service)).not.toContain('db');
    expect(plan.map((s) => s.service)).not.toContain('redis');
    expect(COMPOSE_PATH).toBe('/srv/lumen/compose.yaml');
  });

  it('compose up pulls a missing image before touching anything, and an unpullable one stops it', () => {
    const edited = {
      ...m,
      host: { ...m.host, fs: applyEffect(m.host.fs, 'compose.recos-f2d7a60', m.world.now) },
    };
    const inDir = sh(edited, 'cd /srv/lumen').machine;
    const expected =
      ' Image lumen-recos:f2d7a60 Pulling \n' +
      " Image lumen-recos:f2d7a60 Error pull access denied for lumen-recos, repository does not exist or may require 'docker login'\n" +
      "Error response from daemon: pull access denied for lumen-recos, repository does not exist or may require 'docker login'\n";
    for (const line of ['docker compose up -d', 'docker compose up -d recos']) {
      const r = sh(inDir, line);
      expect(r.exit).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toBe(expected);
      expect(r.machine.world.containers).toEqual(inDir.world.containers);
      expect(r.machine.world.now - inDir.world.now).toBe(1000);
      expect(r.events.some((e) => e.type.startsWith('container.'))).toBe(false);
    }
  });

  it('memory and kernel events carry the host clock when they happened', () => {
    for (const line of ['docker stats --no-stream', 'free -h', 'sudo dmesg -T']) {
      const r = sh(m, line);
      const e = r.events.find((x) =>
        ['memory.stats', 'memory.free', 'kernel.read'].includes(x.type),
      );
      expect(e && 'at' in e ? e.at : undefined).toBe(m.world.now);
    }
  });
});

describe('Act 9 apps and repository', () => {
  it("recos's server.js has the SIGTERM handler since a41c6d2 (D185)", () => {
    for (const server of [RECOS_SERVERS.cache, RECOS_SERVERS.bounded]) {
      expect(server).toContain("process.on('SIGTERM', () => process.exit(0));");
    }
  });

  it("8a4c1f9 and f2d7a60 are Nico's, touching recos/server.js only", () => {
    expect(RECOS_CACHE_COMMIT.sha).toBe(fullSha('8a4c1f9'));
    expect(RECOS_CACHE_COMMIT.date).toBe(Date.UTC(2025, 11, 17, 16, 38, 12));
    expect(Object.keys(RECOS_CACHE_COMMIT.changes)).toEqual(['recos/server.js']);
    const bounded = boundedCacheCommit(Date.UTC(2025, 11, 18, 15, 50));
    expect(bounded.date).toBe(Date.UTC(2025, 11, 18, 15, 48));
    expect(bounded.message).toBe('recos: caché acotada (500 entradas) y sin copiar el catálogo');
    expect(RECOS_SERVERS.cache).toContain(
      "console.log('LOG [Recos] listening on 4000 (response cache on)')",
    );
    expect(RECOS_SERVERS.bounded).toContain('const MAX = 500;');
    expect(RECOS_SERVERS.bounded).toContain('cache.clear();');
    expect(RECOS_SERVERS.bounded).toContain('remember(key, body);');
    expect(RECOS_SERVERS.bounded).not.toContain('catalog: Buffer.from');
  });

  it("the build picks recos's behavior from its server.js", () => {
    const image = (server: string) =>
      lumenBuildHooks.image?.({
        rootfs: {
          files: { '/app/server.js': server, '/app/package.json': '{"name":"lumen-recos"}' },
        },
      } as never);
    expect(image(RECOS_SERVERS.cache)?.apps?.[0]?.behavior).toBe('recos-cache');
    expect(image(RECOS_SERVERS.bounded)?.apps?.[0]?.behavior).toBe('recos-bounded');
    expect(image('http.createServer()')?.apps?.[0]?.behavior).toBe('recos');
  });

  it('f2d7a60 starts at 41.6 MiB and stays at 44.8 MiB from 30 s on', () => {
    expect(RECOS_START_MEMORY).toBe(41.6 * MIB);
    expect(RECOS_BOUNDED_MEMORY).toBe(44.8 * MIB);
    const m = act9Prod();
    const recos = byName(m, 'lumen-recos');
    const swapped: Machine = {
      ...m,
      world: {
        ...m.world,
        containers: m.world.containers.map((c) =>
          c.id === recos.id ? { ...c, behavior: 'recos-bounded' } : c,
        ),
      },
    };
    const restarted = sh(swapped, 'docker restart lumen-recos').machine;
    const early = sh(
      advance(restarted, 1_000).machine,
      'docker stats --no-stream lumen-recos',
    ).stdout;
    expect(early).toMatch(/ 4[12]\.\d+MiB \//);
    const later = advance(restarted, 120_000).machine;
    expect(sh(later, 'docker stats --no-stream lumen-recos').stdout).toContain(
      ' 44.8MiB / 7.765GiB',
    );
    expect(
      sh(advance(later, 600_000).machine, 'docker stats --no-stream lumen-recos').stdout,
    ).toContain(' 44.8MiB / 7.765GiB');
  });
});

describe('the API timeout line (P9-10)', () => {
  it("logs Database's timeout on stderr and the request's 500 after 10004 ms", () => {
    const lines: { text: string; stream: string | undefined; at: number | undefined }[] = [];
    const ctx = {
      log: (text: string, stream?: string, at?: number) => lines.push({ text, stream, at }),
    };
    logQueryTimeout(ctx as never, Date.UTC(2025, 11, 17, 9, 31));
    expect(lines.map((l) => [plain(l.text).replace(/^.*?(ERROR|LOG) /, '$1 '), l.stream])).toEqual([
      ['ERROR [Database] Query timeout after 10000ms', 'stderr'],
      ['LOG [HTTP] POST /checkout 500 10004ms', 'stdout'],
    ]);
  });
});

describe("section 12's figures at the 14:52 OOM", () => {
  const m = act9Prod();
  const recos = byName(m, 'lumen-recos');
  const nanos = (t: string) => sh(m, `docker inspect -f '{{${t}}}' lumen-recos`).stdout.trim();

  it('dockerd sees the death at 14:52:31.4… and the policy starts recos at 14:52:31.7…', () => {
    expect(nanos('.State.FinishedAt')).toMatch(/^2025-12-18T14:52:31\.419\d{6}Z$/);
    expect(nanos('.State.StartedAt')).toMatch(/^2025-12-18T14:52:31\.760\d{6}Z$/);
  });

  it('recos listens again at 14:52:32.104', () => {
    expect(sh(m, 'docker logs -t lumen-recos').stdout).toMatch(
      /^2025-12-18T14:52:32\.104\d{6}Z LOG \[Recos\] listening on 4000 \(response cache on\)$/m,
    );
  });

  it('the kernel stamps the block at 14:52:31.418233 in all four renderings', () => {
    const invoked = (line: string) =>
      sh(m, line)
        .stdout.split('\n')
        .find((l) => l.includes('invoked oom-killer'));
    expect(invoked('sudo dmesg')).toMatch(/^\[2700151\.418233\] connection invoked/);
    expect(invoked('sudo dmesg -T')).toMatch(/^\[Thu Dec 18 14:52:31 2025\] connection invoked/);
    expect(invoked('sudo journalctl -k')).toMatch(/^Dec 18 14:52:31 prod-01 kernel: connection/);
    expect(invoked('sudo cat /var/log/kern.log')).toMatch(
      /^2025-12-18T14:52:31\.418233\+00:00 prod-01 kernel: connection invoked/,
    );
  });

  it("the block's PIDs and the victim's fixed figures are section 12's", () => {
    const text = sh(m, 'sudo journalctl -k').stdout;
    expect(text).toContain('kernel: CPU: 1 PID: 405871 Comm: connection Not tainted');
    expect(text).toContain(`task=node,pid=405642,uid=1000`);
    expect(text).toMatch(
      /Killed process 405642 \(node\) total-vm:\d+kB, anon-rss:\d+kB, file-rss:2304kB, shmem-rss:0kB, UID:1000 pgtables:13500kB oom_score_adj:0/,
    );
    for (const row of [
      '[ 383214]   999 383214    13612     2517     1950      567         0   106496        0             0 redis-server',
      '[ 398104]     0 398104     2911      812      310      502         0    65536        0             0 nginx',
      '[    812]     0   812   614322    21043    18120     2923         0   389120        0          -999 containerd',
    ]) {
      expect(text).toContain(row);
    }
    expect(recos.state.pid).not.toBe(405642);
  });

  it('the worker shows 64.3MiB / 512MiB (12.56%) on the v2.2', () => {
    expect(sh(m, 'docker stats --no-stream lumen-worker').stdout).toMatch(
      /64\.3MiB \/ 512MiB +12\.56%/,
    );
  });

  it('recos shows 656.9MiB at 15:20:00', () => {
    expect(sh(m, 'docker stats --no-stream lumen-recos').stdout).toContain('656.9MiB / 7.765GiB');
  });

  it("3d8f0a6's recos client sends the visitor's cart", () => {
    const client = V22_COMMIT.changes['api/src/recos/recos.client.ts']?.content ?? '';
    expect(client).toContain('// lumen-api 3d8f0a6');
    expect(client).toContain("/recs?product=${product}&cart=${cart.join(',')}");
  });
});
