/**
 * Lumen's monorepo clone on prod-01, `/srv/build/lumen` (Acts 4 and 5): the API's files at each
 * commit the story needs, the Dockerfiles, and the git history with the commits Nico pushes
 * during the day. Source of truth: chapters/docker/script.md, section 5, "World details for Act
 * 4" ("How Lumen builds", "The clone", "The Dockerfiles"). Everything is fictional: `dbpool-lite`
 * is not a real package and the secrets are demo values.
 */
import type { NodeMeta } from '../../../simulators/shell';
import { hexId } from '../../../simulators/docker';
import type { GitCommit, GitWorld } from '../../../simulators/git';

export const CLONE = '/srv/build/lumen';
export const API_DIR = `${CLONE}/api`;
export const WEB_DIR = `${CLONE}/web`;
export const REMOTE = 'git@git.lumen.example:lumen/lumen.git';

/** A commit's full SHA: the short one the script gives, then deterministic hex. */
export const fullSha = (short: string): string =>
  short + hexId(`lumen/commit/${short}`).slice(0, 40 - short.length);

export const SHORT = {
  v9c: '9c1d2e0',
  redis: '7d10b3e',
  v1: '4f2a91c',
  copyAll: 'e03c7a2',
  v2: 'b81e4d7',
  fix: 'c5a09f3',
  lockfile: 'd2f6b18',
} as const;

const nov = (day: number, h: number, m: number) => Date.UTC(2025, 10, day, h, m);
/** December 2025, as `base.ts`'s `at` (not imported: `files.ts` imports this module). */
const at = (day: number, h: number, m: number) => Date.UTC(2025, 11, day, h, m);

/** When files were pulled into the clone (their mtimes). */
export const PULLS = {
  /** The pull that brought `dbpool-lite` into `package.json`. */
  packageJson: nov(18, 11, 29),
  /** The v1 deploy's pull (Friday). */
  friday: at(5, 18, 5),
  /** Lucía's pull of v2 on Thursday morning. */
  thursday: at(11, 8, 52),
};

/** `dbpool-lite` 2.4.0 was published on Wednesday (renames `host` to `hostname`). */
export const DBPOOL_RELEASE = at(10, 15, 0);

// --- The Dockerfiles ---------------------------------------------------------------------------

/** v1 (4f2a91c, also 9c1d2e0). */
export const DOCKERFILE_V1 = `FROM node:20-alpine
RUN apk add --no-cache curl
WORKDIR /app
COPY package.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
`;

/** A: v2 as merged (b81e4d7, introduced by e03c7a2). */
export const DOCKERFILE_A = `FROM node:20-alpine
RUN apk add --no-cache curl
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
`;

/** B: Nico's fix (c5a09f3), multi-stage. */
export const DOCKERFILE_B = `FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:20-alpine
RUN apk add --no-cache curl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
`;

/** C (d2f6b18): B with the build stage installing from the lockfile. */
export const DOCKERFILE_C = DOCKERFILE_B.replace(
  'COPY package.json ./\nRUN npm install',
  'COPY package.json package-lock.json ./\nRUN npm ci',
);

/** Nico's `.dockerignore` (c5a09f3). */
export const DOCKERIGNORE = '.env\n.git\nnode_modules\ndist\n';

// --- The API's files ---------------------------------------------------------------------------

/** The API's dependencies (a dozen; `npm ls` lists them) and what `^` resolves to on the day. */
export const API_DEPENDENCIES: Record<string, string> = {
  '@nestjs/common': '^10.4.15',
  '@nestjs/config': '^3.3.0',
  '@nestjs/core': '^10.4.15',
  '@nestjs/platform-express': '^10.4.15',
  'class-transformer': '^0.5.1',
  'class-validator': '^0.14.1',
  'dbpool-lite': '^2.3.0',
  ioredis: '^5.4.1',
  mysql2: '^3.11.5',
  nodemailer: '^6.9.16',
  'reflect-metadata': '^0.2.2',
  rxjs: '^7.8.1',
};

