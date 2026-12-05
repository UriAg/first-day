# Chapter 1 — Docker: "Primer día en Lumen"

> Chapter script. **Version 0.6 — iteration 5 (Act 1 executable detail, reviewed)** (see the [iteration log](iterations.md)).
> Follows the [chapter template](../../docs/content/chapter-template.md) and the [teaching principles](../../docs/content/teaching-principles.md).
> MVP = Acts 1 to 3. Acts 4 to 7 are sketched for the following deliveries.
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

- Network: `lumen_default`, created implicitly by Compose. Seeded for the Act 6 incident.
- Files: `/srv/lumen/compose.yaml` and `/srv/lumen/.env`.
- Local images: `lumen-api` and `lumen-web` with the tags `4f2a91c` (current) and `latest` (same ID), plus `9c1d2e0` (the previous version, not in use). Seeded for the Act 4 rollback and the Act 7 cleanup.
- API variables: `DB_HOST=db` (the **service** name), `REDIS_HOST=redis`.
- **How the variables arrive:** each service declares in `environment:` only the ones it uses, interpolated from `.env` (`PAYMENT_API_KEY: ${PAYMENT_API_KEY}` in `api`, `SMTP_PASSWORD: ${SMTP_PASSWORD}` in `worker`). So when a variable changes in `.env`, `docker compose up -d` recreates **only** the services that use it. This behavior is real and is the basis of Acts 2 and 4. If the services shared an `env_file`, all of them would be recreated; that is left as a note in the Manual.

#### World details for Act 1 (what the simulator shows)

Decided in iteration 3 so the simulator does not invent them. IDs, digests and exact byte sizes are implementation data: the code picks them, deterministic and consistent between commands.

- **Time.** The server and the notebook use the same time zone, UTC, so `ls -l`, `docker logs -t`, `inspect` and the panel clock agree. Act 1 starts on **Monday at 09:40**, in early December. The clock then advances with real time (1 simulated second = 1 real second).
- **Last deploy:** the previous Friday at 18:20, when `4f2a91c` was deployed with `docker compose up -d`. So `web`, `api` and `worker` show `Up 2 days`; `migrations` shows `Exited (0) 2 days ago`, a few seconds after starting. `redis` and `db` were not recreated by that deploy and show `Up 3 weeks`. `compose.yaml` has the deploy's date; `.env` is older.
- **Restart policies and healthchecks** (what `inspect` shows, consistent with the table): `unless-stopped` for `web`, `api`, `worker`, `redis` and `db`; `no` for `migrations`. Only `api` has a healthcheck: `curl -f http://localhost:3000/health`, interval 30s, timeout 5s, retries 3, so only `lumen-api` shows `(healthy)` in STATUS and has `State.Health`. `RestartCount` is 0 for every container.
- **Ports in `docker ps`:** `lumen-web` shows `0.0.0.0:80->80/tcp, [::]:80->80/tcp` (published on IPv4 and IPv6); `lumen-api` and `lumen-worker` show `3000/tcp` (declared by the image, not published); `lumen-redis` shows `6379/tcp` and `lumen-db` `3306/tcp, 33060/tcp`, as their official images declare.
- **Users and permissions.** On `prod-01`, `dev` is in the `docker` group, so `docker` works without `sudo` (and no `permission denied ... docker.sock`). On the notebook there is no Docker and no `command-not-found` package: any `docker …` prints `bash: docker: command not found` (the real interactive bash text). On `prod-01`, unknown shell commands keep the simulator's unprefixed format (`<command>: command not found`).
- **Images:** `lumen-api` and `lumen-web` were built on the CI the day of each deploy; `9c1d2e0` is about two weeks older. Sizes are plausible for each base: an API on Node about 200–250 MB, nginx with the front end about 50 MB, `redis:7.2` and `mysql:8.0` as on Docker Hub.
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
  - **M2.3:** the runbook says `docker restart` for a hung service. It is correct for that case, which is why it is tempting to use it for a configuration change.
  - **Act 3:** the section "Lo que todavía no tenemos" (no alerts) explains why customers are the ones reporting the problem.
