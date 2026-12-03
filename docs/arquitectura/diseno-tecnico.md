# Diseño técnico

> Cómo se construye Primer Día: contratos entre capas, modelo de contenido y estrategia de testing.
> Complementa la [estructura del proyecto](estructura-del-proyecto.md). Las interfaces de abajo son la intención de diseño; el código final puede ajustar nombres, pero no el espíritu de los contratos.

---

## 1. Stack (confirmado)

| Necesidad               | Elección                                              | Nota                                                                     |
| ----------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------ |
| Lenguaje y build        | TypeScript (estricto) + Vite                          |                                                                          |
| UI                      | React                                                 |                                                                          |
| Estado de la UI         | Zustand                                               | Stores finos que envuelven al motor y al simulador                       |
| Actualización de estado | Immer                                                 | El simulador es inmutable, pero escribirlo con mutaciones es más legible |
| Terminal                | `@xterm/xterm` + `@xterm/addon-fit`                   | Editor de línea propio encima de xterm                                   |
| Mapa                    | React Flow (`@xyflow/react`)                          | Nodos y aristas con animaciones CSS                                      |
| YAML                    | `yaml`                                                | Para parsear `compose.yaml`                                              |
| Manual                  | Markdown + `react-markdown`                           | Una entrada por concepto                                                 |
| Tests                   | Vitest (+ Testing Library para UI)                    | Playwright en B7, solo como smoke test                                   |
| Calidad                 | ESLint (con reglas de límites entre capas) + Prettier |                                                                          |
| CI                      | GitHub Actions: typecheck, lint, test y build         |                                                                          |
| Hosting                 | Vercel                                                | Deploy en cada push a `main`                                             |

Las versiones se fijan en el bloque B0 con la última estable de cada una.

**Plataforma:** el MVP es **solo para desktop** (≥ 1024 px). Una terminal en el celular es una mala experiencia; en pantallas chicas se muestra un aviso.

---

## 2. Simulador (`src/simuladores/docker/`)

TypeScript puro: sin React, sin DOM, sin conocimiento del motor ni del capítulo.

### 2.1 Estado

```ts
interface DockerWorld {
  clock: SimClock; // tiempo simulado (ms desde el "arranque")
  images: Image[]; // repo, tags, id, capas, tamaño, arquitectura
  containers: Container[];
  networks: Network[]; // incluye bridge por defecto (sin DNS) y redes de usuario (con DNS)
  volumes: Volume[];
  host: Host; // puertos tomados, disco, memoria total
  fs: VirtualFS; // filesystem del host: /srv/lumen/compose.yaml, .env...
  registry: Registry; // imágenes "remotas" disponibles para pull
}

interface Container {
  id: string;
  name: string;
  image: ImageRef;
  config: ContainerConfig; // env, cmd, labels, ports, mounts, restartPolicy, memLimit, healthcheck
  state: ContainerState; // status, exitCode, oomKilled, startedAt, finishedAt, restartCount, health
  logs: LogLine[]; // stdout/stderr con timestamp simulado
  createdAt: number;
}
```

**Regla clave:** `config` se fija al **crear** el contenedor y es inmutable, salvo lo que `docker update` puede cambiar en Docker real (recursos y restart policy). Así, la trampa del Acto 2 surge del modelo y no de un caso especial.

### 2.2 Comportamiento de las apps

Las imágenes "cobran vida" mediante comportamientos que **provee el capítulo**, no el simulador:

```ts
interface AppBehavior {
  onStart(ctx: AppContext): StartResult; // arranca, o crashea con código y logs
  onTick?(ctx: AppContext, dt: number): TickResult; // consumo de memoria, procesamiento de colas, logs periódicos
  onHttp?(ctx: AppContext, req: HttpRequest): HttpResponse; // para el Navegador y para curl
  onHealthcheck?(ctx: AppContext): boolean;
}
// AppContext: config del contenedor, red alcanzable (DNS), otros contenedores, reloj
```

Ejemplos de Lumen: la `api` responde 500 en `/checkout` si no tiene `PAYMENT_API_KEY`. El `worker` aumenta su memoria al procesar un batch, y si supera `memLimit`, el simulador lo mata (`OOMKilled`, exit 137) y aplica la restart policy.

El simulador implementa las reglas de Docker (límites, restart policies, DNS, puertos). Las apps solo dicen qué hacen.

### 2.3 Comandos

```ts
type Command = (args: ParsedArgs, world: DockerWorld, io: CommandIO) => CommandResult;

interface CommandResult {
  world: DockerWorld; // estado nuevo
  exitCode: number;
  events: SimEvent[]; // ver 2.4
  stream?: StreamHandle; // para logs -f, compose logs -f: emite líneas hasta Ctrl+C
}
```

