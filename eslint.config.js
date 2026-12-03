import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

/**
 * Límites entre capas (docs/arquitectura/diseno-tecnico.md, sección 7).
 * Cada capa declara qué NO puede importar. Si una regla molesta, el problema
 * suele ser de diseño, no del lint: revisá el diseño técnico antes de relajarla.
 */
const capa = (nombre) => [`**/${nombre}`, `**/${nombre}/**`];
const sinReact = [{ name: 'react', message: 'Esta capa es TypeScript puro: no usa React.' }];

const limite = (files, prohibidas, mensaje, extra = []) => ({
  files,
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: extra,
        patterns: [{ group: prohibidas.flatMap(capa), message: mensaje }],
      },
    ],
  },
});

export default tseslint.config(
  { ignores: ['dist', 'coverage', 'node_modules', 'capitulos/*/privado'] },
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

  // --- Límites entre capas ---
  limite(
    ['src/simuladores/**'],
    ['motor', 'escritorio', 'visualizaciones', 'capitulos'],
    'simuladores/ es la capa base: no conoce al motor, la UI ni el contenido.',
    sinReact,
  ),
  limite(
    ['src/simuladores/shell/**'],
    ['motor', 'escritorio', 'visualizaciones', 'capitulos', 'docker'],
    'El shell simulado es genérico: no conoce a Docker ni a otras capas.',
    sinReact,
  ),
  limite(
    ['src/motor/**'],
    ['simuladores', 'escritorio', 'visualizaciones', 'capitulos'],
    'motor/ es genérico: no conoce simuladores concretos, la UI ni el contenido.',
    sinReact,
  ),
  limite(
    ['src/capitulos/**'],
    ['escritorio', 'visualizaciones'],
    'capitulos/ es contenido: solo usa tipos y helpers del motor y los simuladores.',
  ),

  limite(
    ['src/empresas/**'],
    ['motor', 'simuladores', 'escritorio', 'visualizaciones', 'capitulos', 'catalogo'],
    'empresas/ son datos de las empresas ficticias: se reutilizan entre cursos y no conocen otras capas.',
    sinReact,
  ),

  prettier,
);
