/**
 * The shared pieces of "the user edits and deploys" (script, section 0, v0.19; acts/edits.ts): the
 * project's files read as values, saves, the common reactions, and what an `up` would do.
 */
import { describe, expect, it } from 'vitest';
import { context } from '../../../engine';
import { nodeAt } from '../../../simulators/shell';
import { machineOf } from '../../../simulators/ssh';
import {
  EVIDENCE_LINE,
  brokenFile,
  composeError,
  composeValue,
  emptyVariable,
  emptyVariables,
  envFileTag,
  envValue,
  evidenceGuard,
  isSave,
  lastSave,
  matchesFile,
  misplacedKey,
  opensInEditor,
  planOf,
  resolvedImage,
  savedNotApplied,
  sizeOf,
  upSince,
  wouldRecreate,
  wrongLevel,
  wrongService,
} from '../acts/edits';
import { STAGING, lumenView } from '../acts/servers';
import { applyEffect, readFile } from '../world/effects';
import { act2World } from '../world/act2';
import { act3World } from '../world/act3';
import { act4World, act5World } from '../world/act4';
import { playground8StagingHost } from '../world/act8';
import {
  edit,
  reach3,
  sh,
  startAct2,
  startAct3,
  startAct4,
  startAct6,
  workstation,
  workstation6,
  workstation7,
  workstation8,
  workstation9,
  playground8Workstation,
  type Play,
} from './harness';

const COMPOSE = '/srv/lumen/compose.yaml';
const ENV = '/srv/lumen/.env';

const ctxOf = (play: Play) => context(play.state, lumenView(play.ws));
const onProd = (play: Play) => sh(sh(play, 'ssh prod-01'), 'cd /srv/lumen');
const wrote = (play: Play, from: string | RegExp, to: string, path = COMPOSE) =>
  edit(play, path, (c) => c.replace(from, to));
/** The reaction fires on the play's last save. */
const firesOnSave = (reaction: ReturnType<typeof wrongService>, play: Play) => {
  const ctx = ctxOf(play);
  const events = ctx.events.slice(0, lastSave(ctx, { path: [COMPOSE, ENV], from: 0 }) + 1);
  const saved = events.at(-1);
  return saved !== undefined && (reaction.when?.(saved, { ...ctx, events }) ?? false);
};
const says = (reaction: ReturnType<typeof wrongService>, play: Play): string[] => {
  const ctx = ctxOf(play);
  const say = reaction.say;
  return (typeof say === 'function' ? say(ctx, ctx.events.at(-1)) : say).map((m) => m.text);
};

describe('the files as values', () => {
  it('reads a value at a path, whatever its formatting', () => {
    const start = onProd(startAct3());
    expect(composeValue(ctxOf(start), ['services', 'worker', 'mem_limit'])).toBe('256m');
    const quoted = wrote(start, 'mem_limit: 256m', "mem_limit:   '1g'   # más");
    expect(sizeOf(composeValue(ctxOf(quoted), ['services', 'worker', 'mem_limit']))).toBe(2 ** 30);
    expect(['1g', '1024m', '1gb', '1073741824'].map(sizeOf)).toEqual(Array(4).fill(2 ** 30));
    expect(composeValue(ctxOf(start), ['services', 'worker', 'nope'])).toBeUndefined();
  });

  it('reads .env as Compose does, and the image a service resolves to', () => {
    const start = onProd(startAct4());
    expect(envFileTag(ctxOf(start))).toBe('4f2a91c');
    expect(resolvedImage(ctxOf(start), 'api')).toBe('lumen-api:4f2a91c');
    const quoted = wrote(start, /^API_TAG=.*$/m, 'API_TAG="b81e4d7" # nueva', ENV);
    expect(envFileTag(ctxOf(quoted))).toBe('b81e4d7');
    const none = wrote(start, /^API_TAG=.*\n/m, '', ENV);
    expect(envValue(ctxOf(none), 'API_TAG')).toBeUndefined();
    expect(resolvedImage(ctxOf(none), 'api')).toBe('lumen-api:latest');
    // An exported variable is not what the file says.
    const exported = sh(start, 'export API_TAG=b81e4d7');
    expect(resolvedImage(ctxOf(exported), 'api')).toBe('lumen-api:4f2a91c');
  });

  it("gives Compose's own error for the files, and none when they are fine", () => {
    const start = onProd(startAct3());
    expect(composeError(ctxOf(start))).toBeUndefined();
    const root = wrote(start, '    mem_limit: 256m', 'mem_limit: 512m');
    expect(composeError(ctxOf(root))).toBeDefined();
    expect(sh(root, 'docker compose config').output.trim()).toBe(composeError(ctxOf(root)));
  });

  it('knows whether the container is what the file says', () => {
    const start = onProd(startAct3());
    expect(matchesFile(ctxOf(start), 'api')).toBe(true);
    const saved = wrote(start, /^ {4}restart: unless-stopped$/m, '    restart: always');
    const services = ['web', 'api', 'worker', 'redis', 'db'];
    const changed = services.filter((s) => !matchesFile(ctxOf(saved), s) && s !== 'worker');
    expect(changed).toHaveLength(1);
  });
});

