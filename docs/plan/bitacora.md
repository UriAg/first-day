# Bitácora de desarrollo

> Una entrada por bloque, al cerrarlo. Formato definido en el [flujo de desarrollo](../proceso/flujo-de-desarrollo.md).

<!--
## B<n> — <nombre> (AAAA-MM-DD)
- **Hecho:**
- **Decisiones técnicas (y por qué):**
- **Desvíos del plan:**
- **Pendientes:**
-->

## B0 — Fundaciones (2026-12-03)

- **Hecho:**
  - Proyecto Vite + React + TypeScript estricto (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
  - ESLint con límites entre capas, Prettier y Vitest (Node por defecto; jsdom por archivo para UI).
  - Carpetas de las capas con placeholders.
  - CI en GitHub Actions: typecheck, lint, format, test y build.
  - Repo git con la documentación como primer commit en `main`.
  - Versiones fijadas (`save-exact`): React 19.3, Vite 8.4, TypeScript 6.0, Vitest 5.1, ESLint 10.
- **Decisiones técnicas (y por qué):**
  - **La capa de UI se llama `src/escritorio/`**, no `src/shell/`. Chocaba con `src/simuladores/shell/` (el shell simulado): el lint de capas no podía distinguir "UI" de "shell simulado" y bloqueaba `docker → shell`, que es una dependencia válida. Ya se actualizaron los docs.
  - **Límites con `no-restricted-imports`** (sin plugin extra), más un test (`src/test/capas.test.ts`) que verifica que las importaciones prohibidas fallan y las permitidas pasan. Así la regla no se rompe en silencio.
  - **`tsc --noEmit`** con un solo `tsconfig`, sin project references. Es más simple, y Vite se encarga del build.
  - **`.gitattributes` con `eol=lf`**, para no mezclar finales de línea en Windows.
  - **`.claude/launch.json`** para levantar el preview (`npm run dev` en el puerto 5173).
- **Desvíos del plan:** ninguno, salvo el renombre de la capa de UI.
- **Pendientes:**
  - El CI recién se ejecuta cuando haya un remoto en GitHub (B7, o antes si Uri decide).
  - Prettier reformateó tablas y énfasis de los `.md`, sin cambios de contenido.
