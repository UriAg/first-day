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

## B1 — Terminal y shell (2026-12-03)

- **Hecho:**
  - Disposición en mosaico (`src/escritorio/Escritorio.tsx`): barra superior, Chat con un mensaje de Lucía, Terminal y panel con pestañas (Mapa, Navegador, Wiki y Manual) con contenido de relleno.
  - Terminal con xterm.js y un editor de línea propio (`terminal/lineEditor.ts`): historial con flechas, `Ctrl+C`, `Ctrl+L`, `Ctrl+A/E/U`, pegado de varias líneas y líneas más largas que el ancho de la terminal.
  - Shell simulado genérico (`src/simuladores/shell/`): tokenizer (comillas, `|`, `&&`, `;`), filesystem virtual con dueños y permisos, y builtins `cd`, `ls` (`-a`, `-l`, `-h`), `cat`, `grep` (`-i`, `-v`, `-n`, `-c`, `-E`, `-F`…), `head`, `tail`, `pwd`, `echo`, `whoami`, `hostname`, `clear`, `help` e `history`. Los comandos de otros simuladores entran como `externals`.
  - Archivos de prod-01 (`src/capitulos/docker/mundo/archivos.ts`): `compose.yaml` y `.env` en `/srv/lumen`, más `.bashrc` y `/etc/hostname`.
  - Tests: tokenizer, builtins, shell, editor de línea y los criterios de "terminado cuando" del plan (180 tests en total).
  - Probado en el navegador: `ls -a`, `cd /srv/lumen && ls -la`, `cat .env | grep -i key; cat nope; pwd` y `docker ps` (`command not found` hasta B2).
- **Decisiones técnicas (y por qué):**
  - **La sesión arranca en `~`**, no en `/srv/lumen`, como un login SSH real. Descubrir la ruta del proyecto es M1.7.
  - **`.env` con dueño `dev` y permisos 600.** Es lo correcto para secretos y `dev` lo puede leer porque es su dueño. Así `ls -la` muestra una buena práctica real.
  - **Locale `C.UTF-8`:** `ls` ordena por bytes (`.env` antes que `compose.yaml`). Es el orden real de un servidor con ese locale.
  - **Salida ordenada:** `ShellResult.output` trae stdout y stderr intercalados en el orden real, para que `cat .env; cat nope` se vea como en bash.
  - **El editor de línea devuelve el texto ANSI de cada acción**, calculado en el momento en que ocurre. La versión anterior redibujaba con el estado final y rompía los pegados. Además el redibujo contempla las líneas que ocupan varias filas (antes duplicaba filas al pasar el ancho). Cada línea de un pegado se procesa por separado, para que un `cd` actualice el prompt de la siguiente.
  - **Lo que no se simula responde con honestidad:** la sintaxis no soportada dice `simulador: … todavía no está disponible` sin ejecutar nada, y los comandos reales no simulados (`vim`, `rm`, `exit`…) lo aclaran en vez de decir `command not found`. Todo quedó registrado en `docs/arquitectura/simplificaciones.md`.
- **Desvíos del plan:**
  - Builtins de más (`pwd`, `echo`, `whoami`, `hostname`): son baratos y un usuario los prueba en los primeros minutos.
  - El prompt del plan pasó de `/srv/lumen` a `~` (ver decisiones).
- **Pendientes:**
  - `exit` en la terminal principal responde "no disponible". El guion tiene que definir qué pasa (iteración del guion antes de B5).
  - Los `TODO(referencia)` del shell (mensajes de `ls`, `grep`, `head` y `hostname`) se cierran con las salidas reales del bloque R.
  - Con ventanas angostas la Terminal queda en unas 37 columnas y `ls -la` parte las líneas. Se revisa el diseño responsive en B3, junto con la Wiki.
  - El autocompletado con `Tab` queda para después del MVP.