- **Registro de comandos** por nombre y subcomando, con un parser de flags declarativo que acepta flags en cualquier orden, `-it`, `--flag=valor` y `--flag valor`.
- **Fidelidad de salida:** tablas con el mismo formato de columnas que Docker real (`ps`, `images`, `stats`, `compose ps`) y tiempos relativos ("Up 3 days", "Exited (0) 2 hours ago").
- **`inspect -f`:** un subconjunto documentado de Go templates: `{{.A.B}}`, `{{json .X}}`, `{{.A}}` sobre mapas y listas. Si se usa algo fuera del subconjunto, se responde con un mensaje honesto ("no soportado en el simulador"), no con una salida inventada.
- **Fuera del subconjunto soportado:** cualquier comando no soportado responde `simulador: 'docker X' todavía no está disponible en este escenario`. Nunca simula un éxito falso.

### 2.4 Eventos

El simulador emite eventos de dominio que el motor y el Mapa consumen:

```ts
type SimEvent =
  | { type: 'command.executed'; raw: string; argv: string[]; exitCode: number }
  | { type: 'entity.discovered'; kind: 'container'|'image'|'network'|'volume'|'port'|'file'; id: string }
  | { type: 'container.created' | 'container.started' | 'container.stopped' | 'container.removed'; id: string }
  | { type: 'container.restarted'; id: string; policy: boolean }   // manual o por restart policy
  | { type: 'container.recreated'; oldId: string; newId: string; service: string }
  | { type: 'container.oom'; id: string }
  | { type: 'http.request'; from: string; to: string; path: string; status: number }
  | { type: 'port.bind.failed'; port: number }
  ...
```

`entity.discovered` se emite cuando una entidad **aparece en la salida** de un comando. Así funciona la niebla del Mapa sin lógica especial por misión.

### 2.5 Shell (`src/simuladores/shell/`)

Es independiente de Docker y reutilizable por otros capítulos de tipo A:

- Tokenizer con comillas, pipes (`|`) y `&&`.
- Builtins: `cd`, `ls`, `cat`, `grep`, `head`, `tail`, `clear`, `help`, `history`.
- `docker exec -it <c> sh` abre un **shell anidado** con su propio prompt y el filesystem del contenedor. Ahí están disponibles `printenv`, `env`, `ls`, `cat`, `curl`, `exit` y los binarios que el comportamiento de la app declare (`redis-cli`, `mysql`).

---

## 3. Motor de misiones (`src/motor/`)

No sabe qué es Docker: trabaja con un `World` genérico y con eventos.

### 3.1 Modelo de contenido

```ts
interface Chapter {
  slug: string;
  title: string;
  kind: 'A' | 'B';
  prologue: Act;
  acts: Act[];
  playground: PlaygroundDef;
}

interface Act {
  id: string;
  title: string;
  initialState: () => World; // snapshot determinista
  transition: ChatMessage[]; // "Al día siguiente…"
  missions: Mission[];
  challenge: Mission; // desafío sin guía
  unlocks: ManualEntryId[];
  estimatedMinutes: number;
}

interface Mission {
  id: string; // "M2.3"
  type: 'responder' | 'reparar' | 'verificar' | 'intervenir' | 'desafio';
  trigger: ChatMessage[];
  objective: string;
  complete: Condition; // cuándo se completa
  question?: Question; // respuesta con opciones
  hints: [Hint, Hint, Hint]; // conceptual → comando → solución
  guards?: Guard[]; // frenar acciones peligrosas antes de ejecutarlas
  reactions?: Reaction[]; // responder a eventos (caer en la trampa, camino directo...)
  mapReveal?: MapDirective[];
  manual?: ManualEntryId[];
}
```

### 3.2 Condiciones

Las condiciones son **funciones TypeScript tipadas**, no un DSL en JSON. Un DSL obligaría a reinventar un lenguaje; las funciones son verificables por el compilador y testeables. Para que se lean como el guion, se escriben con helpers:

```ts
complete: all(
  container('lumen-api').hasEnv('PAYMENT_API_KEY'),
  container('lumen-api').idChangedSinceActStart(),
  container('lumen-api').isHealthy(),
);

guards: [whenCommand(/compose\s+down/).block(lucia('¡Pará! `down` baja TODO…'))];

reactions: [
  on('container.restarted', { id: 'lumen-api' }).once().say(lucia('¿Seguro que la tomó?')),
];
```

`ctx` incluye: el estado actual del simulador, el historial de eventos del acto, las respuestas dadas y el snapshot inicial del acto.

Dónde vive cada helper:

- **Combinadores genéricos** (`all`, `any`, `not`, `on`, `whenCommand`, `answered`): `src/motor/`.
- **Predicados específicos de Docker** (`container(...)`, `image(...)`, `network(...)`): `src/simuladores/docker/predicados.ts`. Son funciones puras sobre `DockerWorld` que devuelven un booleano; no dependen del motor.

Así se respetan las reglas de dependencia de la sección 7.

### 3.3 Ciclo de vida

```
acto: cargar snapshot → transición → misión 1 … misión N → desafío → cierre → siguiente acto
misión: trigger (chat) → [comando → simulador → eventos → reactions → ¿complete?]* → cierre
```

