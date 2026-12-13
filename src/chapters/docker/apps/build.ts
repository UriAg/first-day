/**
 * What the `RUN` steps of Lumen's Dockerfiles do in a `docker build` on prod-01, and which app a
 * built image runs (Acts 4 and 5). Source of truth: chapters/docker/script.md, section 5, "World
 * details for Act 4" ("The build cache", "Build times", "The images built in the day", "What v2
 * does at runtime").
 *
 * The heart of the act: `npm install` without a lockfile resolves `dbpool-lite`'s `^2.3.0` to the
 * newest version published at that moment (2.4.0 from Wednesday on), while `npm ci` installs what
 * `package-lock.json` pins (2.3.1). An image with 2.4.0 runs the broken v2.
 */
import type { BuildHooks, Image, RunStepContext, RunStepResult } from '../../../simulators/docker';
import { DBPOOL_RELEASE, LOCKED } from '../world/clone';

const MB = 1_000_000;

/** Versions `^` resolves to on the day for the packages of the API and the front. */
const NEWEST: Record<string, string> = {
  ...LOCKED,
  pinia: '2.3.0',
  vue: '3.5.13',
  'vue-router': '4.5.0',
  vite: '6.0.5',
};

const DBPOOL = 'dbpool-lite';

/** The version `npm install` picks for a dependency at that moment. */
const resolved = (name: string, now: number): string =>
  name === DBPOOL ? (now >= DBPOOL_RELEASE ? '2.4.0' : '2.3.1') : (NEWEST[name] ?? '1.0.0');

interface PackageJson {
  name?: string;
  version?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function readJson(text: string | undefined): PackageJson | undefined {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as PackageJson;
  } catch {
    return undefined;
  }
}

/** Versions pinned by a lockfile (`packages["node_modules/x"].version`). */
function lockedVersions(text: string | undefined): Record<string, string> {
  const lock = readJson(text) as { packages?: Record<string, { version?: string }> } | undefined;
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(lock?.packages ?? {})) {
    if (key.startsWith('node_modules/') && entry.version) {
      out[key.slice('node_modules/'.length)] = entry.version;
    }
  }
  return out;
}

/**
 * Bytes npm writes while it installs the API's dependencies (its download cache plus the unpacked
 * `node_modules`, before the layer is committed). script gap (chapter data): the script only says
 * the v2.2 build ran out of space in `npm ci` with about 440 MB free; a peak above that makes it so.
 */
export const NPM_INSTALL_PEAK = 520_000_000;

/**
 * npm's own failure when the disk fills while it installs (ENOSPC). TODO(reference): C8-09, the
 * exact lines and exit code of npm 10 on a full disk (errno -28: exit code 228).
 */
export const NPM_ENOSPC = [
  'npm error code ENOSPC',
  'npm error syscall write',
  'npm error errno -28',
  'npm error nospc ENOSPC: no space left on device, write',
  'npm error nospc There appears to be insufficient space on your system to finish.',
  'npm error nospc Clear up some disk space and try again.',
];
export const NPM_ENOSPC_EXIT = 228;

/**
 * `npm install` or `npm ci`. Both install what the lockfile says when it is there (the lockfile's
 * versions satisfy the API's ranges); without it, `npm install` resolves now and `npm ci` fails.
 */
function install({ command, files, workdir, now, freeBytes }: RunStepContext): RunStepResult {
  const project = readJson(files[`${workdir}/package.json`]);
  if (!project) {
    // npm's own error without a package.json (ENOENT), short.
    return {
      exitCode: 254,
      output: [{ at: 300, text: `npm error enoent Could not read package.json` }],
      duration: 400,
    };
  }
  const ci = command === 'npm ci';
  const lockText = files[`${workdir}/package-lock.json`];
  if (ci && lockText === undefined) {
    return {
      exitCode: 1,
      output: [
        {
          at: 300,
          text: 'npm error The `npm ci` command can only install with an existing package-lock.json',
        },
      ],
      duration: 500,
    };
  }
  if (freeBytes < NPM_INSTALL_PEAK) {
    // The disk fills while npm downloads and unpacks: it stops with ENOSPC (C8-09).
    return {
      exitCode: NPM_ENOSPC_EXIT,
      output: NPM_ENOSPC.map((text) => ({ at: 6_400, text })),
      duration: 6_600,
    };
  }
  const locked = lockText !== undefined ? lockedVersions(lockText) : {};
  const deps = { ...(project.dependencies ?? {}), ...(project.devDependencies ?? {}) };
  const installed: Record<string, string> = {};
  const dirs = [`${workdir}/node_modules`];
  for (const name of Object.keys(deps).sort()) {
    const version = locked[name] ?? resolved(name, now);
    const dir = `${workdir}/node_modules/${name}`;
    if (name.startsWith('@')) dirs.push(dir.slice(0, dir.lastIndexOf('/')));
    dirs.push(dir);
    installed[`${dir}/package.json`] =
      `${JSON.stringify({ name, version, main: 'index.js' }, null, 2)}\n`;
    installed[`${dir}/index.js`] = `module.exports = {};\n`;
  }
  const count = Object.keys(deps).length;
  // script gap: npm's own summary line is not captured; written as npm 10 prints it.
  const summary = `added ${count * 17} packages, and audited ${count * 17 + 1} packages in 18s`;
  return {
    files: installed,
    dirs: [...new Set(dirs)],
    output: [
      { at: 17_300, text: '' },
      { at: 17_300, text: summary },
    ],
    duration: 17_800,
    size: 41_200_000,
  };
}

