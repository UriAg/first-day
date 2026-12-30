# Technical design

> How Primer Día is built: contracts between layers, content model and testing strategy.
> It complements the [project structure](project-structure.md). The interfaces below are the design intent; the final code may adjust names, but not the spirit of the contracts.

---

## 1. Stack (confirmed)

| Need               | Choice                                          | Note                                                                   |
| ------------------ | ----------------------------------------------- | ---------------------------------------------------------------------- |
| Language and build | TypeScript (strict) + Vite                      |                                                                        |
| UI                 | React                                           |                                                                        |
| UI state           | Zustand                                         | Thin stores wrapping the engine and the simulator                      |
| State updates      | Immer                                           | The simulator is immutable, but writing it with mutations reads better |
| Terminal           | `@xterm/xterm` + `@xterm/addon-fit`             | Our own line editor on top of xterm                                    |
| Map                | React Flow (`@xyflow/react`)                    | Nodes and edges with CSS animations                                    |
| YAML               | `yaml`                                          | To parse `compose.yaml`                                                |
| Manual             | Markdown + `react-markdown`                     | One entry per concept                                                  |
| Tests              | Vitest (+ Testing Library for UI)               | Playwright in B7, only as a smoke test                                 |
| Quality            | ESLint (with layer-boundary rules) + Prettier   |                                                                        |
| CI                 | GitHub Actions: typecheck, lint, test and build |                                                                        |
| Hosting            | Vercel                                          | Deploy on every push to `main`                                         |

Versions are pinned in block B0 to the latest stable release of each.

**Platform:** the MVP is **desktop only** (≥ 1024 px). A terminal on a phone is a bad experience; small screens get a full-screen notice before anything else (`ScreenGate`): a phone or tablet with no mouse (`pointer: coarse` without `any-pointer: fine`) is told Primer Día works on a computer and can copy the link; a computer window under 1024 px is asked to widen. The app behind stays mounted and `inert`, so widening goes on where the user was. What the notice says has to fit comes from the course (`workspace` in `src/chapters/catalog.ts`).

---

## 2. Simulator (`src/simulators/docker/`)

Pure TypeScript: no React, no DOM, no knowledge of the engine or the chapter.

### 2.1 State

```ts
interface DockerWorld {
  clock: SimClock; // simulated time (ms since "boot")
  images: Image[]; // repo, tags, id, layers, size, architecture
  containers: Container[];
  networks: Network[]; // includes the default bridge (no DNS) and user networks (with DNS)
  volumes: Volume[];
  host: Host; // taken ports, disk, total memory
  fs: VirtualFS; // host filesystem: /srv/lumen/compose.yaml, .env...
  registry: Registry; // "remote" images available for pull
}

interface Container {
  id: string;
  name: string;
  image: ImageRef;
  config: ContainerConfig; // env, cmd, labels, ports, mounts, restartPolicy, memLimit, healthcheck
  state: ContainerState; // status, exitCode, oomKilled, startedAt, finishedAt, restartCount, health
  logs: LogLine[]; // stdout/stderr with simulated timestamps
  createdAt: number;
}
```

**Key rule:** `config` is fixed when the container is **created** and is immutable, except for what `docker update` can change in real Docker (resources and restart policy). That way, the Act 2 trap comes from the model and not from a special case.

### 2.2 App behavior

Images "come alive" through behaviors that **the chapter provides**, not the simulator:

```ts
interface AppBehavior {
  onStart(ctx: AppContext): StartResult; // starts, or crashes with an exit code and logs
  onTick?(ctx: AppContext, dt: number): TickResult; // memory use, queue processing, periodic logs
  onHttp?(ctx: AppContext, req: HttpRequest): HttpResponse; // for the Browser and for curl
  onHealthcheck?(ctx: AppContext): boolean;
}
// AppContext: container config, reachable network (DNS), other containers, clock
```

Lumen examples: the `api` answers 500 on `/checkout` if it has no `PAYMENT_API_KEY`. The `worker` grows its memory while processing a batch, and if it exceeds `memLimit`, the simulator kills it (`OOMKilled`, exit 137) and applies the restart policy.

The simulator implements Docker's rules (limits, restart policies, DNS, ports). Apps only say what they do.

### 2.3 Commands