- Las condiciones se evalúan después de cada comando y de cada tick del reloj, por cambios que ocurren solos (por ejemplo, un worker en loop).
- **Ayudas:** botón "Pedir ayuda" con escalado; nunca se activan solas.
- **Reiniciar acto:** vuelve al snapshot. Las acciones destructivas que rompen el acto se resuelven con guards y, como último recurso, con "reiniciar acto" (ver pendientes del guion).

### 3.4 Progreso

`localStorage`, con esquema versionado: `{ version, chapters: { [slug]: { act, mission, completed[], answers } } }`. Si la versión cambia, se migra o se resetea con aviso. El estado completo del simulador **no** se persiste: al volver, se retoma desde el inicio de la misión en curso, reconstruida con el snapshot del acto más un replay de los comandos del acto.

---

## 4. Interfaz (`src/escritorio/`, `src/visualizaciones/`)

### Disposición (MVP)

Un escritorio en mosaico, no ventanas arrastrables (eso queda para después del MVP):

```
┌─ barra superior: Primer Día · capítulo · acto · progreso · [Pedir ayuda] ──────┐
├──────────┬────────────────────────────────┬──────────────────────────────────┤
│  Chat    │  Terminal                      │  [Mapa|Navegador|Wiki|Manual]    │
│ (misión, │  (xterm)                       │  panel con pestañas              │
│  opciones│                                │                                  │
│  ticket) │                                │                                  │
└──────────┴────────────────────────────────┴──────────────────────────────────┘
```

- **La Terminal y el panel derecho se ven a la vez.** Es lo que pide M1.5: logs en vivo mientras se navega.
- **Mapa:** React Flow. Muestra contenedores, imágenes, red, volúmenes y los "enchufes" (puertos) del host, con niebla para lo no descubierto. Anima requests, recreaciones (caja que sale y caja que entra) y la memoria.
- **Navegador:** una mini app de la tienda Lumen hecha en React. Sus requests van al simulador (`onHttp`) y muestran la respuesta real del estado (500, página, etc.).
- **Wiki:** la documentación interna de la empresa, dentro de la historia. Es markdown con estilo de wiki corporativa: breadcrumb, "última edición" y la posibilidad de que el contenido cambie durante la historia (por ejemplo, cuando el usuario la actualiza al final del MVP).
- **Manual:** cajón con las entradas desbloqueadas, en markdown. Es didáctico y está fuera de la historia; visualmente se distingue de la Wiki.

---

## 5. Contenido (`src/capitulos/docker/`)

```
src/capitulos/docker/
├── index.ts            Chapter
├── mundo/              snapshots por acto (builders sobre un estado base de Lumen)
├── apps/               AppBehavior de web, api, worker, redis, db, migrations
├── actos/              prologo.ts, acto1.ts, acto2.ts, acto3.ts
├── manual/             *.md, una entrada por concepto
├── wiki/               páginas de la Wiki de Lumen (derivadas de capitulos/docker/wiki-lumen.md)
└── tests/              tests de escenario (ver 6)
```

Cada misión del código referencia el `id` del guion (`M2.3`). El guion es la fuente de verdad.

---

## 6. Testing

| Nivel                               | Qué cubre                                                                                                                                                                                                               | Herramienta                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| **Unitario: simulador**             | Cada comando: salida con golden files y efecto sobre el estado. Reglas de Docker: recreación por cambio de config, OOM, restart policies, DNS, puertos                                                                  | Vitest                         |
| **Unitario: motor**                 | Condiciones, guards, reactions, progreso                                                                                                                                                                                | Vitest                         |
| **Escenario (playtest automático)** | Para cada misión: el **camino esperado**, cada **camino alternativo** y cada **camino peligroso** del guion, ejecutados como secuencias de comandos y respuestas, con aserción sobre la misión completada o el feedback | Vitest                         |
| **UI**                              | Componentes críticos (Terminal, opciones del Chat)                                                                                                                                                                      | Testing Library                |
| **Smoke E2E**                       | Se carga la app y se completa el Prólogo                                                                                                                                                                                | Playwright (B7)                |
| **Playtest real**                   | Recorrer cada acto en el navegador con los 3 perfiles                                                                                                                                                                   | Manual, al cierre de cada hito |

Los **tests de escenario** son la traducción ejecutable del guion. Si el guion cambia, estos tests fallan y obligan a actualizar el contenido.

### Fidelidad respecto de Docker real

Los golden files de salidas se escriben a partir de **salidas reales de Docker**, capturadas con un stack de referencia de Lumen que se puede correr de verdad (`referencia/`: un compose mínimo con imágenes livianas). Esto permite verificar comportamientos clave, como qué recrea `up -d` o qué estado deja un `run` fallido, contra Docker de verdad y no solo contra la documentación. Ver el bloque R del plan.

---

## 7. Reglas de dependencia (verificadas por lint)

```
escritorio / visualizaciones  →  motor, simuladores (vía stores)
capitulos                →  motor (tipos y helpers), simuladores (tipos y AppBehavior)
motor                    →  (nada de Docker; solo tipos genéricos de World/Event)
simuladores              →  (nada)
```