describe('saves', () => {
  it('counts the editor and a redirection, on the server that ran it', () => {
    let play = onProd(startAct2());
    expect(lastSave(ctxOf(play))).toBe(-1);
    play = sh(play, "echo 'EXTRA=1' >> .env");
    const e = play.state.events.at(-2);
    expect(play.state.events.some((x) => isSave(x, ENV, 'prod'))).toBe(true);
    expect(e).toBeDefined();
    expect(lastSave(ctxOf(play), { path: ENV })).toBeGreaterThan(-1);
    expect(lastSave(ctxOf(play), { path: ENV, host: 'staging' })).toBe(-1);
    // Reading does not save, and neither does a redirection that changes nothing.
    const before = play.state.events.length;
    play = sh(play, 'cat .env > /dev/null');
    expect(play.state.events.slice(before).some((x) => x.type === 'file.saved')).toBe(false);
  });

  it('counts a one-shot ssh from the notebook', () => {
    const play = sh(startAct2(), `ssh prod-01 "echo 'EXTRA=1' >> /srv/lumen/.env"`);
    expect(lastSave(ctxOf(play), { path: ENV })).toBeGreaterThan(-1);
  });

  it('an editor opened on the file counts by its path', () => {
    expect(opensInEditor('nano .env', '/srv/lumen', ENV)).toBe(true);
    expect(opensInEditor('cd /srv/lumen && vim /srv/lumen/.env', '/home/dev', ENV)).toBe(true);
    expect(opensInEditor('cat .env', '/srv/lumen', ENV)).toBe(false);
    expect(opensInEditor('nano .env', '/home/dev', ENV)).toBe(false);
  });
});

