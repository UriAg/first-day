/**
 * The simulator side of Act 3 over the chapter's own apps: the night of the worker's loop (from
 * the midnight batch to Wednesday 09:00), its memory and its fix, the email queue in Redis, and
 * the standalone nginx of M3.5. Source: chapters/docker/script.md, "World details for Act 3", and
 * reference/outputs/act3-*.
 *
 * The Act 3 snapshot itself (Act 2's canonical ending) is the scenario's; here the night runs
 * over Act 2's world, which has the same worker: a 256 MiB limit and `unless-stopped`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFS, createShell } from '../../../simulators/shell';
import {
  advance,
  createMachine,
  run,
  withRedis,
  worldRequest,
  type Container,
  type Machine,
} from '../../../simulators/docker';
import {
  EMAIL_QUEUE,
  INVOICE_QUEUE,
  emailItem,
  invoiceBatchItem,
  lumenBehaviors,
} from '../apps/lumen';
import { act2World } from '../world/act2';
import { at } from '../world/base';
import { baseDirs, baseFiles, baseMeta } from '../world/files';

const MIDNIGHT = at(10, 0, 0);
const NINE = at(10, 9, 0);

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[\d+m/g;

function sh(machine: Machine, line: string) {
  const result = run(machine, line, {}, { tty: true });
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
  };
}

const byName = (m: Machine, name: string): Container => {
  const found = m.world.containers.find((c) => c.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};

const to = (m: Machine, t: number): Machine => advance(m, t - m.world.now).machine;

function reference(name: string): string {
  const text = readFileSync(`reference/outputs/${name}.txt`, 'utf8').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const exitAt = lines.findIndex((l) => /^\[exit \d+\]$/.test(l));
  return lines.slice(1, exitAt).join('\n') + '\n';
}

/** prod-01 at midnight, when the invoicing job queues the day's batch (and 287 emails wait). */
function midnight(): Machine {
  const host = createShell({
    user: 'dev',
    host: 'prod-01',
    home: '/home/dev',
    fs: createFS(baseFiles, baseDirs, baseMeta),
  });
  const m = to(createMachine(host, act2World(), lumenBehaviors), MIDNIGHT);
  const world = withRedis(m.world, 'lumen-redis', (redis) => {
    redis.rpush(EMAIL_QUEUE, ...Array.from({ length: 287 }, (_, i) => emailItem(20_000 + i)));
    redis.rpush(INVOICE_QUEUE, invoiceBatchItem(5000));
  });
  return { ...m, world };
}

let nineCache: Machine | undefined;
/** Wednesday 09:00, after a night of the loop. */
const nine = (): Machine => (nineCache ??= to(midnight(), NINE));