- **MVP close:** Lucía asks to update the Wiki. The user picks with options what to fix (the version and the path) and the page is updated. It is a small narrative reward: you now know more than the documentation.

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
- **Teaching detail:** the Chat asks why it is `db` and not `localhost`. Options: "porque `localhost` sería el propio contenedor de la API" ✅ / "porque la base está en otro servidor" / "es lo mismo". This seeds Act 6.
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
- **Seeding:** question 3 raises the topic of rollback (Act 4) and cleanup (Act 7).

**Executable detail**

- **Chat:**
  1. _"Para cerrar la recorrida, armame un mini reporte. Tres preguntas, sin ayudita 😉"_
- **Questions:** sent one after another. Each is **gated on a relevant command run after the challenge trigger** (stated per question; default disabled text): it is recall of how to look, not of what was seen twenty minutes ago, so answering from memory is not enough. On a wrong option Lucía replies briefly, without the answer or the command, and Primer Día shows that question's conceptual hint (the only help level in the challenge; "Pedir ayuda" also shows it). A correct option gets _"Anotado."_ and the next question.

  **1.** _"¿Qué versión corre el worker y cuál es su restart policy?"_ — gate: a `docker inspect lumen-worker` (full or with `-f`), or `docker compose config` against project `lumen` (it prints the file already interpolated); both show the image and the policy together. `cat compose.yaml` alone does not open it, because its image tag may be a variable (the file's exact content is fixed with Act 4, see `${TAG:-latest}` in section 5) — hint: _"La versión sale de la imagen con la que se creó el contenedor; la política de reinicio, de su configuración."_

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

### M2.1 — "Reproducilo"

- **Chat (Support):** _"Ticket #1042: un cliente no puede pagar. Al confirmar la compra le sale un error."_
- **Goal:** reproduce the error and find it in the logs.
- **Expected path:** in the Browser, buy → "Error 500". Then `docker logs lumen-api --since 10m` (or `--tail 50 | grep -i error`) → `Error: PAYMENT_API_KEY is not defined at PaymentService.charge`.
- **Validation:** the user reproduced the error **and** answers in the Chat what the error is.
- **Map:** the web → api arrow turns red on checkout.
- **Manual:** _Searching logs:_ `--since`, combining with `grep`.

### M2.2 — "Confirmá la hipótesis"

- **Chat (Lucía):** _"¿La variable está o no está en el contenedor?"_
- **Goal:** check which variables the container really has.
- **Expected path:** `docker exec lumen-api printenv | grep PAYMENT` (empty) or `docker inspect -f '{{.Config.Env}}' lumen-api`.
- **Validation:** the user confirmed the variable is missing.
- **Manual:** _Environment variables are fixed when the container is created._

### M2.3 — "Hacé que la tome" _(branching mission)_

- **Chat (Lucía):** _"Uh, rotamos la key ayer. Ya la agregué al `.env`. Hacé que la API la tome."_
- **Goal:** the API container has the new variable.
- **New concepts:** restart vs recreate, Compose reconciliation.
- **Branch A, the intuitive path (the trap):** `docker restart lumen-api` (or `docker compose restart api`), which is also what the Wiki runbook suggests for a hung service → the logs and `printenv` **still lack the variable**.
  - If the user does not check and goes straight to testing the checkout, the Browser still shows the 500 error.
  - On checking, `cat /srv/lumen/.env` shows the variable _is_ in the file. So why is it not picked up?
  - **Map (key moment):** next to the `lumen-api` box an "envelope" appears with the container's frozen configuration, compared with the `.env` on disk. The difference is highlighted in red.
  - Conceptual hint: _"¿Cuándo recibe un contenedor sus variables?"_ (back to what was seen in M2.2).
  - Then the user continues through branch B.
- **Branch B, the correct path:** `cd /srv/lumen && docker compose up -d` → Compose detects the change and **recreates only `lumen-api`**. The rest stays `up-to-date`.
  - If they came straight to this branch, Lucía says: _"¡Bien! Mucha gente prueba primero con `restart`… ¿sabés por qué no hubiera funcionado?"_, with options. The Map plays the "frozen envelope" animation so they also see the trap.
- **Other valid paths:** `docker compose up -d api` or `docker compose up -d --force-recreate api`.
- **Dangerous path (feedback):** if the user tries `docker compose down`, Lucía stops it before it runs: _"¡Pará! `down` baja TODO, incluida la base. Con `up -d` alcanza."_ This seeds Act 6.
- **Validation (state):** the `lumen-api` container has an ID different from the original, has `PAYMENT_API_KEY` and is healthy.
- **Map:** the old box leaves and the new one comes in, with another ID. The other containers do not move.
- **Manual:** _Restart vs recreate._ `restart` stops and starts **the same container** again, with the configuration it was created with. _What `up -d` does underneath:_ it compares what is declared (`compose.yaml` + `.env`) with what runs and recreates only what changed. Why the ID is different.

### M2.4 — "Cerrá el ticket"

- **Chat (Support):** _"¿Podés confirmar que el cliente ya puede pagar?"_
- **Goal:** verify the fix from the end user's point of view, not only from the terminal.
- **Expected path:** make a purchase in the Browser → "Compra confirmada" → `docker logs lumen-api --tail 5` shows the processed payment → answer in the Chat.
- **Validation:** there is a successful purchase in the Browser after the fix.
- **Manual:** _Verify end to end:_ "the container is healthy" is not the same as "the feature works".

### Act 2 challenge — "La otra key" _(unguided)_

- **Chat (Lucía):** _"Ya que estás: también rotamos la contraseña del mail (`SMTP_PASSWORD`) en el `.env`. La usa el **worker**. Aplicala."_
- **Goal:** repeat the learning with another service, without command help.
- **Validation (state):** `lumen-worker` was recreated with the new `SMTP_PASSWORD`. Both `up -d` and `up -d worker` are valid: in both cases Compose recreates only the worker, because `api` does not use that variable.
- **If they use `restart`:** Lucía answers _"¿seguro que la tomó?"_, without giving the solution. It is the proof that the concept stuck.

**Act close:** Support closes ticket #1042. Lucía: _"Esa trampa nos pasó a todos."_
**Estimated length:** 15 minutes.

---

## 4. ACT 3 — "Una noche movida" _(MVP)_

> **Act objective:** diagnose a container restarting in a loop, understand OOM and intervene without fighting the restart policy. Also, run into taken ports.
> **Afterwards, the user knows:** how to interpret `Restarting` and code 137, use `stats`, `update --restart` and `run -p`, and understand `host:container`.

### M3.1 — "Algo está mal"

- **Chat (Lucía, 9:02):** _"Los clientes dicen que no les llegan los mails de compra desde anoche. Fijate."_
- **Goal:** spot the container with problems.
- **Expected path:** `docker ps` → `lumen-worker — Restarting (137) 4 seconds ago`.
- **Validation:** the user identifies the container and the exit code.
- **Map:** `lumen-worker` blinks between red and yellow; a restart counter appears (`inspect -f '{{.RestartCount}}'`).
- **Manual:** _What does `Restarting` mean?_ The restart policy brings it back every time it dies.

### M3.2 — "¿Quién lo mata?"

- **Goal:** discover the cause: the container runs out of memory.
- **Expected path:** `docker logs lumen-worker --tail 30` → **a repeating pattern** shows: `Worker started` → `Processing invoice batch (5000 items)...` → (cut) → `Worker started` → …. The logs gather every run of the same container, and each one is cut off abruptly, with no error. The user gets suspicious and runs `docker inspect -f '{{.State.OOMKilled}}' lumen-worker` → `true`. Then `docker stats --no-stream` shows memory use against the 256 MB limit.
- **Validation:** the user answers the cause: out of memory (OOM).
- **Trap:** _"there is no error in the logs"_ is the clue. A process the kernel kills has no time to log.
- **Map:** a memory bar inside the worker box fills up to the limit and the box "explodes".
- **Manual:** _Code 137 = 128 + 9 (SIGKILL)._ _Memory limits and the OOM killer._ Why, when the kernel kills a process, nothing is left in the logs.
- **Technical note (reference stack, block R):** with only `mem_limit`, Docker also allows as much swap again (`MemorySwap` = 2 × `Memory`), and the kernel kills the process only when memory plus swap runs out. prod-01 has **no swap**, as is usual on cloud servers, so in the world the 256 MB limit is the real ceiling and `stats` shows usage against it. On a host with swap the kill comes later and the container first slows down. The Manual entry says so in one sentence, so the user is not surprised on their own machine.

### M3.3 — "Pará el loop"

- **Chat (Lucía):** _"Antes de tocar nada, cortá el loop. Cada reinicio agarra un batch y lo deja a medias."_
- **Goal:** stop the restart policy so you can intervene.
- **Expected path:** `docker update --restart=no lumen-worker` → the container stays in `Exited (137)`.
- **Alternative path:** `docker stop lumen-worker` is also valid, and the Manual explains the difference.
- **Validation:** the worker no longer restarts.
- **Manual:** _`docker update`_ changes part of a container's configuration without recreating it: resources and restart policy, **not** variables or ports. It connects with the Act 2 trap.

### M3.4 — "Arreglalo de verdad"

- **Chat (Lucía):** _"Ya subí el límite a 512 MB en el `compose.yaml` del server. Aplicalo. El batch de 5000 facturas en memoria es el problema de fondo; le abro un ticket al equipo, pero hoy necesitamos que salgan los mails."_
- **Goal:** apply the new configuration and recover the service.
- **Expected path:** `cat compose.yaml` (see `mem_limit: 512m`) → `docker compose up -d worker` (Compose takes the **service** name; `lumen-worker` would fail with `no such service`). When recreated, the container gets back the original restart policy from the YAML.
- **Validation:** the worker is running, no longer restarts, its memory is below the limit and the queue goes down: `docker exec lumen-redis redis-cli llen queue:emails` returns a decreasing number.
- **Map:** the memory bar stays stable and an email queue appears in Redis, emptying.
- **Manual:** _Why recreating also "undid" the `update --restart=no`:_ the source of truth is `compose.yaml`. _Patch vs root cause:_ raising the memory buys time, but does not fix a consumption that grows with the batch size.

### M3.5 — "Página de mantenimiento"

- **Chat (Lucía):** _"Para la próxima, quiero tener a mano una página de estado. Levantá un nginx de prueba con `docker run` y publicalo en el 80."_
- **Goal:** run a standalone container and understand port publishing.
- **Intuitive path:** `docker run -d --name status -p 80:80 nginx` → first `Unable to find image 'nginx:latest' locally` and the download (an implicit `pull`), and then **`Bind for 0.0.0.0:80 failed: port is already allocated`**.
- **What they have to discover:** `docker ps` shows that `lumen-web` already uses host port 80. The solution is to use another host port: `-p 8080:80`.
- **Detail:** the `status` container was _created_ even though it failed. The user has to delete it (`docker rm status`) or use another name.
- **Validation:** `status` runs with `8080:80` and the Browser shows the page at `prod-01:8080`.
- **Close:** Lucía asks them to delete it (`docker rm -f status`). It is good practice not to leave junk in prod.
- **Map:** the host is drawn with its "sockets" (ports), showing 80 taken and 8080 free.
- **Manual:** _`-p host:container`:_ the port on the left belongs to the server and the one on the right to the container. Why two containers can listen on their own port 80 but cannot share the host's port 80.

### Act 3 challenge — "Chequeo de salud" _(unguided)_

- **Chat (Lucía):** _"Antes de cerrar, confirmame que todo quedó sano."_ Three questions with options:
  1. _"¿Hay algún contenedor reiniciándose o unhealthy?"_ (`ps`)
  2. _"¿Qué contenedor usa más memoria ahora?"_ (`stats --no-stream`)
  3. _"¿Cuántas veces se reinició el worker desde que lo recreaste?"_ → 0 (`inspect -f '{{.RestartCount}}'`; the counter went back to zero because it is a new container)
- **Validation:** all three answers are correct.

**Estimated length:** 20 to 25 minutes.

**Act and MVP close:** Lucía: _"Primera semana superada."_ A **bounded playground** unlocks: the same `prod-01`, without missions, with the Map and the Manual available.

---

## 5. Outline of the following acts _(post-MVP, one delivery per block)_

### Act 4 — "Deploy de la v2"

- Build with tag = commit SHA, and why `latest` works for rollback only if nobody overwrites it.
- Layers and cache: the build that "worked" until it was built from scratch (new incompatible dependency). Lockfile and `npm ci`.
- **Leaked secret:** a `COPY . .` put the `.env` into the image. Discovered with `docker history` or by exploring the layers. Solution: `.dockerignore` and multi-stage.
- Deploy with `up -d --wait`: v2 ends up `unhealthy` → rollback with `TAG=<previous sha> docker compose up -d`.
- `env_file` (app variables) versus `--env-file` (variables to interpolate the YAML, `${TAG:-latest}`).

### Act 5 — "¿Dónde están los pedidos?"

- Someone ran `docker compose down -v` on staging and the data was lost.
- Writable layer vs volume vs bind mount.
- Backup and restore: `docker exec lumen-db mysqldump`.

### Act 6 — "El deploy que tiró prod"

- A new service configured with `localhost` instead of the service name. User networks and DNS.
- **Project and network name from the folder:** another project in a folder with the same name shares the implicit network. `down` fails with `network has active endpoints`, the deploy script aborts halfway and prod goes down.
- Fix: explicit network, deploy without `down` and rollback by tag.

### Act 7 — "No space left on device"

- `docker system df`: images, build cache, orphaned volumes and logs.
- Clean up **without deleting the rollback images**.
- Log rotation.

### Field notes (side tips, not missions)

- `docker-compose` (v1, with a hyphen) versus `docker compose` (v2, plugin): how to know what the server supports.
- `permission denied ... docker.sock`: the user is not in the `docker` group.
- `docker exec -u 0` to get in as root.
- `pull access denied` / `manifest unknown`: misspelled tag or missing `docker login`.

---

## 6. Mission card

This chapter uses the mission card and the act structure from the [chapter template](../../docs/content/chapter-template.md).

---

## 7. Commands the MVP must support (Acts 1 to 3)

- **docker:** `ps` (`-a`, `--format`, `--filter`), `images`, `inspect` (`-f`/`--format`, `json`), `logs` (`--tail`, `--since`, `-f`), `exec` (`-it`, `-u`; inside: `sh`, `printenv [VAR]`, `env`, `curl`, `ls`, `cat`, `grep`, `redis-cli llen`), `restart`, `stop`, `start`, `rm` (`-f`), `run` (`-d`, `--name`, `-p`), `stats --no-stream`, `update --restart`
- **docker aliases (decided in iteration 5):** `container ls|ps|list` = `ps`; `image ls|list` = `images`; `container inspect|logs|exec|restart|stop|start|rm` = the short form. A container is accepted by name, full ID or unique ID prefix.
- **docker compose:** `ps` (`-a`), `ls` (output `NAME                STATUS              CONFIG FILES` / `lumen               running(5)          /srv/lumen/compose.yaml`), `up -d [service]` (`--force-recreate`), `logs [service]` (`-f`), `exec <service>`, `config`, `down` (with the script's warning). Global options `-p <project>`, `-f <file>` and `--project-directory <dir>`. Without them, Compose looks for `compose.yaml` in the current directory and its parents; if none is found: `no configuration file provided: not found`.
- **Shell:** `cd`, `ls`, `cat`, `grep` (with pipe), `clear`, `help`, `history`. On `prod-01`, an unknown command prints `<command>: command not found`.
- **Notebook (decided in iteration 4):** `ssh prod-01` (interactive) and `ssh prod-01 <command>` (one-shot); `exit`, `logout` and `Ctrl+D` to close the session. `docker` does not exist on the notebook: `bash: docker: command not found`. One-shot commands that never finish (`ssh prod-01 docker logs -f …`) are not supported: the Terminal prints `simulador: para seguir logs en vivo, conectate primero con ssh prod-01: no se ejecutó.` (simplification, see M1.5).
- **Terminal:** `Ctrl+C` to stop `logs -f`; history with arrows; basic autocompletion (nice to have, not required)
- **Implicit behaviors:** `run` does a `pull` if the image does not exist; a `run` that fails to publish the port leaves the container in the `Created` state
- **Engine, Act 1:** the read-only guard (the list of mutating commands is in "Act 1 conventions"; the command does not run and the Terminal prints only `simulador: en el Acto 1 este comando está deshabilitado: no se ejecutó.`) and the per-mission question gates are engine behavior, not simulator behavior: the simulator stays honest and would run the command
