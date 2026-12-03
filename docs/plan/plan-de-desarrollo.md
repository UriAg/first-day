# Plan de desarrollo — MVP (Capítulo Docker, Actos 1 a 3)

> Se construye por **bloques**. Cada bloque cierra con tests en verde, una revisión y un commit.
> Los **hitos** coinciden con los actos: cada uno deja un acto jugable de punta a punta, y ahí se hace la revisión con Uri, la prueba y el commit.
> Cómo se ejecuta un bloque: [flujo de desarrollo](../proceso/flujo-de-desarrollo.md). Diseño: [diseño técnico](../arquitectura/diseno-tecnico.md).

---

## Estrategia: un acto completo por vez

En vez de construir todo el simulador, después todo el motor y al final la interfaz, cada hito entrega **un acto jugable de punta a punta**. Cada bloque suma solo lo que necesita ese acto.

- **Por qué:** se prueba temprano con algo real, los problemas de diseño (del guion o del motor) aparecen en el Acto 1 y no en el 3, y cada hito es una entrega que se puede probar y subir al repo.
- **Riesgo que se acepta:** algunas decisiones del motor pueden necesitar ajustes cuando llegue el Acto 3 (por ejemplo, el reloj y los procesos en el tiempo). Se mitiga diseñando el reloj desde B2, aunque recién se use a fondo en B6.

```
B0 Fundaciones ─► B1 Terminal y shell ─► B2 Simulador: lectura ─► B3 Motor + Chat + Manual ─► B4 Mapa + Navegador
                                                                                                    │
                                                                         ◆ HITO 1: Acto 1 jugable ◄─┘
R  Stack de referencia (en paralelo desde B0; necesario antes de B5)
                                                                    B5 Mutaciones + Compose ─► ◆ HITO 2: Acto 2 jugable
                                                                    B6 Recursos y fallas    ─► ◆ HITO 3: Acto 3 = MVP
                                                                    B7 Pulido y lanzamiento ─► ◆ PUBLICACIÓN
```

Tamaño relativo: **S** (chico), **M** (mediano), **L** (grande).

---

## B0 — Fundaciones · S

**Objetivo:** un proyecto vacío pero con la estructura y las reglas definitivas.

- Vite + React + TypeScript estricto, ESLint (con reglas de límites entre capas) y Prettier.
- Vitest configurado; carpetas `src/escritorio`, `src/motor`, `src/simuladores`, `src/visualizaciones` y `src/capitulos` con un placeholder cada una.
- GitHub Actions: typecheck, lint, test y build.
- `git init` y primer commit con la documentación existente.

**Terminado cuando:** `npm run dev`, `npm test` y `npm run build` funcionan, y el lint falla si `motor/` importa algo de `simuladores/docker`.

## R — Stack de referencia · S _(en paralelo)_

**Objetivo:** tener un Lumen _real_ para verificar el comportamiento de Docker y capturar salidas reales.

- `referencia/compose.yaml` que replica el sistema de Lumen con imágenes livianas: nginx, una API mínima en Node, redis, mysql y un worker que consume memoria a propósito.
- Script que corre las situaciones del guion (restart vs `up -d`, `run` con puerto ocupado, OOM) y guarda las salidas en `referencia/salidas/`.
- **Necesita Docker instalado:** lo corre Uri en su máquina, o queda pendiente si no está disponible.

**Terminado cuando:** las salidas reales de los comandos del Acto 1 y de las situaciones clave de los Actos 2 y 3 quedan capturadas y versionadas.

## B1 — Terminal y shell · M

**Objetivo:** una computadora y una terminal que se sientan reales, con un filesystem simulado.

- Escritorio Linux simulado y reutilizable: panel inferior con menú, lanzadores, ventanas abiertas y reloj; íconos en el escritorio; ventanas que se mueven, se redimensionan, se minimizan, se maximizan y se acomodan en una mitad de la pantalla. Apps Terminal, Charla, Navegador y Primer Día, con contenido de relleno salvo la Terminal. Catálogo de cursos fuera de la historia; al elegir uno, la pantalla de inicio de sesión de la notebook de su empresa. "Cerrar sesión" vuelve al catálogo.
- xterm.js con editor de línea: historial con flechas, `Ctrl+C`, `Ctrl+L`, prompt `dev@prod-01:~$`. La sesión arranca en el home, como un login SSH real; no en `/srv/lumen`, porque descubrir esa ruta es parte de M1.7.
- `src/simuladores/shell`: tokenizer (comillas, `|`, `&&`), filesystem virtual y builtins `cd`, `ls`, `cat`, `grep` (con `-i`), `head`, `tail`, `clear`, `help` e `history`.
- Archivos de Lumen en `/srv/lumen`: `compose.yaml` y `.env`.

**Terminado cuando:** las apps se abren desde el escritorio, el menú y el panel; las ventanas se pueden manejar como en un escritorio real; se puede navegar y leer el `compose.yaml` con `cd`, `ls`, `cat` y `cat .env | grep KEY`, y el tokenizer y los builtins tienen tests unitarios.

## B2 — Simulador Docker: lectura · L

**Objetivo:** todo lo que necesita el Acto 1, sin mutaciones.

