import { describe, expect, it } from 'vitest';
import { writeFile } from '../shell';
import { API_DIR, B0, DOCKERFILE_B, buildHostFs, buildMachine, nodeBase } from './fixture-build';
import { advance, run, type Machine } from './machine';
import { findImage } from './world';

const text = (r: { output: { text: string }[] }) => r.output.map((c) => c.text).join('');
const stderr = (r: { output: { stream: string; text: string }[] }) =>
  r.output
    .filter((c) => c.stream === 'stderr')
    .map((c) => c.text)
    .join('');
const stdout = (r: { output: { stream: string; text: string }[] }) =>
  r.output
    .filter((c) => c.stream === 'stdout')
    .map((c) => c.text)
    .join('');

/** Runs lines in order, like a session without a terminal (plain progress). */
function plain(m: Machine, line: string) {
  return run(m, line, {}, { tty: false });
}

function built(lines: string[], machine = buildMachine()): Machine {
  let m = machine;
  for (const line of lines) {
    const r = plain(m, line);
    if (r.exitCode !== 0) throw new Error(text(r));
    m = r.machine;
  }
  return m;
}

const withB = (m: Machine): Machine => {
  const fs = writeFile(
    buildHostFs(DOCKERFILE_B),
    `${API_DIR}/.dockerignore`,
    '.env\n.git\nnode_modules\ndist\n',
  );
  return { ...m, host: { ...m.host, fs } };
};

describe('docker build: the plain progress (act4-03)', () => {
  it('golden: a first build, every step runs', () => {
    const r = plain(buildMachine(), 'docker build -t demo-api:b81e4d7 .');
    expect(r.exitCode).toBe(0);
    expect(stdout(r)).toBe('');
    expect(stderr(r)).toMatchSnapshot();
  });

  it('opens with the default builder of a Linux engine', () => {
    const r = plain(buildMachine(), 'docker build -t demo-api:x .');
    expect(
      stderr(r).startsWith('#0 building with "default" instance using docker driver\n\n'),
    ).toBe(true);
  });

  it('prints the build output of RUN steps with their time (npm run build)', () => {
    const r = plain(buildMachine(), 'docker build -t demo-api:x .');
    expect(stderr(r)).toContain(
      '#11 [7/7] RUN npm run build\n#11 0.512 \n#11 0.512 > demo-api@1.0.0 build\n',
    );
  });
});