describe('the common reactions', () => {
  it('a file Compose cannot use', () => {
    const start = onProd(startAct3());
    const broken = wrote(start, '    mem_limit: 256m', '   mem_limit: 512m');
    expect(firesOnSave(brokenFile, broken)).toBe(true);
    expect(firesOnSave(brokenFile, wrote(start, '256m', '512m'))).toBe(false);
  });

  it('a variable in use left without a value, but not API_TAG nor the exceptions', () => {
    const start = onProd(startAct4());
    expect(emptyVariables(ctxOf(start))).toEqual([]);
    const reaction = emptyVariable();
    for (const text of ['SMTP_PASSWORD=', '']) {
      const play = wrote(start, /^SMTP_PASSWORD=.*$/m, text, ENV);
      expect(firesOnSave(reaction, play)).toBe(true);
      expect(says(reaction, play)).toEqual([
        'Ojo: en el `.env` quedó `SMTP_PASSWORD` sin valor. ¿Quién la usa?',
      ]);
      expect(firesOnSave(emptyVariable(['SMTP_PASSWORD']), play)).toBe(false);
    }
    expect(firesOnSave(reaction, wrote(start, /^API_TAG=.*$/m, 'API_TAG=', ENV))).toBe(false);
  });

  it('saved, not applied: holds from the save to the deploy', () => {
    const reaction = savedNotApplied({ id: 'x', ready: () => true, services: ['worker'] });
    // After the evidence guard's missions.
    const start = sh(reach3('M3.3'), 'cd /srv/lumen');
    const holds = (p: Play) => reaction.holds?.(ctxOf(p)) ?? false;
    expect(holds(start)).toBe(false);
    const saved = wrote(start, '256m', '512m');
    expect(holds(saved)).toBe(true);
    const again = wrote(saved, '512m', '600m');
    expect(reaction.since?.(ctxOf(again))).not.toBe(reaction.since?.(ctxOf(saved)));
    const up = sh(again, 'docker compose up -d worker');
    expect(upSince(ctxOf(up), lastSave(ctxOf(up)))).toBe(true);
    expect(holds(up)).toBe(false);
  });

  it('wrong service names where it landed', () => {
    const reaction = wrongService('x', (ctx) =>
      composeValue(ctx, ['services', 'api', 'mem_limit']) === undefined ? undefined : 'api',
    );
    const start = onProd(startAct3());
    const play = wrote(
      start,
      '    container_name: lumen-api\n',
      '    container_name: lumen-api\n    mem_limit: 512m\n',
    );
    expect(firesOnSave(reaction, play)).toBe(true);
    expect(says(reaction, play)).toEqual(['Eso quedó en `api`. ¿Es el que tenía que cambiar?']);
  });

  it('wrong level: on save when it parses, after the error when it does not', () => {
    const reaction = wrongLevel('x', (ctx) => {
      const node = nodeAt(lumenFs(ctx), COMPOSE);
      return misplacedKey(node?.kind === 'file' ? node.content : '', 'worker', 'mem_limit');
    });
    const lumenFs = (ctx: ReturnType<typeof ctxOf>) =>
      (ctx.world as ReturnType<typeof lumenView> & { lumen: { prod: { fs: never } } }).lumen.prod
        .fs;
    const start = onProd(startAct3());
    const root = wrote(start, '    mem_limit: 256m', 'mem_limit: 512m');
    expect(firesOnSave(reaction, root)).toBe(false);
    const seen = sh(root, 'docker compose config');
    const last = seen.state.events.at(-1);
    expect(last && reaction.when?.(last, ctxOf(seen))).toBe(true);
    expect(misplacedKey('services:\n  worker:\n    mem_limit: 1g\n', 'worker', 'mem_limit')).toBe(
      false,
    );
  });
});

