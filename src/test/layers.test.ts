import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * Checks that the lint enforces the layer boundaries
 * (docs/architecture/technical-design.md, section 7).
 */
const eslint = new ESLint();

async function layerErrors(file: string, specifier: string) {
  const [result] = await eslint.lintText(`import { x } from '${specifier}';\nexport { x };\n`, {
    filePath: file,
  });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports');
}

// ESLint's first run loads every plugin: slow when the whole suite runs at once.
describe('layer boundaries', { timeout: 30_000 }, () => {
  it.each([
    ['src/engine/a.ts', '../simulators/docker', 'the engine does not know simulators'],
    ['src/engine/a.ts', '../desktop/App', 'the engine does not know the UI'],
    ['src/engine/a.ts', 'react', 'the engine does not use React'],
    ['src/simulators/docker/a.ts', '../../engine', 'simulators do not know the engine'],
    ['src/simulators/docker/a.ts', '../../chapters/docker', 'simulators do not know the content'],
    ['src/simulators/shell/a.ts', '../docker', 'the shell does not know Docker'],
    ['src/chapters/docker/a.ts', '../../desktop/App', 'content does not know the UI'],
    ['src/companies/a.ts', '../chapters/catalog', 'a company does not know the courses'],
    ['src/companies/a.ts', 'react', 'companies are data: no React'],
  ])('%s → %s is forbidden (%s)', async (file, specifier) => {
    expect(await layerErrors(file, specifier)).not.toHaveLength(0);
  });

  it.each([
    ['src/simulators/docker/a.ts', '../shell'],
    ['src/chapters/docker/a.ts', '../../engine'],
    ['src/chapters/docker/a.ts', '../../simulators/docker'],
    ['src/desktop/a.ts', '../engine'],
    ['src/chapters/docker/a.ts', '../../companies/lumen'],
  ])('%s → %s is allowed', async (file, specifier) => {
    expect(await layerErrors(file, specifier)).toHaveLength(0);
  });
});
