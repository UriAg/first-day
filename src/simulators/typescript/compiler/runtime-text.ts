import ts from 'typescript';

/** The runtime's sources: they are compiled here and evaluated inside the sandbox. */
const RUNTIME_FILES = import.meta.glob<string>(['../runtime/*.ts', '!../runtime/*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** One expression with the whole runtime in it: `main.ts`'s exports. */
export function bundleRuntime(): string {
  const modules = Object.entries(RUNTIME_FILES).map(([path, text]) => {
    const name = path.split('/').at(-1)?.replace(/\.ts$/, '') ?? '';
    const { outputText } = ts.transpileModule(text, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        removeComments: true,
      },
    });
    return `${JSON.stringify(`./${name}`)}: function (require, exports) {${outputText}\n}`;
  });
  return `(function () {
const sources = {${modules.join(',\n')}};
const loaded = {};
const load = (name) => {
  if (!loaded[name]) sources[name](load, (loaded[name] = {}));
  return loaded[name];
};
return load('./main');
})()`;
}
