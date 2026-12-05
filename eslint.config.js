import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

/**
 * Layer boundaries (docs/architecture/technical-design.md, section 7).
 * Each layer declares what it must NOT import. If a rule gets in the way, the problem is
 * usually the design, not the lint: check the technical design before relaxing it.
 */
const layer = (name) => [`**/${name}`, `**/${name}/**`];
const noReact = [
  { name: 'react', message: 'This layer is plain TypeScript: it does not use React.' },
];

const boundary = (files, forbidden, message, extra = []) => ({
  files,
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: extra,
        patterns: [{ group: forbidden.flatMap(layer), message }],
      },
    ],
  },
});

export default tseslint.config(
  // reference/ is the real Node stack used to capture outputs, not part of the app.
  { ignores: ['dist', 'coverage', 'node_modules', 'chapters/*/private', 'reference'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  { files: ['*.{js,ts}'], languageOptions: { globals: globals.node } },

  // --- Layer boundaries ---
  boundary(
    ['src/simulators/**'],
    ['engine', 'desktop', 'visualizations', 'chapters', 'companies', 'catalog'],
    'simulators/ is the base layer: it knows nothing about the engine, the UI or the content.',
    noReact,
  ),
  boundary(
    ['src/simulators/shell/**'],
    ['engine', 'desktop', 'visualizations', 'chapters', 'docker'],
    'The simulated shell is generic: it knows nothing about Docker or other layers.',
    noReact,
  ),
  boundary(
    ['src/engine/**'],
    ['simulators', 'desktop', 'visualizations', 'chapters', 'companies', 'catalog'],
    'engine/ is generic: it knows nothing about concrete simulators, the UI or the content.',
    noReact,
  ),
  boundary(
    ['src/chapters/**'],
    ['desktop', 'visualizations', 'catalog'],
    'chapters/ is content: it only uses types and helpers from the engine and the simulators.',
  ),
  boundary(
    ['src/companies/**'],
    ['engine', 'simulators', 'desktop', 'visualizations', 'chapters', 'catalog'],
    'companies/ is data about the fictional companies: reused across courses, it knows no other layer.',
    noReact,
  ),

  prettier,
);