const API_PACKAGE_JSON = `${JSON.stringify(
  {
    name: 'lumen-api',
    version: '1.0.0',
    private: true,
    scripts: {
      build: 'tsc -p tsconfig.json',
      start: 'node dist/main.js',
      worker: 'node dist/worker.js',
      migrate: 'node dist/migrate.js',
      test: 'jest',
    },
    dependencies: API_DEPENDENCIES,
    devDependencies: { '@types/node': '^20.17.10', jest: '^29.7.0', typescript: '^5.7.2' },
  },
  null,
  2,
)}\n`;

/** The lockfile pins each dependency (`dbpool-lite` 2.3.1, the newest on 18 November). */
export const LOCKED: Record<string, string> = {
  '@nestjs/common': '10.4.15',
  '@nestjs/config': '3.3.0',
  '@nestjs/core': '10.4.15',
  '@nestjs/platform-express': '10.4.15',
  'class-transformer': '0.5.1',
  'class-validator': '0.14.1',
  'dbpool-lite': '2.3.1',
  ioredis: '5.4.1',
  mysql2: '3.11.5',
  nodemailer: '6.9.16',
  'reflect-metadata': '0.2.2',
  rxjs: '7.8.1',
};

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Hex digits as base64 (an `integrity` field), without Node's Buffer (this runs in the browser). */
function base64(hex: string): string {
  const bytes = hex.match(/../g)?.map((b) => parseInt(b, 16)) ?? [];
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a = 0, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(n >> 18) & 63] ?? '';
    out += B64[(n >> 12) & 63] ?? '';
    out += b === undefined ? '=' : (B64[(n >> 6) & 63] ?? '');
    out += c === undefined ? '=' : (B64[n & 63] ?? '');
  }
  return out;
}