describe("an `up`'s plan before it runs", () => {
  const guard = evidenceGuard({ id: 'x', service: 'worker' });

  it('knows which services it would recreate, from the files as they are', () => {
    const start = onProd(startAct3());
    expect(wouldRecreate('docker compose up -d', ctxOf(start), 'worker')).toBe(false);
    expect(wouldRecreate('docker compose up -d --force-recreate', ctxOf(start), 'worker')).toBe(
      true,
    );
    const saved = wrote(start, '256m', '512m');
    const ctx = ctxOf(saved);
    expect(wouldRecreate('docker compose up -d', ctx, 'worker')).toBe(true);
    expect(wouldRecreate('docker compose up -d api', ctx, 'worker')).toBe(false);
    expect(wouldRecreate('docker compose ps', ctx, 'worker')).toBe(false);
    expect(guard.matches('docker compose up -d worker', ctx)).toBe(true);
    expect(guard.say[0]?.text).toBe(EVIDENCE_LINE);
    // A file Compose refuses recreates nothing: the user sees its error.
    const broken = wrote(saved, '    mem_limit', '   mem_limit');
    expect(planOf('docker compose up -d', ctxOf(broken))).toEqual([]);
  });

  it('counts the folder, an exported variable and a one-shot ssh', () => {
    const start = onProd(startAct4());
    const other = sh(start, 'cd');
    expect(planOf('docker compose up -d --force-recreate', ctxOf(other))).toEqual([]);
    const exported = sh(start, 'export API_TAG=latest');
    expect(wouldRecreate('docker compose up -d', ctxOf(start), 'api')).toBe(false);
    expect(wouldRecreate('docker compose up -d', ctxOf(exported), 'api')).toBe(true);
    const line = 'docker compose up -d --force-recreate web';
    const notebook = ctxOf(startAct4());
    expect(wouldRecreate(`ssh prod-01 "cd /srv/lumen && ${line}"`, notebook, 'web')).toBe(true);
    expect(wouldRecreate(`ssh prod-01 ${line}`, notebook, 'web')).toBe(false);
  });

  it('looks at the right server', () => {
    const play = sh(sh(startAct6(), 'ssh staging-01'), 'cd /srv/lumen');
    const line = 'docker compose up -d --force-recreate web';
    expect(wouldRecreate(line, ctxOf(play), 'web', 'staging')).toBe(true);
    expect(wouldRecreate(line, ctxOf(play), 'web', 'prod')).toBe(false);
  });
});

describe('the project files belong to the user', () => {
  const snapshots: [string, () => ReturnType<typeof workstation>][] = [
    ['act1', () => workstation()],
    ['act2', () => workstation(act2World(), 'act2')],
    ['act3', () => workstation(act3World(), 'act3')],
    ['act4', () => workstation(act4World(), 'act4')],
    ['act5', () => workstation(act5World(), 'act5')],
    ['act6', workstation6],
    ['act7', workstation7],
    ['act8', workstation8],
    ['playground-act8', playground8Workstation],
    ['act9', workstation9],
  ];

  it.each(snapshots)(
    '%s: .env and compose.yaml are dev’s and writable',
    (_id, build) => {
      const ws = build();
      const hosts = [ws.remote, machineOf(ws, STAGING)].filter((m) => m !== undefined);
      for (const m of hosts) {
        expect(m.host.user).toBe('dev');
        for (const [path, mode] of [
          [ENV, '600'],
          [COMPOSE, '644'],
        ] as const) {
          const node = nodeAt(m.host.fs, path);
          expect([path, node?.kind, node?.owner, node?.mode]).toEqual([path, 'file', 'dev', mode]);
          expect((m.host.managed ?? []).some((p) => path.startsWith(p))).toBe(false);
        }
      }
    },
    30_000,
  );

  it('the playground’s staging too', () => {
    const fs = playground8StagingHost().machine.host.fs;
    expect(nodeAt(fs, ENV)?.owner).toBe('dev');
  });

  it('the user saves them in nano on both servers', () => {
    for (const host of ['prod-01', 'staging-01']) {
      const play = edit(sh(startAct6(), `ssh ${host}`), COMPOSE, (c) => `# mío\n${c}`);
      expect(play.exitCode).toBe(0);
      expect(
        lastSave(ctxOf(play), { host: host === 'prod-01' ? 'prod' : 'staging' }),
      ).toBeGreaterThan(-1);
    }
  });
});

describe("a character's edit", () => {
  it('changes only its line, and brings it back if the user deleted it', () => {
    let play = onProd(startAct2());
    play = wrote(play, /^PAYMENT_API_KEY=.*\n/m, '# mi nota\n', ENV);
    const fs = applyEffect(play.ws.remote.host.fs, 'env.payment-key', play.ws.remote.world.now);
    const text = readFile(fs, ENV) ?? '';
    expect(text).toContain('# mi nota\n');
    expect(text.match(/^PAYMENT_API_KEY=demo-pay-7e4f9a2c$/gm)).toHaveLength(1);
  });
});