```ts
type Command = (args: ParsedArgs, world: DockerWorld, io: CommandIO) => CommandResult;

interface CommandResult {
  world: DockerWorld; // new state
  exitCode: number;
  events: SimEvent[]; // see 2.4
  stream?: StreamHandle; // for logs -f, compose logs -f: emits lines until Ctrl+C
}
```

- **Command registry** by name and subcommand, with a declarative flag parser that accepts flags in any order, `-it`, `--flag=value` and `--flag value`.
- **Output fidelity:** tables with the same column format as real Docker (`ps`, `images`, `stats`, `compose ps`) and relative times ("Up 3 days", "Exited (0) 2 hours ago").
- **`inspect -f`:** a documented subset of Go templates: `{{.A.B}}`, `{{json .X}}`, `{{.A}}` over maps and lists. Anything outside the subset gets an honest message ("no soportado en el simulador"), not a made-up output.
- **Outside the supported subset:** any unsupported command answers `simulador: 'docker X' todavía no está disponible en este escenario`. It never simulates a false success.

### 2.4 Events

The simulator emits domain events that the engine and the Map consume:

```ts
type SimEvent =
  | { type: 'command.executed'; raw: string; argv: string[]; exitCode: number }
  | { type: 'entity.discovered'; kind: 'container'|'image'|'network'|'volume'|'port'|'file'; id: string }
  | { type: 'container.created' | 'container.started' | 'container.stopped' | 'container.removed'; id: string }
  | { type: 'container.restarted'; id: string; policy: boolean }   // manual or by restart policy
  | { type: 'container.recreated'; oldId: string; newId: string; service: string }
  | { type: 'container.oom'; id: string }
  | { type: 'http.request'; from: string; to: string; path: string; status: number }
  | { type: 'port.bind.failed'; port: number }
  ...
```

`entity.discovered` is emitted when an entity **appears in the output** of a command. That is how the Map's fog works without special logic per mission.

### 2.5 Shell (`src/simulators/shell/`)

It is independent of Docker and reusable by other type A chapters:

- Tokenizer with quotes, pipes (`|`) and `&&`.
- Builtins: `cd`, `ls`, `cat`, `grep`, `head`, `tail`, `clear`, `help`, `history`.
- `docker exec -it <c> sh` opens a **nested shell** with its own prompt and the container's filesystem. There, `printenv`, `env`, `ls`, `cat`, `curl`, `exit` and the binaries declared by the app's behavior (`redis-cli`, `mysql`) are available.

---

## 3. Mission engine (`src/engine/`)

It does not know what Docker is: it works with a generic `World` and with events.

### 3.1 Content model

```ts
interface Chapter {
  slug: string;
  title: string;
  kind: 'A' | 'B';
  prologue: Act;
  acts: Act[];
  playground: PlaygroundDef;
}

// A chat line. `to` routes it to a channel (the company's team group); without it, it goes to the
// speaker's private chat with the user. Mission-wide routing: `inChannel(channel, mission)`.
interface ChatMessage {
  from: string;
  text: string;
  to?: string;
}

interface Act {
  id: string;
  title: string;
  initialState: () => World; // deterministic snapshot
  transition: ChatMessage[]; // "Al día siguiente…"
  missions: Mission[];
  challenge: Mission; // unguided challenge
  unlocks: ManualEntryId[];
  estimatedMinutes: number;
}

interface Mission {
  id: string; // "M2.3"
  type: 'answer' | 'repair' | 'verify' | 'intervene' | 'challenge';
  trigger: ChatMessage[];
  goal: string;
  complete: Condition; // when it is completed
  question?: Question; // answer with options
  hints: [Hint, Hint, Hint]; // conceptual → command (or the course's middle step) → solution
  guards?: Guard[]; // stop dangerous actions before running them
  reactions?: Reaction[]; // respond to events (falling into the trap, direct path...)
  mapReveal?: MapDirective[];
  manual?: ManualEntryId[];
}
```

