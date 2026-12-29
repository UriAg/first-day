import { build, type Plugin } from 'vite';
import type { VitestPluginContext } from 'vitest/node';

const QUERY = '?sandboxed';

/**
 * `import('./inside.ts?sandboxed')`: the module and everything it imports, as the text of one
 * expression that gives its exports. A sandbox with no origin and no network cannot load files, so
 * its code has to be handed to it. The same in the build, in development and in Vitest.
 */
export function sandboxed(): Plugin {
  let root = '';
  let minify = false;
  return {
    name: 'primer-dia:sandboxed',
    enforce: 'pre',
    /** Vitest keeps what it transformed by the text of the entry, which says nothing of its imports. */
    configureVitest({ defineCacheKeyGenerator }: VitestPluginContext) {
      defineCacheKeyGenerator(({ id }) => (id.endsWith(QUERY) ? false : null));
    },
    configResolved(config) {
      root = config.root;
      minify = config.command === 'build';
    },
    async load(id) {
      if (!id.endsWith(QUERY)) return null;
      const entry = id.slice(0, -QUERY.length);
      const result = await build({
        root,
        configFile: false,
        logLevel: 'error',
        publicDir: false,
        define: { 'process.env.NODE_ENV': '"production"' },
        build: {
          write: false,
          minify,
          target: 'es2022',
          lib: { entry, formats: ['iife'], name: 'Sandboxed' },
        },
      });
      const [output] = Array.isArray(result) ? result : [result];
      if (!output || !('output' in output)) throw new Error(`Nothing was built for ${entry}`);
      const [chunk] = output.output;
      for (const file of chunk.moduleIds) {
        if (!file.includes('\0')) this.addWatchFile(file.split('?')[0] ?? file);
      }
      const expression = `(() => {${chunk.code}\nreturn Sandboxed;\n})()`;
      return { code: `export default ${JSON.stringify(expression)};`, moduleSideEffects: false };
    },
  };
}
