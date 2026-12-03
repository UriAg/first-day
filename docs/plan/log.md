# Bitácora de desarrollo

> Una entrada por bloque, al cerrarlo. Formato definido en el [flujo de desarrollo](../process/development-workflow.md).

<!--
## B<n> — <nombre> (AAAA-MM-DD)
- **Hecho:**
- **Decisiones técnicas (y por qué):**
  - **xterm le pone la clase `terminal` a su propio elemento.** El contenedor se llama `consola` para que los estilos no se apliquen dos veces (era el hueco negro arriba y a la izquierda).
  - **La pantalla de inicio no pide contraseña:** la simulación no tiene cuentas, y un campo de contraseña falso no enseña nada.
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
  - **La capa de UI se llama `src/desktop/`**, no `src/shell/`. Chocaba con `src/simulators/shell/` (el shell simulado): el lint de capas no podía distinguir "UI" de "shell simulado" y bloqueaba `docker → shell`, que es una dependencia válida. Ya se actualizaron los docs.
  - **Límites con `no-restricted-imports`** (sin plugin extra), más un test (`src/test/layers.test.ts`) que verifica que las importaciones prohibidas fallan y las permitidas pasan. Así la regla no se rompe en silencio.
  - **`tsc --noEmit`** con un solo `tsconfig`, sin project references. Es más simple, y Vite se encarga del build.
  - **`.gitattributes` con `eol=lf`**, para no mezclar finales de línea en Windows.
  - **`.claude/launch.json`** para levantar el preview (`npm run dev` en el puerto 5173).
- **Desvíos del plan:** ninguno, salvo el renombre de la capa de UI.
- **Pendientes:**
  - El CI recién se ejecuta cuando haya un remoto en GitHub (B7, o antes si Uri decide).
  - Prettier reformateó tablas y énfasis de los `.md`, sin cambios de contenido.

## B1 — Terminal y shell (2026-12-03)

- **Hecho:**
  - **Escritorio Linux simulado** (`src/desktop/`), pedido por Uri al revisar B1: fondo con íconos, panel inferior (menú con búsqueda, lanzadores, ventanas abiertas, red, volumen, teclado y reloj) y ventanas que se mueven, se redimensionan, se minimizan, se maximizan y se acomodan en una mitad al arrastrarlas al borde. Es genérico y reutilizable: cada capítulo le pasa su lista de apps.
  - Apps del capítulo Docker: **Terminal** (el título sigue al directorio, como un emulador real), **Charla** (el chat de la empresa), **Navegador web** (pestaña, historial, barra de direcciones y marcadores a la tienda y a la Wiki) y **Primer Día** (Mapa y Manual, con estilo propio por estar fuera de la historia). Salvo la Terminal, tienen contenido de relleno.
  - Terminal con xterm.js y un editor de línea propio (`terminal/lineEditor.ts`): historial con flechas, `Ctrl+C`, `Ctrl+L`, `Ctrl+A/E/U`, pegado de varias líneas y líneas más largas que el ancho de la terminal.
  - Shell simulado genérico (`src/simulators/shell/`): tokenizer (comillas, `|`, `&&`, `;`), filesystem virtual con dueños y permisos, y builtins `cd`, `ls` (`-a`, `-l`, `-h`), `cat`, `grep` (`-i`, `-v`, `-n`, `-c`, `-E`, `-F`…), `head`, `tail`, `pwd`, `echo`, `whoami`, `hostname`, `clear`, `help` e `history`. Los comandos de otros simuladores entran como `externals`.
  - Archivos de prod-01 (`src/chapters/docker/world/files.ts`): `compose.yaml` y `.env` en `/srv/lumen`, más `.bashrc` y `/etc/hostname`.
  - **Llegada del Prólogo** (observaciones de Uri): el escritorio arranca sin ventanas. A los segundos llega una notificación de Lucía y un globito de novedades en el ícono de Charla del panel. Al abrir Charla, Lucía aparece escribiendo y manda el link a la Wiki, que abre el Navegador. Los mensajes salen de `src/chapters/docker/prologue.ts`, derivado del guion; es provisorio hasta el motor de B3.
  - **Iteración de realismo** (Uri: "ves por dónde va la mano?"): pantalla de inicio de sesión, calendario en el reloj, animaciones de ventanas y menús, notificaciones con app y hora, presencia en Charla, y favicons, candado y barra de carga en el Navegador.
  - **Catálogo y empresas** (Uri: la web va a enseñar cosas que no entran en Lumen): cada curso es un primer día que se juega solo, en una empresa ficticia reutilizable (`src/companies/`, Lumen es la primera). Al entrar se ve el catálogo de Primer Día, fuera de la historia (`src/catalog/`): cursos por tema, con empresa y rol. Al elegir uno se prende la notebook de esa empresa, con un login sin selector y un link para volver al catálogo; "Cerrar sesión" también vuelve al catálogo. Visión, plantilla de capítulo, diseño técnico, estructura y guion actualizados; el lint impide que `companies/` importe otras capas. Se descartaron la elección dentro del login (no escala y el login de una empresa no puede ofrecer cursos de otra) y una carpeta de cursos en el escritorio.
  - **Catálogo con la estética del escritorio** (Uri: el selector no combinaba con lo que viene después): mismo fondo, tarjetas de vidrio y acento verde agua que la pantalla de inicio de sesión, con el logo de cada empresa.
  - **Repo en inglés** (Uri): código, identificadores, clases CSS, comentarios, tests, nombres de archivos y carpetas (`src/desktop`, `src/simulators`, `src/engine`, `chapters/`, `docs/architecture`…), agentes, skills, ramas (`block/<id>-<name>`) y commits. Lo que ve el usuario sigue en español. La prosa de los docs también sigue en español por ahora.
  - Tests: tokenizer, builtins, shell, editor de línea, gestor de ventanas, escritorio (jsdom) y los criterios de "terminado cuando" del plan (214 tests en total).
  - Probado en el navegador, a 800 y 1366 px: abrir apps desde íconos, menú y panel; arrastrar, acomodar, maximizar y despegar ventanas; minimizar y restaurar desde el panel; marcadores y sitio inexistente en el Navegador. En la Terminal: `ls -a`, `cd /srv/lumen && ls -la`, `cat .env | grep -i key; cat nope; pwd` y `docker ps` (`command not found` hasta B2).