describe('the night of the loop', () => {
  it('the worker takes the batch at midnight and the kernel kills it at 00:00:04.3', () => {
    const before = to(midnight(), MIDNIGHT + 4299);
    expect(byName(before, 'lumen-worker').state.status).toBe('running');
    const after = to(before, MIDNIGHT + 4300);
    const w = byName(after, 'lumen-worker');
    expect([w.state.status, w.state.oomKilled, w.state.restartCount]).toEqual([
      'restarting',
      true,
      1,
    ]);
    // Restart 1 a 100 ms wait later: the worker had been up since Friday.
    expect(w.state.restartAt).toBe(MIDNIGHT + 4400);
  });

  it('restart 11 starts at 00:03:41.6 and from there the cycle is 65.5 s', () => {
    const m = to(midnight(), at(10, 0, 3, 41, 600));
    const w = byName(m, 'lumen-worker');
    expect([w.state.status, w.state.startedAt, w.state.restartCount]).toEqual([
      'running',
      at(10, 0, 3, 41, 600),
      11,
    ]);
  });

  it('at 09:00 RestartCount is 503 and docker ps shows Restarting (137) 12 seconds ago', () => {
    const m = nine();
    const w = byName(m, 'lumen-worker');
    expect(w.state.restartCount).toBe(503);
    expect(w.state.startedAt).toBe(at(10, 8, 59, 42, 100));
    expect(w.state.finishedAt).toBe(at(10, 8, 59, 47, 600));
    expect(w.state.restartAt).toBe(at(10, 9, 0, 47, 600));
    expect(w.ipAddress).toBe('');
    const ps = sh(m, 'docker ps').stdout;
    const row = ps.split('\n').find((l) => l.endsWith('lumen-worker')) ?? '';
    expect(row).toMatch(/Restarting \(137\) 12 seconds ago {2,}lumen-worker$/);
    expect(
      sh(
        m,
        "docker inspect -f '{{.State.OOMKilled}} {{.State.ExitCode}} {{.State.Status}} {{.State.Restarting}}' lumen-worker",
      ).stdout,
    ).toBe('true 137 restarting true\n');
  });

  it('the logs repeat the start-up and the batch, cut with no error (script, --tail 8)', () => {
    const logs = sh(nine(), 'docker logs lumen-worker --tail 8').stdout.replace(ANSI, '');
    expect(logs).toBe(
      [
        '[Nest] 1  - 12/10/2025, 8:58:37 AM     LOG [NestFactory] Starting Nest application...',
        '[Nest] 1  - 12/10/2025, 8:58:37 AM     LOG [QueueService] Connected to Redis at redis:6379',
        '[Nest] 1  - 12/10/2025, 8:58:37 AM     LOG [Worker] Worker started: queues emails, invoices',
        '[Nest] 1  - 12/10/2025, 8:58:37 AM     LOG [InvoiceJob] Processing invoice batch (5000 items)...',
        '[Nest] 1  - 12/10/2025, 8:59:42 AM     LOG [NestFactory] Starting Nest application...',
        '[Nest] 1  - 12/10/2025, 8:59:42 AM     LOG [QueueService] Connected to Redis at redis:6379',
        '[Nest] 1  - 12/10/2025, 8:59:42 AM     LOG [Worker] Worker started: queues emails, invoices',
        '[Nest] 1  - 12/10/2025, 8:59:43 AM     LOG [InvoiceJob] Processing invoice batch (5000 items)...',
        '',
      ].join('\n'),
    );
  });

  it('no email went out since midnight: the queue only grew', () => {
    const m = nine();
    expect(Number(sh(m, 'docker exec lumen-redis redis-cli llen queue:emails').stdout)).toBe(287);
    expect(sh(m, 'docker exec -t lumen-redis redis-cli llen queue:invoices').stdout).toBe(
      '(integer) 1\n',
    );
    expect(sh(m, 'docker logs lumen-worker --since 2025-12-10T00:00:00Z').stdout).not.toMatch(
      /EmailJob/,
    );
  });

  it('stats: the worker in zeros while restarting, the rest with the world values', () => {
    const out = sh(nine(), 'docker stats --no-stream').stdout;
    const row = (name: string) => out.split('\n').find((l) => l.includes(` ${name} `)) ?? '';
    expect(row('lumen-worker')).toMatch(
      /lumen-worker +0\.00% +0B \/ 0B +0\.00% +0B \/ 0B +0B \/ 0B +0$/,
    );
    expect(row('lumen-api')).toMatch(/ 11[7-9](\.\d)?MiB \/ 7\.765GiB .* 7$/);
    expect(row('lumen-web')).toMatch(/ 6\.\d+MiB \/ 7\.765GiB .* 3$/);
    expect(row('lumen-redis')).toMatch(/ 9\.\d+MiB \/ 7\.765GiB .* 5$/);
    expect(row('lumen-db')).toMatch(/ 38\d\.\dMiB \/ 7\.765GiB .* 37$/);
  });

  it('caught Up, the worker shows its batch memory and almost a full CPU', () => {
    const m = to(nine(), at(10, 9, 0, 47, 600) + 3000);
    const row = sh(m, 'docker stats --no-stream lumen-worker').stdout.split('\n')[1] ?? '';
    expect(row).toMatch(/lumen-worker +9\d\.\d\d% +1\d\d\.\dMiB \/ 256MiB +/);
  });
});

