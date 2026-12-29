import consoleTypes from '../env/console.d.ts.txt?raw';
import vitestTypes from '../env/vitest.d.ts.txt?raw';

const libs = import.meta.glob<string>(
  [
    '/node_modules/typescript/lib/lib.es5.d.ts',
    '/node_modules/typescript/lib/lib.es20{15,16,17,18,19,20,21,22}*.d.ts',
    '/node_modules/typescript/lib/lib.decorators*.d.ts',
    '!**/*.full.d.ts',
  ],
  { query: '?raw', import: 'default', eager: true },
);

export const LIB_DIR = '/lib';

export const ENV_FILES: Readonly<Record<string, string>> = {
  '/env/console.d.ts': consoleTypes,
  '/env/vitest.d.ts': vitestTypes,
};

/** The compiler's own type files, by the path the compiler asks for. */
export const LIB_FILES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(libs).map(([path, text]) => [`${LIB_DIR}/${path.split('/').at(-1)}`, text]),
);

/** The runtime's sources: they are compiled here and evaluated inside the sandbox. */
export const RUNTIME_FILES = import.meta.glob<string>(
  ['../runtime/*.ts', '!../runtime/*.test.ts'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);