A question with a `gate` shows its options only while the gate holds. If it was asked while the gate was closed and other lines came after it in its conversation, the engine repeats its last line (the question itself) when the gate opens, so the options appear under it (Uri's playtest, 2026-12-14). It applies to every chapter; nothing to declare.

### 3.2 Conditions

Conditions are **typed TypeScript functions**, not a JSON DSL. A DSL would mean reinventing a language; functions are checked by the compiler and testable. So they read like the script, they are written with helpers:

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

`ctx` includes: the simulator's current state, the act's event history, the answers given and the act's initial snapshot.

Where each helper lives:

- **Generic combinators** (`all`, `any`, `not`, `on`, `whenCommand`, `answered`): `src/engine/`.
- **Docker-specific predicates** (`container(...)`, `image(...)`, `network(...)`): `src/simulators/docker/predicates.ts`. They are pure functions over `DockerWorld` that return a boolean; they do not depend on the engine.

That respects the dependency rules in section 7.

### 3.3 Lifecycle

```
act: load snapshot → transition → mission 1 … mission N → challenge → close → next act
mission: trigger (chat) → [command → simulator → events → reactions → complete?]* → close
```

- Conditions are evaluated after every command and every clock tick, for changes that happen on their own (for example, a worker in a loop).
- **Help:** a "Pedir ayuda" button with escalation; it never triggers on its own.
- **Restart act:** goes back to the snapshot. Destructive actions that break the act are handled with guards and, as a last resort, with "restart act" (see the script's pending items).

### 3.4 Progress

`localStorage`, two keys, each with its own version:

- **`primer-dia.progress`** (`src/engine/progress.ts`): `{ version, chapters: { [slug]: { engine, replay, now } } }`, the engine state without the snapshot and the simulated time, so the clock does not go back. If the version changes, it is reset with a notice.
- **`primer-dia.server.<slug>`** (`src/desktop/serverState.ts`): `{ version, act, world, files, effectSeq }`, the server's Docker world and disk as they were. Saved with every change of the progress, every few seconds, on `pagehide` and when the desktop closes. On return, if it belongs to the current act, the server comes back as it was; if not (another act, another version, full storage), the act starts again from its snapshot plus the act's world effects (Lucía's edits of `.env`), which set values and can be applied twice.

Decided in B5 (it replaces the replay of the act's lines): Act 2 recreates containers and changes files, and replaying lines against the act's snapshot would need the same clock and the same order of everything that happened on its own. The world is about 600 KB of JSON, well within `localStorage`.

**Before the desktop opens** (`src/desktop/CourseSession.tsx`, the same for every course), outside the story:

- **One tab per course** (`courseTab.ts`). `localStorage` is shared, so with two tabs the last one to save erased the other's work. The tab that plays holds a Web Lock; a second one says the course is open elsewhere and can take it: the first saves, steps aside and lets go. What one tab writes takes a moment to be seen in the other, so it writes a mark last, and the second waits for it. Browsers without the API play with no check.
- **The saved state is missing.** The course says how to know and what to tell (`LostState`); Docker's is the server (`serverLost.ts`, `DockerSession.tsx`). If the progress is in the middle of an act and its server is not saved, the user is told and chooses: start the act over, or go on over the act's snapshot. Not in the Prologue nor in Act 1, which only read.

**The clock across acts:** each act's snapshot has its own time (Act 2 starts on Tuesday at 09:20). When an act starts later than the clock, the clock jumps forward to it; it never goes back.

---

## 4. Interface (`src/desktop/`, `src/visualizations/`)

### A simulated Linux desktop

The interface is **the computer of your first day**: a generic Linux desktop, with a bottom panel, an application menu, desktop icons and windows that move. It looks like a real environment (like Cinnamon), but **does not copy any distribution or brand**: icons, wallpaper and app names are our own.

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ [Terminal]   ┌─ Charla ───────────[_][□][x]┐ ┌─ dev@prod-01: ~ ──────[_][□][x]┐ │
│ [Navegador]  │ Lucía · Tech lead           │ │ dev@prod-01:~$ ls -a           │ │
│ [Charla]     │ ¡Bienvenida/o a Lumen! …    │ │ .  ..  .bashrc                 │ │
│ [Primer Día] │                             │ │ dev@prod-01:~$ █               │ │
│              └─────────────────────────────┘ └────────────────────────────────┘ │
├──────────────────────────────────────────────────────────────────────────────┤
│ [menu] [launchers] │ open windows …                   │ net · vol · ES · jue 3 de dic │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Windows:** they open, focus, move, resize, minimize, maximize and close. Dragging a window to the left or right edge snaps it to that half, and to the top edge maximizes it, as in real desktops. That way the Terminal can sit next to the Browser or the Map (M1.5 needs it).
- **Catalog and companies:** entering the website you see the **Primer Día catalog**, outside the story (`src/catalog/`): courses grouped by topic, each with its company, its role and its status ("Próximamente" for candidates). Picking one turns on **that company's** notebook: its login screen and its desktop. "Cerrar sesión", in the menu, goes back to the catalog. Each company's data (name, notebook, characters and internal sites) lives in `src/companies/<slug>.ts`, which is pure TypeScript and knows nothing about the UI or the chapters; the course catalog is in `src/chapters/catalog.ts`.
- **Arrival:** the company notebook's login screen (no password, no user picker) and then a desktop with no windows. Messages arrive as on a real notebook: a notification at the top right, an unread badge on the panel and "escribiendo…" in the chat.
- **Real desktop details:** a calendar when clicking the clock, short animations when opening windows and menus (disabled with `prefers-reduced-motion`), favicons, padlock and loading bar in the Browser, and presence in Charla.
- **Criterion:** for every piece of the interface, the question is "does it look and behave like this on a real work notebook?". Names and logos are still our own.
- **Pure window manager:** `desktop/windows/` is a reducer without React, with tests, like the rest of the logic.
- **Reusable:** the desktop receives the list of apps (id, name, icon, default size and content). Other chapters build their own desktop with other apps (for example, a code editor for the design chapters).

### A course's desktop

Each course has its own desktop, which brings only its apps and its world. `DockerDesktop.tsx` is the first; `useCourseStory.test.tsx` has the smallest one possible.

- **Loading** (`courseDesktops.ts`): `COURSES` has, per available course, what the catalog needs (its acts and which one opens the Playground), always there and light, and `load()`, which brings its desktop in a chunk of its own when the course is opened. A jump to an act is saved once it has loaded. The acts' titles and previews live apart from the acts for this (`src/chapters/docker/actCards.ts`). `courseDesktops.test.ts` checks that the catalog loads no simulator and no chapter, and that what courses share knows none.
- **`CourseDesktop`** (`dockerCourse.ts`): the course's start time, its Playground's clock, `jump` (with `jumpToAct`, telling it how to forget the course's saved world) and `render`.
- **Session:** `CourseSession` (section 3.4) opens the desktop and tells it how to start (`SessionStart`).
- **Story:** the desktop calls `useMissions`, builds its world and gives both to `useCourseStory` with the chapter, the company and `resetWorld`. It returns the props of `Desktop`, `Chat` and `Guide`: messages, unread counts, notifications, the pending question, hints, the Manual, the act card, and going from act to act. `conversations.ts` has its pure part. The missions read the world through `useMissions`'s `world()`: a change is reported once that function returns the new one.
- **Wording:** `Chat` and `Guide` ask the course for what depends on its tools (the reply box, the hint levels, what restarting undoes). What the catalog says is in `src/chapters/catalog.ts` (`known`, `usesTitle`).

- **SOLID's desktop:** `SolidDesktop.tsx`, with its pieces in `src/desktop/solid/`. `workspace.ts` keeps the player's project outside React: it writes, saves (`savedWorkspace.ts`), asks the judge, moves the pull request and tells the engine once the world has changed. It takes a `SolidContent` (`src/chapters/solid/content.ts`): the engine's chapter, the pages of the store, the pictures of the messages and, by mission, its places in the code, the team's solution, its reviewer and its windows. `tests/fixture.ts` is one of each. The clock of this course shows the customers' time, written as if it were UTC. `ACTS_OFFERED` (`actCards.ts`) says how many acts can be played.

### From the notebook to production

`src/simulators/workflow/` is plain data and pure functions, with no course in it: a `Release` has `main`, the player's branch, its pull requests (commits, CI runs, reviews, deploy) and production. Whatever takes time says when it began, and `advance(release, now)` moves it on and gives the events, so any point of it can be saved.

- **The CI** waits for what the judge says of the commit (`settleRun`), and its steps then end one after another. A red one stops there.
- **The verdict** is data (`Verdict`): changes, with notes on lines; a question to answer in the pull request or in the chat, and what comes after it; or an approval, merged by the reviewer or by the author. The course gives it as a function of what the judge found (`Reviewer`, `src/chapters/solid/publishing.ts`).
- **Production changes only when the deploy ends.** `https://lumen.example` runs `release.production.files`, and `http://localhost:3000`, the saved files, while `npm run dev` runs.
- **The terminal** (`dev-terminal.ts`) uses the generic shell for looking around, and its own `git` and `npm` over the same `Release` as the panel «Cambios». What it does not have, it says.
- **Paths:** the `Release` and the windows use the repo's (`api/src/…`); the judge and `reference/solid`, the project's (`src/…`). `project/monorepo.ts` goes from one to the other.
- **The windows** are in `src/desktop/workflow/` (panel, foot, terminals, `git.lumen.example`) and `src/desktop/shop/` (the store).

### Apps inside and outside the story

| App            | What it is                                                                                                                                                                                                        | Inside the story? |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| **Terminal**   | xterm with an SSH session already open on `prod-01`. The title shows `dev@prod-01: ~`, like a real terminal emulator.                                                                                             | Yes               |
| **Charla**     | The company chat (in the style of Teams or Slack, with its own name): conversations on the left, messages, answer options and tickets. Lucía and the team assign the missions here.                               | Yes               |
| **Navegador**  | A browser with tabs, address bar and bookmarks. The sites are Lumen's: the **store** (its requests go to the simulator via `onHttp`) and the internal **Wiki**, which is an intranet site and not a separate app. | Yes               |
| **Primer Día** | The course guide: **Map** (React Flow, with fog), **Manual** (unlocked entries), progress and "Pedir ayuda". It has a deliberately different visual style: it is the only thing outside the story.                | No                |

- **The Wiki lives in the Browser**, as at a real company (`wiki.lumen.example`). It keeps its corporate-wiki style: breadcrumb, "última edición" and content that can change during the story.
- **The Browser has no internet.** A site that is not Lumen's shows a simulator page that says so. A DNS error is not faked.
- **The notebook is not the server.** The desktop is the user's computer; Lumen's files are on `prod-01` and are seen through the Terminal. That is why there is no file explorer showing `/srv/lumen` (it would spoil M1.7).
- **What does not exist in the simulation says so:** if the desktop shows something that cannot be used, it answers with a simulator notice, never with a false success.

---

## 5. Content (`src/chapters/docker/`)

```
src/chapters/docker/
├── index.ts            Chapter
├── actCards.ts         titles and previews of the acts, which the catalog loads without the rest
├── world/              per-act snapshots (builders over a Lumen base state)
├── apps/               AppBehavior for web, api, worker, redis, db, migrations
├── acts/               prologue.ts, act1.ts, act2.ts, act3.ts
├── manual/             *.md, one entry per concept
├── wiki/               Lumen Wiki pages (derived from chapters/docker/lumen-wiki.md)
└── tests/              scenario tests (see 6)
```

Each mission in the code references the script's `id` (`M2.3`). The script is the source of truth.

---

## 6. Testing

| Level                             | What it covers                                                                                                                                                                                               | Tool                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| **Unit: simulator**               | Each command: output with golden files and effect on the state. Docker rules: recreation on config change, OOM, restart policies, DNS, ports                                                                 | Vitest                                 |
| **Unit: engine**                  | Conditions, guards, reactions, progress                                                                                                                                                                      | Vitest                                 |
| **Scenario (automatic playtest)** | For each mission: the **expected path**, every **alternative path** and every **dangerous path** in the script, run as sequences of commands and answers, asserting on the completed mission or the feedback | Vitest                                 |
| **UI**                            | Critical components (Terminal, Chat options)                                                                                                                                                                 | Testing Library                        |
| **Smoke E2E**                     | The app loads and the Prologue is completed                                                                                                                                                                  | Playwright (B7)                        |
| **Real playtest**                 | Play through each act in the browser with the 3 profiles                                                                                                                                                     | Manual, at the close of each milestone |

**Scenario tests** are the executable translation of the script. If the script changes, these tests fail and force the content to be updated.

### Fidelity to real Docker

The output golden files are written from **real Docker outputs**, captured with a Lumen reference stack that can actually run (`reference/`: a minimal compose with lightweight images). This lets key behaviors, such as what `up -d` recreates or what state a failed `run` leaves, be checked against real Docker and not only against the documentation. See block R of the plan.

---

## 7. Dependency rules (checked by lint)

```
catalog                  →  chapters (catalog), companies
desktop / visualizations →  engine, simulators (via stores), chapters, companies
chapters                 →  engine (types and helpers), simulators (types and AppBehavior), companies
companies                →  (nothing)
engine                   →  (nothing from Docker; only generic World/Event types)
simulators               →  (nothing)
```