describe('docker build: rules', () => {
  it('a step with the same instruction and inputs on a cached parent is CACHED', () => {
    const m = built(['docker build -t demo-api:one .']);
    const r = plain(m, 'docker build -t demo-api:two .');
    const out = stderr(r);
    for (const step of [
      '[2/7] RUN apk',
      '[3/7] WORKDIR',
      '[4/7] COPY package.json',
      '[5/7] RUN npm install',
      '[6/7] COPY . .',
      '[7/7] RUN npm run build',
    ]) {
      expect(out).toMatch(new RegExp(`#\\d+ \\${step}[^\\n]*\\n#\\d+ CACHED`));
    }
  });

  it('every build is a new image ID, even when every step is cached', () => {
    const m = built(['docker build -t demo-api:one .', 'docker build -t demo-api:two .']);
    const one = findImage(m.world, 'demo-api:one');
    const two = findImage(m.world, 'demo-api:two');
    expect(one?.id).toBeDefined();
    expect(two?.id).not.toBe(one?.id);
  });

  it('a build with -t over a tag removes the image that had only that tag (act8-23, D165)', () => {
    const m = built(['docker build -t demo-api:x .']);
    const first = findImage(m.world, 'demo-api:x')?.id ?? '';
    const next = built(['docker build -t demo-api:x .'], m);
    expect(next.world.images.some((i) => i.id === first)).toBe(false);
    expect(text(plain(next, 'docker images -a'))).not.toContain('<untagged>');
    expect(text(plain(next, 'docker images --filter dangling=true'))).not.toContain('<untagged>');
  });

  it('only a build without -t leaves an <untagged> image', () => {
    const next = built(['docker build .']);
    expect(text(plain(next, 'docker images'))).not.toContain('<untagged>');
    expect(text(plain(next, 'docker images -a'))).toContain('<untagged>');
    expect(text(plain(next, 'docker images --filter dangling=true'))).toContain('<untagged>');
  });

  it('docker tag moving the only tag leaves the previous image <untagged>', () => {
    const m = built(['docker build -t demo-api:x .', 'docker build -t demo-api:y .']);
    const r = plain(m, 'docker tag demo-api:y demo-api:x');
    expect(r.exitCode).toBe(0);
    expect(text(plain(r.machine, 'docker images --filter dangling=true'))).toContain('<untagged>');
  });

  it('a container keeps running on an image a build removed, and ps shows its short ID', () => {
    const m = built(['docker build -t demo-api:x .']);
    const first = findImage(m.world, 'demo-api:x')?.id ?? '';
    const running = plain(m, 'docker run -d --name keeps demo-api:x').machine;
    const next = built(['docker build -t demo-api:x .'], running);
    const ps = text(plain(next, 'docker ps --format "{{.Names}} {{.Image}}"'));
    expect(ps).toContain(`keeps ${first.slice(0, 12)}`);
    expect(next.world.containers.find((c) => c.name === 'keeps')?.state.status).toBe('running');
  });

  it('a changed file invalidates its COPY and every step after it', () => {
    const m = built(['docker build -t demo-api:one .']);
    const fs = writeFile(m.host.fs, `${API_DIR}/src/main.ts`, 'console.log("v3");\n');
    const r = plain({ ...m, host: { ...m.host, fs } }, 'docker build -t demo-api:two .');
    expect(stderr(r)).toMatch(/\[5\/7\] RUN npm install\n#\d+ CACHED/);
    expect(stderr(r)).toMatch(/\[6\/7\] COPY \. \.\n#\d+ DONE/);
    expect(stderr(r)).toMatch(/\[7\/7\] RUN npm run build\n(#\d+ [^\n]*\n)*#\d+ DONE/);
  });

  it('--no-cache runs every step again', () => {
    const m = built(['docker build -t demo-api:one .']);
    const r = plain(m, 'docker build --no-cache -t demo-api:two .');
    expect(stderr(r)).not.toContain('CACHED');
  });

  it('RUN is not executed: what it does comes from the chapter, by date (npm resolves a newer minor)', () => {
    const early = buildMachine();
    const before = built(['docker build -t demo-api:old .'], {
      ...early,
      world: { ...early.world, now: Date.UTC(2025, 11, 1, 10, 0) },
    });
    const after = built(['docker build --no-cache -t demo-api:new .'], {
      ...before,
      world: { ...before.world, now: B0 },
    });
    expect(text(plain(after, 'docker run --rm demo-api:old npm ls demo-lib'))).toContain(
      '`-- demo-lib@2.3.1',
    );
    expect(text(plain(after, 'docker run --rm demo-api:new npm ls demo-lib'))).toContain(
      '`-- demo-lib@2.4.0',
    );
  });

  it('a RUN command the chapter does not know fails the build with the simulator message', () => {
    const fs = writeFile(buildHostFs(), `${API_DIR}/Dockerfile`, 'FROM node:20-alpine\nRUN make\n');
    const m = buildMachine();
    const r = plain({ ...m, host: { ...m.host, fs } }, 'docker build -t x .');
    expect(r.exitCode).toBe(1);
    expect(stderr(r)).toContain('simulador: este escenario no sabe qué hace "RUN make"');
  });

  it('.dockerignore keeps files out of the image', () => {
    const m = withB(buildMachine());
    const r = plain(m, 'docker build -t demo-api:b .');
    expect(stderr(r)).toContain('#3 transferring context: 68B done');
    const image = findImage(r.machine.world, 'demo-api:b');
    expect(Object.keys(image?.rootfs.files ?? {})).not.toContain('/app/.env');
  });

  it('COPY . . copies what git ignores: the .env is in the image', () => {
    const m = built(['docker build -t demo-api:a .']);
    expect(text(plain(m, 'docker run --rm demo-api:a cat /app/.env'))).toBe(
      'DB_PASSWORD=demo-secret\n',
    );
  });

  it('records where the image came from: context, Dockerfile and the commit of HEAD', () => {
    const m = built(['docker build -t demo-api:a .']);
    const origin = findImage(m.world, 'demo-api:a')?.origin;
    expect(origin?.context).toBe(API_DIR);
    expect(origin?.dockerfile).toBe(`${API_DIR}/Dockerfile`);
    expect(origin?.commit?.startsWith('b81e4d7')).toBe(true);
    expect(origin?.noCache).toBe(false);
  });

  it('the build takes its time: the world clock moves with it', () => {
    const m = buildMachine();
    const r = plain(m, 'docker build -t x .');
    expect(r.machine.world.now - m.world.now).toBeGreaterThan(20_000);
  });
});

describe('docker build: multi-stage (act4-17)', () => {
  it('labels steps per stage, shows the shared FROM once, and reuses the final stage cache', () => {
    const m = built(['docker build -t demo-api:a .']);
    const r = plain(withB(m), 'docker build -t demo-api:b .');
    const out = stderr(r);
    expect(out).toContain('[build 1/6] FROM docker.io/library/node:20-alpine@sha256:');
    expect(out).not.toContain('[stage-1 1/6]');
    expect(out).toMatch(/\[build 2\/6\] WORKDIR \/app\n#\d+ DONE/);
    expect(out).toMatch(/\[stage-1 2\/6\] RUN apk add --no-cache curl\n#\d+ CACHED/);
    expect(out).toMatch(/\[stage-1 4\/6\] COPY --from=build \/app\/package.json \.\/\n#\d+ CACHED/);
  });

  it('history shows only the final stage, COPY --from as COPY /app/…', () => {
    const m = built(['docker build -t demo-api:a .']);
    const b = plain(withB(m), 'docker build -t demo-api:b .').machine;
    const out = text(plain(b, 'docker history demo-api:b'));
    expect(out).toContain('COPY /app/dist ./dist # buildkit');
    expect(out).not.toContain('npm install');
  });

  it('a COPY --from of installed modules weighs what the install did, not its stand-in files', () => {
    const m = built(['docker build -t demo-api:a .']);
    const b = plain(withB(m), 'docker build -t demo-api:b .').machine;
    const line = text(plain(b, 'docker history demo-api:b'))
      .split('\n')
      .find((l) => l.includes('COPY /app/node_modules'));
    // The install step was 217kB (its stand-in files are a few kB).
    expect(line).toMatch(/ 2[12]\dkB /);
  });
});

describe('docker build: the TTY view (act4-09)', () => {
  it('final frame: 79 columns, every line blue, FINISHED', () => {
    const r = run(buildMachine(), 'docker build -t demo-api:b81e4d7 .');
    const all = stderr(r);
    const last = all.slice(all.lastIndexOf('\x1b[0G'));
    expect(last).toContain('[+] Building ');
    expect(last).toMatch(/\(12\/12\) FINISHED {2,}docker:default/);
    const full = run(buildMachine(), 'docker build -t demo-api:b81e4d7 .');
    const frames = stderr(full).split('\x1b[0G');
    const header = (frames[frames.length - 1] ?? '').split('\n')[0]?.replace('\x1b[?25l', '');
    expect(header?.length).toBe(79);
  });
});

describe('docker build: errors', () => {
  it('without a context: buildx usage error, exit 1 (act4-24)', () => {
    const r = plain(buildMachine(), 'docker build -t x');
    expect(r.exitCode).toBe(1);
    expect(stderr(r)).toBe(
      "ERROR: docker: 'docker buildx build' requires 1 argument\n\nUsage:  docker buildx build [OPTIONS] PATH | URL | -\n\nRun 'docker buildx build --help' for more information\n",
    );
  });

  it('without a Dockerfile in the context (act4-23)', () => {
    const r = plain(buildMachine(), 'cd /srv/build/demo/web && docker build -t x .');
    expect(r.exitCode).toBe(1);
    expect(stderr(r)).toBe(
      '#0 building with "default" instance using docker driver\n\n#1 [internal] load build definition from Dockerfile\n#1 transferring dockerfile: 2B done\n#1 DONE 0.0s\nERROR: failed to build: failed to solve: failed to read dockerfile: open Dockerfile: no such file or directory\n',
    );
  });

  it('-f with another context: COPY does not find the file', () => {
    const r = plain(
      buildMachine(),
      `cd /srv/build/demo && docker build -t x -f ${API_DIR}/Dockerfile .`,
    );
    expect(r.exitCode).toBe(1);
    expect(stderr(r)).toMatch(
      /ERROR: failed to build: failed to solve: failed to compute cache key: failed to calculate checksum of ref \S+: "\/package.json": not found\n$/,
    );
  });

  it('-q prints only the image ID (act4-06)', () => {
    const r = plain(buildMachine(), 'docker build -q .');
    expect(stdout(r)).toMatch(/^sha256:[0-9a-f]{64}\n$/);
    expect(stderr(r)).toBe('');
  });

  it('without -t the image is named moby-dangling and listed only with -a', () => {
    const r = plain(buildMachine(), 'docker build .');
    expect(stderr(r)).toMatch(/naming to moby-dangling@sha256:[0-9a-f]{64} 0\.0s done/);
    expect(text(plain(r.machine, 'docker images'))).not.toContain('<untagged>');
    expect(text(plain(r.machine, 'docker images --filter dangling=true'))).toContain('<untagged>');
  });

  it('--secret, save, load and other buildx commands are not simulated', () => {
    for (const line of [
      'docker build --secret id=x .',
      'docker save demo-api:x',
      'docker load',
      'docker buildx ls',
    ]) {
      const r = plain(buildMachine(), line);
      expect(r.exitCode, line).toBe(1);
      expect(stderr(r), line).toMatch(/^simulador: .* todavía no está disponible\.\n$/);
    }
  });
});

describe('docker images (Engine 29 view, act4-05)', () => {
  it('golden', () => {
    const m = built([
      'docker build -t demo-api:b81e4d7 .',
      'docker tag demo-api:b81e4d7 demo-api:latest',
    ]);
    expect(text(plain(m, 'docker images'))).toMatchSnapshot();
  });
});

describe('docker tag', () => {
  it('prints nothing, exit 0, and moves the tag', () => {
    const m = built(['docker build -t demo-api:one .', 'docker build -t demo-api:two .']);
    const r = plain(m, 'docker tag demo-api:one demo-api:two');
    expect(text(r)).toBe('');
    expect(r.exitCode).toBe(0);
    expect(findImage(r.machine.world, 'demo-api:two')?.id).toBe(
      findImage(r.machine.world, 'demo-api:one')?.id,
    );
  });

  it('a missing source is the daemon error', () => {
    const r = plain(buildMachine(), 'docker tag nope:1 demo-api:x');
    expect(stderr(r)).toBe('Error response from daemon: No such image: nope:1\n');
  });
});

describe('docker history (act4-10)', () => {
  it('golden: cached rows keep their age, config rows take the age of the row below', () => {
    const m = built(['docker build -t demo-api:one .']);
    const later = advance(m, 20 * 24 * 3600 * 1000).machine;
    const fs = writeFile(later.host.fs, `${API_DIR}/src/main.ts`, 'console.log("v3");\n');
    const next = built(['docker build -t demo-api:two .'], {
      ...later,
      host: { ...later.host, fs },
    });
    expect(text(plain(next, 'docker history demo-api:two'))).toMatchSnapshot();
  });

  it('the base image rows come from the registry image', () => {
    const m = built(['docker build -t demo-api:one .']);
    const out = text(plain(m, 'docker history --no-trunc demo-api:one'));
    expect(out).toContain(nodeBase.history?.[0]?.createdBy ?? '-');
    expect(out.split('\n')[1]).toMatch(/^sha256:[0-9a-f]{64} /);
  });
});

describe('docker run with a command (act4-13, act4-15, act4-21)', () => {
  const m = built(['docker build -t demo-api:a .']);

  it('golden: ls -la /app in BusyBox format', () => {
    expect(text(plain(m, 'docker run --rm demo-api:a ls -la /app'))).toMatchSnapshot();
  });

  it('--entrypoint replaces the entrypoint: same listing', () => {
    expect(text(plain(m, 'docker run --rm --entrypoint ls demo-api:a -la /app'))).toBe(
      text(plain(m, 'docker run --rm demo-api:a ls -la /app')),
    );
  });

  it('npm ls prints the tree and a blank line', () => {
    expect(text(plain(m, 'docker run --rm demo-api:a npm ls'))).toBe(
      'demo-api@1.0.0 /app\n`-- demo-lib@2.4.0\n\n',
    );
  });

  it('--rm removes the container; without it, the container stays Exited', () => {
    const removed = plain(m, 'docker run --rm demo-api:a ls').machine;
    expect(removed.world.containers).toHaveLength(0);
    const kept = plain(m, 'docker run demo-api:a ls').machine;
    expect(kept.world.containers[0]?.state.status).toBe('exited');
  });

  it('a program the image does not have: the runtime error, exit 127', () => {
    const r = plain(m, 'docker run --rm --entrypoint git demo-api:a status');
    expect(r.exitCode).toBe(127);
    expect(stderr(r)).toContain('exec: "git": executable file not found in $PATH');
  });

  it('-it sh opens the container shell; exit stops the container', () => {
    const opened = run(m, 'docker run -it demo-api:a sh');
    expect(opened.machine.sessions).toHaveLength(1);
    const ls = run(opened.machine, 'ls');
    expect(text(ls)).toContain('package.json');
    const closed = run(ls.machine, 'exit');
    expect(closed.machine.sessions).toHaveLength(0);
    expect(closed.machine.world.containers[0]?.state.status).toBe('exited');
  });
});

describe('docker push', () => {
  it('there is no registry: Docker Hub refuses (act4-25)', () => {
    const m = built(['docker build -t demo-api:a .']);
    const r = plain(m, 'docker push demo-api:a');
    expect(r.exitCode).toBe(1);
    expect(stdout(r)).toMatch(
      /^The push refers to repository \[docker\.io\/library\/demo-api\]\n([0-9a-f]{12}: Waiting\n)+$/,
    );
    expect(stderr(r)).toBe(
      'push access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed\n',
    );
  });
});