- Modelo `DockerWorld`, reloj simulado y snapshot inicial del Acto 1 (los 6 contenedores, imágenes con 3 tags, red, volumen y labels de Compose).
- Comandos: `ps` (`-a`, `--format`, `--filter`), `images`, `inspect` (subconjunto de templates de `-f`), `logs` (`--tail`, `--since`, `-f` con stream), `exec` (no interactivo, `-it sh` con shell anidado y `-u`; adentro: `printenv`, `env`, `curl`, `ls`, `cat`) y `compose ps`.
- `AppBehavior` de las apps de Lumen, en su versión "todo sano": logs de arranque y respuestas HTTP.
- Eventos `entity.discovered` y `command.executed`.
- Mensaje honesto para los comandos no soportados.

**Terminado cuando:** cada comando tiene un test con golden output (de las salidas de R, si ya existen) y todos los caminos de las misiones M1.1 a M1.7 funcionan en la terminal.

## B3 — Motor de misiones, Chat y Manual · L

**Objetivo:** el Acto 1 se puede **jugar** (sin Mapa todavía).

- `src/motor`: tipos del modelo de contenido, combinadores de condiciones, guards, reactions, ciclo de vida de acto y misión, ayudas escalonadas, reinicio de acto y progreso en `localStorage`.
- `src/simuladores/docker/predicados.ts`.
- Charla (el chat de la empresa): mensajes de personajes, respuestas con opciones y tickets.
- Manual, dentro de la app Primer Día: las entradas desbloqueadas.
- Wiki: sitio de la intranet dentro del Navegador, con la página de onboarding de Lumen y su estilo de wiki corporativa. Detecta si se leyó hasta el final (lo valida el Prólogo).
- Contenido: Prólogo (con la Wiki) y Acto 1 completo, con el desafío, en `src/capitulos/docker/`, más las entradas del Manual de esos conceptos.
- **Tests de escenario** de cada misión del Acto 1: camino esperado y alternativos.

**Terminado cuando:** el Acto 1 se completa de principio a fin en el navegador, el progreso sobrevive a un refresh y los tests de escenario del Acto 1 pasan.

## B4 — Mapa y Navegador · M

**Objetivo:** lo gráfico del Acto 1.

- Mapa con React Flow, dentro de la app Primer Día: contenedores, imágenes (con flechas a sus contenedores), red, volumen y puertos del host. Niebla según `entity.discovered`, íconos de salud y restart policy, y el marco del proyecto Compose (M1.7).
- Animación del flujo navegador → web → api a cada request (M1.5).
- Navegador: la tienda de Lumen conectada a `onHttp`.

**Terminado cuando:** el Mapa se revela tal como describe el guion en cada misión del Acto 1, y navegar la tienda genera logs visibles con `logs -f`.

### ◆ HITO 1 — Acto 1 jugable

Playtest real con los 3 perfiles, log en `capitulos/docker/iteraciones.md`, revisión con Uri y commit.

---

## B5 — Mutaciones y Compose · L

**Objetivo:** el Acto 2.

- Comandos: `restart`, `stop`, `start`, `rm` (`-f`), `run` (`-d`, `--name`, `-p`, `pull` implícito), `compose up -d [servicio]` (`--force-recreate`), `compose config`, `compose logs` y `compose down`.
- Compose: parseo de `compose.yaml`, interpolación desde `.env` y **recreación por cambio de configuración** (hash por servicio, verificado contra R).
- Comportamiento de la `api`: error 500 en `/checkout` sin `PAYMENT_API_KEY`. El Navegador muestra la compra fallida y la exitosa.
- Mapa: el "sobre" con la configuración congelada frente al `.env`, y la animación de recreación.
- Contenido: Acto 2 completo, con sus dos ramas y el desafío. Guard para `compose down`.
- Tests de escenario del Acto 2, incluidas las dos ramas de M2.3.

**Terminado cuando:** el Acto 2 se juega por las dos ramas y el desafío, y los tests pasan.

### ◆ HITO 2 — Acto 2 jugable

Igual que el Hito 1.

## B6 — Recursos y fallas · L

**Objetivo:** el Acto 3 y el cierre del MVP.

- Modelo de memoria por contenedor, OOM killer (exit 137, `OOMKilled`), restart policies con loop y backoff, `RestartCount`.
- Comandos: `stats --no-stream`, `update --restart`, `exec ... redis-cli llen`.
- Conflicto de puertos: el error real y el contenedor que queda en estado `Created`.
- Comportamiento del `worker`: batch que consume memoria, cola en Redis que baja cuando se arregla.
- Mapa: barra de memoria, "explosión" por OOM, enchufes del host ocupados o libres.
- Contenido: Acto 3 completo con el desafío, el cierre del MVP (actualizar la Wiki) y el **Playground**.
- Tests de escenario del Acto 3.

**Terminado cuando:** el Acto 3 y el desafío se completan, y el playground está disponible al terminar.

### ◆ HITO 3 — MVP completo

Igual que el Hito 1, con un playtest de los tres actos seguidos.

## B7 — Pulido y lanzamiento · M

**Objetivo:** que alguien que llega de LinkedIn lo pueda usar sin explicación.

- Portada de Primer Día con el selector de capítulos y actos (y "saltar a un acto" con aviso).
- Aviso para pantallas chicas, accesibilidad básica (contraste, foco, teclado) y rendimiento.
- Smoke E2E con Playwright.
- Deploy en Vercel.
- **Publicación:** se sube el repo a GitHub como público. Necesita la aprobación de Uri.

**Terminado cuando:** está publicado en una URL pública y la publicación está aprobada.

---

## Después del MVP

Cada acto siguiente (4 a 7) es un ciclo `iterar-capitulo` (guion) seguido de uno o dos bloques de desarrollo, con su hito y su commit. Los próximos capítulos (Kubernetes, hexagonal) arrancan con `iterar-capitulo` para su guion.