/** `npm run build`: the API's `tsc` or the front's `vite build`. */
function buildApp({ files, workdir }: RunStepContext): RunStepResult {
  const project = readJson(files[`${workdir}/package.json`]);
  if (
    !project ||
    !files[`${workdir}/node_modules/${Object.keys(project.dependencies ?? {})[0]}/package.json`]
  ) {
    return {
      exitCode: 127,
      output: [{ at: 400, text: 'sh: tsc: not found' }],
      duration: 500,
    };
  }
  const name = project.name ?? 'app';
  const front = name === 'lumen-web';
  const script = front ? 'vite build' : 'tsc -p tsconfig.json';
  const dist = `${workdir}/dist`;
  // v2.1 (`7b3e5a0`) adds the recos client: `tsc` compiles it like every other source file.
  const recos = !front && files[`${workdir}/src/recos/recos.client.ts`] !== undefined;
  const out: Record<string, string> = front
    ? {
        [`${dist}/index.html`]: '<!doctype html>\n<div id="app"></div>\n',
        [`${dist}/assets/index.js`]: '(function(){"use strict";})();\n',
      }
    : Object.fromEntries(
        ['main', 'worker', 'migrate', 'app.module'].map((f) => [
          `${dist}/${f}.js`,
          `"use strict";\n// ${f}\nObject.defineProperty(exports, "__esModule", { value: true });\n`,
        ]),
      );
  if (recos) {
    out[`${dist}/recos/recos.client.js`] =
      '"use strict";\n// recos.client\nObject.defineProperty(exports, "__esModule", { value: true });\n';
  }
  // v2.2 (`3d8f0a6`) adds the coupons by category.
  const coupons = !front && files[`${workdir}/src/coupons/category.ts`] !== undefined;
  if (coupons) {
    out[`${dist}/coupons/category.js`] =
      '"use strict";\n// coupons/category\nObject.defineProperty(exports, "__esModule", { value: true });\n';
  }
  return {
    files: out,
    dirs: front
      ? [dist, `${dist}/assets`]
      : [dist, ...(recos ? [`${dist}/recos`] : []), ...(coupons ? [`${dist}/coupons`] : [])],
    output: [
      { at: 512, text: '' },
      { at: 512, text: `> ${name}@${project.version ?? '1.0.0'} build` },
      { at: 512, text: `> ${script}` },
      { at: 512, text: '' },
    ],
    duration: front ? 4_300 : 8_900,
    size: front ? 310_000 : 1_910_000,
  };
}

/** The `dbpool-lite` version inside an image, if it has the API's dependencies. */
export function dbpoolVersion(image: Pick<Image, 'rootfs'>): string | undefined {
  const text = image.rootfs.files[`/app/node_modules/${DBPOOL}/package.json`];
  return readJson(text)?.version;
}

/**
 * The API's programs: what a container runs decides which app comes alive. v2.1 (with the recos
 * client) asks recos on each product page; its worker behaves as v2's (section 10).
 */
const apiApps = (broken: boolean, recos = false, coupons = false): NonNullable<Image['apps']> => [
  {
    cmd: ['node', 'dist/main.js'],
    behavior: broken ? 'api-v2' : recos ? (coupons ? 'api-v22' : 'api-v21') : 'api',
  },
  {
    cmd: ['node', 'dist/worker.js'],
    behavior: broken ? 'worker-v2' : coupons ? 'worker-v22' : 'worker',
  },
  // The migration tool opens its own connection, not through dbpool-lite: unaffected.
  { cmd: ['node', 'dist/migrate.js'], behavior: 'migrations' },
];

const isRecos = (text: string | undefined): boolean => readJson(text)?.name === 'lumen-recos';

/**
 * Which recos a `server.js` is: `8a4c1f9`'s response cache that never forgets (Act 9), `f2d7a60`'s
 * bounded one, or the plain service of Act 7.
 */
function recosBehavior(server: string | undefined): string {
  if (server?.includes('const MAX = 500')) return 'recos-bounded';
  if (server?.includes('response cache on')) return 'recos-cache';
  return 'recos';
}

export const lumenBuildHooks: BuildHooks = {
  run(ctx) {
    if (ctx.command === 'apk add --no-cache curl') {
      return { binaries: ['curl'], duration: 1_600, size: 5_370_000 };
    }
    if (ctx.command === 'npm install' || ctx.command === 'npm ci') return install(ctx);
    if (ctx.command === 'npm run build') return buildApp(ctx);
    return undefined;
  },
  image(image) {
    const files = image.rootfs.files;
    if (files['/app/server.js'] !== undefined && isRecos(files['/app/package.json'])) {
      // recos (Act 7): node:20-alpine plus its two files.
      const size = 135_000_000 + 4_096;
      return {
        apps: [{ cmd: ['node', 'server.js'], behavior: recosBehavior(files['/app/server.js']) }],
        size,
        contentSize: Math.round(size / 3.2),
      };
    }
    if (files['/app/package.json'] === undefined || files['/app/dist/main.js'] === undefined) {
      return {};
    }
    const version = dbpoolVersion(image);
    // Sizes (implementation data, consistent with Act 1's): with `src`, `test` and the rest of
    // the folder about 205 MB; a multi-stage final stage about 190 MB.
    const whole = Object.keys(files).some((p) => p.startsWith('/app/src/'));
    const size = (whole ? 205 : 190) * MB + Object.keys(files).length * 1_000;
    const recos = files['/app/dist/recos/recos.client.js'] !== undefined;
    const coupons = files['/app/dist/coupons/category.js'] !== undefined;
    return {
      apps: apiApps(version === '2.4.0', recos, coupons),
      size,
      contentSize: Math.round(size / 4.1),
    };
  },
};
