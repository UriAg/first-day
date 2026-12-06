# Development plan — MVP (Docker chapter, Acts 1 to 3)

> Built in **blocks**. Each block closes with green tests, a review and a commit.
> The **milestones** match the acts: each one leaves an act playable end to end, and that is where the review with Uri, the test and the commit happen.
> How a block is carried out: [development workflow](../process/development-workflow.md). Design: [technical design](../architecture/technical-design.md).

---

## Strategy: one complete act at a time

Instead of building the whole simulator, then the whole engine and finally the interface, each milestone delivers **an act playable end to end**. Each block adds only what that act needs.

- **Why:** testing starts early with something real, design problems (in the script or the engine) show up in Act 1 and not in Act 3, and each milestone is a delivery that can be tested and committed.
- **Accepted risk:** some engine decisions may need adjustments when Act 3 arrives (for example, the clock and processes over time). Mitigated by designing the clock from B2, even if it is only fully used in B6.

```
B0 Foundations ─► B1 Terminal and shell ─► B2 Simulator: read ─► B3 Engine + Chat + Manual ─► B4 Map + Browser
                                                                                                    │
                                                                       ◆ MILESTONE 1: Act 1 playable ◄─┘
R  Reference stack (in parallel from B0; needed before B5)
                                                                    B5 Mutations + Compose ─► ◆ MILESTONE 2: Act 2 playable
                                                                    B6 Resources and failures ─► ◆ MILESTONE 3: Act 3 = MVP
                                                                    B7 Polish and launch     ─► ◆ RELEASE
```

Relative size: **S** (small), **M** (medium), **L** (large).

---

## B0 — Foundations · S

**Goal:** an empty project, but with the final structure and rules.

- Vite + React + strict TypeScript, ESLint (with layer-boundary rules) and Prettier.
- Vitest configured; folders `src/desktop`, `src/engine`, `src/simulators`, `src/visualizations` and `src/chapters` with a placeholder each.
- GitHub Actions: typecheck, lint, test and build.
- `git init` and a first commit with the existing documentation.

**Done when:** `npm run dev`, `npm test` and `npm run build` work, and lint fails if `engine/` imports anything from `simulators/docker`.

## R — Reference stack · S _(in parallel)_

**Goal:** a _real_ Lumen to verify Docker's behavior and capture real outputs.

- `reference/compose.yaml` replicating Lumen's system with lightweight images: nginx, a minimal Node API, redis, mysql and a worker that uses memory on purpose.
- A script that runs the script's situations (restart vs `up -d`, `run` with a taken port, OOM) and saves the outputs in `reference/outputs/`.
- **Needs Docker installed:** Uri runs it on his machine, or it stays pending if not available.

**Done when:** the real outputs of the Act 1 commands and of the key situations of Acts 2 and 3 are captured and versioned.

## B1 — Terminal and shell · M

**Goal:** a computer and a terminal that feel real, with a simulated filesystem.

- Simulated, reusable Linux desktop: bottom panel with menu, launchers, open windows and clock; desktop icons; windows that move, resize, minimize, maximize and snap to half the screen. Terminal, Charla, Navegador and Primer Día apps, with placeholder content except the Terminal. Course catalog outside the story; picking one shows the login screen of its company's notebook. "Cerrar sesión" goes back to the catalog.
- xterm.js with a line editor: history with arrows, `Ctrl+C`, `Ctrl+L`, prompt `dev@prod-01:~$`. The session starts in the home directory, like a real SSH login; not in `/srv/lumen`, because finding that path is part of M1.7.
- `src/simulators/shell`: tokenizer (quotes, `|`, `&&`), virtual filesystem and builtins `cd`, `ls`, `cat`, `grep` (with `-i`), `head`, `tail`, `clear`, `help` and `history`.
- Lumen files in `/srv/lumen`: `compose.yaml` and `.env`.

**Done when:** apps open from the desktop, the menu and the panel; windows can be handled as on a real desktop; you can navigate and read `compose.yaml` with `cd`, `ls`, `cat` and `cat .env | grep KEY`, and the tokenizer and builtins have unit tests.

## B2 — Docker simulator: read · L

**Goal:** everything Act 1 needs, without mutations.

- `DockerWorld` model, simulated clock and Act 1 initial snapshot (the 6 containers, images with 3 tags, network, volume and Compose labels).
- Commands: `ps` (`-a`, `--format`, `--filter`), `images`, `inspect` (subset of `-f` templates), `logs` (`--tail`, `--since`, `-f` with stream), `exec` (non-interactive, `-it sh` with a nested shell and `-u`; inside: `printenv`, `env`, `curl`, `ls`, `cat`) and `compose ps`.
- `AppBehavior` for Lumen's apps, in their "all healthy" version: startup logs and HTTP responses.
- `entity.discovered` and `command.executed` events.
- Honest message for unsupported commands.

