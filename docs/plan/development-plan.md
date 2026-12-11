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

### B9 — Volumes and backups (Act 6) · L

**Goal:** Act 6 playable (script section 9), plus the B8 fix from D165.

- Simulator: shell redirections (`>`, `>>`, `<`, `2>`, `2>/dev/null`, `&>`) with the file created before the command runs, stdin from a file into `docker exec -i`, per-exec TTY (stderr merged, CRLF; `cannot attach stdin…`), `[y/N]` prompts in the Terminal, a second host (staging-01) reachable by `ssh` from the notebook, named and anonymous volumes (`volume ls/inspect/rm/prune`, labels, `.Mounts`, bind mounts, `down -v`), a MySQL model (init timeline and logs, readiness, the minimal `mysql`/`mysqldump` clients, dumps valid/empty/tainted, ERROR 2002/1045/1049/1064), `run -e/-v`, `docker cp`, `wc`, `date +%F`. D165: a `build -t` over an existing tag removes the previous image.
- Content: Act 6 (missions, challenge with Nico's second wipe, guards, reactions, Manual entries, Wiki close W9–W11), scenario tests.
- Desktop: staging-01 on the Map, volume nodes and mounts, the backup file; the act picker; the Playground's Act 5 milestone (D126).

**Done when:** Act 6 can be played start to finish in the app, with its tests green.

### B10 — Networks and projects (Act 7) · L

**Goal:** Act 7 playable (script section 10).

- Simulator: project names (folder, `name:`, `-p`) and label adoption across compose files, orphans (warning plain and in a terminal, `compose ps` listing them, `--remove-orphans`), `down` with a network in use, `network ls/inspect/rm`, embedded DNS on Compose networks and none on `bridge`, `getent`/`nslookup`/`wget` inside containers, `alpine` in the registry, `compose ls` with several config files.
- Content: Act 7 (Friday's leftovers, Monday's incident, rollback, the challenge with recos as a prod service and Nico's recall question, the W12 close), scenario tests.
- Desktop: networks and projects on the Map, the store's product pages in the Browser.

**Done when:** Act 7 can be played start to finish in the app, with its tests green.

### B11 — The full disk (Act 8) and the chapter close · L

**Goal:** Act 8 playable (script section 11) and the chapter complete.

- Simulator: a byte-level disk model (`df -h`, `du`, `ls -lh` in powers of 1024; Docker in decimal), `sudo` for root-only paths and literal globs, json-file logs with `LogPath`/`LogConfig`, rotation set at creation, `rm` versus `truncate` of a live log, `system df [-v]`, image/builder/system/container prunes with their prompts, the BuildKit out-of-space failure, MySQL waiting on a full disk.
- Content: Act 8 (the hidden countdown, the keep set, the challenge, the W13–W15 close), scenario tests.
- Desktop: disk usage on the Map, the Playground's Act 8 milestone with both servers.

**Done when:** Act 8 can be played start to finish, and a real playtest of Acts 4–8 is recorded.

### B12 — Memory without a ceiling (Act 9) · L

**Goal:** Act 9 playable (script section 12, pending items P9-1…P9-15).

- Simulator: a per-host memory model (total, system, page cache, per-container usage driven by the apps), `free`, the server-wide OOM (victim by RSS) and its thrash effects, an append-only kernel log per host (`sudo dmesg [-T]`, `journalctl -k` and its filters, `/var/log/kern.log`, the non-root texts), `docker update --memory` below usage (cgroup OOM), `docker stats --format`, `docker logs -t`, `ps --no-trunc`, the honest "not available" commands, reboot guards' commands, `compose up --no-deps`, the first user build of recos, recos's SIGTERM handler.
- Content: Act 9 (M9.1–M9.4, the challenge, guards 3–8, reactions, the Manual entries `no-limit`, `kernel-log`, `global-oom`…), the apps (recos `8a4c1f9`/`f2d7a60`, the API v2.2's cart calls, the query timeout line, also in Act 8), the catalog's ninth act, scenario tests.
- Desktop: the host memory gauge next to the disk meter, memory bars and the 14:52 replay on the Map, Act 8's card pointing to Act 9, the fourth Playground milestone.

**Done when:** Act 9 can be played start to finish in the app, with its tests green.

The next chapters (Kubernetes, hexagonal) start with `iterate-chapter` for their script.
