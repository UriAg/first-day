/**
 * The repo that the player sees: `lumen/lumen`, the same one that the Docker course clones on
 * prod-01, with `api/` and `web/`. The course's project is what is inside `api/`; the judge and
 * `reference/solid` know it without that folder. The rest is only to be read.
 */
import { LUMEN } from '../../../companies/lumen';
import type { Project } from '../../../simulators/typescript/project';
import { sha, type Commit, type Release } from '../../../simulators/workflow';

/** Where the project of the course is in the repo. */
export const INSIDE = 'api/';

export const toRepo = (files: Project): Project =>
  Object.fromEntries(Object.entries(files).map(([path, text]) => [`${INSIDE}${path}`, text]));

export const fromRepo = (files: Project): Project =>
  Object.fromEntries(
    Object.entries(files).flatMap(([path, text]) =>
      path.startsWith(INSIDE) ? [[path.slice(INSIDE.length), text]] : [],
    ),
  );

/** `src/cart/cart-summary.ts` or `api/src/cart/cart-summary.ts`: as the repo names it. */
export const repoPath = (path: string): string =>
  path.startsWith(INSIDE) ? path : `${INSIDE}${path}`;

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** What nobody edits in this course: the front, and the settings of the repo. */
export const OTHER_FILES: Project = {
  'README.md': `# lumen

La tienda de Lumen, en un solo repo.

- \`api/\`: carrito, cobro, cupones, mails y facturas. Equipo API.
- \`web/\`: lo que se ve en la tienda. Equipo web.

## Para trabajar

\`\`\`
npm run dev     # la tienda en tu máquina: http://localhost:3000
npm test
\`\`\`

En \`main\` no se commitea: cada cambio va en su rama y entra por una pull request.
`,
  'package.json': json({
    name: 'lumen',
    version: '1.0.0',
    private: true,
    workspaces: ['api', 'web'],
    scripts: {
      dev: 'node scripts/dev.js',
      test: 'vitest run --passWithNoTests',
      typecheck: 'tsc --noEmit -p api',
      build: 'npm run build --workspaces',
    },
  }),
  'ci.yml': `# Corre con cada push a una pull request.
steps:
  - npm run typecheck
  - npm test
  - npm run build

# Y esto, cuando la pull request entra en main.
deploy:
  - docker build -t lumen-api:$SHA api
  - API_TAG=$SHA docker compose up -d --wait api
`,
  'api/package.json': json({
    name: 'lumen-api',
    version: '1.0.0',
    private: true,
    scripts: { build: 'tsc -p tsconfig.json', start: 'node dist/main.js' },
  }),
  'api/tsconfig.json': json({
    compilerOptions: { module: 'esnext', target: 'es2022', strict: true, outDir: 'dist' },
    include: ['src'],
  }),
  'web/package.json': json({
    name: 'lumen-web',
    version: '1.0.0',
    private: true,
    scripts: { build: 'vite build' },
    dependencies: { pinia: '^2.3.0', vue: '^3.5.13', 'vue-router': '^4.5.0' },
    devDependencies: { vite: '^6.0.5' },
  }),
  'web/index.html': '<!doctype html>\n<div id="app"></div>\n',
  'web/src/main.js': `import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';

createApp(App).use(router).mount('#app');
`,
  'web/src/pages/CartPage.vue': `<script setup>
import { useRoute } from 'vue-router';
import { api } from '../api';

// La cuenta la hace la API: acá solo se muestra.
const cart = await api.get(\`/carts/\${useRoute().params.id}\`);
</script>

<template>
  <CartLines :lines="cart.lines" />
  <CartTotals :subtotal="cart.subtotal" :discount="cart.discount" :total="cart.total" />
</template>
`,
};

/** Why one of those cannot be edited. */
export const whoseIs = (path: string): string =>
  path.startsWith('web/')
    ? 'Esto es del equipo de web. Para este ticket no hace falta.'
    : 'Es de la configuración del repo. Para este ticket no hace falta.';

const FRONT = 'Equipo web';
export const EMAILS: Readonly<Record<string, string>> = {
  Nico: 'nico@lumen.example',
  Marina: 'marina@lumen.example',
  Lucía: 'lucia@lumen.example',
  [FRONT]: 'web@lumen.example',
};

const commit = (author: string, date: string, message: string): Commit => ({
  sha: sha(`${date} ${message}`),
  message,
  author,
  at: Date.parse(date),
  changes: {},
  pushedAt: Date.parse(date),
});

/** The last commits of `main` when the course begins, the newest first. */
export const HISTORY: readonly Commit[] = [
  commit(FRONT, '2027-01-12T16:20:00Z', 'web: fotos más livianas en el catálogo'),
  commit('Nico', '2027-01-07T10:12:00Z', 'api: decir cuánto se ahorró en el mail de compra'),
  commit('Marina', '2027-01-04T14:47:00Z', 'ci: construir y deployar lo que se mergea a main'),
  commit('Nico', '2026-12-09T11:05:00Z', 'api: tope de descuento en el checkout'),
  commit(FRONT, '2026-11-10T15:31:00Z', 'web: el carrito muestra el descuento'),
  commit('Nico', '2026-09-21T10:42:00Z', 'api: guardar el descuento en el pedido'),
  commit('Nico', '2026-08-12T09:58:00Z', 'api: resumen del pedido para el mail y la factura'),
];

export const REPO: Release['repo'] = {
  name: 'lumen/lumen',
  url: LUMEN.sites.git,
  site: LUMEN.sites.store,
  service: 'api',
};
export const FIRST_PULL = 318;