**Done when:** each command has a test with golden output (from R's outputs, if they exist) and every path of missions M1.1 to M1.7 works in the terminal.

## B3 — Mission engine, Chat and Manual · L

**Goal:** Act 1 can be **played** (no Map yet).

- `src/engine`: content model types, condition combinators, guards, reactions, act and mission lifecycle, tiered help, act restart and progress in `localStorage`.
- `src/simulators/docker/predicates.ts`.
- Charla (the company chat): character messages, answers with options and tickets.
- Manual, inside the Primer Día app: the unlocked entries.
- Wiki: intranet site inside the Browser, with Lumen's onboarding page and its corporate-wiki style. Detects whether it was read to the end (the Prologue validates it).
- Content: Prologue (with the Wiki) and the complete Act 1, with its challenge, in `src/chapters/docker/`, plus the Manual entries for those concepts.
- **Scenario tests** for each Act 1 mission: expected and alternative paths.

**Done when:** Act 1 can be completed from start to finish in the browser, progress survives a refresh and the Act 1 scenario tests pass.

## B4 — Map and Browser · M

**Goal:** the visual part of Act 1.

- Map with React Flow, inside the Primer Día app: containers, images (with arrows to their containers), network, volume and host ports. Fog driven by `entity.discovered`, health and restart-policy icons, and the Compose project frame (M1.7).
- Animation of the browser → web → api flow on each request (M1.5).
- Browser: Lumen's store connected to `onHttp`.

**Done when:** the Map reveals itself as the script describes in each Act 1 mission, and browsing the store produces logs visible with `logs -f`.

### ◆ MILESTONE 1 — Act 1 playable

Real playtest with the 3 profiles, log in `chapters/docker/iterations.md`, review with Uri and commit.

---

## B5 — Mutations and Compose · L

**Goal:** Act 2.

- Commands: `restart`, `stop`, `start`, `rm` (`-f`), `run` (`-d`, `--name`, `-p`, implicit `pull`), `compose up -d [service]` (`--force-recreate`), `compose config`, `compose logs` and `compose down`.
- Compose: parsing `compose.yaml`, interpolation from `.env` and **recreation on configuration change** (hash per service, checked against R).
- `api` behavior: error 500 on `/checkout` without `PAYMENT_API_KEY`. The Browser shows the failed purchase and the successful one.
- Map: the "envelope" with the frozen configuration versus the `.env`, and the recreation animation.
- Content: the complete Act 2, with its two branches and the challenge. Guard for `compose down`.
- Act 2 scenario tests, including both branches of M2.3.

**Done when:** Act 2 can be played through both branches and the challenge, and the tests pass.

### ◆ MILESTONE 2 — Act 2 playable

Same as Milestone 1.

## B6 — Resources and failures · L

**Goal:** Act 3 and the close of the MVP.

- Per-container memory model, OOM killer (exit 137, `OOMKilled`), restart policies with loop and backoff, `RestartCount`.
- Commands: `stats --no-stream`, `update --restart`, `exec ... redis-cli llen`.
- Port conflict: the real error and the container left in the `Created` state.
- `worker` behavior: a batch that uses memory, a Redis queue that goes down once it is fixed.
- Map: memory bar, OOM "explosion", host sockets taken or free.
- Content: the complete Act 3 with its challenge, the MVP close (updating the Wiki) and the **Playground**.
- Act 3 scenario tests.

**Done when:** Act 3 and its challenge can be completed, and the playground is available at the end.

### ◆ MILESTONE 3 — MVP complete

Same as Milestone 1, with a playtest of the three acts in a row.

## B7 — Polish and launch · M

**Goal:** someone arriving from LinkedIn can use it without explanation.

- Primer Día home page with the chapter and act picker (and "jump to an act" with a notice).
- Small-screen notice, basic accessibility (contrast, focus, keyboard) and performance.
- Smoke E2E with Playwright.
- Deploy on Vercel.
- **Release:** the repo is made public on GitHub. Needs Uri's approval.

**Done when:** it is published at a public URL and the release is approved.

---

## After the MVP

The outline's Act 4 was split in two (script D116), so the chapter has eight acts.

### B8 — Builds and deploys (Acts 4 and 5) · L

**Goal:** Acts 4 and 5 playable (script sections 5 and 6).

- Simulator: `docker build` with BuildKit frames (terminal and plain), the layer cache by parent and content, images tracked by origin with a new ID per build, `<untagged>` images, `docker history`, `docker tag`, `run` with a command over the image's files, `compose up -d --wait [service…]` (healthchecks over time, one-off exits, `--wait-timeout`, Ctrl+C), `compose config [--images]`, shell variables over `.env`, a git clone with `git pull`/`log`/`status`, `npm ls` inside images.
- Content: both acts (missions, challenges, guards, reactions, Manual entries, Map pieces, the Wiki close W5–W8), Nico in Charla, scenario tests.
- Desktop: the build bench and image stacks on the Map, the act picker with the new acts.

**Done when:** both acts can be played start to finish in the app, with their tests green.

Each following act (6 to 8) is an `iterate-chapter` cycle (script) followed by one or two development blocks, with its milestone and its commit. The next chapters (Kubernetes, hexagonal) start with `iterate-chapter` for their script.