describe('the worker with room for the batch', () => {
  it('done at +41.2 s, then the backlog: 25 every 5 s from +46.2 s until the queue is empty', () => {
    const fixed = sh(nine(), 'docker update -m 512m lumen-worker').machine;
    const start = at(10, 9, 0, 47, 600);
    const m = to(fixed, start + 120_000);
    const w = byName(m, 'lumen-worker');
    expect([w.state.status, w.state.startedAt]).toEqual(['running', start]);
    const lines = w.logs
      .filter((l) => l.time >= start)
      .map((l) => ({ after: l.time - start, text: l.text.replace(ANSI, '') }));
    const done = lines.find((l) => l.text.endsWith('Invoice batch done: 5000 invoices'));
    expect(done?.after).toBe(41_200);
    const sent = lines.filter((l) => l.text.includes('[EmailJob]'));
    expect(sent[0]).toEqual({
      after: 46_200,
      text: '[Nest] 1  - 12/10/2025, 9:01:33 AM     LOG [EmailJob] Sent 25 order confirmation emails',
    });
    expect(sent.map((l) => l.after)).toEqual(sent.map((_, i) => 46_200 + i * 5000));
    const total = sent.reduce((n, l) => n + Number(/Sent (\d+)/.exec(l.text)?.[1]), 0);
    expect(total).toBeGreaterThanOrEqual(287);
    expect(sh(m, 'docker exec lumen-redis redis-cli llen queue:emails').stdout).toBe('0\n');
    expect(sh(m, "docker exec lumen-redis redis-cli keys '*'").stdout).toBe('');
  });

  it('memory climbs to 402 MiB (78.5 % of 512) and goes back to 64.1 MiB', () => {
    const fixed = sh(nine(), 'docker update -m 512m lumen-worker').machine;
    const start = at(10, 9, 0, 47, 600);
    const peak = sh(to(fixed, start + 20_000), 'docker stats --no-stream lumen-worker').stdout;
    expect(peak).toMatch(/ 402MiB \/ 512MiB +78\.52% /);
    const after = sh(to(fixed, start + 60_000), 'docker stats --no-stream lumen-worker').stdout;
    expect(after).toMatch(/ 64\.1MiB \/ 512MiB /);
  });
});