function lockEntry(name: string, version: string): Record<string, unknown> {
  const base = name.replace(/^@[^/]+\//, '');
  return {
    version,
    resolved: `https://registry.npmjs.org/${name}/-/${base}-${version}.tgz`,
    integrity: `sha512-${base64(hexId(`lock/${name}@${version}`) + hexId(`lock2/${name}`))}`,
    license: 'MIT',
  };
}

const API_LOCKFILE = `${JSON.stringify(
  {
    name: 'lumen-api',
    version: '1.0.0',
    lockfileVersion: 3,
    requires: true,
    packages: {
      '': { name: 'lumen-api', version: '1.0.0', dependencies: API_DEPENDENCIES },
      ...Object.fromEntries(
        Object.entries(LOCKED).map(([name, v]) => [`node_modules/${name}`, lockEntry(name, v)]),
      ),
    },
  },
  null,
  2,
)}\n`;

/** Lucía's August copy of prod's `.env`, forgotten in `api/` (script: "api/.env"). */
export const STRAY_ENV = `# Copia del .env de prod para probar la API a mano (Lucía, agosto)
DB_HOST=db
DB_PASSWORD=demo-db-lumen-2024
PAYMENT_API_KEY=demo-pay-0a1b2c3d
`;
export const STRAY_ENV_MTIME = Date.UTC(2025, 7, 14, 16, 2);

// script gap: `.env.example`, `README.md`, `tsconfig.json`, `src/` and `test/` have no content in
// the script (only their place in `ls -la`); written as plain project files.
const ENV_EXAMPLE = `# Copiá este archivo como .env para correr la API a mano.
DB_HOST=db
DB_USER=lumen
DB_PASSWORD=
REDIS_HOST=redis
PAYMENT_API_KEY=
`;

const GITIGNORE = 'node_modules\ndist\n.env\n';

const README = `# lumen-api

La API de la tienda (NestJS): catálogo, carrito, checkout y cupones.

## Desarrollo

\`\`\`
npm install
npm run build
node dist/main.js
\`\`\`

Necesita una base MySQL y un Redis: las variables están en \`.env.example\`.

## Imagen

La imagen se construye en prod-01, desde \`/srv/build/lumen/api\`, con el commit como tag.
`;

/** tsconfig.json changed with 4f2a91c (strict mode): before it, the Nov builds' one. */
const tsconfig = (strict: boolean) =>
  `${JSON.stringify(
    {
      compilerOptions: {
        module: 'commonjs',
        target: 'ES2021',
        outDir: './dist',
        rootDir: './src',
        emitDecoratorMetadata: true,
        experimentalDecorators: true,
        ...(strict ? { strict: true } : {}),
        skipLibCheck: true,
      },
      include: ['src'],
    },
    null,
    2,
  )}\n`;

/** The source files at a version of the API (their content says which; nobody reads them). */
function apiSources(version: string, coupons: boolean): Record<string, string> {
  const header = `// lumen-api ${version}\n`;
  return {
    'src/main.ts': `${header}import { NestFactory } from '@nestjs/core';\nimport { AppModule } from './app.module';\n\nasync function bootstrap() {\n  const app = await NestFactory.create(AppModule);\n  await app.listen(3000);\n}\nbootstrap();\n`,
    'src/app.module.ts': `${header}import { Module } from '@nestjs/common';\n\n@Module({})\nexport class AppModule {}\n`,
    'src/worker.ts': `${header}// Mails de confirmación y facturas, desde las colas de Redis.\n`,
    'src/migrate.ts': `${header}// Migraciones del esquema de la base.\n`,
    'src/database/pool.ts': `${header}import { createPool } from 'dbpool-lite';\n\nexport const pool = createPool({\n  host: process.env.DB_HOST,\n  user: process.env.DB_USER,\n  password: process.env.DB_PASSWORD,\n});\n`,
    'src/catalog/products.controller.ts': `${header}// GET /products\n`,
    'src/checkout/checkout.service.ts': `${header}// POST /checkout\n`,
    ...(coupons ? { 'src/checkout/coupons.ts': `${header}// Cupones de descuento.\n` } : {}),
    'src/health/health.controller.ts': `${header}// GET /health\n`,
    'test/e2e/checkout.e2e-spec.ts': `${header}// Checkout de punta a punta.\n`,
  };
}

/** The API's folder at a commit, relative to it (plus its Dockerfile). */
export function apiTree(commit: 'nov18' | '9c1d2e0' | '4f2a91c' | 'b81e4d7'): {
  files: Record<string, string>;
  meta: Record<string, NodeMeta>;
} {
  const v2 = commit === 'b81e4d7';
  const files: Record<string, string> = {
    Dockerfile: v2 ? DOCKERFILE_A : DOCKERFILE_V1,
    'package.json': API_PACKAGE_JSON,
    'package-lock.json': API_LOCKFILE,
    'tsconfig.json': tsconfig(commit === '4f2a91c' || v2),
    '.gitignore': GITIGNORE,
    '.env.example': ENV_EXAMPLE,
    'README.md': README,
    ...apiSources(commit, v2),
  };
  if (v2) files['.env'] = STRAY_ENV;
  const dev = (mtime: number, mode?: string): NodeMeta => ({
    owner: 'dev',
    group: 'dev',
    mtime,
    ...(mode ? { mode } : {}),
  });
  const meta: Record<string, NodeMeta> = {};
  for (const path of Object.keys(files)) {
    const thursday = v2 && (path === 'Dockerfile' || /^(src|test)\//.test(path));
    const old = path === 'package.json' || path === 'package-lock.json';
    meta[path] = dev(thursday ? PULLS.thursday : old ? PULLS.packageJson : PULLS.friday);
  }
  // Mode 644 (the default umask): user `node` can read it inside the image.
  if (v2) meta['.env'] = dev(STRAY_ENV_MTIME, '644');
  for (const dir of ['src', 'src/database', 'src/catalog', 'src/checkout', 'src/health', 'test']) {
    meta[dir] = dev(v2 ? PULLS.thursday : PULLS.friday);
  }
  meta['test/e2e'] = dev(v2 ? PULLS.thursday : PULLS.friday);
  return { files, meta };
}

// --- The front's folder (a build from it builds the front, not the API) ------------------------

const WEB_PACKAGE_JSON = `${JSON.stringify(
  {
    name: 'lumen-web',
    version: '1.0.0',
    private: true,
    scripts: { build: 'vite build' },
    dependencies: { pinia: '^2.3.0', vue: '^3.5.13', 'vue-router': '^4.5.0' },
    devDependencies: { vite: '^6.0.5' },
  },
  null,
  2,
)}\n`;

// script gap: the front's Dockerfile is not given; a two-stage build onto nginx, as section 0's
// "nginx + Vue" describes the image.
const WEB_DOCKERFILE = `FROM node:20-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
`;

const WEB_FILES: Record<string, string> = {
  Dockerfile: WEB_DOCKERFILE,
  'package.json': WEB_PACKAGE_JSON,
  'nginx.conf': 'server {\n    listen 80;\n    root /usr/share/nginx/html;\n}\n',
  'index.html': '<!doctype html>\n<div id="app"></div>\n',
  'src/main.js': "import { createApp } from 'vue';\n",
};

// --- The clone on the server --------------------------------------------------------------------

/** The clone's files at Thursday 08:52 (HEAD b81e4d7), as host paths. */
export function cloneFiles(): {
  files: Record<string, string>;
  dirs: string[];
  meta: Record<string, NodeMeta>;
} {
  const api = apiTree('b81e4d7');
  const files: Record<string, string> = {
    [`${CLONE}/.git/HEAD`]: 'ref: refs/heads/main\n',
  };
  const meta: Record<string, NodeMeta> = {
    [CLONE]: { owner: 'dev', group: 'dev', mode: '755', mtime: PULLS.friday },
    [`${CLONE}/.git`]: { owner: 'dev', group: 'dev', mtime: PULLS.thursday },
    [`${CLONE}/.git/HEAD`]: { owner: 'dev', group: 'dev', mtime: PULLS.thursday },
    [API_DIR]: { owner: 'dev', group: 'dev', mtime: PULLS.thursday },
    [WEB_DIR]: { owner: 'dev', group: 'dev', mtime: PULLS.friday },
    '/srv/build': { owner: 'dev', group: 'dev', mode: '755' },
  };
  for (const [path, content] of Object.entries(api.files)) {
    files[`${API_DIR}/${path}`] = content;
  }
  for (const [path, m] of Object.entries(api.meta)) meta[`${API_DIR}/${path}`] = m;
  for (const [path, content] of Object.entries(WEB_FILES)) {
    files[`${WEB_DIR}/${path}`] = content;
    meta[`${WEB_DIR}/${path}`] = { owner: 'dev', group: 'dev', mtime: PULLS.friday };
  }
  return { files, dirs: [`${CLONE}/.git/refs/heads`], meta };
}

/** The API's folder at a commit, as host paths (for the snapshot's earlier builds). */
export function apiFilesAt(commit: Parameters<typeof apiTree>[0]): {
  files: Record<string, string>;
  meta: Record<string, NodeMeta>;
} {
  const tree = apiTree(commit);
  return {
    files: Object.fromEntries(Object.entries(tree.files).map(([p, c]) => [`${API_DIR}/${p}`, c])),
    meta: Object.fromEntries(Object.entries(tree.meta).map(([p, m]) => [`${API_DIR}/${p}`, m])),
  };
}

// --- git ------------------------------------------------------------------------------------------

// script gap: commit authors and dates are not given. The API's commits are Nico's; the front's
// part of the history is signed by the front team's shared account.
const NICO = { name: 'Nico', email: 'nico@lumen.example' };
const FRONT = { name: 'Front Lumen', email: 'front@lumen.example' };

function commit(
  short: string,
  parent: string | undefined,
  author: { name: string; email: string },
  date: number,
  message: string,
  changes: GitCommit['changes'] = {},
): GitCommit {
  return {
    sha: fullSha(short),
    ...(parent ? { parent: fullSha(parent) } : {}),
    author,
    date,
    message,
    changes,
  };
}

/** The commits pushed during the day: `c5a09f3` (end of M4.2) and `d2f6b18` (end of M5.3). */
export const PUSHED = {
  fix: fullSha(SHORT.fix),
  lockfile: fullSha(SHORT.lockfile),
};

export const COMMITS: GitCommit[] = [
  commit(SHORT.v9c, undefined, FRONT, nov(21, 16, 12), 'web: buscador en el catálogo'),
  commit(SHORT.redis, SHORT.v9c, NICO, at(2, 11, 14), 'api: reintentos al conectar con redis'),
  commit(SHORT.v1, SHORT.redis, FRONT, at(5, 17, 41), 'web+api: precios con IVA en el carrito'),
  commit(SHORT.copyAll, SHORT.v1, NICO, at(10, 19, 22), 'api: Dockerfile más simple (COPY . .)'),
  commit(SHORT.v2, SHORT.copyAll, NICO, at(10, 21, 47), 'api: cupones de descuento en el checkout'),
  commit(SHORT.fix, SHORT.v2, NICO, at(11, 9, 33), 'api: .dockerignore y build multi-stage', {
    'api/.dockerignore': { content: DOCKERIGNORE },
    'api/Dockerfile': { content: DOCKERFILE_B },
  }),
  commit(SHORT.lockfile, SHORT.fix, NICO, at(11, 14, 3), 'api: instalar con el lockfile (npm ci)', {
    'api/Dockerfile': { content: DOCKERFILE_C },
  }),
];

/** The clone at Thursday 08:52: `HEAD` and `origin/main` at b81e4d7; the day's commits not pushed. */
export function cloneGit(): GitWorld {
  const head = fullSha(SHORT.v2);
  return {
    commits: Object.fromEntries(COMMITS.map((c) => [c.sha, c])),
    remotes: [{ url: REMOTE, branch: 'main', tip: head }],
    repos: [{ path: CLONE, branch: 'main', remoteUrl: REMOTE, head, fetched: head, owner: 'dev' }],
  };
}

// --- Act 7: recos (Friday 12 December) -----------------------------------------------------------

/** Nico's Friday commits (section 10, "Friday afternoon: recos") and Monday's rename. */
export const RECOS_SHORT = {
  recos: 'a41c6d2',
  v21: '7b3e5a0',
  rename: '5f0d9e3',
} as const;

/** The monorepo's root `compose.yaml` as Nico pushed it (section 10, verbatim). */
export const ROOT_COMPOSE = `# Para probar recos en el server, contra la API de prod (Nico)
services:
  recos:
    build: ./recos
    image: lumen-recos:dev
    environment:
      API_URL: http://api:3000
`;

/** `5f0d9e3`: the same file with its own project name on its first line (M7.3). */
export const ROOT_COMPOSE_RENAMED = `name: lumen-dev\n${ROOT_COMPOSE}`;

// script gap: recos's files are named ("a small Node service: package.json, package-lock.json,
// server.js, Dockerfile, .dockerignore") but not given. A dependency-free service on Node's own
// `http` and `fetch`, so its image has no npm step; its behavior is the script's ("recos at
// runtime"): port 4000, `/health`, `/recs?product=<id>` with four IDs, the catalog every 5 minutes.
const RECOS_PACKAGE_JSON = `${JSON.stringify(
  {
    name: 'lumen-recos',
    version: '1.0.0',
    private: true,
    description: 'Recomendaciones de productos para la tienda',
    main: 'server.js',
    scripts: { start: 'node server.js' },
  },
  null,
  2,
)}\n`;

const RECOS_LOCKFILE = `${JSON.stringify(
  {
    name: 'lumen-recos',
    version: '1.0.0',
    lockfileVersion: 3,
    requires: true,
    packages: { '': { name: 'lumen-recos', version: '1.0.0' } },
  },
  null,
  2,
)}\n`;

const RECOS_SERVER = `// recos: recomendaciones de productos (Nico).
// Sin dependencias: el http y el fetch de Node.
const http = require('node:http');

const API_URL = process.env.API_URL || 'http://localhost:3000';
const PORT = 4000;
const EVERY = 5 * 60 * 1000;

let catalog = [];

async function refresh() {
  try {
    const res = await fetch(\`\${API_URL}/products\`);
    catalog = await res.json();
    console.log(\`LOG [Recos] catalog refreshed: \${catalog.length} products\`);
  } catch (err) {
    console.warn(\`WARN [Recos] catalog refresh failed: \${err.cause?.message ?? err.message}\`);
  }
}

// Cuatro productos por producto, siempre los mismos.
function recommendations(product) {
  return [1, 2, 3, 4].map((i) => 100 + ((product * 7 + i * 31) % 240));
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://recos');
    res.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/health') return res.end(JSON.stringify({ status: 'ok' }));
    if (url.pathname === '/recs') {
      const product = Number(url.searchParams.get('product'));
      return res.end(JSON.stringify({ product, recommendations: recommendations(product) }));
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not found' }));
  })
  .listen(PORT);

refresh();
setInterval(refresh, EVERY);

// Docker manda SIGTERM al parar: salimos enseguida.
process.on('SIGTERM', () => process.exit(0));
`;

const RECOS_DOCKERFILE = `FROM node:20-alpine
WORKDIR /app
COPY package.json server.js ./
ENV NODE_ENV=production
USER node
EXPOSE 4000
CMD ["node", "server.js"]
`;

const RECOS_DOCKERIGNORE = 'node_modules\n';

// script gap: what `7b3e5a0` changes in the API's code is described ("makes the API ask recos for
// each product page, at the URL in RECOS_URL"), not given: one new client file.
const RECOS_CLIENT = `// lumen-api 7b3e5a0
// Recomendaciones para la página de producto: le pregunta a recos, en RECOS_URL.
import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class RecosClient {
  private readonly logger = new Logger(RecosClient.name);

  async for(product: number): Promise<number[]> {
    try {
      const res = await fetch(\`\${process.env.RECOS_URL}/recs?product=\${product}\`);
      return (await res.json()).recommendations;
    } catch (err) {
      this.logger.error(err.cause?.message ?? err.message);
      throw err;
    }
  }
}
`;

/** The API's `.env.example` with Nico's line (his notebook's value). */
export const ENV_EXAMPLE_V21 = `${ENV_EXAMPLE}RECOS_URL=http://localhost:4000\n`;

/** Friday afternoon's two commits, with what each brings to the clone. */
export const RECOS_COMMITS: GitCommit[] = [
  commit(
    RECOS_SHORT.recos,
    SHORT.lockfile,
    NICO,
    Date.UTC(2025, 11, 12, 15, 52, 10),
    'recos: servicio de recomendaciones',
    {
      'recos/package.json': { content: RECOS_PACKAGE_JSON },
      'recos/package-lock.json': { content: RECOS_LOCKFILE },
      'recos/server.js': { content: RECOS_SERVER },
      'recos/Dockerfile': { content: RECOS_DOCKERFILE },
      'recos/.dockerignore': { content: RECOS_DOCKERIGNORE },
      'compose.yaml': { content: ROOT_COMPOSE },
    },
  ),
  commit(
    RECOS_SHORT.v21,
    RECOS_SHORT.recos,
    NICO,
    Date.UTC(2025, 11, 12, 16, 18, 44),
    'api: recomendaciones en la página de producto (v2.1)',
    {
      'api/.env.example': { content: ENV_EXAMPLE_V21 },
      'api/src/recos/recos.client.ts': { content: RECOS_CLIENT },
    },
  ),
];

/** Nico's push in M7.3 (`5f0d9e3`): its author date is the push's moment minus 2 minutes. */
export const renameCommit = (pushedAt: number): GitCommit =>
  commit(
    RECOS_SHORT.rename,
    RECOS_SHORT.v21,
    NICO,
    pushedAt - 120_000,
    'recos: el compose de prueba con nombre propio (lumen-dev)',
    { 'compose.yaml': { content: ROOT_COMPOSE_RENAMED } },
  );

// --- Act 8: the v2.2 (Wednesday 17 December) -----------------------------------------------------

/** Nico's v2.2 commit (section 11, "Wednesday 09:12: the failed build"). */
export const V22_SHORT = '3d8f0a6';

// script gap: what `3d8f0a6` changes is described ("cupones por categoría", "touches `api/src/`
// only"), not given: one new source file.
const CATEGORY_COUPONS = `// lumen-api 3d8f0a6
// Cupones por categoría: un cupón puede valer solo para los productos de una categoría.
export interface CategoryCoupon {
  code: string;
  category: string;
  percent: number;
}

export const appliesTo = (coupon: CategoryCoupon, product: { category: string }): boolean =>
  coupon.category === product.category;
`;

// script gap: section 12 says the v2.2's product page sends the visitor's cart to recos (for the
// coupons by category); how the client builds the query is not given.
const RECOS_CLIENT_V22 = RECOS_CLIENT.replace('// lumen-api 7b3e5a0', '// lumen-api 3d8f0a6')
  .replace(
    '  async for(product: number): Promise<number[]> {',
    '  // Con el carrito del visitante: recos prefiere sus categorías (cupones por categoría).\n  async for(product: number, cart: number[] = []): Promise<number[]> {',
  )
  .replace(
    '`${process.env.RECOS_URL}/recs?product=${product}`',
    "`${process.env.RECOS_URL}/recs?product=${product}&cart=${cart.join(',')}`",
  );

export const V22_COMMIT: GitCommit = commit(
  V22_SHORT,
  RECOS_SHORT.rename,
  NICO,
  Date.UTC(2025, 11, 17, 9, 5, 51),
  'api: cupones por categoría (v2.2)',
  {
    'api/src/coupons/category.ts': { content: CATEGORY_COUPONS },
    'api/src/recos/recos.client.ts': { content: RECOS_CLIENT_V22 },
  },
);

// --- Act 9: recos's cache (Wednesday 17 and Thursday 18 December) ---------------------------------

/** Nico's recos commits of Act 9 (section 12). */
export const RECOS_CACHE_SHORT = {
  cache: '8a4c1f9',
  bounded: 'f2d7a60',
} as const;

// script gap: section 12 gives the parts of `8a4c1f9`'s server.js that change; the rest is
// `a41c6d2`'s (the refresh, the SIGTERM handler) and `recommendations(product, cart)`'s body is
// "the implementation picks the order": the cart's products first, then the formula's.
const RECOS_SERVER_CACHE = `// recos: recomendaciones de productos (Nico).
// Sin dependencias: el http y el fetch de Node.
const http = require('node:http');

const API_URL = process.env.API_URL || 'http://localhost:3000';
const PORT = 4000;
const EVERY = 5 * 60 * 1000;

let catalog = [];

// Caché de respuestas: algunas recomendaciones tardaban (lo vio Lucía con el debug).
const cache = new Map();

async function refresh() {
  try {
    const res = await fetch(\`\${API_URL}/products\`);
    catalog = await res.json();
    console.log(\`LOG [Recos] catalog refreshed: \${catalog.length} products\`);
  } catch (err) {
    console.warn(\`WARN [Recos] catalog refresh failed: \${err.cause?.message ?? err.message}\`);
  }
}

// Cuatro productos por producto; si hay carrito, prefiere sus categorías.
function recommendations(product, cart) {
  const four = [1, 2, 3, 4].map((i) => 100 + ((product * 7 + i * 31) % 240));
  const inCart = (id) => cart.some((c) => c % 12 === id % 12);
  return [...four.filter(inCart), ...four.filter((id) => !inCart(id))];
}

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://recos');
    res.setHeader('Content-Type', 'application/json');
    if (url.pathname === '/health') return res.end(JSON.stringify({ status: 'ok' }));
    if (url.pathname === '/recs') {
      const key = url.search; // ?product=…&cart=…
      let entry = cache.get(key);
      if (!entry) {
        const product = Number(url.searchParams.get('product'));
        const cart = (url.searchParams.get('cart') || '').split(',').filter(Boolean).map(Number);
        entry = {
          // el catálogo con el que se calculó, para saber si quedó viejo
          catalog: Buffer.from(JSON.stringify(catalog)),
          body: Buffer.from(
            JSON.stringify({ product, recommendations: recommendations(product, cart) }),
          ),
        };
        cache.set(key, entry);
      }
      return res.end(entry.body);
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not found' }));
  })
  .listen(PORT, () => console.log('LOG [Recos] listening on 4000 (response cache on)'));

refresh();
setInterval(refresh, EVERY);

// Docker manda SIGTERM al parar: salimos enseguida.
process.on('SIGTERM', () => process.exit(0));
`;

// script gap: section 12 gives `f2d7a60`'s cache (`MAX`, `remember`) and says the handler stores
// only the body and the refresh clears the cache; the start line is not given and stays
// `8a4c1f9`'s.
const RECOS_SERVER_BOUNDED = RECOS_SERVER_CACHE.replace(
  `// Caché de respuestas: algunas recomendaciones tardaban (lo vio Lucía con el debug).
const cache = new Map();
`,
  `// Caché de respuestas, acotada: guarda las 500 más recientes (un Map recuerda el orden).
const MAX = 500;
const cache = new Map();

function remember(key, body) {
  cache.delete(key);
  cache.set(key, body);
  if (cache.size > MAX) cache.delete(cache.keys().next().value);
}
`,
)
  .replace(
    `    catalog = await res.json();
`,
    `    catalog = await res.json();
    cache.clear();
`,
  )
  .replace(
    `      const key = url.search; // ?product=…&cart=…
      let entry = cache.get(key);
      if (!entry) {
        const product = Number(url.searchParams.get('product'));
        const cart = (url.searchParams.get('cart') || '').split(',').filter(Boolean).map(Number);
        entry = {
          // el catálogo con el que se calculó, para saber si quedó viejo
          catalog: Buffer.from(JSON.stringify(catalog)),
          body: Buffer.from(
            JSON.stringify({ product, recommendations: recommendations(product, cart) }),
          ),
        };
        cache.set(key, entry);
      }
      return res.end(entry.body);`,
    `      const key = url.search; // ?product=…&cart=…
      let body = cache.get(key);
      if (!body) {
        const product = Number(url.searchParams.get('product'));
        const cart = (url.searchParams.get('cart') || '').split(',').filter(Boolean).map(Number);
        body = Buffer.from(
          JSON.stringify({ product, recommendations: recommendations(product, cart) }),
        );
      }
      remember(key, body);
      return res.end(body);`,
  );

/** `8a4c1f9` `recos: caché de respuestas` (Nico, Wed Dec 17 16:38:12 2025; section 12). */
export const RECOS_CACHE_COMMIT: GitCommit = commit(
  RECOS_CACHE_SHORT.cache,
  V22_SHORT,
  NICO,
  Date.UTC(2025, 11, 17, 16, 38, 12),
  'recos: caché de respuestas',
  { 'recos/server.js': { content: RECOS_SERVER_CACHE } },
);

/** Nico's push in Act 9's challenge (`f2d7a60`): its author date is the push's moment minus 2 min. */
export const boundedCacheCommit = (pushedAt: number): GitCommit =>
  commit(
    RECOS_CACHE_SHORT.bounded,
    RECOS_CACHE_SHORT.cache,
    NICO,
    pushedAt - 120_000,
    'recos: caché acotada (500 entradas) y sin copiar el catálogo',
    { 'recos/server.js': { content: RECOS_SERVER_BOUNDED } },
  );

/** The two recos `server.js` of Act 9, for tests and the build. */
export const RECOS_SERVERS = { cache: RECOS_SERVER_CACHE, bounded: RECOS_SERVER_BOUNDED };
