import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

/**
 * Verifica que el lint haga cumplir los límites entre capas
 * (docs/arquitectura/diseno-tecnico.md, sección 7).
 */
const eslint = new ESLint();

async function erroresDeCapa(archivo: string, importacion: string) {
  const [resultado] = await eslint.lintText(
    `import { x } from '${importacion}';\nexport { x };\n`,
    {
      filePath: archivo,
    },
  );
  return (resultado?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports');
}

describe('límites entre capas', () => {
  it.each([
    ['src/motor/a.ts', '../simuladores/docker', 'motor no conoce simuladores'],
    ['src/motor/a.ts', '../escritorio/App', 'motor no conoce la UI'],
    ['src/motor/a.ts', 'react', 'motor no usa React'],
    ['src/simuladores/docker/a.ts', '../../motor', 'simuladores no conocen al motor'],
    [
      'src/simuladores/docker/a.ts',
      '../../capitulos/docker',
      'simuladores no conocen el contenido',
    ],
    ['src/simuladores/shell/a.ts', '../docker', 'el shell no conoce a Docker'],
    ['src/capitulos/docker/a.ts', '../../escritorio/App', 'el contenido no conoce la UI'],
    ['src/empresas/a.ts', '../capitulos/catalogo', 'una empresa no conoce los cursos'],
    ['src/empresas/a.ts', 'react', 'las empresas son datos: no usan React'],
  ])('%s → %s está prohibido (%s)', async (archivo, importacion) => {
    expect(await erroresDeCapa(archivo, importacion)).not.toHaveLength(0);
  });

  it.each([
    ['src/simuladores/docker/a.ts', '../shell'],
    ['src/capitulos/docker/a.ts', '../../motor'],
    ['src/capitulos/docker/a.ts', '../../simuladores/docker'],
    ['src/escritorio/a.ts', '../motor'],
    ['src/capitulos/docker/a.ts', '../../empresas/lumen'],
  ])('%s → %s está permitido', async (archivo, importacion) => {
    expect(await erroresDeCapa(archivo, importacion)).toHaveLength(0);
  });
});