describe('a standalone nginx (M3.5)', () => {
  const hex = (text: string) => text.replace(/[0-9a-f]{64}/g, '<id>');

  it('port 80 taken: the pull of act3-21, the ID, the bind error', () => {
    const r = sh(nine(), 'docker run -d --name status -p 80:80 nginx');
    const expected = reference('act3-21-run-status-port-80');
    expect(hex(r.stderr + r.stdout)).not.toBe('');
    const lines = expected.split('\n');
    const idLine = lines.findIndex((l) => /^[0-9a-f]{64}$/.test(l));
    expect(r.stderr).toBe(
      [...lines.slice(0, idLine), ...lines.slice(idLine + 1)]
        .join('\n')
        .replace(/\(([0-9a-f]{64})\)/, () => `(${/\(([0-9a-f]{64})\)/.exec(r.stderr)?.[1] ?? ''})`),
    );
    expect(r.stdout).toBe(`${byName(r.machine, 'status').id}\n`);
    expect(r.exit).toBe(125);
  });

  /** `status` on 8080 after the user removed the Created one. */
  const status = () =>
    sh(sh(nine(), 'docker pull nginx').machine, 'docker run -d --name status -p 8080:80 nginx')
      .machine;

  it('curl from the server gets the page of act3-27 (dates of the world)', () => {
    const r = sh(status(), 'curl -s -i http://localhost:8080/');
    const expected = reference('act3-27-curl-status').split('\n');
    const got = r.stdout.replace(/\r\n/g, '\n').split('\n');
    const skip = /^(Date|Last-Modified|ETag): /;
    expect(got.filter((l) => !skip.test(l))).toEqual(expected.filter((l) => !skip.test(l)));
    expect(got.find((l) => l.startsWith('Date: '))).toMatch(
      /^Date: Wed, 10 Dec 2025 09:00:\d\d GMT$/,
    );
  });

  it('the favicon is a 404 (act3-28) and the logs have act3-29 shape, adapted to prod-01', () => {
    let m = status();
    const first = sh(m, 'curl -s -o /dev/null http://localhost:8080/');
    m = first.machine;
    const fav = sh(m, 'curl -s -i http://localhost:8080/favicon.ico | head -1');
    expect(fav.stdout.replace('\r', '')).toBe(reference('act3-28-curl-status-favicon'));
    const logs = sh(fav.machine, 'docker logs status');
    // The times depend on how long the pull and the run took: only the shape is checked.
    const all = (logs.stdout + logs.stderr).replace(/09:00:\d\d/g, '09:00:00').split('\n');
    expect(all).toContain('2025/12/10 09:00:00 [notice] 1#1: OS: Linux 6.8.0-49-generic');
    expect(all.filter((l) => l.includes('start worker process ')).length).toBe(2);
    expect(all).toContain(
      '172.17.0.1 - - [10/Dec/2025:09:00:00 +0000] "GET / HTTP/1.1" 200 896 "-" "curl/8.5.0" "-"',
    );
    expect(all).toContain(
      '2025/12/10 09:00:00 [error] 30#30: *2 open() "/usr/share/nginx/html/favicon.ico" failed (2: No such file or directory), client: 172.17.0.1, server: localhost, request: "GET /favicon.ico HTTP/1.1", host: "localhost:8080"',
    );
  });

  it('the Browser reaches it on prod-01.lumen.example:8080; the access line has its address', () => {
    const m = status();
    const result = worldRequest(m.world, m.behaviors, 8080, {
      method: 'GET',
      path: '/',
      host: 'prod-01.lumen.example:8080',
      client: { address: '192.0.2.50', agent: 'Mozilla/5.0' },
    });
    expect(result.response?.status).toBe(200);
    const c = result.world.containers.find((x) => x.name === 'status');
    expect(c?.logs.at(-1)?.text).toMatch(
      /^192\.0\.2\.50 - - .*"GET \/ HTTP\/1\.1" 200 896 "-" "Mozilla\/5\.0" "-"$/,
    );
    expect(
      worldRequest(m.world, m.behaviors, 8081, { method: 'GET', path: '/' }).response,
    ).toBeNull();
  });

  it('nginx:1.27 serves the older 615-byte page', () => {
    const m = sh(nine(), 'docker run -d --name old -p 8082:80 nginx:1.27').machine;
    const r = sh(m, 'curl -s -o /dev/null -w "%{http_code}" http://localhost:8082/');
    expect(r.stdout).toBe('200');
    const page = sh(m, 'curl -s http://localhost:8082/').stdout;
    expect(new TextEncoder().encode(page).length).toBe(615);
  });

  it('-m 50m on the API: it grows past the limit while it boots and its log is cut', () => {
    const m = sh(nine(), 'docker run -d --name small -m 50m lumen-api:4f2a91c').machine;
    const later = to(m, m.world.now + 5000);
    const c = byName(later, 'small');
    expect([c.state.status, c.state.exitCode, c.state.oomKilled]).toEqual(['exited', 137, true]);
    const logs = sh(later, 'docker logs small').stdout.replace(ANSI, '').trimEnd().split('\n');
    expect(logs.at(-1)).toMatch(/LOG \[NestFactory\] Starting Nest application\.\.\.$/);
  });
});