- **Decisiones técnicas (y por qué):**
  - **Apps con nombres y diseño propios** (Charla, Navegador web, logo del menú genérico), no Teams, Chrome ni Linux Mint. El repo es público y la regla es que todo sea ficticio; además evita problemas de marcas. Los íconos son SVG propios.
  - **La Wiki es un sitio del Navegador** (`wiki.lumen.example`), no una app: así es en una empresa real. Las direcciones usan `.example`, que está reservado y no apunta a nada.
  - **Mapa y Manual viven en la app Primer Día**, con estilo de papel y amarillo y un aviso de "fuera de la historia". Es la forma de mantener la separación Wiki ≠ Manual en un escritorio realista.
  - **El Navegador no tiene internet:** un sitio que no es de Lumen muestra un aviso del simulador, no un error de DNS falso.
  - **No hay explorador de archivos:** la notebook no es el servidor, y mostrar `/srv/lumen` en un explorador arruinaría M1.7.
  - **Gestor de ventanas como reducer puro** (`desktop/windows/windowManager.ts`), con tests. Las mitades y el maximizado se guardan como layout y no como coordenadas, así se adaptan si cambia el tamaño de la pantalla.
  - **Cada ventana de Terminal es una sesión nueva:** al cerrarla y abrirla de nuevo arranca en `~`, como un SSH nuevo.
  - **La sesión arranca en `~`**, no en `/srv/lumen`, como un login SSH real. Descubrir la ruta del proyecto es M1.7.
  - **`.env` con dueño `dev` y permisos 600.** Es lo correcto para secretos y `dev` lo puede leer porque es su dueño. Así `ls -la` muestra una buena práctica real.
  - **Locale `C.UTF-8`:** `ls` ordena por bytes (`.env` antes que `compose.yaml`). Es el orden real de un servidor con ese locale.
  - **Salida ordenada:** `ShellResult.output` trae stdout y stderr intercalados en el orden real, para que `cat .env; cat nope` se vea como en bash.
  - **El editor de línea devuelve el texto ANSI de cada acción**, calculado en el momento en que ocurre. La versión anterior redibujaba con el estado final y rompía los pegados. Además el redibujo contempla las líneas que ocupan varias filas (antes duplicaba filas al pasar el ancho). Cada línea de un pegado se procesa por separado, para que un `cd` actualice el prompt de la siguiente.
  - **Lo que no se simula responde con honestidad:** la sintaxis no soportada dice `simulador: … todavía no está disponible` sin ejecutar nada, y los comandos reales no simulados (`vim`, `rm`, `exit`…) lo aclaran en vez de decir `command not found`. Todo quedó registrado en `docs/architecture/simplifications.md`.
- **Desvíos del plan:**
  - El mosaico fijo del plan se reemplazó por el escritorio con ventanas (decisión de Uri). Se actualizaron el diseño técnico (§4), el plan (B1, B3 y B4), la estructura del proyecto y el guion (apps del Prólogo y direcciones del Navegador).
  - Builtins de más (`pwd`, `echo`, `whoami`, `hostname`): son baratos y un usuario los prueba en los primeros minutos.
  - El prompt del plan pasó de `/srv/lumen` a `~` (ver decisiones).
- **Pendientes:**
  - `exit` en la terminal principal responde "no disponible". El guion tiene que definir qué pasa (iteración del guion antes de B5).
  - Los `TODO(referencia)` del shell (mensajes de `ls`, `grep`, `head` y `hostname`) se cierran con las salidas reales del bloque R.
  - El escritorio está pensado para pantallas de notebook o más grandes. En pantallas chicas funciona, pero apretado; no hay versión para celular.
  - El reloj del panel muestra la hora real. En B2, cuando exista el reloj simulado, tiene que mostrar la hora del mundo para que coincida con los logs.
  - Varias terminales a la vez (útil para `logs -f` en una y comandos en otra): hoy hay una sola ventana por app. Se evalúa en B4 con M1.5.
  - Fondo de pantalla e íconos propios y simples. Si Uri quiere otros, se reemplazan sin tocar la lógica.
  - El autocompletado con `Tab` queda para después del MVP.
