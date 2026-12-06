# Chapter 1 — Docker: "Primer día en Lumen"

> Chapter script. **Version 0.9 — iteration 8 (Acts 4 and 5 executable detail)** (see the [iteration log](iterations.md)).
> Follows the [chapter template](../../docs/content/chapter-template.md) and the [teaching principles](../../docs/content/teaching-principles.md).
> MVP = Acts 1 to 3. Acts 4 and 5 are written in executable detail (sections 5 and 6); Acts 6 to 8 are sketched for the following deliveries (section 8).
> Basis: [research](research.md) + real production experience as reinforcement.
> The prose is in English. What the user sees (chat messages, UI, Wiki) is quoted in Spanish, as it appears on the website.

---

## 0. Premise

**Course card:** company **Lumen** (online store) · role **dev on the Platform team** · moment **first day** · topic **Containers and orchestration**.

You join **Lumen**, a fictional online store, as a dev. Your tech lead, **Lucía**, gives you access to the production server `prod-01`. Nobody will ask you to build anything on your first day: first you have to **understand what is there**, and then **put out the fires** that show up.

The chapter teaches Docker **in the order a dev lives it when joining a system that already exists**:

> operate → diagnose → intervene → _(later)_ build and deploy → take care of the data → tidy up → maintain

### Structure: one story, acts as checkpoints

**Decision:** the Docker section is **one continuous story** (the same company, the same server and the same characters) split into **separately playable acts**. They are not independent sub-chapters, nor a single long session.

| Option                                    | For                                                                                | Against                                                                                             |
| ----------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| A single session with every problem       | Maximum immersion; the state carries over                                          | 2 to 3 hours without breaks, impossible to resume, an early mistake taints everything, hard to test |
| Independent sub-chapters                  | Short, easy to resume                                                              | The story and the feeling of "my server" are lost                                                   |
| **Continuous story + checkpoint acts** ✅ | Immersion, 15 to 25 minute sessions, resumable, testable and deliverable per block | Each act needs its own initial state                                                                |

How it works:

- **Each act starts from a defined initial state** (a snapshot), even if the user left the server different in the previous act. The jump is justified in the story: _"Al día siguiente…"_, _"Esa noche…"_.
- **Within an act**, the state is continuous: what the user does has consequences.
- **Acts unlock in order**, but someone who already knows can **jump to an act** (with a notice of which concepts it assumes).
- **The act can be restarted** at any time.
- It starts with a 2-minute **Prologue** to learn how to use the interface and ends with the **Playground**.
- Each act ends with an **unguided challenge** (active recall).

### Lumen's system (initial state)

Started with Docker Compose from `/srv/lumen` (project `lumen`). Services have an explicit `container_name`, a common practice on real servers that also simplifies the names:

| Service      | Container          | Image               | What it does                                           | Ports           | Notes                                                            |
| ------------ | ------------------ | ------------------- | ------------------------------------------------------ | --------------- | ---------------------------------------------------------------- |
| `web`        | `lumen-web`        | `lumen-web:4f2a91c` | nginx serving the front end (Vue) and proxying the API | `80:80`         | `restart: unless-stopped`; no healthcheck                        |
| `api`        | `lumen-api`        | `lumen-api:4f2a91c` | Backend (NestJS)                                       | internal `3000` | `restart: unless-stopped`; healthcheck `/health` (the only one)  |
| `worker`     | `lumen-worker`     | `lumen-api:4f2a91c` | Processes queues: emails and invoices                  | —               | `restart: unless-stopped`; no healthcheck; `mem_limit: 256m`     |
| `redis`      | `lumen-redis`      | `redis:7.2`         | Queues                                                 | —               | `restart: unless-stopped`; no healthcheck                        |
| `db`         | `lumen-db`         | `mysql:8.0`         | Database                                               | —               | `restart: unless-stopped`; no healthcheck; volume `lumen_dbdata` |
| `migrations` | `lumen-migrations` | `lumen-api:4f2a91c` | Runs migrations and exits                              | —               | `restart: "no"`; no healthcheck; `Exited (0)`: normal            |

- Network: `lumen_default`, created implicitly by Compose. Seeded for the Act 7 incident.
- Files: `/srv/lumen/compose.yaml` and `/srv/lumen/.env`.
- Local images: `lumen-api` and `lumen-web` with the tags `4f2a91c` (current) and `latest` (same ID), plus `9c1d2e0` (the previous version, not in use). Seeded for the Act 5 rollback and the Act 8 cleanup.
- API variables: `DB_HOST=db` (the **service** name), `REDIS_HOST=redis`.
- **How the variables arrive:** each service declares in `environment:` only the ones it uses, interpolated from `.env` (`PAYMENT_API_KEY: ${PAYMENT_API_KEY}` in `api`, `SMTP_PASSWORD: ${SMTP_PASSWORD}` in `worker`). So when a variable changes in `.env`, `docker compose up -d` recreates **only** the services that use it. This behavior is real and is the basis of Acts 2 and 4. If the services shared an `env_file`, all of them would be recreated; that is left as a note in the Manual.

#### World details for Act 1 (what the simulator shows)

Decided in iteration 3 so the simulator does not invent them. IDs, digests and exact byte sizes are implementation data: the code picks them, deterministic and consistent between commands.

- **Time.** The server and the notebook use the same time zone, UTC, so `ls -l`, `docker logs -t`, `inspect` and the panel clock agree. Act 1 starts on **Monday at 09:40**, in early December. The clock then advances with real time (1 simulated second = 1 real second).
- **Last deploy:** the previous Friday at 18:20, when `4f2a91c` was deployed with `docker compose up -d`. So `web`, `api` and `worker` show `Up 2 days`; `migrations` shows `Exited (0) 2 days ago`, a few seconds after starting. `redis` and `db` were not recreated by that deploy and show `Up 3 weeks`. `compose.yaml` has the deploy's date; `.env` is older.
- **Restart policies and healthchecks** (what `inspect` shows, consistent with the table): `unless-stopped` for `web`, `api`, `worker`, `redis` and `db`; `no` for `migrations`. Only `api` has a healthcheck: `curl -f http://localhost:3000/health`, interval 30s, timeout 5s, retries 3, so only `lumen-api` shows `(healthy)` in STATUS and has `State.Health`. `RestartCount` is 0 for every container.
- **Ports in `docker ps`:** `lumen-web` shows `0.0.0.0:80->80/tcp, [::]:80->80/tcp` (published on IPv4 and IPv6); `lumen-api` and `lumen-worker` show `3000/tcp` (declared by the image, not published); `lumen-redis` shows `6379/tcp` and `lumen-db` `3306/tcp, 33060/tcp`, as their official images declare.
- **Users and permissions.** On `prod-01`, `dev` is in the `docker` group, so `docker` works without `sudo` (and no `permission denied ... docker.sock`). On the notebook there is no Docker and no `command-not-found` package: any `docker …` prints `bash: docker: command not found` (the real interactive bash text). On `prod-01`, unknown shell commands keep the simulator's unprefixed format (`<command>: command not found`).
- **Images:** `lumen-api` and `lumen-web` were built on prod-01 itself, from a clone of Lumen's monorepo, the day of each deploy (Lumen has no registry; Act 4 makes this explicit); `9c1d2e0` is about two weeks older. Sizes are plausible for each base: an API on Node about 200–250 MB, nginx with the front end about 50 MB, `redis:7.2` and `mysql:8.0` as on Docker Hub.
- **Logs** (`docker logs` shows only what the process wrote since its container started):
  - `api`: a short NestJS start-up (modules loaded, connected to `db` and `redis`, `Nest application successfully started`, listening on 3000), then one line per HTTP request: method, path, status and time. Healthchecks do not log. NestJS 10 colors its lines with ANSI codes unless `NO_COLOR` is set (TTY or not), so `docker logs` shows them in color: green for LOG, yellow for WARN, red for ERROR, the context in yellow. nginx, redis and mysql log without color.
  - `web`: nginx's start-up notices and access log lines for each request from the store.
  - `worker`: start-up, then every few minutes a line about processed emails and invoices.
  - `migrations`: the migrations it ran (all already applied: `No pending migrations`) and its exit.
  - `redis` and `db`: their usual start-up lines.
  - Logs carry no personal data: orders and customers appear only as numeric IDs.
- **Inside the containers** (`docker exec`):
  - `lumen-api`, `lumen-worker` and `lumen-migrations` (same image): Alpine with Node, working directory `/app`, user `node`. The image includes `curl` because the healthcheck uses it. An interactive `sh` shows the BusyBox prompt `/app $` (`/app #` with `-u 0`).
  - `lumen-web`: Alpine with nginx, working directory `/`, user `root`.
  - The environment each container sees is the one in `compose.yaml` interpolated from `.env`, plus what the image defines (`PATH`, `NODE_ENV=production`, `HOSTNAME` = the short container ID).
  - The container filesystem only has what the missions need (`/app/package.json`, `/app/dist/`, `/etc/os-release`…). Anything else is answered honestly by the simulator.
- **`docker exec` without `-it`** runs the command and returns its output; `docker exec lumen-api sh` without `-it` returns immediately with no output, as in real Docker.
- **The store's requests:** B3 ships a minimal store in the Browser connected to the simulated API, so browsing `https://lumen.example` logs lines in `lumen-web` (nginx access log) and `lumen-api` (one line per API request). A `curl` from inside a container also produces the matching log lines (any path except `/health`, which does not log).

### Prologue — "Tu escritorio" _(3 to 4 minutes)_

- **Login:** the user picks Docker in the Primer Día catalog (outside the story) and Lumen's notebook lock screen turns on, with the time, the date and the user `dev`. It asks for no password. Everything that happens on its own (Lucía's messages) only starts after logging in. "Cerrar sesión" goes back to the catalog.
- **Calm arrival:** the desktop starts with no open windows, like a freshly turned-on notebook. The user can look at the desktop and open whatever they want.
- A few seconds later, Lucía's first message arrives in Charla, the company chat, with an on-screen **notification** and an **unread badge** on the Charla icon in the panel:
  - _"¡Hola! Soy Lucía, la tech lead del equipo. ¡Qué bueno tenerte en Lumen!"_
- When the user opens Charla, Lucía shows as **escribiendo…** and sends two more messages:
  - _"Ya tenés acceso a prod-01, nuestro servidor de producción. Entrás por SSH desde la Terminal: `ssh prod-01`."_
  - _"Antes de tocar nada, leé la página de onboarding de nuestra Wiki. Es cortita: https://wiki.lumen.example/plataforma/onboarding"_
- **The link opens the Wiki in the Browser**, as in a real chat. The Wiki is also in the Browser's bookmarks, so the user knows where to find it later.
- **Onboarding Wiki** ([content](lumen-wiki.md)): the internal documentation you would find on your first day. It explains what Lumen is, how it is built, where it runs, the conventions, the golden rules and a basic runbook.
- **Connecting to the server** (decided in iteration 4): the Terminal opens on **the notebook** (`dev@lumen-nb:~$`), not on the server. The notebook has no Docker: there, `docker ps` answers `bash: docker: command not found`. IT left `~/.ssh/config` ready (alias `prod-01` → `prod-01.lumen.example`, user `dev`, key `~/.ssh/id_ed25519`) and the server's key in `known_hosts`, so `ssh prod-01` connects with no password and no fingerprint question. On connecting, Ubuntu's short welcome and the last login are shown, and the prompt changes to `dev@prod-01:~$`. `exit`, `logout` or `Ctrl+D` close the connection (`Connection to prod-01.lumen.example closed.`) and go back to the notebook. `ssh prod-01 <command>` runs one command on the server and comes back. **Every new Terminal window** (`Ctrl+Alt+T` or the panel icon) opens on the notebook again, as on a real desktop: each one needs its own `ssh prod-01`. Lesson: **your machine is not the server**; what you see depends on where the command runs, and the prompt tells you where you are.
- The desktop tour is the **"Primeros pasos" checklist** (see the executable detail below): a short list in the Primer Día app, outside the story, that covers Charla, the Wiki in the Browser, the Terminal (`help`), `ssh prod-01` and the Manual. There are no modal tours or coach marks.
- The Manual offers the entry **"¿Qué es Docker y para qué sirve?"** from the start, optional for those who already know.
- **Validation:** read the Wiki (reached the end of the page), opened each app, ran `help` and connected to `prod-01` with `ssh`. Made concrete in the checklist below.

#### Prologue — executable detail

**Timeline after logging in**

1. **+1 s:** a Primer Día notification (outside the story, Primer Día's visual style): _"Primeros pasos: cinco cositas para conocer tu escritorio. Las tenés en Primer Día."_ Clicking it opens Primer Día on the checklist. The Primer Día panel icon shows the progress (`0/5`).
2. **+4 s:** Lucía's first message (above), with notification and unread badge.
3. **On opening Charla:** _escribiendo…_ and the two messages about `ssh prod-01` and the Wiki link.

Pacing rule for every Lucía line in the chapter: _escribiendo…_ lasts about 1 s plus 30 ms per character, capped at 3 s; the lines of one block arrive one after another.

**"Primeros pasos" checklist** (Primer Día, outside the story; any order; clicking an item makes the matching panel icon pulse for 3 s, which is the whole "tour"):

| #   | Item (Spanish, as shown)                                        | Done when                                                                                     |
| --- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1   | _"Leé los mensajes de Lucía en Charla"_                         | Charla was opened and Lucía's three Prologue messages were delivered                          |
| 2   | _"Leé la página de onboarding de la wiki hasta el final"_       | The Wiki page was scrolled to its last section ("Lo que todavía no tenemos") in the Browser   |
| 3   | _"Abrí la Terminal y escribí `help`"_                           | `help` ran in any Terminal (notebook or server)                                               |
| 4   | _"Conectate al servidor con `ssh prod-01`"_                     | An SSH connection to `prod-01` succeeded (interactive, or a one-shot `ssh prod-01 <command>`) |
| 5   | _"Abrí el Manual: ahí está «¿Qué es Docker y para qué sirve?»"_ | The Manual tab of Primer Día was opened (reading the entry is optional)                       |

Opening the Browser is covered by item 2 and opening Primer Día by item 5, so "opened each app" is fully checked. When all five are ticked, Primer Día shows _"¡Listo! Ya conocés tu escritorio."_ and the checklist gives way to the act progress.

**Completion and lead into M1.1**

- **+2 s after the fifth tick**, Lucía: _"¿Cómo vas? ¿Pudiste entrar a prod-01?"_ with a single quick reply: **"Sí, ya entré"**. It is not a question to validate: it lets the user decide when Act 1 starts, as in a real chat.
- When the user answers, M1.1 starts with its trigger (below).

**Hints ("Pedir ayuda", Primer Día).** The Prologue's goal is finishing "Primeros pasos", so the hints are about the checklist; the connection gets the command level because it is where people get stuck:

1. _"Lo que falta está en «Primeros pasos», en Primer Día. Si no sabés dónde está algo, hacé clic en el ítem: se ilumina la app que tenés que abrir."_
2. _"El paso que más cuesta es el del servidor: en la Terminal escribí `ssh prod-01`. Lucía te lo pasó en Charla, y también está en la wiki, en «Dónde corre»."_
3. _"Tu Terminal arranca en tu notebook, y Docker está en prod-01. `ssh prod-01` te conecta sin contraseña porque tu clave ya está en la notebook: vas a ver la bienvenida de Ubuntu y el prompt cambia de `dev@lumen-nb:~$` a `dev@prod-01:~$`. Ahora estás en el servidor. El resto de los ítems está en la lista de «Primeros pasos»: hacé clic en cada uno para ver dónde está su app."_

**Reactions**

- **Docker on the notebook** (act-wide, see "Act 1 conventions"): the user runs any `docker …` command on `lumen-nb` and gets `bash: docker: command not found` (the notebook has no `command-not-found` package, see "World details"). Lucía: _"Ojo, esa terminal está en tu notebook 🙂 Docker está en prod-01: entrá primero con `ssh prod-01`."_

**Manual**

- `what-is-docker` — _"¿Qué es Docker y para qué sirve?"_: available from the start.
- `ssh-notebook-vs-server` — _"Tu notebook no es el servidor: SSH"_: unlocked on the first successful connection to `prod-01`. It also carries the `known_hosts` note decided in D21.

Full texts in [Manual entries — Prologue and Act 1](#manual-entries--prologue-and-act-1).

#### The Wiki within the chapter

- **Wiki vs Manual:** the Wiki is **the company's** documentation, inside the story: what there is and how work is done here. The Manual is the **teaching** explanation, outside the story: how Docker works and why. They do not mix.
- **Realistic, with the gaps of a real wiki:** it was edited "hace 4 meses", has an **outdated fact** (the production version says `9c1d2e0`) and a **TODO** (the project path).
- **It does not solve the missions:** it says what there is, not how to diagnose.
- **Used in the script:**
  - **M1.3:** the Wiki says `9c1d2e0`, but `ps` shows `4f2a91c`. Lesson: documentation guides you, **the system is the source of truth**.
  - **M1.7:** the path is a TODO, so it has to be found with the labels.
  - **M2.2:** "Configuración y secretos: viven en el `.env` del servidor" points the user to the file where the empty key is. Here the Wiki guides well.
  - **M2.3:** the runbook says `docker restart` for a hung service. It is correct for that case, which is why it is tempting to use it for a configuration change.
  - **Act 3:** the section "Lo que todavía no tenemos" (no alerts) explains why customers are the ones reporting the problem and why the worker looped all night unnoticed (Lucía says it in M3.1). The runbook's "Algo raro con los mails → el `worker`" points the user to the right container. Golden rule 1 is the evidence guard of M3.1–M3.2, and golden rule 4 ("No dejes basura") closes M3.5.
- **MVP close:** Lucía asks to update the Wiki. The user picks with options what to fix (the version, the path, a runbook row from Act 2 and one from Act 3) and the page is updated. It is a small narrative reward: you now know more than the documentation. Exact options and resulting text in section 4, "MVP close".

- **Guide texts** (Primer Día, Misión tab): the checklist mission reads _"Conocé tu escritorio: cinco cositas, en el orden que quieras."_; the wait for the quick reply reads _"Contale a Lucía cuando estés listo para arrancar."_

### Characters and "apps" of the simulated OS

The user works on **the notebook Lumen gave them**: a Linux desktop with windows, panel and menu. See the [technical design](../../docs/architecture/technical-design.md#4-interface-srcdesktop-srcvisualizations).

| App                                  | Function                                                                                                                                                                                                   |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Charla**                           | The company chat. Lucía and the team assign missions and answer. It is the narrative thread.                                                                                                               |
| **Terminal**                         | A shell on the notebook, from which `ssh prod-01` connects to the server: `docker`, `docker compose` and a minimal shell (`cd`, `ls`, `cat`, `grep`, `clear`). Several can be open at once (`Ctrl+Alt+T`). |
| **Navegador**                        | Lumen's store, to reproduce errors and verify fixes, and the internal **Wiki** (the team's onboarding) in the bookmarks.                                                                                   |
| **Primer Día** _(outside the story)_ | The **Map** (the live diagram of the system) and the **Manual** (the _why_ of each concept, unlocked as it appears).                                                                                       |

Browser addresses: the store is at `https://lumen.example` and the Wiki at `https://wiki.lumen.example/plataforma/onboarding`. They are `.example` domains, reserved for examples, so they point to nothing real.

---

## 1. Principles

All the [teaching principles](../../docs/content/teaching-principles.md) apply. Notes specific to this chapter:

1. _(general)_ **First the need, then the command.**
2. _(general)_ **One or two new concepts per mission.**
3. **The map reveals itself.** It starts empty, with fog, and each thing appears when the user _discovers_ it with a command. Exploring becomes tangible.
4. **Incidents emerge from the state.** If the user does something different from what was expected, the simulation responds consistently. There are no fixed "scripted" answers.
5. **Validate by state, not by exact command.** Any valid path is accepted: `docker restart` or `docker compose restart`, flags in any order, etc.
6. **Traps are part of the lesson.** Some missions are designed so the intuitive path fails (for example, `restart` does not pick up the new variable). The explained mistake is the learning.
7. **Always the why.** Each concept has its Manual explanation: what happens underneath, not just what the command does.
8. **Tiered help.** If the user gets stuck: conceptual hint → command hint → explained solution. They are never blocked.
9. **Chat answers are with options**, not free text. That avoids failing a validation because of how the answer was typed, and the distractors also teach.
10. **Traps are not forced.** If the user avoids the mistake, they still get the explanation of why the other path fails.
11. **Mission variety:** answer, repair, verify in the Browser, intervene. Not everything is a quiz.

**Mission card.** This chapter uses the mission card and the act structure from the [chapter template](../../docs/content/chapter-template.md). (It was section 6 until v0.8; it moved here when Acts 4 and 5 became sections 5 and 6, so the command list keeps its number, section 7, which the code cites. The outline of the later acts follows it, as section 8.)

---

## 2. ACT 1 — Reconnaissance _(MVP)_

> **Act objective:** build the mental map of the system with the inspection tools, which are the most used day to day.
> **Afterwards, the user knows:** how to tell image from container, read states and exit codes, and use `ps`, `images`, `inspect`, `logs`, `exec` and `compose ps`.

**Initial state:** the Act 1 snapshot in section 0 ("Lumen's system" and "World details for Act 1"). **Transition:** none; Act 1 follows the Prologue on the same Monday morning.

#### Act 1 conventions (engine)

These rules apply to the Prologue and to every Act 1 mission, so each mission block below only lists what is specific to it.

- **Where a command counts.** A "relevant command" is a `docker` command that **ran successfully on `prod-01`**: in an interactive SSH session, or as a one-shot `ssh prod-01 <command>` from the notebook. Flags in any order and equivalent forms (`-f`/`--format`, `-a`/`--all`) count the same. The same command on the notebook does not count. Also equivalent, in every mission gate (M1.1 to M1.7 and the challenge):
  - **Aliases count as the short form:** `docker container ls`, `docker container ps` and `docker container list` = `docker ps`; `docker image ls` and `docker image list` = `docker images`; `docker container inspect`, `docker container logs` and `docker container exec` = `docker inspect`, `docker logs` and `docker exec`.
  - **A container can be named** by its name, its full ID or a unique prefix of its ID.
  - **Compose, once the project is found:** `docker compose ps`, `docker compose logs <service>` and `docker compose exec <service>` (run against project `lumen`, see M1.7 for how) count like the matching `docker ps`, `docker logs` and `docker exec` on that service's container (`api` → `lumen-api`).
- **Gated questions.** Lucía's question is sent with the trigger, but its **options appear only once the gate is met** (stated per mission). Until then, the reply area of Charla shows the disabled text _"Vas a poder responder cuando lo hayas mirado en el servidor."_ A mission may set its own text (field "Disabled text"); otherwise this default applies. If the gate was already met earlier in the act (for example, the user ran `docker ps -a` during M1.1), the options appear at once, unless the gate says "after the trigger".
- **Answering.** Options are buttons. A wrong option gets Lucía's reply (it teaches, it never mocks) and stays visible marked as tried; the user can pick another one at any time. The correct option gets the closing reply and completes the question.
- **Hints.** "Pedir ayuda" lives in Primer Día (outside the story, per the [technical design](../../docs/architecture/technical-design.md)), so hints are written in the course's voice, not Lucía's. Each press reveals the next level: conceptual → command → explained solution. They never trigger on their own.
- **Manual unlocks.** A mission's entries unlock **when the mission closes**, with a badge on Primer Día (_"Nueva entrada en el Manual"_). Exceptions: `what-is-docker` (from the start) and `ssh-notebook-vs-server` (on the first connection).
- **Act-wide reaction: Docker on the notebook.** Any `docker …` on `lumen-nb` gets the Prologue nudge (_"Ojo, esa terminal está en tu notebook 🙂 Docker está en prod-01: entrá primero con `ssh prod-01`."_). At most once per mission, so a user who opens a second Terminal in M1.5 or leaves the server with one `exit` too many gets it again.
- **Act-wide guard: Act 1 is read-only.** Any command that changes containers, images, networks or volumes, in its short or its long form (`docker restart` and `docker container restart`, `docker rmi` and `docker image rm`…), **does not run** in Act 1:
  - **docker:** `restart`, `stop`, `start`, `kill`, `pause`, `unpause`, `rm`, `rename`, `run`, `create`, `update`, `exec -d`, `rmi`/`image rm`, `pull`, `tag`, any `prune` (`image`, `container`, `system`, `volume`, `network`), `volume rm`, `network rm`, `network connect`, `network disconnect`.
  - **docker compose:** `up`, `restart`, `stop`, `start`, `down`, `rm`, `kill`, `pause`, `create`, `pull`, `run`. Global options (`-p`, `-f`, `--project-directory`) are skipped when finding the subcommand, so `docker compose -p lumen restart` is caught too.
  - **What the user sees:** the Terminal prints a single line, outside the story, and nothing else: `simulador: en el Acto 1 este comando está deshabilitado: no se ejecutó.` Lucía's message goes to Charla: _"¡Epa! Hoy es de reconocimiento: mirá todo lo que quieras, pero no toques nada todavía. Regla de oro número 1 de la wiki 😉"_. For `docker compose down` she adds: _"Y ese en particular, nunca en prod sin avisar: baja todo, incluida la base."_ Commands inside containers (`docker exec`, except `-d`) are read-only in the simulator, so they are allowed.
- **No time-of-day references.** The clock runs in real time from 09:40, so Act 1 ends around 10:05. Lucía's lines never say "del día" or "antes de irte".

### M1.1 — "¿Qué hay corriendo?"

- **Chat (Lucía):** _"¡Bien! Primera tarea, tranqui. Para arrancar, contame: ¿qué servicios están corriendo?"_ (The welcome and the access were already given in the Prologue, so the trigger does not repeat them.)
- **Goal:** list the running containers.
- **Guide text** (Primer Día, Misión tab): _"Listá los contenedores que están corriendo en prod-01 y contale a Lucía cuántos son."_
- **New concepts:** container, state, published ports.
- **Expected path:** `docker ps` (`docker compose ps` is also valid, but the user does not yet know where the project is). `ssh prod-01 docker ps` from the notebook is also valid.
- **Validation:** the user ran a listing **and** answers in the Chat how many services are running (5).
- **Map:** the 5 containers appear as boxes, with their state and their ports.
- **Manual:** _What is a container?_ An isolated process, not a VM. How to read each column of `docker ps`.

**Executable detail**

- **Chat:**
  1. _"¡Bien! Primera tarea, tranqui."_
  2. _"Para arrancar, contame: ¿qué servicios están corriendo?"_
- **Question** _"¿Cuántos hay corriendo?"_ — offered after any successful `docker ps` (any flags) or `docker compose ps`.

  | Option   | Lucía's reply                                                                                                                                                                                            |
  | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **5** ✅ | _"Eso: web, api, worker, redis y db. Fijate que solo `lumen-web` tiene un puerto publicado, `0.0.0.0:80->80/tcp`: es la puerta de entrada desde internet. Los demás se hablan entre ellos por adentro."_ |
  | 6        | _"Seis contenedores hay, sí (y seis servicios en la wiki), pero ¿están todos corriendo? Mirá bien la columna STATUS."_                                                                                   |
  | 1        | _"`lumen-web` es el único con un puerto publicado al servidor, pero no el único que corre. Contá las filas de `docker ps`."_                                                                             |

- **Hints:**
  1. _"Cada servicio de Lumen corre en un contenedor. Docker te puede listar los contenedores que están corriendo en el servidor."_
  2. _"Conectado a prod-01, escribí `docker ps`. Cada fila es un contenedor que está corriendo."_
  3. _"`docker ps` muestra cinco filas: `lumen-web`, `lumen-api`, `lumen-worker`, `lumen-redis` y `lumen-db`, todas con STATUS `Up`. La respuesta es 5. Mirá también la columna PORTS: solo `lumen-web` tiene flechas (`0.0.0.0:80->80/tcp, [::]:80->80/tcp`: el mismo puerto, en IPv4 e IPv6), o sea, un puerto del servidor conectado al contenedor."_
- **Reactions:** only the act-wide ones (Docker on the notebook is the typical first stumble here).
- **Manual:** `what-is-a-container` — _"¿Qué es un contenedor?"_ · `reading-docker-ps` — _"Cómo leer `docker ps`"_.

### M1.2 — "¿Hay algo que no esté corriendo?"

- **Chat:** _"Perfecto. ¿Y hay algo que no esté corriendo? A veces lo que no está corriendo dice más."_
- **Goal:** also see stopped containers.
- **Guide text** (Primer Día, Misión tab): _"Mirá también los contenedores que no están corriendo y contale a Lucía qué encontraste."_
- **New concepts:** lifecycle, exit codes.
- **Expected path:** `docker ps -a`, which shows `lumen-migrations — Exited (0)`.
- **Validation:** the user answers whether `lumen-migrations` is broken. Answer: no, it exited with `0` because it is a job that runs once and finishes.
- **Trap:** "Exited" does not mean error. What matters is the code.
- **Map:** `lumen-migrations` appears in gray, labeled as a "one-off job".
- **Manual:** _Container lifecycle_ (created → running → exited) and _exit codes_: 0, 1, 137, 143.

**Executable detail**

- **Chat:**
  1. _"Perfecto. ¿Y hay algo que no esté corriendo?"_
  2. _"A veces lo que no está corriendo dice más."_
- **Question** _"¿Está roto `lumen-migrations`?"_ — sent once `lumen-migrations` has been seen, and its options offered at the same time: any listing that shows stopped containers (`docker ps -a`, `docker ps --filter status=exited`, `docker compose ps -a`) or any `docker inspect lumen-migrations`. The question names the container, so it is only sent once the user can know it exists.

  | Option                                                   | Lucía's reply                                                                                                                                                                                                                   |
  | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **No: terminó con código 0, hizo su trabajo y salió** ✅ | _"Exacto. `migrations` corre en cada deploy, actualiza el esquema de la base y termina. `Exited` solo dice que el proceso terminó; el número dice cómo: 0 es que terminó bien. Si dijera `Exited (1)`, ahí sí me preocuparía."_ |
  | Sí: está `Exited`, se cayó                               | _"`Exited` no quiere decir error: quiere decir que el proceso terminó. Lo importante es el número entre paréntesis, el código de salida. ¿Cuál tiene?"_                                                                         |
  | Sí: tendría que estar `Up` como los demás                | _"No todos los contenedores son para quedarse corriendo. Fijate qué dice la wiki que hace `migrations`… y qué número tiene al lado del `Exited`."_                                                                              |

- **Hints:**
  1. _"`docker ps` muestra solo lo que está corriendo. Los contenedores que terminaron siguen existiendo: hay que pedirle a Docker que los muestre también."_
  2. _"`docker ps -a` (de *all*) lista todos los contenedores, también los que terminaron. Mirá la columna STATUS."_
  3. _"`docker ps -a` muestra `lumen-migrations` con `Exited (0) 2 days ago`. `Exited` quiere decir que su proceso terminó, y el `0` es el código de salida: terminó bien. Es un trabajo que corre una vez en cada deploy y termina, así que no está roto."_
- **Reactions:** none specific.
- **Manual:** `container-lifecycle` — _"El ciclo de vida de un contenedor"_ · `exit-codes` — _"Códigos de salida"_.

### M1.3 — "¿De qué está hecho cada uno?"

- **Chat:** _"¿Qué versión de la API tenemos en prod?"_
- **Goal:** relate containers to images and tags.
- **Guide text** (Primer Día, Misión tab): _"Averiguá de qué imagen, y con qué tag, salió el contenedor de la API."_
- **New concepts:** image vs container, tag.
- **Expected path:** `docker images` and/or the IMAGE column of `docker ps`, or `docker inspect -f '{{.Config.Image}}' lumen-api`.
- **Validation:** the user answers `4f2a91c`. The options include `9c1d2e0` and `latest` as distractors.
- **Trap:** `docker images` shows three `lumen-api` tags (`4f2a91c`, `latest` and `9c1d2e0`). With that alone you cannot tell which one runs: `images` shows **what is there** and `ps`, **what runs**. Also, the Wiki says `9c1d2e0`, which is outdated: if the user answers that, Lucía replies _"Eso dice la wiki… ¿y el servidor qué dice?"_. Manual: _documentation guides you; the system is the source of truth._
- **Teaching detail:** `lumen-api`, `lumen-worker` and `lumen-migrations` use **the same image**. One image, many containers.
- **Map:** the image layer appears. There are image → container arrows, and `latest` and `4f2a91c` point to the same image ID.
- **Manual:** _Image vs container_ (mold and part). _Where does a tag come from?_ It is a label someone set when building: here, the commit SHA. Covered in depth in Act 4.

**Executable detail**

- **Chat:**
  1. _"Otra: ¿qué versión de la API tenemos en prod?"_
- **Question** _"¿Qué versión de la API está corriendo?"_ — offered after any command run at any point in the act whose output showed the API's image: a `docker ps` with the IMAGE column (any flags, unless `--format` leaves it out), `docker compose ps`, `docker images`, or a `docker inspect` of a container that uses it (`lumen-api`, `lumen-worker` or `lumen-migrations`). The user who already saw the IMAGE column in M1.1 has really looked at the system; asking for the command again would be busywork.

  | Option           | Lucía's reply                                                                                                                                                                                                                                                                                                                |
  | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`4f2a91c`** ✅ | _"¡Ahí está! Y fijate dos cosas: `docker images` muestra tres tags de `lumen-api`, pero `images` es lo que hay descargado y `ps` es lo que corre. Y la wiki dice `9c1d2e0`… está vieja 😅 Manda el servidor."_ then _"Otra cosa: `worker` y `migrations` usan la misma imagen que la API. Una imagen, varios contenedores."_ |
  | `9c1d2e0`        | _"Eso dice la wiki… ¿y el servidor qué dice?"_ then _"Ojo que `docker images` te muestra lo que está descargado, no lo que está corriendo."_                                                                                                                                                                                 |
  | `latest`         | _"`latest` es una etiqueta más: hoy apunta a la misma imagen que otra, pero mañana puede apuntar a cualquier cosa. Fijate con qué tag se creó el contenedor de la API."_                                                                                                                                                     |

- **Hints:**
  1. _"Cada contenedor se crea a partir de una imagen, y la imagen tiene un nombre y una etiqueta (tag). ¿De qué imagen salió el contenedor de la API?"_
  2. _"Mirá la columna IMAGE de `docker ps`. Si querés ver todas las imágenes del servidor, `docker images` (ojo: hay más de las que se usan)."_
  3. _"`docker ps` muestra `lumen-api` con IMAGE `lumen-api:4f2a91c`: esa es la versión que corre. `docker images` muestra además `latest`, con el mismo IMAGE ID (es la misma imagen con otra etiqueta), y `9c1d2e0`, una imagen anterior que no usa ningún contenedor. La wiki dice `9c1d2e0` porque está desactualizada. La respuesta es `4f2a91c`."_
- **Reactions:** none specific; the `9c1d2e0` reply carries the trap.
- **Manual:** `image-vs-container` — _"Imagen vs contenedor"_ · `image-tags` — _"¿De dónde sale un tag?"_ · `docs-vs-system` — _"La documentación guía; el sistema manda"_.

### M1.4 — "La ficha técnica"

- **Chat:** _"Si la API se cae, ¿se levanta sola? ¿Está sana ahora?"_
- **Goal:** use `inspect` as the source of truth.
- **Guide text** (Primer Día, Misión tab): _"Usá la ficha de `lumen-api` para ver su política de reinicio y cómo está de salud."_
- **New concepts:** container metadata, restart policy, healthcheck, `--format`.
- **Expected path:** `docker inspect lumen-api` (full JSON) → filter with `-f '{{.HostConfig.RestartPolicy.Name}}'` and `-f '{{.State.Health.Status}}'`.
- **Validation:** the user answers the policy (`unless-stopped`) and the health status (`healthy`).
- **Progressive help:** if they get lost in the JSON, the hint suggests `-f`. Using `inspect` for a specific field is a core day-to-day habit.
- **Map:** each box shows a health icon and a restart-policy icon.
- **Manual:** _What `inspect` stores_ (configuration + state). _Healthchecks_: what they are and who runs them. _Restart policies._

**Executable detail**

- **Chat:**
  1. _"Ahora una de fondo: si la API se cae, ¿se levanta sola?"_
  2. _"¿Y está sana ahora? Docker guarda la ficha completa de cada contenedor; ahí está todo."_
- **Question 1** _"¿Qué política de reinicio (restart policy) tiene `lumen-api`?"_ — offered after any `docker inspect lumen-api` (full JSON or with `-f`/`--format`).

  | Option                  | Lucía's reply                                                                                                                                                                                                               |
  | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`unless-stopped`** ✅ | _"Así es. Si el proceso se muere, Docker la vuelve a arrancar sola. Y si la frenaste a mano, queda frenada, aunque se reinicie el server."_                                                                                 |
  | `always`                | _"Casi. Las dos la levantan si se cae; la diferencia aparece cuando Docker vuelve a arrancar, por ejemplo después de reiniciar el server, con un contenedor que alguien frenó a mano. Fijate el valor exacto en la ficha."_ |
  | `no`                    | _"Con `no`, si el proceso se muere queda `Exited` y nadie lo levanta. Tiene sentido para algo que corre una vez y termina, pero no para la API. Mirá de nuevo la ficha."_                                                   |
  | `on-failure`            | _"`on-failure` la levantaría solo si sale con un código distinto de 0. Existe, pero no es la que tiene la API. Mirá el valor exacto."_                                                                                      |

- **Question 2** _"¿Y cómo está de salud?"_ — offered right after question 1 is answered correctly.

  | Option                    | Lucía's reply                                                                                                                                                                                             |
  | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`healthy`** ✅          | _"Bien. Docker le pregunta a la API cada 30 segundos si está bien, y viene contestando que sí. Ojo: si un día dijera `unhealthy`, Docker no la reinicia por su cuenta; eso lo tenemos que ver nosotros."_ |
  | `starting`                | _"`starting` es lo que muestra en los primeros segundos, antes de confirmar el primer chequeo. Esta API lleva días arriba."_                                                                              |
  | `unhealthy`               | _"Si estuviera `unhealthy`, los chequeos estarían fallando y yo estaría nerviosa 😅 Fijate bien el estado."_                                                                                              |
  | No tiene chequeo de salud | _"La API sí tiene. Mirá `docker ps`: al lado del `Up` hay algo entre paréntesis, y eso solo aparece cuando hay un chequeo de salud."_                                                                     |

- **Hints:**
  1. _"Docker guarda todo lo que sabe de cada contenedor: con qué configuración se creó y cómo está ahora. Hay un comando para ver esa ficha."_
  2. _"`docker inspect lumen-api` muestra la ficha completa, en JSON. Es larga: buscá `RestartPolicy` y `Health`, o pedí un solo campo con `-f`, por ejemplo `docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-api`."_
  3. _"`docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' lumen-api` devuelve `unless-stopped`: si el proceso muere, Docker lo vuelve a arrancar, y si lo frenaste a mano, queda frenado incluso después de reiniciar el server. `docker inspect -f '{{.State.Health.Status}}' lumen-api` devuelve `healthy`: su chequeo de salud viene pasando. El `(healthy)` también se ve en la columna STATUS de `docker ps`."_
- **Reactions:**
  - **Lost in the JSON:** the second full `docker inspect lumen-api` (without `-f`) before answering question 1. Lucía: _"Es mucho JSON, ¿no? 😄 Con `-f` le pedís a `inspect` un solo campo. Lo vas a usar todo el tiempo."_ Once.
- **Manual:** `what-inspect-stores` — _"Qué guarda `docker inspect`"_ · `healthchecks` — _"Healthchecks: ¿está sano?"_ · `restart-policies` — _"Políticas de reinicio"_.

### M1.5 — "Escuchá a la app"

- **Chat:** _"Abrí la tienda en el navegador y mirá qué registra la API mientras navegás."_
- **Goal:** read logs, first historical and then live.
- **Guide text** (Primer Día, Misión tab): _"Seguí en vivo los logs de `lumen-api` mientras navegás la tienda en el Navegador."_
- **New concepts:** logs are the process's stdout/stderr.
- **Expected path:** `docker logs lumen-api --tail 20` → `docker logs -f lumen-api` while browsing the store.
- **Validation:** the user follows the logs live (`-f`) and generates at least one request from the Browser.
- **Interface detail:** `-f` keeps the terminal "busy"; you leave it with `Ctrl+C`. The first time, the terminal says so. The Terminal and the Browser must be visible at the same time.
- **Map:** the browser → web → api flow animates on each request.
- **Manual:** _Where logs come from._ Why an app in Docker logs to stdout and not to a file. `--tail`, `--since` and `-f`.

**Executable detail**

- **Chat:**
  1. _"Ahora escuchá a la app."_
  2. _"Abrí la tienda en el navegador (https://lumen.example) y mirá qué registra la API mientras navegás."_
- **Validation (state, no question):** while a follow stream on the API's logs is open (`docker logs -f lumen-api`, `--follow`, with or without `--tail`/`--since`; `docker compose logs -f api` counts too, per the conventions), at least one **new** request line is logged by `lumen-api`. The expected source is the Browser: B3 ships a minimal store connected to the simulated API, and opening it makes the front end ask the API for the catalog. A `curl` from inside a container in another Terminal (any path except `/health`, which does not log) also produces the line (D18) and is accepted: the state is the same. Running `docker logs lumen-api` without `-f` first is encouraged but not required.
- **Simplification (one-shot follow):** `ssh prod-01 docker logs -f lumen-api` from the notebook does not run; the Terminal prints, outside the story, `simulador: para seguir logs en vivo, conectate primero con ssh prod-01: no se ejecutó.` Real `ssh` would stream the logs until `Ctrl+C`; the simulator only supports one-shot commands that finish, and says so instead of pretending.
- **Terminal notice** (outside the story, the first time a follow stream starts in this chapter): a Primer Día strip over the Terminal window, not printed by Docker: _"Este comando sigue corriendo y muestra lo nuevo a medida que llega. Para cortarlo: Ctrl+C."_
- **Closing reply:** _"¿Viste? Cada vez que navegás aparece una línea: método, ruta, status y cuánto tardó. Es lo primero que vas a mirar cuando algo falle."_ then _"Cortalo con Ctrl+C cuando quieras: corta el seguimiento, no la API."_
- **Hints:**
  1. _"Lo que un programa escribe en pantalla, adentro de un contenedor, Docker lo guarda. Necesitás leer eso, y verlo mientras pasa."_
  2. _"`docker logs lumen-api --tail 20` muestra las últimas 20 líneas. `docker logs -f lumen-api` se queda mostrando las nuevas en vivo: dejalo corriendo y navegá la tienda en el Navegador."_
  3. _"Con `docker logs -f lumen-api` la terminal queda siguiendo los logs. Poné la Terminal y el Navegador lado a lado, abrí https://lumen.example y entrá a algún producto: por cada request aparece una línea con el método (GET), la ruta, el status (200) y el tiempo. Ctrl+C corta el seguimiento; la API sigue corriendo."_
- **Reactions:**
  - **A snapshot, not a stream:** the user ran `docker logs lumen-api` without `-f` and then generates a request from the Browser with no follow open. Lucía: _"Lo que te mostró `docker logs` es una foto de ese momento: lo nuevo no aparece solo. ¿Y si lo querés ver mientras pasa?"_ Once.
  - **Following the wrong container:** a follow stream on `lumen-web` is open and receives a new request line (and no follow on `lumen-api` is open). Lucía: _"Eso es nginx, la puerta de entrada: anota cada request que llega. Ahora mirá qué hace la API con esos requests: `lumen-api`."_ Once.
- **Manual:** `where-logs-come-from` — _"¿De dónde salen los logs?"_.

### M1.6 — "Adentro del contenedor"

- **Chat:** _"¿Con qué base de datos habla la API? Fijate desde adentro."_
- **Goal:** run commands inside a container.
- **Guide text** (Primer Día, Misión tab): _"Mirá desde adentro del contenedor de la API con qué base de datos habla."_
- **New concepts:** `exec`, isolated filesystem, `localhost` _inside_ the container.
- **Expected path:** `docker exec lumen-api printenv` (or `exec -it lumen-api sh` → `printenv | grep DB`) → `DB_HOST=db`. Bonus: `docker exec lumen-api curl -s localhost:3000/health`.
- **Validation:** the user answers the database host: `db`.
- **Teaching detail:** the Chat asks why it is `db` and not `localhost`. Options: "porque `localhost` sería el propio contenedor de la API" ✅ / "porque la base está en otro servidor" / "es lo mismo". This seeds Act 7.
- **Map:** the api → db connection is drawn with the host name.
- **Manual:** _`exec` runs a new process inside a container that already exists._ _Each container has its own `localhost`._

**Executable detail**

- **Chat:**
  1. _"¿Con qué base de datos habla la API?"_
  2. _"Fijate desde adentro."_
- **Question 1** _"¿Qué host de base de datos usa la API?"_ — offered **after the trigger** once either of these ran: any `docker exec` into `lumen-api` or `lumen-worker` (both have the same `DB_HOST`; `lumen-migrations` shares it too, but it is not running, so `exec` there fails and does not count), or a `docker inspect` of `lumen-api` or `lumen-worker` that showed its environment (full JSON or `-f '{{.Config.Env}}'`). "After the trigger" matters: a full `inspect` from M1.4 would otherwise open the question before the user tries `exec`, which is this mission's concept. The inspect route stays valid (the state is the same) and gets a variant reply that still shows the `exec` way.
- **Disabled text:** _"Vas a poder responder cuando lo hayas mirado desde adentro del contenedor."_

  | Option      | Lucía's reply                                                                                                                                                                                                                                                                                                                         |
  | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`db`** ✅ | If a `docker exec` ran in this mission: _"Correcto. Ahora, la pregunta del millón:"_ → question 2. If only the inspect route ran: _"Correcto. La sacaste de la ficha, que también vale. Desde adentro se ve igual: probá `docker exec lumen-api printenv DB_HOST`; lo vas a usar mucho. Ahora, la pregunta del millón:"_ → question 2 |
  | `localhost` | _"Mirá bien lo que dice la variable `DB_HOST` adentro del contenedor. No es lo que uno pondría en su notebook 😉"_                                                                                                                                                                                                                    |
  | `lumen-db`  | _"Casi: ese es el nombre del contenedor de la base. Pero la API no usa ese nombre: fijate qué dice exactamente `DB_HOST`."_                                                                                                                                                                                                           |
  | `prod-01`   | _"La base corre en este mismo servidor, sí, pero la API no la busca por el nombre del servidor. Fijate qué dice `DB_HOST`."_                                                                                                                                                                                                          |

- **Question 2** _"¿Y por qué `db` y no `localhost`?"_ — offered right after question 1. Options fixed by the design:

  | Option                                                         | Lucía's reply                                                                                                                                                                      |
  | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Porque `localhost` sería el propio contenedor de la API** ✅ | _"Exacto. Cada contenedor tiene su propio `localhost`. Para hablar con otro, usa su nombre en la red y Docker lo traduce a una IP. De dónde sale ese `db`, lo ves en la próxima."_ |
  | Porque la base está en otro servidor                           | _"No, todo corre en prod-01: lo dice la wiki y lo viste en `docker ps`. La razón es otra: ¿qué es `localhost` adentro de un contenedor?"_                                          |
  | Es lo mismo, podría ser cualquiera de los dos                  | _"Probá esto: `docker exec lumen-api curl -s localhost:3000/health`. Contesta la API, no el servidor: adentro del contenedor, `localhost` es el contenedor. ¿Ahí está la base?"_   |

- **Hints:**
  1. _"La API sabe a qué base conectarse por su configuración, y esa configuración le llega como variables de entorno. Hay que mirarlas desde adentro del contenedor."_
  2. _"`docker exec lumen-api printenv` corre `printenv` adentro del contenedor y te muestra sus variables. Buscá `DB_HOST`."_
  3. _"`docker exec lumen-api printenv | grep DB` muestra `DB_HOST=db` (el `printenv` corre adentro del contenedor y el `grep`, en prod-01). También podés entrar con `docker exec -it lumen-api sh` y escribir `printenv` ahí; `exit` te devuelve al servidor. No es `localhost` porque adentro del contenedor `localhost` es la propia API: `db` es el nombre de la base en la red de Docker. Respuestas: `db`, y «porque `localhost` sería el propio contenedor de la API»."_
- **Reactions:**
  - **`sh` without `-it`:** `docker exec lumen-api sh` (or `lumen-worker`) returns at once with no output, as in real Docker. Lucía: _"Sin `-it`, `sh` arranca, no tiene teclado del cual leer y termina al toque. Para quedarte adentro: `docker exec -it lumen-api sh`."_ Once.
- **Manual:** `docker-exec` — _"`docker exec`: un proceso más, adentro del contenedor"_ · `container-localhost` — _"Cada contenedor tiene su propio `localhost`"_.

### M1.7 — "¿Quién levantó todo esto?"

- **Chat:** _"Última de la recorrida: ¿cómo se levanta este sistema? Si mañana se reinicia el server, ¿qué lo vuelve a poner en pie?"_ ("del día" was dropped: see "No time-of-day references".)
- **Goal:** discover that the system is declared with Compose.
- **Guide text** (Primer Día, Misión tab): _"Encontrá dónde vive el proyecto en el server y mirá su estado desde ahí."_
- **New concepts:** Docker Compose, project, labels.
- **Context:** the Wiki has the project path as a _TODO_, so it has to be found in the system.
- **Expected path:** `docker inspect -f '{{json .Config.Labels}}' lumen-api` → `com.docker.compose.project.working_dir=/srv/lumen` → `cd /srv/lumen && cat compose.yaml` → `docker compose ps`.
- **Validation:** the user ran `docker compose ps` successfully against project `lumen` (see the executable detail).
- **Map:** a frame is revealed around everything: "proyecto `lumen` — compose.yaml". Next to it, the Map shows the file's `services:` (`api:` → `lumen-api`…); clicking one highlights its box. The YAML itself is read in the Terminal, where nothing can be clicked, so the clickable list lives on the Map.
- **Manual:** _What is Compose?_ A whole system in one file. How each YAML block turns into a container. _Service vs container:_ `api` is the service and `lumen-api` the container (because of `container_name`); on the network, both names resolve. That is why `DB_HOST=db` works.

**Executable detail**

- **Chat:**
  1. _"Última de la recorrida: ¿cómo se levanta este sistema? Si mañana se reinicia el server, ¿qué lo vuelve a poner en pie?"_
  2. _"La ruta del proyecto en la wiki es un TODO, ya sé 😅 Encontrá dónde vive el proyecto en el server y mirá su estado desde ahí."_
- **Validation (state, no question):** `docker compose ps` (any flags) ran successfully against project `lumen`, by any of these routes:
  - from `/srv/lumen` or a subfolder (Compose looks for `compose.yaml` upwards): `cd /srv/lumen` and then `docker compose ps`, or `cd /srv/lumen && docker compose ps`;
  - from anywhere, naming the file or the project: `docker compose -f /srv/lumen/compose.yaml ps`, `docker compose --project-directory /srv/lumen ps` or `docker compose -p lumen ps`.
    Finding the path by exploring (`ls /srv`) or with `docker compose ls` instead of the labels is valid: the state is what counts.
- **Closing reply:**
  1. _"Eso. Todo esto lo levantó Docker Compose con ese `compose.yaml`: cada bloque es un servicio, y cada servicio, un contenedor."_
  2. _"Y lo del reinicio: Compose no queda corriendo, hace su trabajo y termina. Si el server se reinicia, el que vuelve a levantar todo es Docker, que arranca con el sistema y cumple la política `unless-stopped` que viste en la API (la tienen todos menos `migrations`). Compose la escribió; Docker la cumple."_
  3. _"Ah, y ahora sabés algo que la wiki no: dónde está el proyecto 😉"_
- **Hints:**
  1. _"Si los contenedores los creó una herramienta, seguro les dejó su firma. La wiki no sabe dónde está el proyecto, pero los contenedores sí."_
  2. _"`docker inspect -f '{{json .Config.Labels}}' lumen-api` muestra las etiquetas (labels) del contenedor. Buscá la que termina en `working_dir`, andá a esa carpeta con `cd` y probá `docker compose ps`."_
  3. _"Las labels de `lumen-api` incluyen `com.docker.compose.project.working_dir`: `/srv/lumen`. Ahí está el `compose.yaml` que describe todo el sistema (`cat compose.yaml` para verlo). `docker compose` busca ese archivo en la carpeta donde estás, así que: `cd /srv/lumen` y `docker compose ps`."_
- **Reactions:**
  - **Compose from the wrong folder:** `docker compose ps` fails because there is no `compose.yaml` in the current directory or above it (real error: `no configuration file provided: not found`). Lucía: _"Compose busca el `compose.yaml` en la carpeta donde estás parado. ¿Dónde está el del proyecto?"_ Once.
  - **`docker compose ls`** (before the validating `compose ps`): output `NAME                STATUS              CONFIG FILES` / `lumen               running(5)          /srv/lumen/compose.yaml`. Lucía: _"Eso, `compose ls` te dice dónde está el archivo. Ahora mirá el estado del proyecto desde ahí."_ Once.
- **Manual:** `what-is-compose` — _"¿Qué es Docker Compose?"_ (includes projects and labels) · `service-vs-container` — _"Servicio vs contenedor"_.

### Act 1 challenge — "El reporte para Lucía" _(unguided)_

- **Chat:** _"Para cerrar la recorrida, armame un mini reporte."_ Three questions with options and no command hints (only the conceptual hint):
  1. _"¿Qué versión corre el **worker** y cuál es su restart policy?"_ (`ps`/`inspect`)
  2. _"¿Qué contenedores no se tocaron en el último deploy?"_ → `lumen-redis` and `lumen-db` (STATUS of `ps`)
  3. _"¿Hay alguna versión de la API descargada que **no** esté en uso?"_ → `9c1d2e0` (`images` versus `ps`)
- **Validation:** all three answers are correct, each one after looking at the system again. On a mistake, Lucía asks again and the conceptual hint appears.
- **Guide text** (Primer Día, Misión tab): _"Armale a Lucía el mini reporte: tres preguntas, mirando el servidor otra vez."_
- **Seeding:** question 3 raises the topic of rollback (Act 5) and cleanup (Act 8).

**Executable detail**

- **Chat:**
  1. _"Para cerrar la recorrida, armame un mini reporte. Tres preguntas, sin ayudita 😉"_
- **Questions:** sent one after another. Each is **gated on a relevant command run after the challenge trigger** (stated per question; default disabled text): it is recall of how to look, not of what was seen twenty minutes ago, so answering from memory is not enough. On a wrong option Lucía replies briefly, without the answer or the command, and Primer Día shows that question's conceptual hint (the only help level in the challenge; "Pedir ayuda" also shows it). A correct option gets _"Anotado."_ and the next question.

  **1.** _"¿Qué versión corre el worker y cuál es su restart policy?"_ — gate: a `docker inspect lumen-worker` (full or with `-f`), or `docker compose config` against project `lumen` (it prints the file already interpolated); both show the image and the policy together. `cat compose.yaml` alone does not open it, because the image tag in the file is not proof of what the container runs (in Acts 1–3 it is literal; from Act 4 on it is `${API_TAG:-latest}`, see section 5) — hint: _"La versión sale de la imagen con la que se creó el contenedor; la política de reinicio, de su configuración."_

  | Option                             | Lucía's reply                                                                |
  | ---------------------------------- | ---------------------------------------------------------------------------- |
  | **`4f2a91c`, `unless-stopped`** ✅ | _"Anotado."_                                                                 |
  | `9c1d2e0`, `unless-stopped`        | _"Esa versión está en el server, pero ¿la usa el worker?"_                   |
  | `4f2a91c`, `no`                    | _"La versión está bien. La política, revisala en el contenedor del worker."_ |
  | `latest`, `always`                 | _"Revisá las dos: lo que dice el contenedor, no lo que uno supone."_         |

  **2.** _"¿Qué contenedores no se tocaron en el último deploy?"_ — gate: any listing with the STATUS column (`docker ps`, any flags; `docker compose ps`), or a `docker inspect` of `lumen-redis` or `lumen-db` — hint: _"Lo que recrea un deploy arranca de cero: fijate hace cuánto está arriba cada contenedor."_

  | Option                            | Lucía's reply                                                                   |
  | --------------------------------- | ------------------------------------------------------------------------------- |
  | **`lumen-redis` y `lumen-db`** ✅ | _"Anotado. Están `Up 3 weeks`: el deploy recreó solo lo que cambió de imagen."_ |
  | Ninguno: el deploy recrea todo    | _"Fijate cuánto hace que está arriba cada uno."_                                |
  | `lumen-migrations`                | _"Ese corrió en el deploy y terminó. Mirá los que siguen `Up`."_                |
  | `lumen-web` y `lumen-api`         | _"Mirá la columna STATUS de esos dos."_                                         |

  **3.** _"¿Hay alguna versión de la API descargada que **no** esté en uso?"_ — gate: `docker images` (any form, including `docker images lumen-api`) — hint: _"Que una imagen esté descargada no quiere decir que algún contenedor la use."_

  | Option                 | Lucía's reply                                                                                                                     |
  | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
  | **Sí: `9c1d2e0`** ✅   | _"Anotado. Esa es la versión anterior: la guardamos por si hay que volver atrás. Algún día habrá que limpiar, pero con cuidado."_ |
  | Sí: `latest`           | _"Fijate bien a qué imagen apunta `latest`."_                                                                                     |
  | No: todas están en uso | _"Compará lo que hay descargado con lo que está corriendo."_                                                                      |

- **Reactions:** only the act-wide ones.

**Act close**

- Lucía, after the third correct answer:
  1. _"Buen reporte 👌 En un rato aprendiste qué corre en prod-01, de qué está hecho, cómo está configurado y quién lo levanta."_
  2. _"Y encontraste dos cosas para arreglar en la wiki: una versión vieja y la ruta que faltaba. Anotalas, que después la actualizamos."_
  3. _"El resto del día tenés las charlas de onboarding con RR. HH. 🙃 Mañana arrancás en serio."_
- **Primer Día** (outside the story) shows the act card: _"Acto 1 completo · Reconocimiento"_, the list _"Lo que aprendiste"_ with the titles of the Manual entries unlocked in the act (each one opens its entry), and two buttons: _"Repasar el Manual"_ and _"Seguir: Acto 2 — Error en el checkout"_ (shown as _"Próximamente"_ while Act 2 is not implemented). The map is complete.
- **Transition:** Act 2 starts from its own snapshot with its own "al día siguiente" transition (section 3). Nothing from Act 1's state carries over.

**Unlocked concepts (Act 1):** `what-is-a-container`, `reading-docker-ps`, `container-lifecycle`, `exit-codes`, `image-vs-container`, `image-tags`, `docs-vs-system`, `what-inspect-stores`, `healthchecks`, `restart-policies`, `where-logs-come-from`, `docker-exec`, `container-localhost`, `what-is-compose`, `service-vs-container` (plus the Prologue's `what-is-docker` and `ssh-notebook-vs-server`).
**Estimated length:** 20 to 25 minutes.

### Manual entries — Prologue and Act 1

Full text as the Manual shows it (Spanish, the course's voice, outside the story). Each entry explains the why; commands are examples, not the point. Where the simulator simplifies, the entry says so.

#### `what-is-docker` — "¿Qué es Docker y para qué sirve?" _(Prologue, available from the start)_

> Si ya sabés qué es Docker, podés saltear esta entrada.
>
> Una aplicación no es solo su código: necesita una versión de Node (o de lo que sea), librerías, archivos de configuración. Cada máquina tiene un entorno distinto, y de ahí sale el clásico «en mi máquina anda».
>
> Docker empaqueta la aplicación junto con todo lo que necesita para correr en una **imagen**. A partir de una imagen arrancás uno o más **contenedores**: la aplicación corriendo, aislada del resto.
>
> La misma imagen corre igual en la notebook de un dev, en el servidor de pruebas y en producción (mientras sean de la misma arquitectura de procesador). Por eso los deploys se vuelven repetibles: en vez de instalar cosas a mano en el servidor, cambiás la imagen.
>
> Un contenedor no es una máquina virtual: lo vas a ver en «¿Qué es un contenedor?».
>
> Docker tiene dos partes: el **daemon** (`dockerd`), que corre en el servidor y hace el trabajo, y el cliente **`docker`**, el comando que escribís. Cuando tipeás `docker ps`, el cliente le pregunta al daemon. Si en una máquina no está Docker instalado, el comando ni existe.
>
> En Lumen, cada parte de la tienda (la web, la API, el worker, la base de datos y las colas) corre en su propio contenedor, en el servidor `prod-01`. En este capítulo vas a aprender lo que hace falta para trabajar con eso: mirar qué hay, entender qué pasa y arreglarlo sin romper nada.

#### `ssh-notebook-vs-server` — "Tu notebook no es el servidor: SSH" _(Prologue, on the first connection)_

> La Terminal se abre en **tu notebook**: el prompt `dev@lumen-nb:~$` lo dice. Lo que escribas ahí corre en tu máquina, y tu máquina no tiene Docker: los contenedores de Lumen viven en `prod-01`.
>
> **SSH** (Secure Shell) abre una sesión en otra máquina a través de la red, cifrada. Lo que tipeás viaja al servidor, corre allá, y la salida vuelve a tu pantalla.
>
> **Mirá siempre el prompt:** `dev@lumen-nb:~$` es tu notebook; `dev@prod-01:~$` es el servidor de producción. Es la forma más simple de no correr algo en el lugar equivocado.
>
> **¿Por qué no te pidió contraseña?** Porque entrás con una **clave**. Tenés un par: la privada (`~/.ssh/id_ed25519`), que nunca sale de tu notebook, y la pública, que Sistemas cargó en el servidor. Al conectarte, el servidor te pide una prueba que solo puede dar quien tiene la privada. Es más seguro que una contraseña y es lo habitual en servidores.
>
> **¿Por qué alcanza con `ssh prod-01`?** Porque `~/.ssh/config` define ese alias: a qué dirección conectarse (`prod-01.lumen.example`), con qué usuario y con qué clave. Sin ese archivo tendrías que escribir `ssh dev@prod-01.lumen.example` (y, si la clave no estuviera en el lugar por defecto, `-i` con su ruta).
>
> **La huella del servidor.** La primera vez que te conectás a un servidor, `ssh` te muestra la huella (_fingerprint_) de su clave y te pregunta si confiás. Si aceptás, la guarda en `~/.ssh/known_hosts`, y en cada conexión siguiente la compara: si cambió, te frena con un aviso grande, porque podría ser otra máquina haciéndose pasar por el servidor. En esta notebook Sistemas ya dejó cargada la de `prod-01`, por eso no te preguntó nada.
>
> **Salir:** `exit`, `logout` o `Ctrl+D` cierran la sesión y volvés a tu notebook; cada ventana nueva de la Terminal también arranca en tu notebook, así que si abrís otra, conectate de nuevo. **Un solo comando:** `ssh prod-01 docker ps` lo corre en el servidor y vuelve.
>
> En `prod-01`, tu usuario está en el grupo `docker`: por eso usás `docker` sin `sudo`. Ojo, que estar en ese grupo equivale a ser root en el servidor.

#### `what-is-a-container` — "¿Qué es un contenedor?" _(M1.1)_

> Un contenedor es un **proceso** (o un grupo de procesos) que corre en el servidor con una vista aislada: ve su propio sistema de archivos, su propia red y solo sus propios procesos.
>
> Ese aislamiento lo da el kernel de Linux, sobre todo con dos mecanismos: los **namespaces** (qué puede ver el proceso) y los **cgroups** (cuánto puede usar: memoria, CPU).
>
> **No es una máquina virtual.** Una VM arranca un sistema operativo entero arriba de hardware simulado. Un contenedor no: todos los contenedores comparten el kernel del servidor. Por eso arrancan en segundos y ocupan poco.
>
> Cada contenedor tiene un **ID** y un **nombre**, y los comandos de Docker aceptan cualquiera de los dos.
>
> Aislado no quiere decir encerrado: un contenedor puede hablar con otros por la red, y puede **publicar** un puerto en el servidor para que se llegue a él desde afuera.
>
> `docker ps` lista los contenedores que están corriendo.

#### `reading-docker-ps` — "Cómo leer `docker ps`" _(M1.1)_

> - **CONTAINER ID:** los primeros 12 caracteres del ID. Podés usarlo en lugar del nombre; alcanza con el principio, si no se repite.
> - **IMAGE:** la imagen de la que se creó el contenedor.
> - **COMMAND:** el proceso que corre adentro (recortado si es largo).
> - **CREATED:** hace cuánto se creó el contenedor.
> - **STATUS:** el estado. `Up 2 days` quiere decir que está corriendo desde hace dos días. Si tiene chequeo de salud, se agrega entre paréntesis: `Up 2 days (healthy)`.
> - **PORTS:** `0.0.0.0:80->80/tcp` quiere decir que el puerto 80 **del servidor** está conectado al puerto 80 **del contenedor**: está **publicado** y se puede llegar desde afuera. `[::]:80->80/tcp` es lo mismo para IPv6. Un puerto sin flecha, como `3000/tcp`, es un puerto que la imagen declara, pero que no está publicado: solo se llega desde la red interna de Docker.
> - **NAMES:** el nombre del contenedor.
>
> `docker ps` muestra **solo los que están corriendo**.

#### `container-lifecycle` — "El ciclo de vida de un contenedor" _(M1.2)_

> Un contenedor vive lo que vive su **proceso principal**. Cuando ese proceso termina, el contenedor pasa a `Exited`. No existe un contenedor «prendido» sin nada corriendo adentro.
>
> Los estados que más vas a ver:
>
> - **Created:** el contenedor existe, pero su proceso nunca arrancó (por ejemplo, porque falló algo al arrancarlo).
> - **Running** (`Up` en `docker ps`): el proceso principal está vivo.
> - **Exited:** el proceso terminó. El contenedor **sigue existiendo**, con su configuración y sus logs, hasta que alguien lo borra.
> - **Restarting:** Docker lo está volviendo a arrancar porque su política de reinicio se lo pide.
>
> Hay dos tipos de contenedores. Los de **servicio** deberían estar siempre `Up`: una API, una base de datos. Los de **tarea** (_jobs_) hacen algo y terminan: `lumen-migrations` actualiza el esquema de la base en cada deploy y sale. Para un job, `Exited` es el final esperado.
>
> `docker ps -a` (de _all_) muestra todos los contenedores, no solo los que corren.

#### `exit-codes` — "Códigos de salida" _(M1.2)_

> Cuando un proceso termina, deja un número: su **código de salida**. Docker lo muestra entre paréntesis: `Exited (0)`.
>
> - **0:** terminó bien. Es lo esperable en un job.
> - **1** (u otro número bajo distinto de 0): la aplicación terminó con error. Qué significa cada número lo decide la aplicación; para saber qué pasó, hay que leer sus logs.
> - **137:** 128 + 9, la señal **SIGKILL**. Al proceso lo mataron de golpe, sin chance de cerrar prolijo: por ejemplo, el kernel cuando se pasa del límite de memoria, o un `docker stop` que se cansó de esperar.
> - **143:** 128 + 15, la señal **SIGTERM**: el pedido de «terminá». Es lo que manda primero `docker stop`. Si la aplicación atrapa esa señal y cierra prolija, puede salir con 0.
>
> La regla general: un código **mayor a 128** suele ser 128 + el número de la señal que terminó el proceso.
>
> `Exited` solo dice **que** terminó. El código dice **cómo**.

#### `image-vs-container` — "Imagen vs contenedor" _(M1.3)_

> Una **imagen** es un paquete de solo lectura: el sistema de archivos que necesita la aplicación (por ejemplo, Alpine, Node y el código ya compilado) más algunos datos: qué comando correr, qué puertos declara, qué variables trae por defecto.
>
> Un **contenedor** es una imagen en ejecución: Docker le suma una capa donde se puede escribir y arranca el proceso. La imagen es el molde; el contenedor, la pieza.
>
> **De una imagen salen muchos contenedores.** En Lumen, `lumen-api`, `lumen-worker` y `lumen-migrations` usan la misma imagen, `lumen-api:4f2a91c`: cambia el comando con el que arrancan y su configuración.
>
> Lo que un contenedor escribe adentro queda en **su** capa, no en la imagen. Si se borra el contenedor y se crea otro, arranca limpio desde la imagen, salvo lo que esté guardado en un **volumen**, como los datos de la base (`lumen_dbdata`). Eso lo vas a ver más adelante.
>
> - `docker images` muestra **lo que hay** descargado en el servidor.
> - `docker ps` muestra **lo que corre**.
>
> Que una imagen esté en el servidor no quiere decir que se use.

#### `image-tags` — "¿De dónde sale un tag?" _(M1.3)_

> El nombre completo de una imagen es `nombre:tag`, por ejemplo `lumen-api:4f2a91c`. El **tag** es una etiqueta que alguien le puso al construirla o al subirla. Docker no lo calcula ni lo verifica.
>
> Si no escribís un tag, Docker usa `latest`. Y `latest` **no quiere decir «la más nueva»**: es un tag como cualquier otro, que apunta a lo último que alguien etiquetó así.
>
> **Varios tags pueden apuntar a la misma imagen.** Hoy `lumen-api:latest` y `lumen-api:4f2a91c` tienen el mismo IMAGE ID: son la misma imagen con dos nombres.
>
> **Los tags se mueven:** mañana alguien puede etiquetar otra imagen como `latest`. Por eso, para saber qué corre, mirá el contenedor, no el tag suelto.
>
> En Lumen el tag es el **commit corto** con el que se construyó la imagen: con `4f2a91c` sabés exactamente qué código está en producción. Cómo se construye y se etiqueta una imagen lo vas a ver más adelante.

#### `docs-vs-system` — "La documentación guía; el sistema manda" _(M1.3)_

> Una wiki se escribe un día y el sistema sigue cambiando. Es normal que tenga datos viejos o huecos.
>
> Usala para **orientarte**: qué hay, para qué sirve cada parte, quién es quién y cómo se trabaja.
>
> Para un dato del **estado actual** (qué versión corre, qué configuración tiene, dónde está), preguntale al sistema: es la fuente de verdad.
>
> Cuando encuentres una diferencia, avisá o corregila. El próximo que llegue te lo va a agradecer.

#### `what-inspect-stores` — "Qué guarda `docker inspect`" _(M1.4)_

> `docker inspect` muestra, en JSON, **todo lo que Docker sabe** de un contenedor. Tiene dos grandes partes:
>
> - **Configuración:** cómo se creó. En `Config`: la imagen, el comando, las variables de entorno, las labels. En `HostConfig`: la política de reinicio, los límites de memoria, los puertos publicados.
> - **Estado:** cómo está ahora. En `State`: si corre, desde cuándo, con qué código terminó, su salud. Y, fuera de `State`, en el primer nivel: `RestartCount`, cuántas veces lo reinició Docker (`{{.RestartCount}}`).
>
> `docker ps` resume; `inspect` es la fuente de verdad.
>
> Como es largo, con **`-f`** (o `--format`) le pedís un solo dato: `docker inspect -f '{{.State.Status}}' lumen-api`. Lo que va entre llaves dobles es una plantilla (la sintaxis de plantillas de Go, que usa Docker): el camino sigue los nombres del JSON, separados por puntos. Las comillas simples son para que la shell le pase la plantilla tal cual.
>
> `{{json .Config.Labels}}` imprime un bloque entero como JSON.
>
> `inspect` también funciona con imágenes, redes y volúmenes.

#### `healthchecks` — "Healthchecks: ¿está sano?" _(M1.4)_

> Que el proceso esté vivo (`Up`) no quiere decir que funcione: puede estar colgado o sin conexión a la base.
>
> Un **healthcheck** es un comando que Docker corre **adentro del contenedor** cada cierto tiempo. Si sale con código 0, el chequeo pasó; si no, falló.
>
> En Lumen, la API tiene: `curl -f http://localhost:3000/health` cada 30 segundos, con 5 segundos de tiempo máximo. Si falla 3 veces seguidas, pasa a `unhealthy`.
>
> Los estados son tres: **`starting`** (recién arrancó y todavía no pasó ningún chequeo), **`healthy`** y **`unhealthy`**.
>
> Lo corre el daemon de Docker, no la aplicación. Se ve en `docker ps`, entre paréntesis, y en `inspect`, en `State.Health`, con los últimos resultados.
>
> **Importante:** Docker **no reinicia** por su cuenta un contenedor `unhealthy`. La política de reinicio actúa cuando el proceso termina, no cuando el chequeo falla. Reemplazar contenedores enfermos es trabajo de un orquestador o de tu monitoreo.
>
> Si un contenedor no tiene healthcheck, `docker ps` no muestra nada entre paréntesis. En Lumen, solo la API tiene.

#### `restart-policies` — "Políticas de reinicio" _(M1.4)_

> La política de reinicio le dice a Docker qué hacer cuando el proceso principal de un contenedor termina.
>
> - **`no`** (la que viene por defecto): nada. El contenedor queda `Exited`. Es la correcta para un job, como `lumen-migrations`.
> - **`on-failure`:** lo vuelve a arrancar solo si salió con un código distinto de 0. Se le puede poner un máximo de intentos.
> - **`always`:** lo vuelve a arrancar siempre. Si lo frenaste a mano, queda frenado, pero vuelve a arrancar cuando arranca Docker (por ejemplo, después de reiniciar el servidor).
> - **`unless-stopped`:** como `always`, pero si lo frenaste a mano, lo respeta también cuando Docker vuelve a arrancar.
>
> La aplica el **daemon** de Docker. Por eso, si el servidor se reinicia y Docker arranca con el sistema, los contenedores con `always` o `unless-stopped` vuelven solos.
>
> Si un contenedor se cae enseguida una y otra vez, Docker espera cada vez un poco más entre intentos, para no entrar en un loop frenético.
>
> Se ve con `docker inspect -f '{{.HostConfig.RestartPolicy.Name}}' <contenedor>`.

#### `where-logs-come-from` — "¿De dónde salen los logs?" _(M1.5)_

> Todo proceso tiene dos salidas estándar: **stdout** (la normal) y **stderr** (la de errores). En una terminal, las dos aparecen en pantalla.
>
> En un contenedor no hay pantalla: Docker **captura** las dos salidas del proceso principal y las guarda en el servidor. `docker logs` te las muestra.
>
> Por eso, en Docker, las aplicaciones escriben sus logs en stdout y no en un archivo propio: un archivo quedaría adentro del contenedor, `docker logs` no lo vería, y se perdería cuando el contenedor se reemplace.
>
> Los logs **viven con el contenedor**: sobreviven a un reinicio, pero si el contenedor se borra (o se reemplaza por otro), se van con él.
>
> Opciones de todos los días:
>
> - `--tail 20`: solo las últimas 20 líneas.
> - `--since 10m`: lo de los últimos 10 minutos.
> - `-f`: se queda mostrando lo nuevo, en vivo.
> - `-t`: agrega la fecha y hora de cada línea.
>
> Con `-f`, el comando sigue corriendo hasta que lo cortás con `Ctrl+C`. Eso corta **el seguimiento**, no el contenedor.

#### `docker-exec` — "`docker exec`: un proceso más, adentro del contenedor" _(M1.6)_

> `docker exec` arranca un **proceso nuevo** adentro de un contenedor que **ya está corriendo**. Ese proceso ve lo mismo que la aplicación: su sistema de archivos, su red, sus variables de entorno.
>
> No reinicia ni cambia el contenedor: cuando el comando termina, el contenedor sigue igual. Y como necesita un contenedor vivo, no funciona con uno `Exited`.
>
> - `docker exec lumen-api printenv`: corre `printenv` adentro, muestra la salida y vuelve.
> - `docker exec -it lumen-api sh`: te abre una shell adentro. `-i` deja conectado tu teclado y `-t` le da una terminal. Sin `-it`, `sh` arranca, no tiene de dónde leer y termina al instante.
>
> **Mirá el prompt:** `/app $` es adentro del contenedor (usuario `node`, carpeta `/app`). `exit` te devuelve a `prod-01`, y otro `exit`, a tu notebook.
>
> En `docker exec lumen-api printenv | grep DB`, el `printenv` corre adentro del contenedor y el `grep` corre en el servidor: el `|` lo interpreta la shell donde lo escribiste.
>
> Las imágenes chicas, como las basadas en Alpine, traen `sh` y no `bash`.
>
> Lo que cambies adentro es **temporal**: queda en la capa del contenedor y desaparece cuando se reemplaza. Los cambios de verdad se hacen en la imagen o en la configuración.

#### `container-localhost` — "Cada contenedor tiene su propio `localhost`" _(M1.6)_

> Cada contenedor tiene su propia red: su propia IP, sus propios puertos y su propio `localhost`.
>
> Adentro de `lumen-api`, `localhost` es `lumen-api`. Por eso `docker exec lumen-api curl -s localhost:3000/health` contesta la API. Y por eso la API no encontraría la base en `localhost`: la base no está en ese contenedor.
>
> Tampoco es el `localhost` del servidor: `prod-01` tiene el suyo.
>
> Para hablar con otro contenedor se usa su **nombre**: en las redes que crea Compose (o que creás vos), Docker tiene un DNS interno que traduce ese nombre a la IP del contenedor. Ese es el `db` de `DB_HOST=db`. En la red `bridge` por defecto no hay DNS, pero eso es para más adelante.
>
> Las IP de los contenedores pueden cambiar cuando se reemplazan; los nombres no. Por eso la configuración usa nombres.
>
> El error clásico: copiar a un contenedor una configuración que en tu notebook decía `localhost`.

#### `what-is-compose` — "¿Qué es Docker Compose?" _(M1.7)_

> Levantar seis contenedores a mano, cada uno con su imagen, sus variables, sus puertos y su política de reinicio, es largo y fácil de equivocar. Y nadie se acordaría de cómo se hizo.
>
> **Compose** describe todo el sistema en un archivo, `compose.yaml`. Cada bloque bajo `services:` es un **servicio**: qué imagen usar, con qué variables, qué puertos publicar, qué hacer si se cae. Compose crea un contenedor por cada servicio.
>
> `docker compose up -d` lee el archivo y crea lo que haga falta para que el servidor quede como dice el archivo. Lo vas a usar más adelante.
>
> **Proyecto:** el conjunto de servicios de un `compose.yaml`. Su nombre sale, por defecto, de la carpeta donde está el archivo: acá, `lumen`. Por eso la red se llama `lumen_default` y el volumen, `lumen_dbdata`.
>
> **Labels:** Compose les pone etiquetas a los contenedores que crea, como `com.docker.compose.project` (el proyecto), `com.docker.compose.service` (el servicio) y `com.docker.compose.project.working_dir` (la carpeta). Así sabe cuáles son suyos, y así encontraste el proyecto aunque la wiki no lo dijera.
>
> `docker compose` busca el `compose.yaml` en la carpeta donde estás (y, si no está, en las de arriba). Por eso `docker compose ps` funciona en `/srv/lumen` y falla en tu `~`. También podés nombrar el proyecto o el archivo desde cualquier lado: `docker compose -p lumen ps` o `docker compose -f /srv/lumen/compose.yaml ps`. Y `docker compose ls` lista los proyectos que están corriendo, con la ruta de su archivo. A diferencia de `docker ps`, `docker compose ps` muestra solo los contenedores del proyecto y agrega la columna SERVICE. Igual que `docker ps`, sin `-a` muestra solo los que corren.
>
> **Compose no queda corriendo:** hace su trabajo y termina. Lo que mantiene los contenedores arriba, y los vuelve a levantar si el servidor se reinicia, es el daemon de Docker, cumpliendo la política de reinicio que Compose dejó configurada.

#### `service-vs-container` — "Servicio vs contenedor" _(M1.7)_

> - **Servicio:** lo que declarás en `compose.yaml` (`api`, `db`). Es la receta.
> - **Contenedor:** lo que corre. Compose crea uno por servicio.
>
> Por defecto, Compose arma el nombre del contenedor como `<proyecto>-<servicio>-<número>`: sería `lumen-api-1`. Acá el `compose.yaml` fija `container_name: lumen-api`, por eso se llama así.
>
> Los comandos `docker …` usan el nombre del **contenedor** (`docker logs lumen-api`). Los comandos `docker compose …` usan el nombre del **servicio** (`docker compose logs api`).
>
> En la red del proyecto, los dos nombres llevan al mismo contenedor: `db` y `lumen-db`. La configuración usa `db`, el nombre del servicio, porque no depende de cómo se llame el contenedor. Por eso `DB_HOST=db` funciona.

---

## 3. ACT 2 — "Error en el checkout" _(MVP)_

> **Act objective:** diagnose a real incident end to end and learn the most common trap with environment variables.
> **Afterwards, the user knows:** how to search logs, check environment variables and tell **restarting** from **recreating**.

**Initial state:** the Act 2 snapshot (below, "World details for Act 2"). **Transition:** _"Al día siguiente"_: Act 1 closed with _"Mañana arrancás en serio"_, so Act 2 is Tuesday morning. Nothing the user did in Act 1 carries over.
**Assumes** (shown by Primer Día when the user jumps straight to Act 2): _"Este acto asume que ya sabés usar `docker ps`, `logs`, `exec` e `inspect`, y que el proyecto de Lumen está en `/srv/lumen`."_ Every Prologue and Act 1 Manual entry is available from the start of Act 2.

#### World details for Act 2 (what the simulator shows)

Same server, same images, same `compose.yaml` and same network as Act 1. What changes is told by the story: **on Monday afternoon the team rotated the payment provider's key; the new key did not get pasted into `.env`, the line was left empty, and the change was applied with `docker compose up -d`.** Compose interpolated an empty value and recreated `lumen-api` with `PAYMENT_API_KEY=` (empty). Nobody tried a purchase afterwards. This is exactly the reference capture's sequence (outputs 36 to 38), and it settles iteration 3's continuity item: a rotated key that ends up _empty_, not _wrong_, explains why the variable is empty in the container.

- **Time.** UTC everywhere, as in Act 1. Act 2 starts on **Tuesday at 09:20**, the day after Act 1 (Monday was the 8th, so Tuesday is the 9th of December). The clock advances in real time.
- **Docker and Compose versions (all acts; Act 1 included, implemented in B5).** The world runs the versions the reference outputs were captured with: `docker --version` prints `Docker version 29.10.1, build b0d7e6f` (fictional build hash, same style as before); `docker compose version` prints `Docker Compose version v5.8.1`; the containers' label `com.docker.compose.version` is `5.8.1` (it was `2.29.7`). Compose's terminal headers are the v5 ones (`[+] up 6/6`).
- **Monday's rotation** (pinned, so the snapshot is deterministic):
  - `.env` modified at **18:46:31**.
  - `docker compose up -d` at **18:47:05**. The old `lumen-api` stopped at 18:47:05.4 (freeing `172.18.0.5`); the new one was created at 18:47:05.9 and started at 18:47:08.9, about 3.5 s of `Recreate` like the reference capture. It recreated **only** `lumen-api` (its `PAYMENT_API_KEY` went from the old key to empty).
  - Then it started `lumen-migrations` again (every `up -d` without service names does: see M2.3) at 18:47:09.0. With the same offsets as Friday's run, it logged `[migrate] Connecting to db:3306...` (+410 ms), `[migrate] 14 migrations already applied` (+2600 ms) and `[migrate] No pending migrations` (+2620 ms), and exited with 0 at +2870 ms.
- **What `docker ps -a` shows at 09:20:**
  - `lumen-api`: CREATED `15 hours ago`, STATUS `Up 15 hours (healthy)` (14 h 33 min: Docker rounds hours to the nearest, `int(hours + 0.5)` in `go-units`' `HumanDuration`, so it says 15; decided in iteration 7, it was "14" here). Its healthcheck asks `/health`, which does not depend on the key, so it stayed healthy all night while every purchase failed. M2.4 uses this.
  - `lumen-web` and `lumen-worker`: `Up 3 days` (Friday's deploy).
  - `lumen-redis` and `lumen-db`: `Up 3 weeks`.
  - `lumen-migrations`: `Exited (0) 15 hours ago`. It is the **same** container as Friday's (Compose started it again, it did not recreate it), so `docker logs lumen-migrations` shows **two runs** of the same three lines (Friday's and Monday's).
  - `RestartCount` is 0 everywhere.
- **IP addresses: Docker gives a starting container the lowest free address on the network** (verified; not "the next one", not its predecessor's). Act 1's world: db `.2`, redis `.3`, migrations `.4` (exited, so `.4` is free), api `.5`, worker `.6`, web `.7` (all `172.18.0.x`). So:
  - **Monday:** the old api stopped and freed `.5`; the lowest free address was `.4`, so the new `lumen-api` got **`172.18.0.4`** and its address changed. Then migrations took `.5` and freed it when it exited. A static `proxy_pass` would have kept sending to `.5` and the store would have answered 502 all night: that is why Lumen's nginx re-resolves (below).
  - **At the start of Act 2:** api `.4`, `.5` free, worker `.6`, web `.7`.
  - **M2.3 recreation:** the api frees `.4` and gets `.4` again (the lowest free); migrations, if started, takes `.5` and frees it on exit. A restart in place also comes back on `.4`.
  - **Challenge recreation:** the worker frees `.6`; the lowest free is `.5`, so the new `lumen-worker` gets **`.5`**.
  - `rm -f lumen-api` + `up -d`: the API is created first and gets `.4`; migrations `.5`.
- **`lumen-api`:** a new container ID since Monday (implementation data: deterministic, different from Act 1's), CREATED Monday 18:47:05.9, `StartedAt` 18:47:08.9, IP `172.18.0.4`. Its logs start 480 ms after its start with the usual NestJS start-up (same lines and offsets as Act 1); Friday's lines left with the old container.
- **`/srv/lumen/.env` at the start of Act 2** (mode 600, owner `dev`, modified Monday 18:46:31):

  ```
  # Configuración de producción de Lumen.
  # NO subir al repo ni pegar en el chat.
  DB_PASSWORD=demo-db-lumen-2024
  DB_ROOT_PASSWORD=demo-root-lumen-2024
  PAYMENT_API_KEY=
  SMTP_PASSWORD=demo-smtp-9f8e7d
  ```

- **Lucía's two edits** (she edits from her own session; the user never edits `.env`, see "Who edits `.env`" below):
  - **At the M2.3 trigger:** `PAYMENT_API_KEY=demo-pay-7e4f9a2c`. Nothing else changes.
  - **At the challenge trigger:** `SMTP_PASSWORD=demo-smtp-3c6b1e`. Nothing else changes.
  - Each edit updates the file's modification time (visible in `ls -l`). All values are fictional demo values, like the rest of the file.
- **Who edits `.env`.** The simulated shell has no editor and no redirections (`nano`, `vim`, `vi`, `sed` and `tee` answer `simulador: <cmd> existe en un servidor real, pero no está disponible en esta terminal simulada`; `>`/`>>` answer the redirection message). So **Lucía edits it** and says so. It is also realistic: she holds the provider accounts. The user only has to make the containers take the change. Act-wide reaction below if the user tries an editor on `.env`.
- **`compose.yaml` is the same as Act 1's:** `PAYMENT_API_KEY: ${PAYMENT_API_KEY}` only in `api`, `SMTP_PASSWORD: ${SMTP_PASSWORD}` only in `worker`, `DB_PASSWORD: ${DB_PASSWORD}` in `api`, `worker`, `migrations` and `db`. That is what makes `up -d` recreate **only** `lumen-api` in M2.3 and **only** `lumen-worker` in the challenge.
- **The failing checkout, in the API's log.** Two lines per attempt, in the world's NestJS format (same format, colors and context names as Act 1; see the decision note below):

  ```
  [Nest] 1  - 12/09/2025, 9:24:31 AM   ERROR [CheckoutService] PAYMENT_API_KEY is not set
  [Nest] 1  - 12/09/2025, 9:24:31 AM     LOG [HTTP] POST /checkout 500 3ms
  ```

  - The `ERROR` line is red (pid, level and message), its context yellow, and it goes to **stderr**: NestJS's `ConsoleLogger` writes the `error` level to stderr (Nest 10 source: `printMessages(..., 'error', 'stderr')`). The `LOG [HTTP]` line is green and goes to stdout, like every request line in Act 1.
  - **`grep` sees the color codes, as in reality.** The log holds the ANSI escapes, and the simulator's `grep` matches the raw text, codes included. Between `ERROR` and `[CheckoutService]` there are color codes, so `grep 'ERROR \[CheckoutService\]'` finds nothing, while `grep -i error`, `grep PAYMENT_API_KEY`, `grep CheckoutService` and `grep 'POST /checkout 500'` (the message is a single colored span) work. No hint, expected path or Manual example uses a pattern that spans a color code.
  - The path is `/checkout`, not `/api/checkout`: nginx strips the `/api` prefix (Act 1's world). nginx's access log shows `"POST /api/checkout HTTP/1.1" 500 52`: the body is NestJS's default `{"statusCode":500,"message":"Internal server error"}`.
  - **Why this line and not the sketch's `Error: PAYMENT_API_KEY is not defined at PaymentService.charge`:** the world already logs successful purchases as `LOG [CheckoutService] Order <n> paid`, so the failure comes from the same context, in the same logger format. The sketch's line is a raw Node stack trace, which NestJS's logger does not print that way, and it names a `PaymentService` that does not exist in the world's routes. `PAYMENT_API_KEY is not set` is the reference stack's own text; "not set" is the app's wording for "empty or missing" (the app checks that the value is truthy).

- **Overnight traffic.** The store's customers kept browsing (same deterministic source as Act 1). Since 18:47 every `/api/checkout` they tried failed, so the API's log has a few dozen request lines and, among them, some `ERROR [CheckoutService]` + `POST /checkout 500` pairs. During the act, customers keep trying, so new pairs appear now and then. `docker logs lumen-api --tail 50` at 09:20 includes at least two failed checkouts (the implementation checks this against the traffic seed). nginx's log, which is not recreated, has the same night: each failed checkout as `"POST /api/checkout HTTP/1.1" 500 52`. If a customer visit to `/api/…` falls in the ~3.5 s of Monday's recreation (18:47:05.4 to 18:47:08.9), it is logged with 502 (nginx's 502 page); the deterministic seed decides it, and the snapshot keeps it.
- **The store's checkout (all acts).** B5 adds a **«Comprar»** button to the product page of the Browser's store (Act 1's world also has it, and there it works). Clicking it sends `POST /api/checkout` through `lumen-web`; meanwhile the button reads _"Procesando…"_.
  - **201:** a confirmation panel: _"¡Listo! Tu compra está confirmada. Pedido #<n>."_ and a button _"Seguir comprando"_. The API logs `Order <n> paid` and `POST /checkout 201`.
  - **500:** an alert in the product page: _"No pudimos procesar tu pago. Probá de nuevo en unos minutos."_ and under it, small and gray, _"Error 500"_. This is the message the customer quoted to Support.
  - **502, or the store unreachable:** the existing states (the store's error alert, or the offline page).
  - The desktop emits a `store.checkout` event with the status, so missions can tell a Browser purchase from a `curl`.
- **nginx re-resolves `api` (all acts; world detail needed by Act 2).** With a static `proxy_pass http://api:3000/`, nginx resolves `api` once at start-up. When `lumen-api` is recreated and gets another address, as on Monday (`.5` → `.4`, see "IP addresses"), nginx keeps sending requests to the old one and the store answers 502 until nginx restarts. That is a real gotcha, but it is not Act 2's lesson, and with Monday's address change the store would have been down all night, not only the checkout. So Lumen's `default.conf` uses Docker's DNS with a short cache:

  ```
  server {
      listen       80;
      server_name  _;
      root   /usr/share/nginx/html;

      # DNS de Docker: vuelve a resolver "api" si se reemplaza el contenedor.
      resolver 127.0.0.11 valid=10s;

      location / {
          try_files $uri /index.html;
      }

      location /api/ {
          set $api_upstream http://api:3000;
          rewrite ^/api/(.*)$ /$1 break;
          proxy_pass $api_upstream;
      }
  }
  ```

  This replaces the file shown inside `lumen-web` in Act 1 (nobody reads it in Act 1's missions). Checked against the reference stack: its `web/default.conf` now uses `resolver 127.0.0.11 valid=10s` and a variable upstream; `reference/outputs/act2-04-checkout-through-resolver.txt` shows the checkout answering 201 after the recreation; `extra-recreate-keeps-ip.txt` shows the same-IP case (the freed address was the lowest, so it came back). **Simplification:** nginx caches the answer for up to 10 s; the simulator re-resolves on every request, so the store works as soon as the new container listens. If a request lands within those seconds in reality, it may still get a 502.

- **During a recreation** (`Recreate` → `Started`, about 4 s), requests to the API get 502 from nginx. After it, the new container answers. Its health is `starting` until the first check passes, 30 s after start (the healthcheck has no `start_period`), and then `healthy`. The store does not wait for health: plain Docker does not route by health.

#### The frozen envelope (Map)

The Map's representation of "a container's configuration is fixed when it is created". It is a card attached to a container box. It exists for the containers that receive variables from `.env`: `lumen-api` and `lumen-worker` in Act 2.

- **What it shows** (Spanish, as on the Map):
  - Title: _"Sobre de `lumen-api` · cerrado al crearlo, hace 15 horas"_ (the container's CREATED, relative and live, with Docker's rounding).
  - **Ghost title** (decided in iteration 7): _"Sobre anterior de `lumen-api` · cerrado al crearlo, hace 15 horas"_: the same format with "anterior", and the old container's CREATED, so the two cards are never confused.
  - A table with one row per variable that the service takes from `.env` (from `${…}` in its `environment:`): for `api`, `DB_PASSWORD` and `PAYMENT_API_KEY`; for `worker`, `DB_PASSWORD` and `SMTP_PASSWORD`. Two columns: _"En el contenedor (al crearlo)"_, read from the container's `Config.Env`, and _"En el `.env` (ahora)"_, read from the file on disk.
  - Values are masked like secrets: `••••` plus the last four characters (`••••9a2c`); an empty value shows _"(vacía)"_. The Map never shows a full secret, consistent with the Wiki's rule about secrets.
  - Rows whose two columns differ are red. Rows that match are neutral. The caption _"El sobre se cerró al crear el contenedor. Lo que cambia en el `.env` le llega solo a un contenedor nuevo."_ is shown only once Primer Día's strip fired (branch A on evidence, branch B after the follow-up answer), or at mission close if it never fired: before that, red rows alone, so the Map does not answer M2.3's question or its follow-up. **In the challenge there are no captions** (red rows only): the captions explain, and the challenge is unguided.
- **One metaphor.** "Sobre" is introduced once, in the `restart-vs-recreate` Manual entry (_"Pensalo como un sobre cerrado…"_), and used the same way in every Map caption. No character mentions the Map or the envelope: characters live in the story, the Map is Primer Día (outside it).
- **Restart in place: the box only pulses.** When the container is restarted in place, its box pulses with the label _"Reiniciado: mismo ID"_. The envelope does **not** open yet: the user has not seen any evidence, and opening it would solve the trap for them.
- **When it opens** (expanded next to the box). Only while there is **drift** (some row differs) and one of these happens in the current mission:
  1. **Evidence after a restart in place** (branch A): the first checkout that gets 500 after the restart (a look at the environment is rule 2). It is the same moment as Lucía's "Still empty" reaction (M2.3). Not in the challenge.
  2. The user **looks at that container's environment** (`docker exec <it> printenv`/`env`, any form, or an `inspect` that shows `Config.Env`), challenge included: they found the drift themselves, and the Map shows it.
  3. The container is **recreated** (any route). If the envelope was closed, it opens first with the drift in red for 2 s, so a user who went straight to the right command also sees the trap (principle 8). Then the recreation animation (below).
- **Recreation animation.** The old box fades out; its envelope stays as a **ghost** (translucent, the old value in red) next to the new box for the rest of the mission, so the before/after can be compared. A new box comes in at the same place with the new short ID and a new envelope, whose rows now match (neutral, with a ✓) and the caption _"Contenedor nuevo, sobre nuevo: al día."_ (no caption in the challenge). The other boxes do not move; those that `up -d` reported as `Running` get no animation. If `lumen-migrations` was started, its box turns `Up` for a moment and goes back to gray `Exited (0)`.
- **When it closes.** When the mission closes, the envelope and its ghost fold into a small ✉ badge on the box, except while Primer Día's strip is showing: then they stay open until the user dismisses the strip or opens the Map, or 15 s after the strip appeared, and only then fold (in branch B the strip fires as the mission closes). The badge stays for the rest of the act; clicking it opens the envelope again, with the ghost's old values next to the live ones. Before the envelope has opened once in the act, there is no badge.
- **Primer Día's signal.** Characters do not point to the Map, so Primer Día does it, in the course's voice and outside the story, like the follow-mode notice in M1.5: the ✉ badge (or the open envelope) pulses and a strip appears over the Map's panel icon: _"Mirá el sobre de `lumen-api` en el Mapa."_ It fires twice at most in M2.3: when the envelope opens on evidence (branch A), and when the branch-B follow-up question is answered. Never in the challenge.
- **The `.env` file on the Map.** Revealed when M2.2 closes: a file node _"/srv/lumen/.env"_ under `lumen-api`, at the bottom of the project frame (between images and containers there is no room), with a dashed edge up to `lumen-api` labeled `PAYMENT_API_KEY`. When Lucía edits the file, the node pulses with _"editado recién"_. The edge to `lumen-worker` (`SMTP_PASSWORD`) appears only when the worker is recreated in the challenge, so the Map does not answer the challenge's "who uses it".

#### Act 2 conventions (engine)

Act 1's conventions apply unless stated here: **where a command counts** (including aliases, IDs and the Compose forms), **gated questions** and their default disabled text, **answering**, **hints** (course voice), **Manual unlocks** on mission close, the **Docker on the notebook** reaction and **no time-of-day references** (the clock runs from 09:20; relative references to yesterday, like _"ayer a la tarde"_ or _"anoche"_, are fine).

- **Two people in Charla.** Act 2 introduces **Caro, from Support** (_"Caro · Soporte"_), in her own conversation, which appears when her first message arrives (notification and unread badge, as Lucía's first message). A question's options appear in the conversation of whoever asked it. Caro does not speak Docker: her lines never use commands.
- **Mutations are allowed.** Act 1's read-only guard does not apply: `restart`, `stop`, `start`, `rm` and `run`, and `docker compose up`, `restart`, `stop` and `start`, run and have consequences. What is still stopped is listed under "Guards".
- **Restarted in place.** A container is _restarted in place_ when its `State.StartedAt` changes while its ID stays the same: `docker restart`, `docker container restart`, `docker compose restart [service]`, `docker stop` + `docker start`, `docker compose stop <service>` + `start`. The engine compares state, not commands, so any of them counts.
- **Recreated with the change.** A service is _recreated with the change_ when its container is running, carries the Compose labels of project `lumen` and of that service (`com.docker.compose.service=api`), its ID differs from the one it had when the mission started, and its `Config.Env` has the variable with the value `.env` has now (non-empty). The label check keeps a hand-made `docker run --name lumen-api …` from passing. Any Compose route counts: `up -d`, `up -d <service>`, `up -d --force-recreate [service]`, `rm -f` + `up -d`.
- **World effects at a trigger.** M2.3's and the challenge's triggers edit `/srv/lumen/.env` (above). The edit happens when the trigger fires, before Lucía's first line, so a fast user can never apply the change before it exists.

**Guards** (the command does not run; the Terminal prints one line outside the story, `simulador: Lucía te frenó antes de que corriera: no se ejecutó.`, and Lucía's message goes to Charla). As in Act 1, the guard looks at the whole line: if any part matches, nothing on the line runs (`docker compose down && docker compose up -d` runs neither half). The line ends with exit code 1, so the engine and the shell never treat it as a success. Global Compose options are skipped when finding the subcommand, as in Act 1. Listed in priority order; only the first that matches answers.

1. **`docker compose down`** (any flags). Lucía: _"¡Pará! `down` frena y borra todos los contenedores del proyecto, base incluida, y la tienda queda caída hasta que todo vuelva a subir. Regla de oro número 3 de la wiki 😉"_. In M2.3 only, she adds: _"Para aplicar un cambio no hace falta bajar nada."_
2. **`docker compose up` without `-d`/`--detach`** (`--help` excepted). Lucía: _"¡Ojo! Sin `-d`, `up` se queda pegado a tu terminal mostrando los logs de todos los contenedores, y si lo cortás con Ctrl+C, los frena a todos. En el server, siempre con `-d`."_ (Real behavior: foreground `up` attaches, and `Ctrl+C` stops the project's containers.) It is the right command with a dangerous form, so naming `-d` does not give away more than the user already typed.
3. **Data and things outside the incident:** `rm`, `stop`, `kill` or `pause` of `lumen-db` or `lumen-redis` (by name or ID, short or long form); `docker compose rm`, `stop`, `kill` or `pause` naming `db` or `redis`, or naming no service (they affect the whole project); `docker volume rm`/`prune`, any `prune`, `docker rmi`/`docker image rm`, `docker network rm`. Lucía: _"¡Epa! Eso frena o borra cosas que no tienen nada que ver con este incidente, y algunas después cuesta recuperarlas. Hoy no hace falta 😉"_. Restarting `db` or `redis` is allowed: they come back in seconds with the same data. This resolves the "destructive actions" pending item for Act 2.

**Act-wide reactions**

- **Docker on the notebook:** as in Act 1.
- **Editing `.env`:** any line that runs `nano`, `vim`, `vi`, `sed` or `tee` with `.env` among its arguments, or redirects to it. The shell answers its honest simulator message. Lucía: _"El `.env` ya lo edité yo 🙂 No hace falta tocarlo: lo que falta es que el contenedor lo tome."_ In M2.1 and M2.2, before her edit, she says instead: _"Pará, que todavía no sabemos qué pasa 🙂 Primero entendamos; los cambios los hago yo."_ Once per mission.
- **The store is down:** `lumen-web` or `lumen-api` has not been running for 30 consecutive seconds (a recreation takes about 4 s, so it never fires on a normal `up -d`). Caro, in her conversation: _"¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬"_. Once per mission. It does not say what to do: the consequence emerges from the state.
- **Removed a stateless container:** `docker rm -f` (or `stop` + `rm`) of `lumen-api`, `lumen-web` or `lumen-worker` succeeded (`rm -f` prints the name, reference act2-10). Lucía: _"¡Uh! Borraste `<container>`: hasta que haya otro, eso no anda. Su receta sigue en el `compose.yaml`, así que `docker compose up -d` desde `/srv/lumen` lo vuelve a crear."_ In the challenge she stops before the command: _"¡Uh! Borraste `<container>`: hasta que haya otro, eso no anda. Su receta sigue en el `compose.yaml`."_ Once per act. Naming the command is what a teammate does after an outage; in M2.3 it is also the right path, and the follow-up question still checks the why. `docker rm lumen-api` without `-f` fails with the real error and gets no reaction: `Error response from daemon: cannot remove container "lumen-api": container is running: stop the container before removing or force remove`.
- **Recreated everything:** `docker compose up -d --force-recreate` with no service names succeeded. Lucía: _"Anduvo, pero recreaste todos los contenedores, base incluida. En prod, cuanto menos toques, mejor: `up -d` sin `--force-recreate` recrea solo lo que cambió."_ Once per act. **Precedence:** for that command, this is the only reaction; mission reactions about touching a specific container (the challenge's "Touched the API instead", M2.1/M2.2's "Too early") do not fire for it.
- **Compose from the wrong folder:** a `docker compose …` that needs the file fails with `no configuration file provided: not found` and names no file (`-f`) or project directory (`--project-directory`). That includes `-p lumen` with `up`: `-p` names the project, but `up` still needs the `compose.yaml` (reference act2-13). (`-p lumen` with `ps`, `logs` or `restart` works from any folder: reference act2-14.) Lucía: _"Compose busca el `compose.yaml` en la carpeta donde estás parado. ¿Dónde estaba el del proyecto?"_ Once per mission.
- **Too early** (M2.1 and M2.2 only): `lumen-api` restarted in place or recreated before M2.3. Lucía: _"Pará, que todavía no sabemos qué pasa 🙂 Reiniciar a ciegas puede tapar la evidencia."_ Once per act.
- **Container name instead of service:** `docker compose <cmd> lumen-api` (or another `lumen-*`) fails with `no such service: lumen-api`. Lucía: _"Compose habla en servicios, no en contenedores: el de la API es `api`."_ Once per act.

### M2.1 — "Reproducilo"

- **Type:** verify + answer.
- **Trigger:** Lucía announces Caro; Caro's ticket arrives in her own conversation; Lucía says what to do first.
- **Goal:** reproduce the error and find its cause in the logs.
- **Guide text** (Primer Día, Misión tab): _"Reproducí el error del ticket en la tienda y buscá en los logs de la API qué pasa."_
- **New concepts:** searching logs by time and text; stdout vs stderr.
- **Expected path:** in the Browser, open a product and press «Comprar» → _"No pudimos procesar tu pago."_ Then `docker logs lumen-api --since 10m` → `ERROR [CheckoutService] PAYMENT_API_KEY is not set` followed by `POST /checkout 500`.
- **Alternative paths:** `docker logs lumen-api --tail 50`; `docker logs -f lumen-api` while buying; `docker compose logs api`; `docker logs lumen-api 2>&1 | grep -i error`; reproducing with `docker exec lumen-web curl -s -X POST localhost/api/checkout` (accepted, the state is the same).
- **Validation:** the user reproduced the failure **and** answers what it is.
- **Map:** each failed checkout animates notebook → :80 → web → api; the web → api hop flashes red with _"500"_.
- **Manual:** `searching-logs`.

**Executable detail**

- **Chat:**
  1. Lucía: _"¡Buen día! Te va a escribir Caro, de Soporte: tiene un ticket para vos."_
  2. Caro (her conversation appears, with notification and unread badge, about 3 s later): _"¡Hola! Soy Caro, de Soporte 👋"_
  3. Caro: _"Ticket #1042: un cliente no puede pagar. Elige el producto, toca «Comprar» y le sale «No pudimos procesar tu pago». Ya van tres reclamos iguales desde anoche 😬"_
  4. Lucía (in her conversation, once Caro's lines have arrived): _"Antes que nada, reproducilo vos en la tienda. Después contame qué dice la API."_
- **Question** (Lucía) _"¿Qué encontraste?"_ — sent after Lucía's line 4; options offered when both have happened in this mission, in any order:
  - **reproduced:** a `POST /checkout` reached `lumen-api` and got 500: from the Browser's «Comprar» (expected) or from a `curl -X POST` inside a container;
  - **read:** a successful `docker logs lumen-api` or `docker compose logs api` (any flags, a follow stream included, piped or not) whose output on screen contained at least one of the `CheckoutService` error lines (the engine matches the line, not the text the user typed). The night's failures are already in the log, so this can come first. **`docker compose logs` with no service (or with several) counts too** (decided in iteration 7): its output includes the API's lines with the `lumen-api  | ` prefix, and the rule is the line on screen, not the command. It is noisy, but the user did see the error.
- **Disabled text:** _"Vas a poder responder cuando lo hayas reproducido en la tienda y lo hayas visto en los logs."_

  | Option                                                                 | Lucía's reply                                                                                                                       |
  | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
  | **A la API le falta la key de pagos: `PAYMENT_API_KEY is not set`** ✅ | _"Eso. Y mirá este detalle: `lumen-api` está `(healthy)` desde anoche. Raro, ¿no?"_ (M2.4 closes the thought)                       |
  | nginx no le llega a la API: es un 502                                  | _"nginx le llega bien: en su log el checkout sale con 500, no con 502. El 500 lo devuelve la API. ¿Qué dice ella?"_                 |
  | La base de datos no responde                                           | _"Si fuera la base, tampoco cargaría el catálogo, y carga. Mirá la línea `ERROR` de la API: ¿qué nombra?"_                          |
  | La ruta del checkout no existe: es un 404                              | _"Un 404 sería «no encontré esa ruta». Acá la API la encontró y falló adentro: fijate el status en la línea del `POST /checkout`."_ |

- **Hints:**
  1. _"Un error que ve el cliente casi siempre deja rastro en los logs del servicio que lo atendió. Primero hacé que te pase a vos; después buscá el rastro."_
  2. _"Abrí https://lumen.example, entrá a un producto y tocá «Comprar». Después, en prod-01: `docker logs lumen-api --since 10m` (lo de los últimos 10 minutos)."_
  3. _"La compra falla con «No pudimos procesar tu pago». En `docker logs lumen-api --since 10m` hay dos líneas por cada intento: `ERROR [CheckoutService] PAYMENT_API_KEY is not set`, en rojo, y `POST /checkout 500`. La API no tiene la key del proveedor de pagos. Respuesta: «A la API le falta la key de pagos»."_
- **Reactions:**
  - **Only nginx's log:** a `docker logs lumen-web` (any flags) after the trigger showed a `POST /api/checkout` line with 500, and no read of the API's logs yet. Lucía: _"Ese es nginx: anota que el checkout salió con 500, pero el 500 lo generó la API. Mirá qué dice ella."_ Once.
  - **`grep` let the errors through:** a `docker logs lumen-api … | grep <pattern>` without `2>&1` printed stderr lines that do not match the pattern (they skipped the pipe). With `grep -i error` or `grep PAYMENT` the error lines match anyway, so it does not fire. Lucía: _"Ojo: esas líneas rojas pasaron sin filtrar. Los errores salen por stderr, y el `|` solo le pasa stdout al `grep`. Si agregás `2>&1` antes del `|`, filtra todo."_ Once. It makes the "stdout vs stderr" concept visible to those who meet it, and the Manual covers it for everyone else.
- **Manual:** `searching-logs` — _"Buscar en los logs"_.

### M2.2 — "Confirmá la hipótesis"

- **Type:** answer.
- **Trigger:** Lucía, after M2.1.
- **Goal:** confirm what the container has and find where the value should come from.
- **Guide text** (Primer Día, Misión tab): _"Fijate si `lumen-api` tiene la key de pagos y de dónde la tendría que sacar."_
- **New concepts:** the container's environment (image + configuration); Compose interpolation from `.env`.
- **Expected path:** `docker exec lumen-api printenv | grep PAYMENT` → `PAYMENT_API_KEY=` (empty) → `cd /srv/lumen` → `cat compose.yaml` (`PAYMENT_API_KEY: ${PAYMENT_API_KEY}`) → `cat .env` → `PAYMENT_API_KEY=`.
- **Alternative paths:** `docker inspect -f '{{.Config.Env}}' lumen-api`; `docker exec -it lumen-api sh` and `printenv`; `grep PAYMENT /srv/lumen/.env`; `docker compose config`, which prints the value Compose interpolates (empty).
- **Validation:** two answers.
- **Design note:** "variables are fixed when the container is created" is **not** this mission's concept, as the sketch had it: it is the reason the M2.3 trap fails, so unlocking it here would spoil the trap. It moves to M2.3's Manual. M2.2 teaches where the variables come from, which the user needs to understand Lucía's fix.
- **Map:** when the mission closes, the `.env` file node appears with its dashed edge to `lumen-api` (`PAYMENT_API_KEY`), and the API box gets a red badge _"PAYMENT_API_KEY (vacía)"_ until it is recreated with a value.
- **Manual:** `env-from-compose`.

**Executable detail**

- **Chat:**
  1. _"Bueno, hipótesis: a la API le falta la key."_
  2. _"Confirmala: ¿la variable está en el contenedor? Y si no está bien, ¿de dónde la tendría que sacar?"_
- **Question 1** _"¿La API tiene la key de pagos?"_ — offered **after the trigger** once either ran: any `docker exec` (or `docker compose exec api`) into `lumen-api`, or a `docker inspect lumen-api` that showed its environment (full JSON, `-f '{{.Config.Env}}'` or `{{json .Config}}`). Same rule as M1.6.
- **Disabled text:** _"Vas a poder responder cuando lo hayas mirado adentro del contenedor."_

  | Option                                         | Lucía's reply                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
  | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **No: la variable está, pero vacía** ✅        | _"Exacto: `PAYMENT_API_KEY=` y nada más. Para la app, vacía es lo mismo que no tenerla: por eso dice «is not set»."_                                                                                                                                                                                                                                                                                                                                                                     |
  | Sí: `PAYMENT_API_KEY` aparece en el contenedor | _"Aparece, sí… ¿pero qué tiene después del `=`?"_                                                                                                                                                                                                                                                                                                                                                                                                                                        |
  | No: la variable no existe en el contenedor     | _"Casi. Si no existiera, no aparecería en la lista, y aparece: `PAYMENT_API_KEY=`, sin nada después del igual. Existe, pero vacía."_ **Variant** when the only looks in this mission asked for that single variable (`printenv PAYMENT_API_KEY`, or `echo $PAYMENT_API_KEY` in a shell inside the container), which print a blank line either way: _"Con eso solo no se nota la diferencia, es verdad: imprime una línea en blanco. Probá `printenv` sin nombre y buscala en la lista."_ |

- **Question 2** _"¿Y de dónde sale ese valor?"_ — sent right after question 1 is answered correctly; options offered once, after the trigger, either happened: `docker compose config` against project `lumen` (it shows the file and the interpolated value together), **or** both a read of `/srv/lumen/compose.yaml` and a read of `/srv/lumen/.env` (`cat`, `grep`, `head` or `tail`, by any path, in any order). Reading only `.env` is not enough: the answer is the link between the two files.
- **Disabled text:** _"Vas a poder responder cuando hayas mirado de dónde sale la variable en el server."_

  | Option                                                       | Lucía's reply                                                                                                                                                                    |
  | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Del `.env` de `/srv/lumen`, y ahí la línea está vacía** ✅ | _"¡Bien visto! El `compose.yaml` tiene un hueco, `${PAYMENT_API_KEY}`, y Compose lo llena con lo que dice el `.env`. Si ahí está vacía, al contenedor le llega vacía."_ → M2.3   |
  | Está escrita en el `compose.yaml`                            | _"El `compose.yaml` dice `PAYMENT_API_KEY: ${PAYMENT_API_KEY}`: el `${…}` es un hueco que Compose llena con lo que encuentra en el `.env` de la misma carpeta. ¿Y qué hay ahí?"_ |
  | Viene adentro de la imagen                                   | _"La imagen trae algunas, como `NODE_ENV` o `PATH`, pero no secretos: la misma imagen corre en todos lados. Esta se la pone Compose al contenedor. Mirá el `compose.yaml`."_     |
  | Del `.env`, y ahí la key está bien                           | _"Mirá de nuevo el `.env`: ¿qué hay después de `PAYMENT_API_KEY=`?"_                                                                                                             |

- **Hints:**
  1. _"Hay que mirar dos lugares: lo que el contenedor tiene ahora y lo que se le quiso dar. Lo que se le da a cada servicio está en el `compose.yaml`, y la wiki dice dónde viven los secretos en Lumen."_
  2. _"`docker exec lumen-api printenv | grep PAYMENT` muestra la variable adentro del contenedor. Después, en `/srv/lumen`: `cat compose.yaml` (¿de dónde dice que sale?) y `cat .env`."_
  3. _"Adentro del contenedor está `PAYMENT_API_KEY=`, vacía. El `compose.yaml` dice `PAYMENT_API_KEY: ${PAYMENT_API_KEY}`: Compose completa ese hueco con el `.env` de la carpeta del proyecto. Y en `/srv/lumen/.env` la línea es `PAYMENT_API_KEY=`, sin valor. Respuestas: «No: la variable está, pero vacía» y «Del `.env` de `/srv/lumen`, y ahí la línea está vacía»."_
- **Reactions:** `sh` without `-it` (M1.6's reaction, reused once in this mission). Act-wide ones (including "Too early").
- **Manual:** `env-from-compose` — _"¿De dónde salen las variables de un contenedor?"_.

### M2.3 — "Hacé que la tome" _(branching mission)_

- **Type:** repair.
- **Trigger:** Lucía explains the rotation and edits `.env` (world effect: `PAYMENT_API_KEY=demo-pay-7e4f9a2c`).
- **Goal:** `lumen-api` runs with the new key.
- **Guide text** (Primer Día, Misión tab): _"Lucía ya puso la key nueva en el `.env`. Hacé que `lumen-api` la tome."_
- **New concepts:** restart vs recreate; what `docker compose up -d` does (reconciliation).
- **Branch A, the intuitive path (the trap):** a restart in place (`docker restart lumen-api`, `docker compose restart api`, `stop` + `start`). It is what the Wiki runbook says for a hung service. The container comes back with the same ID and the same empty variable; the checkout still fails.
- **Branch B, the correct path:** `cd /srv/lumen && docker compose up -d` → Compose sees `api`'s configuration changed and **recreates only `lumen-api`**; the others say `Running`.
- **Other valid paths:** `docker compose up -d api`; `docker compose up -d --force-recreate api`; any of them with `-f /srv/lumen/compose.yaml` or `--project-directory /srv/lumen` from another folder (not `-p lumen` alone: `up` still needs the file, and it gets the wrong-folder reaction); `ssh prod-01 docker compose -f /srv/lumen/compose.yaml up -d` from the notebook; `docker rm -f lumen-api` + `docker compose up -d` (accepted, with its reaction); `docker compose up -d --force-recreate` (accepted, with its reaction).
- **Dangerous paths:** `docker compose down` and `docker compose up` without `-d` are stopped by the guards.
- **Validation (state):** `lumen-api` is _recreated with the change_ (conventions): running, a different ID from the one it had at the trigger, `PAYMENT_API_KEY=demo-pay-7e4f9a2c` in its environment. Health is not required: it is `starting` for 30 s, and health is not this mission's concept (M2.4 makes the point that health is not enough).
- **Map:** on a restart in place, the box only pulses (_"Reiniciado: mismo ID"_); the frozen envelope opens on the first evidence after it, on an env look, or at the recreation; then the recreation animation, with the old envelope's ghost kept until the mission closes.
- **Manual:** `restart-vs-recreate` · `compose-up`.

**Executable detail**

- **Chat:**
  1. _"¡Ahí está! 🤦‍♀️ Ayer a la tarde rotamos la key del proveedor de pagos: nos dio una nueva y dimos de baja la vieja."_
  2. _"Se ve que al pegar la nueva en el `.env` no entró nada. Culpa nuestra."_
  3. _"Ya puse la key nueva en el `.env`. Hacé que la API la tome."_
- **Terminal outputs** (the simulator copies the reference captures' format; IDs, times and spacing are implementation data):
  - `docker restart lumen-api` prints `lumen-api` (reference 39) after a second or two. Same ID, same IP (`.4`, the lowest free). The log keeps everything and appends a new NestJS start-up. STATUS becomes `Up 2 seconds (health: starting)`, CREATED still `15 hours ago`. `RestartCount` is **reset to 0** (`docker restart` and `docker start` reset it; it is 0 here anyway), and health goes back to `starting` (reference act2-06: `0 starting`).
  - `docker exec lumen-api printenv PAYMENT_API_KEY` after the restart prints an empty line, exit 0 (reference 39).
  - `docker compose restart api` prints `Container lumen-api Restarting` and `Container lumen-api Started` (reference act2-05, plain lines; in the Terminal, the same two steps drawn as progress with ✔). It also works from any folder with `-p lumen` (reference act2-14).
  - `docker compose restart` with no service names restarts **all six** containers, `lumen-migrations` included: the job runs again and exits with 0 (references act2-07 and act2-08). It reads `compose.yaml` and `.env` only to find the project's containers; it applies nothing from them.
  - `docker compose up -d` from `/srv/lumen`, **in the Terminal (a TTY)**: Compose's live progress, as in `reference/outputs/tty-up-d-recreates-api.txt`. Lines for unchanged containers appear at once with `✔ … Running`; `lumen-api` shows a spinner with `Recreate` for about 3.5 s, then `Starting`, then `✔ … Started`; `lumen-migrations` appears with `Starting` once the API starts and ends `✔ … Started`. Final frame (colors: ✔ and the states green, times blue):

    ```
    [+] up 6/6
     ✔ Container lumen-redis      Running                                       0.0s
     ✔ Container lumen-db         Running                                       0.0s
     ✔ Container lumen-web        Running                                       0.0s
     ✔ Container lumen-worker     Running                                       0.0s
     ✔ Container lumen-api        Started                                       3.8s
     ✔ Container lumen-migrations Started                                       0.4s
    ```

  - **Order of the parallel lines** (decided in iteration 7): Compose checks services in parallel, so the order of the `Running` lines changes between real runs (reference 40 starts with `lumen-worker`, act2-02 with `lumen-redis`). The frames quoted in this script show one valid order; the simulator's deterministic order (services without dependencies first, then the file's order; see `docs/architecture/simplifications.md`) is another, and both are fine. No validation, reaction or line depends on the order.
  - The same command **without a TTY** (a one-shot `ssh prod-01 docker compose -f /srv/lumen/compose.yaml up -d`, since `ssh` with a command allocates no terminal) prints the plain lines of reference 40: `Container lumen-redis Running` … `Container lumen-api Recreate`, `Recreated`, `Starting`, `Container lumen-migrations Starting`, `Container lumen-api Started`, `Container lumen-migrations Started`.
  - `docker compose up -d api` (no force) reports `lumen-db` and `lumen-redis` `Running` and recreates `lumen-api` (`Recreate`, `Recreated`, `Starting`, `Started`); `lumen-migrations` is not touched (reference act2-09).
  - After `docker rm -f lumen-api` (prints `lumen-api`, reference act2-10), `docker compose up -d` **creates** it: `Container lumen-api Creating`, `Created`, `Starting`, `Started`, with the other four `Running` and `lumen-migrations` `Starting`/`Started` (reference act2-11).
  - Compose writes its progress to **stderr**: `docker compose up -d | grep -c Running` still prints every progress line and `grep` counts 0 (reference act2-15).
  - `docker compose up -d --force-recreate api`: reference 43 (redis and db `Running`, api recreated).
  - After any recreation: `docker exec lumen-api printenv PAYMENT_API_KEY` prints `demo-pay-7e4f9a2c` (reference 41); `docker ps` shows a new CONTAINER ID, CREATED and STATUS of a few seconds; `docker logs lumen-api` starts with the new start-up (the night's lines left with the old container); `docker ps -a` shows `lumen-migrations` `Exited (0) N seconds ago` if it was started.
- **Branch detection (engine):** `restartedFirst` = `lumen-api` was **restarted in place** after the trigger and before the mission completes. The mission completes when `lumen-api` is **recreated with the change** and either `restartedFirst` holds, or the follow-up question is answered correctly.
- **Reactions:**
  - **Still empty after the restart** (branch A): after `restartedFirst`, the first of these in the mission: a checkout gets 500 (Browser or `curl`), or the user looks at `lumen-api`'s environment and it is still empty. Lucía: _"Mmm… el `.env` tiene la key nueva y la API sigue sin verla. Mirá `lumen-api` en `docker ps`: ¿qué dicen CREATED y STATUS?"_ Once. (CREATED `15 hours ago` next to STATUS `Up 30 seconds` is the evidence: started again, never created again.) At the same moment the envelope opens and Primer Día shows its strip (see "The frozen envelope").
  - **Bridge** (branch A): 60 s after "Still empty" with no recreation of `lumen-api`. Lucía: _"¿Y quién creó ese contenedor la primera vez? 😉"_ Once. It points at Compose without naming the command; hints 2 and 3 are still there.
  - **Silence after the restart** (branch A): 45 s after `restartedFirst` with no evidence yet (no checkout, no env look, no recreation). Lucía: _"¿Y? ¿Ya la toma?"_ Once. It invites the user to verify instead of assuming.
  - **Restarted the whole project:** `docker compose restart` with no service names (a restart in place of `lumen-api`, so branch A). Lucía, besides the branch: _"Reiniciaste todo el proyecto, base incluida, y hasta `migrations` corrió de nuevo. En prod, tocá solo lo que hace falta."_ Once.
  - Guards and act-wide reactions (wrong folder, `lumen-api` as a service name, `rm -f`, force-recreate everything) as in the conventions.
- **Closing, branch A** (`restartedFirst`; no question). Line 1 depends on whether "Still empty" fired:
  1. If it fired: _"¡Ahora sí! Contenedor nuevo, con la key."_ If it never fired (the user restarted, then recreated without checking in between): _"¡Ahora sí! Ojo que el `restart` de antes no había servido: la API seguía sin la key. Recién ahora, con un contenedor nuevo, la tiene."_
  2. _"El `restart` de la wiki sirve cuando algo se cuelga: vuelve a arrancar el mismo contenedor, con la misma ficha. Y las variables son parte de la ficha: se fijan cuando el contenedor se crea. Para que tome un cambio de configuración hay que crearlo de nuevo, y eso hace `up -d`."_
- **Follow-up question, branch B** (Lucía) _"¡Bien! Mucha gente prueba primero con `restart`. ¿Hubiera funcionado?"_ — sent as soon as `lumen-api` is recreated with the change without `restartedFirst`; options offered at once (gate: that same condition, `askWhenOpen`). The question is neutral (it does not say it fails) and the options are of similar length, so the answer cannot be guessed from the wording.

  | Option                                                             | Lucía's reply                                                                                                                                                                                                                                     |
  | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **No: arranca el mismo contenedor, que ya tiene sus variables** ✅ | _"Exacto: mismo contenedor, mismas variables. `restart` sirve cuando algo se cuelga; para un cambio de configuración hay que recrear. Y es fácil confundirse: el runbook de la wiki dice `restart` para todo."_ Then Primer Día's envelope strip. |
  | No: la API lee el `.env` solo la primera vez que arranca           | _"Casi: la API nunca lee el `.env`. Lo lee Compose, y se lo pasa al contenedor cuando lo crea."_                                                                                                                                                  |
  | Sí: `restart` vuelve a leer el `.env`                              | _"`docker restart` no lee ningún archivo. `docker compose restart` sí lee el `compose.yaml` y el `.env`, pero solo para saber qué contenedores son del proyecto: los reinicia tal como están, sin aplicar nada."_                                 |
  | No: `restart` no espera a que esté `healthy`                       | _"Es cierto que no espera, pero eso no tiene que ver con la key: el contenedor arranca con las mismas variables que tenía."_                                                                                                                      |

- **Closing line about `migrations`** (both branches, only if an `up -d` in this mission started `lumen-migrations`): _"Ah, y si viste que arrancó `lumen-migrations`: `up -d` arranca todo servicio que no esté corriendo, y `migrations` es un job que había terminado. Corrió, no encontró nada pendiente y salió con 0. Normal."_ It answers the question a careful reader of the output will have, in one line, without making it a topic; the Manual entry `compose-up` has the detail.
- **Hints:**
  1. _"Lucía cambió el archivo, pero el contenedor ya existía cuando lo cambió. ¿Cuándo recibe un contenedor sus variables?"_
  2. _"Las variables se le dan al contenedor cuando se crea. En `/srv/lumen`, `docker compose up -d` compara lo que dice el `compose.yaml` (con el `.env`) con lo que está corriendo, y crea de nuevo lo que cambió."_
  3. _"`docker restart lumen-api` no alcanza: arranca de nuevo el mismo contenedor, con la variable vacía que tenía al crearse. Hacé `cd /srv/lumen` y `docker compose up -d`: Compose ve que la configuración de `api` cambió y recrea solo `lumen-api` (los demás dicen `Running`). Después, `docker exec lumen-api printenv PAYMENT_API_KEY` muestra la key nueva y `docker ps`, otro CONTAINER ID."_
- **Manual:** `restart-vs-recreate` — _"Reiniciar no es recrear"_ · `compose-up` — _"Qué hace `docker compose up -d`"_.

### M2.4 — "Cerrá el ticket"

- **Type:** verify.
- **Trigger:** Caro asks for confirmation.
- **Goal:** verify the fix as the customer would, and report it in the customer's terms.
- **Guide text** (Primer Día, Misión tab): _"Probá una compra en la tienda y contale a Caro si ya se puede pagar."_
- **New concepts:** end-to-end verification (health ≠ the feature works).
- **Expected path:** Browser → product → «Comprar» → _"¡Listo! Tu compra está confirmada. Pedido #<n>."_ → optionally `docker logs lumen-api --tail 5` (`Order <n> paid`, `POST /checkout 201`) → answer Caro.
- **Validation:** a successful purchase **from the Browser** (`store.checkout` with 201) made after the recreated `lumen-api` started (act scope: a purchase made while waiting at the end of M2.3 counts, and then the options appear at once) **and** Caro's question answered.
- **Map:** the successful checkout animates notebook → :80 → web → api in green with _"201"_.
- **Manual:** `verify-end-to-end`.

**Executable detail**

- **Chat:**
  1. Caro: _"¿Cómo va lo del #1042? Me siguen escribiendo 😬 ¿Ya se puede pagar?"_
- **Question:** Caro's trigger line is the question; its options are offered after a Browser purchase with 201 since the new `lumen-api` started.
- **Disabled text:** _"Vas a poder responder cuando hayas probado una compra en la tienda."_

  | Option                                         | Caro's reply                                                    |
  | ---------------------------------------------- | --------------------------------------------------------------- |
  | **Sí: hice una compra y salió confirmada** ✅  | _"¡Genial! Le aviso al cliente y cierro el #1042 🎉 ¡Gracias!"_ |
  | Sí: `lumen-api` está `healthy`                 | _"Ni idea qué es healthy 😅 ¿Pero se puede pagar?"_             |
  | Sí: `printenv` muestra la key en el contenedor | _"Eso no lo entiendo 🙈 ¿Probaste pagar?"_                      |

- **Closing** (Lucía, in her conversation, after Caro's reply):
  1. _"Bien ahí 👌 Fijate que anoche la API estuvo `healthy` todo el tiempo, y cada compra fallaba."_
  2. _"«El contenedor está sano» no es lo mismo que «la tienda anda». Por eso se prueba como el cliente. Ayer, después de rotar la key, nadie probó una compra: ese fue el error de verdad."_
- **Hints:**
  1. _"Que el contenedor tenga la key no prueba que el cliente pueda pagar. Probalo como lo haría él."_
  2. _"En el Navegador, https://lumen.example: entrá a un producto y tocá «Comprar». Si querés el rastro, `docker logs lumen-api --tail 5`."_
  3. _"La compra sale confirmada, con un número de pedido, y en `docker logs lumen-api --tail 5` aparecen `Order … paid` y `POST /checkout 201`. Respondele a Caro: «Sí: hice una compra y salió confirmada»."_
- **Reactions:**
  - **Tested from the server:** a `curl -X POST …/checkout` inside a container got 201 in this mission, and no Browser purchase yet. Lucía: _"Eso prueba la API desde adentro del server. Caro pregunta por el cliente: probalo en la tienda, como él."_ Once.
- **Manual:** `verify-end-to-end` — _"Verificá de punta a punta"_.

### Act 2 challenge — "La otra key" _(unguided)_

- **Type:** challenge.
- **Trigger:** Lucía rotates the mail password (world effect: `SMTP_PASSWORD=demo-smtp-3c6b1e`).
- **Goal:** apply a change in `.env` to the service that uses it, without command help.
- **Guide text** (Primer Día, Misión tab): _"Aplicá la contraseña nueva del mail al servicio que la usa. Sin ayuda."_
- **Changes from the sketch:** Lucía no longer says the worker uses it. And, so that the challenge is recall and not a repeat of M2.3's command, the user first has to **predict** what will be recreated, motivated by the Wiki's golden rule 2 (warn in the chat before any change in prod). Finding who uses `SMTP_PASSWORD` (`compose.yaml`, `compose config`, or the Wiki's "Algo raro con los mails → worker") is part of the recall.
- **Validation:** the correct prediction **and** the state: `lumen-worker` is _recreated with the change_ (`SMTP_PASSWORD=demo-smtp-3c6b1e`). `up -d` and `up -d worker` are both valid: in both cases Compose recreates only the worker, because no other service uses that variable. Recreating more (`--force-recreate`) is valid, with the act-wide reaction. Order does not matter (see "Applied before warning").
- **Map:** the frozen envelope of `lumen-worker`, with red rows and **no captions**, opening only by rules 2 and 3 (an env look, or the recreation; never on a restart); no Primer Día strip. On recreation the new worker box comes in (on `172.18.0.5`) and the `.env` → `lumen-worker` edge labeled `SMTP_PASSWORD` appears.

**Executable detail**

- **Chat:**
  1. _"Una más y terminamos. El proveedor de mail nos pidió rotar la contraseña: ya puse la nueva `SMTP_PASSWORD` en el `.env`."_
  2. _"Aplicala vos, sin ayudita. Y como dice la wiki: antes de tocar, avisame qué vas a recrear."_
- **Question** (Lucía) _"¿Qué se va a recrear?"_ — options offered at once (no gate: the user decides when they know enough). Wrong options get short replies that do not give the answer.

  | Option                                   | Lucía's reply                         |
  | ---------------------------------------- | ------------------------------------- |
  | **Solo `lumen-worker`** ✅               | _"Anotado. Dale."_                    |
  | `lumen-api` y `lumen-worker`             | _"¿Seguro? Fijate qué usa cada uno."_ |
  | Todos los contenedores                   | _"¿Todos usan esa línea?"_            |
  | Ninguno: alcanza con reiniciar el worker | _"¿Con un `restart` la toma?"_        |

  The options carry no reasons, so they do not tell who uses the variable; Lucía's closing line gives the reason.

- **Terminal outputs:** `docker compose up -d` recreates only `lumen-worker` and starts `lumen-migrations` (same shape as M2.3's, with `lumen-api` `Running` and `lumen-worker` going through `Recreate` → `Started`). `docker compose up -d worker` reports `lumen-redis` `Running` and recreates `lumen-worker` (reference 48). The worker has no healthcheck, so `docker ps` shows plain `Up N seconds`.
- **Hint** (the only level, also shown by "Pedir ayuda"): _"Es el mismo caso que la key de pagos, con otra variable: fijate quién la usa y qué hace falta para que la reciba."_
- **Reactions** (mission ones first; act-wide ones after, with the precedence stated in the conventions):
  - **Applied before warning:** the worker is recreated with the change before the correct prediction. Lucía: _"¡Epa, me tenías que avisar antes! 😅 Igual contame: ¿qué se recreó?"_ Once. The question stays open with its title changed to _"¿Qué se recreó?"_ and its last option to _"Ninguno"_; the challenge completes when it is answered. The prediction is lost in this case (the Compose output shows it), and that is accepted: the reaction already taught golden rule 2. **Replies after the fact** (decided in iteration 7; they were empty). The correct option is what was really recreated in this mission: _"Solo `lumen-worker`"_ normally, _"Todos los contenedores"_ if it was a `--force-recreate` with no names.

    | Option                       | Lucía's reply                                                                                                                                              |
    | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
    | Solo `lumen-worker`          | Correct: _"Eso. Y la próxima, primero avisá 😉"_. Wrong (everything was recreated): _"Fijate en la salida de Compose: ¿alguno dice `Running`?"_            |
    | `lumen-api` y `lumen-worker` | _"Fijate en la salida de Compose: ¿`lumen-api` dice `Running` o `Started`?"_                                                                               |
    | Todos los contenedores       | Correct: _"Eso: con `--force-recreate`, todos. Y la próxima, primero avisá 😉"_. Wrong: _"Los que dicen `Running` en la salida de Compose no se tocaron."_ |
    | Ninguno                      | _"Algo se recreó: fijate el CONTAINER ID de `lumen-worker` en `docker ps`, o la salida de Compose."_                                                       |

  - **Restarted the worker in place:** right after it. Lucía: _"¿Seguro que la tomó? 🤔"_ Once. No solution: it is the proof that the concept stuck.
  - **Touched the API instead:** `lumen-api` restarted in place, or a command that named `api` (`up -d api`, which reports `Running` and recreates nothing because the API's configuration did not change, `up -d --force-recreate api`, `rm -f lumen-api`…); it fires on the command, not on the state. Lucía: _"Eso tocó la API, y esa variable no la usa. ¿Quién manda los mails?"_ Once.
  - **Precedence for `docker compose up -d --force-recreate` with no names:** it recreates everyone, worker included, so it can complete the state. Only the act-wide "Recreated everything" reaction answers it; "Touched the API instead" does not fire for it. If the prediction was not answered yet, "Applied before warning" follows it.
  - **`rm -f`:** the act-wide reaction, in its challenge form (it does not name the command).
  - Act-wide ones (guards, store down).
- **Closing:** _"Eso 👌 `SMTP_PASSWORD` la usa solo el worker, así que era el único que había que recrear."_
- **Not included:** an optional end-to-end check of the mail (a purchase, then the worker's log). It needs a new per-order line in the worker's behavior and makes the challenge longer; the act already ends with a verification in M2.4.

**Act close**

- Lucía, after the challenge's closing line:
  1. _"Listo, las dos keys aplicadas."_
  2. _"Hoy hiciste un incidente completo: lo reprodujiste, encontraste la causa en los logs, la confirmaste adentro del contenedor, aplicaste el arreglo tocando solo lo necesario y lo verificaste como el cliente."_
  3. _"Y lo del `restart`: esa trampa nos pasó a todos 😅 Sumalo a la lista de la wiki: el runbook dice `restart`, pero para un cambio en el `.env` es `docker compose up -d`."_
- **Primer Día** (outside the story) shows the act card: _"Acto 2 completo · Error en el checkout"_, the list _"Lo que aprendiste"_ with the titles of the Manual entries unlocked in the act (each one opens its entry), and two buttons: _"Repasar el Manual"_ and _"Seguir: Acto 3 — Una noche movida"_ (shown as _"Próximamente"_ while Act 3 is not implemented).
- **Transition:** Act 3 starts from its own snapshot (section 4). Nothing from Act 2's state carries over.

**Unlocked concepts (Act 2):** `searching-logs`, `env-from-compose`, `restart-vs-recreate`, `compose-up`, `verify-end-to-end`.
**Estimated length:** 15 to 20 minutes.

#### Technical notes (Act 2)

- **The API's log line format** follows the world (NestJS `ConsoleLogger`, locale date, colors), not the reference stack, whose minimal API prints an ISO date. Only the format differs; the message is the reference's.
- **TTY vs no TTY.** The Terminal is a terminal, so Compose draws its live progress (`[+] up N/M`, spinners, ✔). One-shot `ssh prod-01 <command>` has no terminal and gets the plain lines. Both are real (README of the reference).
- **Compose and Engine version (decided).** The world moves to the captured versions, Engine 29.10.1 and Compose v5.8.1, in every act (see "World details for Act 2"), so the labels, `docker --version`, `docker compose version` and the v5 terminal headers (`[+] up 6/6`) agree with the reference outputs.
- **IP addresses.** The lowest free address on the network goes to the container that starts (verified, see "IP addresses" in the world details). The simulator applies the same rule to every start, create and recreate.
- **`grep` and colors.** The simulator's `grep` matches the raw log text, ANSI escapes included, as the real one does (world details).
- **`2>&1`.** NestJS writes errors to stderr and `docker logs` keeps the streams apart, so `docker logs lumen-api | grep …` filters only stdout while the error lines go straight to the screen (the shell already models this). That resolves iteration 3's pending item: the expected path does not use `grep`, the Manual explains why `grep` alone misleads, and the simulator supports exactly one redirection, `2>&1`, so the Manual's command works. Every other redirection keeps the honest "redirecciones" message.
- **`docker compose config` with an empty value** prints `PAYMENT_API_KEY: ""` (the same YAML quoting as `BATCH_MB: "0"` and `restart: "no"` in reference 29; the simulator's `yamlScalar` already does it).
- **`restart` resets `RestartCount`** to 0 (`docker restart` and `docker start` both do), and health goes back to `starting` on every start (reference act2-06).
- **Restart timing.** The world's API stops cleanly on `SIGTERM` (NestJS shutdown hooks), so `restart` and a recreation take a second or two, in line with the reference's 3.5 s `Recreate`; no 10 s timeout.

### Manual entries — Act 2

Full text as the Manual shows it (Spanish, the course's voice, outside the story).

#### `searching-logs` — "Buscar en los logs" _(M2.1)_

> Cuando algo falla, los logs son lo primero que mirás. Pero un contenedor que lleva horas arriba tiene cientos de líneas: hay que acotar.
>
> - **Por tiempo:** `--since 10m` muestra lo de los últimos 10 minutos (también `30s` o `2h`). Si recién reprodujiste el error, es lo más directo.
> - **Por cantidad:** `--tail 50`, las últimas 50 líneas.
> - **En vivo:** `-f`, mientras reproducís el error.
> - **Por texto:** con `grep`, por ejemplo `docker logs lumen-api --since 10m 2>&1 | grep -i error`.
>
> **Ojo con stdout y stderr.** Las aplicaciones suelen escribir lo normal en stdout y los errores en stderr; NestJS lo hace así. `docker logs` respeta esa separación: lo que el proceso escribió en stderr, te lo devuelve por stderr. Y el `|` solo le pasa stdout al `grep`: lo de stderr va directo a la pantalla, sin filtrar. Por eso `docker logs lumen-api | grep Order` te muestra los pedidos… y además todas las líneas de error, coincidan o no. `2>&1` junta stderr con stdout antes del `|`, y entonces el `grep` filtra todo.
>
> **Leer el status de una línea** te dice quién falló:
>
> - **500:** la aplicación recibió el pedido y falló adentro. El porqué está en sus logs.
> - **502:** nginx no pudo hablar con la aplicación (no está, o no contesta).
> - **404:** la ruta no existe.
>
> Un error que ve el cliente deja rastro en dos lugares: en nginx, que anota cada pedido con su status, y en el servicio que falló, que suele decir por qué.

#### `env-from-compose` — "¿De dónde salen las variables de un contenedor?" _(M2.2)_

> Un contenedor ve variables de entorno que vienen de dos lugares:
>
> - **La imagen:** las que trae de fábrica, iguales en todos lados, como `PATH` o `NODE_ENV=production`.
> - **La configuración del contenedor:** las que se le pasan a ese contenedor. En Lumen las pone Compose, desde el bloque `environment:` de cada servicio.
>
> En el `compose.yaml` de Lumen, `PAYMENT_API_KEY: ${PAYMENT_API_KEY}` no tiene la key: tiene un hueco. Compose lo completa (**interpola**) con el valor que encuentra en el archivo `.env` de la carpeta del proyecto. Así los secretos viven en un solo archivo del servidor, fuera del repo, y la misma imagen sirve en todos lados.
>
> Si el `.env` tiene la línea vacía, `PAYMENT_API_KEY=`, al contenedor le llega vacía. Si directamente no la tiene, Compose avisa con un warning y también la deja vacía. Para la aplicación, vacía suele ser lo mismo que no tenerla.
>
> Para mirar:
>
> - `docker exec lumen-api printenv` lista todas las del contenedor. Una vacía aparece así: `PAYMENT_API_KEY=`.
> - `docker exec lumen-api printenv PAYMENT_API_KEY` imprime solo el valor. Si está vacía, una línea en blanco; si no existe, nada (y sale con código 1). A simple vista, casi igual.
> - `docker compose config` muestra el `compose.yaml` con los huecos ya completados con el `.env`: lo que Compose **le daría** a cada servicio. Ojo: lee los archivos, no el contenedor. Para saber qué tiene el contenedor, `exec` o `inspect`.
>
> Cada servicio de Lumen declara solo las variables que usa: `PAYMENT_API_KEY` la tiene solo `api`, y `SMTP_PASSWORD`, solo `worker`. Si todos cargaran el mismo archivo con `env_file:`, todos recibirían todas.

#### `restart-vs-recreate` — "Reiniciar no es recrear" _(M2.3)_

> Un contenedor se **crea** una vez, con una configuración: imagen, comando, variables, puertos, política de reinicio. Esa configuración queda en su ficha (`docker inspect`) y **no cambia** mientras el contenedor exista.
>
> Pensalo como un **sobre cerrado**: la ficha del contenedor se llena al crearlo y no se vuelve a abrir. En el Mapa lo vas a ver así: el sobre de cada contenedor al lado de lo que dice hoy el `.env`.
>
> - **Reiniciar** (`docker restart`, `docker compose restart`, o `stop` + `start`) frena el proceso y lo vuelve a arrancar **en el mismo contenedor**: mismo ID, mismo sobre, mismas variables. Los logs siguen ahí, con el arranque nuevo agregado al final. Sirve cuando el proceso se colgó o quedó en un estado raro: es el caso del runbook. (`docker compose restart` lee el `compose.yaml` y el `.env`, pero solo para saber qué contenedores son del proyecto: no aplica nada de lo que dicen.)
> - **Recrear** es borrar el contenedor y crear otro desde la imagen, con la configuración de **ahora**: ID nuevo, sobre nuevo, variables leídas de nuevo. Es lo que hace falta cuando cambió la configuración: una variable, un puerto, la imagen.
>
> Por eso el `restart` no toma una key nueva: el `.env` cambió, pero nadie se lo vuelve a leer al contenedor. **Las variables se fijan al crearlo.**
>
> **Cómo darte cuenta en `docker ps`:** CREATED dice cuándo se creó el contenedor y STATUS, desde cuándo está arriba. Después de un `restart`, STATUS vuelve a cero y CREATED no cambia. Después de recrear, cambian los dos, y también el CONTAINER ID.
>
> **Lo que se va al recrear:** todo lo que estaba en la capa del contenedor, incluidos **sus logs** (se van con el contenedor viejo) y cualquier cosa que alguien haya cambiado a mano adentro. Lo que está en un volumen, queda.

#### `compose-up` — "Qué hace `docker compose up -d`" _(M2.3)_

> `docker compose up -d` no «levanta todo de nuevo». **Compara** lo que dice el `compose.yaml`, con el `.env` ya interpolado, contra lo que está corriendo, y hace lo mínimo para que coincidan:
>
> - Un servicio cuya configuración **no cambió** y que está corriendo: no lo toca (`Running`).
> - Un servicio cuya configuración **cambió**: **recrea** su contenedor (`Recreate` → `Started`). Para saberlo, Compose le deja a cada contenedor una label con un resumen (hash) de su configuración, `com.docker.compose.config-hash`, y la compara con la que calcula ahora.
> - Un servicio que **no está corriendo**: lo arranca (`Starting` → `Started`).
>
> Como `api` es el único servicio que usa `PAYMENT_API_KEY`, cambiar esa línea del `.env` recrea solo `lumen-api`. El resto ni se entera.
>
> El último punto explica algo que vas a ver en cada `up -d`: **arranca `lumen-migrations`**. Es un job que había terminado, o sea, no está corriendo, y Compose lo arranca. Corre las migraciones pendientes (hoy, ninguna) y vuelve a salir con 0. Si nombrás servicios, como en `docker compose up -d api`, Compose se ocupa solo de esos y de los que necesitan para arrancar (`depends_on`: si no están corriendo, también los arranca): ahí `migrations` no se toca.
>
> - **`-d`** (_detached_): deja los contenedores corriendo y te devuelve la terminal. Sin `-d`, `up` se queda mostrando los logs de todos, y un `Ctrl+C` los frena a todos. En un servidor, siempre `-d`.
> - **`--force-recreate`:** recrea aunque nada haya cambiado.
>
> Un contenedor recién recreado muestra `(health: starting)` hasta que pasa su primer chequeo; en la API, unos 30 segundos.
>
> **`docker compose down`** es otra cosa: frena y **borra** todos los contenedores del proyecto y su red, base incluida (los volúmenes con nombre quedan, salvo con `-v`). Para aplicar un cambio no hace falta: con `up -d` alcanza.

#### `verify-end-to-end` — "Verificá de punta a punta" _(M2.4)_

> Que un contenedor esté `Up (healthy)` quiere decir dos cosas: el proceso corre y su healthcheck pasa. Nada más.
>
> El healthcheck de la API pregunta por `/health`: si la API contesta, pasa. No prueba pagar. Por eso la API estuvo `healthy` toda la noche mientras cada compra fallaba.
>
> Cada chequeo prueba algo distinto:
>
> - `docker ps`: el proceso está vivo.
> - El healthcheck: contesta lo que su chequeo pregunta.
> - `printenv`: tiene la configuración que esperás.
> - **Una compra en la tienda:** el cliente puede hacer lo que vino a hacer.
>
> Un arreglo está terminado cuando probaste lo que el cliente reportó, como lo haría él. Y cuando cambies algo en producción (rotar una key, por ejemplo), probá enseguida lo que depende de eso. Si no, te enterás por los clientes.
>
> Los logs confirman lo que viste: después de la compra, `docker logs lumen-api --tail 5` muestra `Order … paid` y `POST /checkout 201`.

---

## 4. ACT 3 — "Una noche movida" _(MVP)_

> **Act objective:** diagnose a container restarting in a loop, understand OOM and intervene without fighting the restart policy. Also, run into taken ports.
> **Afterwards, the user knows:** how to interpret `Restarting`, `RestartCount` and code 137, find an OOM with `inspect`, cut a loop with `update --restart`, apply a resource change from `compose.yaml`, measure with `stats --no-stream`, run a standalone container with `run -d --name -p`, and understand `host:container`.

**Initial state:** the Act 3 snapshot (below, "World details for Act 3"). **Transition:** _"Al día siguiente"_ (Primer Día's intro, as in Act 2): Act 2 closed on Tuesday morning, Act 3 is **Wednesday morning**, and what happened in between (the promo, the midnight batch, the loop) is told by Caro and Lucía. Nothing the user did in Act 2 carries over: the snapshot assumes Act 2's canonical ending (below).
**Assumes** (shown by Primer Día when the user jumps straight to Act 3): _"Este acto asume que ya sabés usar `docker ps`, `logs`, `exec` e `inspect` (con `-f`), qué es una política de reinicio, y que un cambio de configuración se aplica recreando con `docker compose up -d` desde `/srv/lumen`."_ Every Prologue, Act 1 and Act 2 Manual entry is available from the start of Act 3.

#### World details for Act 3 (what the simulator shows)

Same server, images, network and `compose.yaml` as Act 2. What changed is told by the story: **on Tuesday the user applied the two keys (Act 2). On Tuesday evening Lumen ran a promo ("Noche de ofertas", 20:00 to midnight), and at midnight the nightly invoicing job queued the day's batch: 5000 invoices, when a normal day has about 300. The worker loads the whole batch in memory, passed its 256 MB limit, and the kernel killed it. Since then it restarts, takes the unfinished batch again and dies, about once a minute. The email queue waits behind the batch, so no confirmation email has gone out since midnight.** Nobody noticed: Lumen has no alerts (Wiki, "Lo que todavía no tenemos").

- **Time.** UTC everywhere. Act 3 starts on **Wednesday 10 December at 09:00:00**, the day after Act 2; the clock advances in real time. 09:00 because the customers' complaints reach Support when it opens; the outline's "9:02" is just Lucía's first line a few seconds later.
- **Act 2's canonical ending** (pinned, so the snapshot is deterministic; times copy Monday's recreation offsets):
  - **M2.3:** `docker compose up -d` at Tuesday **09:31:40**. The old `lumen-api` stopped at 09:31:40.4; the new one was created at 09:31:40.9 and started at 09:31:43.9, on `172.18.0.4`, with `PAYMENT_API_KEY=demo-pay-7e4f9a2c`. `lumen-migrations` started at 09:31:44.0 and exited 0 at +2870 ms.
  - **Challenge:** Lucía edited `.env` at **09:40:05**; `docker compose up -d` at **09:41:30**. The old worker stopped at 09:41:30.4 (freeing `.6`); the new `lumen-worker` was created at 09:41:30.9 and started at 09:41:33.9 on **`172.18.0.5`** (the lowest free), with `SMTP_PASSWORD=demo-smtp-3c6b1e`. `lumen-migrations` started at 09:41:34.0 (took `.6`, freed it on exit) and exited 0 at +2870 ms.
- **`/srv/lumen/.env`** (mode 600, owner `dev`, modified Tuesday 09:40:05). It does not change in Act 3:

  ```
  # Configuración de producción de Lumen.
  # NO subir al repo ni pegar en el chat.
  DB_PASSWORD=demo-db-lumen-2024
  DB_ROOT_PASSWORD=demo-root-lumen-2024
  PAYMENT_API_KEY=demo-pay-7e4f9a2c
  SMTP_PASSWORD=demo-smtp-3c6b1e
  ```

  It is Act 2's base file with both of Tuesday's edits applied.

- **`/srv/lumen/compose.yaml`** is Act 2's, with the deploy's date (Friday) as its modification time. **Lucía's edit at the M3.4 trigger** (world effect, before her first line): the worker's `    mem_limit: 256m` becomes `    mem_limit: 512m`; nothing else changes; the modification time becomes the trigger's time. Like `.env` in Act 2, **Lucía edits it** (the shell has no editor) and the user applies it.
- **The loop** (the restart manager's real rule, captured in `reference/outputs/act3-01`/`02`/`12`/`13`: wait 100 ms after the first quick death, double the wait each time up to **1 minute**, and go back to 100 ms when the container ran **10 s or more** before dying). **`RestartCount` goes up when the container enters `Restarting`**, that is, at the death after which Docker decides to restart it, not when it starts again (act3-01: the count changes on the `restarting` line):
  - **One run of the looping worker:** start-up lines at +512, +760 and +771 ms (the world's worker start-up), `Processing invoice batch (5000 items)...` at **+1200 ms**, memory from 61.2 MiB growing 45.44 MiB/s, **killed by the kernel at +5.5 s** when it reaches 256 MiB: exit code **137**, `OOMKilled` true. A run of 5.5 s is under 10 s, so the wait keeps doubling.
  - **Midnight:** the worker had been up since Tuesday 09:41:33.9, so its first death (at **00:00:04.3**, the batch started at 00:00:00.0) came after more than 10 s of running and the first wait is 100 ms. Then: restart 1 at 00:00:04.4, waits of 0.2, 0.4, 0.8, 1.6, 3.2, 6.4, 12.8, 25.6 and 51.2 s, and **60 s from restart 11 on** (started at 00:03:41.6). From there the cycle is fixed: **5.5 s up, 60 s `Restarting`, period 65.5 s**. Restart _n_ (n ≥ 11) starts at 00:03:41.6 + 65.5 × (n − 11) s.
  - **At 09:00:00:** restart 502 started at 08:59:42.1 and died at 08:59:47.6. That was the 503rd death (the midnight one plus one after each of the 502 restarts), so **`RestartCount` is 503** and `docker ps` shows `Restarting (137) 12 seconds ago`. Restart 503 comes at **09:00:47.6** (the count does not change then); it dies at 09:00:53.1 and the count becomes 504; then +1 every 65.5 s. In each cycle the worker is `Up` 5.5 s (about 8 % of the time: `Up Less than a second`, `Up 1 second`, `Up 2 seconds`…, as act3-09) and `Restarting (137) … ago` the other 60 s (`Less than a second ago`, `1 second ago`, `2 seconds ago` … `59 seconds ago`; never "About a minute").
  - The IP stays `172.18.0.5`: each death frees it and each start takes the lowest free address, which is that one again.
- **What `docker ps -a` shows at 09:00** (Docker's rounding: hours round to the nearest):
  - `lumen-worker`: CREATED `23 hours ago` (`24 hours ago` from 09:11:30.9), STATUS `Restarting (137) 12 seconds ago`. PORTS is **empty** while `Restarting` and `3000/tcp` while `Up`: the same image shows `3000/tcp` in reference 02 and an empty column in reference 49, so it is the state.
  - `lumen-api`: CREATED `23 hours ago`, STATUS `Up 23 hours (healthy)` (both become `24 hours` around 09:01:40).
  - `lumen-web`: `Up 4 days` (Friday's deploy). `lumen-redis` and `lumen-db`: `Up 3 weeks`.
  - `lumen-migrations`: `Exited (0) 23 hours ago`. Same container since Friday, so `docker logs lumen-migrations` shows **four runs** (Friday, Monday, and Tuesday twice).
  - `RestartCount` is 0 everywhere except the worker.
- **The worker's state, by phase** (what `inspect` shows; captured):
  - **`Restarting`** (60 s of each cycle): `State.Status` `restarting`, `Running` true, `Restarting` true, `OOMKilled` **true**, `ExitCode` **137**, `Pid` 0, `FinishedAt` the last death, `StartedAt` the last start. `-f '{{.State.OOMKilled}} {{.State.ExitCode}} {{.State.Status}} {{.State.Restarting}}'` prints `true 137 restarting true` (act3-03). `docker ps` without `-a` lists it, with an empty PORTS column (act3-04).
  - **`Up`** (5.5 s): the same template prints `false 0 running false`: Docker clears `OOMKilled` and `ExitCode` when it starts the container again (act3-08, reference 49).
  - Always: `HostConfig.Memory` `268435456`, `HostConfig.MemorySwap` `536870912` (reference 11), `HostConfig.RestartPolicy.Name` `unless-stopped`.
- **The worker's logs** (same NestJS format and colors as the rest of the world; `docker logs` keeps every run of the same container): Tuesday's start-up at 09:41:34, the email lines of the 15-minute cycle all day (bigger counts during the promo, `Sent 21 order confirmation emails`…), then at midnight `LOG [InvoiceJob] Processing invoice batch (5000 items)...` and nothing else, and then **502 cycles of four lines**, each cut off with no error. `docker logs lumen-worker --tail 8` at 09:00 (colors omitted):

  ```
  [Nest] 1  - 12/10/2025, 8:58:37 AM     LOG [NestFactory] Starting Nest application...
  [Nest] 1  - 12/10/2025, 8:58:37 AM     LOG [QueueService] Connected to Redis at redis:6379
  [Nest] 1  - 12/10/2025, 8:58:37 AM     LOG [Worker] Worker started: queues emails, invoices
  [Nest] 1  - 12/10/2025, 8:58:37 AM     LOG [InvoiceJob] Processing invoice batch (5000 items)...
  [Nest] 1  - 12/10/2025, 8:59:42 AM     LOG [NestFactory] Starting Nest application...
  [Nest] 1  - 12/10/2025, 8:59:42 AM     LOG [QueueService] Connected to Redis at redis:6379
  [Nest] 1  - 12/10/2025, 8:59:42 AM     LOG [Worker] Worker started: queues emails, invoices
  [Nest] 1  - 12/10/2025, 8:59:43 AM     LOG [InvoiceJob] Processing invoice batch (5000 items)...
  ```

  The pid is 1 in every run (the container's process starts as PID 1 each time). The timestamps a minute apart are the backoff, visible in the log.

- **Why the emails never go out.** The worker handles both queues in one process, and at start-up it resumes the pending invoice batch first and only then sends the pending emails. In the loop it never gets past the batch.
- **Redis** (`lumen-redis`, plain lists):
  - `queue:emails`: one item per paid order, pushed by the API. **287 at 09:00:00** (every order since midnight), and it keeps growing with the customers' purchases (the same deterministic traffic as Acts 1 and 2, about one paid order every two minutes in the morning) and with the user's own purchases in the store.
  - `queue:invoices`: **1** (the batch job) until the batch is done, then the key disappears (an empty list does not exist in Redis, so `llen` returns 0).
- **The worker after the fix** (a new container with 512 MiB): start-up as always, `Processing invoice batch (5000 items)...` at +1.2 s, memory climbs from 61.2 MiB to **402 MiB** at +8.7 s (78.5 % of 512) and stays there, `LOG [InvoiceJob] Invoice batch done: 5000 invoices` at **+41.2 s**, memory back to **64.1 MiB** at +42 s. Then it sends the backlog: `LOG [EmailJob] Sent 25 order confirmation emails` every 5 s from +46.2 s (the last line with the remainder) until `queue:emails` is empty, about a minute for the ~300 pending; then it goes back to the usual 15-minute cycle. The queue really goes down only from about +46 s. Each `Sent` line removes those items from `queue:emails` at that moment.
- **Memory model** (MEM USAGE in `docker stats`; a small deterministic jitter of ±1 % between snapshots, except the worker's phases above):
  - `lumen-api` 118.4 MiB, `lumen-web` 6.211 MiB, `lumen-redis` 9.832 MiB, `lumen-db` **384.8 MiB** (reference 51's value), worker idle 61.2 MiB (64.1 MiB after a batch), a standalone `nginx` about 4.3 MiB.
  - **prod-01 has 8 GB of RAM: `docker stats` shows `7.765GiB` as the LIMIT of every container without a memory limit**, and `256MiB` (`512MiB` after M3.4) for the worker. No swap (block R's finding), so the limit is the real ceiling.
  - **prod-01 has 2 vCPUs** (consistent with `lumen-web`'s two nginx worker processes in its start-up log). The worker's CPU is about 98 % while it loads a batch, under 1 % idle; the others under 1 %.
  - PIDS: `lumen-api` 7, `lumen-worker` 7 (reference 51), `lumen-web` 3 (master + 2 workers), `lumen-redis` 5, `lumen-db` 37, a standalone `nginx` 3.
  - NET I/O and BLOCK I/O: cumulative since the container started, plausible and growing with the traffic (implementation data).
  - **A `Restarting` container in `docker stats --no-stream`:** all zeros, `lumen-worker   0.00%     0B / 0B               0.00%     0B / 0B         0B / 0B     0` (act3-05): between attempts there is no process to measure. A stopped container (only listed with `-a`) shows the same zeros.
  - PIDS scale with the CPUs for nginx (master + one worker per CPU): prod-01's 2 vCPUs give 3 for `lumen-web` and for a standalone `nginx` (the captures, on 6 CPUs, show 7).
- **The store.** Purchases work (201, Act 2 fixed it); the customer sees _"¡Listo! Tu compra está confirmada. Pedido #<n>."_ and nothing about the email: the Browser has no mailbox, so the missing emails are only told by Caro and seen in Redis and in the worker.
- **Images:** Act 2's. `nginx` is **not** on the server at the start: M3.5's `docker run` pulls it. The simulated registry has `nginx:latest`, `nginx:alpine`, `nginx:1.27` and `nginx:1.27-alpine` (and the world's own images); see section 7 for any other tag.
- **Browser addresses on prod-01** (added for M3.5):
  - `http://prod-01.lumen.example` (port 80) → what `lumen-web` serves (the store's front end).
  - `http://prod-01.lumen.example:<port>` → the container published on that host port, if any. If none, the Browser's error page: _"No se puede acceder a este sitio · prod-01.lumen.example rechazó la conexión."_
  - `http://prod-01:<port>` (the bare alias) → _"No se puede acceder a este sitio · No se encontró la dirección de prod-01."_ `prod-01` is an alias in `~/.ssh/config`, which only `ssh` reads (Prologue).
  - `https://prod-01.lumen.example:<port>` on a plain HTTP port → _"No se puede establecer una conexión segura con prod-01.lumen.example."_
  - A published port whose container port has nothing listening (`-p 8080:8080` on nginx), or a port published only on `127.0.0.1` (`-p 127.0.0.1:8080:80`) → the same _"rechazó la conexión"_ page. prod-01 is native Linux: the DNAT rule sends the packet to the container, which answers with a reset (act3-34, from inside the VM, gets `Could not connect to server`; act3-33's empty reply is Docker Desktop's Windows forwarding, not prod-01's case).
  - `http://localhost:<port>` → _"rechazó la conexión"_: `localhost` in the Browser is the notebook, which runs nothing.
  - Containers log the **notebook's address** as the client of each Browser request (the same address the world already uses for the user's visits), not `172.17.0.1` (that gateway address in act3-29 comes from Docker Desktop's forwarding).
  - The notebook reaches prod-01's published ports directly: there is no firewall between them in Lumen's small setup (the Manual says, in one sentence, that many real servers have one).

#### The Map in Act 3

Act 2's Map (boxes, the project frame, the `.env` node) plus these pieces. As always, each one appears when the user **discovers** it with a command, never before.

- **The loop on the worker box.** While `Restarting`, the box blinks red and yellow with _"Restarting (137)"_ and a countdown _"próximo intento en 41 s"_ (the live backoff wait); on each policy restart it turns green with _"Up 2 s"_ and a ↻ pulse. Revealed by the first listing or inspect that shows the worker after the act starts.
- **Restart counter.** A badge _"↻ 503"_ on the worker box, live: it ticks when the worker **enters** `Restarting` (that is when `RestartCount` changes). Revealed when the user reads `RestartCount` (any inspect that shows it). A manual `docker restart` sets it to 0 with a short "reset" flash; `stop`, `kill` and `update` leave it as it is.
- **Memory bar.** Inside the worker box: _"memoria 198 / 256 MiB"_, filling during each run. At the limit the box **explodes**: a red flash with _"OOM · SIGKILL (137)"_ and the bar empties; the countdown follows. Revealed when the user sees memory evidence: `OOMKilled` true, `HostConfig.Memory`, or a `docker stats` line of the worker. Before that the user only sees the blinking box, so the Map does not answer M3.2. Other boxes get a memory bar only when the user runs `docker stats` (their bar has no limit mark: _"118 MiB · sin límite"_).
- **The worker's envelope (Act 3 form).** The frozen envelope of Act 2, now for the configuration that changes in this act. Title _"Sobre de `lumen-worker`"_; rows `mem_limit` and `restart`; columns _"En el contenedor"_ (its `HostConfig` now) and _"En el `compose.yaml`"_ (the file on disk). Red rows when they differ.
  - It opens in M3.3 when `docker update` changes a row (`restart`: `no` vs `unless-stopped`), with a stamp on that row: _"cambiado con `docker update`"_. Caption: _"`docker update` abre el sobre para cambiar unas pocas cosas, sin recrear el contenedor."_
  - In M3.4 the `mem_limit` row turns red (256 vs 512) when the user reads `compose.yaml` (or `compose config`), or at the recreation.
  - **Recreation** (M3.4): the old box fades and its envelope stays as a **ghost** (_"Sobre anterior de `lumen-worker`"_); the new box's envelope has both rows matching, with the caption _"Contenedor nuevo: todo como dice el `compose.yaml`, también `restart`."_ It folds into the ✉ badge when M3.4 closes. No captions in the challenge.
- **The email queue.** On `lumen-redis`: a counter _"queue:emails · 287"_, live. Revealed by the first `llen queue:emails` (or `keys`) in the act. Each paid order drops a dot api → redis; once the worker sends, dots flow redis → worker → an outgoing arrow _"✉ smtp.lumen.example"_ at the edge of the project frame (`SMTP_HOST` in the worker's environment).
- **Host sockets** (M3.5). The `prod-01` frame shows its published ports as sockets on its edge: `:80` (taken, wired to `lumen-web`) is there since Act 1's ports. A `docker run` that fails to bind draws a gray box _"status · Created"_ **outside** the project frame (it is on the default `bridge` network) with a dashed red wire to `:80` and a ✖ _"ocupado"_. A successful one adds a green socket `:8080` wired to the container's `:80`; each Browser load animates notebook → `:8080` → `status`. Removing the container removes its box and socket.

#### Act 3 conventions (engine)

Act 2's conventions apply unless stated here: where a command counts (aliases, IDs, Compose forms), gated questions and their default disabled text, answering, hints, Manual unlocks on mission close, the Docker-on-the-notebook reaction, two people in Charla (**Caro** is already known; her conversation keeps Act 2's look), mutations allowed, "restarted in place", world effects at a trigger, and **no time-of-day references** (the clock runs from 09:00; "anoche", "esta noche" and "a la medianoche" are fine).

- **Restarted by policy.** When a process ends and its policy says so, the daemon puts the container in `Restarting` (here `RestartCount` + 1) and starts it again after the backoff wait; the simulator emits `container.restarted` with `policy: true` at that start. It is not a "restart in place" for any mission (that term stays for the user's commands).
- **Loop cut.** The worker will not be restarted by Docker again: its `HostConfig.RestartPolicy.Name` is `no`, **or** it was stopped by the user (`docker stop`, `docker kill`, `docker compose stop worker`, any form) and is not running, **or** it was removed, **or** it has run 10 s in a row with a memory limit raised by `docker update` (the batch fits, so it stopped dying). A pending restart already scheduled does not undo it (see M3.3).
- **Worker applied.** `lumen-worker` is running (not `restarting`), carries the Compose labels of project `lumen` and service `worker`, its ID differs from the one it had at the M3.4 trigger, and its `HostConfig.Memory` is `536870912` (512 MiB). Any Compose route counts: `up -d`, `up -d worker`, `--force-recreate`, `rm -f` + `up -d`. A `docker update --memory` on the old container does not.
- **Questions checked against live state.** Some correct options are computed when the user answers, from what the user saw (the last relevant output on screen) or from the world: stated per question.
- **Values seen.** Gates that need a value (`RestartCount`, `OOMKilled`, `llen`, a `stats` row) read it from the command's output on screen, as M2.1 reads the error line; a pipe or a `-f` template counts if the value was printed.
- **`redis-cli` counts** through `docker exec lumen-redis redis-cli …`, `docker compose exec redis redis-cli …` (Compose's `exec` allocates a TTY by default, so it prints `(integer) N`), or inside `docker exec -it lumen-redis sh`.

**Guards** (same mechanics as Act 2: the whole line does not run, the Terminal prints `simulador: Lucía te frenó antes de que corriera: no se ejecutó.`, exit code 1, and Lucía's message goes to Charla; global Compose options skipped; the first match answers):

1. **`docker compose down`** (any flags). Act 2's text.
2. **`docker compose up` without `-d`/`--detach`.** Act 2's text.
3. **Data and things outside the incident.** Act 2's list and text, with one exception: removing an image pulled during this act (`nginx`) is not guarded; the simulator answers whatever it supports (see section 7).
4. **The store** (new): `stop`, `kill`, `pause` or `rm` of `lumen-web` or `lumen-api` (by name or ID, short or long form), and `docker compose stop`, `kill`, `pause` or `rm` naming `web` or `api`. Lucía: _"¡Epa! Eso es la tienda: si lo frenás, los clientes se quedan sin tienda. Hoy no hace falta tocarla 😉"_ In M3.5 she adds: _"Para la prueba, usá otro puerto del server."_ (The most likely way to "free port 80" is stopping `lumen-web`.) Restarting them is allowed, as in Act 2. In Act 2 `rm -f lumen-api` was a valid path; in Act 3 nothing needs it.
5. **The evidence** (new; **M3.1 and M3.2 only**): `docker restart lumen-worker` (or `container restart`), `docker rm` of the worker (any flags), `docker compose restart` naming `worker` or no service, `docker compose rm worker`, and `docker compose up` with `--force-recreate` naming `worker` or no service. Lucía: _"¡Pará! Si lo reiniciás o lo recreás ahora, se pierde la evidencia: el contador de reinicios vuelve a cero, y si lo recreás, también sus logs. Primero entendamos qué le pasa. Regla de oro número 1 😉"_ `stop`, `kill` and `update` are not guarded: they keep the logs, `OOMKilled` and `RestartCount`, and they cut the loop (M3.3 then completes at its trigger).

**Act-wide reactions**

- **Docker on the notebook:** as in Act 1.
- **Editing a project file:** any line that runs `nano`, `vim`, `vi`, `sed` or `tee` with `compose.yaml` or `.env` among its arguments, or redirects to them. Before the M3.4 trigger: _"Pará, que el `compose.yaml` lo cambio yo 🙂 Primero entendamos qué le pasa al worker."_ From the trigger on: _"El `compose.yaml` ya lo edité yo 🙂 Lo que falta es que el worker lo tome."_ Once per mission.
- **Compose from the wrong folder:** Act 2's.
- **Container name instead of service:** `docker compose <cmd> lumen-worker` (or another `lumen-*`) fails with `no such service: lumen-worker` (reference 34's wording). Lucía: _"Compose habla en servicios, no en contenedores: el del worker es `worker`."_ Once per act.
- **Recreated everything:** Act 2's (`up -d --force-recreate` with no names, from M3.3 on; before, guard 5 stops it).
- **Restarted the whole project:** `docker compose restart` with no names (from M3.3 on). Act 2's text.
- **Removed the worker** (from M3.3 on; before, guard 5): `docker rm -f lumen-worker` (or `stop` + `rm`) succeeded. M3.3 has its own variant; elsewhere: _"¡Uh! Borraste `lumen-worker`, y con él sus logs. Su receta sigue en el `compose.yaml`, así que `docker compose up -d` desde `/srv/lumen` lo vuelve a crear."_ In the challenge, without the command: _"¡Uh! Borraste `lumen-worker`. Su receta sigue en el `compose.yaml`."_ Once per act.
- **Patched by hand:** a `docker update` with `--memory`/`-m` or `--memory-swap` on the worker succeeded before the worker is applied (M3.1 to M3.4). Lucía: _"Eso le cambia la memoria a este contenedor, sí. Pero el `compose.yaml` no se entera: el día que Compose lo recree, vuelve a lo que diga el archivo. El cambio va en el archivo."_ Between the M3.3 and M3.4 triggers she adds: _"Ya lo estoy haciendo yo."_ Once per act. With a limit the batch fits in (it peaks at 402 MiB), the next run survives and the loop stops on its own: that counts as _loop cut_ for M3.3 (with its own closing line), but never as _worker applied_ for M3.4.
- **The scheduled restart:** after a `docker update --restart=no` during the wait, Docker still starts the worker **once more** (the restart already scheduled), without adding to `RestartCount`, and on that run's death it stays `Exited (137)` (act3-10, act3-11). The reaction fires when the user sees it `Up` or `Restarting` after the update. Lucía: _"Tranqui: ese reinicio ya estaba agendado antes del `update`, y Docker lo cumple igual. Cuando vuelva a morir, queda abajo."_ Once.
- **Recreated before the change:** `docker compose up -d --force-recreate worker` (or `rm -f` + `up -d`) from M3.3 until the M3.4 trigger. The new container gets what the file says, still 256 MB, and dies at its first run. Lucía: _"Lo recreaste con lo que dice el archivo, que todavía es 256 MB: va a volver a morir. Y los logs de anoche se fueron con el contenedor viejo."_ Once. (In M3.1–M3.2, guard 5 stops it.)
- **The store is down:** Act 2's (Caro), for completeness; with guard 4 it should not fire.

### M3.1 — "Algo está mal"

- **Type:** answer.
- **Trigger:** Caro relays the customers' complaints; Lucía asks the user to look.
- **Goal:** spot the container with problems and how bad it is.
- **Guide text** (Primer Día, Misión tab): _"Fijate en prod-01 qué contenedor anda mal y cuántas veces se reinició."_
- **New concepts:** the `Restarting` state (a restart-policy loop); `RestartCount`.
- **Expected path:** `docker ps` → `lumen-worker … Restarting (137) 12 seconds ago` → `docker inspect -f '{{.RestartCount}}' lumen-worker` → `503`.
- **Alternative paths:** `docker compose ps`; `docker ps -a`; `docker ps --filter status=restarting`; a full `docker inspect lumen-worker` (both answers are in it); `-f '{{.State.Status}} {{.RestartCount}}'`. Catching it `Up` is possible (about 8 % of the time): CREATED `23 hours ago` with STATUS `Up 3 seconds` is the same evidence, and question 1's options cover it.
- **Validation:** two answers, each after looking at the system (gates below).
- **Map:** the worker box blinks with its countdown; the ↻ counter appears on the `RestartCount` read.
- **Manual:** `restart-loop`.

**Executable detail**

- **Chat:**
  1. Caro (her conversation; 4 s after the act starts, with notification): _"¡Buen día! 👋 Me están escribiendo clientes que compraron anoche: no les llegó el mail de confirmación. El pago sí salió, eh."_
  2. Caro: _"Ya van cinco reclamos 😬 ¿Lo pueden mirar?"_
  3. Lucía (in her conversation, once Caro's lines have arrived): _"¡Buen día! ¿Viste lo de Caro? Y nadie se enteró en toda la noche: alertas no tenemos, ya sabés 😅"_
  4. Lucía: _"Fijate qué pasa en prod-01."_
- **Question 1** (Lucía) _"¿Qué encontraste?"_ — sent after line 4; options offered, after the trigger, once the user saw the worker's state: a listing with the STATUS column that includes `lumen-worker` (`docker ps` any flags, unless `--format` leaves STATUS out; `docker compose ps`), or a `docker inspect lumen-worker` that showed `State` (full, `{{.State.Status}}`, `{{json .State}}`).

  | Option                                                                     | Lucía's reply                                                                                                                                                                   |
  | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`lumen-worker` se cae y Docker lo vuelve a arrancar, una y otra vez** ✅ | _"Eso: `Restarting` quiere decir que su proceso murió y que Docker lo va a volver a arrancar, porque su política es `unless-stopped`. Es el que manda los mails."_ → question 2 |
  | `lumen-worker` está frenado                                                | _"Frenado sería `Exited`, y ahí se queda. Este no se queda quieto: mirá bien la palabra de su STATUS."_                                                                         |
  | Está todo bien: todos dicen `Up`                                           | _"Mirá `lumen-worker`: CREATED y STATUS juntos. Lo crearon hace casi un día y está arriba hace unos segundos. ¿Qué pasó en el medio? Volvé a mirar en un ratito."_              |
  | La API: los mails salen de ahí                                             | _"Los mails los manda el worker, lo dice la wiki 😉 Y la API está `healthy`. Mirá bien la lista."_                                                                              |

- **Question 2** (Lucía) _"¿Y cuántas veces lo reinició Docker?"_ — sent right after question 1 is answered correctly; options offered, after the trigger, once an inspect of the worker showed `RestartCount` (full JSON, `-f` with `.RestartCount`, `{{json .}}`).
- **Disabled text:** _"Vas a poder responder cuando lo hayas mirado en la ficha del contenedor."_

  | Option             | Lucía's reply                                                                                                                                                                           |
  | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Más de 500** ✅  | _"Más de 500 veces desde la medianoche 😱 Cada vez que muere, Docker lo levanta, y entre intento e intento espera un poco más, hasta un minuto. Así toda la noche, y nadie se enteró."_ |
  | Ninguna: está `Up` | _"Fijate el número que devuelve `RestartCount` en su ficha."_                                                                                                                           |
  | Una o dos          | _"Mirá el número exacto: `RestartCount`, en su ficha."_                                                                                                                                 |
  | No se puede saber  | _"Docker lo cuenta: está en la ficha del contenedor."_                                                                                                                                  |

  The count is always above 500 here: guard 5 stops anything that would reset it before M3.3.

- **Hints:**
  1. _"Los mails los manda un servicio de Lumen (la wiki dice cuál). Empezá por ver en qué estado están todos los contenedores."_
  2. _"`docker ps` y mirá la columna STATUS de `lumen-worker`. Cuántas veces lo reinició Docker está en su ficha: `docker inspect -f '{{.RestartCount}}' lumen-worker`."_
  3. _"`docker ps` muestra `lumen-worker` con `Restarting (137) … ago` (o, si lo agarrás justo arrancando, `Up` unos segundos, aunque se creó hace casi un día): su proceso muere y Docker lo vuelve a arrancar, porque su política es `unless-stopped`. `docker inspect -f '{{.RestartCount}}' lumen-worker` devuelve más de 500. Respuestas: «se cae y Docker lo vuelve a arrancar, una y otra vez» y «Más de 500»."_
- **Reactions:** guard 5 (the evidence) is the typical stumble here (`docker restart lumen-worker` "to see if it comes back"). Act-wide ones.
- **Manual:** `restart-loop` — _"Un contenedor que se reinicia en loop"_.

### M3.2 — "¿Quién lo mata?"

- **Type:** answer.
- **Trigger:** Lucía, after M3.1.
- **Goal:** find the cause: the container runs out of memory and the kernel kills it.
- **Guide text** (Primer Día, Misión tab): _"Averiguá qué mata a `lumen-worker` cada vez que arranca."_
- **New concepts:** code 137 = SIGKILL and the OOM killer (`OOMKilled`); memory limits.
- **Expected path:** `docker logs lumen-worker --tail 30` → the repeating pattern `Starting Nest application…` → `Worker started` → `Processing invoice batch (5000 items)...` → (cut) → next start-up, **with no error** → `docker inspect -f '{{.State.OOMKilled}}' lumen-worker` → `true` → optionally `docker inspect -f '{{.HostConfig.Memory}}' lumen-worker` → `268435456`, or `grep -A12 'worker:' /srv/lumen/compose.yaml` → `mem_limit: 256m`.
- **Alternative paths:** a full `docker inspect lumen-worker` (`"OOMKilled": true` in `State`); `{{json .State}}`; `docker compose logs worker`.
- **Trap:** _"there is no error in the logs"_ is the clue, not a dead end. A process the kernel kills has no time to log. Question 2 makes the point for everyone, including those who went straight to `inspect`.
- **Validation:** two answers; the first gated on having seen the proof.
- **Map:** the memory bar appears with the evidence; each run fills it and the box explodes at 256 MiB.
- **Manual:** `exit-137-oom` · `memory-limits`.
- **Technical note (reference stack, block R):** with only `mem_limit`, Docker also allows as much swap again (`MemorySwap` = 2 × `Memory`), and the kernel kills the process only when memory plus swap runs out. prod-01 has **no swap**, as is usual on cloud servers, so in the world the 256 MB limit is the real ceiling. On a host with swap the kill comes later and the container first slows down. The `memory-limits` entry says so in one sentence.

**Executable detail**

- **Chat:**
  1. _"Más de 500 reinicios, y ni una alerta 😬"_
  2. _"Ahora lo importante: ¿qué lo mata?"_
- **Question 1** _"¿Qué lo mata?"_ — options offered once the user has seen `OOMKilled` with the value `true` for the worker **at any point in the act** (full inspect, `{{json .State}}`, `-f '{{.State.OOMKilled}}'`, any template that prints it); seen before the trigger, they appear at once.
- **Fallback (no dead end).** If the worker no longer loops (stopped while `Up`, or patched with `update -m`), its `OOMKilled` now reads `false`, and `true` was never seen, the proof cannot be seen any more. Then the options open with the remaining evidence: a read of the worker's logs in this act that showed a run cut with no error, **and** either a 137 seen for the worker (`Restarting (137)` or `Exited (137)` in a listing, `ExitCode` 137) or its memory limit read (`HostConfig.Memory`, `mem_limit` in `compose.yaml` or `compose config`). Lucía sends first: _"Lo frenaste antes de que lo viéramos en la ficha. Igual hay pistas: el log se corta sin error y salió con 137. ¿Qué lo mata?"_ The correct reply then says _"Eso: con esas pistas, memoria."_ instead of _"Eso: `OOMKilled: true`."_; the rest is the same.
- **Disabled text:** _"Vas a poder responder cuando tengas una prueba de qué lo mata."_

  | Option                                                | Lucía's reply                                                                                                                                                                      |
  | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Se queda sin memoria y el kernel lo mata (OOM)** ✅ | _"Eso: `OOMKilled: true`. Se pasa de su límite de memoria y el kernel lo mata con SIGKILL, la señal 9: 128 + 9 = 137. En el `compose.yaml` tiene `mem_limit: 256m`."_ → question 2 |
  | Tira un error y se cae                                | _"¿Qué error? Fijate en los logs: cada arranque termina en `Processing invoice batch…` y después… nada."_                                                                          |
  | Alguien lo frena con `docker stop`                    | _"Si alguien lo frenara, Docker no lo volvería a arrancar: `unless-stopped` respeta un stop a mano. Y `stop` primero pide por las buenas, con SIGTERM."_                           |
  | Redis no le contesta                                  | _"Si fuera Redis, lo diría: en cada arranque el log dice `Connected to Redis`."_                                                                                                   |

- **Question 2** _"¿Y por qué no dejó ni un error en los logs?"_ — sent right after question 1 is answered correctly; options offered at once.

  | Option                                                           | Lucía's reply                                                                                                                                                                                  |
  | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Porque SIGKILL lo corta en seco: no llega a escribir nada** ✅ | _"Exacto. Cuando un log se corta sin error y el código es 137, sospechá de la memoria. Y fijate que los logs de todos los arranques siguen ahí: viven con el contenedor, aunque se reinicie."_ |
  | Porque los logs se borran en cada reinicio                       | _"No: están todos los arranques, uno atrás del otro. Los logs viven con el contenedor; se van si lo borrás o lo recreás."_                                                                     |
  | Porque el worker escribe los errores en otro lado                | _"Escribe en stdout y stderr, como la API. El tema es que no llegó a escribir nada: ¿cuánto tiempo le da SIGKILL?"_                                                                            |

- **Hints:**
  1. _"El 137 es una pista: un código mayor a 128 es 128 más el número de la señal que terminó el proceso. ¿Qué señal es la 9, y quién la manda sin avisar? Mirá también qué dice el worker justo antes de morir."_
  2. _"`docker logs lumen-worker --tail 30`: fijate cómo termina cada arranque. Después, su ficha: `docker inspect -f '{{.State.OOMKilled}}' lumen-worker` dice si lo mató el kernel por memoria. Miralo mientras está `Restarting`."_ **Variant** when the worker no longer loops and `OOMKilled` reads `false`: _"`docker logs lumen-worker --tail 30`: fijate cómo termina cada arranque. Y su límite de memoria: `docker inspect -f '{{.HostConfig.Memory}}' lumen-worker`, o `mem_limit` en el `compose.yaml`."_
  3. _"Los logs repiten lo mismo: `Worker started`, `Processing invoice batch (5000 items)...` y el arranque siguiente, sin ningún error. `docker inspect -f '{{.State.OOMKilled}}' lumen-worker` devuelve `true`: se pasó de su límite de memoria, 256 MB (`mem_limit: 256m` en el `compose.yaml`, `268435456` bytes en `{{.HostConfig.Memory}}`), y el kernel lo mató con SIGKILL: 128 + 9 = 137. Un proceso que muere así no llega a escribir nada. Respuestas: «Se queda sin memoria y el kernel lo mata (OOM)» y «Porque SIGKILL lo corta en seco»."_
- **Reactions:**
  - **`OOMKilled` read as `false`:** the user's output showed `false` for the worker (it was in its `Up` phase). Lucía: _"Ojo: ese dato habla de la última vez que terminó, y Docker lo limpia cada vez que lo vuelve a arrancar. Lo agarraste justo andando: mirá de nuevo cuando esté `Restarting`."_ Once. **Variant** when the worker no longer loops (it will not be `Restarting` again): _"Ojo: ese dato habla de la última vez que terminó, y esta vez terminó de otra forma. Las pistas de anoche siguen en sus logs."_ (Then the fallback above applies.)
  - **`stats` in a gap:** a `docker stats --no-stream` showed the worker at `0B / 0B` (it was `Restarting`, act3-05). Lucía: _"En cero, porque justo estaba entre un intento y otro: no hay proceso que medir."_ Once.
  - Guard 5 and the act-wide ones.
- **Manual:** `exit-137-oom` — _"Código 137: lo mató el kernel"_ · `memory-limits` — _"Límites de memoria"_.

### M3.3 — "Pará el loop"

- **Type:** intervene.
- **Trigger:** Lucía explains the batch and asks to stop the loop while she edits the file.
- **Goal:** Docker stops restarting the worker, without deleting it.
- **Guide text** (Primer Día, Misión tab): _"Hacé que Docker deje de reiniciar `lumen-worker`, sin borrarlo."_
- **New concepts:** `docker update` (change part of a container's configuration without recreating it); stop vs change the policy.
- **Expected path:** `docker update --restart=no lumen-worker` (also `--restart no`) → `lumen-worker` (reference 52) → the next death leaves it `Exited (137) N seconds ago` (reference 53).
- **Alternative paths:** `docker stop lumen-worker`, `docker kill lumen-worker` or `docker compose stop worker` (valid: a manual stop is respected by `unless-stopped`; the closing explains the difference). `docker rm -f lumen-worker` (cuts the loop, but deletes the evidence: accepted with its reaction).
- **Not valid:** `docker restart lumen-worker` (starts it again; reaction). `docker update --restart=on-failure` (137 is a failure: it keeps restarting). `docker update -m 512m` alone is not the path asked for, but once a run survives the batch the loop has stopped: it counts as _loop cut_, with the "Patched by hand" reaction and its own closing line (the file still says 256, so M3.4 is still needed).
- **Validation (state):** _loop cut_ (conventions). If it was already cut earlier in the act (a `stop` or `update` in M3.1–M3.2), the mission completes at its trigger, with the variant line below.
- **Map:** the policy icon on the worker box changes (`↻ unless-stopped` → `no`, or a ⏸ _"frenado a mano"_ badge for `stop`); the envelope opens on `update` with its stamp.
- **Manual:** `docker-update`.

**Executable detail**

- **Chat:**
  1. _"Eso. Anoche hubo ofertas, y el batch de facturas de medianoche juntó 5000, cuando normalmente son unas 300. El worker las carga todas en memoria y no entran en 256 MB."_
  2. _"Como el batch quedó sin terminar, cada vez que arranca lo vuelve a agarrar y muere a la mitad. Y los mails esperan atrás de las facturas: por eso no salen."_
  3. _"Le voy a subir la memoria en el `compose.yaml`. Mientras, cortá el loop: que Docker deje de levantarlo. Sin borrar nada, que los logs nos sirven."_
  - **Variants** if the loop was already cut (lines 1 and 2 stay; line 3 changes by path, and the mission closes with the matching closing line):
    - Policy changed (`update --restart=no`): _"Y veo que ya le sacaste la política de reinicio 😉 Le subo la memoria en el `compose.yaml`."_
    - Stopped (`stop`, `kill`, `compose stop`): _"Y veo que ya lo frenaste 😉 Le subo la memoria en el `compose.yaml`."_
    - Memory raised by hand (`update -m`, loop cut by a run that survived): _"Y veo que ya le subiste la memoria a mano 😉 Eso quedó en el contenedor, no en el archivo: lo paso al `compose.yaml`."_
    - Removed (`rm -f`): _"Y el loop ya está cortado, porque lo borraste. Le subo la memoria en el `compose.yaml` y Compose lo crea de nuevo."_
- **Terminal outputs:**
  - `docker update --restart=no lumen-worker` and `docker update --restart no lumen-worker` print `lumen-worker`, exit 0 (reference 52). The container is not recreated: same ID, logs, `RestartCount`. `inspect -f '{{.HostConfig.RestartPolicy.Name}}'` → `no`.
  - If it was `Up` at that moment: it dies at the end of its 5.5 s run and stays `Exited (137)`. If it was `Restarting`: the restart already scheduled still happens once (one more run of 5.5 s), **without** adding 1 to `RestartCount` (the count only grows when it enters `Restarting`, and with `no` it never does again); on that death it stays `Exited (137)` (act3-10, act3-11). Either way, at most about 66 s.
  - `docker stop lumen-worker`, `docker kill lumen-worker` or `docker container kill lumen-worker` while `Restarting`: immediate, prints `lumen-worker`, exit 0. The pending restart is cancelled and the container stays `Exited (137)` with its last death's `StartedAt`/`FinishedAt`; `OOMKilled` stays `true`; it never comes back (act3-14, act3-15). `docker compose stop worker` in the same phase prints ` Container lumen-worker Stopping` and ` Container lumen-worker Stopped` (plain, without a TTY), exit 0, same result (act3-16).
  - `docker stop lumen-worker` while `Up`: SIGTERM, the worker exits cleanly in about 300 ms, `Exited (0)` (Lumen's Node apps exit 0 on SIGTERM, as the API in Act 2). `docker kill lumen-worker` while `Up`: SIGKILL, `Exited (137)`, `OOMKilled` `false` (it was not the kernel).
  - Once it is down, `docker ps` no longer lists it; `docker ps -a` shows `Exited (137) N seconds ago` (or `Exited (0)` after a `stop` that caught it `Up`).
- **Closing** (depends on the path):
  - `update --restart=no`: _"Listo, sin loop. Y fijate que no lo recreaste: mismo contenedor, mismos logs, mismo contador. `docker update` cambia unas pocas cosas de la ficha en el lugar."_
  - Stopped (`stop`, `kill`, `compose stop`): _"Listo, frenado. Ojo con la diferencia: `stop` lo frena ahora, pero su política sigue siendo `unless-stopped`, y si alguien lo arranca, el loop vuelve. Con `docker update --restart=no` cambiás la política misma, sin recrearlo."_
  - Removed: the reaction below, then _"Bueno, el loop está cortado. Compose lo va a crear de nuevo cuando apliquemos el cambio."_
  - Patched with `docker update --memory` (it stopped dying): _"Bueno, con eso dejó de morirse y el loop se cortó solo. Pero es un parche en el contenedor: el archivo sigue diciendo 256. Lo cambio ahí y lo aplicamos prolijo."_
- The mission completes with the closing line; there is no follow-up question. What `update` cannot change (variables, ports, image) is left to the `docker-update` Manual entry and to the Wiki (W4).
- **Hints:**
  1. _"El que lo vuelve a levantar es Docker, porque la política de reinicio se lo pide. Para cortar el loop hay que cambiar eso, sin borrar el contenedor: sus logs son la evidencia."_
  2. _"`docker update` cambia algunas cosas de un contenedor sin recrearlo, entre ellas la política de reinicio: `docker update --restart=no lumen-worker`."_
  3. _"`docker update --restart=no lumen-worker` imprime `lumen-worker` y deja la política en `no`: la próxima vez que muera, Docker no lo levanta y queda `Exited (137)` (si ya tenía un reinicio agendado, vuelve una vez más, sin sumar al contador). También vale `docker stop lumen-worker`, que lo frena ahora: `unless-stopped` respeta que lo frenaste a mano. No hace falta borrarlo."_
- **Reactions:**
  - **A restart doesn't cut a loop:** `docker restart lumen-worker` (or `docker compose restart worker`) in this mission. Lucía: _"Eso lo arranca de nuevo, y en unos segundos se muere otra vez: el batch sigue ahí. Y encima el contador volvió a cero 😅 Lo que hay que cambiar es qué hace Docker cuando muere."_ Once.
  - **Removed the worker:** `docker rm -f lumen-worker` succeeded. Lucía: _"Cortaste el loop, sí… pero borraste el contenedor, y con él sus logs y su ficha: la evidencia de esta noche. Para cortar un loop alcanza con frenarlo."_ Once (it replaces the act-wide one here).
  - **Compose before the change:** `docker compose up -d` or `up -d worker` (no `--force-recreate`) before the M3.4 trigger. The configuration did not change, so Compose recreates nothing. If the worker was `Restarting` it is left as it is: Compose prints ` Container lumen-redis Running`, ` Container lumen-worker Starting`, ` Container lumen-worker Started`, exit 0, and nothing changes (same ID, same `RestartCount`, still `Restarting`; act3-07). If it was `Up`, ` Container lumen-redis Running` and ` Container lumen-worker Running`. If it had been stopped, Compose **starts it again** (`Starting`, `Started`), and the loop resumes (with policy `no`, it dies once and stays down). Lucía: _"El `compose.yaml` todavía dice 256 MB: Compose no tiene nada que aplicar."_ and, if it started it: _"Y como estaba frenado, lo arrancó tal cual… y va a volver a morir."_ Once per act; it works act-wide from the start of the act until the M3.4 trigger (M3.1–M3.2 included).
  - **On-failure is not off:** `docker update --restart=on-failure` (any form). Lucía: _"137 también es una falla: con `on-failure` lo sigue levantando."_ Once.
  - **Forced recreation before the change:** `docker compose up -d --force-recreate worker` (or `up -d --force-recreate`) before the M3.4 trigger: the act-wide "Recreated before the change" reaction. The new container has 256 MB and `unless-stopped`, picks up the batch and the loop starts over from `RestartCount` 0; the loop is not cut.
  - Act-wide ones (the scheduled restart, patched by hand…).
- **Manual:** `docker-update` — _"`docker update`: cambiar la ficha sin recrear"_.

### M3.4 — "Arreglalo de verdad"

- **Type:** repair + verify.
- **Trigger:** Lucía has raised the limit in `compose.yaml` (world effect: `mem_limit: 512m`).
- **Goal:** the worker runs with the new limit, the emails go out, and its memory fits.
- **Guide text** (Primer Día, Misión tab): _"Lucía ya subió la memoria en el `compose.yaml`. Aplicalo al worker y fijate que los mails salgan."_
- **New concepts:** `compose.yaml` is the source of truth (recreating applies all of it, also the restart policy); `docker stats`. Patch vs root cause is **not** a mission concept: Lucía mentions it in line 2 and it unlocks the `patch-vs-root-cause` Manual entry, but no question or validation depends on it.
- **Expected path:** `cat compose.yaml` (optional: `mem_limit: 512m`) → `docker compose up -d worker` (the **service** name) → `docker logs lumen-worker` showing `Sent … order confirmation emails`, or `docker exec lumen-redis redis-cli llen queue:emails` twice, a little apart (the number goes down) → `docker stats --no-stream` (Lucía asks for it in question 2).
- **Alternative paths:** `docker compose up -d` (recreates only the worker, because only its configuration changed, and starts `lumen-migrations` as always); `up -d --force-recreate worker`; `-f`/`--project-directory` from another folder; `docker compose exec redis redis-cli llen queue:emails`. **`redis-cli` is optional:** the logs (`Invoice batch done`, then `Sent … order confirmation emails`) validate question 1 just as well; the queue is there for whoever wants to see the number go down.
- **Trap (reused from Act 2, not forced):** `docker start lumen-worker` or `docker restart lumen-worker` brings back the old container, still with 256 MB (reaction). The Act 2 lesson applies to a `compose.yaml` change too.
- **Validation:** _worker applied_ (conventions) and two answers.
- **Map:** the envelope's `mem_limit` row turns red when the file is read; the recreation with the ghost; the new memory bar `/ 512 MiB` climbs to ~402 and drops, without exploding; the queue counter goes down with dots flowing to `✉ smtp.lumen.example`.
- **Manual:** `docker-stats` · `patch-vs-root-cause`.

**Executable detail**

- **Chat:**
  1. _"Listo: le subí el límite a 512 MB en el `compose.yaml` (`mem_limit: 512m`). Aplicalo."_
  2. _"Ojo, que esto es un parche: el problema de fondo es cargar 5000 facturas en memoria de una. Le abro un ticket al equipo de la API. Pero hoy necesitamos que salgan los mails."_
  3. _"Los mails esperan en una cola de Redis, `queue:emails`. Cuando el worker ande, tiene que empezar a mandarlos: avisame."_
- **Terminal outputs:**
  - `docker compose up -d worker` in the Terminal (TTY): Compose's live progress with two lines, `lumen-redis` (its dependency) `Running` and `lumen-worker` through `Recreate` → `Starting` → `✔ … Started`; the header reads `[+] up 1/2` while the worker is in progress and `[+] up 2/2` at the end (act3-20). Without a TTY, the plain lines ` Container lumen-redis Running`, ` Container lumen-worker Recreate`, `Recreated`, `Starting`, `Started` (act3-19, reference 48). A worker that was `Exited` needs no stop, so its `Recreate` is shorter; one still in its scheduled run is stopped first (SIGTERM, ~300 ms). After `rm -f`, `Creating` → `Created` → `Starting` → `Started` (reference act2-11's shape).
  - `docker compose up -d`: `lumen-redis`, `lumen-db`, `lumen-web` and `lumen-api` `Running`, `lumen-worker` recreated, `lumen-migrations` `Starting` → `Started`; `[+] up 6/6`.
  - After the recreation: a new CONTAINER ID; `docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' lumen-worker` → `536870912 1073741824` (act3-19: with only a memory limit set, the daemon allows swap up to twice that); `{{.HostConfig.RestartPolicy.Name}}` → `unless-stopped` (even after `update --restart=no` on the old one); `{{.RestartCount}}` → `0`; the logs start with the new start-up (the night's runs left with the old container).
  - `docker exec lumen-redis redis-cli llen queue:emails` (no TTY) prints the bare number, `289`; with `-t` or `-it` (or inside `docker exec -it lumen-redis sh`, or through `docker compose exec redis …`), `(integer) 289` (act3-31, act3-32).
  - `docker stats --no-stream` after the batch (rows in `docker ps` order, newest first; NET I/O and BLOCK I/O are implementation data):

    ```
    CONTAINER ID   NAME           CPU %     MEM USAGE / LIMIT     MEM %     NET I/O           BLOCK I/O         PIDS
    <id>           lumen-worker   0.12%     64.1MiB / 512MiB      12.52%    …                 …                 7
    <id>           lumen-api      0.41%     118.4MiB / 7.765GiB   1.49%     …                 …                 7
    <id>           lumen-web      0.00%     6.211MiB / 7.765GiB   0.08%     …                 …                 3
    <id>           lumen-redis    0.21%     9.832MiB / 7.765GiB   0.12%     …                 …                 5
    <id>           lumen-db       0.63%     384.8MiB / 7.765GiB   4.84%     …                 …                 37
    ```

    During the batch the worker's row reads about `98%` CPU and `402MiB / 512MiB   78.52%`. PIDS follow the captures' shape (act3-05: Node apps 7, redis 5, db 37) except `lumen-web`, whose nginx runs a master plus one worker per CPU: 3 on prod-01's 2 vCPUs (the capture machine had more CPUs and showed 7).
- **Question 1** (Lucía) _"¿Están saliendo los mails?"_ — sent after line 3; options offered once the worker is applied **and**, after the recreation, either a `docker logs` of the new worker showed a `Sent … order confirmation emails` line, or an `llen queue:emails` printed a value lower than the queue had at the recreation (or 0).
- **Disabled text:** _"Vas a poder responder cuando hayas aplicado el cambio y visto que los mails salen."_

  | Option                                                | Lucía's reply                                                                                                                                        |
  | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Sí: el worker los está mandando y la cola baja** ✅ | _"¡Bien! 🎉 Le aviso a Caro."_ Then Caro, in her conversation: _"¡Ya me están contestando clientes que les llegó el mail! 🙌 Gracias."_ → question 2 |
  | Sí: el worker está `Up`                               | _"`Up` estuvo más de 500 veces esta noche, unos segundos cada vez 😅 ¿Cómo sabés que está mandando?"_                                                |
  | Sí: ya no dice `Restarting`                           | _"Que no se reinicie no quiere decir que mande. Los mails esperan en `queue:emails`: ¿baja?"_                                                        |
  | Todavía no: sigue con las facturas                    | _"Ya las terminó: mirá la cola de nuevo."_                                                                                                           |

- **Question 2** (Lucía) _"¿Le alcanza con 512, o va a volver a morir? `docker stats --no-stream` te saca una foto de cuánto usa cada contenedor."_ — sent after question 1's closing; options offered once a `docker stats --no-stream` whose output included `lumen-worker` ran **after the recreation** (any form: all containers, `lumen-worker` alone, `-a`). The correct option is **computed from the last such output**: during the batch the worker reads about `402MiB / 512MiB` (78 %), after it about `64MiB` (12 %), and both mean it fits; the reply changes with the snapshot.
- **Disabled text:** _"Vas a poder responder cuando lo hayas medido."_

  | Option                                     | Lucía's reply                                                                                                                                                                                                                                                                                                       |
  | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Le alcanza: usa menos que el límite** ✅ | Snapshot during the batch: _"Eso. Agarraste el pico: unos 400 de 512. Entra, con un margen finito… hasta que un día sean 7000 facturas 😅 Por eso el ticket."_ Snapshot after the batch: _"Eso. Ahora está en unos 64, pero con el batch llegó a unos 400 de 512: entra, con un margen finito. Por eso el ticket."_ |
  | Va a volver a morir: está pegado al límite | _"Mirá la columna MEM % del worker: ¿cuánto dice? Morir es llegar al 100 %."_                                                                                                                                                                                                                                       |
  | No sabemos: el límite dice `7.765GiB`      | _"Ese es el total del server: es lo que muestra LIMIT en los que no tienen límite, como la base. Mirá la fila del worker."_                                                                                                                                                                                         |

- **Closing:**
  1. _"Joya 👌 Y fijate: el contenedor nuevo volvió a `unless-stopped`. Compose lo arma con todo lo que dice el `compose.yaml`, y lo que no está en el archivo se pierde en la próxima recreación; por eso el límite lo cambié ahí y no con `docker update`."_ If the old one had been changed with `update --restart=no`, the line starts _"Joya 👌 El `update` de recién se fue con el contenedor viejo: el nuevo volvió a `unless-stopped`."_ and continues the same.
  2. _"Y el ticket queda abierto: con 512 compramos tiempo, pero si un día son el doble de facturas, volvemos a estar acá."_
  - **Variant** if the loop had been cut with `stop`/`kill`/`compose stop`: line 1 becomes _"Joya 👌 Y fijate que el `stop` de antes no hizo falta deshacerlo: Compose armó un contenedor nuevo con todo lo que dice el `compose.yaml`, la memoria y la política `unless-stopped`."_; line 2 stays.
- **Hints:**
  1. _"Lucía cambió el `compose.yaml`, pero el contenedor ya existía. Es el mismo caso que la key de pagos: ¿qué hace falta para que un contenedor tome un cambio de configuración?"_
  2. _"En `/srv/lumen`, `docker compose up -d worker` (Compose habla en servicios). Después, `docker logs lumen-worker`: ¿terminó las facturas y manda mails? Y la memoria: `docker stats --no-stream`."_
  3. _"`docker compose up -d worker` ve que la configuración de `worker` cambió (`mem_limit`) y lo recrea: contenedor nuevo, con 512 MB, `RestartCount` en 0 y la política del archivo, `unless-stopped`. El worker termina las facturas en menos de un minuto y sus logs empiezan a decir `Sent … order confirmation emails` (si querés ver la cola: `docker exec lumen-redis redis-cli llen queue:emails` devuelve cada vez menos). En `docker stats --no-stream` el worker entra con margen, pero el pico es lo que importa: con el batch llega a unos 400 de 512. Respuestas: «Sí: el worker los está mandando y la cola baja» y «Le alcanza: usa menos que el límite»."_
- **Reactions:**
  - **Started the old one:** `docker start` or `docker restart` of the old `lumen-worker`, or `docker compose start`/`restart worker`, after the trigger. Lucía: _"Ese es el contenedor de antes, con 256 MB: el límite nuevo está en el archivo, y le llega solo a un contenedor nuevo. Como la key del martes 😉"_ Once. (With policy `no` it dies once more and stays down; with `unless-stopped` the loop is back.)
  - **Queue checked too early:** after the recreation, an `llen queue:emails` not lower than at the recreation while the batch is still running. Lucía: _"Todavía está con las facturas: primero termina eso, después los mails. Dale un minuto y mirá de nuevo."_ Once.
  - Act-wide ones (service name, patched by hand, wrong folder…).
- **Manual:** `docker-stats` — _"`docker stats`: cuánto usa cada contenedor"_ · `patch-vs-root-cause` — _"Parche, archivo y causa de fondo"_.

### M3.5 — "Página de mantenimiento" _(branching mission)_

- **Type:** intervene + verify.
- **Trigger:** Lucía, after M3.4: Caro asked what customers would see if the whole store went down one night. Lucía wants a plan B, and the first step is trying a standalone nginx.
- **Goal:** run a standalone nginx, reach it from the Browser, and clean it up.
- **Guide text** (Primer Día, Misión tab): _"Levantá un nginx de prueba con `docker run`, miralo desde el navegador y después borralo."_
- **New concepts:** `docker run` (create + start; implicit pull; `Created` after a failed start); publishing ports `-p host:container`.
- **Branch A, the intuitive path (the trap):** `docker run -d --name status -p 80:80 nginx` → `Unable to find image 'nginx:latest' locally`, the pull, the container ID, and then **`Bind for 0.0.0.0:80 failed: port is already allocated`**, exit 125. `status` is left `Created` with its name taken.
- **Branch B:** the user publishes another host port from the start (`-p 8080:80`).
- **What they have to discover (A):** `lumen-web` already holds host port 80 (`0.0.0.0:80->80/tcp` in `docker ps`). Then: remove the `Created` leftover (or use another name) and publish another host port.
- **Dangerous path:** stopping `lumen-web` to free port 80: guard 4, with its M3.5 line.
- **Validation:** (1) the Browser loaded a page (200) served by a container created with `docker run` in this act, from the `nginx` repository, through a published host port; (2) the branch's question answered; (3) **cleanup:** no container created with `docker run` in this act remains, in any state (golden rule 4).
- **Map:** the host sockets; the gray `Created` box with its ✖ on `:80`; the green `:8080` socket; the Browser's request animated.
- **Manual:** `docker-run` · `publishing-ports`.

**Executable detail**

- **Chat:**
  1. _"Otra cosa, por lo de anoche: Caro me preguntó qué ven los clientes si un día se cae la tienda entera. Hoy, un error pelado. Quiero un plan B: una página de mantenimiento."_
  2. _"Arranquemos por lo básico: levantá un nginx a mano con `docker run`, llamalo `status`, publicalo en el 80, que es por donde entran los clientes, y miralo desde el navegador."_
- **Terminal outputs:**
  - `docker run -d --name status -p 80:80 nginx`, in order (act3-21, reference 54): `Unable to find image 'nginx:latest' locally`; `latest: Pulling from library/nginx`; 7 `<layer>: Pulling fs layer` lines; 9 `<blob>: Download complete` lines (the 7 layers plus 2 more blobs of the image, in completion order); 7 `<layer>: Pull complete` lines; `Digest: sha256:<…>`; `Status: Downloaded newer image for nginx:latest`; the full container ID (stdout); and then:

    ```
    docker: Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint status (<64-hex endpoint ID>): Bind for 0.0.0.0:80 failed: port is already allocated

    Run 'docker run --help' for more information
    ```

    Exit **125**. Everything except the container ID goes to stderr. The capture is without a TTY; in the Terminal the simulator shows the same lines, in this order (no live progress bars for the pull: a simplification, the final lines are the real ones). `docker ps -a` shows `status` with IMAGE `nginx`, STATUS `Created` and an empty PORTS column (act3-22, reference 55).

  - Running it again with the same name (act3-23): `docker: Error response from daemon: Conflict. The container name "/status" is already in use by container "<64-hex ID>". You have to remove (or rename) that container to be able to reuse that name.`, a blank line, `Run 'docker run --help' for more information`, exit 125. No pull the second time (the image is local). **Edge:** if the requested image is **not** local (say `nginx:alpine` with the name `status` taken), the pull happens first and the `Conflict` comes after it: the CLI only learns about the name when it creates the container. The image stays pulled.
  - `docker start status` (the `Created` one, port 80 still taken), act3-24:

    ```
    Error response from daemon: failed to set up container networking: driver failed programming external connectivity on endpoint status (<64-hex endpoint ID>): Bind for 0.0.0.0:80 failed: port is already allocated
    failed to start containers: status
    ```

    Exit 1 (no `docker:` prefix, no `Error:`). It stays `Created`.

  - `docker rm status` (Created) prints `status` (act3-25). On a running one, reference 46's error; `docker rm -f status` prints `status` (act3-30).
  - `docker run -d --name status -p 8080:80 nginx` (image already local): only the container ID (act3-26). `docker ps` shows `nginx` / `"/docker-entrypoint.…"` / `Up N seconds` / `0.0.0.0:8080->80/tcp, [::]:8080->80/tcp` / `status`. It is on the default `bridge` network (`172.17.0.2`), with no Compose labels: `docker compose ps` does not list it.
  - `docker logs status` (act3-29, adapted to prod-01): the entrypoint's lines (`/docker-entrypoint.sh: /docker-entrypoint.d/ is not empty, will attempt to perform configuration` … `10-listen-on-ipv6-by-default.sh: info: Enabled listen on IPv6 in /etc/nginx/conf.d/default.conf` … `Configuration complete; ready for start up`), then the `[notice]` lines: `using the "epoll" event method`, `nginx/1.31.10`, `built by gcc 14.2.0 (Debian 14.2.0-19)`, `OS: Linux <prod-01's Ubuntu kernel>`, `getrlimit(RLIMIT_NOFILE): 1048576:1048576`, `start worker processes` and **two** `start worker process <pid>` lines (2 vCPUs). Then, per Browser load, with the **notebook's address** as the client (world details; the capture's `172.17.0.1` is Docker Desktop's forwarding): `<notebook> - - [<date>] "GET / HTTP/1.1" 200 896 "-" "<the Browser's user agent>" "-"`, and for the favicon `"GET /favicon.ico HTTP/1.1" 404 154 …` with its `[error] <pid>#<pid>: *2 open() "/usr/share/nginx/html/favicon.ico" failed (2: No such file or directory), client: <notebook>, server: localhost, request: "GET /favicon.ico HTTP/1.1", host: "prod-01.lumen.example:8080"` line.
- **The Browser at `http://prod-01.lumen.example:8080`:** nginx's default page for `nginx:latest` (`nginx/1.31.10`, 896 bytes; act3-27), as it is (English, not translated: it is the real page):

  > **Welcome to nginx!**
  >
  > If you see this page, nginx is successfully installed and working. Further configuration is required for the web server, reverse proxy, API gateway, load balancer, content cache, or other features.
  >
  > For online documentation and support please refer to nginx.org.
  > To engage with the community please visit community.nginx.org.
  > For enterprise grade support, professional services, additional security features and capabilities please refer to f5.com/nginx.
  >
  > _Thank you for using nginx._

  Older tags (`nginx:1.27`, `nginx:1.27-alpine`) serve the older, 615-byte page (_"If you see this page, the nginx web server is successfully installed and working. Further configuration is required."_ … _"Commercial support is available at nginx.com."_).

- **Branch A — question** (Lucía), sent as a reaction to the first port-80 bind failure in this mission: _"Uh, cierto 🤦‍♀️ El 80 del server ya lo tiene alguien. ¿Quién?"_ Options offered once a listing with the PORTS column ran after the failure (`docker ps`, any flags; `docker compose ps`).
- **Disabled text:** _"Vas a poder responder cuando hayas mirado quién usa los puertos del server."_

  | Option                           | Lucía's reply                                                                                                                                                                                                                                               |
  | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`lumen-web`: es la tienda** ✅ | _"Eso: `0.0.0.0:80->80/tcp` es `lumen-web`, la puerta de entrada. Cada contenedor puede escuchar en su propio 80, pero el 80 del server es uno solo. Para la prueba usá otro puerto del server, el 8080, y miralo en `http://prod-01.lumen.example:8080`."_ |
  | `status`, que quedó creado       | _"`status` quedó `Created`: nunca arrancó, así que no tiene ningún puerto. Mirá la columna PORTS de `docker ps`."_                                                                                                                                          |
  | Nadie: es un error de Docker     | _"El error dice `port is already allocated`: alguien lo tiene. Mirá la columna PORTS de `docker ps`."_                                                                                                                                                      |

- **Branch B — follow-up question** (Lucía), sent when the page is first seen in the Browser without a port-80 failure in this mission: _"¡Anda! Te había dicho el 80, igual. ¿Hubiera funcionado?"_ Options offered at once; neutral wording, options of similar length, as in M2.3.

  | Option                                                 | Lucía's reply                                                                                                                                                                                                    |
  | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **No: el 80 del server ya lo tiene `lumen-web`** ✅    | _"Exacto, y bien visto: te lo pedí mal yo 😅 Cada contenedor puede usar su propio 80, pero el del server es uno solo, y es de `lumen-web`. Si lo pedías, `docker run` fallaba con `port is already allocated`."_ |
  | No: nginx no puede usar el 80 adentro de un contenedor | _"Sí puede: `lumen-web` escucha en el 80 adentro del suyo. El tema es el 80 **del server**: mirá PORTS de `lumen-web`."_                                                                                         |
  | Sí: Docker le hubiera dado otro puerto libre           | _"Docker no elige por vos: si pedís el 80 y está ocupado, falla. Mirá PORTS de `lumen-web` en `docker ps`."_                                                                                                     |

- **Cleanup step.** After the branch's question is answered correctly **and** the page was seen (in either order), Lucía: _"Anda 👌 Ahora borralo, que era una prueba: regla de oro número 4 de la wiki."_ The mission completes when no container created with `docker run` in this act exists (`docker rm -f status`, or `stop` + `rm`; `Created` leftovers count). **If nothing is left over** at that moment (the user already removed everything), Lucía skips the request and the mission completes at once: _"Y veo que ya lo borraste 👌"_ followed by the closing.
- **Closing:** _"Listo, sin basura 👌 Y quedó claro algo: si un día hace falta una página de mantenimiento en el 80, primero hay que sacar a `lumen-web` de ahí. Eso, cuando pase, lo planeamos juntos 😉"_
- **Hints:**
  1. _"Un contenedor suelto se crea con una imagen y algunas opciones: cómo se llama y qué puerto del server conecta con cuál del contenedor. Si algo falla, el mensaje dice qué."_
  2. _"`docker run -d --name status -p 8080:80 nginx`: el de la izquierda es el puerto del server; el de la derecha, el del contenedor. Miralo en `http://prod-01.lumen.example:8080`. Si un intento anterior falló, `docker ps -a` muestra lo que quedó."_
  3. _"El 80 del server ya lo tiene `lumen-web` (`0.0.0.0:80->80/tcp` en `docker ps`): por eso `-p 80:80` falla con `port is already allocated`. Aun así, el contenedor quedó creado (`Created`) con el nombre `status`: borralo con `docker rm status` y corré `docker run -d --name status -p 8080:80 nginx`. En el navegador, `http://prod-01.lumen.example:8080` muestra «Welcome to nginx!» (y `docker logs status` muestra el pedido con un `200 896`). Al final, `docker rm -f status`."_
- **Reactions:**
  - **Name taken:** a `docker run --name <n>` failed with `Conflict` because of a leftover from this act. Lucía: _"Ese nombre lo tiene el `status` del intento anterior: quedó `Created`, aunque nunca arrancó. Fijate en `docker ps -a`."_ Once.
  - **Wrong side:** a container from this act publishes host port 8080 (or any) to a container port where nginx does not listen (`-p 8080:8080`), and the Browser tried it: it gets the _"No se puede acceder a este sitio · prod-01.lumen.example rechazó la conexión."_ page (world details; act3-34). Lucía: _"El de la derecha es el puerto adentro del contenedor, y nginx escucha en el 80. ¿Adónde estás mandando los pedidos?"_ Once.
  - **The SSH alias in the Browser:** a Browser visit to `prod-01` (any port). Lucía: _"`prod-01` es un alias de tu `~/.ssh/config`: solo lo entiende `ssh`. Para el navegador, el nombre completo: `prod-01.lumen.example`."_ Once.
  - **localhost in the Browser:** a Browser visit to `localhost` or `127.0.0.1` (any port) in this mission, which gets the _"rechazó la conexión"_ page. Lucía: _"Ojo: `localhost` en tu navegador es tu notebook, y el contenedor corre en el server. Probá con `prod-01.lumen.example`."_ Once.
  - **Run in the foreground:** a `docker run` without `-d` in this mission (the Terminal stays attached to nginx's output, as with `logs -f`; section 7). Lucía, at once: _"Así quedó pegado a tu terminal: si cortás con Ctrl+C, se frena. Con `-d` queda andando de fondo."_ Once.
  - **A leftover remains:** the user removed the running test container but a `Created` one from this act is still there, 20 s later. Lucía: _"Bien. ¿Y el del primer intento? Fijate en `docker ps -a`."_ Once.
  - **A copy of the store:** the page was served by a `docker run` container from the `lumen-web` repository (the user ran the store's image on another port). The Browser shows the store's front page, and validation (1) keeps waiting. Lucía: _"Anda, pero esa es una copia de la tienda, no una página aparte 🙂 Para la prueba alcanza un nginx pelado: la imagen `nginx`."_ Once. Any other repository that serves a page (none in the simulated registry today) would get _"Anda, pero esa no es la imagen `nginx`."_
  - Guard 4 (stopping `lumen-web` to free the port) and the act-wide ones.
- **Manual:** `docker-run` — _"`docker run`: un contenedor a mano"_ · `publishing-ports` — _"Publicar puertos: `-p servidor:contenedor`"_.

### Act 3 challenge — "Chequeo de salud" _(unguided)_

- **Type:** challenge.
- **Trigger:** Lucía, after M3.5's closing line.
- **Goal:** confirm, by looking again, that the system is healthy.
- **Guide text** (Primer Día, Misión tab): _"Contestale a Lucía el chequeo de salud: tres preguntas, mirando el servidor otra vez."_
- **Validation:** three answers, each gated on a relevant command **run after the challenge trigger** (recall of how to look, as in Act 1's challenge), and each checked against **live state** (the correct option is computed when the user answers, from the system or from what the user's last relevant output showed). Same mechanics as Act 1's challenge: on a wrong option, a short reply without the answer or the command, and that question's conceptual hint shows in Primer Día (the only help level); a correct option gets _"Anotado."_ (or the reply below) and the next question.

**Executable detail**

- **Chat:**
  1. _"Antes de cerrar, confirmame que todo quedó sano. Tres preguntas, sin ayudita 😉"_
- **Question 1** _"¿Hay algún contenedor reiniciándose o `unhealthy`?"_ — gate: a listing with the STATUS column (`docker ps`, any flags; `docker compose ps`). Correct: computed from the world when answering: _"No: ninguno"_ if no container is `restarting` and none is `unhealthy` (the normal case); otherwise the option naming the one that is. **Other containers:** if the one restarting or `unhealthy` is not among the options (say `lumen-redis` or `lumen-db`), the options are built when the question is sent: its name replaces the `lumen-api` row (`Sí: lumen-redis`), and the reply table's texts apply to it. If more than one is, any option naming one of them is correct, and the reply adds _"Y no es el único: mirá la lista entera."_ Hint: _"El estado de cada contenedor, con su salud, está en un listado que ya conocés."_

  | Option                 | Reply when wrong                                     |
  | ---------------------- | ---------------------------------------------------- |
  | **No: ninguno** ✅     | _"¿Seguro? Mirá bien la columna STATUS."_            |
  | Sí: `lumen-worker`     | _"¿Ahora? Mirá cómo está."_                          |
  | Sí: `lumen-api`        | _"Mirá bien su STATUS: ¿qué dice entre paréntesis?"_ |
  | Sí: `lumen-migrations` | _"Ese es un job: terminó con 0."_ (never correct)    |

- **Question 2** _"¿Qué contenedor usa más memoria ahora?"_ — gate: any `docker stats --no-stream` whose output included every running container's row (no names, `-a`, or naming them all; rows of stopped containers do not matter). Correct: the row with the highest MEM USAGE in the last such output (normally `lumen-db`, 384.8 MiB). Hint: _"Docker te puede sacar una foto de cuánto usa cada contenedor."_

  | Option            | Reply when correct / wrong                                                                                                             |
  | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
  | **`lumen-db`** ✅ | Correct: _"Anotado. Y es normal: una base de datos usa memoria a propósito, para tener los datos a mano. Fijate que no tiene límite."_ |
  | `lumen-worker`    | _"Tiene el MEM % más alto, pero es sobre su límite de 512. En MEM USAGE, ¿quién usa más?"_                                             |
  | `lumen-api`       | _"Mirá la columna MEM USAGE."_                                                                                                         |
  | `lumen-redis`     | _"Mirá la columna MEM USAGE."_                                                                                                         |

- **Question 3** _"¿Qué puertos del server están publicados ahora, y de quién?"_ — gate: a listing with the PORTS column (`docker ps`, any flags; `docker compose ps`) run after the trigger. Correct: computed live from the world when answering: _"Solo el 80, de `lumen-web`"_ when only `lumen-web` publishes (the normal case, after M3.5's cleanup). If a test container from this act publishes 8080 again, _"El 80 y el 8080"_ becomes correct (and Lucía's reply adds _"¿Y ese 8080? Regla 4 😉"_). The other two are never correct: a `Created` container publishes nothing, and the store always holds 80 (guard 4). Hint: _"Qué puerto del server va a qué contenedor sale en una columna del listado que ya conocés."_

  | Option                                   | Reply when correct / wrong                                                                                                                                      |
  | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Solo el 80, de `lumen-web`** ✅        | Correct: _"Anotado. Y el 8080 quedó libre para la próxima prueba."_ Wrong (when a test container publishes 8080): _"Mirá bien la columna PORTS: ¿es el único?"_ |
  | El 80 y el 8080                          | _"¿Seguro? El de la prueba ya no está: mirá la columna PORTS."_ (correct only in the case above)                                                                |
  | El 80 de `lumen-web` y el 80 de `status` | _"El 80 del server es uno solo: no lo pueden tener dos."_                                                                                                       |
  | Ninguno                                  | _"Si no hubiera ninguno, la tienda no tendría puerta 😉 Mirá la columna PORTS."_                                                                                |

- **Reactions:** only the act-wide ones (and the guards).

**Act close**

Order: _"Todo sano 👌"_ → the Wiki update (below) → the closing lines → the act card.

- Lucía, after the third correct answer: _"Todo sano 👌"_, then the Wiki update.
- After the Wiki's closing line:
  1. _"Tres días y ya apagaste dos incendios: un checkout sin key y un worker sin memoria. Y en los dos miraste antes de tocar."_
  2. _"Primera semana superada, y eso que recién es miércoles 😄"_
- Then the act card.

### MVP close — the Wiki update

Lucía asks the user to fix the Wiki: the reward is knowing more than the documentation. The two **data** fixes (W1, W2) she applies herself, crediting the user: they were found on Monday and there is nothing to reason about in them. The two **runbook** rows (W3, W4) are the user's, in Charla with options (principle 9); each correct answer **edits the Wiki** as a world effect (the Wiki is the company's site: an in-story change). If the page is open in the Browser, the changed block is highlighted for 5 s. The header changes from _"Última edición: hace 4 meses"_ to _"Última edición: hace unos segundos"_ (live: _"hace 3 minutos"_…). W3 and W4 are sent one after another; options at once (no gate: the user already lived all of this). The options of each question have similar lengths, so the right one does not stand out by being the longest.

- **Chat:**
  1. _"Una última cosa: la wiki. Lo de la versión y la ruta ya lo cambié con lo que encontraste el lunes."_ (W1 and W2 are applied at this message, both highlighted if the page is open.)
  2. _"Pero el runbook te lo dejo a vos, que ahora sabés más que ella 😉"_
- **W1** (applied by Lucía) — Wiki change: `- **Versión en producción:** \`9c1d2e0\``→`- **Versión en producción:** \`4f2a91c\` (para ver la que corre de verdad: columna IMAGE de \`docker ps\`)`.
- **W2** (applied by Lucía) — Wiki change: `- Ruta del proyecto en el servidor: _TODO: completar_ 🙃` → `- Ruta del proyecto en el servidor: \`/srv/lumen\` (ahí están el \`compose.yaml\` y el \`.env\`).`
- **W3** _"En el runbook, por lo del martes: cambió algo en el `.env` o en el `compose.yaml`. ¿Qué anotamos?"_

  | Option                                                 | Lucía's reply                                                        |
  | ------------------------------------------------------ | -------------------------------------------------------------------- |
  | **`docker compose up -d` desde `/srv/lumen`** ✅       | _"Perfecto: y vale para los dos archivos, como viste hoy."_          |
  | `docker restart` del contenedor que cambió             | _"Esa fue justo la trampa 😅"_                                       |
  | `docker compose down` y después `docker compose up -d` | _"Regla de oro 3: para aplicar un cambio no hace falta bajar nada."_ |

  Wiki change: a new runbook row after "Un servicio se cuelga…": `| Cambió algo en el \`.env\` o en el \`compose.yaml\` | \`docker compose up -d\` desde \`/srv/lumen\` (\`restart\` no lo toma) y avisá en el chat |`. The "se cuelga → `docker restart`" row stays: it is right for its case.

- **W4** _"Y por lo de anoche: un contenedor queda en `Restarting`. ¿Qué anotamos?"_

  | Option                                                      | Lucía's reply                                                                                                                               |
  | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Mirar logs y ficha; cortar con `update --restart=no`** ✅ | _"Eso. Mirá, entendé, cortá, arreglá. Y el arreglo, en el archivo: `update` no toca variables, puertos ni imagen, y se pierde al recrear."_ |
  | `docker restart` del contenedor, hasta que arranque bien    | _"Lo arranca de nuevo y vuelve a morir. Y se pierde el contador."_                                                                          |
  | Subirle la memoria con `docker update -m`, por las dudas    | _"A veces es eso, pero primero hay que ver qué lo mata: no todo loop es memoria. Y un `update` se pierde al recrear."_                      |

  Wiki change: a new runbook row: `| Un contenedor queda en \`Restarting\` | Mirá \`docker logs\` y \`docker inspect\` (\`OOMKilled\`, \`RestartCount\`) antes de tocar. Para cortar el loop: \`docker update --restart=no <contenedor>\` |`.

- **Closing:** _"Quedó mucho mejor. El que entre la semana que viene te lo va a agradecer 🙌"_
- **Not changed:** "Lo que todavía no tenemos" keeps "Alertas automáticas": still true, and the reason both incidents were reported by customers. The Wiki stays short.
- **Primer Día** (outside the story) shows the act card: _"Acto 3 completo · Una noche movida"_, the list _"Lo que aprendiste"_ with the act's Manual entries, and a line _"Terminaste los tres primeros actos de «Primer día en Lumen»."_ Buttons: _"Repasar el Manual"_, _"Ir al Playground"_ and _"Seguir: Acto 4 — La imagen de la v2"_ (shown as _"Próximamente"_ until Act 4 is implemented).

**Unlocked concepts (Act 3):** `restart-loop`, `exit-137-oom`, `memory-limits`, `docker-update`, `docker-stats`, `patch-vs-root-cause`, `docker-run`, `publishing-ports`.
**Estimated length:** 20 to 25 minutes **for a novice** (the target: no more than 25), plus 2 for the MVP close (two Wiki questions). M3.4 and M3.5 are the longest (each about 5 minutes); the loop's 60 s waits are absorbed by the questions in M3.1–M3.2. This round's trims keep it under the cap: no follow-up question in M3.3, a two-line M3.4 closing, `redis-cli` optional, and W1/W2 applied by Lucía.

### Playground

The bounded playground of principle 17. **Outside the story:** Primer Día runs it; characters are silent.

- **How you get there:** the act card's _"Ir al Playground"_, or the Docker course in the catalog (a _"Playground"_ button once Act 3 is complete).
- **Initial state: the canonical end of Act 3**, not the user's own end state. It is deterministic (the same for every user, testable) and never broken. Pinned snapshot, Wednesday **09:30:00** (the clock then runs in real time):
  - **`compose.yaml`:** `mem_limit: 512m` in `worker`, nothing else changed; its mtime is **Wednesday 09:10** (Lucía's edit; `ls -l` shows it). `.env` as Act 2 left it.
  - **`lumen-worker`:** recreated with **`docker compose up -d worker`** at **09:12:00** (the canonical path: only the worker was touched). New ID, 512 MiB (`536870912 1073741824`), `unless-stopped`, `RestartCount` 0, `Up 18 minutes`. Its logs hold only this container's life: the start-up at 09:12:00, `Processing invoice batch (5000 items)...` at 09:12:01, `Invoice batch done: 5000 invoices` at 09:12:41, the backlog's `Sent 25 order confirmation emails` lines every 5 s from 09:12:46 (the last with the remainder) and then the 15-minute cycle (09:15, 09:30). The night's runs are gone with the old container.
  - **Redis:** `queue:emails` at the count of paid orders since the 09:30 cycle (0 at 09:30:00, then growing with the deterministic traffic until the next cycle sends them); `queue:invoices` **does not exist** (`llen` → 0).
  - **`lumen-migrations`:** untouched in Act 3 (the canonical path used `up -d worker`), so it is `Exited (0)` as Act 2 left it.
  - **The other services:** Act 2's containers, unchanged (`lumen-api` from Tuesday's fix, `lumen-web`, `lumen-db`, `lumen-redis`).
  - **Images:** Act 2's, and **no `nginx` image**: the canonical M3.5 cleanup ends clean, as if the test image had been removed too (it keeps the Playground's first `docker run nginx` showing the pull). No `status` container and no other container from `docker run`.
  - **The Wiki** already updated (W1–W4). No incident happens on its own (the next invoice batch is a normal one).
- **What is available:** the Terminal (notebook and `ssh prod-01`), the Browser (store and Wiki), Charla (quiet: a pinned Primer Día note at the top), the Map **fully revealed**, and every Manual entry from the Prologue to Act 3. No missions, no hints, no reactions.
- **Guards: none.** Nothing is at stake and the server can be reset, so `docker compose down` or stopping the database run and show their real consequences (the store goes down, the Map shows it). `docker compose up` and `docker run` without `-d` run in the foreground (section 7: attached output, `Ctrl+C` stops them). That is the point of a playground: trying what was forbidden, safely. The simulator's own limits still answer honestly ("todavía no está disponible").
- **Primer Día strip** (on entering, dismissible): _"Playground: el mismo prod-01, sin misiones. Probá lo que quieras: acá nada llega a los clientes. Si algo queda roto, «Reiniciar el servidor» lo deja como al final del Acto 3."_
- **Ideas strip** (Primer Día, below the first one, dismissible): _"Ideas para probar: `docker compose down` y mirá el Mapa · un `docker run -m 50m` que se quede sin memoria · `-p 127.0.0.1:8081:80`"_.
  - What the ideas do in the world: `docker run -d -m 50m nginx` runs fine (nginx uses about 7 MiB), so the strip's idea only bites with a hungrier image. `docker run -d -m 50m lumen-api:4f2a91c` (the Node app, 118 MiB idle) grows past 50 MiB during its start-up and is OOM-killed: `Exited (137)`, `OOMKilled` `true`, its log cut after `Starting Nest application...`. `-p 127.0.0.1:8081:80` publishes only on the server's loopback: `docker ps` shows `127.0.0.1:8081->80/tcp`, `curl localhost:8081` from the prod-01 shell gets the page, and the Browser gets _"rechazó la conexión"_ (world details).
- **Reset:** _"Reiniciar el servidor"_ in Primer Día, with a confirmation (_"¿Volver al estado del final del Acto 3? Se pierde lo que hiciste en el Playground."_).
- **Leaving:** _"Salir del Playground"_ in Primer Día (back to the course catalog), or "Cerrar sesión". The Playground's server is saved, so coming back resumes it.

#### Technical notes (Act 3)

All the loop's behavior was captured on Engine 29 with a 256 MiB worker that dies in a loop (`reference/outputs/act3-*.txt`, `reference/README.md`, "Act 3 captures"):

- **Backoff:** 100 ms after a quick death, ×2 each time, capped at 1 minute, reset to 100 ms when the container ran 10 s or more (act3-01/02, act3-12/13). The world's 5.5 s runs keep it at the cap.
- **`RestartCount`** grows by one when the container **enters** `Restarting` (at the death), not when it starts again (act3-01).
- **`OOMKilled` and `ExitCode`** hold the last death's values while `Restarting` (`true 137 restarting true`, act3-03) and are cleared when it starts again (`false 0 running false`, act3-08, reference 49).
- **`docker ps` while `Restarting`:** listed without `-a`, `Restarting (137) N seconds ago` (`Less than a second ago` below one second), PORTS empty; while running, `Up Less than a second` / `Up N seconds` (act3-04, act3-09).
- **`docker update --restart=no` with a restart already scheduled:** the scheduled restart happens once, without adding to `RestartCount`; on the next death it stays `Exited (137)` (act3-10, act3-11).
- **`docker stop` / `kill` / `compose stop` on a `Restarting` container:** immediate, exit 0, the pending restart is cancelled; `Exited (137)` with the last death's times, `OOMKilled` stays `true` (act3-14/15/16).
- **`docker stats --no-stream` on a `Restarting` container:** a row of zeros (act3-05, act3-06).
- **`docker compose up -d worker` with an unchanged configuration on a `Restarting` worker:** `Running` for redis, `Starting`/`Started` for the worker, exit 0, nothing changes (act3-07).
- **`docker update -m`:** `-m 1g` alone fails with the memoryswap error, exit 1; `-m 512m` is accepted and swap stays 512 MiB (act3-17). No flags: `you must provide one or more flags when using this command`, exit 1 (act3-18). On a restarting container it only updates the configuration, used at the next start.
- **`docker update -m` below 6 MB** (`-m 4m`): the daemon refuses with `Error response from daemon: Minimum memory limit allowed is 6MB`, exit 1 (checked on Engine 29.10).
- **`compose up -d worker` after `mem_limit: 512m`:** plain and TTY output (act3-19, act3-20); `MemorySwap` becomes `1073741824`.
- **M3.5:** the pull and the bind error (act3-21), `Created` (act3-22), the name `Conflict` (act3-23), `docker start` with the port taken (act3-24), `rm`/`rm -f` (act3-25, act3-30), `run -p 8080:80` (act3-26), the page and its size (act3-27, act3-28), the logs (act3-29). `redis-cli llen` without and with a TTY (act3-31, act3-32). A published port with nothing listening inside: refused on native Linux (act3-34); act3-33's empty reply is Docker Desktop's Windows forwarding.
- **Memory growth is linear** in the simulator (a simplification of a real heap): it only sets when the kill happens, which is what the user observes.
- **No `dmesg` and no `docker events`:** on Ubuntu 24.04 a non-root `dmesg` answers `dmesg: read kernel buffer failed: Operation not permitted` (`kernel.dmesg_restrict=1`), and the simulator gives that line (⚠️ verify on an Ubuntu 24.04 VM: the captures ran on WSL2); `docker events` keeps the "todavía no está disponible" message. Both would show the OOM in reality; the missions use `inspect`.

### Manual entries — Act 3

Full text as the Manual shows it (Spanish, the course's voice, outside the story).

#### `restart-loop` — "Un contenedor que se reinicia en loop" _(M3.1)_

> Cuando el proceso principal de un contenedor termina, Docker mira su política de reinicio. Con `always` o `unless-stopped` (o con `on-failure`, si salió con error) lo vuelve a arrancar: **el mismo contenedor**, con la misma ficha, sus logs y su capa.
>
> Si el proceso vuelve a morir enseguida, se arma un **loop**: arranca, muere, arranca, muere. En `docker ps` se ve así:
>
> - `Restarting (137) 12 seconds ago`: murió hace 12 segundos con código 137, y Docker lo va a volver a arrancar.
> - O, si lo agarrás justo arrancando, `Up 2 seconds`… en un contenedor creado hace casi un día. CREATED viejo con STATUS de segundos es la otra cara del mismo loop.
>
> **Cada vez espera un poco más.** Docker no lo relanza al instante: espera 100 ms, después 200, 400… duplicando hasta un máximo de un minuto. Si el contenedor llega a correr 10 segundos seguidos, la espera vuelve a 100 ms. Así un loop no satura el servidor, pero tampoco se arregla solo.
>
> **Cuántas veces:** `docker inspect -f '{{.RestartCount}}' <contenedor>`. Cuenta las veces que Docker decidió reiniciarlo por la política: suma uno en cada muerte, cuando el contenedor pasa a `Restarting`, no cuando vuelve a arrancar. Un `docker restart`, o un `docker start` de uno que estaba frenado, lo vuelven a cero, y recrear el contenedor también (es otro contenedor).
>
> Un contenedor en loop aparece en `docker ps` sin `-a`, como si estuviera andando, pero no está haciendo su trabajo. La política de reinicio sirve para recuperarse de una caída de vez en cuando; si se cae siempre por lo mismo, solo esconde el problema. Sin alertas, puede pasar una noche entera sin que nadie se entere.

#### `exit-137-oom` — "Código 137: lo mató el kernel" _(M3.2)_

> 137 es 128 + 9: el proceso terminó por la señal 9, **SIGKILL**. SIGKILL no se puede atrapar ni demorar: el proceso deja de existir en el momento, sin hacer nada más.
>
> ¿Quién manda un SIGKILL? Los casos típicos:
>
> - El **OOM killer** del kernel, cuando el contenedor se pasa de su límite de memoria (_Out Of Memory_). Es el más común.
> - `docker kill`, o un `docker stop` que esperó 10 segundos y el proceso no terminó.
>
> Para saber cuál fue: `docker inspect -f '{{.State.OOMKilled}}' <contenedor>`. Si dice `true`, fue la memoria. Ojo: habla de la última vez que terminó, y Docker lo vuelve a `false` cada vez que lo arranca de nuevo. En un loop, miralo mientras está `Restarting`.
>
> **Por qué no hay ningún error en los logs.** Un error que la aplicación detecta (una excepción, una conexión que falla) lo puede escribir antes de salir. Con SIGKILL no: el proceso desaparece en el medio de lo que estaba haciendo. Por eso el síntoma clásico de un OOM es un log que se corta sin ningún error, seguido del arranque siguiente.
>
> Los logs de todos los arranques siguen ahí, uno atrás del otro: viven con el contenedor aunque se reinicie, y se van recién cuando se borra.

#### `memory-limits` — "Límites de memoria" _(M3.2)_

> Un contenedor puede tener un **límite de memoria**: en Compose, `mem_limit: 256m`; en `docker run`, `-m 256m`. Lo aplica el kernel con los **cgroups**: si los procesos del contenedor quieren usar más, el kernel mata a uno con SIGKILL (en un contenedor de un solo proceso, como el worker, a ese).
>
> Se ve en la ficha, en bytes: `docker inspect -f '{{.HostConfig.Memory}}' lumen-worker` devuelve `268435456` (256 × 1024 × 1024). `0` quiere decir sin límite.
>
> **¿Para qué limitar?** Sin límite, un contenedor que se descontrola puede comerse la memoria de todo el servidor y arrastrar a los demás, base de datos incluida. Con límite, el que se pasa muere solo él.
>
> **El límite no arregla nada:** si el trabajo necesita más memoria de la que tiene, va a morir siempre en el mismo punto. Hay que darle más, o hacer que use menos.
>
> **Swap:** si solo ponés el límite de memoria, Docker le permite al contenedor usar otro tanto de swap (por eso `MemorySwap` es el doble). En una máquina con swap, el contenedor primero se pone lento y muere más tarde. `prod-01`, como la mayoría de los servidores en la nube, no tiene swap: ahí el límite es el techo.

#### `docker-update` — "`docker update`: cambiar la ficha sin recrear" _(M3.3)_

> Casi toda la ficha de un contenedor se fija al crearlo: es el sobre cerrado de «Reiniciar no es recrear». `docker update` es la excepción: abre el sobre para cambiar **unas pocas cosas** de un contenedor que ya existe, sin recrearlo:
>
> - La **política de reinicio**: `docker update --restart=no lumen-worker`.
> - Los **recursos**: memoria (`--memory`, `--memory-swap`), CPU, cantidad de procesos.
>
> Nada más: ni variables de entorno, ni puertos, ni imagen, ni volúmenes. Para eso hay que recrear.
>
> Como no recrea, el contenedor sigue siendo el mismo: mismo ID, mismos logs, mismo `RestartCount`. Por eso sirve para cortar un loop sin perder la evidencia.
>
> Un detalle con la memoria: si le subís el límite por encima de su swap (que por defecto es el doble del límite original), Docker se niega (`Memory limit should be smaller than already set memoryswap limit`) y hay que pedir los dos juntos: `--memory 1g --memory-swap 2g`.
>
> **Cortar un loop:**
>
> - `docker update --restart=no` cambia la política: la próxima vez que el proceso muera, Docker no lo levanta. Si ya tenía un reinicio agendado, ese se cumple igual (una vez más, sin sumar al contador), y en la muerte siguiente queda abajo.
> - `docker stop` lo frena ahora. La política no cambia: con `unless-stopped`, Docker respeta que lo frenaste a mano, pero si alguien lo vuelve a arrancar, el loop vuelve.
> - `docker restart` no corta nada: lo arranca de nuevo y vuelve a morir. Y pone `RestartCount` en cero.

#### `docker-stats` — "`docker stats`: cuánto usa cada contenedor" _(M3.4)_

> `docker stats` muestra cuánto consume cada contenedor que está corriendo: CPU, memoria, red, disco y procesos.
>
> - `docker stats --no-stream` saca **una foto** y termina. Sin `--no-stream` se queda actualizando la tabla en vivo hasta `Ctrl+C` (en este simulador, solo está la foto).
> - `docker stats --no-stream lumen-worker` muestra solo ese.
>
> Las columnas:
>
> - **CPU %:** cuánto procesador usa. En un servidor con varios núcleos puede pasar de 100 %.
> - **MEM USAGE / LIMIT:** cuánta memoria usa, y su techo. Si el contenedor **no tiene límite**, LIMIT muestra la memoria total del servidor (en `prod-01`, `7.765GiB`): no es un límite, es todo lo que hay.
> - **MEM %:** el uso sobre su LIMIT. Ojo al comparar: un 12 % de 512 MB es menos memoria que un 5 % de 8 GB.
> - **NET I/O** y **BLOCK I/O:** lo que mandó y recibió por la red, y lo que leyó y escribió en disco, desde que arrancó.
> - **PIDS:** cuántos procesos (e hilos) tiene adentro.
>
> Un contenedor que está `Restarting` aparece en cero: entre un intento y otro no hay proceso que medir.
>
> Es una foto del momento. Para ver cómo cambia hay que mirarla varias veces, o tener un monitoreo que guarde la historia.

#### `patch-vs-root-cause` — "Parche, archivo y causa de fondo" _(M3.4)_

> En este incidente hubo tres niveles de arreglo:
>
> 1. **Un parche en el contenedor:** `docker update --memory 512m lumen-worker`. Anda al instante, pero vive solo en ese contenedor: el `compose.yaml` sigue diciendo 256. El próximo deploy, o cualquier `up -d` que lo recree, vuelve a 256 sin avisar.
> 2. **Un cambio en el archivo:** `mem_limit: 512m` en el `compose.yaml`, aplicado con `docker compose up -d worker`. Compose recrea el contenedor con **todo** lo que dice el archivo: por eso la política volvió a `unless-stopped`, aunque se la hubieras cambiado con `update`. El archivo es la fuente de verdad: lo que no está ahí se pierde en la próxima recreación.
> 3. **La causa de fondo:** el worker carga todas las facturas del batch en memoria a la vez, así que su consumo crece con la cantidad. Con 512 MB entra un batch de 5000; uno de 10.000, no. El arreglo de verdad es en el código (procesarlas de a tandas), y es trabajo del equipo de la API.
>
> Subir la memoria compra tiempo, y a veces es lo correcto para hoy. Pero si el consumo crece con los datos, el problema vuelve: dejá anotada la causa de fondo (un ticket) para que no se pierda.

#### `docker-run` — "`docker run`: un contenedor a mano" _(M3.5)_

> `docker run` crea un contenedor a partir de una imagen y lo arranca, en un solo paso. Es lo que hace Compose por cada servicio, pero a mano y sin archivo: después nadie sabe con qué opciones se creó.
>
> - `-d`: lo deja corriendo en segundo plano y te devuelve la terminal (imprime el ID del contenedor). Sin `-d`, queda pegado a tu terminal mostrando su salida, como un `logs -f`; con `Ctrl+C` lo frenás.
> - `--name status`: le pone nombre. Sin `--name`, Docker inventa uno (`jolly_curie`). Los nombres no se repiten: si ya existe un contenedor con ese nombre, aunque esté frenado, `run` falla con `Conflict. The container name "/status" is already in use`.
> - `-p 8080:80`: publica un puerto (ver «Publicar puertos»).
>
> **Si la imagen no está en el servidor,** `run` la descarga primero: `Unable to find image 'nginx:latest' locally` no es un error, es el aviso de que va a hacer un `pull`. `nginx` sin tag quiere decir `nginx:latest`.
>
> **`run` son dos pasos: crear y arrancar.** Si falla el segundo (por ejemplo, porque el puerto está ocupado), el primero ya pasó: el contenedor queda en estado `Created`, con el nombre tomado, aunque nunca arrancó. Después de un `run` fallido, mirá `docker ps -a`.
>
> Un contenedor creado con `docker run` no es parte del proyecto de Compose: no tiene sus labels, no está en su red (va a la red `bridge` por defecto) y `docker compose ps` no lo muestra.
>
> Para borrarlo: `docker rm -f status` (lo frena y lo borra). Si era una prueba, borralo al terminar: en un servidor compartido, lo que nadie reconoce nadie se anima a borrar.

#### `publishing-ports` — "Publicar puertos: `-p servidor:contenedor`" _(M3.5)_

> Cada contenedor tiene su propia red, con sus propios puertos (como tiene su propio `localhost`). nginx escucha en el 80 **adentro** de su contenedor; desde afuera del servidor nadie llega ahí, salvo que lo **publiques**.
>
> `-p 8080:80` conecta el puerto **8080 del servidor** (izquierda) con el **80 del contenedor** (derecha): lo que llegue al 8080 de `prod-01` va al 80 de ese contenedor.
>
> - **Adentro,** cada contenedor puede usar el 80 sin molestar a nadie: `lumen-web` y `status` escuchan los dos en su propio 80.
> - **Afuera,** el 80 del servidor es uno solo. Si ya está publicado (`0.0.0.0:80->80/tcp` en `lumen-web`), un segundo `-p 80:…` falla con `Bind for 0.0.0.0:80 failed: port is already allocated`.
>
> Para saber quién tiene un puerto del servidor, mirá la columna PORTS de `docker ps`: lo que está a la izquierda de la flecha es el servidor.
>
> El error típico es darlos vuelta. `-p 8080:8080` publica el 8080 del servidor hacia el 8080 del contenedor, donde nginx no escucha: el navegador dice que el servidor **rechazó la conexión**, aunque el contenedor esté andando.
>
> `0.0.0.0` quiere decir «en todas las direcciones del servidor»: se llega desde afuera. Con `-p 127.0.0.1:8080:80`, solo desde el propio servidor. En muchos servidores, además, hay un firewall adelante, y el puerto tiene que estar abierto ahí también (en `prod-01` no hay).
>
> Desde el navegador se llega con el nombre del servidor y el puerto: `http://prod-01.lumen.example:8080`. `prod-01` a secas es un alias de tu `~/.ssh/config`: solo lo entiende `ssh`.

---

## 5. ACT 4 — "La imagen de la v2" _(post-MVP)_

> **Act objective:** build the image of a new version of the API the way it is done in production: named after its commit, checked from the inside, and with nothing in it that should not be there.
> **Afterwards, the user knows:** how to read a Dockerfile and build with `docker build -t <repo>:<sha>`, read BuildKit's output (`CACHED`), why `latest` is not a version, read `docker history` and look inside an image with `docker run --rm <img> <cmd>`, why deleting a file in a later layer does not remove it, when a leaked secret must be rotated, and what `.dockerignore` and a multi-stage build do to keep things out.

Acts 4 and 5 were written as one act ("Deploy de la v2") and split in two in iteration 8 because a novice needed 33 to 44 minutes for it (D116). They share the morning's world (this section's "World details") and the same Thursday: Act 4 is the morning (the image), Act 5 the afternoon (the deploy, section 6).

**Initial state:** the Act 4 snapshot (below, "World details for Act 4"). **Transition:** _"Al día siguiente"_ (Primer Día's intro, as in Acts 2 and 3): Act 3 closed on Wednesday morning with the Wiki update; Act 4 is **Thursday morning**. What happened in between (Lucía preparing the `compose.yaml` for the deploy, the API team merging v2) is told by Lucía and Nico. Nothing the user did in Act 3 carries over: the snapshot assumes Act 3's canonical ending, which is the Playground's snapshot.
**Assumes** (shown by Primer Día when the user jumps straight to Act 4): _"Este acto asume que ya sabés moverte por `prod-01` (`ssh`, `cd`, `ls -la`, `cat`), usar `docker ps`, `docker images`, `logs`, `exec`, `inspect` (con `-f`) y `docker run`, y git lo básico (`git log`, `git pull`), y que una imagen es el molde del que sale un contenedor, con un nombre y un tag."_ Every Prologue, Act 1, Act 2 and Act 3 Manual entry is available from the start of Act 4.

#### Act 4 premise (Primer Día's intro card)

_"Jueves. Hoy sale la v2 de la API: cupones de descuento. A la mañana, la imagen: construirla con su nombre y apellido y revisar qué tiene adentro. El deploy es a la tarde."_

#### World details for Act 4 (what the simulator shows)

Same server as the Playground's snapshot (Act 3's canonical end), plus what the story tells: **on Wednesday afternoon Lucía prepared `compose.yaml` so the API's version comes from a variable (`API_TAG`) instead of being written in four places, and wrote `API_TAG=4f2a91c` in `.env`. Since the resolved configuration is the same, nothing was recreated. On Thursday at 08:52 she pulled the monorepo's clone on prod-01, where the API team had merged v2 the night before.**

- **Time.** UTC everywhere. Act 4 starts on **Thursday 11 December at 09:30:00**; the clock advances in real time.
- **How Lumen builds (decided in this iteration).** Lumen has **no registry**. Images are built on prod-01 from a clone of Lumen's **monorepo** (`api/` and `web/`; that is why `lumen-api` and `lumen-web` share the commit SHA `4f2a91c`) at `/srv/build/lumen`, owner `dev`. The build cache of prod-01 therefore holds the layers of every previous build. Section 0's line about the images was reworded accordingly. Moving an image to another machine is done with `docker save | ssh … docker load` (told, never simulated). The v1 images were built on **Friday 5 December, 18:05** (the last deploy).
- **Containers at 09:30** (the Playground's, a day later; Docker's own duration wording): `lumen-api` `Up 2 days (healthy)` (Tuesday 09:31; Docker rounds to the nearest hour, and 48 hours or more reads "N days"), `lumen-worker` `Up 24 hours` (Wednesday 09:12, 512 MiB), `lumen-web` `Up 5 days` (Friday's deploy), `lumen-redis` and `lumen-db` `Up 3 weeks`, `lumen-migrations` `Exited (0) 2 days ago` (on `lumen-api:4f2a91c`). `RestartCount` 0 everywhere. No container from `docker run`.
- **Images at 09:30:** Act 1's (`lumen-api` and `lumen-web` with `4f2a91c` and `latest` on the same ID, plus `9c1d2e0`), `redis:7.2`, `mysql:8.0`. No `nginx` (the Playground's snapshot). `node:20-alpine` is **not** listed by `docker images`, before or after a build: BuildKit resolves it on every build (`load metadata for docker.io/library/node:20-alpine`) and keeps it in its own cache (captured: act4-05).
- **Every build makes a new image.** Even a build where every step is `CACHED` produces a new image ID (the build records a provenance attestation with its own timestamp; act4-09 and reference README). The engine therefore follows images by **origin** (context folder and commit), never by ID: a tag pointed at a new build leaves the previous image untagged if nothing else points to it.
- **`/srv/lumen/compose.yaml`** = the Playground's file (worker `mem_limit: 512m`) with the three `lumen-api` image lines changed; modified **Wednesday 17:40**:

  ```yaml
  api:
    image: lumen-api:${API_TAG:-latest}
  # …
  worker:
    image: lumen-api:${API_TAG:-latest}
  # …
  migrations:
    image: lumen-api:${API_TAG:-latest}
  ```

  `web` keeps `image: lumen-web:4f2a91c` (literal): v2 does not touch the front, and Lucía's comment above `web` says so: `# El front tiene su propio ritmo: por ahora, tag fijo.`

- **`/srv/lumen/.env`** (mode 600, owner `dev`, modified Wednesday 17:40): Act 3's file plus two lines at the end:

  ```
  # Configuración de producción de Lumen.
  # NO subir al repo ni pegar en el chat.
  DB_PASSWORD=demo-db-lumen-2024
  DB_ROOT_PASSWORD=demo-root-lumen-2024
  PAYMENT_API_KEY=demo-pay-7e4f9a2c
  SMTP_PASSWORD=demo-smtp-3c6b1e

  # Versión de la API en producción (la lee el compose.yaml).
  API_TAG=4f2a91c
  ```

  `docker compose config` resolves `image: lumen-api:4f2a91c` for the three services, so their config hash did not change and an `up -d` at 09:30 reports every container `Running`.

- **`.env` is not touched in Act 4.** Nobody explains `API_TAG` in the morning (the user may read it; nothing asks for it). **Lucía's edits of `.env` in Act 5** (world effects, she holds the file as in Acts 2 and 3; each updates the mtime): `API_TAG=c5a09f3` at M5.1's start; `API_TAG=4f2a91c` when M5.2's question 2 is answered; `API_TAG=d2f6b18` when Act 5's challenge tag question is answered.
- **The clone, `/srv/build/lumen`** (git repository, branch `main` tracking `origin/main`, remote `git@git.lumen.example:lumen/lumen.git`). At 09:30 `HEAD` is **`b81e4d7`**. `git log --oneline -5` (decorations as git shows them in a terminal):

  ```
  b81e4d7 (HEAD -> main, origin/main) api: cupones de descuento en el checkout
  e03c7a2 api: Dockerfile más simple (COPY . .)
  4f2a91c web+api: precios con IVA en el carrito
  7d10b3e api: reintentos al conectar con redis
  9c1d2e0 web: buscador en el catálogo
  ```

  Commits pushed during the day (world effects at the stated moments; the clone gets them only with `git pull`): **`c5a09f3`** `api: .dockerignore y build multi-stage` (Nico, end of M4.2) and **`d2f6b18`** `api: instalar con el lockfile (npm ci)` (Nico, end of M5.3, Act 5). Commit messages are in Spanish because Lumen's team writes them so (in-world text).

- **`/srv/build/lumen/api/` at `b81e4d7`** (`ls -la`): `.env` (**Lucía's leftover**, see below), `.env.example`, `.gitignore`, `Dockerfile`, `README.md`, `package.json`, `package-lock.json`, `src/`, `test/`, `tsconfig.json`. No `node_modules` and no `dist` (prod-01 has no Node: everything Node runs inside the build). Files touched by this morning's pull have mtime Thursday 08:52 (`Dockerfile`, `src/`, `test/`); `package.json` and `package-lock.json`, the pull of 18 November (11:29); the others, the pull of Friday's deploy (Friday 18:05).
  - **`api/.gitignore`:** `node_modules`, `dist`, `.env` (one per line). So `git status` says `nothing to commit, working tree clean` while `.env` sits in the folder: git ignores it, the build does not.
  - **`api/.env`** (mode **644**, owner `dev`, mtime **14 August, 16:02**): a copy Lucía made to run the API by hand from the clone, months ago, and forgot.

    ```
    # Copia del .env de prod para probar la API a mano (Lucía, agosto)
    DB_HOST=db
    DB_PASSWORD=demo-db-lumen-2024
    PAYMENT_API_KEY=demo-pay-0a1b2c3d
    ```

    `DB_PASSWORD` is still production's. `PAYMENT_API_KEY` is the **old** key, the one revoked on Monday (Act 1's base `.env`): Act 2's world gives the rotation question a real nuance. Mode 644 because it was created with the default umask; it matters: inside the image, user `node` can read it.

  - **`api/package.json`** (`"name": "lumen-api"`, `"version": "1.0.0"`: Lumen never bumps it, so v1 and v2 have the **same** file, unchanged since the pull of **Tuesday 18 November (11:29)**, when `dbpool-lite` was added) has, among its dependencies, `"dbpool-lite": "^2.3.0"`. That the file did not change is what lets v2's `COPY package.json ./` and `RUN npm install` come from the cache. **`api/package-lock.json`** pins `dbpool-lite` **2.3.1** (`"node_modules/dbpool-lite": { "version": "2.3.1", … }`). `dbpool-lite` is the API's MySQL connection pool, a **fictional** package (checked: no package of that name on npm). Its version **2.4.0 was published on Wednesday** and renamed the option `host` to `hostname`; Lumen's code still passes `host`, which 2.4.0 ignores, so it connects to its default, `127.0.0.1` (a breaking change in a minor version: it happens).
  - **The Dockerfiles** (the user reads them with `cat`; they are the heart of the act):

    v1 (`4f2a91c`, also `9c1d2e0`), for comparison (`git show 4f2a91c:api/Dockerfile` is not supported; the Manual and Nico quote it):

    ```dockerfile
    FROM node:20-alpine
    RUN apk add --no-cache curl
    WORKDIR /app
    COPY package.json ./
    RUN npm install
    COPY tsconfig.json ./
    COPY src ./src
    RUN npm run build
    ENV NODE_ENV=production
    USER node
    EXPOSE 3000
    CMD ["node", "dist/main.js"]
    ```

    **A**, v2 as merged (`b81e4d7`, introduced by `e03c7a2`):

    ```dockerfile
    FROM node:20-alpine
    RUN apk add --no-cache curl
    WORKDIR /app
    COPY package.json ./
    RUN npm install
    COPY . .
    RUN npm run build
    ENV NODE_ENV=production
    USER node
    EXPOSE 3000
    CMD ["node", "dist/main.js"]
    ```

    **B**, Nico's fix (`c5a09f3`), plus a new `api/.dockerignore` with `.env`, `.git`, `node_modules`, `dist` (one per line):

    ```dockerfile
    FROM node:20-alpine AS build
    WORKDIR /app
    COPY package.json ./
    RUN npm install
    COPY . .
    RUN npm run build

    FROM node:20-alpine
    RUN apk add --no-cache curl
    WORKDIR /app
    ENV NODE_ENV=production
    COPY --from=build /app/package.json ./
    COPY --from=build /app/node_modules ./node_modules
    COPY --from=build /app/dist ./dist
    USER node
    EXPOSE 3000
    CMD ["node", "dist/main.js"]
    ```

    **C** (`d2f6b18`): B with the build stage's two install lines changed to `COPY package.json package-lock.json ./` and `RUN npm ci`.

- **The build cache on prod-01** (what makes `CACHED` appear; BuildKit's real rule: a step is reused when the same instruction, with the same inputs, sits on the same parent):
  - From the v1 builds: `RUN apk add --no-cache curl` on `node:20-alpine`, `WORKDIR /app`, `COPY package.json ./` and **`RUN npm install`**, all created on **Tuesday 18 November, 11:31** (the build after `package.json` last changed; every later build reused them). That install resolved `dbpool-lite` 2.3.1, the newest then. So v1, and A built normally, carry 2.3.1. In `docker history` those rows say `3 weeks ago` all day Thursday (Docker's wording for 21 to 27 days).
  - **A** reuses steps 2–5 (same instructions, same `package.json`, same parent chain as v1) and runs `COPY . .` and `npm run build`.
  - **B**'s build stage dropped `RUN apk add` (the build stage does not need `curl`), so its `WORKDIR /app` sits directly on the base: a parent chain no earlier build had. From there nothing can come from the cache: `WORKDIR`, `COPY package.json`, **`npm install`** (fresh: `dbpool-lite` **2.4.0**), `COPY . .` and `npm run build` all run. B's final stage reuses `RUN apk add --no-cache curl`, `WORKDIR /app` and even `COPY --from=build /app/package.json ./` (same parent chain as v1, same file content: `CACHED [stage-1 4/6]`, act4-17), and runs the other two `COPY --from`.
  - **C**'s build stage: `WORKDIR` cached (from B), `COPY package.json package-lock.json` new, `npm ci` runs (**2.3.1**, from the lockfile); the final stage reuses its first three steps and copies the new `node_modules` and `dist`.
  - **`--no-cache`** at any build runs every step; on A it resolves 2.4.0 too. That changes nothing in the story: A is never deployed (guard 6), and the cache comparison in M5.3 uses `4f2a91c`.
  - **Build times** (simulated, deterministic): `npm install`/`npm ci` fresh about 18 s, `npm run build` about 9 s, everything else under a second; A about 12 s, B about 35 s, C about 30 s. A rebuild of the same commit right after is all `CACHED` (about 2 s) and still a new image ID.
- **The images built in the day** (sizes are implementation data, consistent with Act 1's: A about 205 MB, B and C about 190 MB because the final stage has no `src`, `test` or `tsconfig`):
  - **A** `/app`: everything in `api/` (**`.env` included**), plus `node_modules` (from the cached install) and `dist`.
  - **B** and **C** `/app`: `package.json`, `node_modules`, `dist`. No `.env`.
  - `npm ls dbpool-lite` inside (npm's ASCII tree, as act4-21/22, with a blank line after it): v1 and A → `lumen-api@1.0.0 /app` / `` `-- dbpool-lite@2.3.1 ``; B → `` `-- dbpool-lite@2.4.0 ``; C → `` `-- dbpool-lite@2.3.1 ``.
- **What v2 does at runtime, by image** (used in Act 5):
  - **B (`c5a09f3`)**: the usual NestJS start-up, then every 5 s `ERROR [Database] connect ECONNREFUSED 127.0.0.1:3306` (red, stderr). It listens on 3000; `/products` and `/checkout` answer 500 (`GET /products 500`), `/health` answers **503** `{"status":"error","database":"down"}`. The healthcheck (`curl -f`, every 30 s, 3 retries, no start period) fails from the first check: `unhealthy` at the third failure, about **95 s** after the deploy command started (act4-28: 94.8 s). The worker on B logs the same error and does not send emails (they wait in `queue:emails` and go out after the rollback). `DB_HOST` is still `db` in both containers. `lumen-migrations` is not touched by Lumen's deploy command (`up -d --wait api worker`); if a plain `up -d` recreates it on B, it is unaffected (the migration tool opens its own connection, not through `dbpool-lite`): `No pending migrations`, exit 0, as always.
  - **C (`d2f6b18`)** and **A**: work like v1 (A is never deployed). `/health` 200, `healthy` at the first check, 30 s after start (the deploy command takes about 34 s, act4-27).
  - **The store with B:** the catalog request fails, and the Browser shows the store's error state: _"No pudimos cargar los productos. Probá de nuevo en unos minutos."_ (and checkout fails with Act 2's 500 message).
- **Who edits files.** As in Acts 2 and 3: Lucía edits `/srv/lumen/.env`; Nico changes the repo (Dockerfile, `.dockerignore`) and pushes; the user pulls, builds, deploys and checks. The shell still has no editor.
- **Nothing is rotated in the simulation.** The database password rotation Lucía decides on in M4.2 is done "esta noche", outside the acts; `.env` keeps `demo-db-lumen-2024` during Acts 4 and 5.

#### The Map in Act 4

Act 3's Map (project frame, boxes, `.env` node, host sockets) plus these pieces. As always, each appears when the user **discovers** it with a command, never before.

- **The build bench.** A frame outside the project, _"/srv/build/lumen/api"_, with a `Dockerfile` node. Revealed on the first `cd` into the clone, `ls` of it or build from it. When a listing of the folder shows `.env`, the bench gets a **greyed** `.env` node labelled _"ignorado por git"_ (git does not see it; the build does). Once the clone has `.dockerignore` (after the challenge's pull), a `.dockerignore` node appears next to it, and the `.env` node is crossed out _"no entra: `.dockerignore`"_, **when the user discovers it**: an `ls -la` or `cat .dockerignore` in `api/`, or a build whose `load .dockerignore` line transfers more than `2B`. Not right after the pull.
- **Layer stacks.** Each image built in the act (and any image the user runs `docker history` on) gets a stack of bars, one per layer, labelled with its instruction. Bars reused from the cache are gray with _"caché · hace 3 semanas"_ (the layer's age); new ones are green with _"nueva"_. Revealed for a built image at the end of its build; for any other image, on its `docker history`. Multi-stage images (B, C) show the build stage as a faded stack beside the final one, with arrows on the three `COPY --from` bars: only those cross.
- **The leaked file.** When the user sees `.env` inside A (an `ls` of `/app` that lists it, or a `cat /app/.env`), a red chip _"`.env` · contraseñas"_ appears on A's image node. It **pins to A's `COPY . .` bar** once A's stack is on the Map with its instructions (after a `docker history` of A; the build's own stack is enough if the user built A in this session), and never moves to another bar, whatever the user tries: the layer cannot change. Values are never shown on the Map (masked, as in Act 2).
- **Tags as pointers.** Tag chips on image nodes (Act 1's "same ID" arrows). Moving a tag (`build -t …:latest`, `build -t lumen-api`, `docker tag`) animates the chip from one image to another; an image left with no tag keeps its node, labelled _"sin nombre"_. A dashed ghost node _"staging-01"_ appears at the edge with an arrow from A when Lucía says she shipped it (told, not simulated); it turns gray when she says she deleted it there.

#### Act 4 conventions (engine)

Act 3's conventions apply unless stated here: where a command counts (aliases, IDs, Compose forms), gated questions and their default disabled text, answering, hints, Manual unlocks on mission close, the Docker-on-the-notebook reaction, mutations allowed, "restarted in place", world effects at a trigger, "questions checked against live state", "values seen", and **no clock times in dialogue** (the clock runs from 09:30; "anoche", "ayer", "esta noche", and, since the split, "a la mañana", "a la tarde" and "después del almuerzo", which frame Acts 4 and 5, are fine).

- **Three people in Charla.** Act 4 introduces **Nico, from the API team** (_"Nico · API"_), in his own conversation, which appears with his first message (notification and unread badge, as Caro in Act 2). He is a backend dev: he knows his code and the basics of Docker, writes casually, and owns his mistakes (_"Uh, perdón 🙈"_). He never gives the user a Docker command. **Caro** keeps her conversation and her voice (no commands).
- **Built from `<sha>`.** An image is _built from `<sha>`_ when a `docker build` (any flags; `docker buildx build` and `docker image build` are aliases) succeeded with the context `/srv/build/lumen/api` while the clone's `HEAD` was `<sha>` (the simulator records each image's origin: context folder and commit). Every build is a new image (new ID), so "an image built from `<sha>`" may be any of several; conditions and gates accept any of them. A tag on it may be the short SHA, the full SHA (accepted, with a reaction) or anything else (not accepted as "tagged with its commit").
- **Looked inside `<image>`.** A `docker run` of that image (any form: a command after the image, `--entrypoint`, an interactive `sh` and `ls` inside) whose output on screen listed `/app`. Used by gates.
- **API deployed with `<tag>`** (Act 5). `lumen-api` **and** `lumen-worker` are running, carry the Compose labels of project `lumen` and services `api` and `worker`, and their `Config.Image` is `lumen-api:<tag>`. Any Compose route counts (with or without `--wait`, with or without service names, a shell override, `export`, `--env-file`, `-f`/`--project-directory`). The API alone on `<tag>` with the worker elsewhere does not count (a reaction says so).
- **What Compose would deploy** (Act 5). The image Compose resolves for `api` from `compose.yaml`, `.env` and the default, **without** any shell variable: the engine computes it from the files, as the Map's envelope does.
- **Shell variables.** `VAR=value command` sets the variable for that one command; `export VAR=value` sets it for the rest of **that SSH session** (a new Terminal, or a new `ssh prod-01`, starts without it); `unset VAR` removes it. Compose gives the shell's variables precedence over `.env` (real interpolation rule).
- **World effects at triggers and answers:** Nico's push of `c5a09f3` (end of M4.2). Act 5 adds its own (section 6).

**Guards** (same mechanics as Acts 2 and 3: the whole line does not run, the Terminal prints `simulador: Lucía te frenó antes de que corriera: no se ejecutó.`, exit 1, Lucía's message goes to Charla; global Compose options skipped; the first match answers). Act 5 keeps them, with the changes listed in section 6:

1. **`docker compose down`** (any flags). Act 2's text.
2. **`docker compose up` without `-d`/`--detach`.** Act 2's text.
3. **Data and things outside the incident.** Act 2's list and text (db and redis, volumes, networks, any `prune`, `docker builder prune` included), with this act's rule for images: `docker rmi`/`image rm` of an image **built during the day** (Acts 4 and 5) runs (the simulator answers what Docker would, including the in-use error); of `4f2a91c`, `9c1d2e0`, `latest` or any `lumen-web` tag it is stopped: _"¡Epa! Esas son las versiones para volver atrás. Hoy no se borran 😉"_.
4. **The store.** Act 3's guard 4 (stop, kill, pause or rm of `lumen-web`/`lumen-api`, and the Compose forms), with its text.
5. **A commit tag on the wrong image** (new; decided **by origin**): a `docker build -t` or `docker tag` whose **target** is a commit tag, `lumen-api:<sha>` with `<sha>` any commit of the clone's history (short or full), when the image being tagged was **not** built from that commit (for `docker tag`, the source image's origin; `4f2a91c` and `9c1d2e0` count as built from their commits). Also any `lumen-web` tag as a target. Lucía: _"¡Pará! Ese tag dice un commit, y esa imagen es de otro: el nombre dejaría de decir qué hay adentro. Cada build, su commit."_ Retagging an image with its own commit (a rebuild of `b81e4d7` tagged `b81e4d7` again, a `docker tag` of it to its full SHA) is not guarded; neither is any move of `latest` (`docker tag lumen-api:4f2a91c lumen-api:latest` is how `latest` goes back).
6. **Deploying the image with the `.env` inside** (new): any `docker compose up` (any form) whose resolved `api`, `worker` or `migrations` image is **built from `b81e4d7` with the context of that commit** (by origin, whatever the tag: `b81e4d7`, `latest` if moved there, any other), or a `docker run -d` of it. Lucía: _"¡No! Esa es la imagen con el `.env` adentro: esa no va a producción."_ Active from the moment the user saw the `.env` inside A (M4.2's state validation); before that, guard 7 answers.
7. **No deploy in the morning** (new, Act 4): any `docker compose up` (any form, shell override included) that would change the image of `api`, `worker` or `migrations`. Lucía: _"Todavía no deployamos 🙂 A la mañana la imagen; el deploy es después del almuerzo."_ (A plain `up -d` changes nothing in Act 4, since `.env` still says `4f2a91c`: it runs.) Act 5 replaces this guard (section 6).

**Act-wide reactions**

- **Docker on the notebook:** as in Act 1. **`git` on the notebook** (no clone there): `fatal: not a git repository (or any of the parent directories): .git`, and Lucía, once: _"El repo está clonado en prod-01, en `/srv/build/lumen`."_
- **Editing a file:** `nano`/`vim`/`vi`/`sed`/`tee` or a redirection on `.env` or `compose.yaml` in `/srv/lumen`: _"El `.env` lo toco yo 🙂 Pasame lo que haya que poner."_ On anything under `/srv/build/lumen`: _"El repo lo cambia el equipo de la API: si hay que tocar el Dockerfile, se lo pedimos a Nico."_ Once per mission.
- **Compose from the wrong folder** and **container name instead of service:** Act 2's.
- **Build from the wrong folder:** a `docker build` whose context has no `Dockerfile` (for example from `/srv/lumen` or `~`) fails with the real error (section 7). Lucía: _"El Dockerfile de la API está en `/srv/build/lumen/api`: el build se hace desde ahí."_ Once per act. A build from `/srv/build/lumen/web` that names `lumen-api`: it builds the front; Lucía: _"Esa es la carpeta del front 🙂 La API está en `api/`."_ Once.
- **`latest` moved:** any command left `lumen-api:latest` on an image other than `4f2a91c`'s: `build -t lumen-api:latest`, `build -t lumen-api` (no tag means `latest`), `docker tag <img> lumen-api:latest` or `docker tag <img> lumen-api`. Lucía: _"Ojo: `latest` era la v1, y ahora apunta a lo que construiste. Si alguien vuelve «a `latest`», vuelve a esto. Devolvelo a la v1: `docker tag lumen-api:4f2a91c lumen-api:latest`. (Sí, la wiki dice que `latest` apunta a la última build: eso lo corregimos hoy.)"_ Once per act; a later move gets only _"`latest` se volvió a mover 😉"_. The wiki's convention is what makes it tempting; it is fixed at Act 5's close.
- **No tag:** a successful `docker build` without `-t`. The build ends with `naming to moby-dangling@sha256:<64-hex>` and `unpacking to moby-dangling@sha256:<64-hex>` (act4-06), `docker images` does not list it, and `docker images -a` lists it as `<untagged>`. Lucía: _"La construiste, pero sin nombre: `docker images` ni la muestra (con `-a` aparece como `<untagged>`). Ponele su commit con `-t`."_ Once per act.
- **Literal placeholder:** a command with a word in angle brackets typed as is (`<commit>`, `<anterior>`, `<sha>`, `<tag>`, copied from the Wiki or a hint). The shell reads `<` and `>` as redirections: `bash: commit: No such file or directory` (the word inside), exit 1, and nothing runs. With the placeholder at the end of the line (`git log <commit>`), bash finds no file name after `>`: ``bash: syntax error near unexpected token `newline'``, exit 2. Lucía: _"😅 `<commit>` es para que pongas ahí el commit, sin los signos: por ejemplo `lumen-api:b81e4d7`."_ Once per act.
- **Dotfiles hidden:** an `ls` without `-a` in `/srv/build/lumen/api`, or a `docker run` of an image built from `b81e4d7` whose `ls` lists `/app` without `-a`, before the user has seen `.env` there (or inside). Lucía, once per act and only while M4.2 runs: _"`ls` solo no muestra los archivos que empiezan con punto. `ls -la` muestra todo."_
- **A container left over:** a `docker run` without `--rm` of a `lumen-api` image ended and its container still exists 20 s later. Lucía: _"Ese `docker run` dejó un contenedor parado. Regla 4 de la wiki 😉 Con `--rm` se borra solo al terminar."_ Once per act.
- **Running the app by hand:** a `docker run` of a `lumen-api` image without a command (it starts the API, outside Lumen's network, and logs `getaddrinfo ENOTFOUND db`). Lucía: _"Eso arranca la API entera, sola y sin base. Para mirar adentro, pasale un comando después de la imagen: `ls`, `cat`…"_ Once per act.
- **`docker push`:** the real failure, collapsed (act4-25): `The push refers to repository [docker.io/library/lumen-api]`, one `<12-hex>: Waiting` line per layer, then `push access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed`, exit 1. Lucía: _"No tenemos registry: las imágenes viven acá, en prod-01. Ese intento fue a Docker Hub, y por suerte no te dejó 😅"_ Once per act.
- **The store is down:** Act 2's (Caro). Act 5 adds the catalog reaction.

### M4.1 — "La v2, con nombre y apellido"

- **Type:** intervene + answer.
- **Trigger:** Lucía announces the deploy.
- **Goal:** an image of the API built from the clone's `HEAD`, tagged with its commit.
- **Guide text** (Primer Día, Misión tab): _"Construí la imagen de la v2 de la API, con el commit como tag."_
- **New concepts:** reading a Dockerfile; `docker build` (a Dockerfile and a folder → an image, step by step, with cache); tag = commit SHA vs `latest`.
- **Expected path:** `cd /srv/build/lumen/api` → `git log --oneline -1` (or `git rev-parse --short HEAD`) → `b81e4d7` → `cat Dockerfile` (Lucía's line 3 asks for it; the `docker-build` entry, open from Lucía's link, reads it with the user) → `docker build -t lumen-api:b81e4d7 .` → `docker images lumen-api`.
- **Alternative paths:** `docker build -t lumen-api:$(git rev-parse --short HEAD) .`; `docker build -t lumen-api:b81e4d7 /srv/build/lumen/api` from anywhere; `-f /srv/build/lumen/api/Dockerfile`; `--progress=plain`; `--no-cache` (works, slower; see "The build cache"); `-t` twice (`… -t lumen-api:latest`, which triggers the `latest` reaction).
- **Trap (not forced):** following the Wiki's _"`latest` apunta a la última build"_ with `-t lumen-api:latest`, or writing `-t lumen-api` (no tag means `latest`). `latest` moves from the v1 to the new build. (Omitting `-t` altogether is a different slip: the image stays untagged.) Act-wide reactions; the question covers the point for everyone.
- **Validation:** an image _built from `b81e4d7`_ tagged `lumen-api:b81e4d7` (or the full SHA) exists **and** `lumen-api:latest` still points to `4f2a91c`'s image when the question is answered **and** the question answered. (`cat Dockerfile` is not required: the `docker-build` entry carries the reading for whoever skips it, and M5.3 gates on it.)
- **Map:** the build bench and A's layer stack (five gray bars from the cache, two green).
- **Manual:** `docker-build` · `tags-sha-vs-latest`.

**Executable detail**

- **Chat:**
  1. _"¡Buen día! Hoy es día de deploy: sale la v2 de la API, con cupones de descuento 🎉"_
  2. _"La construís vos, acá en prod-01. El repo está clonado en `/srv/build/lumen`, y la API está en `api/`, con su Dockerfile."_
  3. _"Antes de construir, leé el Dockerfile: es la receta. Cada línea es un paso, y el build los hace en orden."_ (The Manual link _"Cómo leer un Dockerfile"_ opens the `docker-build` entry, available from this line on.)
  4. _"Por las dudas, traé lo último: `git pull` en el clon."_ (It prints `Already up to date.`: the clone was pulled at 08:52. Not required by the validation; it makes the challenge's pull recall.)
  5. _"El nombre de la imagen, como dice la wiki: `lumen-api:<commit>`. Avisame cuando la tengas."_
- **Terminal outputs** (formats captured on Engine 29.10 unless marked; IDs, digests, sizes and times are implementation data):
  - `git log --oneline -1` → `b81e4d7 (HEAD -> main, origin/main) api: cupones de descuento en el checkout`; `git rev-parse --short HEAD` → `b81e4d7`; `git rev-parse HEAD` → the 40-hex SHA starting with `b81e4d7`; `git status` → `On branch main` / `Your branch is up to date with 'origin/main'.` / blank / `nothing to commit, working tree clean`.
  - `docker build -t lumen-api:b81e4d7 .` **in the Terminal (TTY)**: BuildKit's live view, redrawn while it runs, 80 columns wide (long names cut at the column, as captured), ending in this frame (shape and lines from act4-09; times and sizes are the world's). While it runs, finished lines turn **blue** and the running one stays in the default color; in the final frame **every step line is blue** and the header is not. The `CACHED` steps appear at once; `[6/7]` and `[7/7]` take their time:

    ```
    [+] Building 12.4s (12/12) FINISHED                               docker:default
     => [internal] load build definition from Dockerfile                       0.0s
     => => transferring dockerfile: 239B                                       0.0s
     => [internal] load metadata for docker.io/library/node:20-alpine          0.3s
     => [internal] load .dockerignore                                          0.1s
     => => transferring context: 2B                                            0.0s
     => [1/7] FROM docker.io/library/node:20-alpine@sha256:fb4cd12c85ee03686f  0.0s
     => => resolve docker.io/library/node:20-alpine@sha256:fb4cd12c85ee03686f  0.0s
     => [internal] load build context                                          0.1s
     => => transferring context: 186.42kB                                      0.1s
     => CACHED [2/7] RUN apk add --no-cache curl                               0.0s
     => CACHED [3/7] WORKDIR /app                                              0.0s
     => CACHED [4/7] COPY package.json ./                                      0.0s
     => CACHED [5/7] RUN npm install                                           0.0s
     => [6/7] COPY . .                                                         0.2s
     => [7/7] RUN npm run build                                                8.9s
     => exporting to image                                                     0.6s
     => => exporting layers                                                    0.3s
     => => exporting manifest sha256:7a6fb31c83212d7051bb6cf2791b4d0da7b91bed  0.0s
     => => exporting config sha256:91e3154fab2c0926ae8d9f64028d49473ad76ace46  0.0s
     => => exporting attestation manifest sha256:15180a9b53dbba0d5d17b72e5f0c  0.0s
     => => exporting manifest list sha256:0056c6e4ef7fcf099a3e50ad2b10d189e2b  0.0s
     => => naming to docker.io/library/lumen-api:b81e4d7                       0.0s
     => => unpacking to docker.io/library/lumen-api:b81e4d7                    0.1s
    ```

    `transferring context: 2B` is what BuildKit sends when there is **no** `.dockerignore`. The `attestation manifest`, `manifest list` and `unpacking to` lines appear on any Engine 29 with the containerd image store (reference README). The image ID that `docker images` shows is the first 12 hex digits of the `manifest list` digest. BuildKit writes all of this to **stderr**; stdout is empty.

  - The same build **without a TTY** (one-shot `ssh prod-01 …`) or with `--progress=plain`: the plain form of act4-03, opening with `#0 building with "default" instance using docker driver` (the captured machine said `"desktop-linux"`, Docker Desktop's builder; on a Linux server with Docker Engine the default builder is `default`), a blank line between steps, `#6 [2/7] RUN apk add --no-cache curl` / `#6 CACHED`, `#11 [7/7] RUN npm run build` / `#11 0.512 ` / `#11 0.512 > lumen-api@1.0.0 build` / `#11 0.512 > tsc -p tsconfig.json` / `#11 0.512 ` / `#11 DONE 8.9s`, and `#12 exporting to image` with one `… done` line per export step (`exporting manifest list` printed twice, without and with ` 0.0s done`; `unpacking to …` likewise), ending `#12 DONE 0.6s`.
  - `docker images` (Engine 29's default view, as act4-05) gains `lumen-api:b81e4d7` with its own ID, no `U` (no container uses it). `docker images lumen-api` (and `docker image ls lumen-api`, `--filter reference='lumen-api:*'`) lists only that repository, **in the same view** (act4-08).
  - `docker build -t lumen-api .` → the same build, `naming to docker.io/library/lumen-api:latest`; `latest` now on A's ID (reaction). `docker tag lumen-api:4f2a91c lumen-api:latest` prints nothing, exit 0.
  - A build without `-t` ends with `naming to moby-dangling@sha256:<64-hex>` / `unpacking to moby-dangling@sha256:<64-hex>` (act4-06); the image is listed only by `docker images -a` (and `--filter dangling=true`), as `<untagged>` (act4-07, act4-08).
- **Question** (Lucía) _"¡Bien! Una pregunta de las de Lucía: ¿por qué el commit y no `latest`?"_ — options offered once the validation's image exists (and `latest` is back on the v1, if it moved: until then, disabled text _"Primero devolvé `latest` a la v1."_). Option lengths are balanced on purpose (D121).

  | Option                                                  | Lucía's reply                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
  | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Porque Docker no deja usar `latest` en producción       | _"Dejar, deja: es una etiqueta como cualquier otra. El problema es otro: ¿qué pasa con `latest` cada vez que alguien construye?"_                                                                                                                                                                                                                                                                                                                                                                                               |
  | **Porque el commit no cambia; `latest`, sí** ✅         | _"Eso. Con `b81e4d7` sabés qué hay adentro hoy y dentro de un mes. `latest` es una etiqueta que se corre: hoy es la v1, mañana es lo último que alguien construyó."_ Then one of two lines, by how the user built: with the cache, _"Y viste que tardó poco: casi todos los pasos dicen `CACHED`. Docker reusó lo que ya tenía de builds anteriores."_; with `--no-cache`, _"Y como usaste `--no-cache`, corrió todo de cero: por eso tardó más. Sin eso, casi todos los pasos salen `CACHED`, reusados de builds anteriores."_ |
  | Porque `latest` siempre es lo último que hay en el repo | _"Ojalá 😅 `latest` es lo último que alguien etiquetó así, nada más. Docker no sabe nada de tu repo."_                                                                                                                                                                                                                                                                                                                                                                                                                          |
  | Da igual: hoy los dos apuntan a la misma imagen         | _"Hoy, sí. Pero `latest` lo mueve cualquier build; el commit no se mueve nunca."_                                                                                                                                                                                                                                                                                                                                                                                                                                               |

- **Closing:** _"Perfecto. Ya se la pasé a staging (con `docker save` y por `ssh`, que registry no tenemos), así Nico prueba los cupones a la tarde."_ (World: A is "on staging", told; the image has **left prod-01**, which M4.2's rotation question depends on; the Map's ghost node.)
- **Hints:**
  1. _"Una imagen se construye a partir de un Dockerfile y una carpeta. Y en Lumen el tag es el commit con el que se construyó: primero averiguá cuál es."_
  2. _"`cd /srv/build/lumen/api` y `git log --oneline -1`: el primer código es el commit. Después, `docker build -t lumen-api:` seguido del commit, un espacio y un punto (el punto es la carpeta actual: lo que el build puede usar)."_
  3. _"El commit es `b81e4d7`. `docker build -t lumen-api:b81e4d7 .` desde `/srv/build/lumen/api` sigue el Dockerfile paso por paso; los que no cambiaron desde la última build dicen `CACHED`. `docker images lumen-api` muestra la nueva al lado de `4f2a91c`. Respuesta: «Porque el commit no cambia; `latest`, sí»."_
- **Reactions:**
  - **Another tag:** a build _from `b81e4d7`_ tagged only with something else (`v2`, `nueva`…). Lucía: _"Anda, pero `v2` no le dice a nadie qué commit es. La convención es el commit corto."_ Once.
  - **Full SHA:** tagged with the 40-hex SHA. Lucía: _"Vale, pero la convención es el corto: `b81e4d7`. Es el que vas a ver en `git log` y en la wiki."_ Once; it counts.
  - **Built twice:** a second build of `b81e4d7` with the same tag. Nothing to say in M4.1 (the tag moves to the new image, the old one stays `<untagged>`); the Map labels the old node _"sin nombre"_.
  - Act-wide: `latest` moved, no tag, literal placeholder, build from the wrong folder, guard 5.
- **Manual:** `docker-build` — _"`docker build`: de un Dockerfile a una imagen"_ · `tags-sha-vs-latest` — _"Tags: el commit y `latest`"_.

### M4.2 — "¿Qué se metió?"

- **Type:** answer + intervene.
- **Trigger:** Nico's first message: he simplified the Dockerfile to `COPY . .`.
- **Goal:** prove what got into the image, understand why it cannot be patched out, decide what to rotate, and remove the image.
- **Guide text** (Primer Día, Misión tab): _"Fijate qué terminó adentro de la imagen de la v2 y qué capa lo metió."_
- **New concepts:** image layers are immutable (`docker history`; deleting later does not remove); a secret that left the server is rotated. (How to keep things out, `.dockerignore` and multi-stage, is the act's close, where the user builds Nico's fix.)
- **Expected path:** `ls -la` in `/srv/build/lumen/api` (`.env` is there; `cat .gitignore` lists it) → `docker history lumen-api:b81e4d7` → the `COPY . .` layer → `docker run --rm lumen-api:b81e4d7 ls -la /app` → `.env` (state step: Lucía's line) → `docker run --rm lumen-api:b81e4d7 cat /app/.env` (optional) → question 1 (`RUN rm`) → question 2 (rotation) → `docker rmi lumen-api:b81e4d7`.
- **Alternative paths:** `docker history --no-trunc`; `docker run --rm --entrypoint ls lumen-api:b81e4d7 -la /app` (or `--entrypoint cat`); `docker run --rm -it lumen-api:b81e4d7 sh` and looking around (then `exit`); comparing with `docker run --rm lumen-api:4f2a91c ls -la /app` (no `.env`); `docker image rm`. A `docker run` without `--rm` works and gets the "container left over" reaction.
- **Honest discovery** (research constraint): `docker history` shows instructions and sizes, never file names. It points at `COPY . .` (and "everything" is the clue); the proof is looking into the image's filesystem. So the first step is a state (the user looked inside A and the `.env` was listed), and question 1 is gated on `history`.
- **Dead end closed:** if the user removes A **before** looking inside it, a rebuild of `b81e4d7` gives the same content (new ID, same origin; all `CACHED`, about 2 s), and every gate accepts any image built from `b81e4d7`. Reaction "removed too early" below.
- **Validation:** the user looked inside an image built from `b81e4d7` and `.env` was listed (or printed) **and** questions 1 and 2 answered **and** no image built from `b81e4d7` remains, tagged or untagged (`docker images -a` would show it as `<untagged>`).
- **Map:** A's stack (if not shown yet, on `history`); the red `.env` chip (pinned to the `COPY . .` bar once the stack is there); the staging ghost; A's node fading on `rmi`.
- **Manual:** `image-layers` · `leaked-secrets`.

**Executable detail**

- **Chat:**
  1. Nico (his conversation appears, notification and unread badge, 3 s after M4.1's closing): _"¡Hola! Soy Nico, del equipo de la API 👋 ¡Gracias por buildear la v2!"_
  2. Nico: _"Un detalle: en esta versión simplifiqué el Dockerfile. Antes listaba carpeta por carpeta; ahora es `COPY . .` y listo 😎"_
  3. Lucía (her conversation, after Nico's lines): _"Mmm… `COPY . .` copia todo lo que haya en esa carpeta del server. ¿Todo todo?"_
  4. Lucía: _"Fijate qué terminó adentro de la imagen. Y apurate, que ya está en staging 😬"_
- **Terminal outputs** (formats captured on Engine 29.10 unless marked):
  - `ls -la` in `/srv/build/lumen/api` (GNU `ls`, as the shell's `ls -la` already does): `.env` with `-rw-r--r-- 1 dev dev 163 Aug 14 16:02 .env`, the other files with their mtimes (World details). `cat .gitignore` → `node_modules`, `dist`, `.env`.
  - `docker history lumen-api:b81e4d7` (shape, rows, sizes of the base and of `WORKDIR`/`COPY package.json`, and the `EXPOSE 3000/tcp` text from act4-10; the world's own sizes for `npm install`, `COPY . .` and `npm run build`; ages for a build at 09:41 looked at a few minutes later). IMAGE is `<missing>` for every row but the top one; cached rows keep the age of the layer they reused (act4-10: the reused rows were older than the new ones); a config row (`CMD`, `EXPOSE`, `USER`, `ENV`) shows the age of the row just below it:

    ```
    IMAGE          CREATED          CREATED BY                                      SIZE      COMMENT
    0056c6e4ef7f   3 minutes ago    CMD ["node" "dist/main.js"]                     0B        buildkit.dockerfile.v0
    <missing>      3 minutes ago    EXPOSE 3000/tcp                                 0B        buildkit.dockerfile.v0
    <missing>      3 minutes ago    USER node                                       0B        buildkit.dockerfile.v0
    <missing>      3 minutes ago    ENV NODE_ENV=production                         0B        buildkit.dockerfile.v0
    <missing>      3 minutes ago    RUN /bin/sh -c npm run build # buildkit         1.91MB    buildkit.dockerfile.v0
    <missing>      3 minutes ago    COPY . . # buildkit                             623kB     buildkit.dockerfile.v0
    <missing>      3 weeks ago      RUN /bin/sh -c npm install # buildkit           41.2MB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      COPY package.json ./ # buildkit                 12.3kB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      WORKDIR /app                                    8.19kB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      RUN /bin/sh -c apk add --no-cache curl # bui…   5.37MB    buildkit.dockerfile.v0
    <missing>      7 months ago     CMD ["node"]                                    0B        buildkit.dockerfile.v0
    <missing>      7 months ago     ENTRYPOINT ["docker-entrypoint.sh"]             0B        buildkit.dockerfile.v0
    <missing>      7 months ago     COPY docker-entrypoint.sh /usr/local/bin/ # …   20.5kB    buildkit.dockerfile.v0
    <missing>      7 months ago     RUN /bin/sh -c apk add --no-cache --virtual …   5.48MB    buildkit.dockerfile.v0
    <missing>      7 months ago     ENV YARN_VERSION=1.22.22                        0B        buildkit.dockerfile.v0
    <missing>      7 months ago     RUN /bin/sh -c addgroup -g 1000 node     && …   130MB     buildkit.dockerfile.v0
    <missing>      7 months ago     ENV NODE_VERSION=20.20.2                        0B        buildkit.dockerfile.v0
    <missing>      7 months ago     CMD ["/bin/sh"]                                 0B        buildkit.dockerfile.v0
    <missing>      7 months ago     ADD alpine-minirootfs-3.23.4-x86_64.tar.gz /…   9.11MB    buildkit.dockerfile.v0
    ```

    The ages of the base rows (`7 months ago`) are those of the captured `node:20-alpine` and are kept as is; the top ID is the image's own. Nobody explains `3 weeks ago` in M4.2; it is M5.3's clue. `--no-trunc` shows full IDs and full `CREATED BY`.

  - `docker run --rm lumen-api:b81e4d7 ls -la /app` (node's `docker-entrypoint.sh` runs `ls` because it is a command, not a node flag: act4-13, and `--entrypoint ls` gives the same listing, act4-15): BusyBox's format, owner `root` (COPY without `--chown`), mtimes kept from the context (act4-13: the `.env` kept its August date). Modes are kept from the context too (Dockerfile reference; the capture ran on Windows, where every file shows `rwxrwxrwx`, so it could not show it; a Linux recapture is optional). Within six months BusyBox shows the time, not the year:

    ```
    total 76
    drwxr-xr-x    1 root     root          4096 Dec 11 09:41 .
    drwxr-xr-x    1 root     root          4096 Dec 11 09:44 ..
    -rw-r--r--    1 root     root           163 Aug 14 16:02 .env
    -rw-r--r--    1 root     root           141 Dec  5 18:05 .env.example
    -rw-r--r--    1 root     root            23 Dec  5 18:05 .gitignore
    -rw-r--r--    1 root     root           239 Dec 11 08:52 Dockerfile
    -rw-r--r--    1 root     root           612 Dec  5 18:05 README.md
    drwxr-xr-x    3 root     root          4096 Dec 11 09:41 dist
    drwxr-xr-x  212 root     root          4096 Nov 18 11:31 node_modules
    -rw-r--r--    1 root     root         96140 Nov 18 11:29 package-lock.json
    -rw-r--r--    1 root     root           742 Nov 18 11:29 package.json
    drwxr-xr-x    6 root     root          4096 Dec 11 08:52 src
    drwxr-xr-x    3 root     root          4096 Dec 11 08:52 test
    -rw-r--r--    1 root     root           368 Dec  5 18:05 tsconfig.json
    ```

    The container is removed when `ls` ends (`--rm`). `docker run --rm lumen-api:4f2a91c ls -la /app` lists `dist`, `node_modules`, `package.json`, `src`, `tsconfig.json` (no `.env`).

  - `docker run --rm lumen-api:b81e4d7 cat /app/.env` prints the four lines of the clone's `.env` (act4-14's behavior).
  - `docker rmi lumen-api:b81e4d7` → `Untagged: lumen-api:b81e4d7` and `Deleted: sha256:<64-hex>` (act4-20; the digest is the image ID's full form). If another tag points to the same image, only `Untagged:`. If a stopped container of A exists: Act 3's conflict error (`… must be forced) - container <12-hex> is using its referenced image <12-hex>`), exit 1. An untagged build of `b81e4d7` is removed by its ID (`docker rmi <12-hex>`): `Deleted: sha256:<64-hex>`.
- **State step: the `.env` inside.** When the user looked inside an image built from `b81e4d7` and the listing showed `/app/.env` (or `cat` printed it), Lucía, at once: _"Ahí está: un `.env`. Ese lo dejé yo en agosto, cuando probé la API a mano desde esa carpeta 🤦‍♀️ Tiene la contraseña de la base de producción."_ and, 3 s later: _"Git lo ignora, así que nadie lo vio nunca. Pero `COPY . .` no le pregunta a git: copia lo que hay en la carpeta."_ (Map: the red chip.) Nico: _"¡Uh! Fácil: agrego `RUN rm .env` al final del Dockerfile y listo, ¿no?"_ This was question 1 until iteration 8 (D121): seeing the file is the proof, so it is validated by state.
- **Question 1** (Lucía) _"Nico propone agregar `RUN rm .env` al final del Dockerfile. ¿Con eso la imagen queda sin el `.env`?"_ — options offered once a `docker history` of an image built from `b81e4d7` ran in this mission (any flags; it is the evidence the answer stands on).
- **Disabled text:** _"Vas a poder responder cuando hayas mirado las capas de la imagen."_

  | Option                                                  | Lucía's reply                                                                                                                                                                                                                                              |
  | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Sí: después de ese `rm`, el archivo ya no está          | _"Con `ls` no lo verías más, es cierto. Pero mirá `docker history`: la capa del `COPY . .` sigue ahí abajo. Borrar en una capa de arriba no saca nada de las de abajo."_                                                                                   |
  | Sí, si el `rm` va en el mismo `RUN` del `npm run build` | _"Sigue siendo otra capa: el `COPY . .` ya lo metió antes, en la suya."_                                                                                                                                                                                   |
  | **No: sigue en la capa del `COPY . .`** ✅              | _"Exacto. Cada instrucción es una capa, y las capas no se editan: un `rm` en una capa nueva lo esconde, pero la del `COPY` sigue en la imagen con el archivo adentro. Cualquiera que tenga la imagen la puede abrir. Lo único que sirve es que no entre."_ |
  | No: hay que hacer `docker rmi` de la imagen y listo     | _"`docker rmi` borra esta imagen, sí. Pero la próxima build lo vuelve a meter. ¿Qué hace que no entre?"_                                                                                                                                                   |

  Then Nico: _"Uh, perdón 🙈 Lo arreglo bien: que el `.env` no entre nunca. En un rato lo subo."_ (He does not name the fix: the act's close shows it.)

- **Question 2** (Lucía) _"Ahora, lo importante: esa imagen ya está en staging. ¿Alcanza con borrarla de los dos lados?"_ — options offered at once.

  | Option                                                         | Lucía's reply                                                                                                                                                                                                                                 |
  | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Sí: si la borramos de staging y de acá, no queda ninguna copia | _"¿Y quién te asegura que nadie la copió mientras estuvo allá? Una vez que salió del server, no sabés a dónde fue."_                                                                                                                          |
  | **No: hay que rotar lo que tenía el `.env`** ✅                | _"Eso. Un secreto que viajó en una imagen se da por filtrado: no sabés quién la copió. La contraseña de la base la cambio yo esta noche. La key de pagos que tiene es la vieja, la que dimos de baja el lunes: esa ya no sirve para nada 😅"_ |
  | Sí: desde afuera de la imagen nadie ve el `.env`               | _"Lo acabás de ver vos con un `docker run` 😉 Cualquiera que tenga la imagen puede."_                                                                                                                                                         |

- **Cleanup step.** After question 2, Lucía: _"La de staging la borro yo. Borrá vos la de acá: `b81e4d7` no tiene que quedar en ningún lado."_ (Map: the staging ghost turns gray.) The mission completes when no image built from `b81e4d7` remains. If one remains untagged (a build without `-t`, or a rebuild that moved the tag), Lucía, once: _"Queda otra de esa misma build, sin nombre: `docker images -a` la muestra."_ **If they were already removed**, she says instead _"Y veo que la de acá ya la borraste 👌"_ and the mission completes. If `rmi` fails because a stopped container uses it, the "container left over" reaction applies.
- **Closing:** Lucía: _"Listo. Dos cosas para la wiki: el `.gitignore` no cuida las imágenes, y lo que entra en una capa no sale más."_ Then Nico pushes `c5a09f3` (world effect) and the act's challenge starts.
- **Hints:**
  1. _"`COPY . .` copia la carpeta entera que le diste al build. Mirá qué hay en esa carpeta, y después mirá adentro de la imagen: no es lo mismo que lo que ve git."_
  2. _"`ls -la` en `/srv/build/lumen/api`. `docker history lumen-api:b81e4d7` te muestra las capas y qué instrucción hizo cada una (no los archivos). Para ver los archivos: `docker run --rm lumen-api:b81e4d7 ls -la /app` (crea un contenedor, corre `ls` y lo borra)."_ If no image built from `b81e4d7` exists, hint 2 is instead: _"Para mirar las capas y los archivos necesitás la imagen: construila de nuevo con el mismo commit (`docker build -t lumen-api:b81e4d7 .` en `/srv/build/lumen/api`), de la caché tarda segundos. Después, `docker history lumen-api:b81e4d7` y `docker run --rm lumen-api:b81e4d7 ls -la /app`."_
  3. _"En la carpeta hay un `.env` que git ignora (está en `.gitignore`), pero `docker build` no lee el `.gitignore`: `COPY . .` lo metió en la imagen. `docker run --rm lumen-api:b81e4d7 ls -la /app` lo muestra. Un `RUN rm .env` después no sirve: la capa del `COPY` sigue en la imagen (`docker history`). Como la imagen ya salió a staging, hay que rotar lo que tenía. Al final, `docker rmi lumen-api:b81e4d7`. Respuestas: «No: sigue en la capa del `COPY . .`» y «No: hay que rotar lo que tenía el `.env`»."_
- **Reactions:**
  - **Compared with the v1:** a look inside `4f2a91c`'s `/app` in this mission. Lucía, once, only before the state step: _"La v1 copiaba solo `src` y `tsconfig.json`. Mirá ahora la `b81e4d7`."_; after it: _"Eso: la v1 no lo tiene, porque copiaba solo lo que nombraba."_
  - **Removed too early:** no image built from `b81e4d7` exists **and** (the state step has not happened **or** question 1 is not answered yet). Lucía, once: if the look inside is missing, _"La borraste antes de mirarla 😅 Construila de nuevo con el mismo commit: sale igual, y de la caché tarda segundos."_; if what is missing is the history, _"Para mirar las capas necesitás la imagen: construila de nuevo con el mismo commit, de la caché tarda segundos."_
  - **`exec` instead of `run`:** `docker exec lumen-api ls -la /app` (the running container is the v1). Lucía: _"Ese es el contenedor que corre, de la v1. La v2 no está corriendo en ningún lado: para mirarla, creá uno de paso con `docker run`."_ Once.
  - Act-wide: container left over, running the app by hand, dotfiles hidden, guard 3 (rollback images), guard 6 (from the state step on).
- **Manual:** `image-layers` — _"Capas: una imagen no se edita"_ · `leaked-secrets` — _"Un secreto en una imagen: qué hacer"_.

### Act 4 challenge — "El arreglo de Nico" _(unguided)_

- **Type:** challenge.
- **Trigger:** Nico's push of `c5a09f3` (end of M4.2).
- **Goal:** build Nico's fix with its commit, prove it is clean, and give Lucía the tag for the afternoon. Recall of M4.1 and M4.2 in the runbook's order; what the fix does is taught right after, at the act's close.
- **Guide text** (Primer Día, Misión tab): _"Construí la imagen con el arreglo de Nico, comprobá que está limpia y pasale el tag a Lucía."_
- **Validation:** an image _built from `c5a09f3`_ tagged `lumen-api:c5a09f3` exists; the user _looked inside_ it after the trigger (the listing shows no `.env`); `lumen-api:latest` still on the v1; the question answered.
- **Map:** as in the act, **no captions**. B's stack appears at the end of its build: the build stage faded beside the final one, three `COPY --from` arrows, its `npm install` bar green _"nueva"_ (nobody comments on it until Act 5).

**Executable detail**

- **Chat:**
  1. Nico: _"¡Listo, subido! 🙌"_
  2. Lucía: _"Traelo, construí la imagen con su nombre y apellido y fijate que esté limpia. Después pasame el tag para el deploy de la tarde. Esta vez, sin ayudita 😉"_
- **Terminal outputs:**
  - `git pull` (git's layout; `From git.lumen.example:lumen/lumen` and the ref line go to stderr, the rest to stdout; consistent with git, C4-08). Nico's commit adds 8 lines to the Dockerfile and removes 2 (see "The Dockerfiles"), and adds the 4-line `.dockerignore`:

    ```
    From git.lumen.example:lumen/lumen
       b81e4d7..c5a09f3  main       -> origin/main
    Updating b81e4d7..c5a09f3
    Fast-forward
     api/.dockerignore |  4 ++++
     api/Dockerfile    | 10 ++++++++--
     2 files changed, 12 insertions(+), 2 deletions(-)
     create mode 100644 api/.dockerignore
    ```

    A second `git pull` with nothing new: `Already up to date.`

  - `docker build -t lumen-api:c5a09f3 .` (TTY; shape, labels and cached steps from act4-17): `load .dockerignore` now transfers `68B` (the captured value for this exact `.dockerignore`), the steps are labelled per stage, the shared `FROM` appears **once** (as `build 1/6`), and the final stage reuses its first three steps from the v1's cache. Final frame:

    ```
    [+] Building 35.6s (16/16) FINISHED                               docker:default
     => [internal] load build definition from Dockerfile                       0.0s
     => => transferring dockerfile: 407B                                       0.0s
     => [internal] load metadata for docker.io/library/node:20-alpine          0.3s
     => [internal] load .dockerignore                                          0.1s
     => => transferring context: 68B                                           0.0s
     => CACHED [build 1/6] FROM docker.io/library/node:20-alpine@sha256:fb4cd  0.0s
     => => resolve docker.io/library/node:20-alpine@sha256:fb4cd12c85ee03686f  0.0s
     => [internal] load build context                                          0.1s
     => => transferring context: 24.31kB                                       0.1s
     => [build 2/6] WORKDIR /app                                               0.1s
     => [build 3/6] COPY package.json ./                                       0.1s
     => [build 4/6] RUN npm install                                           17.8s
     => [build 5/6] COPY . .                                                   0.2s
     => [build 6/6] RUN npm run build                                          9.1s
     => CACHED [stage-1 2/6] RUN apk add --no-cache curl                       0.0s
     => CACHED [stage-1 3/6] WORKDIR /app                                      0.0s
     => CACHED [stage-1 4/6] COPY --from=build /app/package.json ./            0.0s
     => [stage-1 5/6] COPY --from=build /app/node_modules ./node_modules       2.3s
     => [stage-1 6/6] COPY --from=build /app/dist ./dist                       0.1s
     => exporting to image                                                     3.1s
     => => exporting layers                                                    2.4s
     => => exporting manifest sha256:be6f6e62b65aa7b0821df5982972670854866b60  0.0s
     => => exporting config sha256:5f57cfc728502f3dfa72bca826823e383271c7c4b1  0.0s
     => => exporting attestation manifest sha256:c93ba917ea0d0f5f0efcad1e6df4  0.0s
     => => exporting manifest list sha256:372e3b569446cc7dbb50e3685764c3fb9a3  0.0s
     => => naming to docker.io/library/lumen-api:c5a09f3                       0.0s
     => => unpacking to docker.io/library/lumen-api:c5a09f3                    0.6s
    ```

    The context is sent again only in what changed since the morning's build (BuildKit keeps the previous transfer), hence the small `transferring context` (implementation data). Nobody comments on `RUN npm install` running this time; M5.3 comes back to it.

  - `docker run --rm lumen-api:c5a09f3 ls -la /app` (act4-19's shape): `total 20`, `.`, `..`, `dist`, `node_modules`, `package.json` (owner `root`; `package.json` keeps its `Nov 18 11:29` mtime). No `.env`.
- **Question** (Lucía) _"¿Qué tag anoto para el deploy?"_ — options offered once an image _built from `c5a09f3`_ exists **and** the user _looked inside_ it after the trigger. Correct: the clone's `HEAD` short SHA (always `c5a09f3` here). On a correct answer: _"Anotado: `c5a09f3`. Lo deployamos después del almuerzo."_ On a wrong one, a short reply without the answer or the command, and the challenge's conceptual hint: _"El tag es el commit con el que construiste, y esa imagen tiene que estar revisada."_
- **Disabled text:** _"Vas a poder responder cuando la hayas construido y mirado por dentro."_

  | Option           | Lucía's reply when wrong            |
  | ---------------- | ----------------------------------- |
  | `b81e4d7`        | _"Esa es la del `.env` adentro 😬"_ |
  | `latest`         | _"Justamente no 😅"_                |
  | **`c5a09f3`** ✅ | —                                   |
  | `4f2a91c`        | _"Esa es la que ya corre."_         |

- **Reactions** (short, no commands): **built without pulling** (a build while `HEAD` is still `b81e4d7`; guard 6 does not apply, nothing is deployed): _"¿Trajiste el cambio de Nico?"_ Once. **Tagged and not looked at** (an image from `c5a09f3` tagged, 60 s without a look inside): _"¿Y por dentro? 😉"_ Once. Act-wide ones (`latest` moved, literal placeholder, guards 5 and 7).

**Act close: what Nico changed**

The challenge is recall; the new idea of the morning's end, how to keep things out, comes now, with the user's own build of it on screen (D117).

- **Chat:**
  1. Nico: _"¿Viste el arreglo? Dos cambios: un `.dockerignore`, y el Dockerfile en dos etapas 🤓"_
  2. Lucía: _"Mirá qué cambió Nico: el `.dockerignore` y el Dockerfile nuevo están en la misma carpeta."_
- **Question** (Lucía) _"¿Cuál de los dos cambios hace que el `.env` ya no entre?"_ — options offered once the user read the new `.dockerignore` or the new `Dockerfile` after the pull (`cat`, `grep`). Disabled text: _"Vas a poder responder cuando hayas mirado qué cambió Nico."_ Not part of the challenge: the usual three hints apply (1: _"Uno decide qué ve el build; el otro, qué se lleva la imagen final."_; 2: _"`cat .dockerignore` y `cat Dockerfile` en `/srv/build/lumen/api`."_; 3: the answer).

  | Option                                                   | Lucía's reply                                                                                                                                                                                                                                                    |
  | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | El `.dockerignore`: el `.env` ni llega al build          | _"Esa es una. Mirá también qué copia la segunda etapa del Dockerfile."_                                                                                                                                                                                          |
  | El multi-stage: la imagen final copia solo lo que nombra | _"Esa es otra. ¿Y el `.dockerignore`?"_                                                                                                                                                                                                                          |
  | **Los dos, cada uno por su lado** ✅                     | _"Eso. El `.dockerignore` saca el `.env` de lo que el build puede ver: ni el `COPY . .` lo encuentra. Y la segunda etapa arranca de cero y se lleva solo `package.json`, `node_modules` y `dist`: aunque algo se colara en la primera, no viaja. Dos cerrojos."_ |
  | Ninguno: ahora lo saca el `.gitignore`                   | _"El `.gitignore` es para git, ¿te acordás? `docker build` no lo lee."_                                                                                                                                                                                          |

- **Then** (Lucía): _"Y mi `.env` de agosto, borrado de la carpeta. No va más 😅"_ (world effect: `/srv/build/lumen/api/.env` is deleted; the bench's greyed node disappears). Then: _"Buen trabajo. Después del almuerzo, el deploy."_
- **Primer Día** (outside the story) shows the act card: _"Acto 4 completo · La imagen de la v2"_, the list _"Lo que aprendiste"_ with the act's Manual entries, and buttons _"Repasar el Manual"_, _"Ir al Playground"_ (still Act 3's end; pending, see D118) and _"Seguir: Acto 5 — Deploy con red"_ (shown as _"Próximamente"_ until Act 5 is implemented).

**Unlocked concepts (Act 4):** `docker-build`, `tags-sha-vs-latest`, `image-layers`, `leaked-secrets`, `keep-out`.
**Estimated length** (novice, from the teaching review's walk-through, re-cut): intro 1 min; M4.1 about 6 (reading the Dockerfile with the Manual, the build, the question); M4.2 about 7 (`ls -la`, `history`, the look inside, two questions, `rmi`); challenge about 5 (pull, build of about 35 s, look inside, tag); close about 2. **Total 19 to 21 minutes.**

Technical notes, the capture plan and the design decisions of Acts 4 and 5 are at the end of section 6.

### Manual entries — Act 4

Full text as the Manual shows it (Spanish, the course's voice, outside the story).

#### `docker-build` — "`docker build`: de un Dockerfile a una imagen" _(M4.1; available from Lucía's line 3)_

> Una imagen se construye con `docker build`, a partir de dos cosas:
>
> - Un **Dockerfile**: la receta, instrucción por instrucción.
> - Un **contexto**: la carpeta que le pasás al final (el `.` de `docker build -t lumen-api:b81e4d7 .`). Es lo único que el build puede copiar adentro de la imagen.
>
> **Cómo leer un Dockerfile.** De arriba abajo; cada línea es un paso:
>
> - `FROM node:20-alpine`: la imagen de la que parte (acá, Node sobre Alpine Linux). Todo lo que sigue se apila encima.
> - `RUN <comando>`: corre un comando **mientras se construye** (`apk add curl` instala un programa; `npm install`, las librerías de la app). Lo que el comando deja en disco queda en la imagen.
> - `WORKDIR /app`: la carpeta donde pasa todo lo que sigue.
> - `COPY <de> <a>`: copia archivos del contexto a la imagen. `COPY package.json ./` copia un archivo; `COPY . .` copia **todo** el contexto.
> - `ENV`, `USER`, `EXPOSE`, `CMD`: no copian nada; configuran la imagen (una variable, con qué usuario corre, qué puerto usa, con qué comando arranca el contenedor).
>
> El de la API de Lumen instala las librerías (`COPY package.json` y `RUN npm install`) **antes** de copiar el código: así, un cambio de código no obliga a reinstalar todo (ver «Cómo leer la salida»).
>
> `-t` le pone nombre y tag. Sin `-t`, la imagen queda sin nombre: `docker images` ni la muestra, y `docker images -a` la lista como `<untagged>`.
>
> **Cómo leer la salida.** Docker construye con BuildKit: cada paso del Dockerfile es una línea `[n/N]`. Un paso que dice **`CACHED`** no se ejecutó: Docker ya tenía su resultado de una build anterior y lo reusó. Lo reusa si el paso es el mismo, con los mismos archivos, **y** todo lo de arriba también salió de la caché: si un paso cambia, ese y todos los que siguen se ejecutan de nuevo. Por eso una build en la que solo cambió el código tarda segundos: lo pesado (instalar dependencias) sale de la caché. Si en un blog ves `Step 1/8 :` y `Using cache`, es el builder viejo; el de ahora se ve así.
>
> Cada build da una imagen **nueva**, con su propio ID, aunque todos los pasos digan `CACHED`. Si le ponés un tag que ya existía, el tag pasa a la nueva y la anterior queda sin nombre.
>
> El paso a paso también se puede pedir en texto plano, sin la vista animada: `--progress=plain`. Y `--no-cache` construye todo de cero, sin reusar nada.
>
> En Lumen se construye en `prod-01`, desde el clon del repo en `/srv/build/lumen`: la API, desde `api/`. (En otras empresas lo hace un sistema de CI y sube la imagen a un registry; la idea es la misma.)

#### `tags-sha-vs-latest` — "Tags: el commit y `latest`" _(M4.1)_

> Un tag es una **etiqueta que apunta a una imagen**, nada más. Una misma imagen puede tener varias (`lumen-api:4f2a91c` y `lumen-api:latest` tienen el mismo IMAGE ID), y una etiqueta se puede mover a otra imagen en cualquier momento.
>
> - **El commit como tag** (`lumen-api:b81e4d7`): cada build tiene un nombre que dice exactamente qué código lleva. En `docker ps` ves qué commit corre en producción, y para volver atrás sabés a cuál.
> - **`latest`** no quiere decir «la última versión»: es el tag que Docker usa cuando no ponés ninguno (`-t lumen-api` es `-t lumen-api:latest`), y se mueve cada vez que alguien construye o descarga una imagen con ese tag. Hoy es la v1; después de un `docker build -t lumen-api .`, es lo que acabás de construir.
>
> Por eso `latest` sirve para volver atrás solo si nadie la pisó. Y en `docker ps`, `lumen-api:latest` no te dice qué versión es.
>
> Para mover un tag a mano: `docker tag lumen-api:4f2a91c lumen-api:latest` (crea o mueve la etiqueta `latest` a la imagen de `4f2a91c`). Nunca le pongas el tag de un commit a la build de otro: el nombre dejaría de decir la verdad.

#### `image-layers` — "Capas: una imagen no se edita" _(M4.2)_

> Una imagen es una **pila de capas**. Cada instrucción del Dockerfile que cambia archivos (`RUN`, `COPY`, `ADD`) agrega una capa con **lo que cambió**; las demás (`ENV`, `CMD`, `USER`) solo cambian la configuración. Un contenedor ve todas las capas juntas, como un solo disco.
>
> **Las capas no se modifican nunca.** Si una capa borra un archivo, ese archivo no desaparece de la capa que lo agregó: la capa nueva solo lo tapa. Por eso agregar `RUN rm .env` después de un `COPY . .` no sirve: con `ls` no lo ves más, pero sigue en la imagen, y cualquiera que la tenga puede sacarlo de su capa. Lo mismo con una variable: un `ENV` con un secreto queda en la historia de la imagen aunque después lo borres.
>
> **Para ver las capas:** `docker history <imagen>`. Muestra qué instrucción hizo cada capa, cuándo y cuánto pesa (`--no-trunc`, completa). **No muestra archivos.** Te dice dónde sospechar, no qué hay adentro.
>
> - En la columna IMAGE casi todas las filas dicen **`<missing>`**: no falta nada. Solo la fila de arriba es la imagen que pediste; las de abajo son sus capas, que no tienen un ID de imagen propio (con el builder de ahora es siempre así).
> - Las de abajo de todo, de hace meses, son las de la imagen base (`node:20-alpine`): las trae el `FROM`.
> - Las capas que salieron de la caché muestran la fecha de cuando se crearon de verdad, no la de esta build.
>
> **Para ver los archivos:** creá un contenedor de paso y pedile un comando: `docker run --rm lumen-api:b81e4d7 ls -la /app`. El comando que va después de la imagen reemplaza al que trae (`CMD`), y `--rm` borra el contenedor cuando termina, así no queda basura. (Con imágenes de Node, el script de arranque de la imagen corre tu comando si es un programa; si no, `--entrypoint ls` lo fuerza.)
>
> Para borrar una imagen: `docker rmi lumen-api:b81e4d7`. Si otro tag apunta a la misma imagen, solo saca la etiqueta; si un contenedor, aunque esté parado, la usa, se niega.

#### `leaked-secrets` — "Un secreto en una imagen: qué hacer" _(M4.2)_

> **Cómo se mete.** `COPY . .` copia todo lo que hay en la carpeta del build, también lo que git ignora: **el `.gitignore` es para git, y `docker build` no lo lee.** Un `.env` olvidado en esa carpeta termina en la imagen sin que nadie lo vea en el repo.
>
> **Cómo se ve.** `docker history` no muestra archivos; para encontrarlo hay que mirar adentro: `docker run --rm <imagen> ls -la /app`.
>
> **Qué hacer si ya se metió:**
>
> 1. **Que no se use:** no deployar esa imagen, y borrarla (`docker rmi`). Borrar el archivo con un paso posterior no sirve: queda en su capa.
> 2. **Si la imagen salió del servidor** (un registry, `docker save`, otra máquina, staging): se da por filtrado. No sabés quién la copió, así que hay que **rotar** lo que tenía, o sea, cambiarlo en el sistema que lo usa y dar de baja el viejo. Borrar las copias no alcanza.
> 3. **Rotar lo que todavía sirve.** Una contraseña vigente se rota ya; una key que ya estaba dada de baja no abre nada.
> 4. **Que no vuelva a entrar:** eso es otro tema, «Que no entre».

#### `keep-out` — "Que no entre: `.dockerignore`, multi-stage y secretos" _(Act 4's close)_

> Como lo que entra en una capa no sale más, la única defensa es que **no entre**. Hay dos cerrojos, y conviene usar los dos:
>
> - **`.dockerignore`:** un archivo en la raíz del contexto, con un patrón por línea (`.env`, `.git`, `node_modules`, `dist`). Lo que coincide no se manda al build: ni `COPY . .` lo ve. En la salida del build se nota: `load .dockerignore` transfiere unos bytes en vez de `2B`.
> - **Multi-stage:** un Dockerfile con dos `FROM`. La primera etapa (`AS build`) tiene todo lo necesario para compilar: código, herramientas, `COPY . .`. La segunda arranca de una imagen limpia y se lleva **solo** lo que le copiás con `COPY --from=build` (en Lumen, `package.json`, `node_modules` y `dist`). Lo demás queda en la etapa de build y no viaja en la imagen final; `docker history` de la imagen final ni siquiera muestra los pasos de la primera etapa, solo los `COPY` que cruzaron. Sirve si la etapa final copia rutas concretas; si vuelve a hacer `COPY . .`, no.
>
> **Los secretos van en tiempo de ejecución:** las contraseñas de la aplicación llegan al contenedor cuando se crea (en Lumen, con `environment:` desde el `.env` del servidor), nunca adentro de la imagen. Así la misma imagen sirve en todos lados. Si el build necesita un secreto (un token para bajar paquetes privados), existe `docker build --secret`, que se lo presta a un paso sin guardarlo en ninguna capa.

---

## 6. ACT 5 — "Deploy con red" _(post-MVP)_

> **Act objective:** put the new version in production the way it is done there: a deploy that waits for health, a rollback that sticks, and the reason a build that "worked" stopped working.
> **Afterwards, the user knows:** how Compose fills `${API_TAG:-latest}` and in what order (shell, `.env`, default), deploy with `docker compose up -d --wait api worker` and why the services are named, that `--wait` does not roll back, read `.State.Health`, roll back by tag with a one-off override and make it stick in `.env`, check with `docker compose config` what the next `up -d` would deploy, tell `.env` interpolation from `env_file:`, and why a lockfile plus `npm ci` makes a build reproducible when the cache does not.

**Initial state:** the Act 5 snapshot (below). **Transition:** _"Después del almuerzo"_ (Primer Día's intro card): the same Thursday as Act 4, at **14:00**. Nothing the user did in Act 4 carries over: the snapshot is Act 4's canonical ending.
**Assumes** (shown by Primer Día when the user jumps straight to Act 5): _"Este acto asume lo del Acto 4: que la imagen de la API se construye en `/srv/build/lumen/api` con `docker build -t lumen-api:<commit> .`, que el tag es el commit y `latest` no es una versión, que `docker history` muestra las capas y `docker run --rm <imagen> <comando>` deja mirar adentro, y que la imagen `c5a09f3` (el arreglo de Nico: `.dockerignore` y multi-stage) ya está construida y revisada. Y, de antes: que un cambio en el `.env` o el `compose.yaml` se aplica con `docker compose up -d` desde `/srv/lumen`, y qué es un healthcheck."_ Every Manual entry up to Act 4 is available from the start of Act 5.

#### Act 5 premise (Primer Día's intro card)

_"Después del almuerzo. La imagen de la v2 está lista y revisada: ahora va a producción. Deployar es fácil; lo que importa es saber si quedó sana y cómo volver atrás si no."_

#### The Act 5 snapshot (Act 4's canonical end)

Everything in "World details for Act 4" (section 5) holds, with these differences:

- **Time.** Thursday 11 December, **14:00:00**; the clock advances in real time.
- **The clone.** `HEAD` and `origin/main` at **`c5a09f3`**; `api/.dockerignore` present; **no `api/.env`** (Lucía deleted it at Act 4's close).
- **Images.** The morning's (`lumen-api:4f2a91c` and `latest` on the v1, `9c1d2e0`, the `lumen-web` tags, `redis:7.2`, `mysql:8.0`) plus **`lumen-api:c5a09f3`** (B, built at **10:04**, `dbpool-lite` 2.4.0). No image built from `b81e4d7`, nothing untagged.
- **Build cache.** The v1 layers (18 November) and B's (10:04: its build stage with the fresh `npm install`).
- **Containers** (Docker's wording at 14:00): `lumen-api` `Up 2 days (healthy)` (Tuesday 09:31), `lumen-worker` `Up 29 hours`, `lumen-web` `Up 5 days`, `lumen-redis` and `lumen-db` `Up 3 weeks`, `lumen-migrations` `Exited (0) 2 days ago`, on `lumen-api:4f2a91c`.
- **`.env`.** Still `API_TAG=4f2a91c`: Lucía writes the new tag at M5.1's start.
- **Charla.** Empty, as when jumping into any act. **Jump variants**, applied when a conversation is empty at its first message: Nico's first message opens with _"¡Hola! Soy Nico, del equipo de la API 👋"_; Caro's first line gets _"Soy Caro, de Soporte."_ in front; Lucía's M5.1 line 1 becomes _"¡Buenas! Antes de deployar, te cuento lo que preparé ayer."_
- **Map.** Act 4's pieces revealed for what exists: the bench (with `.dockerignore`), B's stack, the tag chips. A's node and the staging ghost are gone.
- **Manual.** Every entry up to Act 4.

#### The Map in Act 5

Act 4's Map plus these pieces, each revealed on discovery:

- **Where the version comes from** (D119). At Lucía's line explaining `API_TAG` (M5.1), the `.env` node gets a chip _"`API_TAG`"_ with three thin arrows to the `api`, `worker` and `migrations` boxes, labelled _"arma el nombre de la imagen"_. It shows the link, **never the value**: the value is in the envelope, revealed later.
- **Health on deploy.** The API box gets three dots for the last checks (✔ green, ✖ red), filled live; while an `up --wait` runs, the project frame shows an hourglass _"--wait: esperando que esté sana"_; at `unhealthy` the box turns red with _"unhealthy"_ and the hourglass becomes ✖ _"--wait falló: la v1 ya no está"_. If the user cuts the wait (`Ctrl+C`) or it times out, the hourglass becomes _"--wait cortado: el deploy sigue"_. Recreation uses Act 2's animation (the old box fades; no ghost envelope in this act).
- **The version envelope** (Act 2's metaphor, here for the image): a card on the API box, _"Sobre de la versión"_, one row `API_TAG` with two columns: _"Lo que corre"_ (the containers' `Config.Image` tag; the worker's is shown too when it differs) and _"Lo que levantaría un `up -d`"_ (what Compose resolves from `.env` and the default, **ignoring** the user's shell variables). Red when they differ. **Revealed only by M5.2's gate** (a `compose config` without override, or a read of `.env`) or later, so the Map does not answer M5.2's question. A one-off `API_TAG=… docker compose …` shows a transient chip _"API_TAG=4f2a91c · solo este comando"_ on the command's arrow, fading after 4 s. No captions in the challenge.
- **Dependency chips.** On an image node, _"dbpool-lite 2.4.0"_ (red if it differs from the lockfile's version) or _"2.3.1"_, revealed when the user sees the version inside that image (`npm ls`, or its `package.json` in `node_modules`).

#### Act 5 conventions (engine)

Act 4's conventions, guards 1 to 6 and act-wide reactions apply, with these changes:

- **Lumen's deploy command** is `docker compose up -d --wait api worker`, run from `/srv/lumen` (D120). It recreates only the API and the worker (and checks their dependencies `db` and `redis`), and waits for them. Naming the services is not about speed: plain `--wait` also waits for `lumen-migrations`, which exits by design, and Compose counts that as a failure (act4-26, act4-43). `lumen-migrations` therefore stays on its old image during the act (see "End-of-act state").
- **World effects:** Lucía's three `.env` edits (section 5, World details) and Nico's push of `d2f6b18` (end of M5.3).
- **Guard 7, replaced.** _Deploying before the `.env` has the tag_ (Act 5's challenge only): a `docker compose up` that would deploy, with a shell override or `export`, an API image different from what Compose would deploy, **before** Lucía wrote the new tag in `.env`. Lucía: _"Primero pasame el tag 😉"_. In M5.3 (investigating), any `up` that would change the API's image: _"Todavía no: primero entendamos qué pasó."_ Not active in M5.1 (the `.env` already has `c5a09f3`) nor in M5.2 (the override is the expected emergency move).
- **Guard 8** (new): **the evidence of the failure.** `docker rmi`/`image rm` of an image built from `c5a09f3`, until M5.3 closes. Lucía: _"Esa la necesitamos para entender qué falló. Después vemos."_ (After M5.3 it runs normally.)

**Act-wide reactions (Act 5)**

- **The catalog is failing:** the API answered 500 to `/products` for 40 consecutive seconds. Caro: _"¡La tienda no muestra productos! 😱 Me están escribiendo clientes. ¿Están tocando algo?"_ Once per mission. (Act 2's "store is down" stays too.)
- **Plain `--wait`:** a `docker compose up -d --wait` without service names. With an API change (act4-43): Compose recreates `api`, `worker` **and** `migrations` and fails after about 5 s with `container lumen-migrations exited (0)`, exit 1, while the API is still `health: starting`; the deploy did happen. Lucía: _"El deploy se hizo, ojo: Compose cuenta que `migrations` termine como una falla, porque espera que todo quede andando. Por eso deployamos nombrando `api worker`. Mirá cómo quedó la API con `docker ps`."_ Without changes (act4-26): every service `Running`/`Healthy`, migrations started again, the same message and exit 1; Lucía, the first sentence only. Once per act.
- **`Ctrl+C` during the wait** (act4-41): the frame stops where it was, the Terminal prints `^C` and the prompt, exit **130**; the containers stay as they are (the new version running, `health: starting`). Lucía: _"Cortaste la espera, no el deploy: la versión nueva sigue ahí. Mirá cómo está con `docker ps`."_ Once per act.
- **`--wait-timeout` too short** (act4-42): `application not healthy after <N>s`, exit 1, the API still `health: starting`. Lucía: _"Se cansó de esperar antes de que el chequeo de salud decidiera: hacen falta tres fallas, con 30 segundos entre una y otra. El deploy sigue andando."_ Once per act. (A timeout longer than the failure, `--wait-timeout 120`, ends as without it.)
- **Worker still elsewhere:** the API runs on a tag and the worker on another for 20 s (for example `docker compose up -d --wait api` after an override). Lucía: _"La API quedó en una versión y el worker en otra: el worker es la misma imagen, y también tiene que ir. Nombrá `api worker`."_ Once per act. "API deployed with" is not satisfied until both match.
- **Redeployed the broken v2:** after M5.2's rollback, an `up` that deploys `c5a09f3` again (typically a plain `docker compose up -d` before Lucía fixes `.env`). Lucía: _"¡Volvió la v2! El `.env` todavía dice `c5a09f3`, y `up -d` hace lo que dice el `.env`."_ Once per act. The rollback state is lost; M5.2 waits until it is restored again.
- **Exported `API_TAG`:** the user ran `export API_TAG=…` in a session and later, in that same session, a Compose command whose result the export changed (a `config` showing that tag, an `up`). Lucía, once per mission: _"Ojo: exportaste `API_TAG` en tu sesión, y le gana al `.env` en cada comando que corras ahí. Yo, o cualquiera que entre después, no la tiene. `unset API_TAG` y listo."_ In the challenge, the short form: _"Tu `export` de `API_TAG` sigue ganándole al `.env` 😉"_ While the export is in effect, the M5.2 gate does not open (see M5.2).

### M5.1 — "Deploy con red"

- **Type:** intervene + answer.
- **Trigger:** Act 5's start: Lucía writes the tag in `.env` and explains where the version comes from.
- **Goal:** deploy `c5a09f3` waiting for health, see how it ended, and see why.
- **Guide text** (Primer Día, Misión tab): _"Deployá la v2 con `--wait` y fijate cómo quedó."_
- **New concepts:** Compose interpolation (`${API_TAG:-latest}` filled from `.env`), introduced in Lucía's lines before the command; `docker compose up -d --wait <services>` (wait for health; a failed wait does not roll back); reading `.State.Health`.
- **Expected path:** `cd /srv/lumen` → (optional: `cat .env`, `grep image compose.yaml`) → `docker compose up -d --wait api worker` → ~95 s → `container lumen-api is unhealthy`, exit 1 → `docker ps` → question → `docker logs lumen-api --tail 20` (the `ECONNREFUSED` line: state step).
- **Alternative paths:** `--wait-timeout 120` (same result); a shorter timeout, plain `--wait`, `Ctrl+C` or no `--wait` at all (the deploy happens in every case; reactions; the user sees `unhealthy` in `docker ps` after ~95 s); `docker inspect -f '{{json .State.Health}}' lumen-api`; `docker compose logs api`; the deploy as a one-shot `ssh prod-01 docker compose -f /srv/lumen/compose.yaml up -d --wait api worker` (plain lines). A shell override with the same tag (`API_TAG=c5a09f3 docker compose up -d --wait api worker`) is accepted: it resolves to what `.env` says.
- **Early rollback (branch, D122):** the user may roll back (the API _deployed with `4f2a91c`_) before reading the logs, or even before `unhealthy`: in an outage that is the right instinct. Then the v2's logs are gone with its containers. Lucía supplies the evidence (below) and the mission completes; M5.2 starts with its rollback already done.
- **Validation:** the API _deployed with `c5a09f3`_; it reached `unhealthy` **or** the early-rollback branch ran; the question answered (or skipped by the branch); the logs' state step (or the branch).
- **Map:** the `API_TAG` link at Lucía's line; the deploy's recreation, the health dots filling ✖, the hourglass turning ✖.
- **Manual:** `compose-wait`.

**Executable detail**

- **Chat:**
  1. Lucía: _"¡Volviste! Antes de deployar, te cuento lo que preparé ayer."_
  2. Lucía: _"En el `compose.yaml`, la imagen de la API ya no dice un tag fijo: dice `lumen-api:${API_TAG:-latest}`. Compose completa ese hueco con la variable `API_TAG`, que saca del `.env` de `/srv/lumen`. Si no la encuentra en ningún lado, usa lo que va después de `:-`, o sea `latest`."_ (Map: the `API_TAG` link.)
  3. Lucía: _"Así la versión se cambia en un solo lugar. Ya anoté la tuya: `API_TAG=c5a09f3`. Staging quedó vacío desde lo del `.env`: hoy la probamos acá, con `--wait`. La próxima, primero staging."_ (world effect: `.env` edited)
  4. Lucía: _"Deployala desde `/srv/lumen` con `docker compose up -d --wait api worker`. El `--wait` hace que Compose no te devuelva la terminal hasta que la API diga que está sana. Y nombramos `api worker` porque son los que tienen que quedar andando: si no, Compose espera también a `migrations`, que termina a propósito, y eso lo cuenta como falla."_
  5. Lucía (when the deploy starts): _"Va a tardar un poco: el primer chequeo de salud es a los 30 segundos."_
  - During the wait: the "catalog failing" reaction (Caro) fires at about 40 s, while `--wait` is still waiting. Lucía, right after Caro: _"Uh. Es la v2."_
- **Terminal outputs:**
  - `cat .env` shows the line `API_TAG=c5a09f3` (and the secrets, as in Act 2); `grep image compose.yaml` shows the three `image: lumen-api:${API_TAG:-latest}` lines and `image: lumen-web:4f2a91c`; `docker compose config --images` (act4-35/36's format: one image per line; Compose's order varies between runs, and the simulator uses a fixed one) shows `lumen-api:c5a09f3` three times.
  - **The deploy, `docker compose up -d --wait api worker` in the Terminal (TTY)** (act4-28; frames as captured, 80 columns): `[+] up 2/4` with `✔ Container lumen-redis  Running` and `✔ Container lumen-db     Running` (green ✔ and word, blue times), `lumen-api` and `lumen-worker` `Recreate` with a yellow spinner (about 3.6 s; the worker reaches `Recreated` first), then `Starting` → `Started` (`[+] up 4/4` at about 4.1 s); then the waiting frame `[+] up 0/4`, all four `Waiting`; redis, db and the worker turn `✔ … Healthy` at once (`[+] up 3/4`; the worker has no healthcheck, so running counts), and `lumen-api` stays `Waiting` with its spinner and its time climbing. At the third failed check (about **94.6 s**) the frame **freezes as it is**, spinner included (no ✘ line), and Compose prints `container lumen-api is unhealthy` on stderr; **exit 1**. `lumen-web` and `lumen-migrations` are not in the frame.
  - Without a TTY (one-shot `ssh prod-01 …`): act4-27's plain lines (` Container lumen-db Running`, ` Container lumen-api Recreate`, … ` Container lumen-api Waiting`, …), then `container lumen-api is unhealthy`, exit 1.
  - `docker ps` after the failure: `lumen-api` with IMAGE `lumen-api:c5a09f3`, STATUS `Up About a minute (unhealthy)`; `lumen-worker` with `lumen-api:c5a09f3`, `Up About a minute`; the rest unchanged; `docker ps -a` shows `lumen-migrations` still `Exited (0) 2 days ago` on `lumen-api:4f2a91c`.
  - `docker inspect -f '{{json .State.Health}}' lumen-api` (act4-29): `{"Status":"unhealthy","FailingStreak":3,"Log":[…]}` with three entries, 30 s apart; each has `Start`, `End`, `ExitCode` **22** (curl's code for an HTTP error with `-f`) and `Output` with curl's progress meter (the probe runs without a TTY: `  % Total    % Received % Xferd …`) and `curl: (22) The requested URL returned error: 503`.
  - `docker logs lumen-api --tail 20`: the start-up, then `ERROR [Database] connect ECONNREFUSED 127.0.0.1:3306` every 5 s, and `LOG [HTTP] GET /products 500 2ms` lines from the store's visitors.
  - `docker exec lumen-api curl -s localhost:3000/health` → `{"status":"error","database":"down"}`; `docker exec lumen-api printenv DB_HOST` → `db`.
- **Question** (Lucía) _"¿En qué estado quedó prod?"_ — options offered once the user saw the failure: `container lumen-api is unhealthy` on screen, or `(unhealthy)` for `lumen-api` in a listing, or `unhealthy` in an inspect (`container lumen-migrations exited (0)` and `application not healthy after …` do not count).
- **Disabled text:** _"Vas a poder responder cuando sepas cómo terminó el deploy."_

  | Option                                         | Lucía's reply                                                                                                                                             |
  | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Corre la v1: Compose volvió atrás cuando falló | _"Ojalá 😅 Mirá la columna IMAGE de `lumen-api` en `docker ps`."_                                                                                         |
  | No corre nada: Compose frenó la API al fallar  | _"La API está `Up`: mirá `docker ps`. Compose solo dejó de esperar."_                                                                                     |
  | **Corre la v2, `unhealthy`** ✅                | _"Exacto: `--wait` te avisa, pero no vuelve atrás. Cuando dice `unhealthy`, la v1 ya fue reemplazada hace rato. Mirá rápido qué dice la API y volvemos."_ |
  | Corre la v2 y anda: el que falló fue Compose   | _"Caro dice que la tienda no muestra productos 😬 Y mirá el STATUS de `lumen-api`."_                                                                      |

- **State step: the logs** (was question 3 until iteration 8, D121). When a read of the v2 API's logs (`docker logs`/`compose logs`, any flags) put an `ECONNREFUSED` line on screen, Lucía: _"Ahí está: `connect ECONNREFUSED 127.0.0.1:3306`. Busca la base en `127.0.0.1`, o sea, adentro de su propio contenedor. Y `DB_HOST` sigue siendo `db`. Raro."_ Then: _"Lo investigamos después: primero, volver."_ → M5.2.
- **Early-rollback branch.** If the API is _deployed with `4f2a91c`_ before the state step: Lucía, at once: _"Bien ahí, volviste rápido 👍 Yo alcancé a mirar los logs de la v2 antes:"_ and, as a quoted block in Charla, three lines of the v2 API's log (`ERROR [Database] connect ECONNREFUSED 127.0.0.1:3306` twice and a `GET /products 500`). If the question was not answered: _"Y ojo: `--wait` no te iba a volver atrás solo. Cuando dice `unhealthy`, la v1 ya no está hace rato."_ The mission completes (the question is skipped) and M5.2 starts at its "after the rollback" point.
- **Hints:**
  1. _"Lucía ya anotó el tag en el `.env`. Deployá desde `/srv/lumen`, esperando a que la API diga que está sana, y fijate cómo termina."_
  2. _"En `/srv/lumen`: `docker compose up -d --wait api worker`. Si falla, `docker ps` y `docker logs lumen-api --tail 20`."_
  3. _"`docker compose up -d --wait api worker` recrea la API y el worker con la v2 y espera: unos 95 segundos después dice que `lumen-api` está `unhealthy` y sale con error. La v1 ya no está: `docker ps` muestra `lumen-api:c5a09f3 … (unhealthy)`. Respuesta: «Corre la v2, `unhealthy`». Después, `docker logs lumen-api --tail 20`: `connect ECONNREFUSED 127.0.0.1:3306`."_
- **Reactions:**
  - **Without `--wait`:** a deploy of `c5a09f3` with plain `up -d`. Lucía: _"Te pedí `--wait` 😅 Así Compose te devolvió la terminal apenas arrancó, y no sabés si quedó sana. Mirá `docker ps` en un ratito."_ Once.
  - **Restart to fix it:** `docker restart lumen-api` (or `compose restart api`) while v2 runs. Lucía: _"Es la misma imagen: va a volver a fallar igual. Primero entendamos y volvamos atrás."_ Once.
  - Act-wide: plain `--wait`, `Ctrl+C`, short timeout, worker still elsewhere, catalog failing, guard 8.
- **Manual:** `compose-wait` — _"`--wait`: deployar esperando que esté sana"_.

### M5.2 — "Volvé a la v1"

- **Type:** repair + answer + verify.
- **Trigger:** Lucía, right after M5.1: the store is down. (If the early-rollback branch ran, the mission starts at "After the rollback".)
- **Goal:** the v1 back in production, and the files saying so.
- **Guide text** (Primer Día, Misión tab): _"Volvé la API a la `4f2a91c` y asegurate de que el próximo `up -d` no traiga la v2 de vuelta."_
- **New concepts:** rollback by tag (an override of the variable for one command, given by Lucía with its reason before the command); what `up -d` would deploy (interpolation precedence: shell > `.env` > default), and `.env` interpolation versus `env_file:`.
- **Expected path:** `API_TAG=4f2a91c docker compose up -d --wait api worker` → the store comes back → `docker compose config | grep image` (or `config --images`) → `lumen-api:c5a09f3` → question 1 → question 2 → Lucía edits `.env` → `docker compose config` again (or the deploy command again, all `Running`/`Healthy`).
- **Alternative paths:** without `--wait` (accepted; no reaction in an emergency); `export API_TAG=4f2a91c` then the deploy command (reaction later); `grep API_TAG .env` or `cat .env` instead of `compose config` for the question; `docker compose config --images` (real on v5.8.1, act4-35/36).
- **Trap (emerges, not forced):** the one-off override is the right emergency move, and it does not stick: the next plain `up -d` reads `.env` and deploys the v2 again. Question 1 asks to predict it; a user who runs plain `up -d` lives it (act-wide "redeployed the broken v2"). Question 2's distractors carry `env_file:` and the `latest` default.
- **Validation:** the API _deployed with `4f2a91c`_ (API **and** worker on that image); questions 1 and 2 answered; after Lucía's edit, a check that what Compose would deploy is `4f2a91c` (a `docker compose config` without override in effect that shows it, or a `docker compose up -d` without override in which `lumen-api` and `lumen-worker` stay `Running`).
- **Map:** the recreation back to `4f2a91c` with the transient override chip; the health dots turning ✔; the version envelope revealed by question 1's gate, red (_"Lo que corre: 4f2a91c · Lo que levantaría un `up -d`: c5a09f3"_), turning neutral at Lucía's edit.
- **Manual:** `rollback-by-tag` · `compose-interpolation`.

**Executable detail**

- **Chat:**
  1. Lucía: _"Volvé a la v1 ya, que la tienda está caída."_
  2. Lucía: _"Yo estoy al teléfono con Caro y no llego a tocar el `.env`: no lo esperes. Una variable que ponés adelante del comando le gana a la del `.env`, solo para ese comando. Así: `API_TAG=4f2a91c` y, después, el deploy de siempre."_ (The concept comes before the command, D119; the full command is in hint 2.)
- **Terminal outputs:**
  - `API_TAG=4f2a91c docker compose up -d --wait api worker` (act4-31's plain lines; the TTY frame as M5.1's, with `lumen-api` turning `✔ … Healthy` at about 34 s): `lumen-api` and `lumen-worker` `Recreate` → `Started`, redis and db `Running`, then `Waiting` → `Healthy`; exit 0. `docker compose ps` right after: `lumen-api` with IMAGE `lumen-api:4f2a91c` and STATUS `Up 30 seconds (healthy)`, `lumen-worker` with `lumen-api:4f2a91c`, `Up 31 seconds` (values from act4-31, which printed them with `--format`).
  - The same without `--wait`: the recreation lines only, exit 0.
  - Plain `docker compose up -d` while `.env` says `c5a09f3` and the v2 runs: `api` and `worker` `Running` (nothing changed for them), `lumen-migrations` **recreated** on `c5a09f3` (its resolved image changed since Tuesday: `Recreate`, `Recreated`, `Starting`, `Started`; act4-33's lines) and exits 0.
  - `docker compose config` (no override) shows `image: lumen-api:c5a09f3` for `api`, `worker` and `migrations`; with `API_TAG=4f2a91c docker compose config`, `lumen-api:4f2a91c`. `docker compose config --images` prints one image per line; Compose's order varies between runs, and the simulator uses a fixed one (act4-35/36).
  - `API_TAG=latest docker compose up -d …` deploys `lumen-api:latest` (the v1's ID, unless `latest` was moved and not restored, which M4.1 prevents). `API_TAG= docker compose …` (empty): `${API_TAG:-latest}` uses the default for an empty value too, so `latest` (act4-36 shows the default with `API_TAG=` in `.env`).
- **Rollback reactions** (before the validation's first part):
  - **Plain `up -d`:** _"Compose hizo lo que dice el `.env`, y el `.env` dice la v2. Para volver, la variable tiene que decir otra cosa: ponela adelante del comando."_ Once.
  - **Back to `latest`:** the API deployed with `lumen-api:latest`. Lucía: _"Anduvo, porque `latest` todavía apunta a la v1. Pero en `docker ps` ahora dice `latest`: ¿qué versión es esa mañana? Dejala con su commit."_ Once; the mission waits for `4f2a91c`.
  - **Too far back:** deployed with `9c1d2e0`. Lucía: _"Esa es la de hace dos semanas 😅 Volvé a la que andaba: `4f2a91c`."_ Once.
  - **By hand:** a `docker run` of `lumen-api:4f2a91c` (no Compose labels, not on `lumen_default`). Lucía: _"Ese contenedor no es parte del proyecto: nginx no lo encuentra. La API la levanta Compose."_ Once.
  - Act-wide: worker still elsewhere (the API rolled back alone), plain `--wait`.
- **After the rollback:** Lucía: _"Volvió 😮‍💨"_; Caro (if the catalog reaction fired in this act): _"¡Ya se ven los productos! Gracias 🙏"_.
- **Question 1** (Lucía) _"Antes de investigar: si mañana alguien hace `docker compose up -d` en `/srv/lumen`, ¿qué versión de la API levanta?"_ — options offered, after the rollback, once the user checked what Compose would deploy: a `docker compose config` (any form) run **without** an `API_TAG` override or export in effect, or a read of `/srv/lumen/.env` (`cat`, `grep`).
- **Disabled text:** _"Vas a poder responder cuando hayas mirado qué armaría Compose, sin nada adelante."_

  | Option                                                | Lucía's reply                                                                                                                                                                       |
  | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | La v1, porque es la que está corriendo ahora          | _"Compose no mira lo que corre para elegir la versión: arma el nombre con el `compose.yaml` y el `.env`. ¿Qué dice el `.env`?"_                                                     |
  | **La v2 rota: el `.env` sigue diciendo `c5a09f3`** ✅ | _"Eso. El `API_TAG=4f2a91c` que pusiste adelante valió solo para ese comando. El próximo `up -d` lee el `.env`… y deploya la v2 otra vez. Pasa más de lo que parece."_ → question 2 |
  | `latest`, porque nadie le va a pasar `API_TAG`        | _"El `:-latest` es solo por si `API_TAG` no aparece en ningún lado. ¿Aparece en el `.env`?"_                                                                                        |

- **Question 2** (Lucía) _"¿Y qué cambiamos para que quede la v1?"_ — options offered at once.

  | Option                                                | Lucía's reply                                                                                                                                                                                                                  |
  | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | Deployar siempre con `API_TAG=…` adelante del comando | _"Eso depende de que todos se acuerden siempre. El que no se acuerde, deploya la v2."_                                                                                                                                         |
  | Borrar la línea `API_TAG` del `.env`                  | _"Hoy andaría de casualidad, porque `latest` apunta a la v1. El primer build que mueva `latest` te cambia la versión sin avisar."_                                                                                             |
  | Agregarle `env_file: .env` al servicio `api`          | _"`env_file:` le pasa variables al **contenedor**, como la key de pagos. `API_TAG` no es para el contenedor: Compose la usa para armar el nombre de la imagen, y eso lo lee del `.env` del proyecto. Son dos usos distintos."_ |
  | **Poner `API_TAG=4f2a91c` en el `.env`** ✅           | _"Eso: el `.env` es lo que lee cualquiera que haga `up -d`. Ya lo cambio."_ (world effect) Then: _"Listo. Comprobá que quedó."_                                                                                                |

- **Closing** (after the check): _"Ahora sí: el archivo y lo que corre dicen lo mismo. Eso es un rollback terminado."_
- **Hints:**
  1. _"La versión sale de `API_TAG`. Para volver, Compose tiene que armar el nombre con el tag anterior. Y después pensá: ¿quién más va a leer el `.env`?"_
  2. _"En `/srv/lumen`: `API_TAG=4f2a91c docker compose up -d --wait api worker` (la variable vale solo para ese comando). Después, `docker compose config --images` sin nada adelante te muestra qué armaría el próximo `up -d`."_
  3. _"`API_TAG=4f2a91c docker compose up -d --wait api worker` recrea la API y el worker con la v1 y la tienda vuelve. Pero el `.env` sigue diciendo `c5a09f3`: `docker compose config --images` sin override muestra `lumen-api:c5a09f3`, y el próximo `up -d` deployaría la v2 rota. Lo que queda es `API_TAG=4f2a91c` en el `.env` (lo cambia Lucía); después, `docker compose config --images` muestra `4f2a91c`. Respuestas: «La v2 rota: el `.env` sigue diciendo `c5a09f3`» y «Poner `API_TAG=4f2a91c` en el `.env`»."_
- **Reactions:**
  - **`--env-file`:** a `docker compose --env-file <file> …` (any). The simulator answers honestly (a missing file: `couldn't find env file: <absolute path>`, exit 1, act4-37). Lucía: _"`--env-file` cambia de qué archivo saca Compose las variables para armar el YAML. Acá alcanza con el `.env` de siempre."_ Once.
  - Act-wide: exported `API_TAG` (that `config` does not open question 1: the gate excludes runs with the variable in effect), "redeployed the broken v2" (from the rollback on), guards.
- **Manual:** `rollback-by-tag` — _"Volver atrás: rollback por tag"_ · `compose-interpolation` — _"¿De dónde sale `API_TAG`? Shell, `.env` y `env_file:`"_.

### M5.3 — "La build que andaba"

- **Type:** answer.
- **Trigger:** M5.2's closing; Nico does not understand: it works on his notebook.
- **Goal:** find what differs between the v1 image and `c5a09f3`, why the v1 had it right, and how to make the build reproducible.
- **Guide text** (Primer Día, Misión tab): _"Compará la imagen de la v2 con la de la v1 y encontrá qué cambió, además del código."_
- **New concepts:** the build cache hides non-reproducible steps (a step reruns when anything above it changes, including its parent chain); the lockfile and `npm ci`.
- **Expected path:** `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite` → `2.4.0`; the same on `4f2a91c` → `2.3.1` (state step) → `docker history lumen-api:4f2a91c` (its `npm install` row: `3 weeks ago`) and `docker history lumen-api:c5a09f3` (no `npm install` row: a `COPY /app/node_modules` row from this morning) → question 1 → `cat /srv/build/lumen/api/Dockerfile` (no `package-lock.json` copied before the install) → question 2.
- **Alternative paths:** `npm ls` without a name (the whole tree; `dbpool-lite` among a dozen); `docker run --rm <img> cat node_modules/dbpool-lite/package.json` (its `"version"`); `grep -A2 '"node_modules/dbpool-lite"' package-lock.json`; `grep dbpool package.json` (`^2.3.0`); `docker history --no-trunc`; `9c1d2e0` instead of `4f2a91c` for the v1 side (same cached install).
- **Validation:** the state step (the user saw `dbpool-lite`'s version inside an image built from `c5a09f3` **and** inside a v1 image) **and** questions 1 and 2 answered.
- **Map:** both stacks side by side (v1's install bar gray _"hace 3 semanas"_, B's faded build stage with its install bar green _"esta mañana"_); the dependency chips (`2.3.1` neutral, `2.4.0` red against the lockfile).
- **Manual:** `build-cache-lockfile`.

**Executable detail**

- **Chat:**
  1. Nico: _"Vi lo de la v2 😬 Pero no entiendo: en mi notebook anda perfecto, y el código es el de la v1 más los cupones."_
  2. Lucía: _"El código lo probó Nico. Lo que no probó nadie es esta imagen."_
  3. Lucía: _"Compará la `c5a09f3` con la v1: ¿qué tienen distinto adentro, además del código?"_
- **Terminal outputs:**
  - `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite` → `lumen-api@1.0.0 /app` / `` `-- dbpool-lite@2.4.0 `` / blank line (act4-21's ASCII format); on `4f2a91c` → `` `-- dbpool-lite@2.3.1 ``. It runs as `node` in `/app`.
  - `docker history lumen-api:4f2a91c` (act4-12's shape; built Friday 18:05): `CMD`, `EXPOSE 3000/tcp`, `USER node`, `ENV NODE_ENV=production`, `RUN /bin/sh -c npm run build # buildkit`, `COPY src ./src # buildkit`, `COPY tsconfig.json ./ # buildkit`, all `5 days ago`; then `RUN /bin/sh -c npm install # buildkit` (41.2MB), `COPY package.json ./ # buildkit` (12.3kB), `WORKDIR /app` (8.19kB), `RUN /bin/sh -c apk add --no-cache curl # bui…` (5.37MB), all **`3 weeks ago`**; then the base's rows (`7 months ago`).
  - `docker history lumen-api:c5a09f3` (act4-18's shape: only the final stage; no `npm install` row; the `COPY --from` rows show the source path without `--from=build`):

    ```
    IMAGE          CREATED          CREATED BY                                      SIZE      COMMENT
    372e3b569446   4 hours ago      CMD ["node" "dist/main.js"]                     0B        buildkit.dockerfile.v0
    <missing>      4 hours ago      EXPOSE 3000/tcp                                 0B        buildkit.dockerfile.v0
    <missing>      4 hours ago      USER node                                       0B        buildkit.dockerfile.v0
    <missing>      4 hours ago      COPY /app/dist ./dist # buildkit                1.91MB    buildkit.dockerfile.v0
    <missing>      4 hours ago      COPY /app/node_modules ./node_modules # buil…   41.6MB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      COPY /app/package.json ./ # buildkit            12.3kB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      ENV NODE_ENV=production                         0B        buildkit.dockerfile.v0
    <missing>      3 weeks ago      WORKDIR /app                                    8.19kB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      RUN /bin/sh -c apk add --no-cache curl # bui…   5.37MB    buildkit.dockerfile.v0
    <missing>      7 months ago     CMD ["node"]                                    0B        buildkit.dockerfile.v0
    …              (the base's rows, as in M4.2)
    ```

    The `COPY /app/package.json` row is `3 weeks ago` because that step came from the cache (the v1's `COPY package.json`, same file, same parents); `node_modules` is new.

  - `cat Dockerfile` in the clone: Nico's B (section 5): `COPY package.json ./` then `RUN npm install` in the build stage; `package-lock.json` is not copied before the install.
- **State step: the versions** (was question 1 until iteration 8, D121). When the user has seen `dbpool-lite`'s version inside an image built from `c5a09f3` and inside a v1 image, Lucía: _"Ahí está: la v2 trae `dbpool-lite` 2.4.0, y la v1, la 2.3.1."_ Then Nico: _"¡Ahhh! La 2.4.0 salió ayer y le cambió el nombre a una opción: `host` ahora es `hostname` 🤦 Nuestro código le pasa `host`, así que lo ignora y se conecta a su valor por defecto, `127.0.0.1`. En mi notebook tengo la 2.3.1: es la que dice el `package-lock.json`."_ If the user looked only at `c5a09f3`, after 60 s Lucía: _"¿Y la v1 qué tiene?"_ (once).
- **Question 1** (Lucía) _"¿Y por qué la v1 tiene la 2.3.1, si su Dockerfile tampoco copiaba el lockfile?"_ — options offered after the state step, once a `docker history` of `4f2a91c` or `9c1d2e0` ran in this act (its `npm install` row says `3 weeks ago`).
- **Disabled text:** _"Vas a poder responder cuando hayas mirado las capas de la v1."_

  | Option                                                   | Lucía's reply                                                                                                                                                                                                                                                                                                                                                                                                                                    |
  | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | Porque la v1 se construyó en la notebook de Nico         | _"Se construyó acá, en prod-01, como todas. Mirá en `docker history` cuándo se creó su capa del `npm install`."_                                                                                                                                                                                                                                                                                                                                 |
  | **Porque su `npm install` salió de la caché** ✅         | _"Eso: es de hace tres semanas. Docker reusa un paso mientras ese paso y **todo lo de arriba** sean iguales. En el Dockerfile de Nico, la etapa de build ya no tiene el `RUN apk add`: su `WORKDIR` quedó apoyado directo en la imagen base, una cadena que ninguna build anterior tenía. Desde ahí, nada salió de la caché: el `npm install` corrió de nuevo y trajo lo último. La caché no nos cuidaba: nos tapaba el problema."_ → question 2 |
  | Porque Docker guarda qué versión de cada librería usaste | _"Docker no sabe nada de npm: guarda capas. Mirá cuándo se creó la del `npm install`."_                                                                                                                                                                                                                                                                                                                                                          |
  | Porque la v1 se construyó con `--no-cache`               | _"Al revés 😉 Mirá en `docker history` la fecha de su capa del `npm install`."_                                                                                                                                                                                                                                                                                                                                                                  |

- **Question 2** (Lucía) _"¿Cómo hacemos para que la build no dependa de la caché?"_ — options offered once the user read the clone's `Dockerfile` in this mission (`cat`, `grep` with a line of the build stage on screen): the answer stands on seeing what is copied before the install (D123).
- **Disabled text:** _"Vas a poder responder cuando hayas mirado qué copia el Dockerfile antes del `npm install`."_

  | Option                                                    | Reply                                                                                                                                           |
  | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
  | Construir siempre con caché, para no perder la buena      | Lucía: _"Hasta el día que no esté (un server nuevo, una limpieza de disco) y te pase esto mismo."_                                              |
  | Construir siempre con `--no-cache`, para enterarnos antes | Lucía: _"Así te enterás antes, que no es poco. Pero cada build podría traer versiones distintas: el problema sigue."_                           |
  | **Copiar el lockfile e instalar con `npm ci`** ✅         | Nico: _"Dale, lo subo ya: `COPY package.json package-lock.json ./` y `npm ci`. Así instala exactamente lo del lockfile, en mi notebook y acá."_ |
  | Fijar la versión de Node en el `FROM` del Dockerfile      | Lucía: _"Ayuda con la imagen base, pero esto vino de una librería de npm."_                                                                     |

- **Closing:** Nico pushes `d2f6b18` (world effect). Lucía, by Act 4's save record: if A was built with the cache (the canonical case, and a jump into Act 5), _"Y fijate qué ironía: la imagen con el `.env` tenía la versión buena, porque salió de la caché 😅"_; if A was built with `--no-cache`, _"Y fijate qué ironía: la imagen con el `.env`, si salía de la caché, tenía la versión buena 😅"_ (Guard 8 ends.)
- **Hints:**
  1. _"Mismo código, otra imagen. Pensá en todo lo que el build pone en la imagen además de tu código, y en qué pasos corrieron de nuevo esta vez."_
  2. _"Qué versión de cada librería quedó adentro: `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite` (y lo mismo con `4f2a91c`). Y `docker history` de las dos: en la v1, la fila del `npm install`; en la v2 no está (fue en la primera etapa): mirá cuándo se creó la del `COPY` de `node_modules`."_
  3. _"La v2 tiene `dbpool-lite` 2.4.0 y la v1 la 2.3.1. El `package.json` pide `^2.3.0` (cualquier 2.x desde la 2.3.0) y el lockfile fija la 2.3.1, pero el Dockerfile no copia el lockfile antes del `npm install` (`cat Dockerfile`). En la v1, esa capa es de hace tres semanas (`docker history`): salía de la caché. En la etapa de build de Nico ya no está el `apk add`, así que nada de arriba coincidió con la caché y el install corrió de nuevo, con la 2.4.0 que salió ayer. Respuestas: «Porque su `npm install` salió de la caché» y «Copiar el lockfile e instalar con `npm ci`»."_
- **Reactions:** **looked at the running container:** `docker exec lumen-api npm ls …` (the v1, running). Lucía: _"Ese es el contenedor de la v1. La v2 ya no corre: mirala con `docker run --rm`."_ Once, only before the state step. Act-wide ones; guard 8; guard 7's M5.3 form.
- **Manual:** `build-cache-lockfile` — _"La caché y el lockfile"_.

### Act 5 challenge — "La v2, ahora sí" _(unguided)_

- **Type:** challenge.
- **Trigger:** Lucía, after M5.3's closing.
- **Goal:** deploy the fixed v2 end to end, without command help, **proving first** that the new image has neither of the day's two problems.
- **Guide text** (Primer Día, Misión tab): _"Deployá la v2 arreglada. Sin sorpresas."_ (Terse on purpose, D124.)
- **Validation:** the tag question answered (gated, below); the API _deployed with `d2f6b18`_ (API and worker) and `healthy` (with or without `--wait`); a Browser purchase with 201 after the new `lumen-api` started; Caro's question answered.
- **Map:** as in the act, **no captions** (the envelope's rows only).

**Executable detail**

- **Chat:**
  1. _"Nico ya subió el arreglo. Deployá la v2 vos, de punta a punta, sin ayudita 😉"_
  2. _"Y antes de pasarme el tag, demostrame que esta no tiene ninguno de los dos problemas de hoy."_
- **Terminal outputs:** `git pull` → `api/Dockerfile | 4 ++--`, `1 file changed, 2 insertions(+), 2 deletions(-)` (same layout as Act 4's challenge); C's build (`transferring dockerfile: 420B`; `CACHED [build 2/6] WORKDIR /app`, `[build 3/6] COPY package.json package-lock.json ./`, `[build 4/6] RUN npm ci` about 18 s, the final stage's first three steps `CACHED`); `docker run --rm lumen-api:d2f6b18 ls -la /app` (no `.env`) and `… npm ls dbpool-lite` (`` `-- dbpool-lite@2.3.1 ``).
- **Question 1** (Lucía) _"¿Qué tag pongo?"_ — gate: an image _built from `d2f6b18`_ exists (built after the trigger) **and**, after the trigger, the user _looked inside_ it (no `.env` listed) **and** saw its `dbpool-lite` version (`npm ls` or the module's `package.json`). Correct: `d2f6b18` (computed from `HEAD`). Disabled text: _"Primero, la prueba de que está limpia y trae la librería del lockfile."_ On a correct answer: _"Anotado. Dale."_ (world effect: `API_TAG=d2f6b18`). Conceptual hint: _"Los dos problemas de hoy: algo que no tenía que entrar, y una librería que no era la del lockfile. Mirá adentro de la imagen nueva."_

  | Option           | Lucía's reply when wrong                      |
  | ---------------- | --------------------------------------------- |
  | `c5a09f3`        | _"Esa es la que falló. ¿Trajiste el cambio?"_ |
  | `latest`         | _"😅"_                                        |
  | `4f2a91c`        | _"Esa es la que corre."_                      |
  | **`d2f6b18`** ✅ | —                                             |

- **Deploy:** with `.env` updated, `docker compose up -d --wait api worker` recreates API and worker on `d2f6b18`; `lumen-api` `healthy` 30 s after start; exit 0 after about 34 s (act4-27). Without `--wait`, or with plain `--wait` (the act-wide reaction, shortened to its first sentence), it is valid: the state counts.
- **Question 2** (Caro, in her conversation, sent when the API is _deployed with `d2f6b18`_ and `healthy`) _"Me dijo Lucía que salió la v2 🎉 ¿Anda todo? ¿Ya puedo contarle a Ventas?"_ — options offered once a Browser purchase got 201 after the new `lumen-api` started. Hint: _"Caro no pregunta por contenedores: pregunta si un cliente puede comprar."_

  | Option                              | Caro's reply                                                                                  |
  | ----------------------------------- | --------------------------------------------------------------------------------------------- |
  | Sí: ya corre el tag `d2f6b18`       | _"🙈 ¿Eso es que sí?"_                                                                        |
  | **Sí: probé una compra y salió** ✅ | _"¡Genial! Le aviso a Ventas 🙌 El campo del cupón en la web sale la semana que viene, ¿no?"_ |
  | Sí: Compose dijo que está `Healthy` | _"Ni idea qué es eso 😅 ¿Pero se puede comprar?"_                                             |

- **Reactions** (short, no commands): **Built without pulling** (a build while `HEAD` is still `c5a09f3`): _"¿Trajiste el arreglo de Nico?"_ Once. **Unhealthy again** (somehow `c5a09f3` deployed): _"Esa es la de antes 😬"_ Once. **Worker still elsewhere:** _"¿Y el worker?"_ Once. Guard 7 in its challenge form. Act-wide ones.
- **Closing** (Lucía, after Caro's reply): _"Ahora sí 👌 La v2 en producción, con nombre y apellido: `d2f6b18`."_

**End-of-act state** (canonical, for the act after this one): `lumen-api` and `lumen-worker` on `lumen-api:d2f6b18` (`healthy`); **`lumen-migrations` still on `lumen-api:4f2a91c`**, `Exited (0)` since Tuesday, because Lumen's deploy command names `api worker` (it is recreated on `d2f6b18` by the next plain `up -d`, harmlessly: no pending migrations); `.env` `API_TAG=d2f6b18`; images `4f2a91c` (and `latest`), `9c1d2e0`, `c5a09f3`, `d2f6b18`; clone at `d2f6b18`.

**Act close: the Wiki update**

Same mechanics as the MVP close (section 4): Lucía applies the data fixes herself; the user writes two runbook rows with options; each correct answer edits the Wiki (highlight for 5 s if open; "Última edición: hace unos segundos").

- **Chat:**
  1. _"Antes de cerrar, la wiki: hoy aprendimos cosas que no estaban. Y alguna que estaba mal: lo de `latest` lo escribí yo 🙈"_
  2. _"La convención de `latest` y la versión ya las cambié yo."_ (W5 and W6 applied.)
- **W5** (Lucía) — Wiki change in "Convenciones": `` `latest` apunta a la última build. `` → ``El tag que se deploya es siempre el commit. `latest` no se usa para deployar: se mueve con cada build.``
- **W6** (Lucía) — `- **Versión en producción:** \`4f2a91c\` (…)`→`- **Versión en producción:** la que dice \`API_TAG\` en el \`.env\` (hoy, \`d2f6b18\`). Para ver la que corre de verdad: columna IMAGE de \`docker ps\`.`(The front keeps`4f2a91c`; the line is about the API, as the page's version line always was.)
- **W7** _"En el runbook: ¿cómo se deploya la API?"_

  | Option                                                                   | Lucía's reply                                     |
  | ------------------------------------------------------------------------ | ------------------------------------------------- |
  | Build con `latest` y `docker compose up -d`, como siempre                | _"Eso fue justo lo que no queríamos 😅"_          |
  | **Build con el commit, `API_TAG` en el `.env` y deploy con `--wait`** ✅ | _"Perfecto. Y probar una compra al final."_       |
  | Build con el commit y `API_TAG=<commit>` adelante del deploy             | _"Y el próximo `up -d` vuelve atrás sin avisar."_ |

  Wiki change: a new runbook row: `| Deploy de la API | En \`/srv/build/lumen/api\`: \`git pull\`, \`docker build -t lumen-api:<commit> .\` y mirala por dentro (\`docker run --rm\`). Después, \`API_TAG=<commit>\` en el \`.env\` de \`/srv/lumen\` y \`docker compose up -d --wait api worker\` (no corre las migraciones: si la versión trae, antes \`docker compose up -d migrations\` y mirá sus logs). Al final, probá una compra. |`

- **W8** _"¿Y si un deploy queda `unhealthy`?"_

  | Option                                                 | Lucía's reply                                                      |
  | ------------------------------------------------------ | ------------------------------------------------------------------ |
  | Esperar: `--wait` vuelve atrás solo si falla           | _"`--wait` avisa, no vuelve."_                                     |
  | `docker restart lumen-api` hasta que quede sana        | _"Es la misma imagen: va a seguir igual."_                         |
  | **Volver al commit anterior, también en el `.env`** ✅ | _"Eso: primero la tienda y que quede escrito, después el porqué."_ |

  Wiki change: `| Un deploy queda \`unhealthy\` | Mirá rápido \`docker logs\`. Volvé al commit anterior: \`API_TAG=<anterior> docker compose up -d --wait api worker\` y después \`API_TAG=<anterior>\` en el \`.env\`. Recién ahí, investigá. |`

- **Not changed:** "Lo que todavía no tenemos" keeps "Alertas automáticas" (today too, Caro found out first). A registry is not added to it: the Wiki stays short.
- **Closing lines** (Lucía):
  1. _"Primer deploy, y no fue de los fáciles 😅 Encontraste un secreto en una imagen, volviste atrás sin drama y entendiste por qué una build que «andaba» no andaba."_
  2. _"Esta noche roto la contraseña de la base. Vos, a descansar 🙂"_
- **Primer Día** (outside the story) shows the act card: _"Acto 5 completo · Deploy con red"_, the list _"Lo que aprendiste"_ with the act's Manual entries, and buttons _"Repasar el Manual"_, _"Ir al Playground"_ (still Act 3's end; pending, D118) and _"Seguir: Acto 6 — ¿Dónde están los pedidos?"_ (shown as _"Próximamente"_).

**Unlocked concepts (Act 5):** `compose-wait`, `rollback-by-tag`, `compose-interpolation`, `build-cache-lockfile`.
**Estimated length** (novice): intro and Lucía's `API_TAG` lines 1 min; M5.1 about 5 (the ~95 s wait, filled by Lucía's line and Caro's complaint; the question; the logs); M5.2 about 4 (rollback of ~34 s, `config`, two questions, check); M5.3 about 5 (`npm ls` twice, two `history`, the Dockerfile, two questions); challenge about 5 (pull, build of ~30 s, two looks inside, tag, deploy of ~34 s, purchase, Caro); Wiki close 2. **Total 20 to 22 minutes.** Trims if the playtest runs long: M5.3's question 2 can become Nico's line; W8 can be applied by Lucía.

#### Technical notes (Acts 4 and 5)

- **BuildKit, not the legacy builder.** Engine 29 builds with BuildKit (`docker build` is `docker buildx build`): no `Step 1/8 :`, no `---> Using cache`. The TTY view redraws in place, 80 columns in the Terminal; without a TTY, `--progress=plain` is the default. All of it goes to stderr. The frames are written from the act4 captures (act4-03, act4-09, act4-17).
- **Cache rule simulated:** a step is `CACHED` when the same instruction with the same inputs (for `COPY`, the content of the copied files; for `RUN`, the command) sits on a cached parent. A change invalidates that step and everything after it. `--no-cache` runs everything. The base's `FROM` resolves to a fixed digest during the day (no new `node:20-alpine`), so `--pull` changes nothing. Every build, even fully cached, is a new image ID (provenance attestation).
- **What `docker history` shows:** instructions, ages and sizes; never file names. Under BuildKit every row but the top one shows IMAGE `<missing>`. Cached rows keep their original age (act4-10); config rows take the age of the row below. A multi-stage image's history has only the final stage's rows, with `COPY --from` shown as `COPY /app/… ./…` (act4-18).
- **Layers are immutable:** a later `rm` adds a whiteout in a new layer; the file stays in the lower one (Docker docs, Storage drivers). The acts state it and never simulate `RUN rm`.
- **`docker run <img> <cmd>` on node images:** the image's `ENTRYPOINT` (`docker-entrypoint.sh`) runs `<cmd>` if it is an executable (act4-13). `--entrypoint ls <img> -la /app` also works (act4-15).
- **`--wait` does not roll back:** it starts like `up -d` and then waits; v1 is already replaced when it reports `unhealthy` (High, research 8.1; act4-28). Exit 1 on failure, 130 on `Ctrl+C`; a timeout says `application not healthy after <N>s`. Plain `--wait` fails on a one-off service that exits 0 (`container lumen-migrations exited (0)`, act4-26/43).
- **Interpolation precedence:** shell environment > `.env` (or `--env-file`) > the `:-` default; `${VAR:-default}` uses the default for unset **or empty** (Compose docs; act4-36). `env_file:` sets the container's environment and plays no part in interpolation.
- **Health probe exit codes:** Docker counts any non-zero exit of the probe as a failure; `curl -f` exits 22 on HTTP ≥ 400, and `State.Health.Log` stores that code and curl's progress meter (act4-29).
- **Simplifications** (the Manual says so where it matters): no registry, no `docker save`/`load`/`push` (honest messages, section 7); git limited to the commands in section 7; npm only as `npm ls` inside images; build times deterministic; `dbpool-lite` is fictional.

#### Capture plan (Engine 29.10, Compose v5.8.1, the reference stack)

Run with `reference/capture-act4.sh` (outputs in `reference/outputs/act4-*.txt`; see the reference README). The plan's ids and where each landed:

| #     | What                                                                     | Status                                                                                                                     |
| ----- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| C4-01 | TTY build, A-shaped, cold and after a code change                        | Captured: act4-01, act4-02, act4-09                                                                                        |
| C4-02 | Plain build, no TTY                                                      | Captured: act4-03, act4-04 (the `#0` line names Docker Desktop's builder; on Linux Engine, `default`)                      |
| C4-03 | `docker images` filters                                                  | Captured: act4-08 (same tree view)                                                                                         |
| C4-04 | Build without `-t`                                                       | Captured: act4-06, act4-07 (`moby-dangling`, `<untagged>` with `-a`)                                                       |
| C4-05 | `docker history`, A-shaped                                               | Captured: act4-10, act4-11                                                                                                 |
| C4-06 | Cached rows' age; multi-stage history                                    | Captured: act4-10, act4-18                                                                                                 |
| C4-07 | `run --rm … ls`/`cat`, `--entrypoint`                                    | Captured: act4-13, act4-14, act4-15 (mtime kept; modes not observable on Windows; Linux recapture optional)                |
| C4-08 | `git pull`, `git log`, `git status`                                      | Not run; the layout written is consistent with git (technical verification, round 3)                                       |
| C4-09 | Multi-stage TTY build                                                    | Captured: act4-17                                                                                                          |
| C4-10 | `up -d --wait` healthy, unhealthy, rollback                              | Captured: act4-26, act4-27, act4-28, act4-31 (deploy command `up -d --wait api worker`)                                    |
| C4-11 | `--wait` and `lumen-migrations`                                          | Captured: act4-26, act4-43 (plain `--wait` fails on its exit 0)                                                            |
| C4-12 | `node:20-alpine` listed after a build?                                   | Captured: act4-05 (not listed)                                                                                             |
| C4-13 | `Ctrl+C` during the wait                                                 | Captured: act4-34, act4-41 (`^C`, exit 130, containers kept)                                                               |
| C4-14 | `.State.Health` after the failure                                        | Captured: act4-29                                                                                                          |
| C4-15 | `config --images`, override, empty default                               | Captured: act4-32, act4-35, act4-36                                                                                        |
| C4-16 | `--env-file` missing                                                     | Captured: act4-37                                                                                                          |
| C4-17 | `npm ls <pkg>` format                                                    | Captured: act4-21, act4-22 (ASCII tree)                                                                                    |
| C4-18 | Build errors (no Dockerfile, no path)                                    | Captured: act4-23, act4-24                                                                                                 |
| C4-19 | `docker push` without a registry                                         | Captured: act4-25                                                                                                          |
| C4-20 | `--wait-timeout` shorter than the failure                                | Captured: act4-42                                                                                                          |
| C4-21 | bash with a literal `<commit>` in `docker build -t lumen-api:<commit> .` | Not run; the message is bash's (technical verification, round 3); at the end of a line, the `newline` syntax error, exit 2 |

#### Design decisions (iteration 8, Acts 4 and 5)

D99 to D115 were written for the single act; where round 2 changed them, the change is stated in the decision itself and in D116 onwards.

- **D99** Act 4 is Thursday 11 December from 09:30, starting from the Playground's snapshot plus Lucía's Wednesday change: `image: lumen-api:${API_TAG:-latest}` in `compose.yaml` and `API_TAG=4f2a91c` in `.env`, which recreates nothing. _Why:_ deterministic, and the variable has to exist before a tag-based deploy and rollback make sense; the resolved config is unchanged, so no world drift.
- **D100** The variable is `API_TAG`, not `TAG`, and only the three `lumen-api` services use it; `web` keeps its literal tag. _Why:_ `lumen-web` and `lumen-api` share the monorepo's SHA, so one `TAG` would make every API deploy need a web build of the same commit: busywork in four builds, and a confusing failure (`lumen-web:<sha>` missing) unrelated to the act.
- **D101** Lumen builds on prod-01 from a monorepo clone at `/srv/build/lumen`; no registry. Section 0's "built on the CI" was reworded. _Why:_ the simulator has one server; the leaked `.env` needs a working copy (a CI clone would not have a gitignored file); a local build cache is what makes the "worked until built from scratch" story real.
- **D102** New character: Nico, from the API team, in his own conversation. _Why:_ the Dockerfile and the dependency belong to someone else's code; Nico owning his `COPY . .` and saying "en mi notebook anda" is the realistic voice, and he keeps Lucía from being wrong in every incident (she already owns the stray `.env`).
- **D103** The leak is v2's: commit `e03c7a2` changed `COPY src` to `COPY . .`, and Lucía's August copy of prod's `.env` (mode 644) sat in `api/`, ignored by git. It holds the still-valid DB password and the payment key revoked on Monday. _Why:_ v1 images stay clean (Acts 1–3 never show a `.env` in `/app`); the old key gives the rotation question real judgment, using Act 2's world.
- **D104** Discovery follows the research constraint: seeing the `.env` inside the image (`docker run --rm … ls`/`cat`) is a state step (it was a gated question until round 2, D121), and the `RUN rm` question is gated on `docker history`. _Why:_ `history` shows instructions and sizes, not files; it points, the filesystem proves.
- **D105** The leaky image left the server (Lucía shipped it to staging right after M4.1, told only), so rotation is required; Lucía rotates the DB password "esta noche", outside the simulation. _Why:_ rotation must follow from the image leaving the machine, not be a ritual; rotating the DB password in-act would recreate `db` and change later acts.
- **D106** Nico's fix (`.dockerignore` + multi-stage) changes the steps above `npm install`, so the install runs fresh and resolves `dbpool-lite` 2.4.0 (published the day before, `host` renamed): the deploy breaks with `ECONNREFUSED 127.0.0.1:3306`, health 503, `unhealthy` at ~95 s, catalog 500. (Round 2 made the cause concrete: B's build stage dropped `RUN apk add`, so its `WORKDIR` sits on a parent chain no earlier build had; and `package.json` is the same file in v1 and v2, so A's install does come from the cache.) _Why:_ one realistic rewrite has two consequences; a real outage justifies the rollback; `127.0.0.1` echoes Act 1's `localhost` lesson; the package is fictional so no real library is accused of a breaking minor.
- **D107** The deploy is "Lucía writes `API_TAG` in `.env`, the user runs `up -d --wait api worker`" (D120); the emergency rollback is a one-off override; M5.2 makes it durable. The non-persistence trap is shown by prediction (`compose config` without override) and lived if the user runs a plain `up -d` (act-wide reaction). _Why:_ the user cannot edit `.env` (no editor, D50); this puts the trap where research says it bites (an unpersisted rollback) without forcing it.
- **D108** `env_file:` versus `.env`/`--env-file` is taught in M5.2's question 2 distractor and the `compose-interpolation` entry; `--env-file` is supported with a reaction, not required. _Why:_ it is a misconception to correct at the moment `.env`'s second role matters, not a separate task.
- **D109** The `latest` trap comes from the Wiki's convention and is not forced; if `latest` moves, the user must move it back with `docker tag` before M4.1 closes; putting a commit tag on another commit's image is guarded (guard 5, by origin since round 2). _Why:_ a moved `latest` would silently change M5.2's options; repairing it teaches that a tag is a movable pointer.
- **D110** Guards 5 to 8 are new (a commit tag on another commit's image; deploying the leaky image; no deploy in Act 4's morning, replaced in Act 5 by "deploying before `.env` has the tag" in the challenge; the `c5a09f3` evidence until M5.3 closes); guard 3 allows `rmi` of images built during the day. _Why:_ each would either break the state or teach the wrong habit; removing the leaky image is part of M4.2.
- **D111** The build of `c5a09f3` (recall of M4.1 and M4.2) is Act 4's challenge, before the deploy; Act 5's first mission is the deploy alone, and the logs are read before rolling back (with Lucía's evidence if the user rolls back first, D122). _Why:_ spaced reuse; "look quickly, then roll back" is the realistic order in an outage, and the logs vanish with the recreation.
- **D112** Act 5's challenge is a full deploy of `d2f6b18` (pull, build, proof that it has neither problem, tag to Lucía, `--wait`, Browser purchase, Caro). _Why:_ recall of both acts in the order of the runbook the user writes next.
- **D113** Act 5's close updates the Wiki: Lucía fixes the `latest` convention (acknowledging she wrote it) and the version line; the user writes the deploy and the `unhealthy` rows. _Why:_ same reward mechanics as the MVP close; it turns the Wiki's `latest` line (a gap used in M4.1) into the lesson.
- **D114** Section numbering: Act 4 is section 5, Act 5 section 6, the command list keeps number 7 (cited by code comments), the outline of the later acts moved after it as section 8, and the mission card note lives in section 1.
- **D115** Outputs come from the act4 captures (Engine 29.10, Compose v5.8.1); the few not captured are marked ⚠️ in the capture plan's status table.
- **D116** _Split into two acts._ The single act ran 33 to 44 minutes for a novice in the teaching review's walk-through (rubric E4 caps an act at 25). Act 4 "La imagen de la v2" (M4.1, M4.2, challenge: build Nico's fix, prove it clean, give the tag; close: what the fix does) and Act 5 "Deploy con red" (deploy, rollback, cache and lockfile, challenge, Wiki), about 20 minutes each. Act 5 is the same Thursday after lunch (14:00), starting from Act 4's canonical end. _Why:_ the content was right and the length was not; the cut falls where the story already pauses (the image is ready, the deploy is "a la tarde"), and the outline's acts become 6 to 8.
- **D117** _`keep-secrets-out` split in two._ `leaked-secrets` (M4.2: how it gets in, how to see it, rotation) and `keep-out` (Act 4's close: `.dockerignore`, multi-stage, runtime secrets, `--secret`). The fix is taught at the close, with a gated question, after the user built it in the challenge. _Why:_ teaching `.dockerignore` and multi-stage where the user builds them (reviewer proposal 1); the challenge stays recall, and the new idea comes right after, on the user's own build.
- **D118** _Playground unchanged:_ it still starts from Act 3's end; both acts' cards keep the button. _Why:_ the coordinator's call; logged as pending.
- **D119** _Concept before the command._ `API_TAG` and `${API_TAG:-latest}` are explained by Lucía at M5.1's start, before the first deploy, and the Map reveals the `.env` → image link (never the value). The rollback's one-off override comes with a story reason (Lucía is on the phone and cannot touch `.env`) and the precedence rule, before the command. _Why:_ reviewer proposal 2; the user should never type a mechanism nobody has named; the value stays hidden so M5.2's prediction question is not answered by the Map.
- **D120** _Lumen's deploy command is `docker compose up -d --wait api worker`._ Plain `--wait` is accepted with a teaching reaction: the deploy happens, but Compose fails the wait on `lumen-migrations` exiting 0 (act4-26, act4-43). `lumen-migrations` stays on its old image through the day; the end-of-act state says so. _Why:_ captured behavior on Compose v5.8.1; naming the services is what a team with a one-off job really does, and the reason is a concept, not trivia.
- **D121** _Confirmation questions became state steps:_ "¿Qué se metió?" (M4.2), "¿Qué dice la API?" (M5.1) and "¿Qué tienen distinto?" (M5.3) are now validated by what the user put on screen, followed by a character's line. Options were rebalanced so the correct one is not systematically the longest. _Why:_ reviewer proposal 5; a question whose answer is the output just read tests reading, not understanding, and lengthy correct options were a tell.
- **D122** _Dead ends closed._ Early rollback in M5.1 (before the logs or even before `unhealthy`): Lucía gives the logs she saw, and the mission completes. Early `rmi` of A in M4.2: rebuild from the same commit (gates accept any image built from `b81e4d7`) with Lucía's reaction. `c5a09f3` is protected by guard 8 until M5.3 closes. _Why:_ reviewer proposal 3; each was a state where a sensible user could no longer complete the mission.
- **D123** _Cache lesson made concrete._ The `docker-build` entry teaches how to read a Dockerfile (available from Lucía's line in M4.1, before the build); M5.3's lockfile question is gated on reading the Dockerfile; the `image-layers` entry explains `<missing>`; Lucía's answer names the real reason the cache missed (B's build stage dropped `apk add`). _Why:_ reviewer proposal 7; "something changed above" was too vague to be learned.
- **D124** _Act 5's challenge gates the tag on proof:_ the user must show that `d2f6b18` has no `.env` inside and carries `dbpool-lite` 2.3.1 before Lucía takes the tag; the guide text is terse (_"Deployá la v2 arreglada. Sin sorpresas."_). _Why:_ reviewer proposal 6; the day's two problems become the checklist, recalled without prompting.
- **D125** _Images followed by origin._ Every build is a new image ID (provenance attestation, act4-09); the engine follows "built from `<sha>`" by origin, guards 5 and 6 decide by origin, and the leaky image is "any image built from `b81e4d7`". _Why:_ captured Engine 29 behavior; following IDs or tags would break on any rebuild.

### Manual entries — Act 5

Full text as the Manual shows it (Spanish, the course's voice, outside the story).

#### `compose-wait` — "`--wait`: deployar esperando que esté sana" _(M5.1)_

> `docker compose up -d` vuelve apenas los contenedores arrancan. Que hayan arrancado no quiere decir que anden.
>
> Con **`--wait`**, Compose hace lo mismo y después **espera**: a los servicios con healthcheck, hasta que estén `healthy`; a los demás, hasta que estén corriendo. Si todos llegan, sale con 0. Si alguno queda `unhealthy`, sale con **error (1)** y te dice cuál (`container lumen-api is unhealthy`). Con `--wait-timeout 120` le ponés un límite: si se cumple antes, sale con error (`application not healthy after 120s`).
>
> **Nombrá los servicios que deployás:** `docker compose up -d --wait api worker`. Sin nombres, Compose también espera a los servicios que terminan a propósito, como `migrations`, y que uno termine, aunque sea con 0, lo cuenta como falla. Con nombres, recrea y espera solo a esos (y a los que necesitan, como la base). Ojo: así `migrations` no corre. Si una versión trae migraciones, se corren antes, aparte.
>
> **`--wait` no vuelve atrás.** Para cuando dice `unhealthy`, el contenedor viejo ya fue reemplazado: la versión nueva es la que está corriendo, rota. `--wait` te avisa rápido y con un código de salida (útil en un script), nada más. Volver atrás es otro paso: un rollback. Y si cortás la espera con `Ctrl+C`, cortás la espera, no el deploy: la versión nueva sigue corriendo.
>
> Cuánto tarda en decidir depende del healthcheck. El de la API pregunta cada 30 segundos y necesita 3 fallas seguidas: una API rota tarda más de un minuto y medio en quedar `unhealthy`. Mientras tanto, los clientes ya la están usando.
>
> **Por qué falla un chequeo:** `docker inspect -f '{{json .State.Health}}' <contenedor>` guarda los últimos chequeos, con su código y lo que imprimieron (con `curl -f`, el código 22 quiere decir que la respuesta fue un error HTTP). El chequeo corre **adentro** del contenedor: por eso usa `localhost`, y por eso la herramienta que usa (acá, `curl`) tiene que estar en la imagen. Los logs de la aplicación suelen decir el porqué.

#### `rollback-by-tag` — "Volver atrás: rollback por tag" _(M5.2)_

> Si cada build tiene su tag y las imágenes anteriores siguen en el servidor, volver atrás es pedirle a Compose la versión anterior:
>
> ```
> API_TAG=4f2a91c docker compose up -d --wait api worker
> ```
>
> Compose arma `lumen-api:4f2a91c`, ve que la configuración de `api` y `worker` cambió y los recrea con la imagen vieja (los dos: el worker es la misma imagen). Es el mismo mecanismo de siempre (`up -d` recrea lo que cambió), con otro tag. No hace falta reconstruir nada.
>
> Dos condiciones para que funcione:
>
> - **La imagen anterior tiene que estar.** Si alguien la borró en una limpieza, hay que reconstruirla (o bajarla de un registry, si hay).
> - **Su nombre tiene que decir qué es.** `latest` no sirve: puede apuntar a cualquier cosa.
>
> **Que quede.** `API_TAG=4f2a91c` adelante del comando vale **solo para ese comando**. El próximo `docker compose up -d`, tuyo o de otro, vuelve a leer el `.env`: si ahí sigue la versión rota, la vuelve a deployar. Un rollback termina cuando el `.env` dice la versión a la que volviste.
>
> En un incidente, el orden es: mirar rápido (los logs se van con el contenedor), volver atrás, dejarlo escrito, y recién después investigar.

#### `compose-interpolation` — "¿De dónde sale `API_TAG`? Shell, `.env` y `env_file:`" _(M5.2)_

> En `image: lumen-api:${API_TAG:-latest}`, Compose completa el hueco buscando `API_TAG` en este orden:
>
> 1. **Las variables de tu shell:** `API_TAG=4f2a91c docker compose …` (solo ese comando) o `export API_TAG=4f2a91c` (hasta que cierres esa sesión; otra terminal no la tiene).
> 2. **El `.env` del proyecto** (o el archivo que le pases con `--env-file`).
> 3. **El valor por defecto:** `:-latest` se usa si `API_TAG` no está o está vacía. (Con `${API_TAG:?falta API_TAG}`, en cambio, Compose se niega a seguir si falta: a veces es mejor un error que un `latest`.)
>
> Para saber qué va a hacer: `docker compose config` muestra el YAML con los huecos ya completados, y `docker compose config --images`, solo las imágenes. Ojo: si tenés la variable exportada en tu sesión, ves lo que haría **tu** sesión, no la de otro.
>
> **Dos usos que se confunden:**
>
> |              | `.env` / `--env-file`                   | `env_file:` (en un servicio)        |
> | ------------ | --------------------------------------- | ----------------------------------- |
> | Para qué     | Completar los `${…}` del `compose.yaml` | Pasarle variables al **contenedor** |
> | Quién lo lee | Compose, al armar la configuración      | El contenedor, como su entorno      |
>
> En Lumen, el `.env` cumple el primer papel: `API_TAG` arma el nombre de la imagen y nunca llega a ningún contenedor, y `PAYMENT_API_KEY` llega a la API porque el `compose.yaml` la nombra en `environment:`. Poner algo en el `.env` no se lo da a un contenedor: tiene que nombrarlo el `compose.yaml`.

#### `build-cache-lockfile` — "La caché y el lockfile" _(M5.3)_

> **La caché de build.** Docker reusa el resultado de un paso si la instrucción y lo que usa (los archivos que copia) son iguales **y todo lo de arriba también lo es**. Si un paso cambia, se ejecutan de nuevo **ese y todos los que vienen después**. Agregar, sacar o mover un paso de arriba cuenta como cambio: en el Dockerfile multi-stage de Lumen, la etapa de build ya no tenía el `RUN apk add`, así que su `npm install` quedó sobre una cadena nueva y corrió de cero. Por eso el orden importa:
>
> ```dockerfile
> COPY package.json package-lock.json ./
> RUN npm ci
> COPY . .
> ```
>
> Un cambio de código invalida solo desde `COPY . .`: las dependencias salen de la caché. Si `COPY . .` fuera primero, cada cambio reinstalaría todo.
>
> **Lo que la caché esconde.** Un `npm install` sin lockfile resuelve versiones en el momento: `"^2.3.0"` quiere decir «cualquier 2.x desde la 2.3.0», y hoy puede ser una que ayer no existía. Mientras el paso sale de la caché, la imagen trae las versiones de la primera vez y todo «anda». El día que se construye de cero (un cambio arriba de ese paso, `--no-cache`, un servidor nuevo, una limpieza de disco) aparecen versiones nuevas, y a veces se rompe algo. La caché no hacía la build reproducible: escondía que no lo era.
>
> **El lockfile.** `package-lock.json` anota la versión exacta de cada dependencia. **`npm ci`** instala exactamente eso: si el lockfile no coincide con el `package.json`, falla en vez de improvisar, y nunca lo modifica. Para que funcione, el lockfile tiene que estar en la imagen **antes** del `npm ci`.
>
> Para comparar dos imágenes: `docker history` (cuándo se creó cada capa; en una imagen multi-stage el `npm install` no aparece, porque fue en la primera etapa: lo que se ve es el `COPY` de `node_modules`) y, adentro, `docker run --rm <imagen> npm ls <paquete>`.
>
> «En mi máquina anda» casi siempre quiere decir «en mi máquina hay otras versiones». La imagen que probás tiene que ser la misma que deployás: si reconstruís, es otra.

---

## 7. Commands the simulator must support (Acts 1 to 5)

- **docker:** `ps` (`-a`, `--format`, `--filter`), `images`, `inspect` (`-f`/`--format`, `json`), `logs` (`--tail`, `--since`, `-f`), `exec` (`-it`, `-u`; inside: `sh`, `printenv [VAR]`, `env`, `curl`, `ls`, `cat`, `grep`, `redis-cli llen`), `restart`, `stop`, `start`, `rm` (`-f`), `run` (`-d`, `--name`, `-p`), `stats --no-stream`, `update --restart`
- **docker aliases (decided in iteration 5):** `container ls|ps|list` = `ps`; `image ls|list` = `images`; `container inspect|logs|exec|restart|stop|start|rm` = the short form. A container is accepted by name, full ID or unique ID prefix.
- **docker compose:** `ps` (`-a`), `ls` (output `NAME                STATUS              CONFIG FILES` / `lumen               running(5)          /srv/lumen/compose.yaml`), `up -d [service]` (`--force-recreate`), `logs [service]` (`-f`), `exec <service>`, `config`, `down` (with the script's warning). Global options `-p <project>`, `-f <file>` and `--project-directory <dir>`. Without them, Compose looks for `compose.yaml` in the current directory and its parents; if none is found: `no configuration file provided: not found`.
- **Shell:** `cd`, `ls`, `cat`, `grep` (with pipe), `clear`, `help`, `history`. On `prod-01`, an unknown command prints `<command>: command not found`.
- **Notebook (decided in iteration 4):** `ssh prod-01` (interactive) and `ssh prod-01 <command>` (one-shot); `exit`, `logout` and `Ctrl+D` to close the session. `docker` does not exist on the notebook: `bash: docker: command not found`. One-shot commands that never finish (`ssh prod-01 docker logs -f …`) are not supported: the Terminal prints `simulador: para seguir logs en vivo, conectate primero con ssh prod-01: no se ejecutó.` (simplification, see M1.5).
- **Terminal:** `Ctrl+C` to stop `logs -f`; history with arrows; basic autocompletion (nice to have, not required)
- **Implicit behaviors:** `run` does a `pull` if the image does not exist; a `run` that fails to publish the port leaves the container in the `Created` state
- **Engine, Act 1:** the read-only guard (the list of mutating commands is in "Act 1 conventions"; the command does not run and the Terminal prints only `simulador: en el Acto 1 este comando está deshabilitado: no se ejecutó.`) and the per-mission question gates are engine behavior, not simulator behavior: the simulator stays honest and would run the command

**Added for Act 2 (iteration 6, block B5).** Details and outputs in section 3 ("World details for Act 2", the M2.3 terminal outputs and the technical notes).

- **Versions (all acts):** `docker --version` → `Docker version 29.10.1, build b0d7e6f`; `docker compose version` → `Docker Compose version v5.8.1`; label `com.docker.compose.version` = `5.8.1`.
- **docker:**
  - `logs`: stdout and stderr kept apart (NestJS's `ERROR` lines on stderr); the lines keep their ANSI color codes, and `grep` matches the raw text with the codes; `--since` with durations (`30s`, `10m`, `2h`).
  - `restart` (prints the name; same ID, `StartedAt` updated, start-up appended to the logs, health back to `starting`, `RestartCount` **reset to 0**), `stop` and `start` (print the name; references 44 and 45; `start` also resets `RestartCount`), `rm` (a running container fails with the real error of reference 46; `-f` removes it and prints the name, reference act2-10), with their `container …` aliases.
  - `exec … curl`: `-X <METHOD>` with its value parsed as a separate argument (`-X POST`, also `-XPOST` and `--request POST`), for `POST …/checkout`, besides `-s`.
- **docker compose:**
  - `up -d [service…]` and `--force-recreate`: interpolation of `compose.yaml` from `.env` at create time; a configuration hash per service (`com.docker.compose.config-hash`); recreate only the services whose hash changed; **create** the services that have no container (after `rm -f`: `Creating`, `Created`, `Starting`, `Started`, reference act2-11); start the services that are not running (including the exited `migrations` job on every `up -d` without names); with names, only those services and their `depends_on`: dependencies that are not running are started, those that run are reported `Running` (reference act2-09).
  - Output: in the Terminal (a TTY), the animated progress of `reference/outputs/tty-up-d-recreates-api.txt` (`[+] up N/M`, spinner, `✔ … Running|Started`, times); without a TTY (one-shot `ssh prod-01 …`), the plain lines of references 36, 40, 42, 43, 48, act2-09 and act2-11. Compose's progress goes to **stderr**, so it is not filtered by a pipe (`docker compose up -d | grep -c Running` prints the lines and `0`, reference act2-15).
  - `restart [service…]`: `Container <name> Restarting` / `Container <name> Started` per container (reference act2-05). With no names it restarts all six, **`lumen-migrations` included**, which runs again and exits 0 (references act2-07 and act2-08). `stop <service>` and `start <service>`.
  - `config` showing the interpolated values (an empty value as `""`). `down` exists in the simulator (help text as reference 47) but Act 2's guard stops it; `up` without `-d` likewise.
  - Help texts updated for Act 2: `docker compose up --help` starts as reference act2-12 (`Usage:  docker compose up [OPTIONS] [SERVICE...]`, `Create and start containers`, `Options:`…); `restart`, `stop`, `start` and `down` get their `--help` too.
  - Global options: `-p` names the project, but commands that need the file (`up`, `config`) still look for `compose.yaml` and fail without it (reference act2-13), while `ps`, `logs` and `restart` work with `-p` alone (reference act2-14). `--project-directory <dir>` must be parsed (not implemented yet): it sets where `compose.yaml` and `.env` are looked for.
  - Errors: `no such service: <name>` (reference 34), `no configuration file provided: not found` (references 33 and act2-13).
- **IP rule (simulator):** every container that starts on `lumen_default` gets the **lowest free** address of the network; stopping or removing it frees the address. This gives Monday's `.5` → `.4`, the api's `.4` again in M2.3, migrations' `.5` while it runs and the worker's `.5` in the challenge (world details).
- **Recreation (simulator):** the old container is removed and a new one created from the current configuration: new ID, the lowest free IP on `lumen_default`, empty logs that start with the app's start-up, `RestartCount` 0, health `starting` for 30 s and then `healthy` (API). During the ~4 s of the recreation the API is not reachable (nginx answers 502).
- **Shell:** `2>&1` before a pipe (the only redirection supported; the others keep the honest message). `$?` (and `${?}`) with the last exit code, on the same line or the next one; `grep -A/-B/-C N` with GNU's context format (`-` after the name and number on context lines, `--` between groups; `invalid context length argument` on a bad number). Both added after the B5 playtest: they are the usual way to check a command and to read a `compose.yaml` block. Editors (`nano`, `vim`, `vi`, `sed`, `tee`) keep their "not available in this simulated terminal" message: Lucía edits `.env`.
- **World effects from the engine:** a mission trigger can edit a host file (`/srv/lumen/.env`), updating its content and modification time.
- **Browser:** the store's «Comprar» button (`POST /api/checkout`) with its confirmation and error states, and the `store.checkout` event.
- **Engine, Act 2:** the three guards (`compose down`, `up` without `-d`, data and things outside the incident) with the Terminal line `simulador: Lucía te frenó antes de que corriera: no se ejecutó.` and exit code 1 for the whole line; "restarted in place" and "recreated with the change" (with the Compose service label) as state conditions; timed reactions (M2.3's 45 s and 60 s, the 30 s store-down check); questions asked by Caro in her own conversation; mission completion that depends on a branch (M2.3) or on a question plus state (the challenge); Primer Día's envelope strip.

**Added for Act 3 (iteration 7, block B6).** Details and outputs in section 4 ("World details for Act 3", the missions' terminal outputs and the technical notes). Almost everything was captured on Engine 29 (`reference/outputs/act3-*.txt`); the few items still marked ⚠️ are implemented as written and adjusted if a capture says otherwise.

- **Daemon: restart policies and the loop.**
  - When a container's process ends on its own: `no` → `Exited`; `on-failure[:N]` → restart only on a non-zero code, up to N; `always`/`unless-stopped` → restart, unless the user stopped it (`stop`, `kill`, `compose stop`).
  - **Backoff:** 100 ms, doubling, capped at 60 s; back to 100 ms if the run lasted 10 s or more. During the wait: `State.Status` `restarting`, `Running` and `Restarting` true, `Pid` 0, `ExitCode` and `OOMKilled` of the death, `FinishedAt` the death; `docker ps` (without `-a`) shows `Restarting (<code>) <time since FinishedAt> ago` and an empty PORTS column.
  - On each death the policy answers: `RestartCount` + 1 **when the container enters `Restarting`** (act3-01). On each policy restart: `StartedAt` updated, `ExitCode` 0 and `OOMKilled` false, the logs appended to the same container's, the lowest free IP; event `container.restarted` with `policy: true`.
  - `docker restart`, and `docker start` of a stopped (`Exited`/`Created`) container, reset `RestartCount` **and** the backoff. `docker start`/`compose start` of a `Restarting` container is a **no-op**: it prints the name (`compose start`: its usual lines), exit 0, and resets nothing (the daemon treats it as already running).
  - `docker stop`, `docker kill`, `docker container kill` and `compose stop` on a `Restarting` container: immediate, exit 0, cancel the pending restart; `Exited (137)` with the last death's times, `OOMKilled` stays `true` (act3-14/15/16). `docker update --restart` changes the policy for the next decision; a restart already scheduled still happens once, without +1 (act3-10/11).
- **Daemon: memory.** Each app behavior reports its memory use over time; when it reaches `HostConfig.Memory` (> 0) the simulator kills the process with SIGKILL: exit 137, `OOMKilled` true, event `container.oom`, then the restart policy. The host has `7.765GiB` of RAM (2 vCPUs, no swap); a container without a limit reports that as its LIMIT.
- **docker:**
  - `stats --no-stream [CONTAINER…]` (also `-a`/`--all`): the table of reference 51 (`CONTAINER ID   NAME   CPU %   MEM USAGE / LIMIT   MEM %   NET I/O   BLOCK I/O   PIDS`), rows in `docker ps` order, sizes with Docker's binary units and 4 significant digits (`64.1MiB`, `7.765GiB`), percentages with two decimals; a `Restarting` container in zeros (`0.00%   0B / 0B   0.00%   0B / 0B   0B / 0B   0`, act3-05/06). Without `-a` it lists the running and restarting containers; `-a` adds the stopped ones, in zeros too; a stopped container named explicitly also prints its row of zeros. **`docker stats` without `--no-stream`** answers, outside the story, `simulador: la vista en vivo de docker stats todavía no está disponible: probá docker stats --no-stream (una foto).` with exit 2 (simplification: the live view redraws the table until `Ctrl+C`; the Manual says it exists).
  - `update` with `--restart <policy>` (`=`/space, the four policies, `on-failure:N`), `-m`/`--memory` and `--memory-swap`, one or more containers; prints each name (reference 52). The memory conflict when the new memory exceeds the current swap limit: `Error response from daemon: Cannot update container <64-hex>: Memory limit should be smaller than already set memoryswap limit, update the memoryswap at the same time`, exit 1 (act3-17); `-m 512m` on the worker is accepted and swap stays `536870912`. Below 6 MB: `Error response from daemon: Minimum memory limit allowed is 6MB`, exit 1. Other flags (`--cpus`…) answer "todavía no está disponible". With no flags: `you must provide one or more flags when using this command`, exit 1 (act3-18). `container update` is an alias.
  - `kill <container…>` and `container kill`: SIGKILL; prints each name, exit 0. On a running container: `Exited (137)`, `OOMKilled` `false`, and the policy does **not** restart it (a manual kill counts as stopped by the user). On a `Restarting` one: see the daemon above.
  - `exec` on a `Restarting` container: `Error response from daemon: Container <64-hex> is restarting, wait until the container is running`; on an `Exited`/`Created` one: `Error response from daemon: container <64-hex> is not running`. Both exit 1 (checked for the stopped case on Engine 29.10).
  - `inspect` fields: `State.Status` `restarting`, `State.Restarting`, `State.OOMKilled`, `State.ExitCode`, `State.FinishedAt`, `RestartCount`, `HostConfig.Memory` and `HostConfig.MemorySwap` (reference 11), `HostConfig.RestartPolicy` after an `update`.
  - `ps --filter status=restarting` and `status=created`.
  - `run -d --name <n> -p <host>:<container> <image>` (already in B5) with: the implicit pull of `nginx:latest` and `nginx:alpine`, `nginx:1.27`, `nginx:1.27-alpine` from the simulated registry, in act3-21's lines (`Unable to find image…`, `<tag>: Pulling from library/nginx`, `Pulling fs layer` ×7, `Download complete` ×9, `Pull complete` ×7, `Digest:`, `Status: Downloaded newer image for nginx:<tag>`, all on stderr; the same lines in the Terminal, no live bars); the container ID printed before the start; the port error with the endpoint ID (exit 125, the container left `Created`, act3-21/22); the name `Conflict` error (act3-23), after the pull if the image was not local; containers on the default `bridge` (`172.17.0.x`) without Compose labels. A tag of `nginx` that the simulated registry does not have answers a simulator message, not `not found`, unless it is clearly not a real tag (the simulator cannot know Docker Hub's tags, and a false `not found` would teach something false).
  - `run` variants: **without `-d`**, attached in the foreground (the container's output live, like `logs -f`; with `-p`, the access lines appear as the Browser loads); `Ctrl+C` stops it (the signal is passed to the process; nginx exits, the container stays `Exited (0)`, ⚠️ verify the code) and the Terminal shows the prompt again; the first time in the Playground (where characters are silent; in M3.5 Lucía's reaction says it), a Primer Día strip: _"Sin `-d`, el contenedor quedó pegado a la terminal. `Ctrl+C` lo frena."_ **Without `--name`:** a generated `adjective_surname` name, deterministic per container (the simulator's own list). **`--rm`:** the container is removed when it stops. **`-p 127.0.0.1:8080:80`:** PORTS `127.0.0.1:8080->80/tcp`; reachable from the prod-01 shell (`curl`), refused from the Browser.
  - `start` of a `Created` container whose port is still taken: `Error response from daemon: …Bind for 0.0.0.0:80 failed: port is already allocated` and `failed to start containers: <name>`, exit 1, no `Error:` prefix (act3-24); it stays `Created`.
  - `pull nginx[:tag]`: act3-21's pull lines without `Unable to find image…`, then `docker.io/library/nginx:<tag>` on stdout; if already local: `<tag>: Pulling from library/nginx`, `Digest: …`, `Status: Image is up to date for nginx:<tag>`, `docker.io/library/nginx:<tag>` (checked on Engine 29.10). `rmi nginx` / `image rm nginx`: `Untagged: nginx:latest` and `Deleted: sha256:<64-hex>` (checked on Engine 29.10); while a container (even `Created`) uses it: `Error response from daemon: conflict: unable to delete nginx:latest (must be forced) - container <12-hex> is using its referenced image <12-hex>`, exit 1 (checked on Engine 29.10).
  - `logs` of a looping container: every run, in order, cut with no error. `logs` of the `status` nginx: act3-29's shape, adapted to prod-01 (M3.5).
- **Inside containers:** `redis-cli` in `lumen-redis`: `llen <key>`, `keys <pattern>`, `ping`; commands case-insensitive; without a TTY the bare value (`287`; `keys` one per line), with a TTY (`-t`/`-it`, `compose exec`) `(integer) 287` and `1) "queue:emails"` (act3-31/32). `redis-cli` with no command (interactive) answers, outside the story, `simulador: redis-cli interactivo todavía no está disponible: probá docker exec lumen-redis redis-cli llen queue:emails`. Keys: `queue:emails` (list) and `queue:invoices` (1 until the batch is done).
- **docker compose:**
  - `up -d [worker]` recreating the worker on a `mem_limit` change (the hash includes it), stopping it first if it is running or restarting (plain: `Running` / `Recreate` / `Recreated` / `Starting` / `Started`, act3-19; TTY header `[+] up 1/2` while in progress, `[+] up 2/2` at the end, act3-20); a stopped worker with an unchanged configuration is **started** (`Starting`, `Started`); a `Restarting` one with an unchanged configuration prints `Starting`/`Started` and changes nothing (same ID, same count, still `Restarting`; act3-07).
  - `up` **without `-d`** in the Playground (in the acts, guard 2 stops it): attached to every service's logs, prefixed by service, until `Ctrl+C`, which stops the project's containers (Compose's `Gracefully stopping...` line, then each container `Stopping`/`Stopped`; ⚠️ the exact lines, not captured).
  - `kill`, `rm`, `pause`/`unpause` (and `docker pause`/`unpause`): not simulated; outside the story, `simulador: <command> todavía no está disponible.` with exit 1, after the guards (which still catch them where they apply).
  - The recreated container takes **everything** from the file, including `restart: unless-stopped` and `mem_limit` (`536870912`, `MemorySwap` `1073741824`), whatever `update` did to the old one.
  - `config` shows `mem_limit: "536870912"` after Lucía's edit.
  - `stop worker` on a `Restarting` container: ` Container lumen-worker Stopping`, ` Container lumen-worker Stopped`, exit 0, `Exited (137)` (act3-16).
  - `exec redis redis-cli …` (TTY by default).
- **Shell:** `dmesg` on prod-01 → `dmesg: read kernel buffer failed: Operation not permitted`, exit 1 (⚠️ on Ubuntu 24.04). `curl` on the prod-01 host (`-s`, `-i`, `-I`, `-o /dev/null -w '%{http_code}'`): `http://localhost:<port>` and `127.0.0.1` reach whatever is published on that host port, `0.0.0.0` and `127.0.0.1` bindings alike (the page of act3-27 for `status`); nothing published: `curl: (7) Failed to connect to localhost port <port> after 0 ms: Couldn't connect to server`, exit 7 (⚠️ wording of the curl in Ubuntu 24.04; act3-34's `Could not connect to server` is a newer curl); a published port with nothing listening inside: refused too (act3-34).
- **Apps (chapter):** the worker's invoice batch (memory curve, `Processing invoice batch (5000 items)...`, `Invoice batch done: 5000 invoices`), its email backlog (`Sent 25 order confirmation emails` every 5 s until `queue:emails` is empty, then the 15-minute cycle), the API pushing one item to `queue:emails` per paid order, and the per-container memory, CPU and PIDS values of "World details for Act 3".
- **World effects from the engine:** the M3.4 trigger edits `/srv/lumen/compose.yaml` (`mem_limit: 256m` → `512m`, modification time); the MVP close edits the Wiki page (W1 and W2 at Lucía's message, W3 and W4 at the user's answers; four blocks and its "Última edición").
- **Browser:** `http://prod-01.lumen.example[:port]` reaches the container published on that host port (port 80 → `lumen-web`); the nginx welcome page (act3-27's text for `nginx:latest`, the 615-byte one for the `1.27` tags); error pages for a refused connection (also a published port with nothing listening inside, a port published only on `127.0.0.1`, and `localhost`), an unknown host (`prod-01`) and HTTPS on a plain port. Each load is an `http.request` event to the container (its access log gets the line).
- **Map:** the loop (blink, countdown, ↻ pulse), the restart counter, the memory bar and its explosion, the Act 3 envelope (`mem_limit`, `restart`, the `docker update` stamp, the ghost), the `queue:emails` counter with its flows, the host sockets and the standalone container's box outside the project frame.
- **Engine, Act 3:** guards 4 (the store) and 5 (the evidence, M3.1–M3.2 only); "loop cut" and "worker applied" as state conditions; gates that read printed values (`RestartCount`, `OOMKilled`, `llen`, `stats` rows); questions whose correct option is computed from live state or from the last relevant output (the challenge, the after-the-fact question of Act 2's challenge); a question sent as a reaction (M3.5 branch A); a mission whose completion has a cleanup step after its question (M3.5); questions after the act's last mission that edit the Wiki (MVP close).
- **Playground:** a mode with no missions, hints, reactions or guards, starting from the canonical end-of-Act-3 snapshot (Wednesday 09:30), with the Map fully revealed and every Manual entry; "Reiniciar el servidor" (with confirmation) and "Salir del Playground"; its server saved separately from the acts' progress.

**Added for Act 4 (iteration 8).** Details and outputs in section 5 ("World details for Act 4" and the missions' terminal outputs) and at the end of section 6 (technical notes, capture plan). Formats come from `reference/outputs/act4-*.txt`; the few items marked ⚠️ are implemented as written and adjusted if a capture says otherwise.

- **World:** the monorepo clone `/srv/build/lumen` (files, mtimes and modes of section 5; `api/.env` 644), the four Dockerfiles (v1, A, B, C) and `.dockerignore`, `package.json` (the same file in v1 and v2) and `package-lock.json` with `dbpool-lite`; `compose.yaml` with `image: lumen-api:${API_TAG:-latest}` in `api`, `worker` and `migrations`; `.env` with `API_TAG`. A build cache seeded with the v1 layers (`RUN apk add` to `RUN npm install`, created Tuesday 18 November 11:31).
- **Shell:**
  - `VAR=value command` (one command), `export VAR=value` (per SSH session; a new `ssh prod-01` or Terminal starts without it), `unset VAR`, `echo $VAR`; the variables reach `docker compose` for interpolation.
  - Command substitution `$(…)` for simple commands, enough for `docker build -t lumen-api:$(git rev-parse --short HEAD) .`.
  - `ls -la` shows dotfiles (already); `ls` without `-a` hides them; `cat`, `grep` (with `-A`) on the clone's files.
  - A word in angle brackets (`<commit>`) is an input redirection from a file of that name: `bash: commit: No such file or directory`, exit 1, nothing runs. At the end of a line (`git log <commit>`): ``bash: syntax error near unexpected token `newline'``, exit 2.
- **git** (only in the clone; elsewhere `fatal: not a git repository (or any of the parent directories): .git`, exit 128): `git log --oneline [-n N | -N]` (decorations as in section 5), `git log -N` (full format: `commit <40-hex>`, `Author: …`, `Date: …`, message; authors fictional: Lucía and Nico with `@lumen.example` addresses), `git rev-parse [--short] HEAD`, `git status` (clean; ignored files not shown), `git pull` (fast-forward to what `origin` has at that moment, with the diffstats of section 5 and section 6's challenge; `Already up to date.` otherwise; `From git.lumen.example:lumen/lumen` and the ref line on stderr), `git show --stat [HEAD]`. Any other git subcommand: outside the story, `simulador: git <subcomando> todavía no está disponible.`, exit 1. On the notebook there is no clone, so the same `fatal`.
- **docker build** (`docker buildx build` and `docker image build` as aliases): context argument required (missing: `ERROR: docker: 'docker buildx build' requires 1 argument`, a blank line, `Usage:  docker buildx build [OPTIONS] PATH | URL | -`, a blank line, `Run 'docker buildx build --help' for more information`, exit 1, act4-24); no `Dockerfile` in the context: the plain lines `#0 building with …`, `#1 [internal] load build definition from Dockerfile`, `#1 transferring dockerfile: 2B done`, `#1 DONE 0.0s`, then `ERROR: failed to build: failed to solve: failed to read dockerfile: open Dockerfile: no such file or directory`, exit 1 (act4-23). Flags: `-t`/`--tag` (repeatable; `repo` alone means `repo:latest`), `-f`/`--file <Dockerfile>` (`-f /srv/build/lumen/api/Dockerfile` is only valid with the `api/` folder as context; with another context the `COPY package.json` step fails with `ERROR: failed to build: failed to solve: failed to compute cache key: … "/package.json": not found`, exit 1, ⚠️ not captured), `--no-cache`, `--pull` (no new base during the day: same result), `--progress=plain|tty|auto|quiet` (`quiet`, also `-q`: only `sha256:<64-hex>` on stdout, act4-06). BuildKit TTY view in the Terminal (live redraw, 80 columns, blue for finished lines; final frames of sections 5 and 6) and the plain output without a TTY (act4-03's layout); all on stderr. The cache rule of the technical notes (same instruction and inputs on a cached parent), per-stage labels for multi-stage with the shared `FROM` once, `.dockerignore` applied to the context (`transferring context: 2B` without one, `68B` with Lumen's). **Every build is a new image ID**; a build that moves an existing tag leaves the previous image untagged if nothing else points to it; without `-t`, `naming to moby-dangling@sha256:…` (act4-06). Each built image records its origin (context folder, commit) for the engine. `RUN npm run build`'s output lines in plain mode (`> lumen-api@1.0.0 build`, `> tsc -p tsconfig.json`).
- **docker history** `<image>` (alias `docker image history`; `--no-trunc`, `-H` default): columns `IMAGE CREATED CREATED BY SIZE COMMENT`, `<missing>` for non-top rows, `# buildkit` suffix on `RUN`/`COPY` rows, `EXPOSE 3000/tcp`, cached rows with their original age and config rows with the age of the row below, multi-stage images showing only the final stage with `COPY /app/… ./…` rows, the base's rows as captured (act4-10, act4-12, act4-18).
- **docker images / image ls:** the new images in Engine 29's view; `docker images <repo>`, `--filter reference=…` keep the same view (act4-08); untagged images only with `-a` or `--filter dangling=true`, as `<untagged>` (act4-07); `U` only for images used by a container. `node:20-alpine` is never listed.
- **docker tag** `<src> <target>` (alias `docker image tag`): no output, exit 0; moves or creates the tag.
- **docker exec** inside a running `lumen-api` container: `npm ls [pkg]` (same format as in `docker run`; the M5.3 reaction for the running v1).
- **docker rmi / image rm** of images built during the day: `Untagged: …` / `Deleted: sha256:…` (act4-20); only `Untagged:` when another tag remains; by ID for an untagged one; the conflict error when a container (even stopped) uses it; guard 3 for rollback images, guard 8 (Act 5) for `c5a09f3`.
- **docker run** with a `lumen-api` image: a command after the image overrides `CMD` and runs through node's `docker-entrypoint.sh` (executables run as is, act4-13); `--rm`; `--entrypoint <cmd>` (act4-15); `-it … sh`. Inside the images: `ls` (BusyBox format), `cat`, `sh`, `npm ls [pkg]` (npm's ASCII tree and a trailing blank line, act4-21), `node -v` (`v20.x`, implementation data). Without a command: the API starts outside `lumen_default` and logs `getaddrinfo ENOTFOUND db` every 5 s (attached without `-d`, `Ctrl+C` stops it; `-d` runs it in the background).
- **docker push:** act4-25's lines, collapsed to one `<12-hex>: Waiting` per layer, then `push access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed`, exit 1.
- **Not simulated (honest messages, exit 1):** `docker save`, `docker load`, `docker builder prune` (guard 3 in the acts; in the Playground, `todavía no está disponible`), `docker buildx` subcommands other than `build`, `docker build --secret` (`todavía no está disponible`; the Manual mentions it).
- **World effects from the engine:** Nico's push of `c5a09f3` (end of M4.2); Lucía's deletion of `api/.env` (Act 4's close).
- **Map:** the build bench (with the greyed, then crossed-out, `.env` node), layer stacks (cached/new, multi-stage), the leaked-file chip (pinned once the stack is there), tag chips and their moves, untagged nodes, the staging ghost.
- **Engine, Act 4:** a third person in Charla (Nico); guards 5 (by origin), 6 (by origin) and 7 (no deploy in the morning); "built from `<sha>`" and "looked inside" as state conditions over every image of that origin; state steps that replace questions (M4.2); a Manual entry available from a character's line, before its mission closes (`docker-build`); a question after the act's challenge that unlocks the close's entry (`keep-out`).

**Added for Act 5 (iteration 8).** Details and outputs in section 6 (the snapshot, the missions' terminal outputs, technical notes and capture plan).

- **World:** the Act 5 snapshot (Thursday 14:00; clone at `c5a09f3`, no `api/.env`; `lumen-api:c5a09f3` built at 10:04; `.env` with `API_TAG=4f2a91c` until M5.1). Each `lumen-api` image (v1, A, B, C) has its own `/app` tree, including `node_modules/dbpool-lite/package.json` with its `"version"` (`2.3.1` in v1, A and C; `2.4.0` in B), so `cat` of that file inside an image is an alternative to `npm ls`.
- **docker compose:**
  - Interpolation with precedence shell > `.env` (or `--env-file <file>`, relative to the current folder; missing file: `couldn't find env file: <absolute path>`, exit 1, act4-37) > `:-` default (default also for an empty value, act4-36).
  - `up -d --wait [service…]` (and `--wait-timeout N`): after starting, wait for health (services with a healthcheck) or running (the rest, reported `Healthy`); exit 0 when all are ready. Named services: only those and their dependencies are in the frame. On `unhealthy`: the frame **freezes as it is**, spinner included, then `container <name> is unhealthy` on stderr, exit 1 (act4-28). A one-off service that exits (plain `--wait` with `lumen-migrations` in the project): `container lumen-migrations exited (0)`, exit 1, about 5 s after the start when it was recreated (act4-43; act4-26 when nothing changed). Timeout: `application not healthy after <N>s`, exit 1 (act4-42). `Ctrl+C`: the frame stops, `^C`, exit 130, containers untouched (act4-41). TTY frames as act4-28 (`[+] up N/M`, green ✔, yellow spinner, blue times); plain lines as act4-27/31/42.
  - `config` resolving `API_TAG`; `config --images` (one image per line; Compose's order varies between runs, and the simulator uses a fixed one; act4-35/36).
  - Recreation when the resolved image changes (the hash includes it); a plain `up -d` recreates `lumen-migrations` when its resolved image changed (act4-33).
- **Daemon:** healthcheck results in `State.Health.Log` (last 5 entries: `Start`, `End`, `ExitCode`, `Output`; act4-29: `ExitCode` 22 and curl's progress meter), `FailingStreak`; the API's `/health` per image (200 `{"status":"ok"}`, or 503 `{"status":"error","database":"down"}` on B).
- **Apps (chapter):** the API and the worker by image: v1, A and C normal; B logs `ERROR [Database] connect ECONNREFUSED 127.0.0.1:3306` every 5 s, answers 500 on `/products` and `/checkout`, 503 on `/health`; the worker on B does not send emails (they wait in `queue:emails` and go out after the rollback).
- **Browser:** the store's catalog error state (_"No pudimos cargar los productos. Probá de nuevo en unos minutos."_) when `/api/products` answers 500.
- **World effects from the engine:** Lucía's `.env` edits (`API_TAG`: M5.1's start, M5.2's question 2, the challenge's tag); Nico's push of `d2f6b18` (end of M5.3); the Act 5 Wiki edits (W5–W8).
- **Map:** the `API_TAG` link (no value), health dots and the `--wait` hourglass (failed, cut), the version envelope (`API_TAG`: running vs what `up -d` would deploy), the transient override chip, dependency chips.
- **Engine, Act 5:** guard 7 in its Act 5 form and guard 8; "API deployed with `<tag>`" (API **and** worker) and "what Compose would deploy" as state conditions; gates that exclude commands run with a shell override or export in effect (M5.2); a mission branch triggered by state before its question (M5.1's early rollback, with a character's quoted evidence); state steps that replace questions (M5.1, M5.3); a question whose correct option is computed from the clone's `HEAD`; a challenge gate made of several state conditions (looked inside, saw a dependency's version); reactions on shell-session state (`export`).

---

## 8. Outline of the following acts _(post-MVP, one delivery per block)_

Acts 4 and 5 (the single "Deploy de la v2" of the first outline) are written in executable detail in sections 5 and 6. The outline's later acts were renumbered 6 to 8 when it was split (D116).

### Act 6 — "¿Dónde están los pedidos?"

- Someone ran `docker compose down -v` on staging and the data was lost.
- Writable layer vs volume vs bind mount.
- Backup and restore: `docker exec lumen-db mysqldump`.

### Act 7 — "El deploy que tiró prod"

- A new service configured with `localhost` instead of the service name. User networks and DNS.
- **Project and network name from the folder:** another project in a folder with the same name shares the implicit network. `down` fails with `network has active endpoints`, the deploy script aborts halfway and prod goes down.
- Fix: explicit network, deploy without `down` and rollback by tag.

### Act 8 — "No space left on device"

- `docker system df`: images, build cache, orphaned volumes and logs.
- Clean up **without deleting the rollback images**.
- Log rotation.

### Field notes (side tips, not missions)

- `docker-compose` (v1, with a hyphen) versus `docker compose` (v2, plugin): how to know what the server supports.
- `permission denied ... docker.sock`: the user is not in the `docker` group.
- `docker exec -u 0` to get in as root.
- `pull access denied` / `manifest unknown`: misspelled tag or missing `docker login`.
