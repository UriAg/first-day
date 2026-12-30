# Development log

> One entry per block, when it closes. Format defined in the [development workflow](../process/development-workflow.md).

<!--
## B<n> — <name> (YYYY-MM-DD)
- **Done:**
- **Technical decisions (and why):**
- **Deviations from the plan:**
- **Pending:**
-->

## B0 — Foundations (2026-12-03)

- **Done:**
  - Vite + React + strict TypeScript project (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
  - ESLint with layer boundaries, Prettier and Vitest (Node by default; jsdom per file for UI).
  - Layer folders with placeholders.
  - CI on GitHub Actions: typecheck, lint, format, test and build.
  - Git repo with the documentation as the first commit on `main`.
  - Pinned versions (`save-exact`): React 19.3, Vite 8.4, TypeScript 6.0, Vitest 5.1, ESLint 10.
- **Technical decisions (and why):**
  - **The UI layer is called `src/desktop/`**, not `src/shell/`. It clashed with `src/simulators/shell/` (the simulated shell): the layer lint could not tell "UI" from "simulated shell" and blocked `docker → shell`, which is a valid dependency. The docs are updated.
  - **Boundaries with `no-restricted-imports`** (no extra plugin), plus a test (`src/test/layers.test.ts`) that checks forbidden imports fail and allowed ones pass. That way the rule cannot break silently.
  - **`tsc --noEmit`** with a single `tsconfig`, no project references. It is simpler, and Vite handles the build.
  - **`.gitattributes` with `eol=lf`**, so line endings are not mixed on Windows.
  - **`.claude/launch.json`** to start the preview (`npm run dev` on port 5173).
- **Deviations from the plan:** none, except renaming the UI layer.
- **Pending:**
  - CI only runs once there is a GitHub remote and a push.
  - Prettier reformatted tables and emphasis in the `.md` files, with no content changes.

## B1 — Terminal and shell (2026-12-03)

- **Done:**
  - **Simulated Linux desktop** (`src/desktop/`), requested by Uri when reviewing B1: wallpaper with icons, bottom panel (menu with search, launchers, open windows, network, volume, keyboard and clock) and windows that move, resize, minimize, maximize and snap to a half when dragged to the edge. It is generic and reusable: each chapter passes its list of apps.
  - Docker chapter apps: **Terminal** (the title follows the directory, like a real emulator), **Charla** (the company chat), **Navegador web** (tab, history, address bar and bookmarks to the store and the Wiki) and **Primer Día** (Map and Manual, with their own style because they are outside the story). Except the Terminal, they have placeholder content.
  - Terminal with xterm.js and our own line editor (`terminal/lineEditor.ts`): history with arrows, `Ctrl+C`, `Ctrl+L`, `Ctrl+A/E/U`, multi-line paste and lines longer than the terminal width.
  - Generic simulated shell (`src/simulators/shell/`): tokenizer (quotes, `|`, `&&`, `;`), virtual filesystem with owners and permissions, and builtins `cd`, `ls` (`-a`, `-l`, `-h`), `cat`, `grep` (`-i`, `-v`, `-n`, `-c`, `-E`, `-F`…), `head`, `tail`, `pwd`, `echo`, `whoami`, `hostname`, `clear`, `help` and `history`. Commands from other simulators come in as `externals`.
  - prod-01 files (`src/chapters/docker/world/files.ts`): `compose.yaml` and `.env` in `/srv/lumen`, plus `.bashrc` and `/etc/hostname`.
  - **Prologue arrival** (Uri's observations): the desktop starts with no windows. A few seconds later a notification from Lucía arrives, with an unread badge on the Charla icon in the panel. When Charla opens, Lucía shows as typing and sends the link to the Wiki, which opens the Browser. The messages come from `src/chapters/docker/prologue.ts`, derived from the script; it is temporary until the B3 engine.
  - **Realism iteration** (Uri: "ves por dónde va la mano?"): login screen, calendar on the clock, window and menu animations, notifications with app and time, presence in Charla, and favicons, padlock and loading bar in the Browser.
  - **Catalog and companies** (Uri: the website will teach things that do not fit Lumen): each course is a first day played on its own, at a reusable fictional company (`src/companies/`, Lumen is the first). Entering the website shows the Primer Día catalog, outside the story (`src/catalog/`): courses by topic, with company and role. Picking one turns on that company's notebook, with a login without a user picker and a link back to the catalog; "Cerrar sesión" also goes back to the catalog. Vision, chapter template, technical design, structure and script updated; lint stops `companies/` from importing other layers. Discarded: choosing inside the login (it does not scale, and one company's login cannot offer another company's courses) and a courses folder on the desktop.
  - **Catalog with the desktop aesthetic** (Uri: the selector did not match what comes after): same wallpaper, glass cards and teal accent as the login screen, with each company's logo.
  - **Repo in English** (Uri): code, identifiers, CSS classes, comments, tests, file and folder names (`src/desktop`, `src/simulators`, `src/engine`, `chapters/`, `docs/architecture`…), agents, skills, docs, branches (`block/<id>-<name>`) and commits. What the user sees stays in Spanish.
  - Tests: tokenizer, builtins, shell, line editor, window manager, desktop (jsdom) and the plan's "done when" criteria (214 tests in total).
  - Tested in the browser, at 800 and 1366 px: opening apps from icons, menu and panel; dragging, snapping, maximizing and unsnapping windows; minimizing and restoring from the panel; bookmarks and a non-existent site in the Browser. In the Terminal: `ls -a`, `cd /srv/lumen && ls -la`, `cat .env | grep -i key; cat nope; pwd` and `docker ps` (`command not found` until B2).
- **Technical decisions (and why):**
  - **Apps with their own names and design** (Charla, Navegador web, generic menu logo), not Teams, Chrome or Linux Mint. The repo is public and the rule is that everything is fictional; it also avoids trademark problems. The icons are our own SVGs.
  - **The Wiki is a Browser site** (`wiki.lumen.example`), not an app: that is how it is at a real company. Addresses use `.example`, which is reserved and points nowhere.
  - **Map and Manual live in the Primer Día app**, with a paper-and-yellow style and an "outside the story" notice. It is how the Wiki ≠ Manual separation is kept on a realistic desktop.
  - **The Browser has no internet:** a site that is not Lumen's shows a simulator notice, not a fake DNS error.
  - **There is no file explorer:** the notebook is not the server, and showing `/srv/lumen` in an explorer would spoil M1.7.
  - **Window manager as a pure reducer** (`desktop/windows/windowManager.ts`), with tests. Halves and maximized state are stored as layout and not as coordinates, so they adapt if the screen size changes.
  - **Each Terminal window is a new session:** closing it and opening it again starts in `~`, like a new SSH session.
  - **The session starts in `~`**, not in `/srv/lumen`, like a real SSH login. Finding the project path is M1.7.
  - **xterm puts the `terminal` class on its own element.** Our container uses a different class so styles are not applied twice (that was the black gap at the top left).
  - **The login screen asks for no password:** the simulation has no accounts, and a fake password field teaches nothing.
  - **`.env` owned by `dev` with permissions 600.** It is correct for secrets and `dev` can read it because it is the owner. That way `ls -la` shows a real good practice.
  - **`C.UTF-8` locale:** `ls` sorts by bytes (`.env` before `compose.yaml`). It is the real order on a server with that locale.
  - **Ordered output:** `ShellResult.output` carries stdout and stderr interleaved in the real order, so `cat .env; cat nope` looks like bash.
  - **The line editor returns the ANSI text of each action**, computed when it happens. The previous version redrew from the final state and broke pastes. The redraw also handles lines that take several rows (it used to duplicate rows past the width). Each pasted line is processed separately, so a `cd` updates the next line's prompt.
  - **What is not simulated answers honestly:** unsupported syntax says `simulador: … todavía no está disponible` without running anything, and real commands that are not simulated (`vim`, `rm`, `exit`…) say so instead of `command not found`. All of it is recorded in `docs/architecture/simplifications.md`.
- **Deviations from the plan:**
  - The plan's fixed tiling was replaced by the desktop with windows (Uri's decision). The technical design (§4), the plan (B1, B3 and B4), the project structure and the script (Prologue apps and Browser addresses) were updated.
  - Extra builtins (`pwd`, `echo`, `whoami`, `hostname`): they are cheap and a user tries them in the first minutes.
  - The plan's prompt went from `/srv/lumen` to `~` (see decisions).
- **Pending:**
  - `exit` in the main terminal answers "not available". The script has to define what happens (script iteration before B5).
  - The shell's `TODO(reference)` items (`ls`, `grep`, `head` and `hostname` messages) are closed with the real outputs from block R.
  - The desktop is designed for notebook-size screens or larger. On small screens it works, but cramped; there is no phone version.
  - The panel clock shows real time. In B2, once the simulated clock exists, it has to show world time so it matches the logs.
  - Several terminals at once (useful for `logs -f` in one and commands in another): today there is one window per app. To be evaluated in B4 with M1.5.
  - Simple, original wallpaper and icons. If Uri wants others, they are replaced without touching the logic.
  - `Tab` autocompletion is left for after the MVP.

## B2 — Docker simulator: read (2026-12-03)

- **Done:**
  - **Script first** (iteration 3, v0.4): the Act 1 world details the simulator needed and the script did not say. These are time zone and start time, the last deploy, images and sizes, the logs of each service, container users and prompts, the environment, the filesystem, `exec` without `-it`, and `curl` producing logs until B4. Decisions D15–D19 are in `chapters/docker/iterations.md`.
  - **Docker simulator** (`src/simulators/docker/`):
    - Pure `DockerWorld` model and a `Machine` (host shell + world + open `exec -it` sessions + a `logs -f` stream).
    - Commands:
      - `ps` with `-a`, `-q`, `--no-trunc`, `--format` and `--filter` (name, id, status, exited, health, label, ancestor, network, volume)
      - `images` with `-a`, `-q`, `--format`, `--filter` and a repository
      - `inspect`, plus `container inspect` and `image inspect`, with `-f` and `--type`
      - `logs` with `--tail`/`-n`, `--since`, `--until`, `-t` and `-f`
      - `exec` with `-i`, `-t`, `-u`, `-w`, `-e` and `-d`, running `sh`, `printenv`, `env`, `ls`, `cat`, `grep` and `curl` inside
      - `compose ps` with `-a`, `-q`, `--services` and `--format`, finding the project by directory, `-p` or `-f`
      - `--version`
    - Real CLI formats: go-units durations and sizes, tabwriter, the command ellipsis, IPv4+IPv6 ports, RFC3339Nano, Go templates with maps vs structs, JSON escaped like Go, and Cobra-style flags with exit 125.
    - Events `command.executed` and `entity.discovered`.
    - Write commands and anything else outside the subset answer `simulador: … todavía no está disponible`.
  - **Shell:** `printenv` and `env` builtins; externals now receive whether stdin and stdout are a terminal, so `logs -f` and `exec -it` inside a pipe answer honestly instead of streaming or opening a session.
  - **Act 1 content** (`src/chapters/docker/`):
    - `world/act1.ts`: the 6 containers, 6 images (8 tags), network, volume and Compose 2.29 labels. Monday 2025-12-08 09:40 UTC, after Friday's deploy.
    - `apps/lumen.ts`: api, web and worker `AppBehavior`s. NestJS and nginx log formats, the store's historic and live traffic with documentation IPs and no personal data, and the worker's periodic lines.
  - **Simulated clock** (`desktop/simClock.ts`): each course starts at its own simulated time and advances 1:1 with real time. The login screen, panel, calendar and chat read it, all in UTC.
  - **Shared server** (`desktop/dockerServer.ts`): one world per desktop, advanced every second. Every Terminal window is its own SSH session on it.
  - **Terminal:** `logs -f` holds the terminal, prints new lines as the world advances, ignores typing and stops with `Ctrl+C`.
  - **Tests** (362 in total, +148):
    - Golden snapshots of 60 command lines over a small fixture world independent of any chapter (`docker.test.ts`).
    - Unit tests of formats, templates and flags (`format.test.ts`).
    - Every expected and alternative path of M1.1–M1.7 and the Act 1 challenge, with goldens of `ps`, `ps -a`, `images`, `logs --tail 20` and `compose ps` (`chapters/docker/tests/act1.test.ts`).
  - **Tested in the browser:**
    - The login screen and panel show Monday 8 December, 09:40.
    - `docker ps -a --format`, `exec -it lumen-api sh` → `printenv | grep DB` → `exit`, and `cd /srv/lumen && docker compose ps`.
    - `exec … curl -s localhost:3000/health`.
    - `logs -f --tail 3 lumen-web`: busy, typing ignored, `Ctrl+C` gives the prompt back.
    - No console errors.
- **Technical decisions (and why):**
  - **UTC everywhere** (server, logs, desktop clock): the script decided it so `ls -l`, `logs -t`, `inspect` and the clock agree.
  - **The template sees structs and maps like Go does:** labels and port maps print as `map[k:v]`, the rest as `{v}`. A nil `omitempty` field (`State.Health` without a healthcheck) is absent from the JSON but prints `<nil>` in a template, like the real CLI.
  - **`ps --format '{{json .}}'` has sorted keys plus `LocalVolumes` and `Size`**, because the CLI marshals that context as a map.
  - **A template field the simulator does not know is an honest error**, not `<no value>`: our `inspect` has a subset of fields, and `<no value>` would claim the field does not exist.
  - **The simulator tests use their own fixture world** (`fixture.ts`) and do not import chapters, which keeps the layer rule and makes the goldens about Docker, not about Lumen.
  - **The world lives in a `DockerServer` outside React state**, read and replaced by each terminal's session hook; terminals subscribe to it for `logs -f`. In B3 it moves to the store shared with the engine.
- **Deviations from the plan:**
  - The `simulator-engineer` subagent hung without writing anything for more than 10 minutes. Uri noticed; Claude stopped it and implemented the simulator and the content directly.
  - The goldens could not come from block R's outputs (R has not run yet). They were checked against the documented formats of Engine 27 / Compose 2.29; the doubtful points are marked `TODO(reference)`.
- **Pending:**
  - `TODO(reference)` items to close with block R: `MemorySwap` with only `mem_limit`, exec exit code 126 vs 127, the exact redis and mysql versions, and Cobra's argument-count error format.
  - Redirections (`2>/dev/null`, `2>&1`) still answer "not available" in the shell. They are common with `docker logs`, so they are worth adding before the Act 2 playtest.
  - Script items for the next iteration: in M2.1, `docker logs` writes errors to stderr, which `| grep` does not see without `2>&1`; and in M2.2, how `PAYMENT_API_KEY` stays consistent after Act 2.
  - The browser automation's `ctrl+c` key does not reach xterm (the browser takes it as copy). A real keyboard sends `\x03` and the app handles it; it was checked by sending `\x03` directly.
  - The preview tool starts Vite in the session's old scratch folder; the check used a Vite started from the project folder on port 5174.
- **Uri's requests after reviewing B2:**
  - **Ctrl+D**, like bash: on an empty line it is end of input. Inside `exec -it` the container's shell ends; on the host bash says `logout` and the window closes. With text on the line, it deletes the character under the cursor. During `logs -f` it does nothing, as in a real terminal (`docker logs` does not read stdin): `Ctrl+C` stops it. Uri asked for Ctrl+D to stop the process; the real behavior was kept so the simulator does not teach something false.
  - **Ctrl+Alt+T** opens a new Terminal, like on Ubuntu or Mint. The desktop now supports several windows per app (`multiWindow`, `newWindowShortcut`); launchers bring the most recent one to the front. Each Terminal is its own SSH session on the shared server.
  - **Colored NestJS logs**: green for LOG, yellow for WARN and the context, red for ERROR, exactly Nest's ConsoleLogger codes. Nest 10 colors unless `NO_COLOR` is set, even without a TTY, so the codes are in the real container logs and `docker logs` shows them with or without `-f`. nginx, redis and mysql have no colors. The reference screenshot's multi-line JSON blocks and personal data (user IDs, client IPs) were not copied.
  - **Tab completion** (`src/simulators/docker/complete.ts`), like bash-completion with Docker's script: commands, docker subcommands, containers where docker expects them (only running ones for `exec`), images, the image's binaries after `exec <container>`, and paths (directories end in `/`). The first Tab completes the common prefix; the second one lists the candidates.
  - **SSH from the notebook** (Uri: the terminal opened on the server, which is not how it works). Script iteration 4 (D20–D21) first, then `src/simulators/ssh/`: each Terminal opens a shell on the notebook (`dev@lumen-nb`), which has no Docker. `ssh prod-01` connects thanks to `~/.ssh/config` and a key, with Ubuntu's welcome and `Last login:`. It also takes the full name, `user@`, `-l`, `-p` and `ssh prod-01 <command>`. The real client errors (unknown host, `Permission denied (publickey)`, connection refused) come with exit 255. `exit`, `logout` or `Ctrl+D` close the connection (`Connection to prod-01.lumen.example closed.`). `exit` on the notebook closes the window; `logout` there is refused as in a non-login bash. Tab completes the `ssh` hosts from the config. The prologue message and the Wiki say how to connect. Content: `src/chapters/docker/world/notebook.ts`.

## B3 — Mission engine, Chat and Manual (2026-12-04)

- **Done:**
  - **Script:** iteration 5 (v0.6, D22–D47): the Prologue and Act 1 in executable detail (timeline, gates, aliases, the read-only guard, disabled texts) and the 17 Manual entries, reviewed by `teaching-reviewer` and `technical-verifier`.
  - **Engine** (`src/engine/`): generic `Chapter<W,E>` with acts, missions, gated questions, checklists, hints, act- and mission-level reactions (`once`, `unlocks`) and guards, `flowsIntoNext`, restart and next act. Conditions `all`, `any`, `not`, `answered`, `happened`, `world`. Progress in `localStorage` (`primer-dia.progress`, version 1); a version mismatch resets with a notice.
  - **Simulators:** `docker compose ls`; `cwd` on `command.executed`; requests carry a client (address and agent); the notebook answers `bash: x: command not found` and the server Ubuntu's handler format; the workstation reports where each line ran (`shell.line`) and `ssh.connected`; one-shot `ssh prod-01 docker logs -f` is refused with exit 2.
  - **Content** (`src/chapters/docker/`): the Prologue (5-step checklist, quick reply) and Act 1 (M1.1–M1.7, challenge and close), the read-only guard and the `compose down` warning, `look.ts` to read docker commands by meaning (aliases, IDs, project via cwd or flags, service → container). The Manual and the Wiki are parsed at build time from the script and the wiki markdown, so they have one source.
  - **Desktop:** the engine drives Charla (typing pace, notifications, option buttons, a waiting text until the question's gate opens), Primer Día (checklist with pulsing app, hints, Manual tab, restart with confirmation, the act-done button) and the store (real requests through `lumen-web`). The Wiki reports when it was read to the end.
  - **Tests** (514 in total, +152): engine unit tests, the Prologue, and `act1-missions.test.ts` (92) with every expected and alternative path, wrong answers, closed gates, reactions firing once, the read-only guard, and a full playthrough. `App.test.tsx` covers the checklist, the Manual and the store.
  - **Tested in the browser:** the whole Prologue and Act 1 to the close: wrong answer disabled with its feedback, M1.2's question appearing only after `ps -a`, alternative paths (`ps --filter` for health, `inspect -f` with `index` for the project folder), `logs -f` closing M1.5 when the store is used, Ctrl+C, the challenge gates, 17 Manual entries. Progress survives a reload.
- **Technical decisions (and why):**
  - **Guards run before the command**, so a write command in Act 1 never changes the world; the Terminal prints the simulator notice and Lucía answers in the story.
  - **Store requests are made in event handlers**, not effects, because StrictMode would make each one twice and the logs would show it.
  - **Missions read events, not output text:** the simulator emits structured events and the content matches by meaning, so `docker container ls`, an ID prefix or `ssh prod-01 docker ps` count like `docker ps`.
- **Deviations from the plan:**
  - The Act 1 content was implemented by `scenario-implementer` in one pass, after the engine and the desktop.
- **Pending:**
  - **Engine gaps the content works around** (for the next script/engine iteration): a question cannot open when its gate opens (M1.2 sends it from a reaction, so it can appear on the next action); option replies cannot depend on state (M1.6's tip for `inspect`-only users is lost); hints are per mission, not per question (the challenge); Ctrl+C produces no event (M1.5 approximates "still following").
  - **Simulator:** `docker compose logs`, `exec` and `config` and the global `--project-directory` are in script §7 but still "not available"; the content already accepts them.
  - **Guide goals in Spanish** for M1.1–M1.7 and the challenge were written from the script's English intent; they should move into the script.
  - Map reveals, the first-follow strip over the Terminal and the "+2 s" delays wait for B4.
  - Command replay after a reload is not implemented (Act 1 is read-only, so the world does not need it yet). The desktop clock starts again at 09:40 after a reload.
  - A save made with older content does not get the opening messages of a mission that did not exist when it was saved; `Reiniciar acto` fixes it. A content version in the progress would make this explicit.
  - The catalog still says "Empezar" when there is progress.
  - Browser automation: the `type` action reaches xterm only after a real click into the terminal.

## B4 — Map and Browser (2026-12-04) · closes Milestone 1

- **Done:**
  - **Engine:** `mapReveal` on missions and acts, `revealed()` (layers of the closed missions, plus the act's on close) and `actManual()`. The Map's contract (`MapModel`: nodes, edges, frames, traffic) lives in `src/engine/mapModel.ts`, so chapters can build it without importing visualizations.
  - **Content:** `src/chapters/docker/map.ts` draws Lumen's Map from the world and the events. Containers, images, the port, the network and the volume appear when they show up in a command's output. `details` (health and restart-policy badges) comes in at M1.4, `db-link` (`DB_HOST=db`) at M1.6, `compose` (the project frame) at M1.7, and `all` at the act close.
  - **Simulator:** a full `docker inspect` of a container (no `-f`) also discovers its networks and volume mounts, because they are in its JSON.
  - **Visualization:** `SystemMap` with React Flow 13. It has box, frame and edge types, fog until the first discovery, and the packet animation notebook → `:80` → web → api for each page load made after the map was opened.
  - **Primer Día:** the Mapa tab, and the act close card: what was learned (opens the Manual), "Repasar el Manual", and "Seguir: Acto 2 — Error en el checkout · Próximamente" (disabled until Act 2 exists).
  - **Tests:** 529 in total (+15): `map.test.ts` follows the script's "Map:" line for each mission, and `Guide.test.tsx` covers the tab and the card.
  - **Milestone 1 playtest:** the three profiles, in the browser, recorded in `chapters/docker/iterations.md`.
- **Technical decisions (and why):**
  - **Boxes have a fixed size and declared handles.** React Flow measures nodes in the DOM; inside a window that opens, minimizes and animates, the measurement got lost and edges disappeared. Unchanged nodes also keep the same object (`reuse`).
  - **Packets use `requestAnimationFrame`**, not SMIL, because SMIL's `begin` counts from the document's start. Each hop starts 0.45 s after the previous one, and `prefers-reduced-motion` turns it off.
  - **Only entry requests animate the path from the notebook** (the outer request of a page load). A `curl` made inside the server with `exec` does not.
  - **Only `DB_HOST` is drawn as a link.** Drawing every `*_HOST` cluttered the map, and M1.6 is about the database.
- **Pending:**
  - M1.7: clicking a service in `compose.yaml` does not highlight its box yet.
  - The first-follow strip over the Terminal (M1.5) and the "+2 s" delays.
  - Carried from B3: M1.2's late question, the catalog's "Empezar", the clock after a reload, `docker compose logs`/`exec`/`config`, the Spanish goals into the script.
  - The act card lists the SSH entry the act-level reaction unlocked; check with the script if it belongs there.
  - Browser automation: the pane runs as a background page, so `requestAnimationFrame` and CSS animations are paused there (screenshots look translucent); the packets were checked with a timer instead. Clicking the taskbar item of the active window minimizes it.

## B4 polish — pending items from B3 and B4 (2026-12-05)

Uri asked Claude to keep iterating and close things on its own, PRs included, asking only about architecture or style doubts.

- **Done:**
  - **Engine:** `askWhenOpen` on questions: the `ask` is sent when the gate opens, including right after the trigger if it is already open. M1.2 uses it, so its question no longer waits for one more action when `ps -a` ran during M1.1. The workaround reaction is gone.
  - **Catalog and clock:** a course with saved progress says "Seguir", and the clock resumes at the saved simulated time instead of 09:40. A saved time before the course or more than a week after it is treated as broken and ignored: the world is rebuilt from the snapshot and simulates the time in between, and a year of logs froze the page while testing.
  - **M1.5:** the Primer Día strip over the Terminal the first time a follow stream starts ("Este comando sigue corriendo… Para cortarlo: Ctrl+C."). It closes with Ctrl+C, when the stream ends or with ×, and is remembered in `primer-dia.notices`.
  - **M1.7:** with the project frame, the Map shows a `compose.yaml · services:` bar; clicking a service highlights its box. The YAML is read in the Terminal, where nothing can be clicked, so the clickable list lives on the Map (script updated).
  - **Simulator:** `docker compose logs` (prefix `name | ` padded to the longest name, `-f` over several containers, `--tail`, `-t`, `--since`, `--until`, `--no-log-prefix`), `docker compose exec` (TTY by default, `-T` turns it off; a stopped service is `service "x" is not running`) and `docker compose config` (the file with `.env` interpolated in Compose's canonical form, `--services`, `--volumes`, `--images`, `-q`). A `logs -f` stream can now follow several containers.
  - **Script:** the guide texts of the Prologue, M1.1–M1.7 and the challenge are in the script.
  - Tests: 541 (+12).
- **Decisions (and why):**
  - **No YAML dependency:** a small reader in `compose.ts` covers what compose files use (block maps and lists, flow lists, quotes). Installing a package was not allowed in this session, and the subset is enough.
  - **`compose logs` prints in time order.** Real Compose prints each container's lines as it reads them, so they may interleave differently; time order is a stable approximation and teaches nothing false.
  - **The act card keeps the SSH entry:** the script lists the entries unlocked in the act, and that one is.
- **Pending:**
  - `TODO(reference)`: `compose config`'s exact quoting and key order, and Compose's wording for a wrong number of arguments, to check with block R.
  - The "+2 s" delays of the script are not checked one by one.

## R — Reference stack (2026-12-05)

- **Done:**
  - `reference/`: a real, lightweight Lumen (nginx, a Node API without dependencies used by `api`, `worker` and `migrations`, `redis:7.2`, `mysql:8.0`) and `capture.sh`, which runs the script's situations and saves 57 outputs in `reference/outputs/`. `capture-shell.sh` adds Ubuntu 24.04's shell outputs. Run on Uri's machine with Docker Desktop (Engine 29.10, Compose v5.8).
  - **Simulator fixed against it:**
    - Argument errors as Engine 29 words them: "accepts no arguments", "requires 1 argument", "requires at most/at least N", ending in "Run" except "at least", which ends in "See".
    - Compose's own Cobra messages: `unknown command "x" for "docker compose ls"` and `requires at least 2 arg(s), only received 1`.
    - `exec` of a missing binary: no `: unknown` at the end, exit 127.
    - `compose config`: Compose's key order (`restart`, `container_name`, … not alphabetical).
    - `compose logs`: lines container by container, names padded to the longest + 1.
  - **Confirmed as they were:** `ps`/`ps -a`/`compose ps` columns, `MemorySwap` = 2 × `Memory`, `compose config` canonical forms (`depends_on`, `ports`, `volumes`, `mem_limit` in bytes, `restart: "no"`), `no such service`, `service "x" is not running`, `no configuration file provided: not found`, the shell's `ls -la`/`ls -lh`, `head`/`tail`/`grep`/`hostname` messages and their quotes. Every `TODO(reference)` in the code is closed.
- **Findings for the next acts (in the script or for B5/B6):**
  - **Act 2 holds:** `restart` keeps the old variables; `up -d` recreates only `lumen-api` and leaves the rest `Running`; `--force-recreate api` recreates just that one. Also: every `up -d` starts `lumen-migrations` again (`restart: "no"` services that exited are started), which B5 must copy.
  - **Act 3, memory:** with only `mem_limit`, Docker allows as much swap again, so the OOM kill comes past 512 MiB, not 256. The script now says prod-01 has no swap (usual on cloud servers), so 256 MB is the real ceiling there, and the Manual will mention swap in one sentence. The loop itself is as the script says: `Restarting (137)`, `OOMKilled true`, the logs cut off with no error, and `update --restart no` leaves `Exited (137)`.
  - **Act 3, port:** `Bind for 0.0.0.0:80 failed: port is already allocated`, exit 125, the container left `Created`. Engine 29 prefixes `failed to set up container networking: driver failed programming external connectivity on endpoint …`.
  - `inspect -f '{{.Nope}}'` really fails with `map has no entry for key "Nope"`; the simulator keeps its honest "field not available" message, because it cannot tell an unknown field from one it does not model.
- **Pending:** nothing for B5 from the reference: `compose up -d` in a terminal (animated ✔ lines, 80 columns) is in `reference/outputs/tty-up-d-recreates-api.txt`.

## B5 — Mutations and Compose (2026-12-05) · closes Milestone 2

- **Done:**
  - **Script v0.7** (iteration 6): Act 2 made executable from `reference/outputs/act2-*` (decisions D48–D60).
  - **Simulator:** `restart`, `stop`, `start`, `rm [-f]`, `run`; `compose up -d [service…]` (`--force-recreate`), `restart`, `stop`, `start`, `down`, with a configuration hash per service, interpolation from `.env` at create time and recreation of only what changed. IPs: the lowest free address. Commands that take seconds have a timeline (`at` on each output chunk); Compose's progress goes to stderr, animated in a TTY and plain without one. `2>&1` before a pipe. In the shell: `$?` and `grep -A/-B/-C`.
  - **Engine:** timed reactions, the answer's `to` (the asker), world effects in the transcript (Lucía edits `.env`), `Act.intro`/`assumes`/`flowsIntoNext`.
  - **Content:** Act 2 complete (M2.1–M2.4 and the challenge, both M2.3 branches, three guards), its Map (the `.env` node, the frozen envelope with its ghost, pulses, 500/201 flashes) and Manual entries. Tests: 71 missions + 10 map.
  - **Desktop:** the store's checkout (paid/failed/unreachable), one Charla conversation per person (Caro), the Terminal plays timed output, the server's world and disk are shared by every window and saved in `localStorage`, the clock jumps to the next act's start.
  - Tests: 717 in total.
- **Technical decisions (and why):**
  - **The server is saved, not replayed** (`technical-design` §3.4): Act 2 recreates containers and edits files, and a replay would need the same clock and order of everything that happened on its own. About 600 KB; a saved server that already applied effects the progress does not have is ignored.
  - **Windows render in opening order** and stack by `z-index`: moving a node to raise it reset the chat's scroll.
  - **The `.env` node goes under the API** with an upward edge: there is no room between images and containers (script updated).
- **Pending:**
  - Script gaps the scenario agent reported, to settle in the next script iteration: "15 hours ago" vs the script's "14 horas"; empty replies for the challenge's after-the-fact correct and "Ninguno" options; the ghost title format; whether `compose logs` with no service counts for M2.1; the order of Compose's parallel lines.
  - Message timestamps are recomputed on reload (all show the resume time).
  - The 2 s red flash of the envelope before a recreation (script, "Recreation animation") is not drawn.

## B6 — Resources and failures (2026-12-05) · closes Milestone 3 (MVP)

Uri asked Claude to finish the whole Docker chapter on its own, asking only for what clearly needs him.

- **Done:**
  - **Script v0.8** (iteration 7): Act 3 made executable (D61–D98), checked by the teaching reviewer, the technical verifier and 34 real captures on Engine 29.10 (`reference/capture-act3.sh`, `reference/outputs/act3-*`). Also settles B5's five script gaps.
  - **Simulator:** per-container memory and the OOM kill (137, `OOMKilled`, logs cut with no error); Docker's restart manager (100 ms doubling to 60 s, reset after a 10 s run, `RestartCount` at each death); `stats --no-stream`, `update`, `kill`, `run` (implicit pull, `Created` after a taken port, name conflict, `--rm`, generated names, foreground), `pull`, `rmi`; `exec` on restarting containers; Redis lists and `redis-cli`; the standalone nginx with the new and old welcome pages; host `curl` and `dmesg`. A whole night of the loop is fast-forwarded in about 80 ms.
  - **Engine:** computed correct options, option effects, questions that depend on state, an act epilogue (the Wiki close), the Playground type.
  - **Content:** Act 3 complete (M3.1–M3.5, both M3.5 branches, M3.2's fallback, five guards, the challenge), the MVP close (Lucía edits the Wiki, the user writes two runbook rows) and the Playground snapshot. Tests: 851 in total.
  - **Desktop:** the Browser reaches prod-01's ports (`http://prod-01.lumen.example:8080`, refused pages, `localhost` is the notebook; addresses with a port get `http://`); the Wiki shows its edits with "Última edición"; the Map draws memory bars, the OOM flash, the blinking loop with its countdown, the restart counter, the host frame, queue flows and envelope stamps; the Playground (from the act card or the catalog), with its own saved server and clock, strips, "Reiniciar el servidor" and "Salir del Playground".
- **Decisions (and why):**
  - **The envelope's 2 s red flash is not drawn:** the ghost envelope already shows the old value in red next to the new one, which is the same lesson.
  - **Server pages are drawn in a sandboxed frame** with links that cannot leave the simulation.
  - **The Playground is a mode of the same desktop**, remounted with its own server and clock; nothing reaches the engine (no missions, reactions or guards).
- **Pending:**
  - Not captured: `dmesg` as non-root on Ubuntu 24.04, the exit code of a foreground `docker run nginx` after Ctrl+C, Compose's lines when a foreground `up` is stopped, host curl's wording on Ubuntu 24.04.
  - Charla in the Playground shows the course's history instead of a pinned Primer Día note.
  - The Wiki's 5 s highlight of an edited line is not drawn.
  - Content agent's script gaps (marked `// script gap:` in the code), e.g. the threshold that tells M3.4's peak from the rest, W4's place in the runbook table.

## B7 — Polish and launch (2026-12-05)

- **Done:**
  - **Act picker** in the catalog ("Elegir acto"): from the beginning (Prologue and Act 1 together), Act 2 or Act 3, each with what it assumes. Jumping replaces the course's progress, server and message times (the Playground is kept); the act opens with an empty chat, Primer Día's notice of what it assumes, and its first message arriving as new.
  - **Small screens:** a catalog notice below 1024 px or on touch screens (CSS only).
  - **Accessibility:** a visible keyboard focus everywhere, animations calmed with `prefers-reduced-motion`.
  - **Performance:** the course desktops load as a separate chunk after the catalog: the first load went from 464 KB to 75 KB (gzip).
  - **Smoke E2E** with Playwright (`npm run e2e`, a CI job): the catalog and its acts, a first day up to `docker ps` on prod-01, and the jump to Act 3. Any page error fails them.
  - **Launch:** description, Open Graph image (`public/og.png`, a capture of the app) and favicon, for links shared on LinkedIn. The repo was already public and Vercel deploys `main`.
- **Decisions (and why):**
  - **A jump starts with an empty chat:** keeping the Prologue's welcome read as that morning's messages, and the held chat never brought the act's first message.
  - **`App` takes the desktops as a prop** in tests, so the UI tests stay synchronous.
- **Pending:** the release was already done before B7 (public repo); nothing needs Uri here.

## B8 — Builds and deploys (Acts 4 and 5) (2026-12-06)

Uri asked Claude to finish the whole Docker chapter on its own.

- **Done:**
  - **Script v0.9** (iteration 8): the first outline's "Deploy de la v2" split into Act 4 "La imagen de la v2" and Act 5 "Deploy con red" (D99–D125), checked by the teaching reviewer, the technical verifier and 43 real captures on Engine 29.10 (`reference/capture-act4.sh`, `capture-act4b.sh`, `reference/outputs/act4-*`).
  - **Simulator:**
    - Shell: variables, `export`/`unset`, `$(…)`, `<`/`>` redirections.
    - A git working copy (`log`, `pull`, `status`, `show`, `diff`).
    - `docker build`: BuildKit's cache, multi-stage builds, `.dockerignore`, plain and TTY progress, attestations, a new ID on every build.
    - `history`, `tag`, `push`, and the Engine 29 `images` view.
    - `run IMAGE CMD` and `--entrypoint`; `npm ls` and `node -v` inside images.
    - `compose up --wait` with its timeout, Ctrl+C and the exit of a one-off service; `--env-file`; interpolation with the shell taking precedence; the health log.
  - **Engine:** a third person in Charla, `Mission.manualOnOpen`, `Ctx.transcript` (jump variants), function `disabledText`, `Act.premise`, build hooks and world effects in the desktop.
  - **Content:** Acts 4 and 5 complete (M4.1–M4.close, M5.1–M5.wiki, including M5.1's early rollback), Nico, Wiki W5–W8, the Manual's Act 4 and 5 entries.
  - **Map:**
    - Act 4: the build bench (a greyed `.env`, crossed out once `.dockerignore` is discovered); layer stacks, gray from the cache with their age and green when new, base image as one bar; the `.env` chip pinned to A's `COPY . .`; untagged images "sin nombre"; the staging ghost.
    - Act 5: the `API_TAG` links; health dots; the `--wait` hourglass and its outcome; the version envelope (revealed by M5.2's gate); the one-off override pulse; dependency chips.
  - **Desktop:** the act's premise over its first mission; quoted log lines in Charla. Tests: 985 in total.
- **Decisions (and why):**
  - **Layer stacks are their own wider boxes over the image**, not inside the image box: they need room for the instruction and the cache age, and the image row keeps its fixed height.
  - **`COPY --from` is read from the history** (`COPY /app/…`): the history does not record the stage, and the bar says what crossed. The faded build stage beside the stack is not drawn.
  - **The `--wait` hourglass reads the stream:** its line arrives when it starts and its frames until it ends, so the Map knows it is still waiting.
- **Pending:**
  - The content agent's script gaps (`// script gap:` in `act4.ts`, `act5.ts`, `apps/build.ts`, `wiki.ts`, `world/clone.ts`), to settle in the next script iteration with Acts 6–8.
  - Simulator details: `COPY /app/node_modules` measures 205 kB against the script's 41.6 MB; `npm install` does not rewrite `package-lock.json`.
  - Map: the tag chip's move animation and the faded build stage of multi-stage images.
  - A user who jumps to Act 4 or 5 does not see W1–W4 in the Wiki.

## B9 — Volumes and backups (Act 6) (2026-12-06)

- **Done:**
  - **Script v0.10** (iteration 9): Acts 6–8 written out (D126–D165), checked against captures on Engine 29.10.1 inside an isolated Docker-in-Docker (`reference/capture-act6.sh`, `capture-act7.sh`, `capture-act8.sh`, `reference/outputs/act6-*`, `act7-*`, `act8-*`).
  - **Simulator:**
    - Shell redirections and stdin, created before the command runs.
    - Per-exec TTY: stderr merged, CRLF, `cannot attach stdin…`.
    - `[y/N]` prompts.
    - staging-01 as a second host.
    - Named, anonymous and bind volumes, with `.Mounts`.
    - A MySQL model with the `mysql`/`mysqldump` clients and valid, empty and tainted dumps.
    - `docker cp`.
    - D165: a `build -t` over an existing tag removes the old image.
  - **Content:**
    - Act 6 complete (M6.1–M6.wiki), with the challenge's second wipe by Nico.
    - Wiki W9–W11, and the Wiki edits made on a jump (D127).
    - Scenario tests.
  - **Desktop:**
    - staging-01 runs as a second server: shared clock, saved apart, with its story effects.
    - The engine sees both servers and the Terminal's host.
    - A `[y/N]` question is drawn as the prompt; an answer the guide stops cancels it.
  - **Map (Act 6):**
    - A host switch (prod-01 · staging-01), revealed on the first `ssh staging-01`. The Map follows the Terminal's host unless the user picks the other one.
    - staging-01 is discovered from scratch. Each host shows only its own discoveries (`eventsOn`).
    - The storage shelf: anonymous volumes as "anónimo · xxxx", age badges after `volume inspect`, and dashed mount edges with the path inside (read-only binds say so).
    - The ghost of yesterday's `lumen_dbdata` after M6.1's first answer.
    - The server's files: `/srv/backups` and each dump with its size, empty ones greyed, and one "mysqldump" arrow to the newest. A dump left inside a container gets a red chip.
    - The restore test's "restaurado" arrow and the "pedidos: N" counts.
    - The host frame takes in the files and volumes.
  - **Browser:** `staging.lumen.example`, the same store with a STAGING strip, served by staging-01's containers.
  - **Playground milestones (D126):** the Playground opens at the furthest milestone completed: Act 3's end, or Act 5's (Thursday 15:30, the v2 on `d2f6b18`, Manual up to Act 5, Wiki W1–W8, Acts 4 and 5's Map). A save from an earlier milestone is kept, with Primer Día's "Hay un Playground más nuevo" strip, until «Reiniciar el servidor», which moves the clock to the new milestone's day.
  - **Last logins:** `ssh prod-01` now shows the previous session of each act (Acts 4–6 used to show Monday's).
  - **Tests:** 1121 in total.
- **Decisions (and why):**
  - **The staging store's requests stay out of the engine's events:** those are prod-01's (the Map's traffic, missions that read the store's logs). staging-01's own logs still get the lines.
  - **One "mysqldump" arrow, to the newest dump:** with an arrow per dump, the Map filled with crossing lines; the older dumps came the same way.
  - **The saved Playground keeps its milestone in the save's `act` field** (0 from before milestones reads as Act 3's).
- **Pending:**
  - The writable "capa de escritura" slab on container boxes (optional in the script).
  - Captures that need a real Ubuntu host (C6-14, C8-01, C8-04, C8-05, C8-09, C8-10, C8-14).
  - From B8: the tag move animation.

## B10 — Networks and projects (Act 7) (2026-12-07)

- **Done:**
  - **Simulator:**
    - Compose project names: `-p`, then `COMPOSE_PROJECT_NAME`, then `name:`, then the folder.
    - Label adoption across folders.
    - Orphans: the warning (plain and in a terminal), `compose ps` listing them, and `--remove-orphans`.
    - With a file, `down`/`stop`/`start`/`restart` act only on that file's services.
    - `down` with a network still in use.
    - `docker network ls/inspect/rm`, and `run --network`.
    - The embedded DNS on Compose networks, and none on `bridge`.
    - `getent`, `nslookup` and `wget` inside containers.
    - The alpine image.

    Checked byte for byte against the act7 captures.

  - **Content:**
    - Act 7 complete: M7.1 the missing web, M7.2 recos on `localhost`, M7.3 Nico's stray in project `lumen`, the challenge with recos as a prod service and Nico's recall question, and the W12 close.
    - 13 guards spoken by Nico.
    - The recos and API v2.1 apps.
    - The `store.product` event.
  - **Browser:** product pages, with the store's product error ("No pudimos cargar este producto…") or recos's "También te puede gustar" block, for prod and staging.
  - **Map (Act 7):**
    - Missing services as dashed ghosts ("no existe"), only once the file's services were seen.
    - Nico's stray outside the project frame from its first listing. When its labels are seen, a red chip with its project and folder, and the frame becomes "proyecto lumen · 2 carpetas".
    - The legend keeps only the file's services.
    - `RECOS_URL` on the API once read, and "↺ localhost = la API misma" after M7.2's question.
    - The last line's DNS arrows, or "sin DNS" from the default bridge.
    - The orphan volume, "anónimo · sin contenedor".
  - **Fix in Act 6:** `docker volume ls` now counts as evidence for its question (`lines.ts` maps `ls` to `ps`).
  - **Tests:** 1218 in total.
- **Decisions (and why):**
  - **The network stays a frame around its members** (Act 1's), and the stray joins it, instead of a separate band with plugs: the frame already says who is attached, and a second drawing of the same fact would crowd a Map that already holds the bench, the stacks and the shelf.
  - **The `RECOS_URL` row and the `localhost` loop are badges on the API box**, not a row in Act 5's envelope and a self-edge: a self-loop does not draw well in the Map's library.
  - **A DNS arrow lasts until the next command** instead of 6 s: the events have no time of their own.
- **Pending:**
  - `docker network connect/disconnect` (one network per container); the script promises them in the Playground.
  - The content's script gaps (`// script gap:` in `acts/act7.ts`, `world/act7.ts`, `apps/lumen.ts`); among them, `compose up --build` is not simulated (recos's image is built beforehand).
  - The simulator's `TODO(reference)` items listed in `networks.test.ts` (outputs not captured yet).

## B11 — The full disk (Act 8) and the chapter close (2026-12-07)

- **Done:**
  - **Simulator:**
    - A byte-level disk: `df`, `du`, `ls -lh`, `truncate`.
    - Globs, `sudo` (prod-01 only) and `sh -c`.
    - json-file logs with `LogPath`/`LogConfig` and rotation set at creation.
    - `rm` versus `truncate` of a live log.
    - `system df [-v]`, and the prunes with their prompts.
    - BuildKit's out-of-space failure, and MySQL waiting on a full disk.
  - **Content:**
    - Act 8 complete: M8.1 what filled the disk, M8.2 rotation everywhere, M8.3 the keep set and safe prunes, the challenge with Nico's v2.2 build and the rollback targets, and the W13–W15 close.
    - The hidden countdown.
    - The chapter's end (`CHAPTER_END`).
    - The Playground's Act 8 milestone with both servers.
  - **Map (Act 8, `map8.ts`):**
    - The disk meter on prod-01's frame, from the first `df`. `system df` splits it into images, containers, volumes and build cache, with a hatched "sin explicar" segment. A measured log adds "logs" and the system. A log removed while Docker writes it stays hatched.
    - Log badges, and "rota · 10m × 3" after M8.2.
    - The envelopes of Lucía's edit (`LOG_LEVEL`, `logging`), red until the recreation.
    - The build-cache block on the bench.
    - "📌 para volver" pins after M8.3.
    - The removed orphan, struck.
    - The engine gained `MapFrame.gauge`.
  - **Desktop:**
    - `sudo` on prod-01 in Act 8 and its Playground; on the notebook and staging-01, sudo's refusal.
    - «Comprar» waits for the API's timeout while MySQL waits for disk.
    - The chapter's end card: «Terminaste "Primer día en Lumen"», with the Manual, the Playground and the catalog.
    - The Playground after Act 8 with staging-01.
  - **Fixes:**
    - The catalog opens the Playground once Act 3 is done. It had been waiting for the chapter's end since Act 4 existed.
    - A saved clock is kept up to a month after the course's start, not a week: Acts 7 and 8 are 7 to 9 days in.
  - **Tests:** 1328 in total.
- **Decisions (and why):**
  - **The meter's size is the one `df -h` gives** ("20 GB", binary), and its parts are the ones `docker system df` and Lucía give (decimal). Each number is the one the user reads in the tool that shows it.
  - **Logs are a badge on each box, not a second meter:** the Act 3 memory meter already lives inside the boxes.
  - **"sistema" appears together with the first measured log:** before that, the unexplained part is the log plus the system, which is the act's first puzzle.
- **Pending:**
  - A full play in the browser of Acts 4–8 with the three profiles (the first item of the polish pass).
  - The content's script gaps (`// script gap:` in `acts/act8.ts` and `world/act8.ts`): the size figures the simulator computes differ from the script's, `builder prune` without `-a`, and MySQL's "Disk is full" line.
  - Captures that need a real Ubuntu host (C6-14, C8-01, C8-04, C8-05, C8-09, C8-10, C8-14).
  - From earlier blocks: the writable-layer slab, the tag move animation, `network connect`/`disconnect` and `compose up --build`.

## Polish — Map cards, the server's short name, `--help` (2026-12-10)

- **Done:**
  - **Map:** the comparison cards ("envelopes") are removed from the engine model, the content (`mapEnvelope.ts`, Act 5's version card, Act 8's logging cards) and the UI. `MapProgress` moved to `mapProgress.ts`. The desktop no longer reads `.env` and `compose.yaml` for the Map.
  - **Browser:** `prod-01` resolves like `prod-01.lumen.example` (the notebook's `/etc/resolv.conf` has `search lumen.example`); the Host header is the name as typed.
  - **Simulator:** `help.ts` renders each command's `--help` in Cobra's format with the real texts, only the working options and a "trimmed" note; groups (`compose`, `network`, `volume`, `system`) list their working subcommands. `parseOrFail`, `run` and `exec` use it.
  - **Tests:** 1337 in total (new `help.test.ts`; Map tests without cards).
- **Decisions (and why):** the help stays in English because Docker prints it so; the Spanish note says it is trimmed. Option texts come from docs.docker.com/reference/cli; value types (`list`, `bytes`, `string`) from pflag, as the CLI shows them.

## Polish — system shortcuts and fullscreen (2026-12-09)

- A page never gets the keys the operating system takes (`Ctrl+Alt+T` on desktops that bind it, `Alt+Tab`). The panel gets a **fullscreen button**: it enters fullscreen and calls the Keyboard Lock API (`navigator.keyboard.lock()`), so those keys reach the simulated computer. Chromium only; holding Esc leaves, and leaving fullscreen releases the lock. In Firefox and Safari the button only does fullscreen, and its tooltip says so.
- `newWindowShortcut` accepts several shortcuts. The Terminal also opens with **`Alt+T`**, for when the system takes `Ctrl+Alt+T`. The launcher's tooltip lists both.
- The future `Alt+Tab` window switcher will rely on the same lock; outside fullscreen it will need an alternative too.

## B12 — Memory without a ceiling (Act 9) (2026-12-11)

- **Done:**
  - **Simulator:**
    - A per-host memory model (`hostmem.ts`). `free` follows procps-ng 4.0.4's columns.
    - The server-wide OOM picks its victim by badness, with the thrash effects before it. It lands at the script's 14:52:31.418233, and the restart waits C9-04's latency on kernel hosts.
    - An append-only kernel log (`kernel.ts`). It covers the three OOM templates printed whole, veth and scope lines, and `dmesg [-T]`, `journalctl` (with `-k`, the filters and the non-root text) and `kern.log`.
    - `docker update --memory` below usage kills at once.
    - `stats --format`; honest "todavía no está disponible" tools; reboot and shutdown never run.
    - `composePlan` (for guard 8).
    - Compose's pull failure (C9-15) happens before any container is touched.
    - `at` on the `memory.*`, `kernel.read` and `container.oom` events.
    - The recos cache commits and SIGTERM handler, the API v2.2's cart and its query timeout line (also in Act 8, P9-10).
  - **Content:** `acts/act9.ts`.
    - M9.1–M9.4 and the challenge. The challenge and M9.4's close happen in the team channel.
    - Guards 1–8; guard 8 is computed from the Compose plan.
    - The Manual entries, the Wiki's W16–W17, and the ninth act wired append-only (old saves load). 55 scenario tests.
  - **Desktop:**
    - The Map's memory (`map9.ts`): the gauge from the user's `free`/`stats`, never live (D179).
    - Bars with a ghost tick and a change chip, and red only on growth over 30 s.
    - The 14:52 replay with its "▶" chip, local bursts, and the ceilings line.
    - `MapFrame.gauges[]`, so the memory gauge sits above the disk meter (P9-1).
    - The Playground after Act 9 (`world/playground9.ts`, Thursday 16:30).
  - **Tests:** 1472 in total.
- **Decisions (and why):**
  - **The script took the model's page counts:** they followed from its own MiB figures, so the script's numbers were adjusted to them.
  - **The thrash factor grows with the pressure, from ×20 to ×200:** a fixed ×20 cannot reach the script's `2841ms` example.
  - **The kernel release is prod-01's banner's, `6.8.0-49-generic`:** it must agree with what Acts 1–8 already print.
  - **Lucía's jump line only changes its opening:** "Nadie tocó prod" is evidence.
  - **The team channel appears with its first message,** like a person's conversation. Chat days count back from the current act, so a jump to an act shows "Hoy".
- **Pending:**
  - A real playtest of Act 9 with the three profiles.
  - The content's `// script gap:` notes in `acts/act9.ts`: the challenge's per-question hints have no place in the engine, the challenge's "grows" option has only a wrong reply, and the last login times are assumed.
  - The full-text Compose progress view of the pull failure in a terminal (`TODO(reference)`).
  - Sub-millisecond digits of the 14:52 stamps.

## Polish — Uri's feedback on Act 5 and Charla (2026-12-13)

- **Done:**
  - **Charla:** two channels (D196). «Tickets», with everyone, where Caro reports, asks and is answered in plain words. «Devs», D195's channel renamed (same id, so saves keep their lines). A conversation on screen counts as read: Charla focused, or beside the Terminal and not mostly covered (`onScreenApps`). Reading further up keeps the place, with a «mensajes nuevos» notice.
  - **Terminal:** each shell has its own arrow-key history. A shell inside a container starts empty and its lines are gone when it ends. The notebook and a server's login shell keep theirs (`historyScope`, `LineEditor.scope`).
  - **M5.3:** a `docker exec` into a container counts as a look inside its image, as a single command or an interactive shell. Lucía's line no longer reads as a correction.
  - **Act 5:** «Uh. Es la v2. Ya lo estamos resolviendo.», in «Tickets».
  - **Catalog:** one act at a time, with a preview, its topics and commands.
- **Decisions (and why):** an `exec` is the natural way to look inside the image that is running, so it must count. A support channel is how real teams take incidents from non-technical people.

## Polish — reading `docker history` in M5.3 (2026-12-13)

- **Done:** a `COPY --from` of installed modules now weighs what the install did (the v2's `COPY /app/node_modules` was 205kB, the size of the stand-in files; now 41.2MB, as the v1's `npm install`). Files keep the bytes they stand for (`ImageFs.weight`). In M5.3, a minute after the versions with no `docker history` of the v1, Lucía explains how to read CREATED; the right answer and the Manual say it too (an older layer than the image came from the cache; in multi-stage, the clue is the `COPY` of `node_modules`).
- **Why:** Uri, in a side question, could not see in `docker history` why the versions differ, and the sizes looked wrong.

## Polish — M5.3: the trigger and the cause (2026-12-13)

- **Done:** after the right answer to «¿Y por qué la v1 tiene la 2.3.1…?», Lucía separates the trigger (the multi-stage Dockerfile broke the cache) from the cause (installing without a lockfile). Question 2's Node-version distractor is now «Volver al Dockerfile de una sola etapa», answered with that idea. The Manual has a «Disparador y causa» paragraph.
- **Why:** Uri, in a side question, understood it best told that way and wanted the mission to teach it so.

## Polish — M5.3: teach the lockfile before asking for it (2026-12-13)

- **Done:** after question 1, Nico explains what `package-lock.json` is, that `npm install` uses it when it finds it and resolves fresh when it does not, and what `npm ci` does. Question 2 and its disabled text point at the evidence: whether Nico's Dockerfile copies the lockfile before `npm install`. Simulator: `npm install` now installs the lockfile's versions when the lockfile is in the image, as npm does (it used to ignore it).
- **Why:** Uri, in a side question: the right answer needed concepts the mission never introduced, and the gate's evidence did not lead to it.

## Polish — the monorepo and its tags (2026-12-13)

- **Done:** M4.1's opening says Lumen's repo is a monorepo (`api/` and `web/`), and that each image carries the commit it was built from, so the web keeps its own. The Manual entry «Tags: el commit y `latest`» gets a «Un monorepo, un commit por imagen» paragraph, with the cost (a rebuilt web gets a new commit with the same front) and per-part versioning as the alternative.
- **Why:** Uri asked why the API and the web share a commit and why the web then has a different one; the script decided it (the monorepo) but the game never said it.

## Polish — the home redesign (2026-12-14)

- **Done:** the catalog follows Uri's design canvas. Courses are cards in a grid; picking one moves them to a column (FLIP, staggered; a fade only with reduced motion) and slides in its panel: the company and role, where the user is («Estás en Acto N», a bar, «Seguir en el Acto N» or «Empezar»), the Playground only when it is open, and the syllabus with one act open at a time (summary, topics, commands, what it assumes). Another act than the current one asks before restarting the progress. ✕ or Escape closes it. Phones get a full-screen «Tu primer día arranca en una computadora» with the link to copy; a computer window under 1024 px, «Agrandá la ventana» (`ScreenGate`, the app behind stays mounted and inert).
- **Decisions (and why):** the act data comes from the script's previews, not the canvas's placeholder acts. Progress says «Acto N de 9», not «N completados»: a jump does not mean the acts before were played. A narrow computer window gets its own message, since the phone's («abrilo desde tu compu») would not make sense there.

## Polish — M6.2: nobody talks as if you had looked (2026-12-14)

- **Done:** Lucía's «Vacía 😬» comes only when the user listed `/srv/backups` on prod-01. Without a look, at 90 s she reminds the command without saying what is there, and at three minutes she looks herself («Me fijé yo: `/srv/backups` está vacía 😬…»), followed by the same `mysqldump` lines.
- **Why:** Uri's playtest: the 90 s fallback said «Vacía» as if he had looked.
- **Then (same day):** Uri preferred that Lucía never look for the user: she stays quiet until the folder is listed, with no timed line. Her trigger line now says the folder is on prod-01, not staging, and how to get there.

## Polish — M6.2: teaching the dump, and a question asked again (2026-12-14)

- **Done:** M6.2's question opens as soon as it is asked: it is about why, and what the user saw answers it; the mission still waits for the backup. Lucía explains the dump in three lines: MySQL's part comes ready, and the Docker part (`exec`, `>`, `sh -c` with single quotes) is explained piece by piece. Each failed dump gets its own cause: a typed password (right or wrong; Lucía had warned), `sh -c` without quotes, `-p` with a space, the variable without `sh -c`. The generic «Pesa 0 bytes» line is only for the rest.
- **Engine:** a gated question asked again when its gate opens, if other lines came after it in its conversation (every chapter).
- **Why:** Uri's playtest: the question was blocked though it was theory; a wrong typed password got no word and the empty-file line blamed the missing `sh -c`; the explanation needed a web search; the options ended up far from their question.

## Polish — M6.3: the restore test in four steps (2026-12-14)

- **Done:** Lucía's trigger lays out four numbered steps (start it, wait for it, load the backup, count), with the MySQL parts given and the Docker parts explained, as in M6.2. The guide text says what the cleanup removes. Two new reactions: a query on the test MySQL before loading the backup («Todavía está vacía…»), and a `-e` query without quotes.
- **Why:** Uri's playtest: he queried the test MySQL before loading it and got `Unknown database 'lumen'`, fumbled the quotes of `-e`, and «limpiá» did not say what to remove. The interactive `mysql>` client stays out (D137); Uri suggested a MySQL course someday for that.

## Polish — the logs show only what is already written (2026-12-14)

- **Done:** every log reader (`docker logs`, `-f`, `docker run` attached, `docker compose logs` and `up`) shows a container's lines only up to now: MySQL's init, laid out ahead with each line's time, appears as its time comes. The file is read in order, so a start's lines a few ms ahead stay visible once a request logged now follows them. The Act 6 challenge's «MySQL todavía está arrancando» line now points at `docker logs` and the last `ready for connections`. An act-wide Act 6 line for root's password with the user `lumen`.
- **Why:** Uri's playtest (found in a peer session): on staging after Nico's wipe, `docker logs lumen-db` printed the final «ready for connections» while the restore still got `ERROR 2002`.

## Polish — Act 6 challenge: Caro's question opens on any honest count (2026-12-14)

- **Done:** Caro's question is asked and opens with at least her 12 orders on staging (a purchase in staging's store after the restore makes 13), and a count typed inside an `exec -it` session counts (the `shell.line` event now names the container of the session). It gets a disabled text that says what is expected.
- **Why:** Uri's playtest (found in a peer session): his count gave 13 and the question stayed locked with no word. Not done: `SELECT *` (the simulator answers only counts and `SHOW`, D137), and the store has no orders page to look at.

## Polish — home: cards keep their width, acts slide, «simulación» (2026-12-14)

- **Done:** the cards' FLIP moves only their place: each takes its column's width at once, so none spills over the panel while it moves, and they pass over the panel as it comes in. An act's details grow and shrink when opened and closed (Web Animations; at once with reduced motion). Every «curso/cursos» the user sees is now «simulación/simulaciones», as on the phone screen.
- **Why:** Uri's review: for half a second after the cards lined up, their width jumped and they crossed into the panel; the act accordion opened with no transition.

## Polish — home: everything moves together (2026-12-14)

- **Done:** the texts a compact card leaves out (topic and premise) fold away with the move (height, opacity, the gap they took) instead of vanishing, and the card's height follows. The cards move together, with no stagger, and the panel comes in with them. Reduced motion: no transitions.
- **Why:** Uri's review: the texts disappeared at once and the cards moved one after another, so it felt stepped.

## Polish — no jump introductions (2026-12-14)

- **Done:** Caro and Nico no longer introduce themselves («¡Hola! Soy Caro, de Soporte.», «¡Hola! Soy Nico, del equipo de la API 👋») when the user jumps into Acts 5, 7, 8 or 9: they did in Acts 2 and 4. Act 5's separate `caro-intro` line is gone. Lucía's jump openings («¡Buenas!…») stay. Act 6 goes with its iteration-11 branch. Script updated (amends D151).
- **Why:** Uri's decision: Charla starts empty after a jump, so they introduced themselves on every run of those acts.

## Iteration 11 implemented — Act 6 one thing at a time (2026-12-14)

- **Done:** script v0.12 in code.
  - **M6.1:** Lucía answers Caro in «Tickets» and asks in «Devs» why the orders were deleted. The user reports what MySQL's logs show (question 1, gated on an init line). Then volumes and `CreatedAt` (question 2), then `down -v` and Nico, with no introduction. Then the seed's bind mount, explained on the `.Mounts` the user looks at. The guide text and hints go by stage.
  - **M6.2:** line 3 depends on the state (empty, failed dump, a valid dump already, the staging folder). There is a reaction per quoting mistake: double quotes, single quotes without `sh -c`, no `sh -c`, a `>` inside the quotes to a missing folder, a dump into the volume.
  - **Hints:** without `exec` (D207).
  - **Challenge:** Caro replies in her own terms; Lucía corrects in «Devs».
  - **Engine:** `Mission.goal` can be a function of the context (`goalOf`).
  - **Simulator:**
    - `sh -c '<one line>'` on a bash `/bin/sh` (and host `bash -c`) prefixes the shell's redirection errors with `line 1:` (⚠️ C6-18).
    - `volumeFiles` / `volumeFilesOf` list what processes wrote into a volume.
  - **Map:** the «arrancó de cero» chip, the compose-revealed mount, the «se va con el volumen» chip for a dump in the volume.
  - Caro no longer introduces herself after a jump into Act 6.
- **Checked:** 1528 tests and 3 e2e green. M6.1 walked end to end in the browser from an Act 6 save, through the start of M6.2.
- **Pending:**
  - The Map's «capa de escritura» slab the script shows from M6.2's line 8 does not exist in the map code; it needs new map UI.
  - The M6.1 hint level is per mission, so hints taken in one stage carry over into the next.
  - C6-18: capture the bash wording.

## Polish — Act 7 from Uri's playtest (2026-12-14)

- **Done:**
  - **M7.1, one thing at a time:** Caro's product-page line and Lucía's «volvé a `d2f6b18`» wait until the «Volvió» question is answered. Before, they came in while it was open and hid its options.
  - **A gate that closed again:** a past orders count was compared with the base as it is now. The store keeps taking orders, so Caro's question closed and was asked again. A past output now counts when its query is about the orders table; only the latest output is checked against the base (`ordersCountAt`, also used by Act 6).
  - **D208, concrete doubts:**
    - M7.2: Lucía asks whether `recos` resolves from inside the API, naming `curl`/`wget`. Hints by stage.
    - M7.3: Lucía's message points at the stray's Compose labels. An image inspect no longer opens the question (the gate's fallback is gone), and gets its own line.
    - Challenge: the guide text and Lucía name checking the recommendations in the store.
  - `lumen-recos:dev` carries the labels Compose stamps on the images it builds (project, service, version).
- **Pending:** ⚠️ verify the exact image labels of Compose 5.8. `docker build --label` in the simulator would let the world build that image instead of labelling it by hand.

## Polish — Act 7, Caro's orders question (2026-12-15)

- **Done (D209):** Caro's «Me pregunta Ventas si con todo esto se perdió algún pedido» is asked after the rollback: after Lucía's `.env` line and Caro's «¡Ahora sí se ven los productos!», so it comes as what is left. Before, it came together with the product error. Its options are in Caro's terms (no `down`, no volume). The technical side is Lucía's, in «Devs», also after the correct answer.
- **Why:** Uri's playtest: two tasks at once hid that the orders check was still missing, and the answers to Caro were technical.

## Polish — a re-asked question only when buried; Act 7's challenge in «Devs» (2026-12-15)

- **Done:**
  - **Re-asking:** the engine asks a gated question again when its gate opens only if at least `REASK_AFTER` (3) lines came after it in its conversation. With fewer, it is still in view.
  - **Act 7's challenge** is a team conversation (D210): Lucía's and Nico's lines, Nico's question and the replies go to «Devs»; Caro's to «Tickets».
- **Why:** Uri's playtest. In M7.3, one reaction in between («Esa es la imagen…») made Lucía repeat «Recos lo levantó Nico…». In the challenge, Lucía answered a wrong reply to Nico's question in her private chat.

## Act 7 named network (D211) and Act 8's disk gap (D212)

- **Simulator:** `networks: default: name:` (network named as is, Compose's four labels, `Network <n> Creating/Created`); recreation follows Compose's `mustRecreate` (a running container on another network is recreated, an exited one with an unchanged hash is started on its old network); starting a container whose network was removed fails; `network rm` blocks only on running endpoints; another project declaring the same name joins it with Compose's warning; `--no-recreate`.
- **Act 7:** M7.3 adds `name: lumen` and the `networks:` block; Nico's question replies explain each wrong option; the challenge moves all of prod to `lumen` (plain `up -d`, the stopped `migrations` recreated, `lumen_default` removed), with the cut announced to Caro in «Tickets», reactions for the split, what is left behind, `--no-recreate` and Nico's own test; Caro's options in her terms. Acts 8 and 9 start on `lumen`.
- **Act 8:** M8.1 poses the gap (disk full, Docker's count small) as a doubt; the permission-denied hint also catches `du` relative paths; the disabled text no longer names a command. «Infra» gives `sudo` (was «Sistemas», which is the player's own area).
- **Pending:** the Map's dashed plug for an exited box and the dimmed old band need two flags on the Map contract's network frame; C7-17/C7-18 output wording still to capture.

## Iteration 12: practice over course (D213–D222)

- **Retro:** Acts 5–7 had drifted toward a course (longer lines, explanation before action, an Act 7 challenge that stated its steps). Acts 8 and 9 audited in depth.
- **Simulator:** Compose networks follow the v5.8.1 reconcile engine: a renamed network stops, moves and restarts the plan's containers (no recreation), removes the old network best-effort with Compose's warning, and later `up`s recreate containers left on another network, whatever their state. The world runs a fictional Compose 5.8.2 (5.8.1 plus the fix of upstream issue #14584, which kept reconnected containers without their service-name aliases).
- **Act 7:** M7.3 with two concepts; new M7.4 where the user moves prod to the network `lumen` and the why comes after; a recall-only challenge.
- **Acts 8 and 9:** no bursts (missions open on the next command or after 45 s), questions sent when answerable, everything in «Devs» (Caro in «Tickets», answered in Act 9), lines trimmed, nudges where a novice was stuck in silence, disabled texts that do not give the answer, Act 9's preview corrected, M9.4's validation fitted to the expected path.
- **Pending:** C7-17/C7-18 captures on Compose 5.8.x; a playtest of Acts 7–9 with someone new; per-question hints in the engine (the challenges' conceptual hints).

## Iteration 13: M7.4 on the real Compose 5.8.1 (D223)

- **Captures:** M7.4 run with the real Compose v5.8.1 CLI against an isolated Docker-in-Docker daemon (Engine 29.10.1), `reference/capture-act7-network.sh` and `reference/outputs/act7-net-01…84`. Renaming a running project's default network does not move it: with anything still attached the old network's removal fails (exit 1, prod stopped); without, the containers keep pointing at the removed network and fail to start; a second plain `up` starts them without their names. `up -d --force-recreate`, with the stray out first, is the clean path.
- **Simulator:** the fictional Compose 5.8.2 (D222) is gone; network mode kept apart from endpoints, the rename plan and its failure states, temporary names on a half-finished recreate, Compose's recreate criterion (not connected to the file's network), fixed orders for the tool's races (`compose-races.ts`), and no name resolution from a container moved without its names.
- **Act 7, M7.4:** stray out and `--force-recreate`; a plain `up` is a real trap with one doubt per failure state (removal failed, start failed, up without names, half-recreated, created not started, temporary name); path-dependent closings. The Act 8 and 9 world chain does the canonical move.
- **Pending:** the C7-19 captures (nginx's 502 line, TTY forms, the API's `ENOTFOUND` line); a playtest of the trap paths with someone new (Act 7 is 26–29.5 min on them).

## Iteration 14: Act 8 back to practice (D224–D233)

- **Uri's playtest (2026-12-16):** `cd /var/lib` + `sudo du` did not count; numbers Lucía said disagreed with `docker system df`; M8.3's chat order; an in-use `rmi` gave Docker's own error with no explanation; the cleanup waited for a re-listing; the challenge arrived in one burst and never said what was left.
- **Script v0.15:** M8.1 in stages (measure the disk, `system df` and what it does not count, `du -a`, tie the ID with `docker ps`), each step skipped when already done; M8.2's rotation line rewritten and M8.3 right after its closing; M8.3 as rule → proposal → Nico's prune and its question → the task; Docker's in-use refusal runs with Lucía's line; the challenge one thing at a time with a "te falta" nudge. Two review rounds (teaching, technical); numbers aligned with the simulator (D233).
- **Simulator:** `du`/`ls -l` measures by resolved path (`disk.log-measured` with `seen: folder | log`); `system df`, image sizes and prune totals follow Engine 29.10.1's containerd store (the untagged rebuilds reclaim `15.42kB`); `rmi` on the containerd store with the `image.remove-refused` event.
- **Content:** Act 8 rewritten; engine gains `Question.asking` and `Mission.hintStage`. Browser: M8.1's staged opening on Uri's exact path.
- **Pending:** captures C8-18…C8-20 (a container folder's files, `rmi` by ID of an image in use, `system df` and bind mounts); `mysql`/`redis` image sizes disagree with the captures across acts; W5's wiki line on `latest`.

## Iteration 18: the user edits and deploys, fewer questions (D250–D259)

- **Script v0.19:** the user writes the tags, the memory limits, `name:`, the network block, the recos service, the `logging` blocks and the debug removal; Lucía keeps only Act 2's secrets, and says so. 79 questions become 26. Teaching and technical reviews before folding it into every mission.
- **Simulator:** 40 edits of a `compose.yaml` answer what the real Compose v5.8.1 answers (`reference/capture-compose-errors.sh`, `edit-*.txt`); limits under 6 MB refused; dependency cycles; per-service pull lines; `sudo nano`.
- **Content:** `acts/edits.ts` holds the shared readings of the user's files, the save reactions and the evidence guard (an `up` that would destroy the evidence does not run). Engine: `Reaction.since`, `Guard.saying`, `Question.skip` withdraws an asked question.
- **Browser:** M3.4 to the emails step (a limit without unit, then a good one), M7.4's misplaced block, M5.1's edit and deploy start, and an edit surviving a reload.
- **Pending:** a playtest of the whole; Acts 7 and 9 estimated at 28 min (cap 25); how `up` prints a refused limit and two services sharing a missing image; a session restored without its saved server loses the user's edits.

## Iteration 19: in Act 1 the user reports the data (D260)

- **Script v0.20 and content:** M1.1, M1.4, M1.6, M1.7 and the challenge ask for the datum once it was on screen; Lucía comments on it after the answer. Five questions back, 31 in all.
- **Pending:** a playtest of Act 1's length with the five questions.

## Iteration 20: mistakes that can be undone run (D261)

- **Script v0.21 and content:** `acts/outage.ts` holds what happens when the user takes the store down (an attached `up` cut with Ctrl+C, or a `stop` of the web or the API) in Acts 2 to 9. Act 2's close mentions the `restart` trap only to who fell in it. M3.4 no longer explains `nano`.
- **Simulator:** an attached `up` prints and stops what the real one does (`up-attached-*.txt`): with a service named, only that one. An act's closing may depend on what happened.
- **Pending:** the `d` (detach) key of an attached `up`.

## Fix — A session that comes back without its server (2026-12-29)

- **Found:** pending since iteration 18. Reproduced in the browser: without the saved server the act went on over its first snapshot, with no notice; and with the course open in two tabs, the last one to save erased the other's work. Storage space is not the likely cause: a server takes 0.3 to 1 MB.
- **Done:** the server is saved together with every change of the progress; a missing server is told, with "Reiniciar el acto"; one tab per course (technical design, 3.4). `e2e/session.spec.ts` covers the three, and the plain reload.
- **Tested by three agents** (one breaking it, one playing Acts 2 and 5, one reading the code). Fixed after them: a double click on "Seguir en esta" took the course back later; with three tabs one could stay waiting; a server lost in an act's first mission was not told; with no room left, an older server passed as good; a complete act jumped to the next one when another tab took it; a jump kept the old staging-01; a browser that denies locks showed a blank screen.
- **Not covered:** jumping to another act from the catalog of a second tab, while the first one plays, may keep the first one's progress. "Seguir igual" after restarting an act may apply effects from before the restart. A saved progress that is not valid starts the course over without saying why, or shows a blank page.

## Shell — A second course can have its own desktop (2026-12-29)

- **Done:** each course's desktop loads on its own when it is opened; `CourseSession` and `useCourseStory` hold what is the same in every course, and `DockerDesktop` keeps its terminal, browser, servers and map; the wording that assumed a terminal comes from the course. No change in Docker's texts or saved progress.
- **Technical decisions (and why):**
  - **The acts' titles and previews are apart from the acts** (`actCards.ts`), in the catalog's own chunk: loading every chapter in the background to show them would have brought its simulator too.
  - **The story returns props, not apps:** each desktop renders `Chat` and `Guide` itself, so what only it has (a map, a Playground, what a link opens) needs no option in the hook.
- **Changes the user may notice:** Docker's desktop loads when the course is opened, not while looking at the catalog, so "Encendiendo la notebook…" may show for a moment. If it cannot load, a notice offers to reload the page.
- **Found on the way:** in the catalog, a click right after opening a course could land on a card still moving over the panel. The moving cards no longer take the pointer.

## Analytics of the courses (2026-12-30)

- **Before:** only visits to the site, which has a single address.
- **Done:** `src/desktop/metrics/`, from the mission engine, so every course has it. What is sent and how to read it: [`analytics.md`](../architecture/analytics.md).
- **Decided by Uri:** Vercel's free plan for now. It has no custom events, so each step is sent as a visit to a page that does not exist.
- **Pending:** no path of a single person and one month of history, both limits of the plan.
