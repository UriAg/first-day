# Chapter 1 — Docker: "Primer día en Lumen"

> Chapter script. **Version 0.12 — iteration 11 (Act 6: one thing at a time)** (see the [iteration log](iterations.md)).
> Follows the [chapter template](../../docs/content/chapter-template.md) and the [teaching principles](../../docs/content/teaching-principles.md).
> MVP = Acts 1 to 3. Acts 4 and 5 are written in executable detail in sections 5 and 6, Acts 6, 7 and 8 in sections 9, 10 and 11, and Act 9 in section 12 (after the command list, section 7, and the field notes, section 8, so the numbers the code cites do not move).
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

### Act previews

What the catalog shows for each act when the user picks where to start (one act at a time): a short preview, what it is about and the commands it uses. Outside the story, in Spanish.

- **Prologue and Act 1:** _"Tu primer día en Lumen. Entrás al servidor de producción y, sin tocar nada, armás el mapa de lo que corre: qué contenedores hay, de qué imagen sale cada uno y cómo se cuidan solos."_ Topics: _Qué es un contenedor y cómo leer su estado_, _Imagen y contenedor: no son lo mismo_, _Healthchecks y políticas de reinicio_, _Compose: servicios y contenedores_. Commands: `ssh`, `docker ps`, `docker logs`, `docker inspect`, `docker exec`, `docker images`.
- **Act 2:** _"Los clientes no pueden pagar. Reproducís el error, seguís la pista en los logs hasta la configuración, y aprendés por qué reiniciar un contenedor no alcanza para que tome un cambio."_ Topics: _Buscar en los logs_, _De dónde saca un contenedor sus variables_, _Reiniciar no es recrear_, _Verificar de punta a punta_. Commands: `docker logs --since`, `docker exec … env`, `docker compose config`, `docker compose up -d`.
- **Act 3:** _"Los mails no salen y el worker se reinicia en loop. Averiguás quién lo mata, lo frenás y separás el parche de la causa de fondo."_ Topics: _Loops de reinicio_, _Exit 137: el contenedor que mata la memoria_, _Límites de memoria_, _Parche o causa de fondo_. Commands: `docker inspect -f`, `docker stats`, `docker update`, `docker run`, `mem_limit`.
- **Act 4:** _"Sale la v2 de la API. Construís su imagen con el commit en el tag, la abrís capa por capa y encontrás algo que nunca tuvo que estar adentro."_ Topics: _Construir una imagen_, _Tags con el commit, y por qué latest no es una versión_, _Capas_, _Secretos filtrados y .dockerignore_. Commands: `git pull`, `docker build -t`, `docker history`, `docker run --rm`.
- **Act 5:** _"La v2 va a producción. Deployás esperando a que quede sana, volvés atrás cuando no, y rastreás por qué una build que andaba dejó de andar."_ Topics: _Deploy que espera al healthcheck_, _Volver atrás por tag_, _Variables del .env en el compose_, _La caché de build y el lockfile_. Commands: `docker compose up -d --wait`, `API_TAG=… docker compose up`, `docker compose config --images`, `npm ls`.
- **Act 6:** _"En staging desaparecieron los pedidos de prueba. Encontrás dónde viven los datos de un contenedor, qué comando se los llevó, y armás un backup que de verdad se pueda restaurar."_ Topics: _Volúmenes: dónde viven los datos_, _Qué los borra y qué no_, _Backups con mysqldump_, _Probar que el backup vuelve_. Commands: `docker volume ls`, `docker volume inspect`, `docker compose down`, `mysqldump`.
- **Act 7:** _"La tienda está caída y Lucía no está. Primero la levantás; después descubrís cómo un proyecto ajeno terminó enchufado a la red de producción."_ Topics: _down y up: qué baja y qué vuelve_, _Redes y nombres entre contenedores_, _El nombre de proyecto de Compose_. Commands: `docker compose ps`, `docker network inspect`, `docker compose ls`, `docker inspect`.
- **Act 8:** _"Se llenó el disco de prod-01 y el build falla. Medís qué ocupa lugar, ponés rotación a los logs y limpiás sin borrar las imágenes que necesitás para volver atrás."_ Topics: _Qué ocupa el disco en Docker_, _Rotación de logs_, _Limpiar sin romper el rollback_. Commands: `df -h`, `docker system df`, `docker image prune`, `docker builder prune`.
- **Act 9:** _"Un contenedor sin límite de memoria se comió el servidor y el kernel mató a otro. Leés el log del kernel, medís la memoria en el tiempo y le ponés techo a cada servicio."_ Topics: _Un contenedor sin límite_, _El log del kernel_, _Cuando se queda sin memoria el servidor_, _Techos en caliente y en el compose_. Commands: `free -h`, `docker stats`, `journalctl -k`, `docker update --memory`, `mem_limit`.

### Lumen's system (initial state)

Started with Docker Compose from `/srv/lumen` (project `lumen`). Services have an explicit `container_name`, a common practice on real servers that also simplifies the names:

| Service      | Container          | Image               | What it does                                           | Ports           | Notes                                                                         |
| ------------ | ------------------ | ------------------- | ------------------------------------------------------ | --------------- | ----------------------------------------------------------------------------- |
| `web`        | `lumen-web`        | `lumen-web:4f2a91c` | nginx serving the front end (Vue) and proxying the API | `80:80`         | `restart: unless-stopped`; no healthcheck                                     |
| `api`        | `lumen-api`        | `lumen-api:4f2a91c` | Backend (NestJS)                                       | internal `3000` | `restart: unless-stopped`; healthcheck `/health` (the only one)               |
| `worker`     | `lumen-worker`     | `lumen-api:4f2a91c` | Processes queues: emails and invoices                  | —               | `restart: unless-stopped`; no healthcheck; `mem_limit: 256m`                  |
| `redis`      | `lumen-redis`      | `redis:7.2`         | Queues                                                 | —               | `restart: unless-stopped`; no healthcheck; anonymous volume at `/data` (D134) |
| `db`         | `lumen-db`         | `mysql:8.0`         | Database                                               | —               | `restart: unless-stopped`; no healthcheck; volume `lumen_dbdata`              |
| `migrations` | `lumen-migrations` | `lumen-api:4f2a91c` | Runs migrations and exits                              | —               | `restart: "no"`; no healthcheck; `Exited (0)`: normal                         |

- Network: `lumen_default`, created implicitly by Compose. Seeded for the Act 7 incident. From Act 7's challenge on, prod's network is `lumen` (named in the file, D211).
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
- **Logs** (`docker logs` shows only what the process wrote since its container started, and only up to now: a start whose lines come over seconds, like MySQL's init, shows them as their time comes, in `docker logs`, `-f`, `docker run` attached and Compose alike):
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
- **Validation:** read Lucía's messages (which send the user to the Wiki), opened each app, ran `help` and connected to `prod-01` with `ssh`. Made concrete in the checklist below.

#### Prologue — executable detail

**Timeline after logging in**

1. **+1 s:** a Primer Día notification (outside the story, Primer Día's visual style): _"Primeros pasos: cuatro cositas para conocer tu escritorio. Las tenés en Primer Día."_ Clicking it opens Primer Día on the checklist. The Primer Día panel icon shows the progress (`0/5`).
2. **+4 s:** Lucía's first message (above), with notification and unread badge.
3. **On opening Charla:** _escribiendo…_ and the two messages about `ssh prod-01` and the Wiki link.

Pacing rule for every Lucía line in the chapter: _escribiendo…_ lasts about 1 s plus 30 ms per character, capped at 3 s; the lines of one block arrive one after another.

**"Primeros pasos" checklist** (Primer Día, outside the story; any order; clicking an item makes the matching panel icon pulse for 3 s, which is the whole "tour"):

| #   | Item (Spanish, as shown)                                        | Done when                                                                                     |
| --- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1   | _"Leé los mensajes de Lucía en Charla"_                         | Charla was opened and Lucía's three Prologue messages were delivered                          |
| 2   | _"Abrí la Terminal y escribí `help`"_                           | `help` ran in any Terminal (notebook or server)                                               |
| 3   | _"Conectate al servidor con `ssh prod-01`"_                     | An SSH connection to `prod-01` succeeded (interactive, or a one-shot `ssh prod-01 <command>`) |
| 4   | _"Abrí el Manual: ahí está «¿Qué es Docker y para qué sirve?»"_ | The Manual tab of Primer Día was opened (reading the entry is optional)                       |

There is no checklist item for the Wiki (Uri, 2026-12-07): Lucía already sends the user there, and reading her messages is item 1; the link opens the Browser. Opening Primer Día is covered by item 4. When all four are ticked, Primer Día shows _"¡Listo! Ya conocés tu escritorio."_ and the checklist gives way to the act progress.

**Completion and lead into M1.1**

- **+2 s after the fourth tick**, Lucía: _"¿Cómo vas? ¿Pudiste entrar a prod-01?"_ with a single quick reply: **"Sí, ya entré"**. It is not a question to validate: it lets the user decide when Act 1 starts, as in a real chat.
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

- **Guide texts** (Primer Día, Misión tab): the checklist mission reads _"Conocé tu escritorio: cuatro cositas, en el orden que quieras."_; the wait for the quick reply reads _"Contale a Lucía cuando estés listo para arrancar."_

### Characters and "apps" of the simulated OS

The user works on **the notebook Lumen gave them**: a Linux desktop with windows, panel and menu. See the [technical design](../../docs/architecture/technical-design.md#4-interface-srcdesktop-srcvisualizations).

| App                                  | Function                                                                                                                                                                                                                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Charla**                           | The company chat. Lucía and the team assign missions and answer. It is the narrative thread.                                                                                                                                                                         |
| **Terminal**                         | A shell on the notebook, from which `ssh prod-01` connects to the server: `docker`, `docker compose` and a minimal shell (`cd`, `ls`, `cat`, `grep`, `clear`). Several can be open at once (`Ctrl+Alt+T`, or `Alt+T` where the operating system takes `Ctrl+Alt+T`). |
| **Navegador**                        | Lumen's store, to reproduce errors and verify fixes, and the internal **Wiki** (the team's onboarding) in the bookmarks.                                                                                                                                             |
| **Primer Día** _(outside the story)_ | The **Map** (the live diagram of the system) and the **Manual** (the _why_ of each concept, unlocked as it appears).                                                                                                                                                 |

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
- **Gated questions.** A question's **options appear only once the gate is met** (stated per mission). **One question at a time** (Uri, 2026-12-07): the trigger states the task without asking it, and the **first question of a mission is sent when its gate opens**, once the user found the evidence (M1.1, M1.2, M1.3, M1.4, M1.6; M2.1, M2.2; M3.1, M3.2). Later questions are sent right after the previous answer. Until then, the reply area of Charla shows the disabled text _"Vas a poder responder cuando lo hayas mirado en el servidor."_ A mission may set its own text (field "Disabled text"); otherwise this default applies. If the gate was already met earlier in the act (for example, the user ran `docker ps -a` during M1.1), the options appear at once, unless the gate says "after the trigger".
- **Answering.** Options are buttons. A wrong option gets Lucía's reply (it teaches, it never mocks) and stays visible marked as tried; the user can pick another one at any time. The correct option gets the closing reply and completes the question.
- **Hints.** "Pedir ayuda" lives in Primer Día (outside the story, per the [technical design](../../docs/architecture/technical-design.md)), so hints are written in the course's voice, not Lucía's. Each press reveals the next level: conceptual → command → explained solution. They never trigger on their own.
- **Manual unlocks.** A mission's entries unlock **when the mission closes**, with a badge on Primer Día (_"Nueva entrada en el Manual"_). Exceptions: `what-is-docker` (from the start) and `ssh-notebook-vs-server` (on the first connection). Clicking the notice opens Primer Día **on the Manual's index**, whatever tab or entry was open (Uri, 2026-12-10). An entry stays marked as new (red dot) until it is opened, **across acts**; jumping to an act from the catalog marks the earlier acts' entries as read.
- **Act-wide reaction: Docker on the notebook.** Any `docker …` on `lumen-nb` gets the Prologue nudge (_"Ojo, esa terminal está en tu notebook 🙂 Docker está en prod-01: entrá primero con `ssh prod-01`."_). At most once per mission, so a user who opens a second Terminal in M1.5 or leaves the server with one `exit` too many gets it again.
- **Act-wide guard: Act 1 is read-only.** Any command that changes containers, images, networks or volumes, in its short or its long form (`docker restart` and `docker container restart`, `docker rmi` and `docker image rm`…), **does not run** in Act 1:
  - **docker:** `restart`, `stop`, `start`, `kill`, `pause`, `unpause`, `rm`, `rename`, `run`, `create`, `update`, `exec -d`, `rmi`/`image rm`, `pull`, `tag`, any `prune` (`image`, `container`, `system`, `volume`, `network`), `volume rm`, `network rm`, `network connect`, `network disconnect`.
  - **docker compose:** `up`, `restart`, `stop`, `start`, `down`, `rm`, `kill`, `pause`, `create`, `pull`, `run`. Global options (`-p`, `-f`, `--project-directory`) are skipped when finding the subcommand, so `docker compose -p lumen restart` is caught too.
  - **What the user sees:** the Terminal prints a single line, outside the story, and nothing else: `simulador: en el Acto 1 este comando está deshabilitado: no se ejecutó.` Lucía's message goes to Charla: _"¡Epa! Hoy es de reconocimiento: mirá todo lo que quieras, pero no toques nada todavía. Regla de oro número 1 de la wiki 😉"_. For `docker compose down` she adds: _"Y ese en particular, nunca en prod sin avisar: baja todo, incluida la base."_ Commands inside containers (`docker exec`, except `-d`) are read-only in the simulator, so they are allowed.
- **No time-of-day references.** The clock runs in real time from 09:40, so Act 1 ends around 10:05. Lucía's lines never say "del día" or "antes de irte".

### M1.1 — "¿Qué hay corriendo?"

- **Chat (Lucía):** _"¡Bien! Primera tarea, tranqui. Para arrancar, fijate qué hay corriendo en prod-01."_ (The welcome and the access were already given in the Prologue, so the trigger does not repeat them.)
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
  2. _"Para arrancar, fijate qué hay corriendo en prod-01."_
- **Question** _"¿Cuántos contenedores hay corriendo?"_ — offered after any successful `docker ps` (any flags) or `docker compose ps`. The option **6** is offered only once a listing showed the stopped containers too (`ps -a`, `compose ps -a`): a wrong answer that comes from data appears once the user has seen that data (teaching principle 12).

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

- **Chat:** _"Perfecto. Ahora fijate si hay algo que no esté corriendo. A veces lo que no está corriendo dice más."_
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
  1. _"Perfecto. Ahora fijate si hay algo que no esté corriendo."_
  2. _"A veces lo que no está corriendo dice más."_
- **Question** _"¿Está roto `lumen-migrations`?"_ — sent once `lumen-migrations` has been seen, and its options offered at the same time: any listing that shows stopped containers (`docker ps -a`, `docker ps --filter status=exited`, `docker compose ps -a`) or any `docker inspect lumen-migrations`. The question names the container, so it is only sent once the user can know it exists.

  | Option                                                   | Lucía's reply                                                                                                                                                                                                                   |
  | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **No: terminó con código 0, hizo su trabajo y salió** ✅ | _"Exacto. `migrations` corre en cada deploy, actualiza el esquema de la base y termina. `Exited` solo dice que el proceso terminó; el número dice cómo: 0 es que terminó bien. Si dijera `Exited (1)`, ahí sí me preocuparía."_ |
  | Sí: está `Exited`, se cayó                               | _"`Exited` no quiere decir error: quiere decir que el proceso terminó. Lo importante es el número entre paréntesis, el código de salida. ¿Cuál tiene?"_                                                                         |
  | Sí: tendría que estar `Up` como los demás                | _"No todos los contenedores son para quedarse corriendo. En la wiki, la tabla de servicios dice qué hace `migrations`: ¿se queda corriendo, o hace algo y termina? Y fijate qué número tiene al lado del `Exited`."_            |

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
- **Validation:** the user answers `4f2a91c`. The options include `9c1d2e0` (what the Wiki says) and, once `docker images` showed it, `latest` as distractors. `docker images` is not required (Uri, 2026-12-07: the IMAGE column of `docker ps` is the everyday way to see it); Lucía's ✅ reply names `docker images` as where the downloaded tags are, and compares them only for a user who listed them.
- **Trap:** `docker images` shows three `lumen-api` tags (`4f2a91c`, `latest` and `9c1d2e0`). With that alone you cannot tell which one runs: `images` shows **what is there** and `ps`, **what runs**. Also, the Wiki says `9c1d2e0`, which is outdated: if the user answers that, Lucía replies _"Eso dice la wiki… ¿y el servidor qué dice?"_. Manual: _documentation guides you; the system is the source of truth._
- **Teaching detail:** `lumen-api`, `lumen-worker` and `lumen-migrations` use **the same image**. One image, many containers.
- **Map:** the image layer appears. There are image → container arrows, and `latest` and `4f2a91c` point to the same image ID.
- **Manual:** _Image vs container_ (mold and part). _Where does a tag come from?_ It is a label someone set when building: here, the commit SHA. Covered in depth in Act 4.

**Executable detail**

- **Chat:**
  1. _"Otra: fijate qué versión de la API tenemos en prod."_
- **Question** _"¿Qué versión de la API está corriendo?"_ — offered after any command run at any point in the act whose output showed the API's image: a `docker ps` with the IMAGE column (any flags, unless `--format` leaves it out), `docker compose ps`, `docker images`, or a `docker inspect` of a container that uses it (`lumen-api`, `lumen-worker` or `lumen-migrations`). The user who already saw the IMAGE column in M1.1 has really looked at the system; asking for the command again would be busywork.

  | Option           | Lucía's reply                                                                                                                                                                                                                                                                                                                |
  | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`4f2a91c`** ✅ | _"¡Ahí está! Y fijate dos cosas: `docker images` muestra tres tags de `lumen-api`, pero `images` es lo que hay descargado y `ps` es lo que corre. Y la wiki dice `9c1d2e0`… está vieja 😅 Manda el servidor."_ then _"Otra cosa: `worker` y `migrations` usan la misma imagen que la API. Una imagen, varios contenedores."_ |
  | `9c1d2e0`        | _"Eso dice la wiki… ¿y el servidor qué dice?"_ then _"Ojo que `docker images` te muestra lo que está descargado, no lo que está corriendo."_                                                                                                                                                                                 |
  | `latest`         | _"`latest` es una etiqueta más: hoy apunta a la misma imagen que otra, pero mañana puede apuntar a cualquier cosa. Fijate con qué tag se creó el contenedor de la API."_                                                                                                                                                     |

- **Hints:**
  1. _"Cada contenedor se crea a partir de una imagen, y la imagen tiene un nombre y una etiqueta (tag). ¿De qué imagen salió el contenedor de la API?"_
  2. _"Mirá la columna IMAGE de `docker ps`. Si querés ver todas las imágenes del servidor, `docker images` (ojo: hay más de las que se usan)."_
  3. _"`docker ps` muestra `lumen-api` con IMAGE `lumen-api:4f2a91c`: esa es la versión que corre. `docker images` muestra además `latest`, con el mismo ID (es la misma imagen con otra etiqueta), y `9c1d2e0`, una imagen anterior que no usa ningún contenedor. La wiki dice `9c1d2e0` porque está desactualizada. La respuesta es `4f2a91c`."_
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
  1. _"Ahora una de fondo: quiero saber si la API se levanta sola si se cae, y si está sana."_
  2. _"Docker guarda la ficha completa de cada contenedor; ahí está todo."_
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

### M1.5 — "Fijate los logs"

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
  1. _"Ahora fijate los logs."_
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

- **Chat:** _"Ahora quiero saber con qué base de datos habla la API. Fijate desde adentro."_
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
  1. _"Ahora quiero saber con qué base de datos habla la API."_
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
  2. _"La ruta del proyecto en la wiki es un TODO, ya sé 😅 Encontrá en qué carpeta del server vive el proyecto. Ahí vas a encontrar el archivo que describe todo el sistema: mostrá su contenido en la terminal y mirá el estado del proyecto desde esa carpeta."_ (Uri, 2026-12-07: the line names what to do, "show a file's content in the terminal", so a user who does not know `cat` can ask the right question to their AI. The terminal has no editors: `nano`, `vi` and `vim` answer that there are none and that a file is read by showing its content; see "Who edits `.env`" in Act 2.)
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
> **¿Por qué no te pidió contraseña?** Porque entrás con una **clave**. Tenés un par: la privada (`~/.ssh/id_ed25519`), que nunca sale de tu notebook, y la pública, que Infra cargó en el servidor. Al conectarte, el servidor te pide una prueba que solo puede dar quien tiene la privada. Es más seguro que una contraseña y es lo habitual en servidores.
>
> **¿Por qué alcanza con `ssh prod-01`?** Porque `~/.ssh/config` define ese alias: a qué dirección conectarse (`prod-01.lumen.example`), con qué usuario y con qué clave. Sin ese archivo tendrías que escribir `ssh dev@prod-01.lumen.example` (y, si la clave no estuviera en el lugar por defecto, `-i` con su ruta).
>
> **La huella del servidor.** La primera vez que te conectás a un servidor, `ssh` te muestra la huella (_fingerprint_) de su clave y te pregunta si confiás. Si aceptás, la guarda en `~/.ssh/known_hosts`, y en cada conexión siguiente la compara: si cambió, te frena con un aviso grande, porque podría ser otra máquina haciéndose pasar por el servidor. En esta notebook Infra ya dejó cargada la de `prod-01`, por eso no te preguntó nada.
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
> ```
> imagen  lumen-api:4f2a91c        el molde: no corre, no cambia
>    │
>    ├──▶ contenedor lumen-api         atiende la tienda       Up
>    ├──▶ contenedor lumen-worker      manda los mails         Up
>    └──▶ contenedor lumen-migrations  actualiza la base       Exited (0)
> ```
>
> **Un ejemplo de afuera de Lumen.** Un equipo mantiene tres copias del mismo sistema, una por país. Las tres necesitan, para arrancar, unas dependencias viejas que ya no se consiguen para instalar. En vez de pelearlas tres veces, arman **una imagen** con esas dependencias y las tres apps la usan de base en su `Dockerfile` (`FROM`). Cada app es su propia imagen, construida arriba de la común, y de cada una salen sus contenedores:
>
> ```
>                 imagen base (las dependencias viejas)
>                 /               |               >      imagen app-país-1   imagen app-país-2   imagen app-país-3
>              │                   │                   │
>         contenedores        contenedores        contenedores
> ```
>
> La imagen se arma una vez y se reusa; los contenedores van y vienen.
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
> **Varios tags pueden apuntar a la misma imagen.** Hoy `lumen-api:latest` y `lumen-api:4f2a91c` tienen el mismo ID: son la misma imagen con dos nombres.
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
- **Who edits `.env`.** The simulated shell has no editor and no redirections (`sed` and `tee` answer `simulador: <cmd> existe en un servidor real, pero no está disponible en esta terminal simulada`; the editors `nano`, `vim` and `vi` answer `simulador: <cmd> es un editor de texto: existe en un servidor real, pero esta terminal simulada no tiene editores. Para ver qué tiene un archivo, mostrá su contenido en la terminal (help lista los comandos que podés usar)`; `>`/`>>` answer the redirection message). So **Lucía edits it** and says so. It is also realistic: she holds the provider accounts. The user only has to make the containers take the change. Act-wide reaction below if the user tries an editor on `.env`.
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

#### Restart and recreation on the Map

"A container's configuration is fixed when it is created" is explained by the Manual (`restart-vs-recreate`), not drawn on the Map. **No comparison card** on the Map (Uri, 2026-12-10: "es explicación que debería vivir en el Manual"; the earlier "frozen envelope" card, with its ghost, captions and Primer Día strip, is gone in every act). The Map keeps what the user can see happen:

- **Restart in place: the box only pulses** with the label _"Reiniciado: mismo ID"_.
- **Recreation:** the old box fades out and a new box comes in at the same place with the new short ID. The other boxes do not move; those that `up -d` reported as `Running` get no animation. If `lumen-migrations` was started, its box turns `Up` for a moment and goes back to gray `Exited (0)`.
- **The API's red badge** _"PAYMENT_API_KEY (vacía)"_ while the running container's key is empty (after M2.2), gone with the new container.
- **The `.env` file on the Map.** Revealed when M2.2 closes: a file node _"/srv/lumen/.env"_ under `lumen-api`, at the bottom of the project frame (between images and containers there is no room), with a dashed edge up to `lumen-api` labeled `PAYMENT_API_KEY`. When Lucía edits the file, the node pulses with _"editado recién"_. The edge to `lumen-worker` (`SMTP_PASSWORD`) appears only when the worker is recreated in the challenge, so the Map does not answer the challenge's "who uses it".

#### Act 2 conventions (engine)

Act 1's conventions apply unless stated here: **where a command counts** (including aliases, IDs and the Compose forms), **gated questions** and their default disabled text, **answering**, **hints** (course voice), **Manual unlocks** on mission close, the **Docker on the notebook** reaction and **no time-of-day references** (the clock runs from 09:20; relative references to yesterday, like _"ayer a la tarde"_ or _"anoche"_, are fine).

- **Two people in Charla.** Act 2 introduces **Caro, from Support** (_"Caro · Soporte"_), who writes in the **«Tickets»** channel (D196), which appears when her first message arrives (notification and unread badge, as Lucía's first message). A message notifies unless its own conversation is the one in front: Caro writing while the user reads Lucía's chat notifies (_"Caro · Tickets"_), and the notification opens «Tickets». A conversation on screen is read: Charla focused, or beside the Terminal and not mostly covered; a message landing in the conversation it shows leaves no unread count (Uri's feedback, 2026-12-13). Opening Charla shows the conversation of whoever wrote last, if it has unread messages. A question's options appear in the conversation of whoever asked it. Caro does not speak Docker: her lines never use commands.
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
- **The store is down:** `lumen-web` or `lumen-api` has not been running for 30 consecutive seconds (a recreation takes about 4 s, so it never fires on a normal `up -d`). Caro, in «Tickets»: _"¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬"_. Once per mission. It does not say what to do: the consequence emerges from the state.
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
  1. Lucía: _"¡Buen día! Caro, de Soporte, va a dejar un ticket en «Tickets»: es para vos."_ (Caro's lines are in «Tickets», D196.)
  2. Caro (in «Tickets», which appears with notification and unread badge, about 3 s later): _"¡Hola! Soy Caro, de Soporte 👋"_
  3. Caro: _"Ticket #1042: un cliente no puede pagar. Elige el producto, toca «Comprar» y le sale «No pudimos procesar tu pago». Ya van tres reclamos iguales desde anoche 😬"_
  4. Lucía (in her conversation, once Caro's lines have arrived): _"Antes que nada, reproducilo vos en la tienda. Después fijate en los logs de la API qué pasa cuando alguien compra."_ (It names the logs, so a newcomer knows where to look; Uri, 2026-12-07.)
- **Question** (Lucía) _"¿Qué encontraste?"_ — sent once both have happened in this mission, in any order (one question at a time), with its options:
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
  2. _"Confirmala: fijate si la variable está en el contenedor y, si no está bien, de dónde la tendría que sacar."_
- **Question 1** _"¿La API tiene la key de pagos?"_ — offered **after the trigger** once either ran: any `docker exec` (or `docker compose exec api`) into `lumen-api`, or a `docker inspect lumen-api` that showed its environment (full JSON, `-f '{{.Config.Env}}'` or `{{json .Config}}`). Same rule as M1.6.
- **Disabled text:** _"Vas a poder responder cuando lo hayas mirado adentro del contenedor."_

  | Option                                         | Lucía's reply                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
  | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **No: la variable está, pero vacía** ✅        | _"Exacto: `PAYMENT_API_KEY=` y nada más. Para la app, vacía es lo mismo que no tenerla: por eso dice «is not set»."_                                                                                                                                                                                                                                                                                                                                                                     |
  | Sí: `PAYMENT_API_KEY` aparece en el contenedor | _"Aparece, sí… ¿pero qué tiene después del `=`?"_                                                                                                                                                                                                                                                                                                                                                                                                                                        |
  | No: la variable no existe en el contenedor     | _"Casi. Si no existiera, no aparecería en la lista, y aparece: `PAYMENT_API_KEY=`, sin nada después del igual. Existe, pero vacía."_ **Variant** when the only looks in this mission asked for that single variable (`printenv PAYMENT_API_KEY`, or `echo $PAYMENT_API_KEY` in a shell inside the container), which print a blank line either way: _"Con eso solo no se nota la diferencia, es verdad: imprime una línea en blanco. Probá `printenv` sin nombre y buscala en la lista."_ |

- **Question 2** _"¿Y de dónde sale ese valor?"_ — sent right after question 1 is answered correctly. **Each option appears with the file it comes from** (Uri, 2026-12-07; teaching principle 12): «Está escrita en el `compose.yaml`» after a read of `/srv/lumen/compose.yaml`; the other three after a read of `/srv/lumen/.env` (`cat`, `grep`, `head` or `tail`, by any path, in any order). `docker compose config` against project `lumen` shows the file and the interpolated value together, so it offers all four. A user who read only `compose.yaml` and answers «Está escrita en el `compose.yaml`» gets Lucía's reply, which sends them to the `.env`.
- **Disabled text:** _"Vas a poder responder cuando hayas mirado de dónde sale la variable en el server."_

  | Option                                                       | Lucía's reply                                                                                                                                                                    |
  | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Del `.env` de `/srv/lumen`, y ahí la línea está vacía** ✅ | _"¡Bien visto! El `compose.yaml` tiene un hueco, `${PAYMENT_API_KEY}`, y Compose lo llena con lo que dice el `.env`. Si ahí está vacía, al contenedor le llega vacía."_ → M2.3   |
  | Está escrita en el `compose.yaml`                            | _"El `compose.yaml` dice `PAYMENT_API_KEY: ${PAYMENT_API_KEY}`: el `${…}` es un hueco que Compose llena con lo que encuentra en el `.env` de la misma carpeta. ¿Y qué hay ahí?"_ |
  | Viene adentro de la imagen                                   | _"La imagen trae algunas, como `NODE_ENV` o `PATH`, pero no secretos: la misma imagen corre en todos lados. Esta se la pone Compose al contenedor. Mirá el `compose.yaml`."_     |
  | Del `.env`, y ahí la key está bien                           | _"Mirá de nuevo el `.env`: ¿qué hay después de `PAYMENT_API_KEY=`?"_                                                                                                             |

  **After «Está escrita en el `compose.yaml`»** (Uri, 2026-12-10): Lucía's reply ends with _"¿Y qué hay ahí?"_, so the options change to answer that, with the same ids. They need a read of the `.env` (disabled text: _"Vas a poder responder cuando hayas mirado el `.env` de `/srv/lumen`."_). «Viene adentro de la imagen» is not offered: it does not answer the new question.

  | Option                                                   | Lucía's reply                                              |
  | -------------------------------------------------------- | ---------------------------------------------------------- |
  | **La línea de la key está vacía: `PAYMENT_API_KEY=`** ✅ | The same as the right answer above → M2.3                  |
  | La key está, con su valor                                | _"Mirá de nuevo: ¿qué hay después de `PAYMENT_API_KEY=`?"_ |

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
- **Map:** on a restart in place, the box only pulses (_"Reiniciado: mismo ID"_); then the recreation animation (see "Restart and recreation on the Map").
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
  - **Still empty after the restart** (branch A): after `restartedFirst`, the first of these in the mission: a checkout gets 500 (Browser or `curl`), or the user looks at `lumen-api`'s environment and it is still empty. Lucía: _"Mmm… el `.env` tiene la key nueva y la API sigue sin verla. Mirá `lumen-api` en `docker ps`: ¿qué dicen CREATED y STATUS?"_ Once. (CREATED `15 hours ago` next to STATUS `Up 30 seconds` is the evidence: started again, never created again.)
  - **Bridge** (branch A): 60 s after "Still empty" with no recreation of `lumen-api`. Lucía: _"¿Y quién creó ese contenedor la primera vez? 😉"_ Once. It points at Compose without naming the command; hints 2 and 3 are still there.
  - **Silence after the restart** (branch A): 45 s after `restartedFirst` with no evidence yet (no checkout, no env look, no recreation). Lucía: _"¿Y? ¿Ya la toma?"_ Once. It invites the user to verify instead of assuming.
  - **Restarted the whole project:** `docker compose restart` with no service names (a restart in place of `lumen-api`, so branch A). Lucía, besides the branch: _"Reiniciaste todo el proyecto, base incluida, y hasta `migrations` corrió de nuevo. En prod, tocá solo lo que hace falta."_ Once.
  - Guards and act-wide reactions (wrong folder, `lumen-api` as a service name, `rm -f`, force-recreate everything) as in the conventions.
- **Closing, branch A** (`restartedFirst`; no question). Line 1 depends on whether "Still empty" fired:
  1. If it fired: _"¡Ahora sí! Contenedor nuevo, con la key."_ If it never fired (the user restarted, then recreated without checking in between): _"¡Ahora sí! Ojo que el `restart` de antes no había servido: la API seguía sin la key. Recién ahora, con un contenedor nuevo, la tiene."_
  2. _"El `restart` de la wiki sirve cuando algo se cuelga: vuelve a arrancar el mismo contenedor, con la misma ficha. Y las variables son parte de la ficha: se fijan cuando el contenedor se crea. Para que tome un cambio de configuración hay que crearlo de nuevo, y eso hace `up -d`."_
- **Follow-up question, branch B** (Lucía) _"¡Bien! Mucha gente prueba primero con `restart`. ¿Hubiera funcionado?"_ — sent as soon as `lumen-api` is recreated with the change without `restartedFirst`; options offered at once (gate: that same condition, `askWhenOpen`). The question is neutral (it does not say it fails) and the options are of similar length, so the answer cannot be guessed from the wording.

  | Option                                                             | Lucía's reply                                                                                                                                                                                                     |
  | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **No: arranca el mismo contenedor, que ya tiene sus variables** ✅ | _"Exacto: mismo contenedor, mismas variables. `restart` sirve cuando algo se cuelga; para un cambio de configuración hay que recrear. Y es fácil confundirse: el runbook de la wiki dice `restart` para todo."_   |
  | No: la API lee el `.env` solo la primera vez que arranca           | _"Casi: la API nunca lee el `.env`. Lo lee Compose, y se lo pasa al contenedor cuando lo crea."_                                                                                                                  |
  | Sí: `restart` vuelve a leer el `.env`                              | _"`docker restart` no lee ningún archivo. `docker compose restart` sí lee el `compose.yaml` y el `.env`, pero solo para saber qué contenedores son del proyecto: los reinicia tal como están, sin aplicar nada."_ |
  | No: `restart` no espera a que esté `healthy`                       | _"Es cierto que no espera, pero eso no tiene que ver con la key: el contenedor arranca con las mismas variables que tenía."_                                                                                      |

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
- **Map:** on recreation the new worker box comes in (on `172.18.0.5`) and the `.env` → `lumen-worker` edge labeled `SMTP_PASSWORD` appears.

**Executable detail**

- **Chat:**
  1. _"Una más y terminamos. El proveedor de mail nos pidió rotar la contraseña: ya puse la nueva `SMTP_PASSWORD` en el `.env`."_
  2. One message that is also the question (Uri's feedback, 2026-12-12: the task and the question repeated the same point): _"Aplicala vos, sin ayudita. Y como dice la wiki, antes de tocar: ¿qué se va a recrear?"_
- **Question** (Lucía, chat line 2) — options offered at once (no gate: the user decides when they know enough). Wrong options get short replies that do not give the answer.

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
> Para verlo, compará las dos cosas: `docker exec lumen-api printenv PAYMENT_API_KEY` es lo que **tiene** el contenedor, y `grep PAYMENT_API_KEY /srv/lumen/.env` es lo que **dice hoy** el archivo. Si no coinciden, el contenedor es anterior al cambio: en `docker ps`, CREATED lo confirma.
>
> - **Reiniciar** (`docker restart`, `docker compose restart`, o `stop` + `start`) frena el proceso y lo vuelve a arrancar **en el mismo contenedor**: mismo ID, misma ficha, mismas variables. Los logs siguen ahí, con el arranque nuevo agregado al final. Sirve cuando el proceso se colgó o quedó en un estado raro: es el caso del runbook. (`docker compose restart` lee el `compose.yaml` y el `.env`, pero solo para saber qué contenedores son del proyecto: no aplica nada de lo que dicen.)
> - **Recrear** es borrar el contenedor y crear otro desde la imagen, con la configuración de **ahora**: ID nuevo, ficha nueva, variables leídas de nuevo. Es lo que hace falta cuando cambió la configuración: una variable, un puerto, la imagen.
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
  - **Why the kernel kills it, not Node** (iteration 10, D174): the batch renders each invoice's PDF in memory as a `Buffer`, and `Buffer`s live outside V8's heap. And Node 20's heap cap under a 256 MiB limit is its floor, about 259 MiB (`heap_size_limit` 271,581,184, the same under 512 MiB; captured, C9-09), above the container's limit: whatever grows, the kernel kills first. A pure heap leak under `-m 256m` was captured ending the same way, 137 and `OOMKilled` true, with no `FATAL ERROR` (C9-12). So what the batch hits is the container's limit: 137 and `OOMKilled` true, never Node's own `JavaScript heap out of memory` abort. Nobody says it in Act 3; Act 9's `node-memory` entry teaches the difference, and this keeps Act 3 consistent with it.
- **The store.** Purchases work (201, Act 2 fixed it); the customer sees _"¡Listo! Tu compra está confirmada. Pedido #<n>."_ and nothing about the email: the Browser has no mailbox, so the missing emails are only told by Caro and seen in Redis and in the worker.
- **Images:** Act 2's. `nginx` is **not** on the server at the start: M3.5's `docker run` pulls it. The simulated registry has `nginx:latest`, `nginx:alpine`, `nginx:1.27` and `nginx:1.27-alpine` (and the world's own images); see section 7 for any other tag.
- **Browser addresses on prod-01** (added for M3.5):
  - `http://prod-01.lumen.example` (port 80) → what `lumen-web` serves (the store's front end).
  - `http://prod-01.lumen.example:<port>` → the container published on that host port, if any. If none, the Browser's error page: _"No se puede acceder a este sitio · prod-01.lumen.example rechazó la conexión."_
  - `http://prod-01[:<port>]` → the same as the full name (Uri, 2026-12-10, who first asked for the short name; then kept the full name as the one given). It resolves because the office network gives the notebook the DNS search domain `lumen.example` (`/etc/resolv.conf`: `search lumen.example`), **not** because of the ssh alias: the browser never reads `~/.ssh/config`. The Host header is the name as typed (`prod-01:8080` in nginx's log). Lucía's lines use the full name, which works from any network; the short one is accepted because a user may type it.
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
- **No configuration card** for the worker (see "Restart and recreation on the Map"): `docker update` against `compose.yaml` is the Manual's (`docker-update`). The recreation in M3.4 uses Act 2's animation.
- **The email queue.** On `lumen-redis`: a counter _"queue:emails · 287"_, live. Revealed by the first `llen queue:emails` (or `keys`) in the act. Each paid order drops a dot api → redis; once the worker sends, dots flow redis → worker → an outgoing arrow _"✉ smtp.lumen.example"_ at the edge of the project frame (`SMTP_HOST` in the worker's environment).
- **Host sockets** (M3.5). The `prod-01` frame shows its published ports as sockets on its edge: `:80` (taken, wired to `lumen-web`) is there since Act 1's ports. A `docker run` that fails to bind draws a gray box _"status · Created"_ **outside** the project frame (it is on the default `bridge` network) with a dashed red wire to `:80` and a ✖ _"ocupado"_. A successful one adds a green socket `:8080` wired to the container's `:80`; each Browser load animates notebook → `:8080` → `status`. Removing the container removes its box and socket.

#### Act 3 conventions (engine)

Act 2's conventions apply unless stated here: where a command counts (aliases, IDs, Compose forms), gated questions and their default disabled text, answering, hints, Manual unlocks on mission close, the Docker-on-the-notebook reaction, two people in Charla (**Caro** is already known; her conversation keeps Act 2's look), mutations allowed, "restarted in place", world effects at a trigger, and **no time-of-day references** (the clock runs from 09:00; "anoche", "esta noche" and "a la medianoche" are fine).

- **Restarted by policy.** When a process ends and its policy says so, the daemon puts the container in `Restarting` (here `RestartCount` + 1) and starts it again after the backoff wait; the simulator emits `container.restarted` with `policy: true` at that start. It is not a "restart in place" for any mission (that term stays for the user's commands).
- **Loop cut.** The worker will not be restarted by Docker again: its `HostConfig.RestartPolicy.Name` is `no`, **or** it was stopped by the user (`docker stop`, `docker kill`, `docker compose stop worker`, any form) and is not running, **or** it was removed, **or** it has run 10 s in a row with a memory limit raised by `docker update` (the batch fits, so it stopped dying). A pending restart already scheduled does not undo it (see M3.3).
- **Worker applied.** `lumen-worker` is running (not `restarting`), carries the Compose labels of project `lumen` and service `worker`, its ID differs from the one it had at the M3.4 trigger, and its `HostConfig.Memory` is `536870912` (512 MiB). Any Compose route counts: `up -d`, `up -d worker`, `--force-recreate`, `rm -f` + `up -d`. A `docker update --memory` on the old container does not.
- **Questions checked against live state.** Some correct options are computed when the user answers, from what the user saw (the last relevant output on screen) or from the world: stated per question.
- **Values seen.** Gates that need a value (`RestartCount`, `OOMKilled`, `llen`, a `stats` row) read it from the command's output on screen, as M2.1 reads the error line; a pipe or a `-f` template counts if the value was printed.
- **`redis-cli` counts** through `docker exec lumen-redis redis-cli …`, `docker compose exec redis redis-cli …` (Compose's `exec` allocates a TTY unless stdout is not a terminal, so it prints `(integer) N` on screen and the bare value when piped, as in `… | grep`; D161), or inside `docker exec -it lumen-redis sh`.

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
  1. Caro (in «Tickets»; 4 s after the act starts, with notification): _"¡Buen día! 👋 Me están escribiendo clientes que compraron anoche: no les llegó el mail de confirmación. El pago sí salió, eh."_
  2. Caro: _"Ya van cinco reclamos 😬 ¿Lo pueden mirar?"_
  3. Lucía (in her conversation, once Caro's lines have arrived): _"¡Buen día! ¿Viste lo de Caro? Y nadie se enteró en toda la noche: alertas no tenemos, ya sabés 😅"_
  4. Lucía: _"Fijate qué pasa en prod-01."_
- **Question 1** (Lucía) _"¿Qué encontraste?"_ — sent with its options, after the trigger, once the user saw the worker's state (one question at a time): a listing with the STATUS column that includes `lumen-worker` (`docker ps` any flags, unless `--format` leaves STATUS out; `docker compose ps`), or a `docker inspect lumen-worker` that showed `State` (full, `{{.State.Status}}`, `{{json .State}}`).

  | Option                                                                     | Lucía's reply                                                                                                                                                                   |
  | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`lumen-worker` se cae y Docker lo vuelve a arrancar, una y otra vez** ✅ | _"Eso: `Restarting` quiere decir que su proceso murió y que Docker lo va a volver a arrancar, porque su política es `unless-stopped`. Es el que manda los mails."_ → question 2 |
  | `lumen-worker` está frenado                                                | _"Frenado sería `Exited`, y ahí se queda. Este no se queda quieto: mirá bien la palabra de su STATUS."_                                                                         |
  | Está todo bien: todos dicen `Up`                                           | _"Mirá `lumen-worker`: CREATED y STATUS juntos. Lo crearon hace casi un día y está arriba hace unos segundos. ¿Qué pasó en el medio? Volvé a mirar en un ratito."_              |
  | La API: los mails salen de ahí                                             | _"Los mails los manda el worker, lo dice la wiki 😉 Y la API está `healthy`. Mirá bien la lista."_                                                                              |

- **Question 2** (Lucía) _"¿Y cuántas veces lo reinició Docker?"_ — sent right after question 1 is answered correctly; the numbers are offered, after the trigger, once an inspect of the worker showed `RestartCount` (full JSON, `-f` with `.RestartCount`, `{{json .}}`). **«No se puede saber»** does not need the ficha (Uri, 2026-12-10): it is offered once the user leaves Charla with this question asked (another window in front, Charla minimized or closed) and comes back, as someone who went to look and did not find it. Its reply sends them to the ficha. The desktop reports leaving as `chat.left` with the question's id.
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
  2. _"Ahora lo importante: averiguá qué lo mata."_
- **Question 1** _"¿Qué lo mata?"_ — sent with its options once the user has seen `OOMKilled` with the value `true` for the worker **at any point in the act** (full inspect, `{{json .State}}`, `-f '{{.State.OOMKilled}}'`, any template that prints it); seen before the trigger, they appear at once.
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
- **Map:** the policy icon on the worker box changes (`↻ unless-stopped` → `no`, or a ⏸ _"frenado a mano"_ badge for `stop`).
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
- **Map:** the recreation; the new memory bar `/ 512 MiB` climbs to ~402 and drops, without exploding; the queue counter goes down with dots flowing to `✉ smtp.lumen.example`.
- **Manual:** `docker-stats` · `patch-vs-root-cause`.

**Executable detail**

- **Chat:**
  1. _"Listo: le subí el límite a 512 MB en el `compose.yaml` (`mem_limit: 512m`). Aplicalo."_
  2. _"Ojo, que esto es un parche: el problema de fondo es cargar 5000 facturas en memoria de una. Le abro un ticket al equipo de la API. Pero hoy necesitamos que salgan los mails."_
  3. One message that is also question 1 (Uri's feedback, 2026-12-12: the task and the question repeated the same point): _"Los mails esperan en una cola de Redis, `queue:emails`. Cuando el worker ande, tiene que empezar a mandarlos. ¿Están saliendo?"_
- **Terminal outputs:**
  - `docker compose up -d worker` in the Terminal (TTY): Compose's live progress with two lines, `lumen-redis` (its dependency) `Running` and `lumen-worker` through `Recreate` → `Starting` → `✔ … Started`; the header reads `[+] up 1/2` while the worker is in progress and `[+] up 2/2` at the end (act3-20). Without a TTY, the plain lines ` Container lumen-redis Running`, ` Container lumen-worker Recreate`, `Recreated`, `Starting`, `Started` (act3-19, reference 48). A worker that was `Exited` needs no stop, so its `Recreate` is shorter; one still in its scheduled run is stopped first (SIGTERM, ~300 ms). After `rm -f`, `Creating` → `Created` → `Starting` → `Started` (reference act2-11's shape).
  - `docker compose up -d`: `lumen-redis`, `lumen-db`, `lumen-web` and `lumen-api` `Running`, `lumen-worker` recreated, `lumen-migrations` `Starting` → `Started`; `[+] up 6/6`.
  - After the recreation: a new CONTAINER ID; `docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' lumen-worker` → `536870912 1073741824` (act3-19: with only a memory limit set, the daemon allows swap up to twice that); `{{.HostConfig.RestartPolicy.Name}}` → `unless-stopped` (even after `update --restart=no` on the old one); `{{.RestartCount}}` → `0`; the logs start with the new start-up (the night's runs left with the old container).
  - `docker exec lumen-redis redis-cli llen queue:emails` (no TTY) prints the bare number, `289`; with `-t` or `-it` (or inside `docker exec -it lumen-redis sh`, or through `docker compose exec redis …` printing to the screen), `(integer) 289` (act3-31, act3-32). `docker compose exec redis redis-cli llen queue:emails | grep …`: no TTY (stdout is a pipe), so the bare `289` (D161).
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
- **Question 1** (Lucía, chat line 3) — options offered once the worker is applied **and**, after the recreation, either a `docker logs` of the new worker showed a `Sent … order confirmation emails` line, or an `llen queue:emails` printed a value lower than the queue had at the recreation (or 0).
- **Disabled text:** _"Vas a poder responder cuando hayas aplicado el cambio y visto que los mails salen."_

  | Option                                                | Lucía's reply                                                                                                                                 |
  | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Sí: el worker los está mandando y la cola baja** ✅ | _"¡Bien! 🎉 Le aviso a Caro."_ Then Caro, in «Tickets»: _"¡Ya me están contestando clientes que les llegó el mail! 🙌 Gracias."_ → question 2 |
  | Sí: el worker está `Up`                               | _"`Up` estuvo más de 500 veces esta noche, unos segundos cada vez 😅 ¿Cómo sabés que está mandando?"_                                         |
  | Sí: ya no dice `Restarting`                           | _"Que no se reinicie no quiere decir que mande. Los mails esperan en `queue:emails`: ¿baja?"_                                                 |
  | Todavía no: sigue con las facturas                    | _"Ya las terminó: mirá la cola de nuevo."_                                                                                                    |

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
  3. _"En el navegador, el server es `http://prod-01.lumen.example`: el nombre completo de `prod-01`, el que figura como `HostName` en tu `~/.ssh/config`. `lumen.example` a secas es la tienda, no el server."_ (Uri, 2026-12-10: without it, the address to look at came from nowhere. The full name stays the one Lucía gives: it works from any network; the short name depends on the notebook's search domain.)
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
- **The Browser at `http://prod-01.lumen.example:8080`** (or the full name): nginx's default page for `nginx:latest` (`nginx/1.31.10`, 896 bytes; act3-27), as it is (English, not translated: it is the real page):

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
  - **localhost in the Browser:** a Browser visit to `localhost` or `127.0.0.1` (any port) in this mission, which gets the _"rechazó la conexión"_ page. Lucía: _"Ojo: `localhost` en tu navegador es tu notebook, y el contenedor corre en el server. Probá con `prod-01.lumen.example`."_ Once.
  - **Run in the foreground:** a `docker run` without `-d` in this mission **that started a container** (not a help request like `docker run -help`, not a failed run; Uri, 2026-12-10) (the Terminal stays attached to nginx's output, as with `logs -f`; section 7). Lucía, at once: _"Así quedó pegado a tu terminal: si cortás con Ctrl+C, se frena. Con `-d` queda andando de fondo."_ Once.
  - **`https://` in the Browser:** a visit to `https://prod-01.lumen.example[:port]`, which gets the TLS error page. Lucía: _"Ese error es por el `https://`: nginx recién instalado habla HTTP pelado, sin certificado. Probá con `http://`."_ Once.
  - **The store's name with a port:** a visit to `lumen.example:<port>` (any scheme). Lucía: _"`lumen.example` es la dirección de la tienda, no la del server. El contenedor corre en el server: `http://prod-01.lumen.example` y el puerto."_ Once.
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

  | Option                                                                              | Lucía's reply                                                                                                                                                                                                                                                                                                               |
  | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Mirar logs y ficha; cortar el loop con `docker stop` o `update --restart=no`** ✅ | _"Eso. Mirá, entendé, cortá, arreglá. `stop` lo frena ya; `update --restart=no` además cambia la política, así nadie revive el loop con un `start`. Y el arreglo, en el archivo: `update` no toca variables, puertos ni imagen, y se pierde al recrear."_ (Uri, 2026-12-10: M3.3 accepts `stop`, so the answer names both.) |
  | `docker restart` del contenedor, hasta que arranque bien                            | _"Lo arranca de nuevo y vuelve a morir. Y se pierde el contador."_                                                                                                                                                                                                                                                          |
  | Subirle la memoria con `docker update -m`, por las dudas                            | _"A veces es eso, pero primero hay que ver qué lo mata: no todo loop es memoria. Y un `update` se pierde al recrear."_                                                                                                                                                                                                      |

  Wiki change: a new runbook row: `| Un contenedor queda en \`Restarting\` | Mirá \`docker logs\` y \`docker inspect\` (\`OOMKilled\`, \`RestartCount\`) antes de tocar. Para cortar el loop: \`docker stop <contenedor>\` lo frena ya; \`docker update --restart=no <contenedor>\` además cambia la política |`.

- **Closing:** _"Quedó mucho mejor. El que entre la semana que viene te lo va a agradecer 🙌"_
- **Not changed:** "Lo que todavía no tenemos" keeps "Alertas automáticas": still true, and the reason both incidents were reported by customers. The Wiki stays short.
- **Primer Día** (outside the story) shows the act card: _"Acto 3 completo · Una noche movida"_, the list _"Lo que aprendiste"_ with the act's Manual entries, and a line _"Terminaste los tres primeros actos de «Primer día en Lumen»."_ Buttons: _"Repasar el Manual"_, _"Ir al Playground"_ and _"Seguir: Acto 4 — La imagen de la v2"_ (shown as _"Próximamente"_ until Act 4 is implemented).

**Unlocked concepts (Act 3):** `restart-loop`, `exit-137-oom`, `memory-limits`, `docker-update`, `docker-stats`, `patch-vs-root-cause`, `docker-run`, `publishing-ports`.
**Estimated length:** 20 to 25 minutes **for a novice** (the target: no more than 25), plus 2 for the MVP close (two Wiki questions). M3.4 and M3.5 are the longest (each about 5 minutes); the loop's 60 s waits are absorbed by the questions in M3.1–M3.2. This round's trims keep it under the cap: no follow-up question in M3.3, a two-line M3.4 closing, `redis-cli` optional, and W1/W2 applied by Lucía.

### Playground

The bounded playground of principle 17. **Outside the story:** Primer Día runs it; characters are silent.

- **How you get there:** the act card's _"Ir al Playground"_, or the Docker course in the catalog (a _"Playground"_ button once Act 3 is complete).
- **Three milestones** (iteration 9, D126): this section describes the first Playground, Act 3's end. Completing Act 5 moves the Playground to **Act 5's canonical end** (section 6, "The Playground after Act 5") and completing Act 8 to **Act 8's** (section 11, "The Playground after Act 8"). The button always opens the furthest milestone completed; the rules below (no missions, no guards, "Reiniciar el servidor", the Map fully revealed, every Manual entry unlocked so far) apply to all three. A saved Playground server from an earlier milestone is kept until the user resets it, with a Primer Día strip on entering: _"Hay un Playground más nuevo: «Reiniciar el servidor» te lleva al final del Acto <n>."_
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
- **No `dmesg` and no `docker events`:** on Ubuntu 24.04 a non-root `dmesg` answers `dmesg: read kernel buffer failed: Operation not permitted` (`kernel.dmesg_restrict=1`), and the simulator gives that line (captured on an Ubuntu 24.04 VM in iteration 10, C9-07); `docker events` keeps the "todavía no está disponible" message. Both would show the OOM in reality; the missions use `inspect`.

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

> Casi toda la ficha de un contenedor se fija al crearlo, como viste en «Reiniciar no es recrear». `docker update` es la excepción: cambia **unas pocas cosas** de un contenedor que ya existe, sin recrearlo:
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
> Desde el navegador se llega al servidor y al puerto: `http://prod-01.lumen.example:8080`. El contenedor no tiene nombre propio: es un puerto del servidor.
>
> **Nombre o IP.** `prod-01.lumen.example` es el nombre del servidor; el DNS lo traduce a su IP, y con la IP también llegarías. En las empresas se usa el nombre: la IP puede cambiar (un servidor nuevo, otra red) y el nombre se actualiza en un solo lugar. `lumen.example` a secas es otra cosa: la tienda.
>
> **¿Y `prod-01` a secas?** También anda, pero no por tu `~/.ssh/config`, que solo lo lee `ssh`: la red de la oficina completa los nombres cortos con `.lumen.example` (la línea `search` de `/etc/resolv.conf`). Desde otra red no funcionaría; el nombre completo sí.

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
- **Every build makes a new image.** Even a build where every step is `CACHED` produces a new image ID (the build records a provenance attestation with its own timestamp; act4-09 and reference README). The engine therefore follows images by **origin** (context folder and commit), never by ID. **A build with `-t` over an existing tag removes the previous image** if that tag was its only name: it is not left untagged, even when a container still uses it (`docker ps` then shows that container's IMAGE as the short ID). Only a build without `-t`, or a `docker tag` that moves an image's only tag, leaves an `<untagged>` image (act8-23, round 2 of iteration 9, D165; this corrects the B8 simulator, which left the old build untagged).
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

  **Authors and dates** (D153; what `git log -N` and `git show --stat` print; git's default date format, UTC, `+0000`). The API commits are Nico's; the two that touch the front are Lucía's (Lumen has no front-end developer in the story, and the tech lead doing small front changes is credible in a team this size). No other author appears.

  | Commit    | Author                        | Date (`Date:` line)              |
  | --------- | ----------------------------- | -------------------------------- |
  | `9c1d2e0` | `Lucía <lucia@lumen.example>` | `Fri Nov 21 11:40:18 2025 +0000` |
  | `7d10b3e` | `Nico <nico@lumen.example>`   | `Tue Dec 2 16:05:44 2025 +0000`  |
  | `4f2a91c` | `Lucía <lucia@lumen.example>` | `Fri Dec 5 17:48:02 2025 +0000`  |
  | `e03c7a2` | `Nico <nico@lumen.example>`   | `Wed Dec 10 18:22:37 2025 +0000` |
  | `b81e4d7` | `Nico <nico@lumen.example>`   | `Wed Dec 10 19:10:42 2025 +0000` |
  | `c5a09f3` | `Nico <nico@lumen.example>`   | the push's moment minus 2 min    |
  | `d2f6b18` | `Nico <nico@lumen.example>`   | the push's moment minus 2 min    |

  The last two are pushed during the act, so their dates are live (in a jump to Act 5, `c5a09f3` is `Thu Dec 11 09:58:10 2025 +0000`, consistent with B's build at 10:04; in a jump to Act 6 or later, `d2f6b18` is `Thu Dec 11 15:06:31 2025 +0000`). Later acts add their own commits (sections 10 and 11), all Nico's.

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

    **The front's Dockerfile** (`web/Dockerfile`, unchanged since before Act 1; confirmed in iteration 9, D152: it is the two-stage build onto nginx the B8 code already uses). Nobody needs it in a mission; it exists so `cat` and a build from `web/` are honest. It already copies the lockfile and uses `npm ci` (nobody points it out in Act 5; it is there for whoever compares):

    ```dockerfile
    FROM node:20-alpine AS build
    WORKDIR /app
    COPY package.json package-lock.json ./
    RUN npm ci
    COPY . .
    RUN npm run build

    FROM nginx:1.27-alpine
    COPY default.conf /etc/nginx/conf.d/default.conf
    COPY --from=build /app/dist /usr/share/nginx/html
    ```

    `web/` also has a `.dockerignore` (`node_modules`, `dist`, one per line), `default.conf` (the file of section 3), `package.json`, `package-lock.json`, `index.html`, `src/` and `vite.config.ts`. The final image is Alpine with nginx, working directory `/`, user `root`, as Act 1 says; `nginx:1.27-alpine` is resolved by BuildKit and, like `node:20-alpine`, never listed by `docker images`. If the B8 code's file differs in a detail, this text wins.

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
- **Nothing is rotated in the simulation.** The database password rotation Lucía decides on in M4.2 is done "esta noche", outside the acts; `.env` keeps `demo-db-lumen-2024` during Acts 4 and 5. (Section 9 says what that night did to the world.)
- **The Wiki** (D127). Act 4 starts with W1–W4 applied, as the MVP close left it, whether the user played Act 3 or jumped: the Wiki is world state, and the snapshot is canonical. The header reads _"Última edición: hace 1 día"_ (live from Wednesday's close at 09:32). The same rule holds for every later act: each starts with the Wiki edits of every act before it (Act 6: W1–W8; Act 7: W1–W11; Act 8: W1–W12), the header counting from the last of them.

#### The Map in Act 4

Act 3's Map (project frame, boxes, `.env` node, host sockets) plus these pieces. As always, each appears when the user **discovers** it with a command, never before.

- **The build bench.** A frame outside the project, _"/srv/build/lumen/api"_, with a `Dockerfile` node. Revealed on the first `cd` into the clone, `ls` of it or build from it. When a listing of the folder shows `.env`, the bench gets a **greyed** `.env` node labelled _"ignorado por git"_ (git does not see it; the build does). Once the clone has `.dockerignore` (after the challenge's pull), a `.dockerignore` node appears next to it, and the `.env` node is crossed out _"no entra: `.dockerignore`"_, **when the user discovers it**: an `ls -la` or `cat .dockerignore` in `api/`, or a build whose `load .dockerignore` line transfers more than `2B`. Not right after the pull.
- **Layer stacks.** Each image built in the act (and any image the user runs `docker history` on) gets a stack of bars, one per layer, labelled with its instruction. Bars reused from the cache are gray with _"caché · hace 3 semanas"_ (the layer's age); new ones are green with _"nueva"_. Revealed for a built image at the end of its build; for any other image, on its `docker history`. Multi-stage images (B, C) show the build stage as a faded stack beside the final one, with arrows on the three `COPY --from` bars: only those cross.
- **The leaked file.** When the user sees `.env` inside A (an `ls` of `/app` that lists it, or a `cat /app/.env`), a red chip _"`.env` · contraseñas"_ appears on A's image node. It **pins to A's `COPY . .` bar** once A's stack is on the Map with its instructions (after a `docker history` of A; the build's own stack is enough if the user built A in this session), and never moves to another bar, whatever the user tries: the layer cannot change. Values are never shown on the Map (masked, as in Act 2).
- **Tags as pointers.** Tag chips on image nodes (Act 1's "same ID" arrows). Moving a tag (`build -t …:latest`, `build -t lumen-api`, `docker tag`) animates the chip from one image to another. When the chip leaves an image that has no other tag: after a `build -t`, the old node fades out (the image is removed, D165); after a `docker tag`, it stays, labelled _"sin nombre"_. A build without `-t` adds a _"sin nombre"_ node. A dashed ghost node _"staging-01"_ appears at the edge with an arrow from A when Lucía says she shipped it (told, not simulated); it turns gray when she says she deleted it there.

#### Act 4 conventions (engine)

Act 3's conventions apply unless stated here: where a command counts (aliases, IDs, Compose forms), gated questions and their default disabled text, answering, hints, Manual unlocks on mission close, the Docker-on-the-notebook reaction, mutations allowed, "restarted in place", world effects at a trigger, "questions checked against live state", "values seen", and **no clock times in dialogue** (the clock runs from 09:30; "anoche", "ayer", "esta noche", and, since the split, "a la mañana", "a la tarde" and "después del almuerzo", which frame Acts 4 and 5, are fine).

- **The channels (D195, D196).** Charla has two group conversations. **«Tickets»** (_"Soporte y el equipo"_), with everyone: Caro reports there, and every line of hers (her questions and their answers too) is said there; whoever answers her there answers in her terms, without commands. **«Devs»** (_"Lucía, Nico y vos"_), where Lucía, Nico and the user talk a problem through: everything below about "the channel" is this one. Each message shows its author. A private chat holds only what its person says to the user: a character never answers a line another one said in a private chat, and never says "le pregunto a…" to report a talk the user cannot see. A mission whose lines are a conversation between characters (M4.2, the Act 4 challenge and close, M5.3, M6.1, the Act 6 challenge, M7.1–M7.3, M8.1, M8.3, the Act 8 challenge) happens entirely in the channel: its trigger, questions, replies, reactions and closing. A question asked there is answered there. Act 7's last exchange (medialunas) goes to «Devs» too; Caro's lines, even inside a mission said in «Devs», stay in «Tickets». The channel appears with its first message, like a person's conversation.
- **Three people in Charla.** Act 4 introduces **Nico, from the API team** (_"Nico · API"_), in his own conversation, which appears with his first message (notification and unread badge, as Caro in Act 2). He is a backend dev: he knows his code and the basics of Docker, writes casually, and owns his mistakes (_"Uh, perdón 🙈"_). He never gives the user a Docker command. **Caro** keeps her conversation and her voice (no commands).
- **Built from `<sha>`.** An image is _built from `<sha>`_ when a `docker build` (any flags; `docker buildx build` and `docker image build` are aliases) succeeded with the context `/srv/build/lumen/api` while the clone's `HEAD` was `<sha>` (the simulator records each image's origin: context folder and commit). Every build is a new image (new ID), so "an image built from `<sha>`" may be any of several; conditions and gates accept any of them. A tag on it may be the short SHA, the full SHA (accepted, with a reaction) or anything else (not accepted as "tagged with its commit").
- **Looked inside `<image>`.** A `docker run` of that image (any form: a command after the image, `--entrypoint`, an interactive `sh` and `ls` inside) whose output on screen listed `/app`. Used by gates.
- **API deployed with `<tag>`** (Act 5). `lumen-api` **and** `lumen-worker` are running, carry the Compose labels of project `lumen` and services `api` and `worker`, and their `Config.Image` is `lumen-api:<tag>`. Any Compose route counts (with or without `--wait`, with or without service names, a shell override, `export`, `--env-file`, `-f`/`--project-directory`). The API alone on `<tag>` with the worker elsewhere does not count (a reaction says so).
- **What Compose would deploy** (Act 5). The image Compose resolves for `api` from `compose.yaml`, `.env` and the default, **without** any shell variable: the engine computes it from the files.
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
- **No tag:** a successful `docker build` without `-t` that builds (`-h`/`--help` builds nothing and never fires a build reaction). The build ends with `naming to moby-dangling@sha256:<64-hex>` and `unpacking to moby-dangling@sha256:<64-hex>` (act4-06), `docker images` does not list it, and `docker images -a` lists it as `<untagged>`. Lucía: _"La construiste, pero sin nombre: `docker images` ni la muestra (con `-a` aparece como `<untagged>`). Ponele su commit con `-t`."_ Once per act.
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
  2. _"La construís vos, acá en prod-01. El repo está clonado en `/srv/build/lumen`: es un monorepo, un solo repo con la API en `api/` y la web en `web/`, cada una con su Dockerfile."_ Then: _"Por eso las imágenes de las dos llevan commits del mismo repo. Pero cada una lleva el commit desde el que se construyó: hoy construimos solo la API, así que la web se queda con el suyo."_ (Uri's question, 2026-12-13: why do the API and the web share a commit, and why does the web keep another one?)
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
- **Question** (Lucía) _"¡Bien! Una pregunta de las de Lucía: ¿por qué el commit y no `latest`?"_ — **asked only once an image _built from `b81e4d7`_ carries its commit tag** (Uri, 2026-12-10: its «¡Bien!» came before the image existed). Options offered once `latest` is back on the v1, if it moved: until then, disabled text _"Primero devolvé `latest` a la v1."_. Option lengths are balanced on purpose (D121).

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
  - **Another tag:** a build _from `b81e4d7`_ tagged only with something else (`v2`, `nueva`…). Lucía: _"Anda, pero `<tag>` no le dice a nadie qué commit es. La convención es el commit corto."_, where `<tag>` is the tag the user wrote, in backticks (`lumen-api:v2` → _"Anda, pero `v2` no le dice…"_; with several, the first one). Once. (Settled in iteration 9, D151: the line named `v2` as an example.)
  - **Full SHA:** tagged with the 40-hex SHA. Lucía: _"Vale, pero la convención es el corto: `b81e4d7`. Es el que vas a ver en `git log` y en la wiki."_ Once; it counts.
  - **Built twice:** a second build of `b81e4d7` with the same tag. Nothing to say in M4.1: the tag moves to the new image and the old one is **removed** (it had no other tag), so nothing is left `<untagged>`; the Map fades the old node out (act8-23, D165).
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
  3. Lucía (her conversation, after Nico's lines): _"Mmm… `COPY . .` copia todo lo que haya en esa carpeta del server. Y cuando digo todo, es todo."_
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
- **State step: the `.env` inside.** When the user looked inside an image built from `b81e4d7` and the listing showed `/app/.env` (or `cat` printed it), Lucía, at once: _"Ahí está: un `.env`. Ese lo dejé yo en agosto, cuando probé la API a mano desde esa carpeta 🤦‍♀️ Tiene la contraseña de la base de producción."_ and, 3 s later: _"Git lo ignora, así que nadie lo vio nunca. Pero `COPY . .` no le pregunta a git: copia lo que hay en la carpeta."_ (Map: the red chip.) Then Nico, who read it in the same channel: _"😬 Perdón, ni sabía que estaba ahí. Fácil: agrego `RUN rm .env` al final del Dockerfile y listo, ¿no?"_ (Uri's feedback, 2026-12-11: Nico answered a private message he could not have seen; M4.2 is now in the team channel, D195.) This was question 1 until iteration 8 (D121): seeing the file is the proof, so it is validated by state.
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

- **Cleanup step.** After question 2, Lucía: _"La de staging la borro yo. Borrá vos la de acá: `b81e4d7` no tiene que quedar en ningún lado."_ (Map: the staging ghost turns gray.) The mission completes when no image built from `b81e4d7` remains. If one remains untagged (a build without `-t`, or a rebuild that moved the tag), Lucía, once: _"Queda otra de esa misma build, sin nombre: `docker images -a` la muestra."_ **If they were already removed**, the whole line is replaced (one message, not two) by _"La de staging la borro yo. Y la de acá veo que ya la borraste 👌"_, and the mission completes (D151). If `rmi` fails because a stopped container uses it, the "container left over" reaction applies.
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
  2. Lucía, one message that is also the question (Uri's feedback, 2026-12-11: the task and the question used to arrive as two messages at once): _"Traelo, construí la imagen con su nombre y apellido y fijate que esté limpia. Esta vez, sin ayudita 😉 Cuando esté, ¿qué tag anoto para el deploy de la tarde?"_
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
- **Question** (Lucía, chat line 2) — options offered once an image _built from `c5a09f3`_ exists **and** the user _looked inside_ it after the trigger. Correct: the clone's `HEAD` short SHA (always `c5a09f3` here). On a correct answer: _"Anotado: `c5a09f3`. Lo deployamos después del almuerzo."_ On a wrong one, a short reply without the answer or the command, and the challenge's conceptual hint: _"El tag es el commit con el que construiste, y esa imagen tiene que estar revisada."_
- **Disabled text:** _"Vas a poder responder cuando la hayas construido y mirado por dentro."_

  | Option           | Lucía's reply when wrong            |
  | ---------------- | ----------------------------------- |
  | `b81e4d7`        | _"Esa es la del `.env` adentro 😬"_ |
  | `latest`         | _"Justamente no 😅"_                |
  | **`c5a09f3`** ✅ | —                                   |
  | `4f2a91c`        | _"Esa es la que ya corre."_         |

  **The clone not at `c5a09f3`** (D151). In Act 4 the correct option is always `c5a09f3`: the gate needs an image built from `c5a09f3`, so the clone was at that commit, and it cannot move away from it in this act (`git checkout` is not simulated, and the next commit, `d2f6b18`, is pushed in Act 5). The engine still computes the correct option from `HEAD`, as stated; if `HEAD` ever differed from the commit of the newest image the user looked inside, picking that image's commit gets _"¿Esa es la que construiste recién? Fijate en qué commit está el clon."_ and the question stays open.

- **Reactions** (short, no commands): **built without pulling** (a build while `HEAD` is still `b81e4d7`; guard 6 does not apply, nothing is deployed): _"¿Trajiste el cambio de Nico?"_ Once. **Tagged and not looked at** (an image from `c5a09f3` tagged, 60 s without a look inside): _"¿Y por dentro? 😉"_ Once. Act-wide ones (`latest` moved, literal placeholder, guards 5 and 7).

**Act close: what Nico changed**

The challenge is recall; the new idea of the morning's end, how to keep things out, comes now, with the user's own build of it on screen (D117).

- **Chat:**
  1. Nico: _"¿Viste el arreglo? Dos cambios: un `.dockerignore`, y el Dockerfile en dos etapas 🤓"_
  2. Lucía: _"Mirá qué cambió Nico: el `.dockerignore` y el Dockerfile nuevo están en la misma carpeta."_
- **Guide text** (Primer Día, Misión tab; D151): _"Mirá qué cambió Nico y contale a Lucía cuál de los dos cambios deja afuera el `.env`."_
- **Question** (Lucía) _"¿Cuál de los dos cambios hace que el `.env` ya no entre?"_ — options offered once the user read the new `.dockerignore` or the new `Dockerfile` after the pull (`cat`, `grep`). Disabled text: _"Vas a poder responder cuando hayas mirado qué cambió Nico."_ Not part of the challenge: the usual three hints apply:
  1. _"Uno decide qué ve el build; el otro, qué se lleva la imagen final."_
  2. _"`cat .dockerignore` y `cat Dockerfile` en `/srv/build/lumen/api`."_
  3. _"`cat .dockerignore` muestra `.env` en la lista: el build ya no recibe ese archivo, así que `COPY . .` no lo encuentra. `cat Dockerfile` muestra dos `FROM`: la imagen final arranca de una base limpia y se lleva solo `package.json`, `node_modules` y `dist` con `COPY --from=build`, así que aunque algo se colara en la primera etapa, no viaja. Cada cambio deja afuera el `.env` por su lado. Respuesta: «Los dos, cada uno por su lado»."_ (D151: it was only "the answer".)

  | Option                                                   | Lucía's reply                                                                                                                                                                                                                                                    |
  | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | El `.dockerignore`: el `.env` ni llega al build          | _"Esa es una. Mirá también qué copia la segunda etapa del Dockerfile."_                                                                                                                                                                                          |
  | El multi-stage: la imagen final copia solo lo que nombra | _"Esa es otra. ¿Y el `.dockerignore`?"_                                                                                                                                                                                                                          |
  | **Los dos, cada uno por su lado** ✅                     | _"Eso. El `.dockerignore` saca el `.env` de lo que el build puede ver: ni el `COPY . .` lo encuentra. Y la segunda etapa arranca de cero y se lleva solo `package.json`, `node_modules` y `dist`: aunque algo se colara en la primera, no viaja. Dos cerrojos."_ |
  | Ninguno: ahora lo saca el `.gitignore`                   | _"El `.gitignore` es para git, ¿te acordás? `docker build` no lo lee."_                                                                                                                                                                                          |

- **Then** (Lucía): _"Y mi `.env` de agosto, borrado de la carpeta. No va más 😅"_ (world effect: `/srv/build/lumen/api/.env` is deleted; the bench's greyed node disappears). Then: _"Buen trabajo. Después del almuerzo, el deploy."_
- **Primer Día** (outside the story) shows the act card: _"Acto 4 completo · La imagen de la v2"_, the list _"Lo que aprendiste"_ with the act's Manual entries, and buttons _"Repasar el Manual"_, _"Ir al Playground"_ (it opens the Playground of the furthest milestone completed, D126: Act 3's end here) and _"Seguir: Acto 5 — Deploy con red"_ (shown as _"Próximamente"_ until Act 5 is implemented).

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
> Cada build da una imagen **nueva**, con su propio ID, aunque todos los pasos digan `CACHED`. Si le ponés un tag que ya existía, el tag pasa a la nueva; si la anterior no tenía otro tag, Docker la borra. Quedan imágenes sin nombre (`<untagged>`) cuando construís sin `-t`, o cuando movés con `docker tag` el único tag que tenía una.
>
> El paso a paso también se puede pedir en texto plano, sin la vista animada: `--progress=plain`. Y `--no-cache` construye todo de cero, sin reusar nada.
>
> En Lumen se construye en `prod-01`, desde el clon del repo en `/srv/build/lumen`: la API, desde `api/`. (En otras empresas lo hace un sistema de CI y sube la imagen a un registry; la idea es la misma.)

#### `tags-sha-vs-latest` — "Tags: el commit y `latest`" _(M4.1)_

> Un tag es una **etiqueta que apunta a una imagen**, nada más. Una misma imagen puede tener varias (`lumen-api:4f2a91c` y `lumen-api:latest` tienen el mismo ID), y una etiqueta se puede mover a otra imagen en cualquier momento.
>
> - **El commit como tag** (`lumen-api:b81e4d7`): cada build tiene un nombre que dice exactamente qué código lleva. En `docker ps` ves qué commit corre en producción, y para volver atrás sabés a cuál.
> - **`latest`** no quiere decir «la última versión»: es el tag que Docker usa cuando no ponés ninguno (`-t lumen-api` es `-t lumen-api:latest`), y se mueve cada vez que alguien construye o descarga una imagen con ese tag. Hoy es la v1; después de un `docker build -t lumen-api .`, es lo que acabás de construir.
>
> Por eso `latest` sirve para volver atrás solo si nadie la pisó. Y en `docker ps`, `lumen-api:latest` no te dice qué versión es.
>
> **Un monorepo, un commit por imagen.** El repo de Lumen es un **monorepo**: un solo repositorio con la API (`api/`) y la web (`web/`), cada una con su Dockerfile, su imagen y su contenedor. Un commit es del repo entero, así que el tag de una imagen dice en qué estado estaba **todo** el repo cuando se construyó. Pero cada imagen se construye cuando su parte cambia: si sale una versión nueva de la API, se construye solo la API, con el commit de hoy, y la web sigue con el de su última build (`lumen-web:4f2a91c` al lado de `lumen-api:c5a09f3`). Que dos imágenes tengan el mismo commit quiere decir que se construyeron desde el mismo estado del repo, no que se despliegan juntas. El costo: si reconstruís la web sin que su código haya cambiado, la imagen nueva trae otro commit en el tag con el mismo front adentro. Por eso hay equipos que, en un monorepo, versionan cada parte por separado.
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
- **Charla.** Empty, as when jumping into any act. **Jump variants:** Caro and Nico do not introduce themselves again (they did in Acts 2 and 4; Uri, 2026-12-14, amends D151); Lucía's M5.1 line 1 becomes _"¡Buenas! Antes de deployar, te cuento lo que preparé ayer."_ The same rule (a prefix in the first bubble of an empty conversation) applies to every later act's jump variants.
- **Map.** Act 4's pieces revealed for what exists: the bench (with `.dockerignore`), B's stack, the tag chips. A's node and the staging ghost are gone.
- **Manual.** Every entry up to Act 4.
- **Wiki.** W1–W4 applied (D127); the `latest` convention still says what Act 4 found (W5 fixes it at this act's close).

#### The Map in Act 5

Act 4's Map plus these pieces, each revealed on discovery:

- **Where the version comes from** (D119). At Lucía's line explaining `API_TAG` (M5.1), the `.env` node gets a chip _"`API_TAG`"_ with three thin arrows to the `api`, `worker` and `migrations` boxes, labelled _"arma el nombre de la imagen"_. It shows the link, **never the value**.
- **Health on deploy.** The API box gets three dots for the last checks (✔ green, ✖ red), filled live; while an `up --wait` runs, the project frame shows an hourglass _"--wait: esperando que esté sana"_; at `unhealthy` the box turns red with _"unhealthy"_ and the hourglass becomes ✖ _"--wait falló: la v1 ya no está"_. If the user cuts the wait (`Ctrl+C`) or it times out, the hourglass becomes _"--wait cortado: el deploy sigue"_. Recreation uses Act 2's animation (the old box fades).
- **No version card** (see "Restart and recreation on the Map"): what runs against what an `up -d` would deploy is M5.2's question and the Manual's. A one-off `API_TAG=… docker compose …` shows a transient chip _"API_TAG=4f2a91c · solo este comando"_ on the command's arrow, fading after 4 s. No captions in the challenge.
- **Dependency chips.** On an image node, _"dbpool-lite 2.4.0"_ (red if it differs from the lockfile's version) or _"2.3.1"_, revealed when the user sees the version inside that image (`npm ls`, or its `package.json` in `node_modules`).

#### Act 5 conventions (engine)

Act 4's conventions, guards 1 to 6 and act-wide reactions apply, with these changes:

- **Lumen's deploy command** is `docker compose up -d --wait api worker`, run from `/srv/lumen` (D120). It recreates only the API and the worker (and checks their dependencies `db` and `redis`), and waits for them. Naming the services is not about speed: plain `--wait` also waits for `lumen-migrations`, which exits by design, and Compose counts that as a failure (act4-26, act4-43). `lumen-migrations` therefore stays on its old image during the act (see "End-of-act state").
- **World effects:** Lucía's three `.env` edits (section 5, World details) and Nico's push of `d2f6b18` (end of M5.3).
- **Guard 7, replaced.** _Deploying before the `.env` has the tag_ (Act 5's challenge only): a `docker compose up` that would deploy, with a shell override or `export`, an API image different from what Compose would deploy, **before** Lucía wrote the new tag in `.env`. Lucía: _"Primero pasame el tag 😉"_. In M5.3 (investigating), any `up` that would change the API's image: _"Todavía no: primero entendamos qué pasó."_ Not active in M5.1 (the `.env` already has `c5a09f3`) nor in M5.2 (the override is the expected emergency move).
- **Guard 8** (new): **the evidence of the failure.** `docker rmi`/`image rm` of an image built from `c5a09f3`, until M5.3 closes. Lucía: _"Esa la necesitamos para entender qué falló. Después vemos."_ (After M5.3 it runs normally.)

**Act-wide reactions (Act 5)**

- **The catalog is failing:** the API answered 500 to `/products` for 40 consecutive seconds. Caro: _"¡La tienda no muestra productos! 😱 Me están escribiendo clientes. ¿Están tocando algo?"_ (in «Tickets», D196), and in M5.1 Lucía answers her there: _"Uh. Es la v2. Ya lo estamos resolviendo."_ (Uri's feedback, 2026-12-13.) Once per mission. (Act 2's "store is down" stays too.)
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
  - During the wait: the "catalog failing" reaction (Caro) fires at about 40 s, while `--wait` is still waiting. Lucía, right after Caro: _"Uh. Es la v2. Ya lo estamos resolviendo."_
- **Terminal outputs:**
  - `cat .env` shows the line `API_TAG=c5a09f3` (and the secrets, as in Act 2); `grep image compose.yaml` shows the three `image: lumen-api:${API_TAG:-latest}` lines and `image: lumen-web:4f2a91c`; `docker compose config --images` (act4-35/36's format: one image per line; Compose's order varies between runs, and the simulator uses a fixed one) shows `lumen-api:c5a09f3` three times.
  - **The deploy, `docker compose up -d --wait api worker` in the Terminal (TTY)** (act4-28; frames as captured, 80 columns): `[+] up 2/4` with `✔ Container lumen-redis  Running` and `✔ Container lumen-db     Running` (green ✔ and word, blue times), `lumen-api` and `lumen-worker` `Recreate` with a yellow spinner (about 3.6 s; the worker reaches `Recreated` first), then `Starting` → `Started` (`[+] up 4/4` at about 4.1 s); then the waiting frame `[+] up 0/4`, all four `Waiting`; redis, db and the worker turn `✔ … Healthy` at once (`[+] up 3/4`; the worker has no healthcheck, so running counts), and `lumen-api` stays `Waiting` with its spinner and its time climbing. At the third failed check (about **94.6 s**) the frame **freezes as it is**, spinner included (no ✘ line), and Compose prints `container lumen-api is unhealthy` on stderr; **exit 1**. `lumen-web` and `lumen-migrations` are not in the frame.
  - Without a TTY (one-shot `ssh prod-01 …`): act4-27's plain lines (` Container lumen-db Running`, ` Container lumen-api Recreate`, … ` Container lumen-api Waiting`, …), then `container lumen-api is unhealthy`, exit 1.
  - `docker ps` after the failure: `lumen-api` with IMAGE `lumen-api:c5a09f3`, STATUS `Up About a minute (unhealthy)`; `lumen-worker` with `lumen-api:c5a09f3`, `Up About a minute`; the rest unchanged; `docker ps -a` shows `lumen-migrations` still `Exited (0) 2 days ago` on `lumen-api:4f2a91c`.
  - `docker inspect -f '{{json .State.Health}}' lumen-api` (act4-29): `{"Status":"unhealthy","FailingStreak":3,"Log":[…]}` with three entries, 30 s apart; each has `Start`, `End`, `ExitCode` **22** (curl's code for an HTTP error with `-f`) and `Output` with curl's progress meter (the probe runs without a TTY: `  % Total    % Received % Xferd …`) and `curl: (22) The requested URL returned error: 503`.
  - `docker logs lumen-api --tail 20`: the start-up, then `ERROR [Database] connect ECONNREFUSED 127.0.0.1:3306` every 5 s, and `LOG [HTTP] GET /products 500 2ms` lines from the store's visitors.
  - `docker exec lumen-api curl -s localhost:3000/health` → `{"status":"error","database":"down"}`; `docker exec lumen-api printenv DB_HOST` → `db`.
- **Question** (Lucía) _"¿En qué estado quedó prod?"_ — **asked** (and its options offered) once the user saw the failure, not with the trigger's instructions (Uri's feedback, 2026-12-11: it came before the user could do anything): `container lumen-api is unhealthy` on screen, or `(unhealthy)` for `lumen-api` in a listing, or `unhealthy` in an inspect (`container lumen-migrations exited (0)` and `application not healthy after …` do not count).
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
- **Map:** the recreation back to `4f2a91c` with the transient override chip; the health dots turning ✔.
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
- **Guide text** (Primer Día, Misión tab): _"Fijate qué versión de `dbpool-lite` trae cada imagen y encontrá por qué la v2 trae otra."_
- **New concepts:** the build cache hides non-reproducible steps (a step reruns when anything above it changes, including its parent chain); the lockfile and `npm ci`.
- **Expected path:** `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite` → `2.4.0`; the same on `4f2a91c` → `2.3.1` (state step) → `docker history lumen-api:4f2a91c` (its `npm install` row: `3 weeks ago`) and `docker history lumen-api:c5a09f3` (no `npm install` row: a `COPY /app/node_modules` row from this morning) → question 1 → `cat /srv/build/lumen/api/Dockerfile` (no `package-lock.json` copied before the install) → question 2.
- **Alternative paths:** `npm ls` without a name in both images, compared (the whole top-level list, a dozen lines: `dbpool-lite` is the only line that differs; the usual way to compare two environments when nobody knows which library changed); `docker run --rm <img> cat node_modules/dbpool-lite/package.json` (its `"version"`); `grep -A2 '"node_modules/dbpool-lite"' package-lock.json`; `grep dbpool package.json` (`^2.3.0`); `docker history --no-trunc`; `9c1d2e0` instead of `4f2a91c` for the v1 side (same cached install).
- **Validation:** the state step (the user saw `dbpool-lite`'s version inside an image built from `c5a09f3` **and** inside a v1 image) **and** questions 1 and 2 answered.
- **Map:** both stacks side by side (v1's install bar gray _"hace 3 semanas"_, B's faded build stage with its install bar green _"esta mañana"_); the dependency chips (`2.3.1` neutral, `2.4.0` red against the lockfile).
- **Manual:** `build-cache-lockfile`.

**Executable detail**

- **Chat:**
  1. Nico: _"Vi lo de la v2 😬 Pero no entiendo: en mi notebook anda perfecto, y el código es el de la v1 más los cupones."_
  2. Lucía: _"El código lo probó Nico. Lo que no probó nadie es esta imagen."_
  3. Lucía: _"El log dice que se conecta a `127.0.0.1`, aunque le pasamos `DB_HOST=db`. Nico, ¿dónde se usa esa variable?"_
  4. Nico: _"En la conexión a la base: la arma `dbpool-lite`, una librería de npm, y le pasamos `DB_HOST` como `host`. Esa parte del código es igual que en la v1 🤔"_
  5. Lucía: _"Mismo código y misma variable, y la v2 hace otra cosa. El código no es lo único que va en la imagen: también van las librerías que baja `npm install`. ¿Las dos imágenes tienen la misma `dbpool-lite`?"_

  The opening follows the value the way a developer would (D194): the variable is right, so who uses it? The library. Same code, same value, different behavior, so is it the same library? The user's work is to answer that inside the images and then explain why (questions 1 and 2), not to guess that dependencies exist.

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
    <missing>      4 hours ago      COPY /app/node_modules ./node_modules # buil…   41.2MB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      COPY /app/package.json ./ # buildkit            12.3kB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      ENV NODE_ENV=production                         0B        buildkit.dockerfile.v0
    <missing>      3 weeks ago      WORKDIR /app                                    8.19kB    buildkit.dockerfile.v0
    <missing>      3 weeks ago      RUN /bin/sh -c apk add --no-cache curl # bui…   5.37MB    buildkit.dockerfile.v0
    <missing>      7 months ago     CMD ["node"]                                    0B        buildkit.dockerfile.v0
    …              (the base's rows, as in M4.2)
    ```

    The `COPY /app/node_modules` row weighs what the build stage's `npm install` installed, as Docker counts a copy of those files (Uri's side question, 2026-12-13: it showed 205kB, the size of the simulator's stand-in files). The `COPY /app/package.json` row is `3 weeks ago` because that step came from the cache (the v1's `COPY package.json`, same file, same parents); `node_modules` is new.

  - `cat Dockerfile` in the clone: Nico's B (section 5): `COPY package.json ./` then `RUN npm install` in the build stage; `package-lock.json` is not copied before the install.
- **State step: the versions** (was question 1 until iteration 8, D121). When the user has seen `dbpool-lite`'s version inside an image built from `c5a09f3` and inside a v1 image, Lucía: _"Ahí está: la v2 trae `dbpool-lite` 2.4.0, y la v1, la 2.3.1."_ Then Nico: _"¡Ahhh! La 2.4.0 salió ayer y le cambió el nombre a una opción: `host` ahora es `hostname` 🤦 Nuestro código le pasa `host`, así que lo ignora y se conecta a su valor por defecto, `127.0.0.1`. En mi notebook tengo la 2.3.1: es la que dice el `package-lock.json`."_ If the user looked only at `c5a09f3`, after 60 s Lucía: _"¿Y la v1 qué tiene?"_ (once).
- **Question 1** (Lucía) _"¿Y por qué la v1 tiene la 2.3.1, si su Dockerfile tampoco copiaba el lockfile?"_ — options offered after the state step, once a `docker history` of `4f2a91c` or `9c1d2e0` ran in this act (its `npm install` row says `3 weeks ago`).
- **Disabled text:** _"Vas a poder responder cuando hayas mirado las capas de la v1 (`docker history`)."_
- **How to read it** (Uri's side question, 2026-12-13: he did not see in `docker history` why the versions differ). After the state step, with no `docker history` of a v1 image for 60 s, Lucía, once: _"Para eso: `docker history lumen-api:4f2a91c`. Es una fila por capa, y CREATED dice cuándo se hizo cada una. La de arriba es de cuándo se armó la imagen: fijate si la del `npm install` es del mismo día."_

  | Option                                                   | Lucía's reply                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
  | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Porque la v1 se construyó en la notebook de Nico         | _"Se construyó acá, en prod-01, como todas. Mirá en `docker history` cuándo se creó su capa del `npm install`."_                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
  | **Porque su `npm install` salió de la caché** ✅         | _"Eso: la imagen es de hace cinco días, pero su capa del `npm install` es de hace tres semanas. Docker reusa un paso mientras ese paso y **todo lo de arriba** sean iguales. En el Dockerfile de Nico, la etapa de build ya no tiene el `RUN apk add`: su `WORKDIR` quedó apoyado directo en la imagen base, una cadena que ninguna build anterior tenía. Desde ahí, nada salió de la caché: el `npm install` corrió de nuevo y trajo lo último."_ Then Lucía (the trigger is not the cause; Uri's side question, 2026-12-13): _"Pero ojo: el multi-stage fue el disparador, no el problema. Un `npm install` sin lockfile instala lo último que haya el día de la build. Cualquier cosa que rompa la caché (un cambio en el `package.json`, `--no-cache`, un server nuevo) habría traído la 2.4.0 igual, con una sola etapa. La caché no nos cuidaba: nos tapaba el problema."_ Then Nico, so that question 2 can be answered without knowing npm (Uri's side question, 2026-12-13: the right option needed a lockfile and `npm ci`, which the mission had not introduced): _"Eso es lo del `package-lock.json`: anota la versión exacta de cada librería, y por eso en mi notebook tengo la 2.3.1. `npm install` lo usa si lo encuentra; si no, resuelve de nuevo y trae lo último. `npm ci` instala exactamente lo que dice, y si no está, falla en vez de improvisar."_ → question 2 |
  | Porque Docker guarda qué versión de cada librería usaste | _"Docker no sabe nada de npm: guarda capas. Mirá cuándo se creó la del `npm install`."_                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
  | Porque la v1 se construyó con `--no-cache`               | _"Al revés 😉 Mirá en `docker history` la fecha de su capa del `npm install`."_                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

- **Question 2** (Lucía) _"¿Cómo hacemos para que la build no dependa de la caché? Fijate en el Dockerfile de Nico qué se copia antes del `npm install`."_ — options offered once the user read the clone's `Dockerfile` in this mission (`cat`, `grep` with a line of the build stage on screen): the answer stands on seeing what is copied before the install (D123).
- **Disabled text:** _"Vas a poder responder cuando hayas leído el Dockerfile de Nico (`cat Dockerfile` en el clon): ¿copia el `package-lock.json` antes del `npm install`?"_ (the evidence: `COPY package.json ./` with no lockfile before `RUN npm install`, which Nico's line has just made readable)

  | Option                                                        | Reply                                                                                                                                                                                          |
  | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Construir siempre con caché, para no perder la buena          | Lucía: _"Hasta el día que no esté (un server nuevo, una limpieza de disco) y te pase esto mismo."_                                                                                             |
  | Construir siempre con `--no-cache`, para enterarnos antes     | Lucía: _"Así te enterás antes, que no es poco. Pero cada build podría traer versiones distintas: el problema sigue."_                                                                          |
  | **Copiar el lockfile e instalar con `npm ci`** ✅             | Nico: _"Dale, lo subo ya: `COPY package.json package-lock.json ./` y `npm ci`. Así instala exactamente lo del lockfile, en mi notebook y acá."_                                                |
  | Volver al Dockerfile de una sola etapa, que salía de la caché | Lucía: _"Volvería a andar, hasta que algo rompa la caché: un cambio en el `package.json`, un server nuevo. El multi-stage solo la rompió; lo que trae otra versión es instalar sin lockfile."_ |

- **Closing:** Nico pushes `d2f6b18` (world effect). Lucía, by Act 4's save record: if A was built with the cache (the canonical case, and a jump into Act 5), _"Y fijate qué ironía: la imagen con el `.env` tenía la versión buena, porque salió de la caché 😅"_; if A was built with `--no-cache`, _"Y fijate qué ironía: la imagen con el `.env`, si salía de la caché, tenía la versión buena 😅"_ (Guard 8 ends.)
- **Hints:**
  1. _"Mismo código y misma variable: lo distinto está en la librería que arma la conexión. ¿Qué versión de `dbpool-lite` hay adentro de cada imagen?"_
  2. _"Qué versión de cada librería quedó adentro: `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite` (y lo mismo con `4f2a91c`). Y `docker history` de las dos: en la v1, la fila del `npm install`; en la v2 no está (fue en la primera etapa): mirá cuándo se creó la del `COPY` de `node_modules`."_
  3. _"La v2 tiene `dbpool-lite` 2.4.0 y la v1 la 2.3.1. El `package.json` pide `^2.3.0` (cualquier 2.x desde la 2.3.0) y el lockfile fija la 2.3.1, pero el Dockerfile no copia el lockfile antes del `npm install` (`cat Dockerfile`). En la v1, esa capa es de hace tres semanas (`docker history`): salía de la caché. En la etapa de build de Nico ya no está el `apk add`, así que nada de arriba coincidió con la caché y el install corrió de nuevo, con la 2.4.0 que salió ayer. Respuestas: «Porque su `npm install` salió de la caché» y «Copiar el lockfile e instalar con `npm ci`»."_
- **Reactions:** **looked at the running container:** `docker exec lumen-api npm ls …` before the v2 was seen (the v1, running; it counts as the look at the v1, as an interactive `docker exec -it lumen-api sh` with `npm ls` inside does: Uri's feedback, 2026-12-13, an `exec` is the natural way to look inside the image that is running). Lucía: _"Ese es el contenedor de la v1: esa ya la tenés. La v2 ya no corre, así que no hay dónde hacer `exec`: para mirarla, `docker run --rm` con su imagen."_ Once, only before the state step. Act-wide ones; guard 8; guard 7's M5.3 form.
- **Guidance reactions** (Uri's playtest, 2026-12-11: he compared variables, `inspect`, `history` and the files and did not find the library; a user who does not know npm needs the path narrowed by what they try, not by the answer). Each once, only before the state step:
  - **Looked at the variables** (`docker inspect` of anything, or `env`/`printenv` in a container or a `run`/`exec`): Lucía: _"Las variables están bien: las dos versiones reciben `DB_HOST=db` del mismo `.env`. El valor llega; lo que cambió es qué hace `dbpool-lite` con él."_
  - **The v2's history** (a `docker history` of an image built from `c5a09f3` in this mission, no version seen yet): Lucía: _"Fijate la fila del `node_modules` de la v2: es de esta mañana. Las librerías se instalaron hoy. ¿Qué versiones quedaron adentro?"_ (It does not mention the v1's date: that is question 1.)
  - **Three minutes with no version seen:** Lucía: _"Una pista: `npm ls dbpool-lite` adentro de una imagen te dice qué versión trae. Para una imagen que no está corriendo: `docker run --rm <imagen> npm ls dbpool-lite`."_
- **Manual:** `build-cache-lockfile` — _"La caché y el lockfile"_.

### Act 5 challenge — "La v2, ahora sí" _(unguided)_

- **Type:** challenge.
- **Trigger:** Lucía, after M5.3's closing.
- **Goal:** deploy the fixed v2 end to end, without command help, **proving first** that the new image has neither of the day's two problems.
- **Guide text** (Primer Día, Misión tab): _"Deployá la v2 arreglada. Sin sorpresas."_ (Terse on purpose, D124.)
- **Validation:** the tag question answered (gated, below); the API _deployed with `d2f6b18`_ (API and worker) and `healthy` (with or without `--wait`); a Browser purchase with 201 after the new `lumen-api` started; Caro's question answered.
- **Map:** as in the act.

**Executable detail**

- **Chat:**
  1. _"Nico ya subió el arreglo. Deployá la v2 vos, de punta a punta, sin ayudita 😉"_
  2. One message that is also question 1 (Uri's feedback, 2026-12-12: the task and the question repeated the same point, as in Act 4's challenge): _"Antes de pasarme el tag, demostrame que esta no tiene ninguno de los dos problemas de hoy. Cuando esté, ¿qué tag pongo?"_
- **Terminal outputs:** `git pull` → `api/Dockerfile | 4 ++--`, `1 file changed, 2 insertions(+), 2 deletions(-)` (same layout as Act 4's challenge); C's build (`transferring dockerfile: 420B`; `CACHED [build 2/6] WORKDIR /app`, `[build 3/6] COPY package.json package-lock.json ./`, `[build 4/6] RUN npm ci` about 18 s, the final stage's first three steps `CACHED`); `docker run --rm lumen-api:d2f6b18 ls -la /app` (no `.env`) and `… npm ls dbpool-lite` (`` `-- dbpool-lite@2.3.1 ``).
- **Question 1** (Lucía, chat line 2) — gate: an image _built from `d2f6b18`_ exists (built after the trigger) **and**, after the trigger, the user _looked inside_ it (no `.env` listed) **and** saw its `dbpool-lite` version (`npm ls` or the module's `package.json`). Correct: `d2f6b18` (computed from `HEAD`). Disabled text: _"Primero, la prueba de que está limpia y trae la librería del lockfile."_ On a correct answer: _"Anotado. Dale."_ (world effect: `API_TAG=d2f6b18`). Conceptual hint: _"Los dos problemas de hoy: algo que no tenía que entrar, y una librería que no era la del lockfile. Mirá adentro de la imagen nueva."_

  | Option           | Lucía's reply when wrong                      |
  | ---------------- | --------------------------------------------- |
  | `c5a09f3`        | _"Esa es la que falló. ¿Trajiste el cambio?"_ |
  | `latest`         | _"😅"_                                        |
  | `4f2a91c`        | _"Esa es la que corre."_                      |
  | **`d2f6b18`** ✅ | —                                             |

- **Deploy:** with `.env` updated, `docker compose up -d --wait api worker` recreates API and worker on `d2f6b18`; `lumen-api` `healthy` 30 s after start; exit 0 after about 34 s (act4-27). Without `--wait`, or with plain `--wait` (the act-wide reaction, shortened to its first sentence), it is valid: the state counts.
- **Question 2** (Caro, in «Tickets», sent when the API is _deployed with `d2f6b18`_ and `healthy`) _"Me dijo Lucía que salió la v2 🎉 ¿Anda todo? ¿Ya puedo contarle a Ventas?"_ — options offered once a Browser purchase got 201 after the new `lumen-api` started. Hint: _"Caro no pregunta por contenedores: pregunta si un cliente puede comprar."_

  | Option                              | Caro's reply                                                                                  |
  | ----------------------------------- | --------------------------------------------------------------------------------------------- |
  | Sí: ya corre el tag `d2f6b18`       | _"🙈 ¿Eso es que sí?"_                                                                        |
  | **Sí: probé una compra y salió** ✅ | _"¡Genial! Le aviso a Ventas 🙌 El campo del cupón en la web sale la semana que viene, ¿no?"_ |
  | Sí: Compose dijo que está `Healthy` | _"Ni idea qué es eso 😅 ¿Pero se puede comprar?"_                                             |

- **Reactions** (short, no commands): **Built without pulling** (a build while `HEAD` is still `c5a09f3`): _"¿Trajiste el arreglo de Nico?"_ Once. **Unhealthy again** (somehow `c5a09f3` deployed): _"Esa es la de antes 😬"_ Once. **Worker still elsewhere:** _"¿Y el worker?"_ Once. Guard 7 in its challenge form. Act-wide ones.
- **Closing** (Lucía, after Caro's reply): _"Ahora sí 👌 La v2 en producción, con nombre y apellido: `d2f6b18`."_

**End-of-act state** (canonical, for the act after this one): `lumen-api` and `lumen-worker` on `lumen-api:d2f6b18` (`healthy`); **`lumen-migrations` still on `lumen-api:4f2a91c`**, `Exited (0)` since Tuesday, because Lumen's deploy command names `api worker` (it is recreated on `d2f6b18` by the next plain `up -d`, harmlessly: no pending migrations); `.env` `API_TAG=d2f6b18`; images `4f2a91c` (and `latest`), `9c1d2e0`, `c5a09f3`, `d2f6b18`; clone at `d2f6b18`.

**Act close: the Wiki update**

Same mechanics as the MVP close (section 4): Lucía applies the data fixes herself; the user writes two runbook rows with options; each correct answer edits the Wiki (highlight for 5 s if open; "Última edición: hace unos segundos"). **Guide text** (Primer Día, Misión tab; D151): _"Ayudala a Lucía a sumar a la wiki lo que aprendiste hoy."_ **Where the rows go** (D151): each new runbook row is appended as **the table's last row**, in the order answered: W7 after W4's row, W8 after W7's.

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
- **Primer Día** (outside the story) shows the act card: _"Acto 5 completo · Deploy con red"_, the list _"Lo que aprendiste"_ with the act's Manual entries, and buttons _"Repasar el Manual"_, _"Ir al Playground"_ (from now on the Playground starts at Act 5's end, D126) and _"Seguir: Acto 6 — ¿Dónde están los pedidos?"_ (shown as _"Próximamente"_ until Act 6 is implemented).

**Unlocked concepts (Act 5):** `compose-wait`, `rollback-by-tag`, `compose-interpolation`, `build-cache-lockfile`.
**Estimated length** (novice): intro and Lucía's `API_TAG` lines 1 min; M5.1 about 5 (the ~95 s wait, filled by Lucía's line and Caro's complaint; the question; the logs); M5.2 about 4 (rollback of ~34 s, `config`, two questions, check); M5.3 about 5 (`npm ls` twice, two `history`, the Dockerfile, two questions); challenge about 5 (pull, build of ~30 s, two looks inside, tag, deploy of ~34 s, purchase, Caro); Wiki close 2. **Total 20 to 22 minutes.** Trims if the playtest runs long: M5.3's question 2 can become Nico's line; W8 can be applied by Lucía.

### The Playground after Act 5

The second milestone of D126 (D162). Same rules as the first (section 4, "Playground"): no missions, hints, reactions or guards; the Map fully revealed (Acts 4 and 5's pieces included: the build bench, layer stacks, tag chips, health dots); every Manual entry from the Prologue to Act 5; "Reiniciar el servidor" and "Salir del Playground".

- **Initial state:** Act 5's canonical end (above, "End-of-act state"), pinned at **Thursday 11 December, 15:30:00** (after the challenge's build of `d2f6b18` at 15:06:31 and its deploy, so every timestamp the user can see is in the past; the clock then runs in real time). Only the notebook and prod-01: staging-01 does not exist yet (it is set up on Thursday night, Act 6). `lumen-api` and `lumen-worker` on `d2f6b18` (`Up 21 minutes (healthy)` and `Up 21 minutes`); `lumen-migrations` `Exited (0)` on `4f2a91c` since Tuesday; the clone at `d2f6b18` with no `api/.env`; images `4f2a91c` (and `latest`), `9c1d2e0`, `c5a09f3`, `d2f6b18`, and BuildKit's cache from the day's builds; `.env` `API_TAG=d2f6b18`; the Wiki W1–W8. Nobody runs anything on its own; the store's traffic continues.
- **Primer Día strip:** _"Playground: prod-01 como quedó al final del Acto 5, con la v2 andando. Probá lo que quieras: acá nada llega a los clientes. «Reiniciar el servidor» lo deja como al final del Acto 5."_
- **Ideas strip:** _"Ideas para probar: deployá la `c5a09f3` con `--wait` y mirá cómo queda `unhealthy`; después volvé · `docker build --no-cache` y compará el tiempo · `docker history lumen-api:d2f6b18` · `docker run --rm lumen-api:c5a09f3 npm ls dbpool-lite`"_.
- **What the ideas do in the world:** `API_TAG=c5a09f3 docker compose up -d --wait api worker` replays M5.1's ~95 s wait and the `unhealthy` exit, and the store's catalog error until the user rolls back (nobody complains: Caro is silent in the Playground); `--no-cache` runs every step (about 45 s, the challenge's figure in Act 8); the rest are Act 4 and 5's outputs.
- **Reset confirmation:** _"¿Volver al estado del final del Acto 5? Se pierde lo que hiciste en el Playground."_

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
- **D118** _Playground unchanged:_ it still starts from Act 3's end; both acts' cards keep the button. _Why:_ the coordinator's call; logged as pending. (Superseded in iteration 9 by D126.)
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
> **Disparador y causa.** En Lumen, lo que rompió la caché fue el Dockerfile multi-stage nuevo: es el **disparador**, lo que explica por qué se reinstaló justo ahora. La **causa** es otra: instalar sin lockfile. Con una sola etapa habría pasado igual el primer día que algo rompiera la caché, así que volver atrás no lo arregla; lo arregla el lockfile.
>
> **El lockfile.** `package-lock.json` anota la versión exacta de cada dependencia. `npm install` lo usa si lo encuentra, pero en la imagen solo está si el Dockerfile lo copia. **`npm ci`** instala exactamente lo que dice: si el lockfile no coincide con el `package.json`, falla en vez de improvisar, y nunca lo modifica. Para que funcione, el lockfile tiene que estar en la imagen **antes** del `npm ci`.
>
> **Cómo leer `docker history`.** Una fila por capa, de la última a la primera. CREATED dice cuándo se hizo cada capa, y la fila de arriba, cuándo se armó la imagen. Si una capa es más vieja que la imagen, salió de la caché: en la v1, armada hace cinco días, la del `npm install` es de hace tres semanas, así que sus librerías son las de ese día. En una imagen multi-stage, el `npm install` fue en la primera etapa y no aparece: lo que se ve es el `COPY` de `node_modules`, y su fecha dice cuándo se instalaron. Para ver qué versión quedó adentro: `docker run --rm <imagen> npm ls <paquete>` (o `docker exec` si está corriendo).
>
> «En mi máquina anda» casi siempre quiere decir «en mi máquina hay otras versiones». La imagen que probás tiene que ser la misma que deployás: si reconstruís, es otra.

---

## 7. Commands the simulator must support (Acts 1 to 9)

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
  - **`--help` of every simulated command** (Uri, 2026-12-10: "no explica para qué sirve cada uno"): the CLI's format, with the real usage line, description, aliases and option texts (docs.docker.com/reference/cli), listing only the options that work in the scenario, then the line `simulador: ayuda recortada: la real lista más opciones; acá están las que funcionan en este escenario`. Management commands (`docker compose`, `network`, `volume`, `system`) list their working subcommands the same way. In English, as Docker prints it. Replaces the old `simulador: la ayuda completa de … todavía no está disponible` lines.
  - Global options: `-p` names the project, but commands that need the file (`up`, `config`) still look for `compose.yaml` and fail without it (reference act2-13), while `ps`, `logs` and `restart` work with `-p` alone (reference act2-14). `--project-directory <dir>` must be parsed (not implemented yet): it sets where `compose.yaml` and `.env` are looked for.
  - Errors: `no such service: <name>` (reference 34), `no configuration file provided: not found` (references 33 and act2-13).
- **IP rule (simulator):** every container that starts on a network (prod's project network: `lumen_default` until Act 7's challenge, `lumen` after it, D211) gets the **lowest free** address of that network; stopping or removing it frees the address. This gives Monday's `.5` → `.4`, the api's `.4` again in M2.3, migrations' `.5` while it runs and the worker's `.5` in the challenge (world details).
- **Recreation (simulator):** the old container is removed and a new one created from the current configuration: new ID, the lowest free IP on the project's network (the file's, which may differ from the old container's, D211), empty logs that start with the app's start-up, `RestartCount` 0, health `starting` for 30 s and then `healthy` (API). During the ~4 s of the recreation the API is not reachable (nginx answers 502).
- **Shell:** `2>&1` before a pipe (the only redirection supported; the others keep the honest message). `$?` (and `${?}`) with the last exit code, on the same line or the next one; `grep -A/-B/-C N` with GNU's context format (`-` after the name and number on context lines, `--` between groups; `invalid context length argument` on a bad number). Both added after the B5 playtest: they are the usual way to check a command and to read a `compose.yaml` block. Editors (`nano`, `vim`, `vi`, `sed`, `tee`) keep their "not available in this simulated terminal" message: Lucía edits `.env`.
- **World effects from the engine:** a mission trigger can edit a host file (`/srv/lumen/.env`), updating its content and modification time.
- **Browser:** the store's «Comprar» button (`POST /api/checkout`) with its confirmation and error states, and the `store.checkout` event.
- **Engine, Act 2:** the three guards (`compose down`, `up` without `-d`, data and things outside the incident) with the Terminal line `simulador: Lucía te frenó antes de que corriera: no se ejecutó.` and exit code 1 for the whole line; "restarted in place" and "recreated with the change" (with the Compose service label) as state conditions; timed reactions (M2.3's 45 s and 60 s, the 30 s store-down check); questions asked by Caro in her own conversation; mission completion that depends on a branch (M2.3) or on a question plus state (the challenge); Primer Día's envelope strip (removed with the Map's comparison cards, 2026-12-10).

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
  - `exec redis redis-cli …`: a TTY unless stdout is not a terminal (`docker compose exec redis redis-cli llen queue:emails | grep …` gets the bare value; D161, from `cmd/compose/exec.go`). `-T` still disables it explicitly (needed for redirected stdin).
- **Shell:** `dmesg` on prod-01 → `dmesg: read kernel buffer failed: Operation not permitted`, exit 1 (captured on Ubuntu 24.04, C9-07). `curl` on the prod-01 host (`-s`, `-i`, `-I`, `-o /dev/null -w '%{http_code}'`): `http://localhost:<port>` and `127.0.0.1` reach whatever is published on that host port, `0.0.0.0` and `127.0.0.1` bindings alike (the page of act3-27 for `status`); nothing published: `curl: (7) Failed to connect to localhost port <port> after 0 ms: Couldn't connect to server`, exit 7 (⚠️ wording of the curl in Ubuntu 24.04; act3-34's `Could not connect to server` is a newer curl); a published port with nothing listening inside: refused too (act3-34).
- **Apps (chapter):** the worker's invoice batch (memory curve, `Processing invoice batch (5000 items)...`, `Invoice batch done: 5000 invoices`), its email backlog (`Sent 25 order confirmation emails` every 5 s until `queue:emails` is empty, then the 15-minute cycle), the API pushing one item to `queue:emails` per paid order, and the per-container memory, CPU and PIDS values of "World details for Act 3".
- **World effects from the engine:** the M3.4 trigger edits `/srv/lumen/compose.yaml` (`mem_limit: 256m` → `512m`, modification time); the MVP close edits the Wiki page (W1 and W2 at Lucía's message, W3 and W4 at the user's answers; four blocks and its "Última edición").
- **Browser:** `http://prod-01.lumen.example[:port]` reaches the container published on that host port (port 80 → `lumen-web`); the nginx welcome page (act3-27's text for `nginx:latest`, the 615-byte one for the `1.27` tags); error pages for a refused connection (also a published port with nothing listening inside, a port published only on `127.0.0.1`, and `localhost`), an unknown host (`prod-01`) and HTTPS on a plain port. Each load is an `http.request` event to the container (its access log gets the line).
- **Map:** the loop (blink, countdown, ↻ pulse), the restart counter, the memory bar and its explosion, the `queue:emails` counter with its flows, the host sockets and the standalone container's box outside the project frame.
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
- **docker build** (`docker buildx build` and `docker image build` as aliases): context argument required (missing: `ERROR: docker: 'docker buildx build' requires 1 argument`, a blank line, `Usage:  docker buildx build [OPTIONS] PATH | URL | -`, a blank line, `Run 'docker buildx build --help' for more information`, exit 1, act4-24); no `Dockerfile` in the context: the plain lines `#0 building with …`, `#1 [internal] load build definition from Dockerfile`, `#1 transferring dockerfile: 2B done`, `#1 DONE 0.0s`, then `ERROR: failed to build: failed to solve: failed to read dockerfile: open Dockerfile: no such file or directory`, exit 1 (act4-23). Flags: `-t`/`--tag` (repeatable; `repo` alone means `repo:latest`), `-f`/`--file <Dockerfile>` (`-f /srv/build/lumen/api/Dockerfile` is only valid with the `api/` folder as context; with another context the `COPY package.json` step fails with `ERROR: failed to build: failed to solve: failed to compute cache key: … "/package.json": not found`, exit 1, ⚠️ not captured), `--no-cache`, `--pull` (no new base during the day: same result), `--progress=plain|tty|auto|quiet` (`quiet`, also `-q`: only `sha256:<64-hex>` on stdout, act4-06). BuildKit TTY view in the Terminal (live redraw, 80 columns, blue for finished lines; final frames of sections 5 and 6) and the plain output without a TTY (act4-03's layout); all on stderr. The cache rule of the technical notes (same instruction and inputs on a cached parent), per-stage labels for multi-stage with the shared `FROM` once, `.dockerignore` applied to the context (`transferring context: 2B` without one, `68B` with Lumen's). **Every build is a new image ID**; a build with `-t` over an existing tag **removes** the previous image if that tag was its only name (not untagged; a container still using it keeps running and `docker ps` shows its IMAGE as the short ID; act8-23, D165: **fix in the B8 simulator**, which left it untagged); without `-t`, `naming to moby-dangling@sha256:…` (act4-06) and the image is `<untagged>`. Each built image records its origin (context folder, commit) for the engine. `RUN npm run build`'s output lines in plain mode (`> lumen-api@1.0.0 build`, `> tsc -p tsconfig.json`).
- **docker history** `<image>` (alias `docker image history`; `--no-trunc`, `-H` default): columns `IMAGE CREATED CREATED BY SIZE COMMENT`, `<missing>` for non-top rows, `# buildkit` suffix on `RUN`/`COPY` rows, `EXPOSE 3000/tcp`, cached rows with their original age and config rows with the age of the row below, multi-stage images showing only the final stage with `COPY /app/… ./…` rows, the base's rows as captured (act4-10, act4-12, act4-18).
- **docker images / image ls:** the new images in Engine 29's view; `docker images <repo>`, `--filter reference=…` keep the same view (act4-08); untagged images only with `-a` or `--filter dangling=true`, as `<untagged>` (act4-07); `U` only for images used by a container. `node:20-alpine` is never listed.
- **docker tag** `<src> <target>` (alias `docker image tag`): no output, exit 0; moves or creates the tag. Moving an image's only tag leaves that image `<untagged>` (act8-23).
- **docker exec** inside a running `lumen-api` container: `npm ls [pkg]` (same format as in `docker run`; the M5.3 reaction for the running v1).
- **docker rmi / image rm** of images built during the day: `Untagged: …` / `Deleted: sha256:…` (act4-20); only `Untagged:` when another tag remains; by ID for an untagged one; the conflict error when a container (even stopped) uses it; guard 3 for rollback images, guard 8 (Act 5) for `c5a09f3`.
- **docker run** with a `lumen-api` image: a command after the image overrides `CMD` and runs through node's `docker-entrypoint.sh` (executables run as is, act4-13); `--rm`; `--entrypoint <cmd>` (act4-15); `-it … sh`. Inside the images: `ls` (BusyBox format), `cat`, `sh`, `npm ls [pkg]` (npm's ASCII tree and a trailing blank line, act4-21), `node -v` (`v20.x`, implementation data). Without a command: the API starts outside `lumen_default` and logs `getaddrinfo ENOTFOUND db` every 5 s (attached without `-d`, `Ctrl+C` stops it; `-d` runs it in the background).
- **docker push:** act4-25's lines, collapsed to one `<12-hex>: Waiting` per layer, then `push access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed`, exit 1.
- **Not simulated (honest messages, exit 1):** `docker save`, `docker load`, `docker builder prune` (guard 3 in the acts; in the Playground, `todavía no está disponible`), `docker buildx` subcommands other than `build`, `docker build --secret` (`todavía no está disponible`; the Manual mentions it).
- **World effects from the engine:** Nico's push of `c5a09f3` (end of M4.2); Lucía's deletion of `api/.env` (Act 4's close).
- **Map:** the build bench (with the greyed, then crossed-out, `.env` node), layer stacks (cached/new, multi-stage), the leaked-file chip (pinned once the stack is there), tag chips and their moves, untagged nodes (builds without `-t`, `docker tag` moves) and fading nodes (an image whose only tag a `build -t` took), the staging ghost.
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
- **Map:** the `API_TAG` link (no value), health dots and the `--wait` hourglass (failed, cut), the transient override chip, dependency chips.
- **Engine, Act 5:** guard 7 in its Act 5 form and guard 8; "API deployed with `<tag>`" (API **and** worker) and "what Compose would deploy" as state conditions; gates that exclude commands run with a shell override or export in effect (M5.2); a mission branch triggered by state before its question (M5.1's early rollback, with a character's quoted evidence); state steps that replace questions (M5.1, M5.3); a question whose correct option is computed from the clone's `HEAD`; a challenge gate made of several state conditions (looked inside, saw a dependency's version); reactions on shell-session state (`export`).

**Added for Act 6 (iteration 9).** Details and outputs in section 9 (snapshot, missions, technical notes, capture plan C6). Items marked ⚠️ there are implemented as written and adjusted when the C6 captures land.

- **World: a second host, `staging-01`** (D129): its own Docker daemon (containers, images, volumes, networks, files), Ubuntu welcome, prompt `dev@staging-01:~$`; reached with `ssh staging-01` (interactive or one-shot) from the notebook only (from prod-01: the resolve error, exit 255). Its `/srv/lumen` (compose with the seed bind, `.env`, `seed/01-catalogo.sql`), `/srv/backups`, images. The Terminal, the engine and the Map all know which host a command ran on. `ssh` to any other name: `ssh: Could not resolve hostname <name>: Temporary failure in name resolution`, exit 255.
- **Daemon: volumes.**
  - Named volumes (Compose's `<project>_<key>` with Compose labels; `docker run -v <name>:<path>` creates one without labels) and **anonymous volumes** (64-hex names) created for every image `VOLUME` path with no mount: `mysql:8.0` (`/var/lib/mysql`), `redis:7.2` (`/data`) (D134). `CreatedAt`, `Driver` `local`, `Mountpoint` `/var/lib/docker/volumes/<name>/_data`, `Labels`, `Options` `null`, `Scope` `local`; anonymous ones carry `com.docker.volume.anonymous` (captured, act6-05).
  - Bind mounts (`Type` `bind`, `Source` a host path, `:ro` → `RW` false).
  - Lifecycle exactly as `volume-lifecycle` (section 9): `compose down` keeps volumes; `down -v` removes the project's named volumes declared in the file and its containers' anonymous ones; Compose recreation carries anonymous volumes to the new container; `docker rm` keeps volumes, `rm -v` / `run --rm` remove the container's anonymous ones; a container's data in a volume survives its removal.
  - Each volume has a size (for `system df`) and **contents** the apps read: MySQL's data directory (initialized or empty) and Redis's last save.
- **docker:**
  - `volume ls` (`-q`, `-f dangling=true`), `volume inspect <v…>` (JSON array, section 9), `volume rm <v…>` (prints each name; in use: `Error response from daemon: remove <v>: volume is in use - [<full container id>]`, exit 1, captured; missing: `Error response from daemon: get <v>: no such volume`, exit 1, ⚠️ not captured), `volume prune [-a] [-f]` (prompt `WARNING! This will remove anonymous local volumes not used by at least one container.`, with `-a` `… all local volumes …`, then `Are you sure you want to continue? [y/N] `; D148's prompt mechanics; `N`: nothing more, exit 0; anonymous unused only, `-a` all unused; `Deleted Volumes:`, the names, a blank line, `Total reclaimed space: …`; guard 3's rule for `-a`; all captured, C6-13), `volume create` (`todavía no está disponible`).
  - `inspect` fields: `.Mounts` (section 9's format), `.Config.Volumes` of images.
  - `run -e VAR=value` (repeatable), `-v <name>:<path>`, `-v <host path>:<path>[:ro]`; `run` of `mysql:8.0`: MySQL's init (about 15 s, the log lines of section 9), the uninitialized-password failure (`Exited (1)`); an unknown image name: `Unable to find image '<img>' locally`, `docker: Error response from daemon: pull access denied for <repo>, repository does not exist or may require 'docker login'`, a blank line, `Run 'docker run --help' for more information`, exit 125 (captured, C6-15). The simulated registry also has `alpine` (`latest` and `3.20`, act3-21-style pull lines; used in Act 7).
  - `exec -i` (stdin attached: the host's redirected input or pipe reaches the process); `exec -it` with redirected stdin: `cannot attach stdin to a TTY-enabled container because stdin is not a terminal`, exit 1 (captured, C6-11); `exec -t` with redirected stdout: stderr merged into stdout, CRLF line endings (captured); `exec` without `-i` and a redirected stdin: the process reads nothing (C6-10).
  - `cp <container>:<path> <host path>` (container to host only; exit 0; without a TTY nothing is printed, captured; in the Terminal `Successfully copied <size> to <dest>`, ⚠️ C6-12). Host to container: `todavía no está disponible`.
  - `rm -v`, `rm -fv`.
- **Inside the `mysql:8.0` containers** (D137): `sh -c '…'` with `$VAR` expansion from the container's environment and `exec`; a `>` inside the string writes in the container (writable layer, or the volume under `/var/lib/mysql`); to a folder the container lacks: `sh: line 1: <path>: No such file or directory`, exit 1, the command not run, no file (bash 5.1 as `/bin/sh` on Oracle Linux 9; ⚠️ not captured, C6-18); `mysqldump` with `-u`, `-p<pass>`/`-p"$VAR"` (empty `-p`: `Enter password: mysqldump: Got error: 1045: Access denied for user 'root'@'localhost' (using password: NO) when trying to connect` on one line, exit 2, C6-03; a non-root user: the `PROCESS` tablespaces line on stderr, the dump completes), `--single-transaction`, `--databases <db…>`, `--all-databases`, `--no-data` (schema only), writing a dump with the header and footer of section 9 and the password warning on stderr; `mysql` with `-u`/`-p`, an optional database argument, reading SQL from stdin (a dump: restores it; a tainted dump: `ERROR 1064 (42000) at line 3: …`, C6-05), and `-e "<query>"` for `SELECT COUNT(*) FROM [lumen.]orders|products|customers`, `SHOW DATABASES`, `SHOW TABLES` (batch format without a TTY, MySQL's boxed table with `-it`, C6-06; a missing database: `ERROR 1049 (42000) at line 1: Unknown database '<db>'`, exit 1, C6-10); any other query: `simulador: esa consulta todavía no está disponible: probá con SELECT COUNT(*) …`, exit 1. Before the server is ready: `ERROR 2002 (HY000): …`. Interactive `mysql` (no `-e`, no input): the honest simulator message of section 9. `ls`, `rm`, `cat` inside (`/tmp`, `/var/lib/mysql`).
- **Shell** (D136): redirections `>`, `>>`, `<`, `2>`, `2>&1`, `2>/dev/null`, `&>` on simple commands and at a pipeline's ends; the target file is created (or truncated) before the command runs, as bash does (so a failed dump leaves a 0-byte file); `>` onto a directory: `bash: <path>: Is a directory`, exit 1; a non-writable path: `bash: <path>: Permission denied`, exit 1. `head [-n N | -N]`, `tail [-n N | -N]`, `wc [-l]`, `ls -lh` (human sizes as GNU's `ls`: `46M`), `du -h [-s]`, `df -h [path]`, `date [+%F]` (so `lumen-$(date +%F).sql` works), `rm <file>` (own files only), `cat file | <cmd>` pipes into `docker exec -i`. `gzip`/`gunzip`/`scp`/`rsync`: `todavía no está disponible`.
- **docker compose:** `exec` allocates a TTY **unless stdout is not a terminal** (D161, `cmd/compose/exec.go`; captured, C6-04: `compose exec db … > file` gives a clean dump); `-T` disables it explicitly and is needed for redirected **stdin** (`compose exec db mysql … < file` typed in a terminal without `-T` gets C6-11's refusal). `down -v` (only as a world effect on staging; guard 1 for the user): `Container … Removed` lines, then `Volume lumen_dbdata Removing`/`Removed` interleaved with `Network lumen_default Removing`/`Removed`, and the anonymous volumes of the project's containers removed too (captured, C6-17).
- **Apps (chapter):** MySQL's tables as counts that grow with the store's traffic (prod) or with Caro's orders (staging); a database initialized from the seed; the migrations' retry lines while the database initializes (`Waiting for database (n/30)`); the API reconnecting on its own.
- **Browser:** `https://staging.lumen.example` (the store with a _"STAGING"_ ribbon, backed by staging-01's containers; error state while its database initializes).
- **World effects from the engine:** Caro's 12 orders, Nico's staging wipe (a `down -v` + `up -d` on staging-01, with its lines in staging's container logs), the Act 6 Wiki edits (W9–W11).
- **Map:** the host switch and staging-01's frame; the storage shelf (cylinders, bind folders, dashed mount edges, writable slabs); volume age badges; the ghost volume; the host's file strip with dump nodes; the restore test's box, arrow and count chips.
- **Engine, Act 6:** host-scoped state conditions and gates; dumps as world objects with source, snapshot, location and validity; "restored into `<container>`"; gates that read counts from output; a world effect triggered by a state condition with a delay (Nico's wipe 20 s after a valid backup); guards 5 and 6; a mission completion with a cleanup condition over containers **and** volumes (M6.3).

**Added for Act 7 (iteration 9).** Details in section 10 (snapshot, missions, technical notes, capture plan C7; captured in round 2, Compose 5.8.0).

- **World:** the monorepo's root `compose.yaml` and `recos/` folder; images `lumen-api:7b3e5a0`, `lumen-recos:7b3e5a0`, `lumen-recos:dev` and two untagged `lumen-api` images (Nico's builds without `-t`, D165); the stray `lumen-recos-1` (project `lumen`, `working_dir` `/srv/build/lumen`); commits `a41c6d2`, `7b3e5a0` and, during the act, `5f0d9e3` (authors and dates in section 10, D153).
- **Daemon: networks.** User-defined bridge networks with an IPAM subnet, endpoints per container (IP, MAC, endpoint ID), Compose's aliases (service name and container name); the embedded DNS answering on those networks; the default `bridge` without name resolution (names there go to the host's resolvers: `NXDOMAIN`). `docker network ls`, `docker network inspect <net>` (JSON, `-f` templates over `.Containers`), `docker network rm` (with endpoints: `Error response from daemon: error while removing network: network <net> has active endpoints (name:"<c>" id:"<12-hex>", …)` listing every endpoint, then `exit status 1`, exit 1, C7-07 captured; unused: prints the name, exit 0, also when the only references left are stopped containers, which then cannot start; ⚠️ C7-18 for the capture), container IPs assigned per network from state (lowest free address after the gateway; never fixed in the content), `connect`/`disconnect` (guard 3 in the acts; in the Playground, real), `prune` (guard 3), `create` (`todavía no está disponible`). `run --network <net>`.
- **docker compose:**
  - **Project name** by precedence `-p` > `COMPOSE_PROJECT_NAME` > `name:` > the file's folder name (lowercased, invalid characters stripped); every Compose command scopes by it.
  - **Orphans:** containers of the project whose service is not in the file. The warning on `up`, first, before any container line, listing the orphans in the daemon's list order, no brackets: plain `time="<RFC3339>" level=warning msg="Found orphan containers (<a>, <b>) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up."`; in a terminal `WARN[0000] Found orphan containers (…) for this project. …` with `WARN` in yellow (C7-02 captured). `--remove-orphans` (guard 7 in Act 7; real in the Playground).
  - **`ps` lists orphans by default** (`--orphans=false` hides them): from either folder of a shared project it lists the whole project (C7-03 captured).
  - **`down` on a network still in use:** removes the file's containers, then ` Network <net> Removing` and ` Network <net> Resource is still in use`, exit 0; orphans are left running (C7-01 captured, D158). With nothing of the project to remove: **no output**, exit 0, plain and TTY (C7-11 captured).
  - `up -d <services>` creating missing dependencies (C7-12 captured; in the `--wait` phase every waited container, healthcheck or not, prints `Waiting` → `Healthy`); adopting a same-project, same-service container from another folder by its labels and recreating it: `Container <old> Recreate`/`Recreated` under the old name, then `Starting`/`Started` under the new one (C7-05 captured); `ls` with several config files per project (`NAME`/`STATUS`/`CONFIG FILES` padded to 20, files comma-joined in no fixed order, C7-04 captured); `config --services`.
  - Adding `name:` equal to the current project name recreates nothing (`Running` lines, C7-06 captured).
  - **Top-level `networks:`** (D211): `networks: default: name: <net>` names the project's default network (used as is, no project prefix; services without `networks:` attach to it); `docker compose config` shows the block. On `up`, a network of the file that does not exist is created first (` Network <net> Creating`, ` Network <net> Created`; ⚠️ C7-17) with the labels `com.docker.compose.project`, `com.docker.compose.network: default`, `com.docker.compose.version` and `com.docker.compose.config-hash`; the next free subnet (computed, never in the content). The top-level network name is **not** in the service's config hash. **The network check applies only to running containers** (Compose v5.0.0, `mustRecreate`): a running container of the plan whose networks differ from the file's is recreated onto it, even with an unchanged hash, dependencies of a named `up` included; an **exited** container with an unchanged hash is **started on the network it was created on**; one with a changed hash is recreated as usual. Containers outside the plan stay where they are. The old network is never removed by `up`. **Starting a container whose network no longer exists fails:** ` Container <name> Starting`, then `Error response from daemon: failed to set up container networking: network <64-hex> not found` (⚠️ wording, C7-18), exit 1; only a recreation fixes it. Another project's file that declares the same network name (not `external`) joins it after the warning `a network with name <net> exists but was not created for project "<project>"` and `Set \`external: true\` to use an existing network`(⚠️ layout, C7-18); under a different key, an error on the`com.docker.compose.network` label.
  - **`up --no-recreate`** (D211): never recreates; creates only missing containers.
  - **Reachability by network:** a container resolves and reaches another only if they share a network; Lumen's nginx resolves `api` through `127.0.0.11` every 10 s (section 2), so `lumen-web` on a network without `api` answers 502 to `/api/…` and the store shows its catalog error state (⚠️ C7-17 for nginx's error-log line).
- **docker:** `start` of a missing container: `Error response from daemon: No such container: <name>` then `failed to start containers: <name>`, exit 1; `restart`: only the daemon line, exit 1 (C7-13 captured). `exec` of a missing binary: `OCI runtime exec failed: exec failed: unable to start container process: exec: "<bin>": executable file not found in $PATH`, exit 127 (C7-10).
- **Inside containers:** `getent hosts <name>` (musl: `<ip>        <name>  <name>`; nothing and exit 2 when unresolved, captured), BusyBox `nslookup <name>` (on user networks: `Server:		127.0.0.11`, `Address:	127.0.0.11:53`, blank, `Non-authoritative answer:`, blank, `Non-authoritative answer:`, `Name:	<name>`, `Address: <ip>`, blank, exit 0; on `bridge`: the host's resolver and `** server can't find <name>: NXDOMAIN` twice, exit 1; captured), `wget -qO- <url>` (refused: `wget: can't connect to remote host: Connection refused`, exit 1, captured), `curl` in the API images (`-s`, `-f`, `-i`) to any container on the same network by name or IP (refused: `curl: (7) Failed to connect to <host>:<port> after 0 ms: Could not connect to server`, exit 7); `printenv [VAR]`.
- **Shell:** `docker-compose` → `docker-compose: command not found`, exit 127.
- **Apps (chapter):** recos (`/health`, `/recs?product=<id>`, its catalog refresh and its `ENOTFOUND api` warning when the API is missing); the API v2.1 (`7b3e5a0`): product pages call `RECOS_URL`, `ECONNREFUSED 127.0.0.1:4000` and 500 with `localhost`, four recommendations when reachable; the worker unchanged; the migrations on `7b3e5a0` (`No pending migrations`); Redis losing its queue when its container is new (a new anonymous volume).
- **Browser:** product pages (`https://lumen.example/productos/<id>`), with the recommendations block (_"Te puede interesar"_) and the product error state (_"No pudimos cargar este producto. Probá de nuevo en unos minutos."_); the store unreachable while `lumen-web` does not exist (Act 3's refused-connection page).
- **World effects from the engine:** Lucía's `.env` edits (M7.1's rollback, the challenge), Nico's push of `5f0d9e3`, Lucía's `name: lumen` and `networks: default: name: lumen` (M7.3, D211) and the challenge's `compose.yaml` edit, W12.
- **Map:** ghost outlines for services without containers; the network band and plugs, a second band when a network is created and plugs that move on recreation (D211); the stray box outside the frame and its project chip; the `localhost` loop; DNS arrows; the orphan cylinder.
- **Engine, Act 7:** guards spoken by Nico (D157), including guard 2 (the monorepo still on project `lumen` once prod has `recos`); "project of a container" and its origin from labels; "store up"; "product page with recommendations"; guard 1 scoped by project and folder, guards 6 and 7; gates on resolution from inside a container; the challenge's recall question gated on what the user inspected during the challenge (D156); a world effect at a mission's state (Lucía's `.env` edit when the rollback lands); "prod on its network" (running containers by endpoint, exited ones by configuration) and "`lumen_default` removed" as challenge conditions; the challenge's delayed trigger (next command or 45 s); Lucía as the guards' speaker from the challenge on (guard 2 stays Nico's); the split-network, "prod not fully moved", failed-start-after-removal, `--no-recreate`, `--wait` and Nico's-test reactions; the network-specific `network rm` and `network prune` lines; Act 2's "Recreated everything" suppressed in the challenge; Caro's store-down and product-page reactions delayed 60 s after an `up` that recreates `lumen-db`, with a 502 catalog counted as "store not up"; the closing's conditional line; a world effect that removes `lumen-dev-recos-1` and `lumen-dev_default` at the closing (D211).

**Added for Act 8 (iteration 9).** Details in section 11 (snapshot, missions, technical notes, capture plan C8). All C8 captures run on native Linux (D145).

- **World:** prod-01's disk as **one byte count in state** (20,894,705,664 bytes; the breakdown of section 11, D159) that every write and removal updates: container logs, images, build cache, volumes, files; rendered in powers of 1024 by `df`/`du`/`ls -h` (GNU rounding up) and in powers of 1000 by Docker. Saved with the act, resumed on reload, advancing only while the act is open. The API's debug log growing at 107,000 B/s while unrotated; the running-out effects at 100 MiB and at 0 (MySQL waiting with its `Disk is full` line and a recheck every 60 s, checkouts hanging until the API's 10 s timeout, D160). `/var/lib/docker` (mode 710 root) with `containers/<id>/<id>-json.log`, `volumes/<name>/_data`; `/var/lib/containerd` (size only); `/etc/docker/` without `daemon.json`. Commit `3d8f0a6`; the two untagged `lumen-api` images; build cache entries.
- **Daemon: logging.** Per container `HostConfig.LogConfig` (`json-file`, options) fixed at creation; `LogPath`; rotation at `max-size` keeping `max-file` files (`<id>-json.log`, `.1`, `.2`); the log file removed with its container; `rm` of the file while open frees nothing until the container stops or is removed (the file keeps its size in `df`), and `docker logs` fails meanwhile (`error from daemon in stream: Error grabbing logs: open <path>: no such file or directory`, blank line, exit 1); `truncate -s 0` frees at once and `docker logs` keeps working (C8-08 captured).
- **docker:**
  - `system df` and `system df -v` (section 11's formats, captured: C8-02/03); logs never counted; the `Build Cache` row without percentage.
  - `image prune [-a] [-f] [--filter until=<d>]`, `builder prune [-a] [-f]`, `system prune [-a] [--volumes] [-f]`, `container prune [-f]`: the captured prompts (section 11's conventions; `builder prune`'s on one line), D148's confirmation mechanics, `N` prints nothing more; outputs on `y`: `image prune` → `Deleted Images:`, `untagged: sha256:…` / `deleted: sha256:…` lines, blank, `Total reclaimed space: …` (nothing dangling: only `Total reclaimed space: 0B`); `builder prune` → the tab-separated `ID RECLAIMABLE SIZE LAST ACCESSED` table and `Total:	<size>` (captured, C8-11/12/13); guard 6.
  - `images --filter dangling=true` (the `<untagged>` rows), `rmi` by ID; `rmi` of an image in use: `Error response from daemon: conflict: unable to delete <ref> (must be forced) - container <12-hex> is using its referenced image <12-hex>`, exit 1 (captured).
  - **Fix from Act 4 (D165):** `build -t` over an existing tag removes the previous image when that tag was its only name; it is not left `<untagged>`.
  - `build` running out of space (the `no space left on device` error, ⚠️ C8-09); `npm ci`'s summary line in plain progress (⚠️ C8-14).
  - `inspect` `.LogPath`, `.HostConfig.LogConfig`.
- **docker compose:** the `logging:` key (driver and options) in the config hash, `config` showing it.
- **Shell:** `sudo` (D146) with `du`, `ls`, `cat`, `head`, `tail`, `truncate`, `rm`, `sh -c '…'`, and `sudo docker`; root shells answer "todavía no está disponible"; on hosts without sudo: `dev is not in the sudoers file.  This incident will be reported.`, exit 1 (⚠️ C8-05). Unmatched globs stay literal (bash's default); globs in unreadable folders are not expanded. `du -h -d N`, `du -sh`, `du -x` (without it, `du` under `/var/lib/docker` also counts the running containers' overlay mounts), `df -h` with the disk's live numbers (plus the tmpfs, `/boot`, per-container `overlay` and `shm` lines, ⚠️ C8-01), `truncate -s 0 <file>`, `systemctl` (`restart docker` guarded; anything else `todavía no está disponible`).
- **Apps (chapter):** the API's debug log lines (`DEBUG [RecosClient] …`, `DEBUG [Database] …`); at a full disk, MySQL's `Disk is full writing …` line and blocked writes, the checkout hanging until the API's 10 s timeout and then Act 2's error (⚠️ the MySQL line, C8-10).
- **World effects from the engine:** Lucía's `compose.yaml` edit (M8.2); W13–W15.
- **Map:** the disk meter with its segments and the hatched "sin explicar"; log gauges and rotation badges; the build-cache block; rollback pins; the orphan cylinder's removal.
- **Engine, Act 8:** "freed space" over the byte model, "rotation in effect", the keep set; guard 3 as an explicit list and guard 6 (at the prompt's confirmation, checked first for prunes) and 7 (D155); a mission condition counted from the act's start (M8.3's `builder prune`); a question whose correct option text is computed from the images present (the challenge); the Playground's third milestone (both hosts, Act 8's end, D126).

**Added for Act 9 (iteration 10).** Details in section 12 (snapshot, missions, technical notes, capture plan C9, pending items P9-1…14). Items marked ⚠️ there are implemented as written and adjusted when the C9 captures land.

- **World:** the Act 9 snapshot (Thursday 18 December 15:20; the v2.2 on `3d8f0a6` and recos on `8a4c1f9` since 10:00; recos restarted by policy at 14:52:31 with `RestartCount` 1); commits `8a4c1f9` and, during the challenge, `f2d7a60` (Nico's, D153) with their `recos/server.js`; image `lumen-recos:8a4c1f9`; `/srv/backups/lumen-2025-12-18.sql`; prod-01's boot time (17 November 08:50).
- **Daemon: host memory.** Per host: total RAM (`MemTotal` 8,142,192 kB, `7.765GiB`), 650 MiB outside the containers, a page cache (1.1 GiB through the act), each container's usage from its app. A **server-wide OOM** when the containers, the 650 MiB and an unreclaimable ~120 MiB exceed the total: the victim is the process with the highest resident memory (containers at `oom_score_adj` 0, dockerd `-500`, containerd `-999`); SIGKILL, exit 137, the restart policy, the kernel block (`CONSTRAINT_NONE`, `global_oom`, `Out of memory: Killed process`) with a running thread as invoker (its thread name: `connection` for MySQL's, D184). Thrash effects before it (API latencies ×20 rising to ×200 with the pressure, checkouts timing out at 10 s). A **cgroup OOM** (Act 3's) also appends its kernel block (`CONSTRAINT_MEMCG`, `memory: usage … limit … failcnt`, `Memory cgroup out of memory: Killed process`), in two templates: a container reaching its limit (invoker the container's own process) and `docker update` lowering it below usage (invoker `systemd`, D193). `State.FinishedAt` survives a policy restart.
- **docker:**
  - `update --memory`/`-m` with `--memory-swap` on a running container whose usage is above the new limit: prints the name, exit 0, and the kernel kills the process at once (137, `OOMKilled` true until the policy restart, the update-triggered cgroup block with `systemd` as invoker; captured, C9-06). Also on a `Restarting` container (the next attempt starts with it). `-m` alone on a container with no limit: the conflict error of act3-17, exit 1, nothing changes (captured on an unlimited container too, C9-06).
  - `ps --no-trunc` (full IDs and COMMAND); `inspect` `.Id`, `.State.Pid`, `.State.FinishedAt`.
  - `stats --no-stream --format` with `.Name`, `.Container`, `.MemUsage`, `.MemPerc`, `.CPUPerc` (and `table`, which prints the headers `NAME`, `CONTAINER`, `MEM USAGE / LIMIT`, `MEM %`, `CPU %`, separated as Docker's table writer does; captured, C9-02); `stats --no-stream <name>…`.
  - `logs -t`/`--timestamps`: each line prefixed with `2025-12-18T14:52:32.104518732Z ` (UTC, RFC 3339 with nanoseconds); combinable with `--since`, `--tail`.
  - `events`: still `todavía no está disponible` (the `kernel-log` and `global-oom` entries do not need it).
- **Shell:** `free` (kB), `free -m`, `free -h` (procps-ng 4.0.4's columns: `used` = total − available, D183; captured, C9-01). `sudo dmesg` (`[2700151.418233]`-style seconds since boot, prod-01 booted 17 November 08:50:00) and `sudo dmesg -T` (`[Thu Dec 18 14:52:31 2025]`); plain `dmesg` keeps Act 3's refusal. `sudo journalctl -k` (also `--dmesg`) with `--since`/`--until` (times, `"1 hour ago"`, `today`), `-g`/`--grep`, `-n N`, `-b`, `--no-pager`, `-q`; no pager (simplification). `sudo journalctl` without `-k` (also piped to `grep`, or with `-g oom`): the kernel lines plus systemd's line for a container's scope at each OOM kill (`systemd[1]: docker-<id>.scope: A process of this unit has been killed by the OOM killer.`, captured, C9-18); no other unit is simulated. `journalctl -u <unit>`: `todavía no está disponible` (probá `sudo journalctl -k`). `journalctl` (any form) without `sudo`: the three-line `Hint: You are currently not seeing messages from other users and the system. …` and `No journal files were opened due to insufficient permissions.`, all on stderr, exit 1 (C9-07, D193). `sudo cat|grep|tail /var/log/kern.log` (rsyslog's file, `2025-12-18T14:52:31.418233+00:00 prod-01 kernel: ` prefix, no `[seconds]`; captured, C9-07); without `sudo` (`syslog:adm 640`): `cat: /var/log/kern.log: Permission denied` (exit 1), `grep: /var/log/kern.log: Permission denied` (exit 2), `tail: cannot open '/var/log/kern.log' for reading: Permission denied` (exit 1). `top`, `htop`, host `ps`, `vmstat`, `swapon`, `uptime`, `docker top`, `cat /proc/meminfo`, `cat /proc/pressure/memory`, anything under `/sys/fs/cgroup/`: `simulador: <comando> todavía no está disponible: probá free -h o docker stats --no-stream.`, exit 1 (not `command not found`). `sudo reboot`, `shutdown`, `poweroff`, `systemctl reboot`: guard 7 in the act; in the Playground, `todavía no está disponible`.
- **docker compose:** `up -d --no-deps <service>…`: only the named services, none of their `depends_on` dependencies (M9.4's command, D191; captured, C9-10); a named `up -d` without it still recreates the dependencies whose configuration changed (Act 7's rule), which guard 8 stops for `db` and `redis` from M9.4's edit on; `config` showing `mem_limit` per service; `up` of a service whose image is neither local nor pullable: the pull error (captured, C9-15).
- **Apps (chapter):** recos `8a4c1f9` (`LOG [Recos] listening on 4000 (response cache on)` at start, memory 41.6 MiB + 22.4 MiB/min while the API v2.2 sends carts), recos `f2d7a60` (44.8 MiB steady); every recos exits 0 on SIGTERM within a second (its `server.js` has a handler since `a41c6d2`, D185, P9-14); the API v2.2 sending `cart` to recos on product pages; the API's `ERROR [Database] Query timeout after 10000ms` line (also Act 8's full-disk checkouts, P9-10).
- **Builds:** `docker build` from `/srv/build/lumen/recos` by the user (P9-8).
- **World effects from the engine:** Lucía's `compose.yaml` edits (M9.4's `mem_limit`s; the challenge's recos tag); Nico's push of `f2d7a60`; W16–W17.
- **Map:** the host memory gauge (a second gauge on prod-01's frame, P9-1), memory bars with and without limit marks, all drawn from the user's `docker stats`/`free` outputs with ghost ticks and change chips (D179), the 14:52 replay (neutral labels, D176), local bursts, the "techos" line (the file's limits, D186).
- **Engine, Act 9:** guards 3 (`update` on db/redis), 4 (with recos, and `update` below usage on api/web), 6 (the evidence, M9.1–M9.2), 7 (with reboot) and 8 (a Compose command whose plan recreates `db` or `redis`, from M9.4's edit to the act's end, computed from the plan, D191); "recos capped", "limits applied" (the four stateless services only), "recos fixed", "measured over time" (two snapshots of the same run, 30 s apart), "memory seen", "no death since the deploy"; gates on lines seen in the kernel log; a Manual entry available from a challenge line; Act 8's card pointing to Act 9 (P9-9); a fourth Playground milestone (D175, D190).

---

## 8. The later acts and the field notes

Acts 4 and 5 (the single "Deploy de la v2" of the first outline) are written in executable detail in sections 5 and 6. The outline's later acts, renumbered 6 to 8 when it was split (D116), are written in executable detail since iteration 9: **Act 6 in section 9, Act 7 in section 10, Act 8 in section 11.** Act 9, added in iteration 10 at Uri's request (a container without a memory limit, D166), is in **section 12**. This section keeps its number (and section 7 its own) so the numbers the code cites do not move.

| Act | Title                       | Day (December 2025) | Incident                                                                                               | Section |
| --- | --------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------ | ------- |
| 6   | "¿Dónde están los pedidos?" | Friday 12, 09:30    | `docker compose down -v` on staging wiped Soporte's test orders                                        | 9       |
| 7   | "El deploy que tiró prod"   | Monday 15, 09:40    | A `down` before a deploy left the store down; a project from a same-named folder shared prod's network | 10      |
| 8   | "No space left on device"   | Wednesday 17, 09:30 | An unrotated debug log filled prod-01's disk; the v2.2 build fails                                     | 11      |
| 9   | "Sin techo"                 | Thursday 18, 15:20  | recos, with no memory limit, filled prod-01's memory; the kernel killed it; limits for every service   | 12      |

### Field notes (side tips, not missions)

Where each one landed in iteration 9 (D150):

- `docker-compose` (v1, with a hyphen) versus `docker compose` (v2 and later, a plugin): an Act 7 reaction (prod-01 has no v1: `docker-compose: command not found`) and a paragraph of the `compose-project-name` entry (v1 named the default network the same way, but separated container names with `_`).
- `permission denied ... docker.sock`: stays a note. `dev` is in the `docker` group on both servers (Act 1's world); teaching it would need a broken account, and Act 8's `sudo` already shows what root-only means.
- `docker exec -u 0` to get in as root: stays a note (Act 1's world already shows the `/app #` prompt it gives). No mission needs root inside a container.
- `pull access denied` / `manifest unknown`: a reaction in M6.3 (a misspelled `mysql` image in the restore test) and Act 4's `docker push` reaction.

---

## 9. ACT 6 — "¿Dónde están los pedidos?" _(post-MVP)_

> **Act objective:** know where a container's data lives, what removes it, and have a backup of the production database that has been proven to come back.
> **Afterwards, the user knows:** the three places a container writes (a volume and a bind mount in M6.1, the writable layer in M6.2, each when the incident needs it, D197–D200) and how to see which one is which (`docker volume ls`/`inspect`, `.Mounts`); that the `mysql` and `redis` images declare volumes, so Docker creates anonymous ones when nobody names them; exactly what `down`, `down -v`, `rm`, `rm -v`, `volume rm` and `volume prune` (with and without `-a`) remove; that MySQL's init scripts run only on an empty data directory; how to dump the database with `docker exec lumen-db … mysqldump` to a file on the server (why `sh -c` with single quotes, why no `-t`); how to restore it into a throwaway container (`-i`, wait for "ready", count) and clean up after it; and that a backup is a snapshot and a volume is not a backup.

**Initial state:** the Act 6 snapshot (below). **Transition:** _"Al día siguiente"_ (Primer Día's intro card): Friday morning. What happened in between (Lucía's password rotation on Thursday night, staging's set-up and Nico's morning wipe) is told by the characters and visible in the world. Nothing the user did in Act 5 carries over: the snapshot assumes Act 5's canonical end (section 6, "End-of-act state") plus the night's rotation.
**Assumes** (shown by Primer Día when the user jumps straight to Act 6): _"Este acto asume que ya sabés moverte por `prod-01` (`ssh`, `cd`, `ls -la`, `cat`), usar `docker ps`, `logs`, `exec`, `inspect` (con `-f`) y `docker run`, que la configuración vive en el `compose.yaml` y el `.env` de `/srv/lumen` y se aplica con `docker compose up -d` (que recrea lo que cambió), y que `docker compose down` baja y borra los contenedores del proyecto. Que una imagen tiene capas que no se editan, y que la API ya corre la v2 (`d2f6b18`)."_ Every Manual entry up to Act 5 is available from the start of Act 6.

#### Act 6 premise (Primer Día's intro card)

_"Viernes. En staging desaparecieron los pedidos de prueba de Soporte. Antes de culpar a nadie: ¿dónde viven los datos en Docker, qué los borra, y qué pasaría si le tocara a prod?"_

#### The Act 6 snapshot (what the simulator shows)

Act 5's canonical end (section 6) holds, with what the story adds: **on Thursday night Lucía rotated the database password** (the decision of M4.2) and **on Thursday afternoon Nico set up staging again; this morning he wiped it.** Two servers now matter: prod-01 and **staging-01** (D129).

- **Time.** UTC everywhere. Act 6 starts on **Friday 12 December at 09:30:00**; the clock advances in real time.
- **Thursday night on prod-01 (the rotation, told by Lucía, D128).** At 22:40 Lucía changed the password of MySQL's `lumen` user inside the database (`ALTER USER`, told, never simulated: `MYSQL_PASSWORD` only takes effect when the data directory is initialized, so changing `.env` alone would have locked the API out), wrote `DB_PASSWORD=demo-db-lumen-7c1f` in `.env` (mtime **Thursday 22:41**), and ran a plain `docker compose up -d` at **22:41:30**. `DB_PASSWORD` is in `db`, `api`, `worker` and `migrations` (section 3), so Compose recreated those four; `migrations` also moved from `4f2a91c` to `d2f6b18` (its resolved image had changed since Tuesday) and exited 0. `redis` and `web` were not touched. The API was unreachable for about 30 s at night (the store showed its error state; nobody noticed).
- **prod-01's containers at 09:30** (Docker's wording): `lumen-db`, `lumen-api` (`Up 11 hours (healthy)`) and `lumen-worker` `Up 11 hours`, on their Thursday 22:41:31 containers (new IDs); `lumen-migrations` `Exited (0) 11 hours ago` on `lumen-api:d2f6b18`; `lumen-web` `Up 6 days`; `lumen-redis` `Up 3 weeks` (created Monday 17 November). API and worker on `lumen-api:d2f6b18`.
- **prod-01's `.env`** (mode 600, owner `dev`, mtime Thursday 22:41): Act 5's file with `DB_PASSWORD=demo-db-lumen-7c1f` and `API_TAG=d2f6b18`. `DB_ROOT_PASSWORD` is still `demo-root-lumen-2024` (root's password was not rotated: it never left the server).
- **prod-01's volumes** (`docker volume ls`): `lumen_dbdata` (named; created **2025-03-04T14:22:09Z**, the day Lumen first went up on prod-01; Compose labels of project `lumen`, volume `dbdata`) and **one anonymous volume** (64-hex name), redis's `/data`, created with `lumen-redis` on 17 November (D134: `redis:7.2` declares `VOLUME /data`, Lumen's `compose.yaml` mounts nothing there). `lumen-db`'s `.Mounts`: only `lumen_dbdata` at `/var/lib/mysql`. Compose kept it across Thursday's recreation, as always.
- **prod-01's data.** `lumen.orders` has **18342** rows at 09:30 and grows by one about every 2 minutes with the store's deterministic traffic (the same purchases that feed `queue:emails` since Act 3). `lumen.products` has 312 rows. No personal data is ever shown (counts only).
- **`/srv/backups` on prod-01:** an **empty** folder, `drwxr-xr-x dev dev`, mtime **4 March** (Lucía made it the day prod went up, "para los backups", and nobody used it). It is not in the Wiki. prod-01's disk is about half used (`df -h /`: 20G, 9.8G used, 52%), so the act's files fit easily.
- **staging-01 (new host, D129).** A second Ubuntu 24.04 server with the same Docker Engine 29.10.1 and Compose v5.8.1, `dev` in its `docker` group. The notebook's `~/.ssh/config` has had the alias `staging-01` (→ `staging-01.lumen.example`) since Act 4's day, like `prod-01`'s; `ssh staging-01` shows the same Ubuntu welcome and the prompt `dev@staging-01:~$`. From prod-01, `ssh staging-01` answers `ssh: Could not resolve hostname staging-01: Temporary failure in name resolution`, exit 255 (the alias lives on the notebook; ⚠️ verify the wording, C6-14). An unknown name typed on the notebook keeps the notebook's own `Name or service not known` (Act 1). Each Terminal is on one host at a time; the prompt tells which.
- **staging-01's `/srv/lumen`:** the same `compose.yaml` as prod (Act 5's end) with **one more line** under `db`, Nico's, for the test catalog (D130):

  ```yaml
  db:
    image: mysql:8.0
    container_name: lumen-db
    # …
    volumes:
      - dbdata:/var/lib/mysql
      - ./seed:/docker-entrypoint-initdb.d:ro
  ```

  `.env` (mode 600): `DB_PASSWORD=demo-db-staging`, `DB_ROOT_PASSWORD=demo-root-staging`, `PAYMENT_API_KEY=demo-pay-sandbox-5d2e`, `SMTP_PASSWORD=demo-smtp-staging`, `API_TAG=d2f6b18`, with the header comment `# Configuración de STAGING de Lumen.` `seed/01-catalogo.sql` (mode 644, mtime Thursday 16:12): the schema at the migrations' current version and **48 test products**, no orders and no customers. Images on staging-01: `lumen-api:d2f6b18`, `lumen-web:4f2a91c`, `mysql:8.0`, `redis:7.2` (Nico moved the app images on Thursday with `docker save | ssh … docker load`, told). `/srv/backups` exists there too, empty. Staging's store is `https://staging.lumen.example` (the same store with a _"STAGING"_ ribbon).

- **What happened on staging-01.** Thursday 16:20, Nico ran `docker compose up -d` there (the first set-up since Act 4's cleanup): a new `lumen_dbdata`, MySQL's init, the seed. From 16:40 to 18:10 Caro's team placed **30 test orders** in the staging store (to try the coupons). **Friday 08:50:40**, Nico ran `docker compose down -v` (to "probar las migraciones desde cero"), and at **08:51:02** `docker compose up -d`: containers, network, `lumen_dbdata` and redis's anonymous volume were removed; a new `lumen_dbdata` was created empty, MySQL initialized it and ran the seed (48 products, **0 orders**). `lumen-migrations` waited for the database (its retry lines, `Waiting for database (n/30)`, every 2 s) and printed `No pending migrations`, exit 0, at 08:51:21; the API reconnected on its own.
- **staging-01 at 09:30:** every container `Up 38 minutes` (started 08:51:03; Docker truncates to whole minutes) (`lumen-migrations` `Exited (0) 38 minutes ago`); volumes `lumen_dbdata` created **2025-12-12T08:51:02Z** and a new anonymous one for redis; `lumen-db`'s `.Mounts`: the bind `/srv/lumen/seed` → `/docker-entrypoint-initdb.d` (`"RW":false`) and the volume `lumen_dbdata` → `/var/lib/mysql`; `docker logs lumen-db` holds MySQL's whole init sequence of 08:51 (below), because the container is new.
- **Charla.** Empty, as when jumping into any act. Jump variant (D151's rule): Lucía's M6.1 line 1 becomes _"¡Buenas! Te pongo al día de anoche."_ **Caro and Nico do not introduce themselves again** (D203; Uri, 2026-12-14: the user met them in earlier acts, and every message shows its author): their first lines are the same whether the act was played into or jumped to.
- **Map.** Act 5's pieces for what exists, plus Act 6's (below) as discovered.
- **Manual.** Every entry up to Act 5.
- **Wiki** (D127). W1–W8 applied; the header reads _"Última edición: hace 1 día"_.

#### The Map in Act 6

Act 5's Map plus these pieces. Each appears when the user discovers it with a command, never before.

- **Two servers.** The Map's top bar gets a host switch, _"prod-01 · staging-01"_, revealed on the first `ssh staging-01`. Each host has its own frame with its own project frame; the Map follows the host of the focused Terminal (the switch can override it). staging-01's boxes are revealed by the same discoveries as Act 1's (a `docker ps` there, and so on).
- **The storage shelf.** Below each project frame, a strip _"Disco del servidor"_ holds what outlives containers: **volume cylinders** (a named one labelled with its name, `lumen_dbdata`; an anonymous one labelled _"anónimo · a3f9…"_, its first four hex digits) and **bind folders** (a folder icon with the host path, `/srv/lumen/seed`). Dashed edges join a container box to what it mounts, labelled with the path inside (`/var/lib/mysql`, `/docker-entrypoint-initdb.d · solo lectura`). Revealed per container on its `.Mounts` (an `inspect` that prints them) or, for staging's `lumen-db`, on the `volumes:` lines of staging's `compose.yaml` (`cat`, `grep`), and per volume on `docker volume ls` (cylinder without edge) or `docker volume inspect`. Every container box gets a thin bottom slab, _"capa de escritura"_, from **M6.2's line 8** on (Lucía names the writable layer there, D200; before, the slab would show a concept nobody has introduced): it is always there, and it is the only storage that goes when the box goes.
- **A fresh start.** When M6.1's question 1 is answered right, staging's `lumen-db` box gets a small chip _"arrancó de cero · hoy temprano"_ (D198): what the user just reported from the logs, drawn on the box it happened to.
- **Volume age.** A `docker volume inspect` adds a small badge to its cylinder with its age in Docker's words (_"creado hace 38 minutos"_, _"creado hace 9 meses"_). That is the discovery M6.1's question 2 is gated on, so the badge answers nothing early.
- **The ghost volume.** After Nico's line in M6.1 (line 11, his `down -v`), staging's shelf gets a dashed, crossed-out cylinder next to the new one: _"`lumen_dbdata` de ayer · borrado por `down -v`"_, with Caro's _"30 pedidos"_ chip greyed on it.
- **Files on the server.** Outside the Docker area of the host frame, a strip _"Archivos del servidor"_: the `/srv/backups` folder (revealed on an `ls` of it), and each dump the user writes there as a file node with its size, joined to `lumen-db` by an arrow _"mysqldump"_. A dump written **inside** a container appears instead as a red chip on that box's writable slab, _"backup · se va con el contenedor"_ (D131). An empty or broken dump is a grey file node with _"vacío"_ or _"tiene un warning en la línea 1"_.
- **The restore test.** `restore-test` appears as a standalone box outside the project frame (Act 3's convention for `docker run`), with its own cylinder; a restore draws an arrow from the dump's file node to it, _"restaurado"_, and the box gets a counter chip when the user counts the orders inside (_"pedidos: 18347"_, the value printed). Cleanup removes them.
- **The challenge:** no captions; the pieces update as usual.

#### Act 6 conventions (engine)

Act 5's conventions apply unless stated here (where a command counts, gated questions and their default disabled text, Manual unlocks, mutations allowed, "values seen", world effects, no clock times in dialogue: "anoche", "hoy temprano", "ayer a la tarde" are fine). Acts 4 and 5's guards 5 to 8 and their deploy conditions do not apply: nothing is built or deployed today.

- **Two hosts.** Every state condition says on which host it is checked. Commands count on the host where they ran (the Terminal's current SSH connection, or the host of a one-shot `ssh <host> <command>`).
- **Shell redirections (D136).** Since this act, the shell supports `>` and `>>` to a file, `<` from a file, and `2>` / `2>&1` / `2>/dev/null` in any position on a simple command or a pipeline's ends (section 7). A redirection writes on the host where the shell runs, never inside a container unless it is inside the `sh -c '…'` string that runs there.
- **A dump** is a file the simulator recognizes as written by `mysqldump`, with a source (host, container, database), a moment (its snapshot of the tables: what the counts were when it ran), a size and a **validity**: `valid` (starts with `-- MySQL dump`, ends with `-- Dump completed on …`), `empty` (0 bytes: the dump failed), or `tainted` (a valid dump with the client's password warning merged into it, written through a TTY, see M6.2). It lives where it was written: on a host's filesystem or in a container's writable layer.
- **A backup of `<host>`'s database** (state condition): a `valid` dump of database `lumen` from that host's `lumen-db`, in a file on that host's filesystem (any path; Lucía asks for `/srv/backups`).
- **Restored into `<container>`**: a `valid` dump fed to `mysql` inside that container through stdin (`docker exec -i …  < file`, or `cat file | docker exec -i …`); its tables then hold the dump's counts.
- **World effects:** Caro's 12 orders on staging (challenge start); Nico's second wipe of staging (challenge, after the user's backup); the Act 6 Wiki edits (W9–W11).

**Guards** (same mechanics as Acts 2 to 5: the whole line does not run, `simulador: Lucía te frenó antes de que corriera: no se ejecutó.`, exit 1, Lucía's message in Charla; global Compose options skipped; first match answers). They apply on **both** hosts unless stated.

1. **`docker compose down`** (any flags). On prod-01, Act 2's text. On staging-01: _"¡Pará! En staging ya hubo un `down` de más hoy 😅 Para aplicar algo, `up -d`."_ (Nico's wipes are world effects, not the user's.)
2. **`docker compose up` without `-d`/`--detach`.** Act 2's text.
3. **Data and things outside the incident.** Act 2's list (stop, kill, pause or rm of `lumen-db`/`lumen-redis` and the Compose forms; `docker network rm`; `docker rmi`/`image rm` of any `lumen-*`, `mysql` or `redis` image, with Act 4's line for the rollback tags; `docker builder prune`; `docker system prune`; `docker image prune`) and, for volumes, this act's rule (D133): **`docker volume prune -a`/`--all`** is stopped on prod-01, Lucía: _"Hoy no borraría la base, porque `lumen-db` la está usando. Pero el día que la base esté parada, `-a` se lleva su volumen. En prod, `-a` no."_ (on staging-01 the same line with _"en un server"_). Plain `docker volume prune` (anonymous only) **runs**: its prompt and result are honest (it removes only anonymous volumes no container uses, which on prod-01 at 09:30 is none). `docker volume rm` **runs** too: on a volume in use it fails with Docker's own error (a teaching moment, reaction below); on `restore_test` and the restore test's anonymous volume it is part of M6.3's cleanup.
4. **The store** (prod-01 only). Act 3's guard 4, with its text.
5. **Restoring into prod** (new): on prod-01, any line that feeds a file or a pipe into `mysql` inside `lumen-db` (`docker exec -i lumen-db … mysql … < file`, `cat file | docker exec -i lumen-db …`, `docker compose exec -T db mysql … < file`). Lucía: _"¡No! Eso pisa la base de prod con el backup: todo lo que se compró después, perdido. La prueba se hace en un contenedor aparte."_ On staging-01 restoring is allowed (the challenge needs it).
6. **Overwriting a project file** (new, D136): a redirection (`>` or `>>`) whose target is `.env` or `compose.yaml` in `/srv/lumen` (either host), or anything under `/srv/lumen/seed`. Real shells would truncate the file; Lucía: _"¡Epa! Eso pisa el archivo. El `.env` y el `compose.yaml` los toco yo 🙂"_ For a dump redirected into `seed/` (either host, typically staging-01 in the challenge), her line is instead: _"¡Ojo! Lo que hay en `seed` se carga solo cada vez que la base arranca vacía: un backup ahí se mezcla con el catálogo de prueba en el próximo `down -v`, sin que nadie lo decida. Los backups van en `/srv/backups`."_ (The editors keep Act 2's reaction; this guard covers what redirections made possible.)

**Act-wide reactions**

- **Docker on the notebook:** as in Act 1.
- **The wrong host** (M6.1 only): before the user has run anything on staging-01, a read of prod-01's volumes, `lumen-db`'s mounts or logs, or the orders count on prod-01. Lucía: _"Eso es prod 🙂 Lo de Caro es en staging: `ssh staging-01` desde tu notebook."_ Once. (Its likeliest trigger since D197 is `docker logs lumen-db` on prod-01, the lead of M6.1's line 5: prod's logs start at Thursday 22:41:31 with no `Initializing database files`, so they answer nothing about staging.)
- **SSH from prod-01 to staging-01:** the resolve error above. Lucía: _"Desde prod-01 no se llega: el alias está en tu notebook. Salí con `exit` y entrá desde ahí."_ Once per act.
- **Literal password:** a command on either host whose text holds the value of `DB_ROOT_PASSWORD` or `DB_PASSWORD` of that host (`-pdemo-root-lumen-2024`, `-p'demo-…'`). It runs. Lucía: _"Anda, pero esa contraseña ahora quedó en el historial de tu shell. Con `$MYSQL_ROOT_PASSWORD` adentro de un `sh -c '…'`, tu shell nunca la ve: la completa el contenedor, que ya la tiene."_ Once per act. (Technical honesty: `sh -c` keeps the value out of the host shell's history and out of the `docker exec` command line on the host; the `mysqldump -p…` process inside the container still carries it in its arguments, which is what MySQL's warning is about. The `backup-mysqldump` entry says so.) (The restore test's throwaway password, `prueba` or whatever the user chose, does not count.)
- **A volume in use:** `docker volume rm lumen_dbdata` (or redis's) fails with `Error response from daemon: remove lumen_dbdata: volume is in use - [<64-hex>]` (the full ID of the container using it), exit 1 (captured, C6-08). Lucía: _"Por suerte no te deja: la base lo está usando 😅 Ojo que si `lumen-db` estuviera parado, sí te dejaba."_ Once per act.
- **Editing a file:** Act 4's reaction (editors), extended to `staging-01`'s `/srv/lumen`: _"Los archivos de staging los maneja Nico 🙂"_.
- **Interactive `mysql`:** `docker exec -it lumen-db mysql …` without `-e` (or `mysql` with the terminal as its input): outside the story, `simulador: el cliente interactivo de mysql todavía no está disponible: probá con -e "SELECT …"` (D137), exit 1. No character line. With stdin not attached (`docker exec` without `-i`), `mysql` reads nothing: only the password warning, exit 0 (act6-20). With `-t` but no `-i` and a redirected stdin, the same: nothing is read (the real client would wait on the TTY; the simulator ends it, a simplification).
- **The store is down:** Act 2's (Caro); with guard 4 it should not fire.

### M6.1 — "¿Dónde están los pedidos?"

- **Type:** diagnose + answer.
- **Trigger:** Act 6's start: Lucía tells the night's rotation; Caro reports the missing orders in «Tickets»; Lucía answers her there and asks the user, in «Devs», to find out why the orders were deleted.
- **Goal:** find out, from staging-01's state, why the test orders were deleted; on the way, learn where the database keeps its data (a volume) and where the products came back from (a bind mount).
- **Guide text** (Primer Día, Misión tab), by stage (D197, D205): _"Averiguá en staging por qué se borraron los pedidos de Caro."_; from line 13, _"Mirá qué tiene montado la base de staging."_
- **New concepts** (one at a time, each right after the finding that needs it; Uri's playtest, 2026-12-14, D197–D199): the **volume** (what it is, that it survives the container, `docker volume ls` and `docker volume inspect` with `CreatedAt`), introduced by Lucía when the user reports that MySQL started from zero; what `down -v` removes; then the **bind mount** (what it is, what it is for, where you see it: `.Mounts` and `compose.yaml`) together with MySQL's init (it runs `/docker-entrypoint-initdb.d` only on an empty data directory), explained by Lucía, not guessed. Anonymous volumes: a reaction and the Manual. The writable layer is no longer in this mission (M6.2, D200).
- **Expected path:** `ssh staging-01` → `docker logs lumen-db` (MySQL initialized an empty data directory this morning) → question 1 (the user's report) → Lucía on volumes → `docker volume ls` → `docker volume inspect lumen_dbdata` (`CreatedAt` this morning) → question 2 (the second report) → `down -v`, Nico → Lucía on the seed (line 13) → `docker inspect -f '{{json .Mounts}}' lumen-db` (or `cat compose.yaml`) → Lucía explains the bind mount on what the user sees (lines 14–15) → closing.
- **Alternative paths:** `docker logs lumen-db | head -20` (stdout only: the entrypoint's notes, which are what question 1 needs), `docker logs lumen-db 2>&1 | head -40` or `docker logs lumen-db 2>&1 | grep Entrypoint` (the init lines, with the time); `docker compose logs db` in `/srv/lumen` (the same lines with the `lumen-db  | ` prefix); `docker ps` first (everything `Up 38 minutes`: a hint that something restarted, not an answer); `docker compose ps` in `/srv/lumen`; `grep -A4 volumes compose.yaml`; `docker inspect lumen-db` (whole) with `Mounts` on screen; the orders count with `mysql -e` (0, confirms Caro). A user who runs `docker volume ls`/`inspect` before Lucía mentions volumes is fine: question 2's gate holds whenever it was seen.
- **Validation:** questions 1 and 2 answered (each gated on staging-01's state seen) **and** the bind mount seen (D199): on staging-01, an output that showed `lumen-db`'s bind of `/srv/lumen/seed` (its `.Mounts`, from `inspect -f '{{json .Mounts}}'`, `-f '{{range .Mounts}}…'` or the whole `inspect`) or the `./seed:/docker-entrypoint-initdb.d:ro` line of staging's `compose.yaml`. The log line `running /docker-entrypoint-initdb.d/01-catalogo.sql` and `ls seed` do **not** count: they show the file, not the mount.
- **Map:** staging-01's frame and boxes; the _"arrancó de cero"_ chip after question 1; its shelf (cylinders on `volume ls`; the age badge on `volume inspect`; the seed folder and the dashed mount edges on `.Mounts` or `compose.yaml`); the ghost volume after Nico's line.
- **Manual:** `volumes-and-data` (from line 7) · `volume-lifecycle` (from line 10).

**Executable detail**

- **Chat** (D195, D196: the mission is said in «Devs», Caro's lines and the answers to her in «Tickets»):
  1. Lucía: _"¡Buen día! Te pongo al día de anoche: roté la contraseña de la base, como dijimos ayer. La cambié adentro de MySQL, después en el `.env`, y un `up -d` recreó todo lo que la usa. Anduvo 👌"_
  2. Caro («Tickets»): _"Chicos, ¿alguien tocó staging? Ayer a la tarde cargamos 30 pedidos de prueba para probar los cupones y hoy no hay ninguno 😟 Los productos sí están."_
  3. Lucía («Tickets», about 5 s later; D197): _"Caro, ya lo estamos mirando 👀 Te aviso apenas sepamos algo."_
  4. Lucía («Devs»): _"¿Me lo mirás vos? Fijate por qué se borraron los pedidos. Staging está en otro server, `staging-01`: entrás como a prod, con `ssh staging-01` desde tu notebook."_
  5. Lucía: _"Yo arrancaría por la base: fijate en sus logs cómo arrancó. Avisame cuando veas algo."_ (The lead names the place, not the command: `docker logs` is Act 1's. This line is question 1's ask: Lucía waits; no timed line follows, she never looks for the user.)
- **Terminal outputs (staging-01):**
  - `docker ps`: the five running containers (`lumen-migrations` exited, so only `docker ps -a` lists it, `Exited (0) 38 minutes ago`), all `Up 38 minutes` (at 09:30:00; the minutes go up with the clock), `lumen-api` `(healthy)`; ports as on prod.
  - `docker volume ls`:

    ```
    DRIVER    VOLUME NAME
    local     a3f9c1e07b2d48e6915fd0c37a8b41e2c6d9057f3e18ab24c7d6e05f9a1b3c84
    local     lumen_dbdata
    ```

    (Anonymous volumes are listed by their 64-hex name; Docker sorts by name. The hex is implementation data, fixed per world.)

  - `docker volume inspect lumen_dbdata` (label set captured, C6-07: `config-hash`, `project`, `version`, `volume`; the capture ran Compose 5.8.0, the world says 5.8.1):

    ```
    [
        {
            "CreatedAt": "2025-12-12T08:51:02Z",
            "Driver": "local",
            "Labels": {
                "com.docker.compose.config-hash": "<64-hex>",
                "com.docker.compose.project": "lumen",
                "com.docker.compose.version": "5.8.1",
                "com.docker.compose.volume": "dbdata"
            },
            "Mountpoint": "/var/lib/docker/volumes/lumen_dbdata/_data",
            "Name": "lumen_dbdata",
            "Options": null,
            "Scope": "local"
        }
    ]
    ```

  - `docker inspect -f '{{json .Mounts}}' lumen-db` (one line; captured, C6-07: the bind first, then the volume): `[{"Type":"bind","Source":"/srv/lumen/seed","Destination":"/docker-entrypoint-initdb.d","Mode":"ro","RW":false,"Propagation":"rprivate"},{"Type":"volume","Name":"lumen_dbdata","Source":"/var/lib/docker/volumes/lumen_dbdata/_data","Destination":"/var/lib/mysql","Driver":"local","Mode":"rw","RW":true,"Propagation":""}]`. On `lumen-redis`: one `volume` mount, `Name` the 64-hex, `Destination` `/data`, `Mode` `""`. `docker volume inspect` of an anonymous volume shows `"Labels": {"com.docker.volume.anonymous": ""}` (captured).
  - `docker logs lumen-db` (head; MySQL writes its entrypoint notes to stdout and the server's lines to stderr, both shown; captured on 8.0.46, `reference/outputs/act6-02`, C6-01: the `…` stand for the server's lines there, which the simulator copies, including `Temporary server started.` and the temporary server's `ready for connections` with `port: 0`):

    ```
    2025-12-12 08:51:03+00:00 [Note] [Entrypoint]: Entrypoint script for MySQL Server 8.0.46-1.el9 started.
    2025-12-12 08:51:03+00:00 [Note] [Entrypoint]: Switching to dedicated user 'mysql'
    2025-12-12 08:51:03+00:00 [Note] [Entrypoint]: Entrypoint script for MySQL Server 8.0.46-1.el9 started.
    2025-12-12 08:51:03+00:00 [Note] [Entrypoint]: Initializing database files
    …
    2025-12-12 08:51:12+00:00 [Note] [Entrypoint]: Database files initialized
    2025-12-12 08:51:12+00:00 [Note] [Entrypoint]: Starting temporary server
    …
    2025-12-12 08:51:15+00:00 [Note] [Entrypoint]: Creating database lumen
    2025-12-12 08:51:15+00:00 [Note] [Entrypoint]: Creating user lumen
    2025-12-12 08:51:15+00:00 [Note] [Entrypoint]: Giving user lumen access to schema lumen

    2025-12-12 08:51:15+00:00 [Note] [Entrypoint]: /usr/local/bin/docker-entrypoint.sh: running /docker-entrypoint-initdb.d/01-catalogo.sql


    2025-12-12 08:51:16+00:00 [Note] [Entrypoint]: Stopping temporary server
    2025-12-12 08:51:18+00:00 [Note] [Entrypoint]: Temporary server stopped

    2025-12-12 08:51:18+00:00 [Note] [Entrypoint]: MySQL init process done. Ready for start up.
    …
    2025-12-12T08:51:19.402113Z 0 [System] [MY-010931] [Server] /usr/sbin/mysqld: ready for connections. Version: '8.0.46'  socket: '/var/run/mysqld/mysqld.sock'  port: 3306  MySQL Community Server - GPL.
    ```

    On prod-01, `docker logs lumen-db` starts at Thursday 22:41:31 with the two `Entrypoint script … started` lines and `Switching to dedicated user 'mysql'`, then the server's start-up and `ready for connections`: **no** `Initializing database files` (the data directory was not empty). That contrast is what the `volume-lifecycle` entry points at.

  - `ls -l seed` in `/srv/lumen`: `-rw-r--r-- 1 dev dev 41237 Dec 11 16:12 01-catalogo.sql`. `head` of it: a comment `-- Catálogo de prueba para staging (Nico)`, then `CREATE TABLE` statements.
  - The count (optional): `docker exec lumen-db sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "SELECT COUNT(*) FROM lumen.orders"'` → on stderr `mysql: [Warning] Using a password on the command line interface can be insecure.`, on stdout `COUNT(*)` and `0` (batch format without a TTY; with `-it`, MySQL's boxed table; captured, C6-06).
- **Question 1** (the user's report to Lucía, in «Devs», D198). Its ask is line 5 (_"… Avisame cuando veas algo."_): there is no separate question line, and the options are what the user tells her. Options offered once the user, **on staging-01**, saw one of the init lines of `lumen-db`'s log: `Initializing database files`, `Database files initialized`, `Creating database lumen` or `MySQL init process done. Ready for start up.` (any reader: `docker logs` with or without filters, `docker compose logs db`). Only the log counts here: `CreatedAt` is question 2's.
- **Disabled text:** _"Vas a poder contarle cuando hayas mirado los logs de la base de staging."_

  | Option (what the user tells Lucía)                                              | Lucía's reply                                                                                                                                                              |
  | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **MySQL arrancó bien, pero de cero: hoy temprano inicializó una base nueva** ✅ | Line 6 → lines 7 to 9 (not «vacía»: the seed filled it during the init, D205)                                                                                              |
  | MySQL tiró un error al arrancar y perdió los datos                              | _"¿Dónde ves un error? No hay ningún `[ERROR]`: los `[Warning]` son avisos de configuración, no fallas. Fijate qué dice que hizo al arrancar: las líneas `[Entrypoint]`."_ |
  | Nada raro: arrancó y quedó lista                                                | _"Quedó lista, sí. Pero mirá lo que hizo antes: `Initializing database files`, `Creating database lumen`… Eso no lo hace en cada arranque."_                               |
  | Se reinició, y al reiniciarse se borran los datos                               | _"Reiniciar no borra datos: la base de prod se recreó anoche y tiene todo. Lo raro es otra cosa: fijate qué dice que hizo al arrancar."_                                   |

  (Every reply reads the log the user has on screen: the `[Warning]` lines are real, captured in act6-02: `--skip-host-cache` deprecated, the self-signed CA, the `--pid-file` path, and at init `root@localhost is created with an empty password`; no `[ERROR]`.)

- **After question 1** (in «Devs»; Uri's playtest, 2026-12-14: the volume is explained here, when the finding asks for it, D198): 6. Lucía: _"Eso: arrancó de cero, como si fuera la primera vez. O sea que no encontró sus datos."_ (Map: the _"arrancó de cero"_ chip.) 7. Lucía: _"Es que los datos de la base no viven en el contenedor: viven en un **volumen**. Es un espacio en el disco del server que maneja Docker y que se monta adentro del contenedor; acá, en `/var/lib/mysql`, donde MySQL guarda todo."_ (`volumes-and-data` unlocks.) 8. Lucía: _"Lo importante es que el volumen **sobrevive al contenedor**: si el contenedor se borra o se recrea, el volumen sigue ahí, con todo adentro. Anoche la base de prod se recreó y no perdió nada por eso."_ 9. Lucía: _"`docker volume ls` lista los volúmenes del server, y `docker volume inspect <volumen>` te muestra la ficha de uno: en `CreatedAt`, cuándo se creó. Fijate si el de la base de staging es el de ayer, y contame."_ (The `<volumen>` is inside Lucía's prose, as in M6.3's line 2; the name comes from `volume ls`. This line is question 2's ask.)
- **Question 2** (the user's second report, in «Devs»; its ask is line 9) — options offered once the user, **on staging-01**, saw `lumen_dbdata`'s `CreatedAt` (a `volume inspect` that printed it). The init log no longer opens it (D198).
- **Disabled text:** _"Vas a poder contarle cuando sepas cuándo se creó el volumen de la base de staging."_

  | Option (what the user tells Lucía)                                                  | Lucía's reply                                                                                                                                       |
  | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Es nuevo: se creó hoy temprano, a la misma hora en que MySQL arrancó de cero** ✅ | _"Eso: el volumen de ayer, con los pedidos adentro, ya no existe. Alguien lo borró, y al levantar la base Docker creó uno nuevo, vacío."_ → line 10 |
  | Es el de ayer: los pedidos se borraron adentro                                      | _"Mirá bien `CreatedAt`: es de hoy, no de ayer."_                                                                                                   |
  | Recrearon el contenedor de la base, y el volumen se fue con él                      | _"Recrear el contenedor no toca su volumen: es lo que pasó anoche en prod, y está todo. A este volumen lo borró alguien."_                          |
  | MySQL lo vació al arrancar                                                          | _"MySQL no crea ni borra volúmenes: eso lo hace Docker. MySQL encontró uno vacío y arrancó de cero."_                                               |

- **After question 2** (in «Devs» unless stated): 10. Lucía: _"Hay un comando que hace justo eso: `docker compose down -v`. `down` baja y borra los contenedores del proyecto; la `-v` no es «verbose», es «volúmenes»: se lleva también los suyos. Y no pregunta."_ (`volume-lifecycle` unlocks.) 11. Nico (no introduction, D203): _"Uh… fui yo 🙈 Hoy temprano hice `down -v` en staging para probar las migraciones desde cero. No sabía que Caro tenía pedidos ahí, perdón."_ (Map: the ghost volume.) 12. Lucía: _"Staging es para eso, tranqui."_
  - In «Tickets» (D196), Nico: _"Caro, perdón: los pedidos de staging me los llevé yo, probando algo 🙈"_ Caro: _"Bueno, los cargamos de nuevo más tarde 😅"_
  13. Lucía (Uri's playtest, 2026-12-14: why the products came back is explained, not guessed, D199): _"Y lo de los productos, que Caro dijo que sí están, tiene sentido. Los pedidos los cargó su equipo a mano, así que vivían solamente en el volumen. Los productos, no: los carga un archivo que Nico dejó en el server, en `/srv/lumen/seed`. ¿Cómo llega ese archivo a la base? `docker inspect -f '{{json .Mounts}}' lumen-db` te muestra lo que tiene montado. Fijate."_ (`inspect -f` is Act 1's, M1.4; `.Mounts` is the new field. D205, teaching review proposal 4: the user sees the mount first, and Lucía explains what they are looking at.)
- **When the bind mount was seen** (per the validation: `.Mounts`, or the `compose.yaml` line; if it was seen before line 13, about 3 s after it), in «Devs». Lines 14 and 15 read what the user has on screen: 14. Lucía, by what was seen: - `.Mounts` (any inspect): _"Ahí está: además del volumen (`"Type":"volume"`, en `/var/lib/mysql`), tiene montada la carpeta `/srv/lumen/seed` del server en `/docker-entrypoint-initdb.d`: `"Type":"bind"`. Eso es un **bind mount**. Se parece a un volumen, pero la carpeta es tuya, no de Docker: Docker no la maneja ni la borra nunca. Por eso el `down -v` no la tocó."_ - Only `compose.yaml`: _"Ahí está, abajo de `volumes:` en `db`: además de `dbdata`, el volumen, la línea `./seed:/docker-entrypoint-initdb.d:ro` monta la carpeta `seed` del server adentro de la base. Eso es un **bind mount**. Se parece a un volumen, pero la carpeta es tuya, no de Docker: Docker no la maneja ni la borra nunca. Por eso el `down -v` no la tocó."_ 15. Lucía: _"Sirve para darle al contenedor archivos que querés tener a mano en el server: configuración, scripts, o este catálogo. Nico la montó en `/docker-entrypoint-initdb.d`, que es donde la imagen de MySQL busca qué correr cuando arranca con la base vacía. Por eso hoy, al arrancar de cero, cargó los productos sola."_ (If the user saw the log line `running /docker-entrypoint-initdb.d/01-catalogo.sql`, the line ends with _"Es la línea `running /docker-entrypoint-initdb.d/01-catalogo.sql` que viste en los logs."_)
- **Closing** (right after line 15). Lucía, by what was seen:
  - `.Mounts`: _"Y fijate el `"RW":false`: es de solo lectura, la base la lee pero no la puede cambiar. En el `compose.yaml` de staging lo ves también, abajo de `volumes:` en `db`: `./seed:/docker-entrypoint-initdb.d:ro`."_
  - Only `compose.yaml`: _"Y el `:ro` del final la monta de solo lectura: la base la lee, pero no la puede cambiar. En el contenedor lo ves con `docker inspect -f '{{json .Mounts}}' lumen-db`."_
  - Then: _"En prod no hay seed, y no lo queremos. Y eso es lo que me preocupa: allá, lo que se pierde no vuelve de ningún lado."_ → M6.2.
- **Hints**, by stage (D198: a hint never names what Lucía has not introduced yet):
  - **Before question 1:**
    1. _"Si los pedidos desaparecieron, empezá por la base: sus logs cuentan cómo arrancó esta vez."_
    2. _"En staging-01 (`ssh staging-01` desde tu notebook): `docker logs lumen-db`. Las primeras líneas, las de `[Entrypoint]`, dicen qué hizo MySQL al arrancar."_
    3. _"Los logs de `lumen-db` en staging empiezan hoy temprano con `Initializing database files`, `Creating database lumen`…: MySQL arrancó bien, pero inicializó una base nueva. Respuesta: «MySQL arrancó bien, pero de cero: hoy temprano inicializó una base nueva»."_
  - **Before question 2:**
    1. _"Si MySQL arrancó de cero, no encontró sus datos. ¿Es el mismo volumen de ayer?"_
    2. _"En staging-01: `docker volume ls`, y después `docker volume inspect lumen_dbdata`. Mirá `CreatedAt`."_
    3. _"`lumen_dbdata` se creó hoy temprano, a la misma hora en que MySQL inicializó la base: el volumen de ayer ya no existe. Respuesta: «Es nuevo: se creó hoy temprano, a la misma hora en que MySQL arrancó de cero»."_
  - **After line 13:**
    1. _"Lucía quiere que veas cómo llega la carpeta del seed a la base: qué tiene montado `lumen-db`."_
    2. _"En staging-01: `docker inspect -f '{{json .Mounts}}' lumen-db`, o `cat /srv/lumen/compose.yaml`."_
    3. _"`.Mounts` lista dos montajes: `"Type":"bind"`, de `/srv/lumen/seed` en `/docker-entrypoint-initdb.d`, de solo lectura, y `"Type":"volume"`, de `lumen_dbdata` en `/var/lib/mysql`. Con verlos alcanza."_
- **Reactions:** **`volume inspect` of the anonymous one:** the user inspected redis's anonymous volume on staging. Lucía: _"Ese es el de redis: su imagen pide un volumen en `/data`, y como nuestro `compose.yaml` no le da uno con nombre, Docker le crea uno anónimo. También es de hoy: `down -v` borra los anónimos del proyecto."_ Before line 10 the last sentence is only _"También es de hoy."_ (`down -v` is not named yet). Once. Act-wide ones (wrong host, SSH from prod-01).
- **Manual:** `volumes-and-data` — _"¿Dónde quedan los datos? Volumen y bind mount"_ (line 7) · `volume-lifecycle` — _"Qué borra cada comando"_ (line 10).

### M6.2 — "¿Y si le pasaba a prod?"

- **Type:** intervene + answer.
- **Trigger:** M6.1's closing: Lucía's worry.
- **Goal:** the first backup of production's database, in a file on prod-01, outside Docker, and not broken.
- **Guide text** (Primer Día, Misión tab): _"Hacé un backup de la base de prod en `/srv/backups`, y fijate que no esté vacío."_
- **New concepts** (D201, Uri's playtest, 2026-12-14: the goal is not what a dump is, but how `sh -c` reads the container's variables and how `>` saves a file on the server): **`sh -c '…'` in a `docker exec`**, for a command that needs something that exists only inside the container (here, `$MYSQL_ROOT_PASSWORD`); **`>` to a file on the server**, for output you want kept as a file, and where it writes depending on the quotes (outside: the host; inside: the container's **writable layer**, named here for the first time, D200). The dump is the worked example of both, and its MySQL part comes ready, so the user only puts the two together. Checking a dump (`ls -lh`, `head`, `tail`). **Reaction or Manual only** (teaching review, proposal 6): why not `-t` (the tainted-dump reaction and `backup-mysqldump`) and `--single-transaction` (the Manual and hint 2's command; no line explains it in the chat).
- **Expected path:** `ssh prod-01` → `ls -la /srv/backups` (empty) → `docker exec lumen-db sh -c 'mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/lumen-2025-12-12.sql` (lines 4 to 9 put together; the hints use the same form, D207; the Wiki's runbook row and the Manual add `exec` before `mysqldump`, the image page's form: both are valid; the warning shows in the Terminal, not in the file) → `ls -lh /srv/backups` → `head -5` / `tail -1` of the file → question.
- **Alternative paths:** any file name and any path on prod-01's filesystem the user can write (`~`, `/tmp` **of the host**; Lucía's closing line asks to keep it in `/srv/backups` and the Wiki says so; any valid file counts); `--all-databases` instead of `--databases lumen` (valid, bigger: it includes `mysql`'s system tables); without `--single-transaction` (valid; the Manual says why to use it); `docker compose exec -T db sh -c '…' > file` from `/srv/lumen`; dumping inside the container and then `docker cp lumen-db:/tmp/<file> /srv/backups/` (valid once the copy exists on the host; the reaction about the leftover file still fires); `| gzip > file.sql.gz` is not supported (honest message, section 7).
- **Trap (emerges, not forced; D131):** the natural first try for someone who thinks "the database is in the container" is to dump **inside** it: `docker exec lumen-db sh -c 'mysqldump … > /tmp/backup.sql'` (the redirection inside the quotes runs in the container). It works, and the file is in `lumen-db`'s **writable layer**: anything that recreates the container (Thursday's `up -d`, any password rotation) removes it, and if the volume goes, the container goes with it. Since D200 line 8 says where a `>` inside the quotes would write, so the trap is now a slip (the `>` typed inside the quotes, or a deliberate try), and the reaction shows it on the user's own file; the question's distractors carry the same idea for users who never try it.
- **Validation:** a **backup of prod-01's database** exists (a `valid` dump on prod-01's filesystem) **and** the user looked at it (an `ls -l`/`ls -lh` that listed it with its size, or a `head`/`tail`/`wc`/`du` of it) **and** the question answered.
- **Map:** `/srv/backups` on prod-01's file strip (empty, then with the dump's node and its _"mysqldump"_ arrow); a dump inside the container as the red chip on the writable slab (or on the `lumen_dbdata` cylinder, _"backup · se va con el volumen"_, when written under `/var/lib/mysql`, D206).
- **Manual:** `backup-mysqldump`.

**Executable detail**

- **Chat:**
  1. Lucía: _"Lo de staging se arregla cargando de nuevo. Pero si le pasaba a prod… no sé si tenemos un backup de la base."_
  2. Lucía: _"Creo que en prod-01 había una carpeta para eso: `/srv/backups`. Ojo, que es en producción, no en staging: salí de staging-01 (`exit`), entrá a prod-01 y fijate qué hay."_ (It names the server: the user is on staging-01 after M6.1.)
  3. (When the user listed `/srv/backups` on prod-01; until then Lucía stays quiet, with no timed line: she never looks for the user, Uri's playtest, 2026-12-14.) By state at that moment (D206):
     - **Empty listing:** Lucía: _"Vacía 😬 Nunca hicimos uno. Hagamos el primero ya."_ → lines 4 to 9.
     - **A failed (0-byte) dump already there:** the same line 3, then lines 4 to 9 as written; the cause reactions below still apply to the failed line.
     - **A valid dump of prod-01 already on prod-01** (at the first listing, or, if the folder was never listed, as soon as the user looked at a valid dump on prod-01 per the validation's "looked at"): Lucía: _"¡Ya hiciste uno! 🙌 Fijate que no esté vacío."_ Then only line 8 (so the writable layer is named and the Map's slab appears), then the question. Lines 4 to 7 and 9 are skipped.
     - Whatever the branch, the question is asked right after the last line said, so no path leaves it unasked.
     - **`/srv/backups` listed on staging-01** (before line 3, once): Lucía: _"Esa es la de staging 🙂 La de prod: `exit` y `ssh prod-01`."_ It does not count as line 3's listing.
  4. Lucía: _"El backup lo saca `mysqldump`, un programa que viene con MySQL: imprime la base entera como SQL, todo lo que hace falta para crearla de nuevo. Esa parte te la paso armada, porque es de MySQL y no de Docker: `mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen`"_
  5. Lucía: _"Para correrlo en `lumen-db` te faltan dos cosas de Docker, y este comando necesita las dos. **La primera** es por la contraseña: no la escribas, está en `$MYSQL_ROOT_PASSWORD`, una variable que existe **adentro** del contenedor, no en prod-01. Si la mandás así nomás en un `docker exec`, tu shell la reemplaza antes de que el comando salga, y como en el server no existe, la reemplaza por nada."_
  6. Lucía: _"Para eso está `sh -c`. `docker exec lumen-db sh -c '<comando>'` corre un shell (`sh`) adentro del contenedor, y `-c` le pasa el comando a correr, entero, entre comillas. Con comillas **simples**, tu shell no toca nada de lo de adentro: la variable la reemplaza el shell del contenedor, que sí la tiene. Te sirve cada vez que un comando necesita algo que solo existe adentro."_
  7. Lucía: _"**La segunda** es dónde queda el backup: `mysqldump` lo imprime en pantalla, y lo queremos en un archivo **de prod-01**. Eso lo hace `>`: `comando > archivo` guarda en el archivo lo que el comando imprime como salida; los avisos y errores siguen saliendo en pantalla. Va al final, **afuera** de las comillas: así lo hace tu shell, en el server, y el archivo queda en `/srv/backups/<nombre>.sql`."_
  8. Lucía: _"Si el `>` quedara adentro de las comillas, lo haría el shell del contenedor, y el archivo quedaría adentro del contenedor (si esa carpeta existe ahí adentro), en su **capa de escritura**: la que se va con él cuando se borra o se recrea. El `up -d` de anoche se lo hubiera llevado."_ (D200: the writable layer is named here, where a file can land in it; Map: the slab appears on every container box.)
  9. Lucía: _"Ahora juntá las dos: el `mysqldump` de arriba entre las comillas del `sh -c`, y el `>` afuera, al final."_
     (Uri's playtests, 2026-12-14. First: the old two lines needed a web search, so MySQL's part comes ready, since this is a Docker course. Second, D201: each Docker piece is explained by the situation it is for (a variable that exists only inside the container; output you want saved as a file on the server), with the dump as the example of both, so all that is left is to put them together. The `<comando>` and `<nombre>` are inside Lucía's prose; the literal-placeholder reaction still catches them if typed.)
- **Terminal outputs (prod-01):**
  - `ls -la /srv/backups`: `total 8`, `.` (`drwxr-xr-x 2 dev dev 4096 Mar  4  2025 .`) and `..`; nothing else.
  - **The dump**, `docker exec lumen-db sh -c 'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/lumen-2025-12-12.sql`: about 4 s; on the Terminal (stderr) `mysqldump: [Warning] Using a password on the command line interface can be insecure.`; exit 0; the file gets the dump. `ls -lh /srv/backups` → `-rw-rw-r-- 1 dev dev 46M Dec 12 09:41 lumen-2025-12-12.sql` (the time is the run's; `dev`'s umask is 002).
  - `head -5` of the dump (captured on 8.0.46, C6-02):

    ```
    -- MySQL dump 10.13  Distrib 8.0.46, for Linux (x86_64)
    --
    -- Host: localhost    Database: lumen
    -- ------------------------------------------------------
    -- Server version	8.0.46
    ```

    `tail -1` → `-- Dump completed on 2025-12-12  9:41:07` (act6-08's line, `-- Dump completed on 2026-12-06 16:54:24`, shows the shape; mysqldump pads the hour to two characters with a space, so 09:41 gives two spaces, ⚠️ the single-digit hour was not captured, C6-02). `grep -c "INSERT INTO \`orders\`"`and similar are supported as plain`grep`on the file.`wc -l` gives a plausible line count (implementation data).

  - **Inside the container** (the trap): `docker exec lumen-db sh -c 'mysqldump … > /tmp/backup.sql'` → the warning on the Terminal, exit 0, no file on the host. `docker exec lumen-db ls -lh /tmp` shows it (`-rw-r--r-- 1 root root 46M …`). `docker cp lumen-db:/tmp/backup.sql /srv/backups/` → exit 0; without a TTY it prints nothing (captured, C6-12); in the Terminal (a TTY) the simulator prints `Successfully copied 48.2MB to /srv/backups/` (⚠️ the TTY line is still unconfirmed, C6-12).
  - **`>` inside the quotes, to a folder the container does not have** (`docker exec lumen-db sh -c 'mysqldump … > /srv/backups/x.sql'`): the container's shell cannot open the file, so `mysqldump` never runs: `sh: line 1: /srv/backups/x.sql: No such file or directory`, exit 1, no file anywhere (⚠️ not captured: the `mysql:8.0` image is Oracle Linux 9, whose `/bin/sh` is bash 5.1, which prints the `line 1:` prefix for `-c` strings; verify, C6-18).
  - **`>` inside the quotes, into the volume** (`… sh -c 'mysqldump … > /var/lib/mysql/backup.sql'`): it works like `/tmp` (the warning, exit 0), but the file is in `lumen_dbdata`, not in the writable layer: it survives a recreation and goes with the next `down -v` (D206: modeled as a third place, not ruled out; the honest answer is short). `docker exec lumen-db ls -lh /var/lib/mysql/backup.sql` shows it, owner `root`.
  - **Double quotes around the `sh -c` string** (`sh -c "mysqldump -uroot -p$MYSQL_ROOT_PASSWORD …"` or with escaped inner quotes): the host shell expands the variable before Docker gets the line, so `mysqldump` receives `-p` with nothing: the same output as the next case (C6-03's line), exit 2, a 0-byte file.
  - **Single quotes without `sh -c`** (`docker exec lumen-db mysqldump -uroot -p'$MYSQL_ROOT_PASSWORD' --databases lumen > /srv/backups/x.sql`): nobody expands it, so the password is the literal text `$MYSQL_ROOT_PASSWORD`: `mysqldump: [Warning] Using a password on the command line interface can be insecure.` then `mysqldump: Got error: 1045: Access denied for user 'root'@'localhost' (using password: YES) when trying to connect`, exit 2, a 0-byte file (the wrong-password form, captured shape, C6-02/C6-03).
  - **Variable expanded by the host** (no `sh -c`): `docker exec lumen-db mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen > /srv/backups/x.sql` → the host has no such variable, so `mysqldump` gets `-p` with nothing: it asks for a password, reads none (no `-i`), and fails. On the Terminal, on one line (captured, C6-03): `Enter password: mysqldump: Got error: 1045: Access denied for user 'root'@'localhost' (using password: NO) when trying to connect`; exit 2; **the file is created anyway, 0 bytes** (the shell opened it before running the command).
  - **With `-t`** (`docker exec -it lumen-db sh -c 'exec mysqldump …' > file`; `docker compose exec db …` does **not** do this: Compose allocates no TTY when stdout is not a terminal, so its dump is clean, D161): the TTY merges the container's stderr into stdout, so the **warning becomes the file's first line**, and every line ends in `\r\n`. `head -1` of the file shows `mysqldump: [Warning] Using a password on the command line interface can be insecure.` The file is `tainted` (Act 6 conventions): a restore of it fails with `ERROR 1064 (42000) at line 3: You have an error in your SQL syntax; check the manual that corresponds to your MySQL server version for the right syntax to use near 'mysqldump: [Warning] Using a password on the command line interface can be insec' at line 1`, exit 1 (captured, C6-05: the client counts the statement from line 3, the warning's text is reported at its own line 1).
  - **Wrong password variable** (`$MYSQL_PASSWORD` with `-uroot`): `Access denied for user 'root'@'localhost' (using password: YES)`, exit 2, a 0-byte file. With `-ulumen -p"$MYSQL_PASSWORD"`: the container's `MYSQL_PASSWORD` is the **new** one since Thursday (it was recreated with it), so the dump works, as user `lumen` (accepted: it is a valid dump of `lumen`). On stderr, besides the password warning, `mysqldump: Error: 'Access denied; you need (at least one of) the PROCESS privilege(s) for this operation' when trying to dump tablespaces`; the dump continues, completes with the same size, and exits 0 (captured, C6-02).
- **Dump reactions** (each once per act, by state):
  - **Inside the container:** a dump exists only in `lumen-db`'s writable layer 15 s after it was written. Lucía: _"Ese archivo quedó adentro del contenedor, en su capa de escritura. El `up -d` de anoche lo hubiera borrado al recrear la base. Sacalo al server: hacelo de nuevo con el `>` afuera de las comillas, y borrá el de adentro (`docker exec lumen-db rm /tmp/<archivo>`)."_ (The path in the line is the user's.) **Leftover copy:** whenever a valid dump exists on prod-01's filesystem and a dump is still in `lumen-db` (writable layer or volume), however the host copy was made (a new dump or `docker cp`): _"Y el de adentro, borralo: ocupa 46 MB en el contenedor. Regla 4 😉"_ Once. (`docker exec lumen-db rm <path>` clears it.)
  - **Inside the volume:** a dump exists only under `/var/lib/mysql` in `lumen-db`, 15 s after it was written. Lucía: _"Ese quedó en `/var/lib/mysql`, o sea en el volumen de la base: sobrevive a un `up -d`, pero se va con el próximo `down -v`, junto con lo que protege. Sacalo al server: el `>` va afuera de las comillas."_ (Map: the red chip goes on the `lumen_dbdata` cylinder, _"backup · se va con el volumen"_.)
  - **Folder missing inside the container** (the `No such file or directory` from `sh`): Lucía: _"Ese `>` quedó adentro de las comillas: lo corrió el shell del contenedor, y adentro no hay `/srv/backups`. Ponelo afuera, al final."_ (The path is the user's.)
  - **Empty file:** a 0-byte dump on the host after the user listed it, or 10 s after the command, when no reaction below already explained the line. Lucía: _"Pesa 0 bytes: el `>` creó el archivo, pero el dump falló. Fijate el error que quedó en la terminal."_
  - **Each mistake by its cause** (on the line, once each; Uri's playtest, 2026-12-14: one line blamed the missing `sh -c` for every failed dump):
    - **`sh -c` without quotes** (`sh -c mysqldump -u root …`): `sh` runs only the word after `-c`; the file gets `mysqldump`'s usage. Lucía: _"Mirá qué quedó en el archivo: la ayuda de `mysqldump`, no la base. `sh -c` toma como comando **solo** lo que le sigue, y sin comillas eso es `mysqldump` sola, sin opciones: el resto (`-u`, `root`…) lo ignora. Todo el `mysqldump` va **entre comillas simples** después de `sh -c`: `sh -c 'mysqldump …'`."_
    - **`-p` with a space** (`-p "$MYSQL_ROOT_PASSWORD"`): `mysqldump` asks for the password. Lucía: _"`-p` va pegado a la contraseña, sin espacio: `-p"$MYSQL_ROOT_PASSWORD"`. Con un espacio, `mysqldump` te la pide (`Enter password:`), nadie la escribe y falla. El archivo quedó vacío: el `>` lo crea antes de que corra nada."_
    - **Double quotes around the `sh -c` string** (the variable expanded by the host). Lucía: _"Con comillas dobles, tu shell igual reemplaza `$MYSQL_ROOT_PASSWORD` antes de mandarlo, y en prod-01 no existe: le llegó vacía. Por eso van simples: `sh -c '…'`."_
    - **Single quotes without `sh -c`** (`Access denied … (using password: YES)`, 0 bytes). Lucía: _"Con comillas simples tu shell no la toca, pero sin `sh -c` nadie la reemplaza: a `mysqldump` le llega el texto `$MYSQL_ROOT_PASSWORD`."_
    - **Variable expanded by the host** (no `sh -c` at all, and the variable not in single quotes; D206 narrows it to this case). Lucía: _"El archivo quedó vacío: el dump falló. `$MYSQL_ROOT_PASSWORD` sin `sh -c '…'` la reemplaza **tu** shell, en prod-01, donde no existe: le llega vacía. Adentro de `sh -c` con comillas simples, la lee el shell del contenedor, que sí la tiene."_
    - **A password typed** in a `mysql`/`mysqldump` line on prod-01 (`-p<value>`, `--password=<value>`), right or wrong; it replaces the act-wide literal-password line for those lines. Lucía (_"Te había dicho que la contraseña no se escribe 😅"_ once line 5 was said, _"Ojo: la contraseña no se escribe 😅"_ before), then, if refused: _"Además esa no es la de root: por eso el `Access denied`. Y fijate que el archivo se creó igual, vacío: el `>` lo crea antes de que corra nada. Con `$MYSQL_ROOT_PASSWORD` adentro del `sh -c '…'` no tenés que saberla: el contenedor ya la tiene."_; if it ran: _"Anduvo, pero ahora quedó en el historial de tu shell. Con `$MYSQL_ROOT_PASSWORD` adentro del `sh -c '…'`, tu shell nunca la ve: la completa el contenedor."_
  - **Tainted:** a dump whose first line is the warning, after the user looked at it (`head`) or 10 s later. Lucía: _"Mirá la primera línea 😬 Con `-t`, Docker junta los errores con la salida, y el warning quedó adentro del backup. Así no se restaura. Sin `-t`, el warning va a la pantalla y el archivo queda limpio."_ (Only `docker exec -t`/`-it` produces it; `docker compose exec` with stdout redirected has no TTY, D161.)
  - Act-wide: literal password (other lines than `mysql`/`mysqldump`).
- **Question** (Lucía) _"¿Por qué el backup va en `/srv/backups` y no adentro del contenedor, al lado de los datos?"_ — asked after the last line of line 3's branch (line 9, or line 8 in the «¡Ya hiciste uno!» branch, D206) and open at once: it is about why, and what the user heard so far answers it (the volume from M6.1's lines 7–8, the writable layer from line 8 here; Uri's playtest, 2026-12-14). The mission still closes only with the backup made and looked at.

  | Option                                                                      | Lucía's reply                                                                                                                                                          |
  | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Para que `mysqldump` corra más rápido                                       | _"Tarda lo mismo: lo que cambia es dónde termina el archivo."_                                                                                                         |
  | **Para que no se pierda con lo que protege: el contenedor o el volumen** ✅ | _"Eso. En la capa se va con el próximo `up -d` que recree la base; en `/var/lib/mysql`, con el volumen. Un backup que muere con los datos no es un backup."_ → closing |
  | Porque adentro del contenedor no hay lugar                                  | _"Lugar hay: la capa de escritura crece lo que haga falta. El problema es que se va con el contenedor."_                                                               |
  | Porque en `/var/lib/mysql` MySQL lo borraría al arrancar                    | _"MySQL no lo borraría. Pero `/var/lib/mysql` es el volumen: un `down -v` como el de hoy se lo lleva junto con la base."_                                              |

- **Closing:** Lucía: _"Primer backup de Lumen 🎉 Y que viva en `/srv/backups`, con la fecha en el nombre."_ Then: _"Ahora, lo más importante: un backup que nunca restauraste es una esperanza, no un backup."_ → M6.3.
- **Hints:**
  1. _"`mysqldump` imprime la base entera; lo que imprime tiene que terminar en un archivo del server, no del contenedor. Y la contraseña no la escribas: el contenedor ya la tiene en una variable."_ (Teaching review, proposal 4: the concept, without the shell mechanics that hint 2 gives.)
  2. _"En prod-01: `docker exec lumen-db sh -c 'mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/lumen-2025-12-12.sql`. Sin `-t`. Después, `ls -lh /srv/backups` y `head -5` del archivo."_
  3. _"`docker exec lumen-db sh -c '…mysqldump…'` corre el dump adentro: las comillas simples hacen que `$MYSQL_ROOT_PASSWORD` se lea adentro del contenedor, donde existe. El `>` afuera de las comillas lo ejecuta tu shell, así que el archivo queda en `/srv/backups` del server. Sin `-t`, el warning de la contraseña sale por pantalla y no entra al archivo. Con `ls -lh` ves que pesa unos 46 MB, y `head` empieza con `-- MySQL dump`. Respuesta: «Para que no se pierda con lo que protege: el contenedor o el volumen»."_
- **Manual:** `backup-mysqldump` — _"Backup de MySQL: `mysqldump` desde afuera"_.

### M6.3 — "Probá que vuelve"

- **Type:** intervene + answer + clean up.
- **Trigger:** M6.2's closing.
- **Goal:** restore the backup into a throwaway MySQL on prod-01, see the orders inside, understand what a backup holds, and leave nothing behind.
- **Guide text** (Primer Día, Misión tab): _"Restaurá el backup en un MySQL de prueba, contá los pedidos ahí y en prod, y después borrá el contenedor y el volumen de la prueba."_ (Uri's playtest, 2026-12-14: «limpiá» did not say what to remove.)
- **New concepts:** restoring with `docker exec -i … < file` (`-i` passes the host's stdin; `-it` with redirected input fails); waiting for MySQL's "ready for connections"; a backup is a snapshot; `docker volume rm` and what `docker volume prune` does since Engine 23 (anonymous only); the anonymous volume a `docker run` of `mysql` leaves when nobody names one.
- **Expected path:** `docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0` → `docker logs -f restore-test` (or `docker logs` again) until the second `ready for connections` → `docker exec -i restore-test sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < /srv/backups/lumen-2025-12-12.sql` → `docker exec restore-test sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "SELECT COUNT(*) FROM lumen.orders"'` → the same count on `lumen-db` (higher) → question → `docker rm -f restore-test` → `docker volume rm restore_test` → `docker volume ls`.
- **Alternative paths:** another name or password; `-e MYSQL_ROOT_PASSWORD=…` with the literal password in the `mysql` commands (`-pprueba`: fine on a throwaway, no reaction); no `-v` (Docker creates an **anonymous** volume, see the cleanup); `cat file | docker exec -i …`; the count with `mysql … lumen -e "SELECT COUNT(*) FROM orders"`; `docker stop` + `docker rm`; `docker rm -fv restore-test` (removes the anonymous volume with it, not a named one); `docker volume prune` for the anonymous one (honest prompt).
- **Validation:** the backup _restored into_ a container that is not `lumen-db` (any name) **and** the user saw a count of `lumen.orders` from that container **and** the question answered **and** the cleanup: no container from the restore test exists and no volume it created remains (named or anonymous).
- **Map:** the `restore-test` box and its cylinder; the _"restaurado"_ arrow; the orders chips (on `restore-test` and, if counted, on `lumen-db`); the box and cylinder fading on cleanup.
- **Manual:** `restore-test`.

**Executable detail**

- **Chat:**
  In four numbered steps (Uri's playtest, 2026-12-14: he created the test MySQL and queried it before loading the backup). As in M6.2, the MySQL parts come ready and the Docker parts are explained. Uri understood them in his second playtest (2026-12-14) and they stay as written; they are flagged for a third-party playtest, since Uri already knew the act (D204).
  1. Lucía: _"Ahora probemos que el backup vuelve: lo cargamos en un MySQL de prueba, acá en prod-01, y contamos los pedidos. Son cuatro pasos."_
  2. Lucía: _"**1. Levantalo** con `docker run -d`: mismo `mysql:8.0`, con otro nombre. Un MySQL nuevo necesita una contraseña de root para arrancar (`-e MYSQL_ROOT_PASSWORD=…`, una de prueba), y dale su propio volumen con nombre (`-v <volumen>:/var/lib/mysql`), así después sabés qué borrar."_ (Teaching review, proposal 5: the two options a novice cannot guess are named, with their reason. The `<volumen>` is inside Lucía's prose, not a command to copy; the literal-placeholder reaction still catches it if typed.)
  3. Lucía: _"**2. Esperá** a que esté listo: MySQL tarda unos segundos en arrancar de cero. Está listo cuando en sus logs aparece el último `ready for connections`."_
  4. Lucía: _"**3. Cargale el backup.** Arranca vacío: no tiene la base `lumen` hasta que se la cargues. `mysql -uroot -p"$MYSQL_ROOT_PASSWORD"`, sin nada más, lee SQL de su entrada y lo ejecuta. El archivo se la da tu shell con `< /srv/backups/<archivo>` al final, y `docker exec` solo le pasa tu entrada al contenedor con `-i`. Como en el backup, el `mysql` va adentro de `sh -c '…'`."_
  5. Lucía: _"**4. Contá los pedidos**, en la de prueba y en `lumen-db`. Con `-e`, `mysql` corre una consulta y te muestra el resultado: `mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "SELECT COUNT(*) FROM lumen.orders"`. La consulta va entre comillas dobles, porque adentro de `sh -c '…'` no pueden ser simples."_
- **Terminal outputs (prod-01):**
  - `docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0` → the container's 64-hex ID, exit 0 (`mysql:8.0` is local: no pull). `docker volume ls` now lists `restore_test` (created by `run`, no Compose labels).
  - `docker logs restore-test`: the init sequence of M6.1 (`Initializing database files`, the temporary server, `ready for connections` with `port: 0` for the temporary one, `MySQL init process done. Ready for start up.`) then the final `ready for connections. Version: '8.0.46' … port: 3306`, about **15 s** after the start (act6-02's shape, C6-01). No `Creating database` lines (no `MYSQL_DATABASE`).
  - **Too early:** a `mysql` exec before the final ready → `ERROR 2002 (HY000): Can't connect to local MySQL server through socket '/var/run/mysqld/mysqld.sock' (2)`, exit 1 (captured, C6-09). (Simplification: the simulator does not model the temporary server accepting connections during the init.)
  - **The restore**, `docker exec -i restore-test sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < /srv/backups/lumen-2025-12-12.sql`: about 20 s; stderr `mysql: [Warning] Using a password on the command line interface can be insecure.`; exit 0. The dump's `CREATE DATABASE IF NOT EXISTS` creates `lumen`.
  - **Without `-i`:** the same command returns at once: the warning, exit 0, and nothing restored (the container's stdin is not attached, so `mysql` reads nothing; captured, C6-10). The count then fails: `ERROR 1049 (42000) at line 1: Unknown database 'lumen'`, exit 1 (captured, C6-10).
  - **With `-it` and `<`:** `cannot attach stdin to a TTY-enabled container because stdin is not a terminal`, exit 1, nothing runs (captured, C6-11; the same text for `docker compose exec` with `< file` typed in a terminal, since Compose then allocates a TTY: stdout is the terminal). `-t` without `-i` and a redirected stdin is not this case: it runs with stdin not attached.
  - **A tainted dump:** M6.2's `ERROR 1064 (42000) at line 3: …`, exit 1; nothing restored (MySQL stops at the first error).
  - **The count** on `restore-test` → `COUNT(*)` / `18347` (the dump's snapshot: the count when the user ran it; 18347 for a dump at 09:41). The same query on `lumen-db` → the live count, higher by the orders since the dump.
  - **Cleanup:** `docker rm -f restore-test` → `restore-test`. `docker volume rm restore_test` → `restore_test`. Before removing the container: `Error response from daemon: remove restore_test: volume is in use - [<64-hex>]`, exit 1 (captured, C6-08: the full container ID in the brackets). `docker volume prune` → `WARNING! This will remove anonymous local volumes not used by at least one container.` / `Are you sure you want to continue? [y/N] ` (captured, C6-13; with `-a` the first line says `all local volumes` instead of `anonymous local volumes`), then on `y`: `Deleted Volumes:`, the names removed (none when only named volumes are unused: `restore_test` is named, not touched), a blank line and `Total reclaimed space: 0B` (captured shape; the simulator prints the real size when an anonymous volume with data goes, e.g. `211.4MB` when the test ran without `-v`). On `N` or Enter: nothing more is printed, exit 0 (captured; the same for every prune prompt).
  - **Misspelled image** (`mysql:8`, `mysql:latest` are real tags and get act3-21-style pull lines from the simulated registry, D150; a clearly wrong one, `myslq:8.0`): `Unable to find image 'myslq:8.0' locally`, then `docker: Error response from daemon: pull access denied for myslq, repository does not exist or may require 'docker login'`, a blank line and `Run 'docker run --help' for more information`, exit 125 (captured, act6, C6-15: the older wording holds on 29.10.1 with the containerd store).
  - **No root password variable** (`docker run -d --name restore-test mysql:8.0`): it starts and dies; `docker ps -a` shows `Exited (1)`; its logs: `[ERROR] [Entrypoint]: Database is uninitialized and password option is not specified` and the three options `You need to specify one of the following as an environment variable:` / `- MYSQL_ROOT_PASSWORD` / `- MYSQL_ALLOW_EMPTY_PASSWORD` / `- MYSQL_RANDOM_ROOT_PASSWORD` (captured, C6-16). Docker already created its anonymous volume.
- **Act-wide, root's password with the user `lumen`** (Uri's playtest, 2026-12-14): a line with `$MYSQL_ROOT_PASSWORD` that prints `Access denied for user 'lumen'`. Lucía: _"Esa es la contraseña de root, pero el usuario es `lumen`: no van juntos. Con `$MYSQL_ROOT_PASSWORD`, el usuario es `-uroot`."_ Once. (Only `-uroot` is named: on prod, the container's `$MYSQL_PASSWORD` is no longer `lumen`'s password.)
- **Restore reactions** (once each, by state):
  - **No `-i`:** the restore command ran without `-i` and the container has no `lumen` database 5 s later. Lucía: _"Volvió enseguida y sin errores, pero no cargó nada: sin `-i`, el `<` le llega a `docker exec` y no al `mysql` de adentro."_
  - **Queried before loading** (Uri's playtest): a `mysql` exec into a container other than `lumen-db` prints `Unknown database 'lumen'`, before any restore and with no restore without `-i`. Lucía: _"Todavía está vacía: es un MySQL nuevo, sin la base `lumen`. Primero cargale el backup (el paso 3), y después contás."_
  - **Query without quotes** (Uri's playtest; any `mysql -e` on prod-01 whose query is one word followed by more words, e.g. `-e SHOW TABLES;`, which gives `Unknown database 'TABLES'` or the simulator's one-database message): Lucía: _"La consulta va entera entre comillas dobles después de `-e`: `-e "SHOW TABLES"`. Sin comillas, `mysql` se queda con la primera palabra como consulta, y la que sigue la toma como el nombre de una base."_
  - **Uninitialized MySQL:** the restore container exited 1 with the password error. Lucía: _"Mirá sus logs: MySQL no arranca de cero sin una contraseña de root."_ (And the cleanup will have its anonymous volume to remove.)
  - **Misspelled image:** Lucía: _"Fijate el nombre de la imagen: `pull access denied` casi siempre es un nombre mal escrito (o un registry privado sin `docker login`)."_
  - **Restoring into prod:** guard 5.
- **Question** (Lucía) _"Prod tiene más pedidos que la restaurada. ¿Qué pedidos tiene el backup?"_ — options offered once the user saw the count from the restore container **and** from `lumen-db` (both printed in this mission). If only the restore count was seen, after 60 s Lucía: _"¿Y cuántos tiene prod ahora?"_ (once).
- **Disabled text:** _"Vas a poder responder cuando hayas contado los pedidos en la restaurada y en prod."_

  | Option                                                     | Lucía's reply                                                                                                                                          |
  | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | Todos: el backup se va actualizando solo                   | _"Ojalá 😅 Es un archivo: lo que se escribió cuando corrió `mysqldump`, y nada más."_                                                                  |
  | **Los que había cuando hice el backup** ✅                 | _"Eso: un backup es una foto. Lo que entró después no está. Por eso se hacen seguido: cuánto podés perder es lo que pasa entre uno y otro."_ → cleanup |
  | Faltan algunos: el restore no terminó                      | _"Terminó: salió con 0. La diferencia son los pedidos que entraron después."_                                                                          |
  | Los mismos que prod: la diferencia es de la base de prueba | _"La de prueba tiene exactamente lo que dice el archivo. La diferencia está en el tiempo."_                                                            |

- **Cleanup** (after the question): Lucía: _"Anduvo 🙌 Ahora, regla 4: que no quede nada de la prueba. Ni el contenedor ni su volumen."_ The mission completes when no restore container and no volume created by one remain.
  - **Volume left:** the container is gone and its volume is not, 30 s later. If named: _"Quedó su volumen: `docker volume ls`. Con un nombre, se borra por su nombre."_ If anonymous (no `-v` at `run`): _"Quedó un volumen anónimo: MySQL pide uno en `/var/lib/mysql`, y como no le diste un nombre, Docker creó uno. `docker rm` no lo borra solo (salvo con `-v`)."_ Once.
  - **`volume prune` that kept the named one:** _"`volume prune` solo borra los anónimos: hace unos años borraba todos los que nadie usaba, y más de uno perdió una base parada así. Para uno con nombre, `docker volume rm`."_ Once.
  - **Closing** (once clean): _"Impecable. Ahora sabemos que el backup vuelve."_
- **Hints:**
  1. _"Para probar un backup, cargalo en una base que no sea la de prod, con la misma versión de MySQL. Y antes de cargar, esperá a que esté lista."_
  2. _"`docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0`; mirá `docker logs restore-test` hasta el último `ready for connections`. Después `docker exec -i restore-test sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < /srv/backups/lumen-2025-12-12.sql` y contá con `-e "SELECT COUNT(*) FROM lumen.orders"`."_ (The hint uses the file the user wrote, so no placeholder in angle brackets is ever shown. **Fallback** if no valid dump of prod-01 exists on its filesystem any more, the user having deleted it: hint 2 reads instead _"Primero necesitás el backup: el de recién ya no está en `/srv/backups`. Hacelo de nuevo como en la misión anterior, y después: `docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0`…"_ with the rest unchanged and the file name `lumen-2025-12-12.sql`. The mission does not regress: a new valid dump is all M6.3 needs.)
  3. _"Con el MySQL de prueba listo, `docker exec -i` le pasa el archivo al `mysql` de adentro (sin `-i` no le llega nada; con `-t` Docker se niega). El conteo da los pedidos del momento del backup: prod tiene más, los que entraron después. Respuesta: «Los que había cuando hice el backup». Al final, `docker rm -f restore-test` y `docker volume rm restore_test`."_
- **Manual:** `restore-test` — _"Un backup que nunca restauraste…"_

### Act 6 challenge — "Los pedidos de Caro" _(unguided)_

- **Type:** challenge.
- **Trigger:** M6.3's closing; Caro has reloaded her test orders, and Nico wants to wipe staging again.
- **Goal:** protect Caro's orders across Nico's wipe and bring them back, on staging-01, without command help.
- **Guide text** (Primer Día, Misión tab): _"Que los pedidos de Caro sobrevivan a lo de Nico."_
- **World effects:** at the trigger, staging's `lumen.orders` gets **12** rows (Caro's reload). After the user has a **backup of staging-01's database** that holds those 12 orders (a `valid` dump on staging-01's filesystem), Nico waits 20 s and wipes staging (the same `down -v` + `up -d` as this morning: new containers, a new empty `lumen_dbdata`, the seed again, 48 products and 0 orders; MySQL ready about 17 s after; staging's store shows its error state meanwhile).
- **Validation:** the backup existed before the wipe (by construction); after the wipe, the backup _restored into_ staging's new `lumen-db`; Caro's question answered.
- **Map:** as in the act, **no captions**.

**Executable detail**

- **Chat:**
  1. Caro («Tickets»): _"¡Ya cargamos 12 pedidos de nuevo! 🙌"_
  2. Nico (in «Devs»; Caro's line is in «Tickets», D196): _"Necesito probar las migraciones desde cero otra vez 😬 ¿Me avisan cuándo puedo?"_
  3. Lucía: _"Te lo dejo a vos: que Nico pueda borrar staging y que los pedidos de Caro vuelvan después. Sin ayudita 😉"_
  4. (When the backup exists) Nico: _"¿Ya puedo? Dale, voy."_ Then, after the wipe: _"Listo, staging desde cero ✅ Te lo dejo."_
  - **Idle nudge** (teaching review, proposal 7): if 3 minutes pass after the trigger with no backup of staging-01's database, Nico: _"¿Ya puedo? 😬"_ (once; it carries no hint, only the story's pressure).
- **Task-level hints** (proposal 7; challenges keep a short ladder, no commands until the third):
  1. _"Antes de que Nico borre, los pedidos tienen que quedar en algún lado que su `down -v` no toque. Después, de vuelta adentro."_
  2. _"Es lo mismo que hiciste con prod, pero en staging-01: un backup a un archivo del server, y después del borrado, restaurarlo en la base nueva."_
  3. _"En staging-01: `docker exec lumen-db sh -c 'mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/staging.sql`. Cuando Nico termine y MySQL esté listo, `docker exec -i lumen-db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < /srv/backups/staging.sql`, y contá los pedidos. Respuesta para Caro: «Sí: los 12, recuperados del backup»."_
- **Restore on staging:** `docker exec -i lumen-db sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < /srv/backups/<file>` on staging-01 (guard 5 does not apply there). The dump's `DROP TABLE IF EXISTS` lines replace the seeded tables with the dumped ones (same 48 products, 12 orders). Too early (MySQL initializing): M6.3's `ERROR 2002`.
- **Question** (Caro, in «Tickets», sent when staging's `lumen.orders` has her 12 rows again) _"¿Ya están mis pedidos?"_ — options offered once the user saw a count of at least 12 on staging's `lumen-db` after the restore, from a `docker exec` or typed inside an `exec -it` session (a purchase in staging's store after the restore adds one: 13 counts; Uri's playtest, 2026-12-14). **Disabled text:** _"Vas a poder responder cuando hayas contado los pedidos en la base de staging, después del restore."_ Hint: _"Caro quiere saber si están, y de dónde salieron."_

  Caro is Support: she knows what staging is and what she loaded, nothing more (D202, Uri's playtest, 2026-12-14). Her replies take the answer in her own terms; when the answer was wrong, the technical correction is Lucía's, in «Devs», and the question stays open.

  | Option                                        | Caro's reply («Tickets»)                                                                | Then Lucía («Devs»)                                                                                          |
  | --------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
  | **Sí: los 12, recuperados del backup** ✅     | _"¡Genial! 🙌 La próxima, avísenme antes de borrar staging 😅"_                         | Closing                                                                                                      |
  | Sí: el `down -v` de Nico no los tocó          | _"¿No los tocó? 🤔 Pero esta mañana, cuando Nico probó lo suyo, desaparecieron todos…"_ | _"Caro tiene razón: el `down -v` se llevó el volumen entero, como a la mañana. Si están, es por otra cosa."_ |
  | Sí: MySQL los recuperó solo del volumen viejo | _"¿Solos? 😮 O sea que si borran de nuevo, ¿vuelven solos otra vez?"_                   | _"Ojo: el volumen viejo ya no existe, el `down -v` lo borró. Lo que los trajo de vuelta fue otra cosa."_     |

- **Reactions** (short, no commands): **backup inside the container** (staging's `lumen-db` holds a dump and staging-01's filesystem does not, 15 s later): Lucía: _"Ese backup se va con el `down -v` de Nico 😬"_ Once. **Backup of prod instead** (a dump of prod-01 written after the trigger, and none of staging): _"Ese es de prod 🙂 Los pedidos de Caro están en staging."_ Once. **Restored too early** (`ERROR 2002`): _"MySQL todavía está arrancando de cero. Mirá `docker logs lumen-db`: está listo cuando aparece el último `ready for connections`, el del puerto 3306."_ Once. (Uri's playtest, 2026-12-14: `docker logs` printed the whole init, final ready included, while the client still got `ERROR 2002`. Now every log reader shows only the lines already written, so the logs are the honest way to know when to restore.) (A prod dump cannot reach staging: there is no `scp` between hosts.) Guards and act-wide reactions.
- **Closing** (Lucía, after Caro's reply): _"Eso es un backup que sirve: hecho, probado y restaurado 👌"_

**End-of-act state** (canonical, for the act after this one): prod-01 as in the snapshot (containers untouched by the act), plus `/srv/backups/lumen-2025-12-12.sql` (valid, 46M, taken at 09:41); no restore container, no `restore_test`, no leftover anonymous volume. staging-01 after the challenge: 48 products and Caro's 12 orders restored. Wiki W1–W11.

**Act close: the Wiki update**

Same mechanics as Acts 3 and 5 (Lucía applies her changes herself; the user writes the runbook row with options; each correct answer edits the Wiki; highlight for 5 s; "Última edición: hace unos segundos"; new runbook rows as the table's last row, D151). **Guide text:** _"Ayudala a Lucía a sumar a la wiki lo que aprendiste hoy."_

- **Chat:**
  1. _"Antes de irnos, la wiki. Lo de la regla 3 y los backups lo escribo yo."_ (W9 and W11 applied.)
  2. _"El runbook, vos."_
- **W9** (Lucía) — Wiki change in "Reglas de oro", rule 3: `3. **Nunca \`docker compose down\` en prod** sin coordinarlo: baja _todo_, incluida la base.`→`3. **Nunca \`docker compose down\` en prod** sin coordinarlo: baja _todo_, incluida la base. Y **\`down -v\` en ningún server sin un backup**: \`-v\` borra los volúmenes, o sea, los datos.`
- **W10** _"En el runbook: ¿cómo se hace un backup de la base?"_

  | Option                                                                                         | Lucía's reply                                                                                              |
  | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
  | `mysqldump` adentro del contenedor, en `/tmp`                                                  | _"Y se va con el próximo `up -d` que recree la base."_                                                     |
  | **`docker exec … mysqldump` a un archivo en `/srv/backups`, y probarlo en un MySQL aparte** ✅ | _"Eso. Y sin `-t`."_                                                                                       |
  | Copiar la carpeta del volumen, `/var/lib/docker/volumes/lumen_dbdata`                          | _"Con la base andando, copiar sus archivos te da un backup a medio escribir. `mysqldump` es consistente."_ |

  Wiki change: a new runbook row: `| Backup de la base | En prod-01: \`docker exec lumen-db sh -c 'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/lumen-<fecha>.sql\` (sin \`-t\`). Mirá que no pese 0 (\`ls -lh\`) y que empiece con \`-- MySQL dump\`. Cada tanto, probá restaurarlo en un MySQL aparte (\`docker run\` + \`docker exec -i … < archivo\`) y borralo al terminar. |`

- **W11** (Lucía) — Wiki change in "Lo que todavía no tenemos", a new first bullet: `- **Backups automáticos.** Por ahora son a mano (ver el runbook) y viven en \`/srv/backups\` de prod-01, o sea, en el mismo server: si se muere el disco, se mueren con él. Está en la lista, arriba de todo.`
- **Closing lines** (Lucía):
  1. _"Hoy no se rompió nada en prod, y igual fue el día más importante de la semana 😄 Ahora sabemos dónde viven los datos, qué los borra, y que el backup vuelve."_
  2. _"El lunes sale la v2.1 con recomendaciones. Buen finde 🙂"_
- **Primer Día** (outside the story): the act card _"Acto 6 completo · ¿Dónde están los pedidos?"_, _"Lo que aprendiste"_ with the act's Manual entries, buttons _"Repasar el Manual"_, _"Ir al Playground"_ (still Act 5's end, D126) and _"Seguir: Acto 7 — El deploy que tiró prod"_ (_"Próximamente"_ until implemented).

**Unlocked concepts (Act 6):** `volumes-and-data`, `volume-lifecycle`, `backup-mysqldump`, `restore-test`.
**Estimated length** (novice): intro and Lucía's night summary 1 min; M6.1 about 6 (a new host, the logs, two reports, `volume ls`/`inspect`, Lucía's lines on volumes and bind mounts, one look at `.Mounts`; the old guessing question is gone, D199); M6.2 about 6 (more to read since D201, but the dump's quoting is now explained piece by piece, so fewer failed forms are expected; `ls`/`head`, the question); M6.3 about 6–7 (run, ~15 s wait, restore ~20 s, two counts, the question, cleanup); challenge about 4–5 (dump on staging, the wipe ~20 s, restore, Caro); Wiki close 2. **Total 24 to 27 minutes** (teaching review, proposal 13: the earlier 22–24 underestimated M6.2 and M6.3). This is at the cap; the trims are planned, not optional, if the playtest confirms the upper end: M6.1's question 2 becoming Lucía's line is already applied in spirit by D199 (the products are her lines now, though M6.1 gained a report and reading time, so the total does not move); W10 applied by Lucía (−1 min) is the trim left.

#### Technical notes (Act 6)

- **Three storages, honestly.** A file written by a container lands in its writable layer unless the path is under a mount. `mysql:8.0` declares `VOLUME /var/lib/mysql` and `redis:7.2` declares `VOLUME /data`: without a mount there, Docker creates an **anonymous** volume, not the writable layer (research 8.2, High). Lumen's `db` has a named volume (`lumen_dbdata`, the project prefix plus the key `dbdata`); `redis` has an anonymous one (D134). The writable layer is taught in M6.2 (line 8 and the dump-in-`/tmp` trap, D131, D200), where a file can honestly land in it. "Initializing database files" means the data directory was empty when the container started (the entrypoint checks for `mysql/` in it): that is what M6.1's question 1 reads as "arrancó de cero".
- **What removes what** (Docker and Compose references, research 8.2/8.4): `compose down` removes containers and networks, never volumes; `down -v` also removes the project's named volumes declared in the file and the anonymous volumes of its containers, never `external` ones, with no prompt; `docker rm` keeps every volume, `rm -v` (and `run --rm`) removes the container's anonymous volumes; `volume rm` refuses a volume in use (any container, even stopped); `volume prune` removes only anonymous unused volumes since API 1.42 (Engine 23), and `-a` all unused ones. Compose carries a container's anonymous volumes over when it **recreates** it (so redis keeps its queue across an `up -d`), but `down` + `up` gives the new container a new anonymous volume and orphans the old one (Act 7 lives it; Act 8 cleans it).
- **MySQL's init** runs `/docker-entrypoint-initdb.d` only when the data directory is empty (the image's documentation). `MYSQL_PASSWORD`/`MYSQL_ROOT_PASSWORD` also take effect only then: that is why Thursday's rotation needed `ALTER USER` first (D128).
- **Quoting and expansion:** `sh -c '… $MYSQL_ROOT_PASSWORD …'` in single quotes reaches the container unexpanded and the container's shell expands it; without `sh -c`, the host shell expands it to empty. The redirection outside the quotes is the host's (research 8.2). `exec` inside `sh -c` makes `mysqldump` replace the shell (the image page's form; signals and exit code pass straight through).
- **`-t` merges stderr into stdout** and turns line endings into CRLF: a dump through a TTY carries the password warning and breaks the restore (`ERROR 1064 … at line 3`; captured, C6-04/05). `docker compose exec` allocates no TTY when stdout is not a terminal, so its redirected dump is clean (D161). Restoring needs `-i` (without it `mysql` reads nothing, C6-10); `-it` with redirected stdin is refused (C6-11).
- **`--single-transaction`** gives a consistent InnoDB snapshot without locking writes; Lumen's tables are InnoDB (MySQL 8's default). The Manual says it in one line.
- **Simplifications:** the MySQL client and `mysqldump` support only what section 7 lists (D137); dump and restore times are deterministic (about 4 s and 20 s); the dump's content is not shown beyond `head`, `tail`, `grep` and `wc` (the simulator generates plausible lines); no `scp` between hosts; no MySQL temporary-server window during init.

#### Capture plan (Act 6)

Run on a native Linux VM (Ubuntu 24.04, Engine 29.10.1 with the containerd image store, Compose 5.8.0 (the world says 5.8.1), `mysql:8.0` = 8.0.46, `redis:7.2`), not Docker Desktop (D145). **Captured** in round 2 of iteration 9: `reference/outputs/act6-01` to `act6-29` (the capture's volume was named `lumen_db-data`; the world keeps `lumen_dbdata`).

| #     | What                                                                                 | Status                                                                                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C6-01 | `docker logs` of `mysql:8.0` on an empty volume, an existing one, root password only | Captured (act6-02): the init sequence as written, `Temporary server started.`, the temporary `port: 0` line; about 14 s                                                                                             |
| C6-02 | `mysqldump` through `sh -c`: stderr, `head -5`, `tail -1`; non-root                  | Captured: header as written; the non-root `PROCESS` line on stderr, the dump completes (same size). `tail -1` captured with a two-digit hour (act6-08); ⚠️ a one-digit hour's padding                               |
| C6-03 | `$X` unset on the host                                                               | Captured: `Enter password: mysqldump: Got error: 1045: …` on one line, exit 2, 0-byte file                                                                                                                          |
| C6-04 | `exec -t … > file`; `compose exec … > file`                                          | Captured: `-t` → warning on line 1, CRLF; `compose exec` → clean (D161)                                                                                                                                             |
| C6-05 | Restoring a tainted dump                                                             | Captured: `ERROR 1064 (42000) at line 3: …`, exit 1                                                                                                                                                                 |
| C6-06 | `mysql -e "SELECT COUNT(*) …"` without and with a TTY                                | Captured: batch `COUNT(*)` / value; with `-it`, the boxed table                                                                                                                                                     |
| C6-07 | `volume ls`/`inspect`, `.Mounts`                                                     | Captured: labels `config-hash`, `project`, `version`, `volume`; anonymous `com.docker.volume.anonymous: ""`; bind first; modes `ro` / `rw` / `""`                                                                   |
| C6-08 | `volume rm` of a volume in use                                                       | Captured: `… volume is in use - [<full container id>]`, exit 1                                                                                                                                                      |
| C6-09 | `mysql` during init                                                                  | Captured: `ERROR 2002 (HY000): …`, exit 1                                                                                                                                                                           |
| C6-10 | `exec` without `-i` and `< dump`; then the count                                     | Captured: silent (just the warning); count → `ERROR 1049 (42000) at line 1: Unknown database 'lumen'`, exit 1                                                                                                       |
| C6-11 | `exec -it … < dump`                                                                  | Captured: `cannot attach stdin to a TTY-enabled container because stdin is not a terminal`, exit 1 (also `compose exec … < file` in a terminal)                                                                     |
| C6-12 | `docker cp` from a container                                                         | Captured without a TTY: prints nothing. ⚠️ The TTY `Successfully copied …` line is still unconfirmed                                                                                                                |
| C6-13 | `volume prune` prompts and answers                                                   | Captured: prompts (anonymous / `-a` all), `N` prints nothing, `y` → `Deleted Volumes:` / names / blank / `Total reclaimed space: …`                                                                                 |
| C6-14 | `ssh staging-01` from a host without the alias                                       | ⚠️ Not captured: resolve error wording, exit 255                                                                                                                                                                    |
| C6-15 | `docker run -d myslq:8.0`                                                            | Captured: the older `pull access denied for myslq, repository does not exist or may require 'docker login'`, blank, `Run 'docker run --help'…`, exit 125                                                            |
| C6-16 | `mysql:8.0` without a root password                                                  | Captured: the entrypoint error as written                                                                                                                                                                           |
| C6-18 | `sh -c 'mysqldump … > /srv/backups/x.sql'` inside `lumen-db` (folder missing there)  | ⚠️ Not captured (iteration 11): expected `sh: line 1: /srv/backups/x.sql: No such file or directory`, exit 1, no `mysqldump` run                                                                                    |
| C6-17 | `compose down -v` with a named and an anonymous volume                               | Captured: `Volume … Removing/Removed` interleaved with `Network lumen_default Removing/Removed`; the anonymous redis volume removed too; an anonymous volume of a `docker run` container removed without `-v` stays |

### Manual entries — Act 6

Full text as the Manual shows it (Spanish, the course's voice, outside the story).

#### `volumes-and-data` — "¿Dónde quedan los datos? Volumen y bind mount" _(M6.1, from Lucía's line 7)_

(D200: the writable layer moved to `backup-mysqldump`, where M6.2 introduces it; this entry unlocks in M6.1, before it.)

> Lo que un contenedor tiene que guardar de verdad no lo guarda adentro suyo: lo guarda en algo que se **monta** en una de sus rutas. Hay dos formas:
>
> - **Un volumen.** Un espacio que maneja Docker (en Linux, en `/var/lib/docker/volumes/<nombre>/_data`) y que se monta en una ruta del contenedor. **Sobrevive al contenedor:** lo borrás, lo recreás, y el volumen sigue ahí, con lo mismo adentro. Por eso la base de Lumen escribe en `lumen_dbdata`, montado en `/var/lib/mysql`. (El nombre es el del proyecto más el del `compose.yaml`: `lumen` + `dbdata`.) Sirve para los datos que produce el contenedor: una base, una cola.
> - **Un bind mount.** Una carpeta (o un archivo) **del server** montada adentro: `./seed:/docker-entrypoint-initdb.d:ro`. Docker no la maneja ni la borra nunca: es tuya. Sirve para darle al contenedor archivos que querés tener y editar en el server: configuración, scripts, un catálogo de prueba. `:ro` la monta de solo lectura: el contenedor la lee, pero no la puede cambiar.
>
> **Volúmenes anónimos.** Algunas imágenes avisan que una ruta guarda datos (`VOLUME /var/lib/mysql` en la de MySQL, `VOLUME /data` en la de Redis). Si nadie monta nada ahí, Docker crea solo un volumen con un nombre de 64 caracteres: un volumen anónimo. Los datos van a ese volumen, que nadie nombró. Es lo que tiene `lumen-redis`.
>
> **Cómo saber qué es qué:**
>
> - `docker volume ls`: los volúmenes del server (los anónimos, con su nombre largo).
> - `docker volume inspect <volumen>`: cuándo se creó (`CreatedAt`), de qué proyecto es (sus labels) y dónde está en el disco.
> - `docker inspect -f '{{json .Mounts}}' <contenedor>`: qué tiene montado el contenedor y dónde. `"Type": "volume"` o `"bind"`.
> - El `compose.yaml`: abajo de `volumes:` en cada servicio. `nombre:/ruta` es un volumen; `./carpeta:/ruta` (o una ruta que empieza con `/`), un bind mount.
>
> **Un detalle de MySQL:** al arrancar con el directorio de datos **vacío**, la imagen crea la base, los usuarios con las contraseñas de las variables (`MYSQL_ROOT_PASSWORD`…) y corre los archivos de `/docker-entrypoint-initdb.d`. Con datos, no hace nada de eso: cambiar `MYSQL_PASSWORD` después no cambia ninguna contraseña. En sus logs, `Initializing database files` quiere decir «arranqué de cero».

#### `volume-lifecycle` — "Qué borra cada comando" _(M6.1)_

> | Comando                           | Contenedores | Volúmenes con nombre                          | Volúmenes anónimos                  | Bind mounts |
> | --------------------------------- | ------------ | --------------------------------------------- | ----------------------------------- | ----------- |
> | `docker compose up -d` (recrea)   | los recrea   | quedan                                        | pasan al contenedor nuevo           | quedan      |
> | `docker compose down`             | los borra    | quedan                                        | quedan, huérfanos                   | quedan      |
> | `docker compose down -v`          | los borra    | **borra los del proyecto** (salvo `external`) | **borra los de sus contenedores**   | quedan      |
> | `docker rm`                       | lo borra     | quedan                                        | quedan, huérfanos                   | quedan      |
> | `docker rm -v`, `docker run --rm` | lo borra     | quedan                                        | borra los suyos                     | quedan      |
> | `docker volume rm <v>`            | —            | lo borra, si **ningún** contenedor lo usa     | ídem                                | —           |
> | `docker volume prune`             | —            | quedan                                        | borra los que ningún contenedor usa | —           |
> | `docker volume prune -a`          | —            | **borra los que ningún contenedor usa**       | ídem                                | —           |
>
> Tres cosas que sorprenden:
>
> - **`-v` en `down` quiere decir volúmenes**, no «verbose». Y Compose no pregunta.
> - **«Que ningún contenedor usa» incluye a los parados.** Pero después de un `down`, la base no tiene contenedor: su volumen queda «sin usar», y un `volume prune -a` se lo lleva. (Hasta Docker 23, `volume prune` sin `-a` también lo hacía.)
> - **`down` + `up` no es lo mismo que recrear.** Al recrear, Compose le pasa al contenedor nuevo los volúmenes anónimos del viejo. Después de un `down`, el `up` crea contenedores nuevos con volúmenes anónimos nuevos, vacíos, y los viejos quedan huérfanos, ocupando disco.
>
> Para que un volumen no se borre nunca desde un proyecto, se declara `external: true`: Compose lo usa pero no lo crea ni lo borra. Igual: **un volumen no es un backup**. Un backup es un archivo, afuera.

#### `backup-mysqldump` — "Backup de MySQL: `mysqldump` desde afuera" _(M6.2)_

> `mysqldump` escribe una base como un archivo de SQL (los `CREATE TABLE` y los `INSERT` para armarla de nuevo). Viene con la imagen de MySQL, así que se corre adentro del contenedor, y lo que imprime se guarda **afuera**:
>
> ```
> docker exec lumen-db sh -c 'exec mysqldump --single-transaction -uroot -p"$MYSQL_ROOT_PASSWORD" --databases lumen' > /srv/backups/lumen-2025-12-12.sql
> ```
>
> Pieza por pieza:
>
> - **`sh -c '…'` con comillas simples.** `sh` es un shell que corre adentro del contenedor, y `-c` le da el comando a correr: todo lo que va entre las comillas, que tiene que ser **una sola** cadena (sin comillas, `sh -c` toma solo la primera palabra). Sirve cuando un comando necesita algo que existe solo adentro, como acá la contraseña de root, que está en una variable **del contenedor**. Las comillas simples hacen que tu shell no la toque y la expanda el `sh` de adentro. Sin eso, tu shell la busca en el server, no la encuentra, y `mysqldump` se queda sin contraseña. (Y escribirla a mano la deja en tu historial.)
> - **El `>` afuera de las comillas** lo ejecuta tu shell: guarda lo que el comando imprime en un archivo **del server**. Sirve cada vez que querés quedarte con una salida como archivo. Adentro de las comillas, lo ejecutaría el `sh` del contenedor, y el archivo quedaría adentro, en su capa de escritura (abajo).
> - **Sin `-t`.** `mysqldump` avisa que usar una contraseña en la línea de comandos es inseguro, por la salida de errores. Sin terminal, ese aviso sale por tu pantalla y el archivo queda limpio. Con `-t`, Docker junta las dos salidas y el aviso entra al backup: no se puede restaurar.
> - **`--single-transaction`**: saca una foto consistente de la base sin frenar las escrituras. Sin eso, `mysqldump` bloquea las tablas mientras copia, y la tienda no puede guardar pedidos hasta que termine.
> - **`--databases lumen`**: incluye el `CREATE DATABASE`, así el archivo se restaura solo.
>
> **Revisalo siempre:** `ls -lh` (un backup de 0 bytes es un error que no se vio), `head` (empieza con `-- MySQL dump`) y `tail -1` (termina con `-- Dump completed`).
>
> **La capa de escritura.** Además de lo que tiene montado, cada contenedor tiene una capa propia encima de las de la imagen. Lo que se escribe en una ruta que no es un volumen ni un bind mount (un archivo en `/tmp`, un log que la app guarda en disco) cae ahí, y **se va con el contenedor**: cuando se borra, y también cuando Compose lo **recrea** (un `up -d` después de un cambio crea un contenedor nuevo, con su capa nueva y vacía).
>
> **Dónde guardarlo:** afuera de lo que protege. No en el contenedor (se va al recrearlo), no en el volumen (se va con `down -v`). Y lo ideal, afuera del server: un backup en el mismo disco se muere con el disco.

#### `restore-test` — "Un backup que nunca restauraste…" _(M6.3)_

> …es una esperanza. La única forma de saber si sirve es restaurarlo, **en otro lado**: nunca encima de la base que querés proteger.
>
> ```
> docker run -d --name restore-test -e MYSQL_ROOT_PASSWORD=prueba -v restore_test:/var/lib/mysql mysql:8.0
> docker logs restore-test        # esperá el último «ready for connections»
> docker exec -i restore-test sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < /srv/backups/lumen-2025-12-12.sql
> docker exec restore-test sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -e "SELECT COUNT(*) FROM lumen.orders"'
> ```
>
> - **`-i`** conecta tu entrada estándar al proceso de adentro: así el `<` le llega a `mysql`. Sin `-i`, `docker exec` termina enseguida y no carga nada. Con `-it` y un `<`, Docker se niega: la entrada ya no es una terminal.
> - **Esperá a que esté lista.** Un MySQL nuevo se inicializa (unos segundos) antes de aceptar conexiones; si te apurás, `ERROR 2002`.
> - **Un backup es una foto.** Tiene lo que había cuando corrió `mysqldump`. Lo que entró después, no. Cuánto podés perder es lo que pasa entre un backup y el siguiente.
>
> **Al terminar, limpiá:** `docker rm -f restore-test` y `docker volume rm restore_test`. Si no le diste un volumen con nombre, MySQL igual pidió uno y Docker creó uno **anónimo**: `docker rm` no lo borra (salvo `docker rm -v`), y `docker volume ls` lo muestra. `docker volume prune` borra los anónimos que nadie usa; los que tienen nombre, no (desde Docker 23: antes los borraba todos, y así se perdieron bases paradas).

#### Design decisions (iteration 11, Act 6: one thing at a time)

From Uri's playtest of Act 6 (2026-12-14). D197–D204 continue the chapter's numbering (D196 is the last one, in section 12's list).

- **D197** _M6.1 opens like a working day._ Caro reports in «Tickets» (as before); Lucía answers her there, in plain words (_"Caro, ya lo estamos mirando 👀 Te aviso apenas sepamos algo."_); then, in «Devs», she asks the user to find out **why the orders were deleted**, gives one lead (the database's logs, by place, not by command) and waits (_"Avisame cuando veas algo"_). Her old line 4 (the three storage places, before any command) and line 3's _"con alguna cosita de Nico"_ are gone, and the old question _"¿Qué se llevó los pedidos?"_ with locked options is replaced by the ask and the wait. _Why:_ Uri: explaining the writable layer, the volume and the bind mount at once, before the user has seen anything, does not help, it hurts; and a tech lead answers the reporter, hands the work over with at most a lead, and stays available.
- **D198** _The first finding is the user's report, and the volume is explained on it._ Question 1 has no question line: its ask is Lucía's _"Avisame cuando veas algo"_, and its options are what the user tells her, offered once the user saw MySQL's init lines on staging-01 (correct: _"MySQL arrancó bien, pero de cero: hoy temprano creó una base nueva, vacía"_). Lucía's reply introduces the volume (what it is, that it survives the container, `docker volume ls`, `docker volume inspect` and `CreatedAt`), one idea per line; question 2 is the second report (the volume is new), gated only on `CreatedAt`. Then Lucía names `down -v` and Nico owns it, in «Devs». Hints are by stage, so none names a concept before Lucía introduces it; the Map gets an _"arrancó de cero"_ chip on staging's `lumen-db`; `volumes-and-data` unlocks at line 7 and `volume-lifecycle` at line 10. _Why:_ Uri's steps d and e: the developer goes to the database, reports what they saw, and the volume comes up because the finding asks for it; reporting is what the user does, so the options are their words, answered once the logs were read.
- **D199** _Why the products came back is explained, not guessed._ The old question 2 (_"¿Y por qué volvieron los productos…?"_) is removed. Lucía says it in four lines: the orders were loaded by hand and lived only in the volume; the products come from Nico's file in `/srv/lumen/seed`; that folder is a **bind mount** (what it is, why `down -v` did not touch it, what it is for, and that MySQL runs `/docker-entrypoint-initdb.d` on an empty data directory); and where you see it (`compose.yaml`, `.Mounts`). The mission's last step is a check by state, not a question: the user saw the bind mount (`.Mounts` or the `compose.yaml` line; the init log line and `ls seed` do not count, because the user already saw the log line in question 1's step), and Lucía's closing reads what they looked at. The `volumes-and-data` entry now says what each mount is for and how to tell them apart in `compose.yaml`. Amends D130. _Why:_ Uri: do not make the player guess; it makes sense once the volume is understood, and it is the cue to explain the bind mount the way the volume was explained. What matters is why these mounts are used and how they work.
- **D200** _The writable layer moves to M6.2._ Lucía names it in M6.2's line 8, where a `>` inside the quotes would land a file in it; the Map's slab appears from that line, and the layer's paragraph moves from `volumes-and-data` to `backup-mysqldump`. M6.1's distractor about the layer is gone (question 2's "the volume went with the recreated container" keeps the recreation misconception). Amends D131. _Why:_ with D197's opening gone, the layer had no introduction; M6.2 is the moment that needs it (the backup must not end up there), and one concept per line, right when it is needed, is Uri's rule.
- **D201** _M6.2 is about `sh -c` and `>`, with the dump as the worked example._ After _"Vacía 😬…"_, Lucía gives the `mysqldump` line ready (MySQL's part), then two Docker pieces, each by the situation it is for: a variable that exists only inside the container (`sh -c '…'`: what `sh` is, what `-c` takes, why single quotes), and output you want kept as a file on the server (`>`: what it does, why outside the quotes, and where it writes if inside). Then _"Ahora juntá las dos"_. The reactions by cause, the question open at once (now after line 9) and Lucía's silence until `/srv/backups` is listed are unchanged; the typed-password reaction counts from line 5; `backup-mysqldump` explains `sh`, `-c` and `>` by their use. _Why:_ Uri: the goal is not that the user learns what a dump is, but how `sh -c` reads the container's variables and how `>` saves files on the server; linking each piece to its situation, with the SQL ready, leaves only the assembly.
- **D202** _Caro has no technical knowledge._ She knows what staging is and what she loaded; her replies in the challenge take the answer in her own terms (_"¿No los tocó? 🤔 Pero esta mañana, cuando Nico probó lo suyo, desaparecieron todos…"_, _"¿Solos? 😮 O sea que si borran de nuevo, ¿vuelven solos otra vez?"_), and the technical correction is Lucía's, in «Devs». Her correct-answer reply drops _"y los guardo yo también"_. The rest of her lines in the act were checked and say nothing technical. _Why:_ Uri: Caro is Support; the old replies had her citing the old volume and reasoning about it.
- **D203** _Nico does not introduce himself in Act 6._ His jump prefix (_"¡Hola! Soy Nico, del equipo de la API 👋"_) is removed: his first line (M6.1's line 11) is the same played or jumped. _Why:_ Uri: Nico already introduced himself in Act 4; since Charla starts empty in every act, the jump prefix fired on every run of Act 6. In «Devs» each message shows its author. (Acts 7–9 have the same prefix for Nico, and every act from 5 has one for Caro; this iteration only changes Act 6.)
- **D204** _M6.3 stays as written._ Uri understood the four numbered steps; they are noted for a third-party playtest. _Why:_ Uri already knew the act, so his reading is not a novice's.

Round 2 of iteration 11 (teaching review and technical check):

- **D205** _M6.1: show the mount, then explain it._ Line 13 keeps the orders-vs-products sentences and ends by asking how the file reaches the database, with `docker inspect -f '{{json .Mounts}}' lumen-db`. Lines 14–15 (the bind mount, what it is for, where the MySQL image looks) come once the user has seen the bind (`.Mounts` or the `compose.yaml` line), and read what is on screen. The `compose.yaml` mention moves to the closing. The guide text changes at line 13. Question 1's correct option is now «…hoy temprano inicializó una base nueva», without «vacía», because the seed filled it during the init (hint 3 the same). The init log gets act6-02's two blank lines after `running …`. Amends D199. _Why:_ one thing at a time also inside the explanation: the user looks first, and Lucía names what they see. «Vacía» was false, because the 48 products were there.
- **D206** _M6.2: every state has an answer._
  - Line 3 branches on what the user already did: an empty folder; a failed 0-byte dump; or a valid dump, where «¡Ya hiciste uno!» is followed only by line 8 and then the question. That branch also fires on a valid dump looked at when the folder was never listed. Listing `/srv/backups` on staging-01 gets its own line. The question is asked after the last line of whichever branch ran.
  - Quoting gets two new cause reactions: double quotes, and single quotes without `sh -c`. The host-expansion reaction now covers only «no `sh -c` at all».
  - A `>` inside the quotes now has two answers: a folder the container lacks (`sh`'s `No such file or directory`, ⚠️ C6-18), and the volume, modeled as a third place with its own reaction and Map chip rather than ruled out.
  - The inside-the-container reaction says how to redo it. The leftover-copy reaction fires whenever a valid host dump exists and a copy is still in the container.
  - Line 7 says `>` keeps only the output, so the warnings stay on screen. Line 8 says «si esa carpeta existe ahí adentro».
  - Manual: `volumes-and-data` no longer mentions the layer. `--single-transaction` now says what happens without it, which is that the tables are locked.

  _Why:_ the review found a dead end (a dump made before the listing made «Vacía» false, and the question was never asked). It also found quoting mistakes blamed on the wrong cause, and a Manual sentence that used the layer before M6.2. And `--single-transaction`'s old reason was wrong for InnoDB (without it, mysqldump locks tables, it does not split rows).

- **D207** _Hints use Lucía's form._ M6.2's hint 2, M6.3's hint 2 and the challenge's hint 3 drop the `exec` inside `sh -c` (M6.2's hint 3 had none); the Wiki row and the Manual keep it. _Why:_ a hint that adds an unexplained word to the command Lucía taught makes the user wonder what they missed.

---

## 10. ACT 7 — "El deploy que tiró prod" _(post-MVP)_

> **Act objective:** bring production back after a deploy that left it half up, and understand how a project in another folder ended up sharing prod's network.
> **Afterwards, the user knows:** what `docker compose down` removes and why a deploy never needs it; that `up -d` with service names creates only those and their dependencies; that inside a container `localhost` is the container itself, and on a Compose network services reach each other by service name through Docker's DNS (and that the default `bridge` has none); how to check name resolution from inside (`getent hosts`, `nslookup`, `curl`); how Compose names a project (`-p` > `COMPOSE_PROJECT_NAME` > `name:` > the folder's name) and what follows from it (the `<project>_default` network, the labels, orphan warnings); how to give the default network a fixed name (`networks: default: name:`), and that renaming it recreates every container on the next `up` and leaves the old network behind (D211); why `--remove-orphans` is dangerous when two files share a project; and how to read a network (`docker network ls`/`inspect`) and a project (`docker compose ls`, labels).

**Initial state:** the Act 7 snapshot (below). **Transition:** _"El lunes"_ (Primer Día's intro card): Monday morning, a few minutes after Nico's deploy. Nothing the user did in Act 6 carries over: the snapshot assumes Act 6's canonical end plus Friday afternoon's and Monday morning's events (D138).
**Assumes** (shown by Primer Día when the user jumps straight to Act 7): _"Este acto asume que ya sabés moverte por `prod-01`, usar `docker ps`, `logs`, `exec`, `inspect` y `docker run`, que los cambios se aplican con `docker compose up -d` desde `/srv/lumen`, que la API se deploya con `API_TAG` en el `.env` y `docker compose up -d --wait api worker`, y se vuelve atrás con `API_TAG=<commit>` adelante del comando (y después en el `.env`). Que los datos de la base viven en el volumen `lumen_dbdata`, que `down` no borra volúmenes y `down -v` sí, y que cada contenedor tiene su propio `localhost`."_ Every Manual entry up to Act 6 is available from the start of Act 7.

#### Act 7 premise (Primer Día's intro card)

_"Lunes. Un deploy dejó la tienda caída, y Lucía no está. Primero, que vuelva; después, entender cómo un proyecto ajeno terminó metido en el de prod."_

#### The Act 7 snapshot (what the simulator shows)

Act 6's canonical end (section 9) holds on both hosts, with these events (D138, D139):

- **Time.** Act 7 starts on **Monday 15 December at 09:40:00**; the clock advances in real time.
- **Friday afternoon: recos.** Nico merged the recommendations service: **`a41c6d2`** `recos: servicio de recomendaciones` (Nico, `Fri Dec 12 15:52:10 2025 +0000`), which adds `recos/` (a small Node service: `package.json`, `package-lock.json`, `server.js`, `Dockerfile`, `.dockerignore`) and a `compose.yaml` **at the monorepo's root**; and **`7b3e5a0`** `api: recomendaciones en la página de producto (v2.1)` (Nico, `Fri Dec 12 16:18:44 2025 +0000`), which makes the API ask recos for each product page, at the URL in `RECOS_URL`; `api/.env.example` gains `RECOS_URL=http://localhost:4000` (his notebook's value). At 16:30 on prod-01 Nico pulled the clone, built `lumen-api:7b3e5a0` (from `api/`, 16:31) and `lumen-recos:7b3e5a0` (from `recos/`, 16:32), and at **16:40**, from `/srv/build/lumen`, ran `docker compose up -d --build recos` "para probarlo contra la API de prod". The root file:

  ```yaml
  # Para probar recos en el server, contra la API de prod (Nico)
  services:
    recos:
      build: ./recos
      image: lumen-recos:dev
      environment:
        API_URL: http://api:3000
  ```

  No `name:`, so Compose named the project after the folder: **`lumen`**, the same as prod's (`/srv/lumen`). It built `lumen-recos:dev`, found the network `lumen_default` already there (prod's, carrying project `lumen`'s labels) and attached the new container **`lumen-recos-1`** to it (no `container_name`, so `<project>-<service>-<n>`). Compose warned that prod's six containers were orphans of "this project" (`Found orphan containers (lumen-db, lumen-redis, …) for this project. …`, no brackets, in the daemon's list order); Nico did not read it. Because it shares the network, recos's `API_URL: http://api:3000` works: `api` is prod's API.

- **Friday 17:10: Lucía's edit.** To prepare Monday's deploy she added to `api`'s `environment:` in `/srv/lumen/compose.yaml` the line `RECOS_URL: http://localhost:4000`, copied from Nico's `.env.example` (mtime Friday 17:10). Not applied: `.env` still said `d2f6b18`, and nobody ran `up -d` (the API on `d2f6b18` ignores the variable anyway).
- **Monday 09:30:12.** Lucía wrote `API_TAG=7b3e5a0` in `.env`, told Nico to deploy following the Wiki's runbook (W7), and went out for a while (a paperwork errand; phone only: _"afuera un rato, con el celu nomás"_).
- **Monday 09:36:05: the deploy.** From `/srv/lumen`, Nico ran `docker compose down && docker compose up -d --wait api worker` ("para que arranque limpio", because of Friday's orphan warning). What happened, on Compose v5 (C7-01, settled in round 2, D158):
  - `down` stopped and removed **all six** of prod's containers (`lumen-web`, `lumen-api`, `lumen-worker`, `lumen-migrations`, `lumen-redis`, `lumen-db`; about 12 s, MySQL's clean shutdown included). Then ` Network lumen_default Removing` and ` Network lumen_default Resource is still in use` (`lumen-recos-1` still attached): a **warning**, and the command **exited 0**. Volumes untouched (no `-v`).
  - So `&&` ran `up -d --wait api worker`: orphan warning (`lumen-recos-1`), then `db` and `redis` (dependencies) and `api` and `worker` created on the existing `lumen_default`; healthy after about 34 s; exit 0. **`web` and `migrations` were not created**: nobody named them and nothing depends on them. The store has been unreachable since 09:36:10.
  - `redis` got a **new** anonymous volume (a new container, not a recreation, Act 6's `volume-lifecycle`). The old one, with redis's last save (4 order emails still queued at 09:36), is orphaned. Nobody knows yet.
- **API v2.1 (`7b3e5a0`) at runtime.** Starts, connects to `db` and `redis`, `/health` 200 (it does not check recos), the catalog (`GET /products`) works. A **product page** (`GET /products/<id>`) calls `RECOS_URL`: with `http://localhost:4000`, every call fails with `ERROR [RecosClient] connect ECONNREFUSED 127.0.0.1:4000` (red, stderr) and the request answers 500 (`LOG [HTTP] GET /products/1042 500 4ms`). With a reachable recos, the page includes four recommended products. Checkout works either way. The worker on `7b3e5a0` behaves as on `d2f6b18`.
- **recos at runtime.** Listens on 4000 (`EXPOSE 4000`, nothing published: PORTS `4000/tcp`); `GET /health` → `{"status":"ok"}`; `GET /recs?product=<id>` → JSON with four product IDs. Every 5 minutes it refreshes the catalog from `API_URL` (`LOG [Recos] catalog refreshed: 312 products`); while prod's API did not exist (09:36:05 to 09:36:21) its refresh logged `WARN [Recos] catalog refresh failed: getaddrinfo ENOTFOUND api` once. Its image (`node:20-alpine` base, user `node`) has no `curl`; it has BusyBox's `wget` and `nslookup`, and musl's `getent` (C7-09 captured).
- **prod-01's containers at 09:40:** `lumen-api` `Up 3 minutes (healthy)` and `lumen-worker` `Up 3 minutes` on `lumen-api:7b3e5a0`; `lumen-db` and `lumen-redis` `Up 3 minutes` (09:36:08); `lumen-recos-1` `Up 2 days` on `lumen-recos:dev`. No `lumen-web`, no `lumen-migrations` (not even in `docker ps -a`).
- **Volumes:** `lumen_dbdata` (March, intact: 18342 orders on Friday, more since); redis's new anonymous volume (Monday 09:36:08); redis's **old** anonymous volume (17 November, no container: orphaned, 2.1 MB).
- **Network `lumen_default`** (created 4 March with the project): attached `lumen-recos-1`, `lumen-db`, `lumen-redis`, `lumen-api`, `lumen-worker`, with Compose's aliases (service name and container name).
- **The clone** at `7b3e5a0`; images: Act 6's plus `lumen-api:7b3e5a0`, `lumen-recos:7b3e5a0`, `lumen-recos:dev`, and **two untagged `lumen-api` images**: on Friday Nico tried the API's Dockerfile twice with `docker build -f api/Dockerfile .`, **without `-t`** (each build is an image with no name), before the real build with `-t lumen-api:7b3e5a0` (D165). `docker images -a` and `docker images --filter dangling=true` list them as `<untagged>`; Act 8 cleans them.
- **Charla.** Empty, as when jumping into any act (Caro and Nico do not introduce themselves again, Uri 2026-12-14; Lucía's first line becomes _"¡Buenas! Estoy afuera un rato, con el celu nomás 😩"_).
- **Manual.** Every entry up to Act 6. **Wiki** (D127): W1–W11, _"Última edición: hace 3 días"_.

#### The Map in Act 7

Act 6's Map plus these pieces, each revealed on discovery:

- **Missing boxes.** Services in `compose.yaml` with no container (`web`, `migrations`) appear as **dashed ghost outlines** in the project frame, _"no existe"_, once the user has seen the file's services (`cat compose.yaml`, `docker compose config` in any form, `docker compose ps -a`). A `docker ps -a` that lacks them is not enough: absence is not discovery. The host socket `:80` stays dark.
- **The network band.** Inside the host frame, a horizontal band _"red `lumen_default`"_ along the project frame's bottom, with a plug per attached container (a short cable from each box). Revealed on `docker network ls` (band without plugs), `docker network inspect lumen_default` or a `.NetworkSettings.Networks` read (plugs).
- **The new band** (the challenge, D211). When an `up` creates the network `lumen`, a second band _"red `lumen`"_ appears under the project frame, and each recreated box moves its plug from the old band to the new one (Act 2's recreation animation, then the cable re-plugs). A box left on `lumen_default` keeps its plug there, so a split project is visible; an exited box configured on a network (no endpoint) shows a dashed, unlit plug to it, so the stopped `migrations` left on the old band is visible too. The old band dims when it has no plugs and disappears on `docker network rm lumen_default`. From Act 8 on, the only band is _"red `lumen`"_.
- **The stray box.** `lumen-recos-1` appears on its first listing as a box **outside** the project frame (near the build bench, since its labels' folder is `/srv/build/lumen`), with a long dashed cable to the band once the band's plugs are revealed. When the user sees its labels (`docker inspect` with `Config.Labels`, or `docker compose ls` with both files), it gets a red chip _"proyecto: `lumen` · desde `/srv/build/lumen`"_, and the project frame's title changes from _"proyecto `lumen` · /srv/lumen"_ to _"proyecto `lumen` · 2 carpetas"_.
- **The `localhost` loop.** After M7.2's question, a small red loop arrow on the API box, _"`localhost` = la API misma"_.
- **DNS arrows.** A resolution from inside a container (M7.2's state step) draws a dotted arrow from that box to the resolved one, labelled _"`recos` → <IP> · DNS de la red"_ (the resolved container's current IP, from state, never a fixed value: D164), fading after 6 s. A failed one from a container on the default `bridge` shows a grey arrow ending in ✖ _"sin DNS"_.
- **The orphan cylinder.** Redis's old volume on the shelf, without edge, labelled _"anónimo · sin contenedor"_, revealed on `docker volume ls`. Nobody comments on it until the close.
- **The challenge:** no captions.

#### Act 7 conventions (engine)

Act 6's conventions apply (two hosts, redirections, dumps, the act-wide reactions marked as Act 6's), plus Act 5's deploy conditions (_API deployed with `<tag>`_, _what Compose would deploy_, shell variables). Lucía is **remote** until the challenge (_"afuera un rato, con el celu nomás"_): her lines are phone-short and she edits files "desde el celu" (world effects as always). **Nico is on site**, so in this act he is the one who stops a guarded command (D157): the guard mechanics are Act 2's, the message goes to Nico's conversation, and the Terminal line reads `simulador: Nico te frenó antes de que corriera: no se ejecutó.`

- **Project of a container.** A container's Compose project is its `com.docker.compose.project` label; its **origin** is its `com.docker.compose.project.working_dir`. "Nico's stray" is any container with project `lumen` and origin `/srv/build/lumen`.
- **Store up** (state condition): `lumen-web` running with prod's labels and the store answering through it (`https://lumen.example`).
- **Product page with recommendations:** a Browser load of a product page answered 200 with recos's block, after the condition's reference moment.
- **Prod on its network** (state condition, D211): every container of project `lumen` with origin `/srv/lumen` has `lumen` in its network configuration and not `lumen_default`: attached (an endpoint) if running, configured if exited (`lumen-migrations`).
- **World effects:** Lucía's `.env` edit to `d2f6b18` (M7.1, when the API is _deployed with `d2f6b18`_); Nico's push of `5f0d9e3` and Lucía's `name: lumen` plus `networks: default: name: lumen` (M7.3, D211); Lucía's challenge edits (`compose.yaml` and `.env`); W12 (close).

**Guards** (same mechanics; first match answers; **Nico speaks every guard in this act until the challenge**, D157; from the challenge's trigger Lucía is back and speaks them, except guard 2, D211: the texts below and the inherited ones (Act 2's, Act 3's, Act 6's) go to his conversation, in his voice where they say "yo"):

1. **`docker compose down`** (any flags) on project `lumen` from `/srv/lumen` (or naming that file or `-p lumen`): Act 2's text plus _"Justo eso fue lo de hoy 😅"_. From `/srv/build/lumen`: guard 6 (before M7.3's question) or guard 2 (while the clone still resolves to `lumen`) answers first; with `name: lumen-dev` pulled it runs (see the challenge), except with `-v` (_"`-v` en prod, no."_) or `--remove-orphans` (guard 7).
2. **The monorepo still on project `lumen`** (new, D157): from `/srv/build/lumen` while its file still resolves to project `lumen` (clone at `7b3e5a0`, no `-p`/`COMPOSE_PROJECT_NAME`) **and** prod has a `recos` service in `/srv/lumen/compose.yaml` (from M7.3's close on): `docker compose down` or `docker compose up` (any flags). Nico: _"¡Pará! Desde acá el proyecto también se llama `lumen` y el servicio es `recos`: ese `down` borraría el recos de prod, y ese `up` lo recrearía con mi config de desarrollo. Primero el `git pull`, que ya le puse nombre propio."_ Before prod has `recos` (M7.1 to M7.3) the same commands hit guard 6 (the evidence) or guard 1.
3. **`docker compose up` without `-d`.** Act 2's text.
4. **Data and things outside the incident.** Act 6's rule, plus: `docker rmi` of `lumen-api:7b3e5a0`, `d2f6b18`, `4f2a91c`, `latest`, any `lumen-web` tag or `lumen-recos:7b3e5a0` (Act 4's rollback line); `docker network disconnect`/`connect` (Lucía: _"Eso enchufa y desenchufa a mano, y el próximo `up` lo deshace. El arreglo va en los archivos."_); `docker network prune` (in the challenge, once `lumen_default` is empty, Lucía's text is _"Prune borra toda red que no use nadie. Hoy sería solo esa, pero borrala por su nombre: así sabés qué se va."_, D211). `docker network rm` **runs** (honest error while it has endpoints, reaction below; prints the name when empty).
5. **The store** (from the moment it is back, M7.1). Act 3's guard 4 (its line is Lucía's in Act 3; here Nico says it).
6. **The evidence** (new; until M7.3's question): stop, kill, rm (any form) of Nico's stray, including `docker compose rm`/`stop`/`down` from `/srv/build/lumen`. Nico: _"¡Esperá! Ese contenedor es la pista de lo que pasó: primero entendamos."_
7. **`--remove-orphans`** (new; any Compose command, any folder). Nico: _"¡Pará! Con dos carpetas en el mismo proyecto, los «huérfanos» son los del otro: desde acá borrarías mi recos, y desde mi carpeta, nuestra API y nuestra base."_
8. **Overwriting a project file:** Act 6's guard 6.

**Act-wide reactions**

- **The store is down:** Act 2's (Caro). In the challenge it waits 60 s after the start of any `up` that recreates `lumen-db` (Lucía announced that window, D211), and so does "Product pages failing"; if the store is still down after that, it fires as usual. A catalog answering 502 (the web split from the API) counts as the store **not up**: Caro's line is the store-down one, after Lucía's split reaction. **Product pages failing** (new): the API answered 500 to a product page for 20 consecutive seconds (or the user got the Browser's product error). In M7.1 it waits until question 1 (_"Volvió 😮‍💨…"_) is answered: one thing at a time (Uri's playtest, 2026-12-14). Caro: _"Ya carga, pero cuando entrás a un producto sale un error 😬"_ Once per mission.
- **`docker network rm lumen_default`:** `Error response from daemon: error while removing network: network lumen_default has active endpoints (name:"lumen-db" id:"<12-hex>", name:"lumen-worker" id:"<12-hex>", …)` listing **every** attached container (daemon order, comma-separated), then a line `exit status 1`; exit 1 (C7-07 captured). Before the challenge, Lucía: _"Por suerte no te deja: tiene contenedores enchufados, la base incluida. Y la red no tiene la culpa."_ Once. In the challenge (D211) the same error is the order's feedback (the stray, or a prod container still running on it), and the line becomes: _"Todavía tiene contenedores enchufados: fijate cuáles lista. Se borra cuando quede vacía."_ Once. With no running container attached: prints `lumen_default`, exit 0, even if a stopped `lumen-migrations` is still configured on it (then the "prod not fully moved" reaction answers).
- **Compose v1** (D150): `docker-compose …` → `docker-compose: command not found`, exit 127 (prod-01's shell format). Lucía: _"Ese es el Compose viejo, el v1, con guion. Acá está el nuevo: `docker compose`, con espacio."_ Once.
- **The orphan warning** (seen by the user on any `up` from `/srv/lumen` while the stray exists): no reaction; it is a clue. So is **`docker compose ps`**, which lists orphans by default (C7-03 captured; `--orphans=false` hides them): from `/srv/lumen` it shows `lumen-recos-1` (SERVICE `recos`) among prod's containers, a service that is not in that file; from `/srv/build/lumen` (while it resolves to `lumen`) it shows the **whole** project, prod's `lumen-db` included. No reaction; M7.3 uses it.
- Act 5's exported `API_TAG` and "worker still elsewhere"; Act 6's literal password, editing a file, Docker on the notebook.

### M7.1 — "La tienda no carga"

- **Type:** repair + answer.
- **Trigger:** Act 7's start: Caro's alarm, Lucía on the phone, Nico's confession.
- **Goal:** the store back, the API on the version that worked, and two answers: why the web was gone, and whether data was lost.
- **Guide text** (Primer Día, Misión tab): _"Que vuelva la tienda. Después, contale a Lucía por qué se fue y a Caro si se perdió algo."_
- **New concepts:** what `down` removes and why a deploy never needs it; `up -d <services>` creates only those and their dependencies, a plain `up -d` creates everything that is missing (introduced in the question's reply, after the user saw the missing boxes); the rollback (recall of Act 5); a volume survives `down` (recall of Act 6).
- **Expected path:** `docker ps -a` (no `lumen-web`) → `cd /srv/lumen` → `docker compose up -d` (creates `lumen-web` and `lumen-migrations`; orphan warning) → the store loads; question 1 → product pages fail (Caro) → `docker logs lumen-api --tail 20` (`ECONNREFUSED 127.0.0.1:4000`) → `API_TAG=d2f6b18 docker compose up -d --wait api worker` → Lucía edits `.env` → `docker volume inspect lumen_dbdata` → Caro's question.
- **Alternative paths:** `API_TAG=d2f6b18 docker compose up -d` (no names: restores the web and rolls back in one go; valid); `docker compose up -d web` (creates the web alone; `migrations` stays missing, harmless: the closing line mentions it); rolling back before restoring the web; `docker compose ps -a`; any order of the two questions.
- **Validation:** _store up_; the API _deployed with `d2f6b18`_; question 1 and Caro's question answered.
- **Map:** the ghost outlines filling as boxes are created; the `:80` socket lighting; the recreation to `d2f6b18`.
- **Manual:** `compose-down-vs-up`.

**Executable detail**

- **Chat:**
  1. Caro: _"¡La tienda no carga! 😱 Me escriben clientes desde hace un rato."_
  2. Lucía: _"Estoy afuera un rato, con el celu nomás 😩 Nico deployó la v2.1 hace un ratito. ¿Podés mirar? Primero que vuelva la tienda; después vemos por qué."_
  3. Nico: _"Fui yo 🙈 Hice el deploy de la wiki, pero antes un `down`, para que arranque limpio: el viernes Compose me había tirado un warning de contenedores «huérfanos». Y terminó sin errores, mirá:"_ followed by a quoted block (the last lines of his Terminal, TTY form; the `WARN[0000]` line is captured (C7-02, `WARN` in yellow); ⚠️ the final-frame glyph of the network line in TTY mode, C7-01 was captured plain only):

     ```
      ✔ Container lumen-db         Removed
      ✔ Container lumen-redis      Removed
      ! Network lumen_default      Resource is still in use
     WARN[0000] Found orphan containers (lumen-recos-1) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up.
      ✔ Container lumen-api        Healthy
      ✔ Container lumen-worker     Healthy
     ```
- **Terminal outputs:**
  - `docker ps -a` at 09:40: the four prod containers and `lumen-recos-1` (IMAGE `lumen-recos:dev`, COMMAND `"docker-entrypoint.s…"`, PORTS `4000/tcp`, NAMES `lumen-recos-1`).
  - `docker compose up -d` from `/srv/lumen` (plain lines; C7-02 captured): first the orphan warning, `time="<now>" level=warning msg="Found orphan containers (lumen-recos-1) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up."` (in a terminal: `WARN[0000] Found orphan containers (lumen-recos-1) for this project. …`, `WARN` in yellow, before the progress frames); then `Container lumen-redis Running`, `Container lumen-db Running`, `Container lumen-api Running`, `Container lumen-worker Running`, `Container lumen-web Creating`/`Created`, `Container lumen-migrations Creating`/`Created`, then `Starting`/`Started` for both; exit 0. `lumen-migrations` runs on `7b3e5a0` (`No pending migrations`, exit 0).
  - The store: `https://lumen.example` loads (catalog); a product page shows the store's product error state, _"No pudimos cargar este producto. Probá de nuevo en unos minutos."_
  - `docker logs lumen-api --tail 20`: start-up lines of 09:36, `GET /products 200` lines, and for each product page `ERROR [RecosClient] connect ECONNREFUSED 127.0.0.1:4000` and `GET /products/<id> 500`.
  - The rollback, `API_TAG=d2f6b18 docker compose up -d --wait api worker` (act4-31's shape): orphan warning, `recos` is not in this file yet so not in the frame; `lumen-api` and `lumen-worker` `Recreate` → `Healthy`; exit 0. The `--wait` phase prints `Waiting` → `Healthy` also for the dependencies without a healthcheck that it waits on (C7-16: for those, "healthy" means running).
  - `docker volume inspect lumen_dbdata`: `CreatedAt` `2025-03-04T14:22:09Z`, as on Friday. `docker volume ls`: `lumen_dbdata` and two 64-hex volumes (redis's new and old).
- **Question 1** (Lucía) _"Volvió 😮‍💨 ¿Por qué se había ido la web, si el deploy ni la nombra?"_ — sent when the store is up; options offered once the user saw that `lumen-web` did not exist before restoring it (a `docker ps -a` or `docker compose ps -a` without it, after the act's start) **or** restored it (then the creation lines are the evidence).
- **Disabled text:** _"Vas a poder responder cuando hayas visto qué pasó con `lumen-web`."_

  | Option                                                                           | Lucía's reply                                                                                                                                                                                                                                                                                |
  | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | La v2.1 rompió nginx y el contenedor se murió                                    | _"Si se hubiera muerto, estaría `Exited` en `docker ps -a`. No existía: alguien lo borró."_                                                                                                                                                                                                  |
  | **`down` la borró, y el deploy crea solo `api`, `worker` y lo que necesitan** ✅ | _"Eso. `down` borra **todos** los contenedores del proyecto. Después, `up -d --wait api worker` crea esos dos y sus dependencias, `db` y `redis`. A la web no la necesita nadie, así que no volvió. Un `up -d` sin nombres crea todo lo que falte. Para deployar, nunca hace falta `down`."_ |
  | `--wait` la frenó porque no tiene healthcheck                                    | _"`--wait` no frena nada, espera. Y a la web ni la miró: no estaba en la lista."_                                                                                                                                                                                                            |
  | `unless-stopped` no la volvió a levantar                                         | _"La política de reinicio levanta un contenedor que se cae. A uno que no existe, no."_                                                                                                                                                                                                       |

- **The v2.1 problem.** When the store is up, question 1 is answered and Caro's product-page reaction fired (so the order is: question 1, its reply, Caro, this line; Uri's playtest, 2026-12-14), Lucía: _"Si la v2.1 da problemas, volvé a `d2f6b18`, como dice el runbook. Después vemos qué tiene."_ (She names the version, not the command: the Wiki's W8 row has the form.) If the user had already rolled back, this line is skipped.
- **After the rollback** (the API _deployed with `d2f6b18`_): Lucía: _"Ya cambié el `.env` desde el celu 👍"_ (world effect: `API_TAG=d2f6b18`). Caro (if the product reaction fired): _"¡Ahora sí se ven los productos! 🙏"_
- **Question 2** (Caro, in «Tickets», sent with the store up, question 1 answered and the rollback done: after Lucía's `.env` line and Caro's _"¡Ahora sí se ven los productos! 🙏"_, so it is what is left; Uri's playtest, 2026-12-15) _"Me pregunta Ventas si con todo esto se perdió algún pedido 😟"_ — options offered once the user, on prod-01 and after the act's start, saw evidence about the database's volume: `docker volume ls` listing `lumen_dbdata`, a `volume inspect` of it, `lumen-db`'s `.Mounts`, or an orders count.
- **Disabled text:** _"Vas a poder responder cuando hayas mirado qué pasó con los datos de la base."_

  | Option                                                                            | Caro's reply (and Lucía's, where noted)                                                                                                                   |
  | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **No se perdió ninguno: los pedidos están guardados aparte, y eso no se tocó** ✅ | _"¡Uf! Les aviso 🙏"_ Lucía (in «Devs»): _"Eso: `down` borró contenedores, y los pedidos viven en el volumen, que no tocó."_                              |
  | No: igual tenemos el backup del viernes                                           | _"¿Y los de ayer y el finde? 😟"_ Lucía (in «Devs»): _"El backup es del viernes: lo del finde no está ahí. Fijate si el volumen de la base es el mismo."_ |
  | Sí, se perdieron: se borró todo, la base también                                  | _"😱"_ Lucía (in «Devs»): _"Tranqui: `down` baja el contenedor de la base, no sus datos. Sin `-v`, no toca volúmenes."_                                   |

  **D209** (Uri's playtest, 2026-12-15): Caro is Support, so the options are in her terms (no `down`, no volume); the technical side is Lucía's, in «Devs», as D202 in Act 6. Question 2 is asked after the rollback, so it comes as what is left once the products are back.

- **Closing:** Lucía: _"Bien ahí 👏 Tienda arriba, v2 de nuevo, nada perdido."_ If `lumen-migrations` still does not exist: _"(Y `migrations` lo crea el próximo `up -d`, no corre apuro.)"_
- **Hints:**
  1. _"Antes de buscar culpables: ¿qué contenedores tendría que haber, y cuáles hay? Lo que falta, Compose lo sabe crear."_
  2. _"`docker ps -a` en prod-01: falta `lumen-web`. Desde `/srv/lumen`, `docker compose up -d` crea lo que falte. Si después la v2.1 falla, volvé a `d2f6b18` como dice el runbook. Y para Caro: `docker volume inspect lumen_dbdata`."_
  3. _"El `down` de Nico borró los seis contenedores, y `up -d --wait api worker` creó solo la API, el worker y lo que necesitan (`db`, `redis`). `docker compose up -d` crea la web. La v2.1 rompe las páginas de producto: `API_TAG=d2f6b18 docker compose up -d --wait api worker` y Lucía cambia el `.env`. El volumen `lumen_dbdata` es el de marzo: `down` sin `-v` no borra volúmenes. Respuestas: «`down` la borró, y el deploy crea solo `api`, `worker` y lo que necesitan» y «No se perdió ninguno: los pedidos están guardados aparte, y eso no se tocó»."_
- **Reactions:** **`down` + `up` attempt** is guard 1. **Restarted the web:** `docker start lumen-web` → `Error response from daemon: No such container: lumen-web` then `failed to start containers: lumen-web`, exit 1; `docker restart lumen-web` → only the daemon line, exit 1 (C7-13 captured). Lucía: _"No hay nada que reiniciar: no existe. Compose sabe crearlo."_ Once. Act-wide ones.
- **Manual:** `compose-down-vs-up` — _"`down` no es parte de un deploy"_.

### M7.2 — "¿Dónde está recos?"

- **Type:** diagnose + answer.
- **Trigger:** M7.1's closing.
- **Goal:** find what `RECOS_URL` says, why that fails from inside the API, what it should say, and check that the right name resolves.
- **Guide text** (Primer Día, Misión tab): _"Encontrá por qué la v2.1 no llegaba a recos, y qué tendría que decir `RECOS_URL`."_
- **New concepts:** a Compose network's DNS: every service is reachable by its service name (and its container name) from the other containers on the network; `localhost` is the container itself (recall of Act 1, now applied to a URL); the default `bridge` has no name resolution; checking resolution from inside (`getent hosts`, `nslookup`, `curl`/`wget`).
- **Expected path:** `docker exec lumen-api printenv RECOS_URL` (`http://localhost:4000`) → question → `docker exec lumen-api curl -s http://recos:4000/health` (the form Lucía's line points to; with or without `http://`) → state step.
- **Alternative paths:** `grep -n RECOS compose.yaml`; `docker compose config | grep RECOS`; `docker inspect -f '{{json .Config.Env}}' lumen-api`; `docker exec lumen-api getent hosts recos`; `docker exec lumen-api nslookup recos`; `docker exec lumen-api wget -qO- recos:4000/health`; from `lumen-recos-1` (`docker exec lumen-recos-1 getent hosts api`: the other direction, also accepted for the state step: a name resolved across the shared network).
- **Validation:** the question answered; the state step (a name of the other project resolved from inside a container on `lumen_default`).
- **Map:** the `RECOS_URL` row; the red loop arrow after the question; the DNS arrow at the state step.
- **Manual:** `networks-dns`.

**Executable detail**

- **Chat:**
  1. Lucía: _"Ahora sí: ¿por qué la v2.1 rompía los productos?"_
  2. Nico: _"Recos está andando desde el viernes, lo levanté yo. La API lo busca donde dice `RECOS_URL`. Antes de que volvieras a la v2, copié esto de sus logs:"_ followed by a quoted block: two `ERROR [RecosClient] connect ECONNREFUSED 127.0.0.1:4000` lines and a `GET /products/1042 500`. (The v2.1 containers are gone; this is D122's pattern.)
- **Terminal outputs:**
  - `docker exec lumen-api printenv RECOS_URL` → `http://localhost:4000` (the `d2f6b18` container got it too: it is in the service's `environment:`, whatever the image does with it).
  - `grep -n RECOS compose.yaml` → `23:      RECOS_URL: http://localhost:4000` (line number per the file).
  - **Recos's IP** (`<recos-ip>` below) is computed from state, never fixed: the address `lumen-recos-1` got on `lumen_default` when it was attached (the lowest free one in `172.18.0.0/16` at Friday's `up`, after the gateway and the containers attached before it); it changes only if the container is recreated. Every output and option that shows it reads it from state.
  - `docker exec lumen-api getent hosts recos` → `<recos-ip>        recos  recos` (musl, C7-09 captured); with no match, nothing and exit 2.
  - `docker exec lumen-api nslookup recos` (BusyBox; C7-09 captured, exit 0):

    ```
    Server:		127.0.0.11
    Address:	127.0.0.11:53

    Non-authoritative answer:

    Non-authoritative answer:
    Name:	recos
    Address: <recos-ip>

    ```

  - `docker exec lumen-api curl -s recos:4000/health` (or `http://recos:4000/health`) → `{"status":"ok"}`; `curl -s localhost:4000/health` → nothing, exit 7; without `-s`: `curl: (7) Failed to connect to localhost:4000 after 0 ms: Could not connect to server`, exit 7.
  - `docker exec lumen-api wget -qO- localhost:4000/health` → `wget: can't connect to remote host: Connection refused`, exit 1 (C7-15 captured).
  - `docker exec lumen-recos-1 curl …` → `OCI runtime exec failed: exec failed: unable to start container process: exec: "curl": executable file not found in $PATH`, exit 127 (no trailing `: unknown`); `wget -qO- api:3000/health` works there.
  - **On the default bridge:** `docker run --rm lumen-api:d2f6b18 getent hosts recos` → nothing, exit 2; `docker run --rm alpine nslookup recos` → `Server:` and `Address:` of the host's resolver (prod-01's, from its `/etc/resolv.conf`), a blank line, `** server can't find recos: NXDOMAIN`, a blank line, the same `NXDOMAIN` line again and a blank line; exit 1 (C7-09 captured; `alpine` gets the act3-21-style pull). `docker run --rm --network lumen_default alpine nslookup recos` resolves (the block above).
- **Question** (Lucía) _"¿Qué tiene que decir `RECOS_URL`?"_ — options offered once the user saw `RECOS_URL`'s value (any read above).
- **Disabled text:** _"Vas a poder responder cuando hayas visto qué dice hoy `RECOS_URL`."_

  | Option                                          | Lucía's reply                                                                                                                                                                                                                           |
  | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `http://127.0.0.1:4000`                         | _"Es lo mismo que `localhost`: adentro de la API, es la API misma. Y la API no escucha en el 4000."_                                                                                                                                    |
  | `http://prod-01.lumen.example:4000`             | _"Eso es el server visto desde afuera, y recos no publica ningún puerto (`4000/tcp`, sin flechita). Entre contenedores no hace falta salir."_                                                                                           |
  | **`http://recos:4000`** ✅                      | _"Eso: en la red de Compose, cada servicio se llama por su nombre, como `db` en `DB_HOST`. El `localhost` lo copié del `.env.example` de Nico, que es de su notebook 🙈"_ Nico: _"Y en mi notebook recos corre al lado, sin Docker 😅"_ |
  | `http://<recos-ip>:4000` (the value from state) | _"Andaría… hasta que recos se recree y le toque otra IP. Por eso usamos nombres."_                                                                                                                                                      |

- **After the question** (D208): Lucía: _"Pero esperá: recos no está en nuestro `compose.yaml`. ¿Desde adentro de la API, el nombre `recos` resuelve a algo? Pedile `http://recos:4000/health` desde el contenedor de la API, con `curl` o `wget`, que los tiene."_ (The line names the doubt, the URL and the tool family, not the command: `docker exec` is Act 1's, and the hints give the full form. The `lumen-api` image has `curl`, BusyBox's `wget` and `nslookup`, and musl's `getent`; see the outputs above. It names `/health` because it is the only recos path whose answer the script defines.)
- **State step: the name resolves.** When a resolution or a request by name from a container on `lumen_default` to a container of the other folder (or back) succeeded on screen: Lucía: _"Resuelve 🤔 ¿Cómo puede ser, si nadie lo puso en nuestro compose?"_ → M7.3. (Unchanged by D208: `curl`/`wget` by name with an answer, `getent hosts`, `nslookup` all count; a request to `localhost` or a failed one does not.)
- **Hints** (by stage, D208):
  - Until the question is answered:
    1. _"La API busca recos en la dirección que le da `RECOS_URL`. Pensá a dónde apunta `localhost` cuando lo dice alguien que vive adentro de un contenedor."_
    2. _"`docker exec lumen-api printenv RECOS_URL`. Después pensá qué nombre tiene recos en la red de Compose."_
    3. _"`RECOS_URL` dice `http://localhost:4000`: adentro de la API, `localhost` es la API, y ahí no escucha nadie en el 4000 (`ECONNREFUSED 127.0.0.1:4000`). En la red de Compose, a cada servicio se llega por su nombre: `http://recos:4000`. Respuesta: «`http://recos:4000`»."_
  - After the question (the state step):
    1. _"La duda es si, adentro del contenedor de la API, el nombre `recos` resuelve. La forma más directa de saberlo: pedirle algo por ese nombre, como hace la API."_
    2. _"`docker exec lumen-api curl -s http://recos:4000/health`. O solo el nombre, sin pedirle nada: `docker exec lumen-api getent hosts recos`."_
    3. _"`docker exec lumen-api curl -s http://recos:4000/health` contesta `{"status":"ok"}`: desde la API, `recos` existe aunque no esté en nuestro archivo."_
- **Reactions:** **Tested from the bridge:** a `docker run` (no `--network`) whose resolution of `recos`, `api` or `db` failed. Lucía: _"Ese contenedor nació en la red `bridge` de siempre: ahí Docker no resuelve nombres. `recos` existe solo para los que están en su red."_ Once. **`docker-compose`**, act-wide ones.
- **Manual:** `networks-dns` — _"Redes y nombres: cómo se encuentran los contenedores"_.

### M7.3 — "¿Quién enchufó recos a prod?"

- **Type:** diagnose + answer.
- **Trigger:** M7.2's state step.
- **Goal:** find why a container started from another folder is on prod's network and project, and what stops it from happening again.
- **Guide text** (Primer Día, Misión tab): _"Averiguá cómo terminó recos en la red de prod."_
- **New concepts:** the project name (`-p` > `COMPOSE_PROJECT_NAME` > `name:` > the folder's base name) and what it decides: the `<project>_default` network, the labels, which containers are "this project's" (orphans); `docker network ls`/`inspect`; `docker compose ls`; why `--remove-orphans` is dangerous here.
- **Expected path:** `docker network inspect lumen_default` (`lumen-recos-1` among the containers) → `docker inspect lumen-recos-1` (labels: project `lumen`, `working_dir` `/srv/build/lumen`) or `docker compose ls` (two config files), or `docker compose ps` from `/srv/lumen` (the stray listed as service `recos`) → question → Lucía's statement of the fix.
- **Alternative paths:** `docker inspect -f '{{json .Config.Labels}}' lumen-recos-1`; `docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' lumen-recos-1`; `docker network ls` then `inspect`; `cat /srv/build/lumen/compose.yaml`; `docker inspect -f '{{json .NetworkSettings.Networks}}' lumen-recos-1`.
- **Validation:** the question answered.
- **Map:** the band's plugs (the stray's long cable); the stray's chip and the frame's _"2 carpetas"_ title.
- **Manual:** `compose-project-name`.

**Executable detail**

- **Chat:** Lucía, one message that is also the question (Uri's feedback, 2026-12-12: the task and the question repeated the same point), with the doubt that leads to the evidence (D208): _"Recos lo levantó Nico desde la carpeta del repo, no desde la nuestra, y sin embargo está en nuestra red. ¿Por qué quedó ahí? Compose anota en las labels de cada contenedor que crea de qué proyecto es y desde qué carpeta lo levantaron: fijate qué dicen las de recos."_ (Labels are Act 1's, M1.7: the user read `working_dir` on `lumen-api` there.)
- **Terminal outputs:**
  - `docker network ls` (C7-08 captured; IDs are world data):

    ```
    NETWORK ID     NAME            DRIVER    SCOPE
    3c1f0e8a9b2d   bridge          bridge    local
    9e7d41c0a5f3   host            host      local
    5b2a8c3e1d70   lumen_default   bridge    local
    0f4e6a9c2b81   none            null      local
    ```

  - `docker network inspect lumen_default`: `Name`, `Id`, `Created` (`2025-03-04T14:22:08…Z`), `Driver` `bridge`, `IPAM` (`172.18.0.0/16`, gateway `172.18.0.1`), `Containers` with one entry per attached container (`Name`, `EndpointID`, `MacAddress`, `IPv4Address` `<ip>/16` from state, `IPv6Address` empty), `lumen-recos-1` among them, and `Labels` `com.docker.compose.network: default`, `com.docker.compose.project: lumen`, `com.docker.compose.version` (the version that created it) (⚠️ the full field set on 29.10, C7-08 captured only the `Containers` range). `--format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{println}}{{end}}'` prints one `name ip/16` line per container, in no fixed order, then a blank line (C7-08).
  - `docker compose ps` from `/srv/lumen`: prod's running containers **and** `lumen-recos-1` (SERVICE `recos`, a service this file does not have); from `/srv/build/lumen`, the same list: for Compose it is one project. `--orphans=false` hides the stray from `/srv/lumen` (C7-03 captured).
  - `docker inspect lumen-recos-1` → `Config.Labels` with `com.docker.compose.project: lumen`, `com.docker.compose.project.working_dir: /srv/build/lumen`, `com.docker.compose.project.config_files: /srv/build/lumen/compose.yaml`, `com.docker.compose.service: recos`, `com.docker.compose.container-number: 1`, `com.docker.compose.oneoff: False` and the rest of Compose's set (act2's label format).
  - `docker compose ls` (C7-04 captured: columns padded to 20, files joined with a comma, in no fixed order; the simulator keeps `/srv/build/lumen` first):

    ```
    NAME                STATUS              CONFIG FILES
    lumen               running(6)          /srv/build/lumen/compose.yaml,/srv/lumen/compose.yaml
    ```

    (After M7.1: six running containers of project `lumen`, the stray included; `lumen-migrations` exited. ⚠️ Whether the status adds `exited(1)` for it, C7-04 was captured with every container running.)

  - `cat /srv/build/lumen/compose.yaml`: the root file above.
  - `docker inspect lumen-recos:dev` / `docker image inspect lumen-recos:dev` (D208): the image's JSON, whose `Config.Labels` carry only what Compose stamps on the images it builds: `com.docker.compose.project: lumen`, `com.docker.compose.service: recos`, `com.docker.compose.version: <version>` (⚠️ verify: the exact set on Compose 5.8, and that BuildKit adds nothing else). **No `working_dir` and no `config_files`**: an image says which project it was built for, not from which folder a container was started. `lumen-recos:7b3e5a0` (built by hand with `docker build`) has no Compose labels at all.
- **Question** (Lucía, the chat line) — options offered once the user saw the stray's `working_dir` (or `config_files`) label, `docker compose ls` listing both files, or `docker compose ps` from `/srv/lumen` listing `lumen-recos-1` as a service of this project. **An inspect of an image** (`lumen-recos:dev` or any other) **does not count** (D208): it shows no folder, so it cannot answer the question; it gets the reaction below instead. Only an inspect whose operand is the stray container (by name or ID) counts as "the stray's labels".
- **Disabled text:** _"Vas a poder responder cuando sepas de qué proyecto y de qué carpeta es ese contenedor."_

  | Option                                                                        | Lucía's reply                                                                                                                                                                                                      |
  | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | Nico lo conectó a mano con `docker network connect`                           | Nico: _"Ni sabía que existía eso 😅"_ Lucía: _"Mirá sus labels: lo creó Compose."_                                                                                                                                 |
  | Docker conecta todos los contenedores a la misma red                          | _"Los que levantás con `docker run` van a `bridge`, y los de cada proyecto a la suya. Mirá de qué proyecto dice ser."_                                                                                             |
  | **Las dos carpetas se llaman `lumen`: para Compose son el mismo proyecto** ✅ | _"Eso: sin `name:`, Compose saca el nombre de la carpeta, y `/srv/lumen` y `/srv/build/lumen` terminan las dos en `lumen`. Mismo proyecto, misma red, y cada lado ve los contenedores del otro como «huérfanos»."_ |
  | Porque usa la imagen de la API                                                | _"Usa la suya, `lumen-recos:dev`. Mirá de qué carpeta dice que viene."_                                                                                                                                            |

- **After the question:** Nico: _"😳 Entonces el «huérfano» del viernes era nuestra API, y el de hoy, mi recos…"_ (Guard 6 ends.) Then Lucía states the fix (formerly question 2, now the close's W12 choice, D156): _"El arreglo: un `name:` propio en cada `compose.yaml`, así no depende de la carpeta. Nico, ¿subís el tuyo?"_ → world effects.
- **World effects** after Lucía's statement: Nico pushes **`5f0d9e3`** `recos: el compose de prueba con nombre propio (lumen-dev)` (Nico, the push's moment minus 2 min; root `compose.yaml` gains `name: lumen-dev` on its first line); Lucía edits `/srv/lumen/compose.yaml` (mtime, D211): `name: lumen` as its first line, and at its end a top-level block that names the default network:

  ```yaml
  networks:
    default:
      name: lumen
  ```

  Nico: _"Listo, ya subí el mío con `name: lumen-dev`."_ Then Lucía, two messages (D211; she is still on the phone, so short; two, not three, to keep the act's length):
  1. _"Y yo le agregué dos cosas al nuestro. Arriba de todo, `name: lumen`: el nombre del proyecto, que sin eso sale de la carpeta (lo que nos pasó). Y al final, esto:"_ followed by a quoted block with the three `networks:` lines above.
  2. _"La red que Compose crea sola se llama `<proyecto>_default`: por eso la nuestra era `lumen_default`. Con esto se llama `lumen`, a secas, y todos los servicios se enchufan ahí sin tocar nada más. Se aplica cuando se recrean los contenedores."_

  (C7-06 captured: a `name:` equal to the folder-derived name, alone, recreates nothing. The network's new name moves a running container only when Compose recreates it: the challenge deals with it. If the user runs an `up` from `/srv/lumen` between this edit and the challenge's trigger, the challenge's rules below already apply to it.)

- **Hints:**
  1. _"Las labels de un contenedor dicen de qué proyecto es y desde qué carpeta se levantó, como viste el primer día con la API. Compará las de `lumen-recos-1` con las de `lumen-api`: ¿qué tienen igual y qué distinto?"_ (D208)
  2. _"`docker compose ps` desde `/srv/lumen`: fijate qué servicio aparece que nuestro archivo no tiene. Las labels de `lumen-recos-1` (`docker inspect lumen-recos-1`) dicen de qué proyecto y de qué carpeta es. `docker compose ls` también."_
  3. _"`lumen-recos-1` tiene la label `com.docker.compose.project=lumen`, pero su carpeta es `/srv/build/lumen`. Sin `name:`, Compose usa el nombre de la carpeta, y las dos se llaman `lumen`: mismo proyecto, misma red. Respuesta: «Las dos carpetas se llaman `lumen`: para Compose son el mismo proyecto»."_
- **Reactions:** **Inspected the image** (D208): an inspect of `lumen-recos:dev` before the question's evidence. Lucía: _"Esa es la imagen: dice que se construyó para el proyecto `lumen`, pero no desde qué carpeta lo levantaron. Eso lo anota el contenedor: `lumen-recos-1`."_ Once. Act-wide ones; guards 6 and 7.
- **Manual:** `compose-project-name` — _"El nombre del proyecto: de dónde sale y qué decide"_.

### Act 7 challenge — "Recos, ahora sí" _(unguided)_

- **Where it is said** (D210, Uri's playtest 2026-12-15): in «Devs», as M7.1–M7.3 (D195): Lucía's and Nico's lines, Nico's question and every reply to it. Caro's question and her replies stay in «Tickets», and so does Lucía's heads-up to Caro about the cut (chat line 4, D211).
- **Who stops a guarded command** (D211): from the trigger on, Lucía is back, so she speaks every guard (Terminal line `simulador: Lucía te frenó antes de que corriera: no se ejecutó.`), except guard 2, which is about Nico's own folder and stays his.

- **Type:** challenge.
- **Trigger:** M7.3's world effects, then the user's next command after Lucía's second M7.3 message, or 45 s after it, whichever comes first (D211: so the lines do not arrive in a burst); Lucía is back at the office.
- **Goal:** deploy the v2.1 with recos as part of prod, without `down`, with all of prod on its new network `lumen`, and leave nothing of Nico's test plugged into prod: neither his container nor the old network it was plugged into (D211).
- **Guide text** (Primer Día, Misión tab; D208, D211): _"Deployá la v2.1 con recos y fijate en la tienda que se vean las recomendaciones. Sin `down`, con todo prod en la red nueva, y sin nada ajeno enchufado: ni el contenedor de Nico ni la red vieja."_
- **World effects at the trigger:** Lucía edits `/srv/lumen/compose.yaml` and `.env` (mtimes); the `name:` and `networks:` lines are M7.3's:

  ```yaml
  name: lumen

  services:
    # …
    api:
      image: lumen-api:${API_TAG:-latest}
      # …
      environment:
        # …
        RECOS_URL: http://recos:4000
      depends_on:
        - db
        - redis
        - recos
    # …
    recos:
      image: lumen-recos:7b3e5a0
      container_name: lumen-recos
      environment:
        API_URL: http://api:3000
      restart: unless-stopped

  networks:
    default:
      name: lumen
  ```

  and `API_TAG=7b3e5a0` in `.env`. (`lumen-recos:7b3e5a0` exists since Friday, built by Nico from the same commit as the API.)

- **Validation:** no container of project `lumen` with origin `/srv/build/lumen` remains; _prod on its network_ (every prod container on `lumen`, D211); the network `lumen_default` no longer exists; `lumen-recos` running with prod's labels; the API _deployed with `7b3e5a0`_ and `healthy`; a _product page with recommendations_ loaded after the new `lumen-api` started; Caro's question and Nico's recall question answered.
- **Map:** as in the act, **no captions**.

**Executable detail**

- **Chat:**
  1. Lucía: _"¡Ya llegué! 🙂 Agregué recos a nuestro `compose.yaml`, con su `container_name`, y arreglé `RECOS_URL`; el `.env` dice `7b3e5a0`. Deployá la v2.1 vos: sin `down`, y que no quede nada de la prueba de Nico enchufado a prod. Después mirá en la tienda que salgan las recomendaciones."_ (D208: it names what to check, not how. D211: the former lines 1 and 2, merged.)
  2. Lucía (D211): _"Ojo con una cosa: como la red cambió de nombre, cada contenedor tiene que recrearse para pasar a `lumen`, la base incluida. El que no se recree se queda en `lumen_default`, y desde ahí no ve a los que se pasaron. Y Compose pasa por su cuenta solo a los que están corriendo. Cuando no quede ninguno en `lumen_default`, borrala: Compose no borra una red que ya no está en el archivo."_
  3. Lucía (D211): _"Lo normal sería recrear la base de noche, pero hoy los clientes ya tuvieron su caída y Ventas espera recos: mejor medio minuto de tienda a los saltos ahora, con Caro avisada, que prod a medio pasar."_
  4. In «Tickets», Lucía: _"Caro, en un rato la tienda se va a cortar medio minuto: es a propósito, por lo de recos."_ Caro: _"¡Dale, gracias por avisar! 👍"_

  (Lines 2 and 3 state facts and the why, never the command: the challenge stays unguided. Line 2 does not say that the usual deploy moves everything: it says what has to happen and the rule that leaves a stopped container behind, so both of the challenge's surprises are announced as a doubt the user can check. "Medio minuto" is the chapter's figure for the plain `up -d` below: the database's clean stop and start plus the API's reconnection.)

- **The stray, two honest routes** (C7-05 captured, D164):
  - `docker rm -f lumen-recos-1` → `lumen-recos-1`; valid at any moment of the challenge.
  - Deploying while it exists: Compose matches containers to services by the `project` and `service` labels, so it takes `lumen-recos-1` as the `recos` service's container with an outdated configuration and **recreates it** from `/srv/lumen`'s file: `Container lumen-recos-1 Recreate`, `Container lumen-recos-1 Recreated`, then `Container lumen-recos Starting`, `Container lumen-recos Started` (the new container takes the `container_name`, and is created on `lumen`). Nothing of Nico's is left.
  - Not a route: `docker compose down` from `/srv/build/lumen` while the clone is at `7b3e5a0` is guard 2 (it is project `lumen`, service `recos`: it would remove prod's recos too). After `git pull` (`5f0d9e3`, `name: lumen-dev`), the same command targets project `lumen-dev`, which has nothing: **no output at all**, exit 0, plain and in a terminal (C7-11 captured), and the stray stays (reaction below).
- **The deploy** (D211; the rule verified against Compose v5.0.0's source, `convergence.go`, `mustRecreate`). The network's name changed, so on the next `up` from `/srv/lumen` Compose first creates the network `lumen` (plain: ` Network lumen Creating`, ` Network lumen Created`; ⚠️ verify the lines, C7-17). Then, for each container of the plan: one whose config hash changed is recreated (the network's top-level name is **not** in the service's hash); one with an unchanged hash is recreated **only if it is running** and its networks differ from the file's; an **exited** one with an unchanged hash is **started again on the network it was created on**. `lumen_default` is not removed: Compose does not touch a network that is no longer in the file. No orphan warning once the stray is gone (or adopted).
  - **Plain `docker compose up -d`** (the expected path): every **running** service is recreated onto `lumen`, in dependency order: `db`, `redis` and `recos` (created, or recreated from the stray), then `api` and `worker` on `7b3e5a0` with the new `RECOS_URL`, then `web`; `Recreate`/`Recreated`, then `Starting`/`Started` lines; exit 0. MySQL's clean stop takes about 10 s and its start a few more; meanwhile the API loses the database and reconnects on its own (Act 6's behavior and lines), and the store's pages fail: about **30 s** of errors in all (chapter data). redis keeps its anonymous volume (a recreation carries it, Act 6's `volume-lifecycle`: no new orphan).
  - **`lumen-migrations` depends on how M7.1 went** (state, not path; three cases):
    1. **Canonical: created in M7.1 by the plain `up -d` on `7b3e5a0`** (the rollback named only `api worker`, so it was never touched again). In the challenge its hash is unchanged (`.env` says `7b3e5a0` again) and it is exited, so the plain `up -d` **starts it on `lumen_default`** (`Container lumen-migrations Starting`/`Started`; the `up` exits 0). There `db` does not resolve: it logs `Waiting for database (n/30)` every 2 s (Act 6's lines) and, after the 30th, `ERROR Database not reachable after 30 attempts` (chapter data: Lumen's own script) and exits **1**, about 60 s after the start. While it retries it is running and attached, so a `docker network rm lumen_default` in that minute fails listing it.
    2. **Created in M7.1 with `API_TAG=d2f6b18 docker compose up -d`** (the one-command rollback): its hash says `d2f6b18`, the file now resolves `7b3e5a0`, so it is **recreated onto `lumen`** like the rest and runs (`No pending migrations`, exit 0).
    3. **Never created in M7.1** (`up -d web` only): the plain `up -d` **creates** it on `lumen` and it runs, exit 0.
  - **Fixing case 1.** `docker compose up -d --force-recreate migrations` (the Act 2 option, `--force-recreate`: recreates even with nothing changed), or `docker rm lumen-migrations` then `docker compose up -d`: a new container on `lumen`, `No pending migrations`, exit 0. A plain `docker compose up -d --force-recreate` with no names is valid too in this challenge (everything is recreated anyway): Act 2's act-wide "Recreated everything" reaction is **suppressed** in the challenge, as is any reaction to `--force-recreate migrations`.
  - **Network removed first, then an `up`** (case 1): once `lumen-migrations` exited, `docker network rm lumen_default` **succeeds** (a stopped container has no endpoint), and from then on any `up` that includes `migrations` without recreating it fails to start it: `Container lumen-migrations Starting`, then `Error response from daemon: failed to set up container networking: network <64-hex> not found` (⚠️ verify the wording, C7-18), exit 1. Only a recreation (`--force-recreate migrations`, or `rm` + `up -d`) fixes it. Reaction below.
  - **`--wait` on a plain `up`:** it waits for `migrations` too. In cases 2 and 3 it fails with act4-43's `container lumen-migrations exited (0)`, exit 1, with everything else right; in case 1, with `container lumen-migrations exited (1)` about 60 s later (⚠️ verify the timing under `--wait`, C7-17). Reactions below.
  - **`up -d --no-recreate`** (a breaker): nothing is recreated; `recos` is created (new, so on `lumen`), every other running container stays on `lumen_default`, and the API stays on its old tag. Reaction below.
  - **The usual deploy, `docker compose up -d --wait api worker`** (the act's teaching trap): `api` and `worker` are recreated onto `lumen`, and with them their dependencies `db`, `redis` and `recos` (on another network: recreated; a named `up` also recreates the dependencies that need it, the rule Act 9's guard 8 builds on); `Waiting` → `Healthy` lines; exit 0 after about 34 s. **`web` stays on `lumen_default`** (and so does `migrations`, exited): nobody named them and nothing depends on them (M7.1's lesson again). Since `web` and `api` no longer share a network, nginx cannot reach the API: the store loads its page but no products (Act 5's catalog error state, _"No pudimos cargar los productos. Probá de nuevo en unos minutos."_; nginx re-resolves `api` on `lumen_default`'s DNS, which no longer has it, and answers 502 to `/api/…`; see the technical notes) until `web` is recreated. `docker network inspect lumen_default` lists `lumen-web` (and not the exited `lumen-migrations`: a stopped container has no endpoint). Reaction below.
  - **The old network.** `docker network rm lumen_default` with any **running** container still attached (the stray, `lumen-web` on the trap path, `lumen-migrations` during its retries): the act-wide error and its challenge line. With no running container attached: prints `lumen_default`, exit 0, even if an exited container (`lumen-migrations`, case 1) is still configured on it; that container then cannot start (above), and _prod on its network_ is not met until it is recreated.
  - **Nico's test, from his folder** (a breaker): after `git pull`, `docker compose up -d` from `/srv/build/lumen` starts **`lumen-dev-recos-1`** (image `lumen-recos:dev`, already present) on a new network `lumen-dev_default`; its catalog refresh logs Act 7's `WARN … getaddrinfo ENOTFOUND api`. It is not part of prod (other project, other network), so it does not affect the validation either way. Nico: _"Ah, lo probaste vos 😅 Ves que desde ahí `api` no existe. Bajalo con `docker compose down` ahí mismo."_ Once. If it is still up at the challenge's closing, Nico adds _"El mío de prueba lo bajo yo 👍"_ and the engine removes `lumen-dev-recos-1` and `lumen-dev_default` (world effect), so the end-of-act state is deterministic.
- **Question** (Caro, sent when the API is _deployed with `7b3e5a0`_ and healthy) _"Me dicen de Ventas que hoy salen las recomendaciones 🎉 ¿Ya se ven?"_ — options offered once a _product page with recommendations_ loaded in the Browser after the new `lumen-api` started. Hint: _"Caro no pregunta cómo anda por dentro: pregunta qué ve un cliente."_

  | Option                                                   | Caro's reply (and Lucía's, in «Devs», where noted)                                                                                            |
  | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
  | Sí: el servicio de recomendaciones está andando          | _"¿Y eso quiere decir que se ven? 😅"_ Lucía (in «Devs»): _"Que recos ande no dice que la tienda lo muestre. Entrá a un producto y fijate."_  |
  | **Sí: entré a un producto y aparecen abajo** ✅          | _"¡Les aviso! 🙌"_                                                                                                                            |
  | Sí: la tienda ya encuentra al sistema de recomendaciones | _"🤔 ¿Eso es que sí?"_ Lucía (in «Devs»): _"Que la API llegue a recos es la mitad. Caro pregunta si un cliente las ve: entrá a un producto."_ |

  (D211, aligned with D209: the options are in words Caro can say and understand; the wrong two are still about the inside, the right one is what a customer sees, and the technical correction is Lucía's, in «Devs».)

- **Nico's recall question** (D156; sent once the stray is gone by either route) _"Una duda antes de volver a probar: si levanto mi compose de prueba ahora, con `name: lumen-dev` y `API_URL: http://api:3000`, ¿le habla a la API de prod?"_ — options offered at once (D211: the distractors are misconceptions about networks, not readings of a container, and by then the stray, and maybe `lumen_default`, may be gone; this replaces D156's gate).

  | Option                                                                     | Nico's reply (and Lucía's, where noted)                                                                                                                                                                                                                                                                                                                                         |
  | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Sí: `api` es un nombre de servicio, y Docker lo resuelve en todo el server | Lucía: _"No: `api` sí es un nombre de servicio, pero Docker lo resuelve solo adentro de su red. La nuestra ahora es `lumen`, la que nombramos en el `compose.yaml`; tu recos va a estar en la de tu proyecto, `lumen-dev_default`, y desde ahí `api` no existe."_                                                                                                               |
  | **No: queda en la red `lumen-dev_default`, y ahí `api` no existe** ✅      | Nico: _"Ah, claro: en mi proyecto no hay ninguna `api` 😅 Mejor así: si quiero una, la levanto en el mío."_ Lucía: _"Eso. Tu archivo no nombra ninguna red, así que Compose le crea la de siempre, `<proyecto>_default`. A la nuestra entraría solo si tu archivo también declarara una red llamada `lumen`: un nombre de red fijo lo comparte cualquier proyecto que lo use."_ |
  | Sí: la red `lumen` ya existe y se engancha a esa                           | Lucía: _"No: que una red exista no hace que nadie se enganche. Con `name: lumen-dev`, Compose crea la red de ese proyecto, `lumen-dev_default`, y los servicios que declara solo se ven desde ahí. Tu recos entraría a `lumen` solo si tu archivo declarara una red con ese nombre."_                                                                                           |
  | No: Compose no deja levantar dos proyectos en el mismo server              | Lucía: _"Es cierto que no le habla, pero no por eso: Compose te deja levantar todos los proyectos que quieras en un server, cada uno con su nombre, sus contenedores y su red. Lo que los separa es justamente eso, que cada uno está en su red."_                                                                                                                              |

  (D211: the third option names `lumen`, prod's network after the change, instead of `lumen_default`, which no longer exists by the time the question is answered or is about to be removed. The correct option is unchanged: Nico's file declares no network, so his project's is `lumen-dev_default`. Nico's reply no longer says his `api` "is not up": his test file has no `api` service at all.)

- **Hints** (task-level, D163):
  1. _"Cuatro cosas: que no quede nada de la carpeta de Nico, deployar desde `/srv/lumen` de forma que **todo** prod pase a la red `lumen`, borrar la red vieja, y mirar la tienda como la mira un cliente."_
  2. _"El contenedor de Nico se puede sacar por su nombre, o dejar que el deploy lo reemplace: es del mismo proyecto y del mismo servicio. El deploy de siempre nombra solo `api` y `worker`, y Compose recrea esos y lo que necesitan: la web no entra. Esta vez, sin nombres. Y fijate con `docker ps -a` y `docker network inspect lumen_default` si quedó alguno parado en la red vieja: a esos Compose no los pasa solo."_
  3. _"`docker rm -f lumen-recos-1` (o directamente el deploy), después `docker compose up -d` desde `/srv/lumen`, y `docker compose up -d --force-recreate migrations` para el que estaba parado. Cuando ninguno quede en la red vieja, `docker network rm lumen_default`. Y entrá a un producto en el Browser. Para Nico: con `name: lumen-dev`, su red es `lumen-dev_default`, y la nuestra, `lumen`."_
- **Reactions** (short; Lucía's unless noted):
  - **Down from the renamed monorepo** (nothing removed): _"Esa carpeta ahora es `lumen-dev`, y el contenedor viejo dice `lumen` en sus labels: para ese proyecto, no existe. Sacalo por su nombre."_ Once.
  - **Prod split across two networks** (D211; the trap): a named `up` left `lumen-web` running on `lumen_default` while `lumen-api` is on `lumen`, and either the store failed to load products or 20 s passed since that `up` ended. _"La tienda no carga productos: la web quedó en la red vieja y la API ya está en `lumen`. Desde la web, `api` no existe. El deploy de siempre pasa solo lo que nombra y lo que eso necesita, y la web no entra."_ Once. It fires before Caro's store-down reaction (see "Caro during the cut" below).
  - **Prod not fully moved** (D211; once): the split reaction does not apply, some prod container (running or exited) is still configured on `lumen_default`, and either `lumen_default` was removed or 20 s passed with the store up. For `lumen-migrations` (case 1, the usual one): _"`migrations` quedó en la red vieja: Compose pasa solo los que están corriendo, y a uno parado lo arranca donde estaba. Ahí `db` no existe, así que no pudo migrar. Ese recrealo vos: `up` tiene una opción que recrea aunque nada haya cambiado."_ (It poses the fix as a recall of Act 2's `--force-recreate`, in the Manual since then, without the command: the challenge is unguided; hint 3 names it.) For any other container left (after `--no-recreate` or a partial named `up`): _"Todavía quedan contenedores de prod en `lumen_default`: <names>. Desde ahí no ven a los que pasaron a `lumen`."_ (`<names>` from state.)
  - **`up` after the network was removed** (D211): an `up` failed with `failed to set up container networking: network … not found` on `lumen-migrations`. _"Borraste la red con `migrations` todavía configurado ahí: como estaba parado, Docker te dejó, pero ahora no lo puede arrancar. Recrealo, así nace en `lumen`."_ Once.
  - **`--no-recreate`** (D211): _"Con `--no-recreate` Compose no recrea nada: ni la versión nueva ni la red nueva. Acá hace falta lo contrario."_ Once.
  - **`--wait` on a plain `up`** (D211): the plain `up -d --wait` exited 1 with `container lumen-migrations exited (0)` (cases 2 and 3). _"Ese error es el de `migrations`, que termina y sale: con `--wait` sin nombres pasa siempre. Lo demás quedó bien."_ Once. With `exited (1)` (case 1), the "prod not fully moved" reaction answers instead.
  - **Network removed** (D211): `docker network rm lumen_default` succeeded with nothing left on it. No line; the closing names it.
  - **Caro during the cut** (D211): Caro's store-down and product-page reactions wait 60 s from the start of any `up` that recreates `lumen-db`; a store whose catalog answers 502 (the trap) counts as **not up**. On the trap path the split reaction comes first, and Caro's line after it is the store-down one (_"¡La tienda no carga! 😱 …"_, Act 2's), not the product-page one.
  - Guards 1, 2, 4, 7 (Lucía speaks them, except guard 2); act-wide ones. Act 2's "Recreated everything" is suppressed in the challenge.
- **Closing** (Lucía, after both replies and the challenge's state): _"Ahora sí 👌 v2.1 con recomendaciones, prod en su red, y cada proyecto en lo suyo."_ If the split reaction never fired, she adds (D211, so whoever avoided the trap still hears why): _"Y bien que fue sin nombres: el deploy de siempre pasa solo `api`, `worker` y lo que necesitan; la web se habría quedado en `lumen_default`, sin ver a la API."_

**End-of-act state** (canonical): `/srv/lumen/compose.yaml` with `name: lumen`, `networks: default: name: lumen`, the `recos` service and `RECOS_URL: http://recos:4000`; `.env` `API_TAG=7b3e5a0`; every running prod container recreated by the challenge's plain `up -d` at about **Monday 10:15** and attached to the network **`lumen`** (D211): `lumen-db`, `lumen-redis` (its anonymous volume carried over), `lumen-recos` on `lumen-recos:7b3e5a0`, `lumen-api` and `lumen-worker` on `7b3e5a0`, `lumen-web`; `lumen-migrations` recreated at about 10:17 with `--force-recreate` (case 1) on `lumen`, `Exited (0)` on `7b3e5a0`; networks `bridge`, `host`, `none` and `lumen` (labels project `lumen`, network `default`, `com.docker.compose.version` and `com.docker.compose.config-hash`; its subnet the next free one, computed by the simulator, never written in the content); **no `lumen_default`**; no stray; no `lumen-dev` container or network; the clone at `5f0d9e3`; images Act 6's plus `lumen-api:7b3e5a0`, `lumen-recos:7b3e5a0`, `lumen-recos:dev` (unused) and the two untagged `lumen-api` images from Nico's Friday builds (see the snapshot); volumes `lumen_dbdata`, redis's current anonymous one and **the orphan** of 17 November. Wiki W1–W12.

**Act close** (Lucía only, D143 as amended by D156)

- **Chat:**
  1. Lucía: _"Para la wiki: la regla 3 la elegís vos. ¿Qué dejamos escrito para que no vuelva a pasar?"_ — the close's single user choice (D156; the former M7.3 question 2), options offered at once:

     | Option                                                                   | Lucía's reply                                                                                                                                                    |
     | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
     | Usar siempre `--remove-orphans` en los deploys                           | _"Con dos carpetas mezcladas, eso borra lo ajeno sin preguntar: hoy habría borrado el recos de Nico, o nuestra base."_ (stays open)                              |
     | Con la red con nombre fijo ya alcanza                                    | _"Ayuda, pero no alcanza: sin `name:`, otra carpeta `lumen` sigue siendo nuestro proyecto, y para ella nuestros contenedores son sus «huérfanos»."_ (stays open) |
     | **Un `name:` distinto en cada `compose.yaml`, y deployar sin `down`** ✅ | _"Eso va. El `name:` ya lo pusimos; la regla 3 dice lo del `down`."_ → W12 applied                                                                               |
     | Que nadie levante nada desde `/srv/build`                                | _"Eso depende de que todos se acuerden siempre. Mejor que no dependa de la memoria."_ (stays open)                                                               |

  2. Lucía: _"Y una mala noticia chiquita: cuando bajó todo, en la cola de redis había 4 mails de compra esperando. El redis nuevo arrancó con un volumen nuevo, vacío, y esos 4 quedaron en el viejo, que ya no usa nadie 😕 Se podrían rescatar, pero son 4: Caro ya les escribió a esos clientes. El volumen lo limpiamos otro día."_
  3. Lucía: _"Buen trabajo hoy. Y Nico invita las medialunas 🥐"_ Nico: _"Merecido 😅"_
- **W12** — three Wiki changes, highlighted together when the user's choice lands: rule 3 is the user's (the correct option above); the other two Lucía writes herself.
  - "Reglas de oro", rule 3 (W9's text) → `3. **Para aplicar un cambio o deployar, \`docker compose up -d\`: nunca \`down\` en prod.** \`down\` baja _todo_, y Compose levanta solo lo que le nombres. Y **\`down -v\` en ningún server sin un backup**: \`-v\` borra los volúmenes, o sea, los datos.`
  - "Dónde corre", a new bullet after the path: `- Proyecto de Compose: \`lumen\`, fijado con \`name: lumen\` en el \`compose.yaml\`, y su red se llama \`lumen\` (\`networks: default: name: lumen\`). Todo \`compose.yaml\` del server lleva su propio \`name:\` (el de prueba del repo es \`lumen-dev\`), y ninguno más declara la red \`lumen\`.` (D211)
  - "Cómo está armado", a new table row after `worker`: `| \`recos\` | Recomendaciones de productos (la API le pregunta por cada producto) | Node |` (the diagram is not changed: the Wiki stays short).
- **Primer Día** (outside the story): _"Acto 7 completo · El deploy que tiró prod"_, _"Lo que aprendiste"_, buttons _"Repasar el Manual"_, _"Ir al Playground"_ (Act 5's end, D126), _"Seguir: Acto 8 — No space left on device"_ (_"Próximamente"_ until implemented).

**Unlocked concepts (Act 7):** `compose-down-vs-up`, `networks-dns`, `compose-project-name`.
**Estimated length** (novice): intro and the three opening messages 1 min; M7.1 about 7 (find the missing web, `up -d`, question, the product error, logs, the ~34 s rollback, the volume, Caro); M7.2 about 4 (`printenv`, question, a resolution); M7.3 about 3.5 (network inspect, labels, `compose ps` or `compose ls`, one question, Lucía's two network messages); challenge about 8 to 9 (the stray, a deploy with ~30 s of errors, finding and recreating the stopped `migrations`, the old network's removal, a product page, Caro, Nico's recall question; one more for whoever falls into the named-deploy trap and redeploys); close 1.5 (the rule-3 choice). M7.3 is counted at about 3.5 since Lucía's network explanation went from three messages to two, and the challenge's opening lines from five to four (D211). **Total 24 to 25 minutes; about 26 on the trap path.** Trim if the playtest runs long: M7.1's Caro question can be answered by Lucía's line after the rollback.

#### Technical notes (Act 7)

- **Project name precedence** (Compose docs, research 8.3, High): `-p` > `COMPOSE_PROJECT_NAME` > top-level `name:` > the base name of the folder of the (first) Compose file, lowercased and stripped to `[a-z0-9_-]`. Two files in folders with the same base name are the same project: same labels, same `<project>_default` network, each other's containers seen as orphans.
- **`down` on a network still in use** (D139, D158; C7-01 captured): Compose v5 checks the network's endpoints before removing it and prints ` Network lumen_default Removing` then ` Network lumen_default Resource is still in use` instead of failing; the orphans stay running and the command exits 0. Compose v1 and `docker network rm` give Docker's `has active endpoints` error.
- **Naming the default network** (Compose specification, `networks` top-level element, `name`, High; D211). `networks: default: name: lumen` gives the project's default network a fixed name instead of `<project>_default`; services that declare no `networks:` attach to it. The name is used as is (no project prefix). **Another project that declares the same name joins it, with only a warning**: a non-external `networks: default: name: lumen` in project `lumen-dev` uses the existing network after `a network with name lumen exists but was not created for project "lumen-dev"` / `Set \`external: true\` to use an existing network`(Compose v5.0.0 source, verified; ⚠️ the exact line layout, C7-18); declared under another key, Compose errors on the`com.docker.compose.network`label instead. Sharing on purpose is what`external: true`is for. Compose finds the network by its name: when the name in the file changes, it creates the new one (labels`com.docker.compose.project`, `com.docker.compose.network: default`, `com.docker.compose.version`, `com.docker.compose.config-hash`) and leaves the old one, which only `docker network rm`(or a`down`of a file that still names it) removes. **Which containers move** (Compose v5.0.0,`convergence.go`, `mustRecreate`, verified): the top-level network name is not part of the service's config hash, and Compose compares a container's networks with the file's **only when the container is running**. So an `up` recreates onto the new network every running container of its plan; an exited container with an unchanged hash is started again on the network it was created on (where the moved services no longer resolve); an exited one with a changed hash is recreated as usual. Once the old network is removed, starting such a container fails (`failed to set up container networking: network <id> not found`, ⚠️ wording, C7-18) until it is recreated (`--force-recreate`, or `rm`and`up`). `docker network rm`refuses only active endpoints: stopped containers configured on the network do not stop it. On a named`up`, only the named services and their dependencies are in the plan, so the others stay on the old network and lose name resolution to the moved ones.
- **`up -d <services>`** creates or recreates the named services and their `depends_on` dependencies, nothing else (act4-27/31 for the deploy command; missing dependencies created first, C7-12 captured as act7-16).
- **`docker compose ps` and orphans** (C7-03 captured): `ps` lists orphans by default; `--orphans=false` hides them. In a shared project, both folders see the same list.
- **Embedded DNS** (Docker networking docs, High): on user-defined networks the daemon answers at `127.0.0.11` for container names and network aliases; Compose adds the service name as an alias. The default `bridge` has no such resolution: a container there uses the host's resolvers, and `recos` is `NXDOMAIN`. Node's messages: `ECONNREFUSED 127.0.0.1:<port>` when the name is `localhost` (nobody listening in the container itself), `getaddrinfo ENOTFOUND <name>` when the name does not resolve (research 8.3, Medium for the texts).
- **Compose adopting a container by labels** (C7-05 captured): Compose matches existing containers to services by the `project` and `service` labels, not by the config file's path; a container of the same project and service with a different configuration hash is recreated (`Recreate`/`Recreated` under the old name, `Starting`/`Started` under the new one).
- **Labels on Compose-built images** (D208; Compose source, `getImageBuildLabels`, Medium, ⚠️ verify on 5.8): when Compose builds a service's image it adds `com.docker.compose.project`, `com.docker.compose.service` and `com.docker.compose.version` (plus any `build.labels`). The per-container labels (`project.working_dir`, `project.config_files`, `container-number`, `oneoff`, `config-hash`) are set on containers only. So an image can tell the project, never the folder.
- **The web split from the API** (D211): Lumen's nginx re-resolves `api` through Docker's DNS (`resolver 127.0.0.11 valid=10s`, section 2's config), so a `lumen-web` left on `lumen_default` asks that network's DNS, which no longer knows `api`: nginx answers 502 to `/api/…` (⚠️ verify the status and its error-log line, `api could not be resolved (3: Host not found)`, C7-17) within 10 s of the old API's removal.
- **Simplifications:** the API's recos client fails fast (no timeout wait); the recos service's recommendations are fixed per product; DNS answers are instantaneous; `docker network` subcommands other than `ls` and `inspect` (and `rm`, `connect`, `disconnect` under the guards) answer "todavía no está disponible".

#### Capture plan (Act 7)

Captured in round 2 of iteration 9 (`capture-act7.sh` → `reference/outputs/act7-01…22`; Engine 29.10.1 with the containerd store, Compose 5.8.0 against the world's 5.8.1; `alpine:3.20` stand-ins with `sleep`, so the captured IMAGE/COMMAND columns are not the world's).

| #     | What                                                      | Status                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C7-01 | `down` while another folder's container is on the network | Captured (act7-01): `Network … Removing` / `Resource is still in use`, exit 0. ⚠️ The TTY final frame of that line (Nico's paste)                                                                                                                                                                                                                                                                                                               |
| C7-02 | The orphan warning                                        | Captured (act7-02/03): no brackets, daemon order; plain `time=… level=warning msg=…`, TTY `WARN[0000]` in yellow, first                                                                                                                                                                                                                                                                                                                         |
| C7-03 | `compose ps` and orphans                                  | Captured (act7-04/05/06): listed by default; `--orphans=false` hides them; same list from both folders                                                                                                                                                                                                                                                                                                                                          |
| C7-04 | `compose ls` with two config files                        | Captured (act7-07/22): order of the files varies. ⚠️ The status with an exited container (`exited(1)`?)                                                                                                                                                                                                                                                                                                                                         |
| C7-05 | Adoption of a same-project, same-service container        | Captured (act7-01): recreated; old name on `Recreate`/`Recreated`, new on `Starting`/`Started`                                                                                                                                                                                                                                                                                                                                                  |
| C7-06 | `name:` equal to the folder name                          | Captured (act7-19): `Running` lines, nothing recreated                                                                                                                                                                                                                                                                                                                                                                                          |
| C7-07 | `network rm` with endpoints                               | Captured (act7-10): every endpoint listed, then `exit status 1`, exit 1                                                                                                                                                                                                                                                                                                                                                                         |
| C7-08 | `network ls`, `network inspect`                           | Captured (act7-08/09) for `ls` and the `Containers` range. ⚠️ The full inspect JSON on 29.10                                                                                                                                                                                                                                                                                                                                                    |
| C7-09 | `getent`, `nslookup` on a Compose network and on `bridge` | Captured (act7-11…14)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| C7-10 | `exec` of a missing binary                                | Settled by the verifier (no `: unknown`, exit 127)                                                                                                                                                                                                                                                                                                                                                                                              |
| C7-11 | `down` with nothing to remove                             | Captured (act7-20/21): no output, exit 0                                                                                                                                                                                                                                                                                                                                                                                                        |
| C7-12 | `up -d --wait api worker` with dependencies missing       | Captured (act7-16)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| C7-13 | `start` / `restart` of a missing container                | Captured (act7-17/18)                                                                                                                                                                                                                                                                                                                                                                                                                           |
| C7-15 | BusyBox `wget` to a refused port                          | Captured (act7-15)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| C7-17 | `up -d` after adding `networks: default: name:` (D211)    | Rule settled from Compose v5.0.0's source (running containers recreated; an exited one with an unchanged hash started on its old network). Pending capture: the `Network lumen Creating`/`Created` lines (plain and TTY) and the recreation order; `up -d --wait api worker` (which dependencies move); `--wait` with the exited `migrations` failing at about 60 s; nginx's 502 and its error-log line when its resolver no longer finds `api` |
| C7-18 | The old network and a shared name (D211)                  | Pending capture: `network rm` of the old network with only a stopped container configured on it (succeeds); that container's start error afterwards (`failed to set up container networking: network <id> not found`); the "network … exists but was not created for project" warning's layout                                                                                                                                                  |

### Manual entries — Act 7

#### `compose-down-vs-up` — "`down` no es parte de un deploy" _(M7.1)_

> `docker compose down` **frena y borra todos los contenedores del proyecto** y su red. No borra volúmenes (salvo con `-v`), así que los datos quedan; pero mientras tanto no hay nada andando: ni la tienda, ni la base, ni la cola.
>
> Para aplicar un cambio o deployar una versión nueva, **no hace falta**: `docker compose up -d` compara cada servicio con lo que corre y recrea solo lo que cambió. Lo demás sigue andando.
>
> **Cuidado al combinar.** `up -d api worker` crea o recrea solo esos servicios **y los que ellos necesitan** (`depends_on`: la base, redis). Si antes hubo un `down`, lo que nadie necesita (la web, `migrations`) no vuelve. Un `up -d` sin nombres crea todo lo que falte.
>
> **Dos avisos que conviene leer:**
>
> - `Network … Resource is still in use`: Compose no pudo borrar la red porque hay otros contenedores enchufados, que no son de este archivo. Es un warning: el comando termina «bien» (código 0), y un script sigue de largo.
> - `Found orphan containers (…) for this project`: hay contenedores con la etiqueta de este proyecto que este archivo no nombra. A veces es un servicio que borraste; a veces, otro `compose.yaml` que cree ser este proyecto.
>
> Un contenedor que no existe no se reinicia (`docker restart` no lo encuentra) ni lo levanta su política de reinicio: lo crea Compose.

#### `networks-dns` — "Redes y nombres: cómo se encuentran los contenedores" _(M7.2)_

> Compose crea una red para cada proyecto, `<proyecto>_default`, y enchufa ahí a todos sus contenedores. En esa red, Docker tiene un **DNS propio** (en `127.0.0.11`, adentro de cada contenedor) que traduce:
>
> - el **nombre del servicio** (`db`, `recos`), y
> - el **nombre del contenedor** (`lumen-db`)
>
> a la IP del contenedor en ese momento. Por eso la configuración usa nombres: la IP cambia cuando el contenedor se recrea; el nombre, no.
>
> **`localhost` adentro de un contenedor es ese contenedor.** `RECOS_URL=http://localhost:4000` en la API quiere decir «en la API, puerto 4000»: ahí no escucha nadie, y el error es `ECONNREFUSED 127.0.0.1:4000`. En tu notebook, donde todo corre junto, `localhost` anda; en contenedores, no. La dirección correcta es `http://recos:4000`.
>
> **Los puertos publicados son para afuera.** Entre contenedores de la misma red se usa el puerto del contenedor (`4000`), publicado o no. `-p`/`ports:` es para llegar desde el server o desde internet.
>
> **La red `bridge` por defecto** (la de `docker run` sin `--network`) **no resuelve nombres**: ahí `recos` no existe. Con `--network` y el nombre de la red del proyecto (`docker network ls` te lo dice), sí.
>
> **Para probar desde adentro:** `docker exec <contenedor> getent hosts recos` (la IP, o nada), `nslookup recos`, o directamente `curl`/`wget` al nombre. Los dos errores típicos:
>
> | Error                             | Quiere decir                                                  |
> | --------------------------------- | ------------------------------------------------------------- |
> | `ECONNREFUSED 127.0.0.1:<puerto>` | Apuntaste a `localhost`: el contenedor se busca a sí mismo    |
> | `getaddrinfo ENOTFOUND <nombre>`  | El nombre no existe en **esta** red (mal escrito, u otra red) |
>
> `docker network inspect <red>` muestra quiénes están enchufados.

#### `compose-project-name` — "El nombre del proyecto: de dónde sale y qué decide" _(M7.3)_

> Cada `compose.yaml` pertenece a un **proyecto**, y su nombre decide mucho: el nombre de la red (`<proyecto>_default`, salvo que le pongas uno, más abajo), el prefijo de los volúmenes (`<proyecto>_dbdata`), el de los contenedores sin `container_name` (`<proyecto>-<servicio>-1`) y las etiquetas con las que Compose reconoce **sus** contenedores.
>
> Compose elige el nombre así, el primero que encuentre:
>
> 1. `-p <nombre>` en el comando.
> 2. La variable `COMPOSE_PROJECT_NAME`.
> 3. `name:` arriba de todo en el `compose.yaml`.
> 4. El nombre de **la carpeta** donde está el archivo.
>
> El cuarto es el que sorprende: `/srv/lumen/compose.yaml` y `/srv/build/lumen/compose.yaml` son, para Compose, **el mismo proyecto** `lumen`. Comparten la red, cada uno ve los contenedores del otro como «huérfanos», y un `down` de uno intenta borrar la red del otro.
>
> **El arreglo:** un `name:` propio en cada archivo. Así el proyecto no depende de cómo se llame la carpeta.
>
> **La red también se puede nombrar.** La que Compose crea sola se llama `<proyecto>_default`. Con este bloque al final del `compose.yaml`:
>
> ```yaml
> networks:
>   default:
>     name: lumen
> ```
>
> la red por defecto se llama `lumen`, tal cual, y todos los servicios que no digan otra cosa se enchufan ahí. Ojo: un nombre de red fijo **lo comparte cualquier proyecto que declare el mismo**. Si otro `compose.yaml` también nombra una red `lumen`, sus contenedores terminan en la nuestra aunque su proyecto se llame distinto: Compose apenas avisa con un warning. Para compartir una red a propósito existe `external: true`.
>
> **Cambiarle el nombre a la red recrea lo que está corriendo.** En el próximo `up`, Compose crea la red nueva y recrea cada contenedor **que esté corriendo** para pasarlo a ella, la base incluida: conviene hacerlo cuando un corte corto moleste poco. Uno parado, como un job que ya terminó (`migrations`), no lo recrea si nada más cambió: lo vuelve a arrancar en la red vieja, donde ya no ve a los demás. A ese, `docker compose up -d --force-recreate <servicio>`. Un `up` con nombres de servicios pasa solo esos y sus dependencias, y los demás quedan en la red vieja, sin ver a los nuevos. Y la red vieja Compose no la borra: queda hasta que hagas `docker network rm <red>`, que funciona cuando ya no tiene contenedores corriendo enchufados (los parados no la frenan, pero después no pueden arrancar).
>
> **`--remove-orphans`** borra los contenedores del proyecto que el archivo no nombra. Con dos archivos mezclados, eso es borrar los del otro. Antes de usarlo, mirá quiénes son los huérfanos.
>
> **Para ver proyectos:** `docker compose ls` (cada proyecto con sus archivos; si un proyecto tiene dos, algo se mezcló) y las labels de un contenedor (`docker inspect`): `com.docker.compose.project` y `com.docker.compose.project.working_dir`.
>
> **`docker-compose` (con guion)** es la versión 1, escrita en Python y abandonada en 2023. La actual es `docker compose`, un plugin de `docker`. Leen los mismos archivos, pero la v1 nombraba los contenedores con `_` (`lumen_api_1`) y se comporta distinto en detalles como este. Si un server solo tiene la vieja, es una señal de que hace mucho que nadie lo actualiza.

#### Design decisions (Act 7 guidance, Uri's playtest 2026-12-14)

- **D208** _M7.2 and M7.3 pose a concrete doubt, not just a task._ M7.2's line after the question asks whether the name `recos` resolves from inside the API's container and points to `http://recos:4000/health` with `curl` or `wget` (tools the `lumen-api` image has), without the full command; its hints split by stage, so after the question hint 1 restates that doubt and hint 2 gives the commands. M7.3's single message (task and question, as decided on 2026-12-12) adds that Compose writes in each container's labels its project and the folder it was started from, and asks the user to read recos's; hint 1 asks to compare them with `lumen-api`'s. An image inspect (`lumen-recos:dev`) no longer counts as M7.3's evidence: a Compose-built image carries the project and service labels but no folder (⚠️ verify), so it gets a short reaction that sends the user to the container. The challenge's guide text and Lucía's second trigger line now say to check in the store that the recommendations show up, because the challenge ends on that (Caro's question is gated on a product page with recommendations). They say what to check, not how, since the challenge is unguided. _Why:_ Uri's playtest (2026-12-14): "if it explains nothing, at least it should pose a concrete doubt you can google". He could solve M7.2 only because he already knew the trick, and in M7.3 an image inspect enabled the answers without telling him why. On the challenge: "it'd be good if it mentioned it, even briefly".

#### Design decisions (Act 7 challenge, Uri's playtest 2026-12-15)

- **D211** _Prod's network gets a fixed name, `lumen`, and Nico's recall question explains its wrong answers._ (1) In M7.3's world effects Lucía adds, besides `name: lumen`, a top-level `networks: default: name: lumen`, and explains both in two short messages: `name:` names the project (without it Compose uses the folder's name, which M7.3 just showed); the network Compose creates by default is `<proyecto>_default`, which is why it was `lumen_default`; the block gives it a fixed name of our own, every service attaches to it without other changes, and it applies when the containers are recreated. The caveat that comes with it (a fixed network name is shared by any project that declares it) is said where it is earned: Lucía's reply to the correct option of Nico's question, the reply to the "la red `lumen` ya existe" distractor, and `compose-project-name`, which adds that Compose only warns and that `external: true` is the way to share on purpose. (2) **The rule, as Compose v5.0.0 has it** (verified in `mustRecreate`): the network's name is not in the service's hash, and Compose checks networks only on **running** containers. So the challenge's `up` creates `lumen` and recreates every running container of its plan onto it, while an exited container with an unchanged hash is started again on `lumen_default`. In the canonical path that is `lumen-migrations` (created in M7.1 by the plain `up -d` on `7b3e5a0`, untouched by the named rollback): it retries `db` for about 60 s and exits 1. The script states the three M7.1 cases (started on the old network; recreated, if M7.1 created it on `d2f6b18`; created, if M7.1 never did). The fix is a recreation (`up -d --force-recreate migrations`, Act 2's option, or `rm` + `up -d`); `network rm` succeeds while it is only a stopped reference, and afterwards it cannot start until recreated. This is modeled as real (the verifier's option A), not simplified. (3) **What Lucía says:** the challenge opens on the user's next command (or 45 s) after M7.3, with lines 1 and 2 merged. Her warning states facts and a doubt, not the command: every container has to be recreated to move, the database included; one not recreated stays on `lumen_default` and cannot see the moved ones; Compose moves on its own only the running ones; when none is left, remove `lumen_default`. A separate line gives the why of now and not at night (the store already fell, Ventas expects recos today; Act 9's D191 keeps "the database at night" as the norm). She tells Caro in «Tickets»; Caro's store-down and product-page reactions wait 60 s from any `up` that recreates `lumen-db`, and a 502 catalog counts as the store not up. (4) **The deploy must be a plain `up -d`:** the usual `up -d --wait api worker` moves `api`, `worker` and their dependencies but leaves `web` on `lumen_default`, so nginx (which re-resolves `api` through Docker's DNS) answers 502: an emergent trap built on M7.1's lesson, with a reaction that covers everything left behind. Whoever avoids it hears why in a conditional closing line. A second once-only reaction, "prod not fully moved", catches the silent half-finish (the stopped `migrations`, or anything left by `--no-recreate` or a partial `up`), posing the fix as a recall of `--force-recreate`; hint 3 names it. A failed start after the network was removed, `--no-recreate` and `--wait` (which waits on `migrations`) get their own lines; Act 2's "Recreated everything" is suppressed here, since everything is recreated anyway. Nico's own test (`up -d` from his folder after the pull) gets his line and does not count either way; if left up, he removes it at the closing. From the challenge on, Lucía speaks the guards (guard 2 stays Nico's). (5) **`lumen_default` must be removed** as part of the challenge, not just mentioned: Compose leaves it, it still carries project `lumen`'s labels, it is where Nico's stray was plugged, and its removal pays off the earlier `network rm` error and teaches the order. `docker network prune` stays guarded with a line that asks to remove it by name. (6) **Nico's question:** the three wrong replies now say why, in Lucía's voice and with Uri's meaning; the third option names `lumen`; the fourth reply starts "Es cierto que no le habla, pero no por eso"; Nico's correct reply drops "mi `api` ni siquiera está levantada". Its options are offered at once (D156's gate removed: the distractors are misconceptions, and the stray may be gone). (7) **Caro's question** is aligned with D209: options in her words (the service is running / the store finds the recommendations / a customer sees them), technical corrections by Lucía in «Devs». (8) The close's W12 distractor "Borrar `lumen_default`…" becomes "Con la red con nombre fijo ya alcanza"; W12's "Dónde corre" names the network. (9) **Ripples:** Act 7's Map gets a second band; `networks-dns` no longer names `lumen_default`; the end-of-act state has every running prod container recreated at about 10:15 on `lumen`, `migrations` recreated at about 10:17, and no `lumen_default` or `lumen-dev` objects. Act 8's snapshot (`Up 47 hours`; the network line), the Playground after Act 8's idea, and Act 9's `Up 3 days` reasons and PID note follow. Staging keeps `lumen_default`: its file is not touched in the story (separate daemon). Section 7 gains the network naming, the running-only rule, the failed start, the shared-name warning, `--no-recreate` and the empty-network removal. D141 is amended. **Length:** the challenge is 8 to 9 minutes; M7.3's network explanation went from three messages to two and the challenge's opening from five lines to four, keeping Act 7 at 24 to 25 (about 26 on the trap path). _Why:_ Uri's playtest (2026-12-15): the replies to the wrong options did not explain or were confusing, and "`name:` is the project's name and Compose creates the network adding `_default`; someone who doesn't know that won't understand why with `name: lumen` the network is `lumen_default`". Naming the network explicitly makes the network's name visible in the file, and its cost (every running container recreated, a stopped job left on the old network, the old network left behind) is real Compose behavior worth seeing once, with a warning, on a day when the store already fell. Round 2 (technical verification against Compose v5.0.0's source, and the teaching review) corrected the recreation rule and the silent network sharing, and gave every half-finished state an answer.

---

## 11. ACT 8 — "No space left on device" _(post-MVP)_

> **Act objective:** find what filled production's disk, free it without losing anything needed to roll back, and make sure it does not fill again.
> **Afterwards, the user knows:** how to read disk usage from the outside in (`df -h`, `docker system df [-v]`, `du` with `sudo`) and what `docker system df` does not count (container logs); where Docker keeps each thing; that the `json-file` log driver does not rotate by default, how to set `logging` (`max-size`, `max-file`) in Compose or for the whole daemon, and that it applies only to containers created afterwards; why `rm` of an open log frees nothing and `truncate` does; dangling versus unused images and what each prune removes (`image prune`, `-a`, `builder prune`, `system prune`, `volume prune`); and a cleanup that keeps the rollback images.

**Initial state:** the Act 8 snapshot (below). **Transition:** _"El miércoles"_ (Primer Día's intro card). Nothing the user did in Act 7 carries over: the snapshot assumes Act 7's canonical end plus Tuesday's and Wednesday morning's events (D144).
**Assumes** (shown by Primer Día when the user jumps straight to Act 8): _"Este acto asume que ya sabés moverte por `prod-01`, usar `docker ps`, `docker images`, `logs`, `inspect` (con `-f`) y `docker build -t lumen-api:<commit> .` en `/srv/build/lumen/api`; que un cambio en el `compose.yaml` se aplica con `docker compose up -d` y recrea el contenedor; que la API se vuelve atrás con el tag de una imagen anterior, así que esas imágenes tienen que estar, y que la `c5a09f3` nunca anduvo; que desde el lockfile (`npm ci`) una build de cero da lo mismo; que hay volúmenes con nombre y anónimos, y un `volume prune` que borra solo los anónimos; y que el lunes, cuando se recreó redis, su volumen anónimo viejo quedó huérfano, sin contenedor."_ Every Manual entry up to Act 7 is available from the start of Act 8.

#### Act 8 premise (Primer Día's intro card)

_"Miércoles. El build de la v2.2 falla: no queda disco en prod-01. Encontrá qué lo llenó y limpiá sin tirar lo que necesitás para volver atrás."_

#### The Act 8 snapshot (what the simulator shows)

Act 7's canonical end (section 10) holds, with these events (D144):

- **Time.** Act 8 starts on **Wednesday 17 December at 09:30:00**; the clock advances in real time.
- **Tuesday 10:05: the debug level.** To see why some recos calls were slow, Lucía added `LOG_LEVEL: debug` to `api`'s `environment:` in `compose.yaml` (mtime Tuesday 10:04) and ran a plain `docker compose up -d`: only `lumen-api` was recreated (10:05:12), and the exited `lumen-migrations` was started again (a plain `up -d` starts a stopped service; `No pending migrations`, exit 0 at 10:05:14). She found the slow call within the hour and **forgot to remove it**. At debug level the API logs every request, every recos call and every SQL query: **107,000 bytes per second** (about 100 KB/s; D159), written by Docker's `json-file` driver, which by default **never rotates**.
- **Tuesday: sudo.** Infra gave `dev` passwordless `sudo` on prod-01 on Tuesday (Lucía asked for it after Act 7, "para mirar lo que es de root"; D146). `/var/lib/docker` and `/var/lib/docker/containers` are `drwx--x---` root; each container's log is `-rw-r-----` root (captured, act8-05).
- **Wednesday 09:12: the failed build.** Nico pulled the clone to **`3d8f0a6`** `api: cupones por categoría (v2.2)` (Nico, `Wed Dec 17 09:05:51 2025 +0000`; touches `api/src/` only: the category coupons, and the product page's call to recos now carries the visitor's cart, which Act 9 depends on) and ran `docker build -t lumen-api:3d8f0a6 .` in `api/`. It failed in the `npm ci` step: `ERROR: failed to build: failed to solve: … no space left on device` (⚠️ the exact chain on BuildKit with the containerd store, C8-09). Nothing was tagged.
- **The disk at 09:30** (D159: one byte count in state, rendered per tool). prod-01's root filesystem `/dev/vda1` has **20,894,705,664 bytes** (19.46 GiB; no reserved blocks in the model, so used + free = size). At 09:30 it has **327,155,712 bytes free**. `df -h /`:

  ```
  Filesystem      Size  Used Avail Use% Mounted on
  /dev/vda1        20G   20G  312M  99% /
  ```

  It keeps filling at the API log's pace (107,000 B/s): 100 MiB left at about 10:04:40, zero at about 10:20:57 (see "Running out" below). **Breakdown** (state, in bytes; GiB in brackets as `du`/`df` show them):
  - the API's log **9,018,816,000** (8.40 GiB: `8.4G` in `du` and `ls -lh`; 84,288 s since Tuesday 10:05:12), growing;
  - the other containers' logs about 62 MB (worker, web and recos 60,000,000 together; db, redis and migrations the rest);
  - `/var/lib/containerd` 5,510,000,000 (5.13 GiB: image content 3.41 GB, the build cache 2.1 GB, as `docker system df` counts them in decimal);
  - `/var/lib/docker/volumes` 1,310,000,000 (1.22 GiB: `lumen_dbdata` 1.3 GB, redis's two anonymous volumes 2.1 MB each);
  - `/srv/backups` 46 MB; the clone about 180 MB;
  - the system and everything else: the rest (about 4.2 GiB).

  **Rendering.** `df -h`, `du -h`, `ls -lh` use powers of 1024 and GNU's rounding (up, one decimal under 10: `8.4G`, `312M`); `Use%` is used ÷ size, rounded up. Docker (`system df`, `images`, prune totals) uses powers of 1000 with its usual 3–4 significant digits (`9.019GB` would be the log, if Docker counted logs). **Every threshold below is in the same state bytes.**
  **Persistence.** The free space is world state: it is saved with the act, resumed on reload, and advances only while Act 8 is open (closing the tab pauses it; the clock shown resumes where it was).

- **Containers at 09:30:** `lumen-api` `Up 23 hours (healthy)` (Tuesday 10:05:12; `LOG_LEVEL=debug`); `lumen-worker`, `lumen-recos`, `lumen-web`, `lumen-db` and `lumen-redis` `Up 47 hours` (Monday 10:15, Act 7's challenge recreated all of them onto the network `lumen`, D211); `lumen-migrations` `Exited (0) 23 hours ago` on `lumen-api:7b3e5a0` (Tuesday's run).
- **Images at 09:30** (Engine 29's view; `U` for images a container uses):
  - `lumen-api`: `9c1d2e0`, `4f2a91c` (and `latest`, same ID), `c5a09f3`, `d2f6b18`, `7b3e5a0` (`U`), plus **two untagged** images (`docker images -a` and `--filter dangling=true` show them as `<untagged>`): Nico's Friday builds without `-t` (Act 7's snapshot, D165), 412.3 MB together in Docker's count.
  - `lumen-web`: `9c1d2e0`, `4f2a91c` (`U`) (and `latest` on `4f2a91c`).
  - `lumen-recos`: `dev` (unused since Act 7), `7b3e5a0` (`U`).
  - `mysql:8.0` (`U`), `redis:7.2` (`U`).
  - 13 images in `docker system df`'s count (tags on the same ID counted once), 5 in use.
- **Build cache:** about 2.1 GB (every build since November: the v1 layers, A, B, C, recos, the 7b3e5a0 rebuilds, and the failed v2.2's partial steps).
- **Volumes:** `lumen_dbdata`, redis's current anonymous volume (Monday 09:36) and **the orphan** (redis's old one, 17 November, no container: Monday's 4 emails in its `dump.rdb`).
- **Networks** (D211): `bridge`, `host`, `none` and **`lumen`** (prod's, named in `compose.yaml` since Monday; every running prod container attached, and the exited `lumen-migrations` configured on it). No `lumen_default` on prod-01. staging-01 keeps its own `lumen_default` (its file has no `networks:` block).
- **`/etc/docker/daemon.json`:** does not exist (Docker's defaults: `json-file`, no rotation).
- **Charla.** Empty (Caro and Nico do not introduce themselves again, Uri 2026-12-14; Lucía's first line becomes _"¡Buenas! Llegaste justo: no queda disco en prod."_).
- **Manual.** Every entry up to Act 7. **Wiki** (D127): W1–W12, _"Última edición: hace 2 días"_.

**Running out** (D159, D160). The free space falls by 107,000 B/s while the API's log grows unrotated. At **100 MiB free** (104,857,600 bytes; `df -h` shows `100M`; about 35 minutes into the act), Lucía: _"Nos quedan 100 MB 😬 Lo que crece es lo que hay que frenar."_ (once). At **0** before the log is stopped (M8.2's recreation, a truncate, or a stopped API):

- the API's log stops growing (Docker cannot write; the lines are lost);
- **MySQL waits instead of failing**: a write that needs disk (the binlog of every order) blocks, and `docker logs lumen-db` shows `[ERROR] [MY-000035] [Server] Disk is full writing './binlog.000004' (OS errno 28 - No space left on device). Waiting for someone to free space... Retry in 60 secs. Message reprinted in 600 secs` (⚠️ the exact prefix, error code and suffix on 8.0.46, C8-10). Reads keep working;
- **checkouts hang**: the store's _"Comprar"_ spins until the API's query timeout (10 s, chapter data), then Act 2's error message; Caro's "store is down" reaction fires with _"No se puede comprar 😱"_;
- **recovery**: when space is freed, the API's log resumes at once, but MySQL notices only at its next retry: the waiting writes complete **within 60 s** (the engine picks the next multiple of 60 s since the disk filled). Until then, checkouts keep hanging.

A novice reaches M8.2 in about 12 minutes; this is a safety net, not a timer the user is told about.

#### The Map in Act 8

Act 7's Map plus these pieces, each revealed on discovery:

- **The disk meter.** A horizontal bar on prod-01's frame, _"Disco · 20 GB"_, revealed by the first `df` (any form). At first one solid _"usado"_ segment and the free part. Segments by type appear as they are measured: _"imágenes"_, _"caché de build"_, _"volúmenes"_ (from `docker system df`), _"logs"_ (from a `du` or `ls -l` that measured a container's log), _"sistema"_ (implicit). Whatever used space is not yet explained is a hatched segment, _"sin explicar"_: after `system df` it is still about 13 GB (the log plus the system), which is the act's first puzzle made visible. The free part shrinks live while the API is on debug.
- **Log gauges.** Each container box gets a small gauge with its log's size once measured (`du` of its folder, `ls -l` of its `LogPath`); the API's is red and growing. After M8.2 the recreated boxes show a badge _"rota · 10m × 3"_.
- **No configuration cards** (see "Restart and recreation on the Map"): `LOG_LEVEL` and `logging` against the file are the Manual's.
- **The build-cache block.** On the build bench, a block sized by the cache (_"caché de build · 2.1 GB"_), revealed by `docker system df` or a `builder prune`; it shrinks on prune.
- **Rollback pins.** After M8.3 closes, the images that the convention keeps get a pin _"para volver"_ (never before: the Map does not choose for the user).
- **The orphan cylinder** (Act 7's) fades when it is removed.
- **The challenge:** no captions.

#### Act 8 conventions (engine)

Act 7's conventions apply (two hosts, redirections, project of a container), with these additions:

- **`sudo`** (D146): on prod-01, `sudo <command>` runs the supported commands as root without a password prompt: `du`, `ls`, `cat`, `head`, `tail`, `truncate`, `rm` (files only), `sh -c '<one of these>'` (so a glob expands as root), and `sudo docker …` (works; reaction). `sudo -i`, `sudo su`, `sudo bash`: outside the story, `simulador: la shell de root todavía no está disponible: usá sudo <comando>`, exit 1. On staging-01 and the notebook: `dev is not in the sudoers file.  This incident will be reported.` (⚠️ sudo's wording on 24.04, C8-05), exit 1.
- **Freed space** (state condition): prod-01's free bytes (the snapshot's model, D159) above a threshold (stated per mission).
- **Rotation in effect for `<service>`:** its container's `HostConfig.LogConfig` is `json-file` with `max-size` set.
- **The keep set** (D148): `lumen-api:7b3e5a0`, `d2f6b18`, `4f2a91c` (and `latest`); `lumen-web:4f2a91c`, `9c1d2e0` (and `latest`); `lumen-recos:7b3e5a0`; `mysql:8.0`; `redis:7.2`; and from the challenge on, any image built from `3d8f0a6`. Removing an untag-only reference (`docker rmi lumen-api:latest` while `4f2a91c` keeps the ID) is allowed.
- **Prompts** (D148): `docker image prune`, `builder prune`, `volume prune`, `system prune`, `container prune` print Docker's confirmation prompt and read the next line typed in that Terminal (`y`/`Y` confirms; anything else, or Enter, cancels: **nothing more is printed**, exit 0, captured). `-f`/`--force` skips it. The prompts' texts (captured, act8-11…18):
  - `image prune`: `WARNING! This will remove all dangling images.` / `Are you sure you want to continue? [y/N] `; `-a`: `WARNING! This will remove all images without at least one container associated to them.` and the same question line.
  - `system prune`: `WARNING! This will remove:` / `  - all stopped containers` / `  - all networks not used by at least one container` / `  - all dangling images` / `  - unused build cache` / a blank line / `Are you sure you want to continue? [y/N] `. With `-a`, the last two bullets become `  - all images without at least one container associated to them` / `  - all build cache`. With `--volumes`, `  - all anonymous volumes not used by at least one container` comes in as the third bullet.
  - `builder prune`: **one line**, `WARNING! This will remove all dangling build cache. Are you sure you want to continue? [y/N] `; with `-a`, `… all build cache. Are you sure …`.
  - `volume prune`: Act 6's (C6-13).
- **World effects:** Lucía's `compose.yaml` edit (M8.2); the Wiki edits W13–W15 (close).

**Guards** (same mechanics; first match answers):

1. **`docker compose down`.** Act 7's (prod-01 and the monorepo).
2. **`docker compose up` without `-d`.** Act 2's text.
3. **Data and things outside the incident** (an explicit list, D155): stop, kill, pause or rm of `lumen-db`/`lumen-redis` and their Compose forms; `docker network rm`; `docker rmi`/`image rm` of `mysql`/`redis` images and of any image of **the keep set** (_"Esa es de las que guardamos para volver atrás 😉"_); Act 6's volume rule (`volume prune -a` stopped; plain `volume prune` and `volume rm` run). **Not in the list** (they run, honest outputs and errors included): `docker rmi` of `lumen-*` images outside the keep set, from the act's start; `docker image prune`, `builder prune`, `system prune`, `container prune` (guard 6 decides those).
4. **The store.** Act 3's guard 4.
5. **Overwriting a project file.** Act 6's guard 6.
6. **Prunes that take what we keep** (new, D148; for prune commands it is **checked before guard 3**, D155), **at the confirmation**: `docker image prune -a`/`--all`, `docker system prune -a`, `docker system prune` (it removes stopped containers: `lumen-migrations`), `docker container prune`. Without `-f` the real prompt is printed and the guard fires when the user confirms (`y`); cancelling runs as Docker does (nothing removed). With `-f` it fires at once. Lucía: for `-a` forms, _"¡Pará! Eso borra toda imagen que no use un contenedor, y las de volver atrás no las usa nadie… hasta que las necesitás."_; for `system prune`/`container prune` without `-a`, _"¡Pará! Eso también borra los contenedores parados, y `lumen-migrations` está parado a propósito."_ `docker system prune --volumes` adds the volume rule.
7. **Docker's internals by hand** (new): `sudo rm` of anything under `/var/lib/docker` or `/var/lib/containerd` other than a container's `-json.log` file (folders, `-r`, volumes' `_data`, layers). Lucía: _"¡No! Adentro de `/var/lib/docker` no se borra a mano: Docker no se entera y queda todo roto. Se limpia con comandos de Docker."_ Also `sudo systemctl restart docker` (or `stop`, `service docker restart`): _"Reiniciar Docker reinicia todo prod. Hoy no."_

**Act-wide reactions**

- **Permission denied:** a non-`sudo` `du`, `ls` or `cat` under `/var/lib/docker` (`du: cannot read directory '/var/lib/docker': Permission denied` plus `4.0K	/var/lib/docker`, exit 1; `ls: cannot open directory '/var/lib/docker': Permission denied`, exit 2; ⚠️ C8-05). (also with a relative path: `du -h` from `/` prints `'./var/lib/docker'`; D212) Lucía: _"Ahí está la pista: `/var/lib/docker` es de root, así que `du` no pudo entrar y lo contó como si estuviera vacío. Lo que no estás viendo está ahí adentro. Para eso tenés `sudo` desde ayer."_ Once per act.
- **The glob before `sudo`:** `sudo du … /var/lib/docker/containers/*/…` (or `ls`): the user's shell cannot read the folder, so the glob is not expanded and `du` gets it literally: `du: cannot access '/var/lib/docker/containers/*/*-json.log': No such file or directory`, exit 1 (bash's rule: an unmatched glob stays as typed). Lucía: _"El `*` lo expande tu shell antes del `sudo`, y tu usuario no puede leer esa carpeta: a `du` le llegó el asterisco tal cual. Que lo expanda root: `sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log'`, o `sudo du -h -d 1 /var/lib/docker/containers`."_ Once per act.
- **`sudo docker`:** works. Lucía: _"No hace falta `sudo` para Docker: estás en el grupo `docker` 🙂"_ Once per act.
- **`daemon.json`:** `cat /etc/docker/daemon.json` → `cat: /etc/docker/daemon.json: No such file or directory`, exit 1. No line (M8.2's question is about it).
- Act 7's act-wide reactions (`docker-compose`, the store, exported `API_TAG`), Act 6's (literal password, editing a file, Docker on the notebook).

### M8.1 — "¿Qué llenó el disco?"

- **Type:** diagnose + answer.
- **Trigger:** Act 8's start: Nico's failed build.
- **Goal:** find what is using prod-01's disk, by measuring.
- **Guide text** (Primer Día, Misión tab): _"Encontrá qué está ocupando el disco de prod-01."_
- **New concepts:** `df -h`; `docker system df` (images, containers, volumes, build cache) and that it does not count logs; where Docker keeps things (`/var/lib/docker/containers/<id>/<id>-json.log`, volumes, `/var/lib/containerd`); `sudo du`; `.LogPath`.
- **Expected path:** `df -h` (99%) → `docker system df` (about 6.8 GB) → the gap → `sudo du -xh -d 1 /var/lib/docker` (`containers` 8.5G; without `-x`, also valid, the rootfs mounts inflate the total) → `sudo du -h -d 1 /var/lib/docker/containers` (one folder 8.4G) → `docker ps --no-trunc` or `docker inspect -f '{{.Id}}' lumen-api` to match it (or the other way: `docker inspect -f '{{.LogPath}}' lumen-api` → `sudo ls -lh <that path>`) → question.
- **Alternative paths:** `df -h /var/lib/docker`; `docker system df -v`; `sudo du -sh /var/lib/docker/*` (glob inside `sudo`'s argument still expanded by the user's shell: the glob reaction); `sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log'`; `sudo ls -lh $(docker inspect -f '{{.LogPath}}' lumen-api)`; `docker logs lumen-api --tail 5` (the debug lines: a clue, not a measure).
- **Validation:** the question answered.
- **Map:** the disk meter, its segments and the hatched _"sin explicar"_; the log gauges.
- **Manual:** `disk-usage`.

**Executable detail**

- **Chat:**
  1. Nico: _"Quise buildear la v2.2 y me tira «no space left on device» 😵 ¿Se llenó el server?"_ followed by a quoted block with the error's last line.
  2. Lucía: _"Uh. Mirá qué está ocupando el disco de prod-01. Medí antes de borrar nada: borrar a ciegas es como reiniciar a ciegas."_
  3. Lucía: _"Ah, y Infra te dio `sudo` en prod-01: lo que es de Docker adentro del disco es de root."_
- **Terminal outputs (prod-01):**
  - `df -h`: the root filesystem line above (from the byte model), plus what an Ubuntu 24.04 cloud VM running Docker lists (⚠️ the exact set and order, C8-01): `tmpfs` lines (`/run`, `/dev/shm`, `/run/lock`, `/run/user/1000`), `/dev/vda16` (`/boot`, about 881M) and `/dev/vda15` (`/boot/efi`, 105M), **one `overlay` line per running container** (Size/Used/Avail the same as `/`, mounted on `/var/lib/docker/rootfs/overlayfs/<64-hex>`) and one `shm` line per running container (`64M 0 64M 0%`, on `/var/lib/docker/containers/<64-hex>/mounts/shm`). `df -h /` or `df -h /var/lib/docker` → the header and the `/dev/vda1` line only.
  - `docker system df` (C8-02 captured: columns and formats; the numbers are the world's, decimal):

    ```
    TYPE            TOTAL     ACTIVE    SIZE      RECLAIMABLE
    Images          13        5         3.41GB    1.32GB (38%)
    Containers      7         6         1.43MB    0B (0%)
    Local Volumes   3         2         1.31GB    2.1MB (0%)
    Build Cache     61        0         2.1GB     2.1GB
    ```

    About 6.8 GB. The `Build Cache` row has no percentage. The containers row counts each container's writable layer, **not its log**.

  - `docker system df -v` (C8-03 captured format): `Images space usage:`, a blank line, `REPOSITORY TAG IMAGE ID CREATED SIZE SHARED SIZE UNIQUE SIZE CONTAINERS` rows (untagged images as `<none>` `<none>`, ⚠️ not captured), a blank line; `Containers space usage:` with `CONTAINER ID IMAGE COMMAND LOCAL VOLUMES SIZE CREATED STATUS NAMES`; `Local Volumes space usage:` with `VOLUME NAME LINKS SIZE` (the orphan at `0` links); `Build cache usage: 2.1GB` and a `CACHE ID CACHE TYPE SIZE CREATED LAST USED USAGE SHARED` table (abbreviated in the simulator to the ten largest rows and `…`).
  - `sudo du -xh -d 1 /var/lib/docker` (sizes from the byte model; ⚠️ which subfolders Engine 29 with containerd has, C8-04):

    ```
    8.5G	/var/lib/docker/containers
    1.3G	/var/lib/docker/volumes
    4.0K	/var/lib/docker/swarm
    …
    9.8G	/var/lib/docker
    ```

    Without `-x`, `du` also descends into the running containers' mounted root filesystems under `/var/lib/docker/rootfs` and counts their files again (each container's image content, about 3.1G together), so the total reads about 13G; the hints use `-x` (stay on one filesystem) and the Manual explains why.

  - `sudo du -h -d 1 /var/lib/docker/containers`: one line per container folder (64-hex), one of them `8.4G` (the API's), the others `20K`–`25M`, and the total `8.5G`. `sudo du -h /var/lib/docker/containers/<id>/<id>-json.log` → `8.4G` and the path.
  - `docker inspect -f '{{.LogPath}}' lumen-api` → `/var/lib/docker/containers/<64-hex>/<64-hex>-json.log` (the API container's ID twice). `sudo ls -lh <path>` → `-rw-r----- 1 root root 8.4G Dec 17 09:31 <path>` (mode captured, act8-04/05).
  - `docker inspect -f '{{json .HostConfig.LogConfig}}' lumen-api` → `{"Type":"json-file","Config":{}}` (captured, act8-04).
  - `docker logs lumen-api --tail 5`: `DEBUG [RecosClient] GET http://recos:4000/recs?product=1042 200 3ms`, `DEBUG [Database] SELECT … 2ms`, `LOG [HTTP] GET /products/1042 200 9ms`… (NestJS's colors; the debug lines in magenta).
- **Question** (Lucía) _"¿Qué llenó el disco?"_ — options offered once the user saw the size of the API's log or of the API container's folder (a `du` or `ls -l` line for it on screen).
- **Disabled text:** _"Vas a poder responder cuando sepas qué está ocupando el disco."_ (D212: it named a command the user had not met.)

  | Option                                                            | Lucía's reply                                                                                                                                                                                                                                                                        |
  | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | Las imágenes viejas: hay trece                                    | _"Son 3.4 GB, y algo vamos a limpiar. Pero el disco está lleno: falta lo más grande."_                                                                                                                                                                                               |
  | La caché de build                                                 | _"2.1 GB. No alcanza para llenar 20."_                                                                                                                                                                                                                                               |
  | **El log de `lumen-api`: Docker lo guarda entero, sin límite** ✅ | _"8.4 GB de log 😱 Y fui yo: el martes le puse `LOG_LEVEL: debug` a la API para ver lo de recos, y me olvidé de sacarlo. Escribe todo, todo el tiempo. Y Docker, por defecto, guarda los logs de cada contenedor en un archivo que no rota nunca. `docker system df` ni lo cuenta."_ |
  | La base de datos                                                  | _"El volumen pesa 1.3 GB, como siempre. Mirá lo que `docker system df` no cuenta."_                                                                                                                                                                                                  |

- **After the question:** Nico: _"Uf, menos mal que no era mi build 😅"_ → M8.2.
- **Hints:**
  1. _"Mirá de afuera hacia adentro: cuánto ocupa el disco, cuánto dice Docker que usa, y dónde está la diferencia."_
  2. _"`df -h /` y `docker system df`. Lo que falta, medilo con `sudo du -xh -d 1 /var/lib/docker` (la `x` es para que no se meta en los discos de los contenedores) y bajá de a una carpeta. Para saber qué carpeta es de qué contenedor: `docker inspect -f '{{.LogPath}}' lumen-api`."_
  3. _"El disco está casi lleno y `docker system df` explica unos 7 GB. Lo grande está en `/var/lib/docker/containers`: 8.4 GB en la carpeta de `lumen-api`, casi todo su archivo `-json.log`. Docker guarda ahí lo que imprime cada contenedor, sin límite, y `system df` no lo cuenta. Respuesta: «El log de `lumen-api`: Docker lo guarda entero, sin límite»."_
- **Reactions:** **The gap** (D212): once the user saw, in this mission on prod-01, `df` with the root filesystem at 90% or more and `docker system df`, and before the API's log was measured. Lucía: _"Ojo con eso: Docker dice que usa unos pocos GB, y el disco de 20 está lleno. ¿Qué ocupa el resto? `du` te dice cuánto pesa cada carpeta. Yo empezaría por donde Docker guarda todo: `/var/lib/docker`."_ Once. **Deleted the log early** (`sudo rm` of the API's `-json.log` before the question): the M8.2 reaction fires here. **Truncated early:** M8.2's truncate reaction. Act-wide (permission denied, the glob, `sudo docker`); guards 3, 6, 7.
- **Manual:** `disk-usage` — _"¿Quién se comió el disco?"_

### M8.2 — "Que no vuelva a pasar"

- **Type:** intervene + answer.
- **Trigger:** M8.1's question; Lucía edits `compose.yaml`.
- **Goal:** the log stops growing, the space comes back, and the rotation is in place for the app's services.
- **Guide text** (Primer Día, Misión tab): _"Aplicá el cambio de Lucía y fijate cuánto lugar volvió."_
- **New concepts:** `logging:` in Compose (`json-file` with `max-size`/`max-file`), introduced by Lucía before the command; the log configuration is fixed when a container is created (recall of Act 2's "recreate, not restart"); `daemon.json` for every new container; `rm` of an open file frees nothing, `truncate` does.
- **Expected path:** `docker compose up -d` (recreates `api`, `worker`, `web`, `recos`) → `df -h` (55%) → question.
- **Alternative paths:** `docker compose up -d api worker web recos`; `docker compose config` first (shows the `logging` blocks); `sudo truncate -s 0 <LogPath>` before applying (an emergency step, accepted, reaction); `docker inspect -f '{{json .HostConfig.LogConfig}}' lumen-api` after.
- **Trap (emerges, not forced):** _deleting the log_. `sudo rm` of the API's `-json.log` succeeds, and `df` does not move: dockerd still holds the file open and keeps writing to it; the space is freed only when Docker closes it (the container stops, or is removed or recreated). A user who goes for `rm` lives it (reaction); one who does not meets it in the `log-rotation` entry and W14's distractor.
- **Validation:** _rotation in effect_ for `api`, `worker`, `web` and `recos`; the API no longer on `LOG_LEVEL=debug`; free space above 5 GiB (5,368,709,120 bytes in state), seen by the user (a `df` or `system df` after the recreation); the question answered.
- **Map:** the boxes recreated (store blip about 4 s); the API's gauge dropping to zero and the rotation badges; the disk meter's logs segment vanishing.
- **Manual:** `log-rotation`.

**Executable detail**

- **Chat:**
  1. Lucía: _"Lo primero es que deje de crecer. Ya saqué el debug del `compose.yaml`, y les puse límite a los logs: a la API, al worker, a la web y a recos."_ (world effect: `compose.yaml` edited, mtime)
  2. Lucía: _"Es un bloque `logging` en cada servicio: Docker corta el archivo a los 10 MB y guarda tres. Nunca más de 30 MB por contenedor. La base y redis escriben poquito: hoy no los toco."_
  3. Lucía: _"Aplicalo."_
- **The edit** (each of `api`, `worker`, `web`, `recos`; `LOG_LEVEL: debug` removed from `api`):

  ```yaml
  logging:
    driver: json-file
    options:
      max-size: '10m'
      max-file: '3'
  ```

- **Terminal outputs (prod-01):**
  - `docker compose up -d` (plain; the recreation lines as act8-06, `Recreate`/`Recreated`/`Starting`/`Started` per container): `Container lumen-db Running`, `Container lumen-redis Running`, `Container lumen-recos Recreate`, `Container lumen-api Recreate`, `Container lumen-worker Recreate`, `Container lumen-web Recreate`, then `Recreated`, `Starting`, `Started` for the four; `lumen-migrations` is not recreated (its configuration did not change) but, being stopped, is **started**: `Container lumen-migrations Starting` / `Container lumen-migrations Started` (it runs `No pending migrations` and exits 0 again) (⚠️ the interleaving order on v5.8.1); exit 0. About 5 s. Recreating `lumen-api` removes the old container **and its log folder**: the log's 9.1 GB (by then) and the other three's logs are freed at once.
  - `df -h /` after (canonical, recreation at about 09:44): `/dev/vda1        20G   11G  8.8G  55% /` (from the byte model: used 11,488,733,952 bytes).
  - `docker inspect -f '{{json .HostConfig.LogConfig}}' lumen-api` → `{"Type":"json-file","Config":{"max-file":"3","max-size":"10m"}}` (captured, act8-07).
  - **The trap**, `sudo rm <LogPath>`: no output, exit 0; `df -h` unchanged (and still falling); `sudo ls -lh <LogPath>` → `ls: cannot access '<LogPath>': No such file or directory`, exit 2; `docker logs lumen-api` → `error from daemon in stream: Error grabbing logs: open <LogPath>: no such file or directory` and a blank line, exit 1 (captured, act8-09). The space comes back when the container stops or is recreated.
  - **Truncate**, `sudo truncate -s 0 <LogPath>`: no output, exit 0; `df -h` shows the log's bytes free at once; the file starts growing again from zero (`ls -lh` a second later: a few hundred K) and `docker logs lumen-api` keeps working (captured, act8-08).
- **Log reactions** (once each):
  - **`rm`:** the API's log file was removed and the container not yet recreated, after the user ran a `df`. Lucía: _"Lo borraste, pero `df` ni se movió: Docker todavía lo tiene abierto y sigue escribiendo ahí. Para Linux el archivo existe hasta que lo suelten. Se libera cuando el contenedor se para o se recrea; de emergencia, se vacía en vez de borrarlo. Igual, lo de fondo es el `up -d`."_
  - **`truncate`** (before the recreation): _"Eso sirve de emergencia: liberaste ya. Pero sigue escribiendo a 100 KB por segundo: falta que tome el cambio."_
  - **`restart`** (`docker restart lumen-api` or `compose restart api` after the edit): the container keeps its configuration. Lucía: _"Reiniciar no le cambia la configuración, ¿te acordás de la key de pagos, la semana pasada? Ni la de logs ni el `LOG_LEVEL`."_
- **Question** (Lucía) _"Si mañana ponemos la rotación para todos en la configuración de Docker (`/etc/docker/daemon.json`), ¿qué pasa con los contenedores que ya están corriendo?"_ — options offered after the validation's state part (rotation in effect for the four, free space seen).
- **Disabled text:** _"Vas a poder responder cuando el cambio esté aplicado y hayas visto cuánto lugar volvió."_

  | Option                                       | Lucía's reply                                                                                                                                                                                                                                                                 |
  | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Rotan desde que se reinicia Docker           | _"Docker lee `daemon.json` al arrancar, sí, pero eso solo cambia el valor por defecto de los contenedores nuevos. Los que ya existen tienen la suya guardada."_                                                                                                               |
  | **Siguen sin rotar hasta que se recreen** ✅ | _"Eso: la configuración de logs se fija al crear el contenedor, como las variables y la memoria. Por eso hoy hizo falta el `up -d`, y de paso, al borrar el contenedor viejo, se fue su log de 8 GB. La base y redis siguen sin límite hasta la próxima vez que se recreen."_ |
  | Rotan después de un `docker restart`         | _"`restart` reinicia el mismo contenedor, con su configuración de siempre."_                                                                                                                                                                                                  |
  | Se les borran los logs viejos                | _"Nadie toca los logs viejos: los de los contenedores que ya existen siguen creciendo igual."_                                                                                                                                                                                |

- **Closing:** Lucía: _"Listo: 8 GB de vuelta, y no vuelve a pasar. Nico, ya podés… esperá, primero ordenemos un poco más."_ → M8.3.
- **Hints:**
  1. _"El cambio de Lucía está en el `compose.yaml`. ¿Con qué se aplica un cambio del archivo, y qué le pasa al contenedor viejo (y a su log)?"_
  2. _"Desde `/srv/lumen`: `docker compose up -d`. Después, `df -h`."_
  3. _"`docker compose up -d` recrea la API, el worker, la web y recos con el bloque `logging`: al borrar el contenedor viejo de la API se va su log de 8.4 GB, y los nuevos rotan a los 10 MB. La configuración de logs, como las variables, se fija al crear el contenedor: con `daemon.json` pasa lo mismo, los que ya existen no cambian hasta recrearlos. Respuesta: «Siguen sin rotar hasta que se recreen»."_
- **Reactions:** act-wide; guards 6 and 7.
- **Manual:** `log-rotation` — _"Logs que no llenan el disco"_.

### M8.3 — "Lugar, pero no a cualquier precio"

- **Type:** intervene + answer.
- **Trigger:** M8.2's closing.
- **Goal:** remove the images and build cache nobody needs, keeping the three latest good versions of each image for rollback.
- **Guide text** (Primer Día, Misión tab): _"Limpiá imágenes y caché, sin perder las tres versiones para volver atrás."_
- **New concepts:** dangling versus unused images; `docker image prune` (dangling) versus `-a` (unused, rollback images included); `docker rmi` of explicit tags; `docker builder prune [-a]`; `system prune`; the keep-N convention.
- **Expected path:** `docker images` (the `U` column) → `docker images -a` or `--filter dangling=true` → `docker image prune` (`y`) → `docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev` → `docker builder prune -a` (`y`) → `docker system df` → question.
- **Alternative paths:** `docker rmi` by ID for the untagged ones; `rmi` one by one; `docker builder prune` without `-a` (frees only the dangling cache, about 0.4 GB: accepted, the closing line mentions `-a`); `docker image prune -a` or `system prune -a` **tried** and stopped at the confirmation (guard 6; that is a valid way to meet the question's lesson).
- **Validation:** no untagged `lumen-*` images; `lumen-api:9c1d2e0`, `lumen-api:c5a09f3` and `lumen-recos:dev` removed; the keep set intact (guaranteed by guards 3 and 6); a `builder prune` confirmed **at any point since the act's start** (D155: a user who pruned the cache during M8.1 to make room is not asked to do it again); a `docker images` or `system df` seen after the last removal; the question answered. Removals done before M8.3's trigger count.
- **Map:** image nodes fading as removed; the build-cache block shrinking; the disk meter's segments; the rollback pins at the closing.
- **Manual:** `safe-cleanup`.

**Executable detail**

- **Chat:**
  1. Lucía: _"Ya que estamos: 3.4 GB de imágenes y 2 GB de caché. Ordenemos con criterio, que mañana sale la v2.2."_
  2. Lucía: _"La regla que quiero de acá en más: de cada imagen guardamos la que corre y las dos versiones anteriores que anduvieron, con su commit en el tag. Lo de prueba, como `lumen-recos:dev`, se va. Vos decidí cuáles."_ (D154: the rule is by version, so `lumen-recos:dev`, a test tag with no commit, is out by definition, and `lumen-recos` keeps only `7b3e5a0` because it has no earlier versions.)
  3. Nico: _"¿No es más fácil un `docker system prune -a`? Lo vi en Stack Overflow 😅"_
  4. Lucía: _"Fijate qué te pregunta antes de decirle que sí 😉"_
- **Terminal outputs (prod-01):**
  - `docker images` (act4-05's view): the tags above with `U` on `lumen-api:7b3e5a0`, `lumen-web:4f2a91c`, `lumen-recos:7b3e5a0`, `mysql:8.0`, `redis:7.2`; `docker images -a` adds two `<untagged>` `lumen-api` rows (act4-07's format).
  - `docker image prune`: the prompt (conventions); on `y` (captured format, act8-23): `Deleted Images:`, then per untagged image an `untagged: sha256:<64-hex>` line and its `deleted: sha256:<64-hex>` lines (the image and its manifest), a blank line, `Total reclaimed space: 412.3MB`. With nothing dangling: only `Total reclaimed space: 0B` (act8-12).
  - `docker image prune -a`: its prompt; on `y`, guard 6 (nothing removed). `docker system prune` and `-a`/`--volumes`: the conventions' prompts (captured, C8-12); on `y`, guard 6.
  - `docker rmi lumen-api:9c1d2e0 lumen-api:c5a09f3 lumen-recos:dev`: per image `Untagged: …` and `Deleted: sha256:…` (act4-20). `docker rmi lumen-api:4f2a91c`: guard 3. `docker rmi lumen-api:7b3e5a0`: guard 3 (keep set). An image in use outside the keep set does not exist in Act 8; Docker's in-use error, for the Playground: `Error response from daemon: conflict: unable to delete <ref> (must be forced) - container <12-hex> is using its referenced image <12-hex>`, exit 1 (captured, act8-21).
  - `docker builder prune -a`: its one-line prompt; on `y` (captured, act8-19): a tab-separated `ID	RECLAIMABLE	SIZE	LAST ACCESSED` table (one row per cache record, `true` in RECLAIMABLE, some IDs ending in `*`; abbreviated in the simulator to the ten largest rows and `…`), then `Total:	2.1GB`. Without `-a`: the dangling-cache prompt and `Total:	421MB`.
  - `docker system df` after: Images about 2.75 GB, Build Cache `0` / `0B`. `df -h /` after M8.3's canonical cleanup (2.76 GB freed): `20G  8.2G   12G  42% /`.
- **Question** (Lucía) _"Nico proponía `system prune -a`. ¿Por qué se hubiera llevado `d2f6b18`?"_ — options offered once the user saw a `docker images` listing in this mission (the `U` column) **and** the validation's cleanup holds, or right after guard 6 fired.
- **Disabled text:** _"Vas a poder responder cuando hayas mirado qué imágenes usa algún contenedor."_

  | Option                                 | Lucía's reply                                                                                                                                            |
  | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Porque es más vieja que la que corre   | _"`prune -a` no mira fechas (salvo que le pongas `--filter until=…`): mira si algún contenedor la usa."_                                                 |
  | No se la llevaba: tiene un tag         | _"Esa es la diferencia con `image prune` solo: sin `-a` borra las que no tienen nombre. Con `-a`, todas las que no usa nadie, con tag o sin tag."_       |
  | **Porque ningún contenedor la usa** ✅ | _"Eso. Una imagen para volver atrás, por definición, no la usa nadie… hasta que la necesitás. `prune -a` no distingue una vieja inútil de tu rollback."_ |
  | Porque no es `latest`                  | _"A `prune` no le importan los tags. Le importa si algún contenedor la usa."_                                                                            |

- **Closing:** Lucía: _"Impecable 👌 Tres versiones de cada una, cero basura."_ If the cache was pruned without `-a`: _"(La caché la podés borrar entera: desde el lockfile, construir de cero da lo mismo, solo tarda más.)"_ (Map: the rollback pins.)
- **Hints:**
  1. _"Antes de borrar, separá: lo que no tiene nombre, lo que corre, lo que guardamos para volver, y lo demás. ¿Cuáles son las dos versiones anteriores de la API que anduvieron?"_
  2. _"El orden de las versiones lo da `git log --oneline` en `/srv/build/lumen`: cada tag es un commit. `docker images` (y `-a`) muestra qué hay. Las sin nombre: `docker image prune`. Las que no guardamos, por nombre: `docker rmi`. La caché: `docker builder prune -a`."_
  3. _"Se guardan `7b3e5a0` (corre), `d2f6b18` y `4f2a91c` de la API (la `c5a09f3` nunca anduvo), las dos de la web y `lumen-recos:7b3e5a0`. Se van las dos sin nombre (`docker image prune`), `lumen-api:9c1d2e0`, `lumen-api:c5a09f3` y `lumen-recos:dev` (`docker rmi`), y la caché (`docker builder prune -a`: con el lockfile, reconstruir da lo mismo). `system prune -a` borraría toda imagen sin contenedor, incluidas las de volver. Respuesta: «Porque ningún contenedor la usa»."_
- **Reactions:** **removed the cache, then worried:** none needed. **`docker rmi lumen-web:9c1d2e0`:** guard 3 (it is one of the web's two versions). **Removed `lumen-api:latest`:** `Untagged: lumen-api:latest` only; Lucía: _"Ese era solo un tag de más: la `4f2a91c` sigue."_ Once. Guards 3 and 6; act-wide ones.
- **Manual:** `safe-cleanup` — _"Limpiar sin perder el rollback"_.

### Act 8 challenge — "La v2.2" _(unguided)_

- **Type:** challenge.
- **Trigger:** M8.3's closing; Nico needs his image.
- **Goal:** build the v2.2's image now that there is room, remove the last orphan, and know which versions the API can roll back to.
- **Guide text** (Primer Día, Misión tab): _"Que Nico tenga su imagen, que no quede nada huérfano, y que sepas a qué podés volver."_
- **Validation:** an image _built from `3d8f0a6`_ tagged `lumen-api:3d8f0a6`; the orphan volume removed (redis's current volume and `lumen_dbdata` intact: guards); the question answered.
- **Map:** as in the act, **no captions**.

**Executable detail**

- **Chat:**
  1. Nico: _"Cuando haya lugar, necesito la imagen de la v2.2 para el deploy de mañana 🙏"_
  2. Lucía: _"Construila vos, con su commit. Y fijate si quedó algo que no sea de nadie, como lo del lunes."_
- **Terminal outputs:**
  - The build in `/srv/build/lumen/api` (`HEAD` at `3d8f0a6`, C's Dockerfile): after `builder prune -a`, nothing is cached: every step runs, about **45 s** (the base's metadata, `npm ci` about 18 s, `npm run build` about 9 s, the final stage). In plain mode the `npm ci` step prints npm's summary line, `added 214 packages, and audited 215 packages in 17s` (⚠️ never captured: B8 gap 9, C8-14). Without the cache prune, the usual partial cache (about 12 s).
  - `docker volume ls`: `lumen_dbdata` and two 64-hex volumes. `docker volume ls -f dangling=true` → only the orphan. `docker volume inspect <orphan>` → `CreatedAt` `2025-11-17T…Z`, `Labels` `{"com.docker.volume.anonymous": ""}` (Engine 23+ marks anonymous volumes so `prune` can tell them apart; captured in Act 6, act6-05).
  - `docker volume prune` → the prompt (C6-13); on `y`: `Deleted Volumes:`, the orphan's 64-hex, a blank line, `Total reclaimed space: 2.1MB`. `docker volume rm <orphan>` → its name.
- **Question** (Lucía) _"Si mañana la v2.2 falla, ¿a qué versiones de la API podemos volver sin construir nada?"_ — options offered once the user ran `docker images` (any form listing `lumen-api`) after the build. The correct option's text is computed from the `lumen-api` commit tags present other than `3d8f0a6` and `c5a09f3` (canonically `7b3e5a0`, `d2f6b18` y `4f2a91c`).

  | Option                                                     | Lucía's reply when wrong                                                                                                                                                               |
  | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **`7b3e5a0`, `d2f6b18` y `4f2a91c`: las que guardamos** ✅ | —                                                                                                                                                                                      |
  | A cualquiera: se reconstruyen en un minuto                 | _"Las nuevas, casi. Pero la `4f2a91c` no usaba el lockfile: reconstruida hoy traería la 2.4.0 de `dbpool-lite`, la que nos rompió todo el jueves. Y en un incidente, el minuto pesa."_ |
  | Solo a `7b3e5a0`: es la única que usa un contenedor        | _"Esa es la que corre hoy. Las otras están justamente para eso, aunque no las use nadie."_                                                                                             |
  | A ninguna: el `builder prune` borró todo                   | _"Borró la caché de build, no las imágenes."_                                                                                                                                          |

  On the correct answer: _"Eso 👌"_ Conceptual hint: _"Volver sin construir es usar una imagen que ya está en el server."_

- **Hints** (task-level, D163):
  1. _"Tres cosas: la imagen de la v2.2 con su nombre de siempre, algo que quedó sin dueño desde el lunes, y saber a qué versiones de la API se puede volver."_
  2. _"La imagen se construye en `/srv/build/lumen/api`, con el commit de `HEAD` en el tag. Lo del lunes: cuando se recreó redis, algo suyo quedó sin contenedor; `docker volume ls`, y acordate qué `prune` borra solo lo anónimo. Las versiones: `docker images`."_
  3. _"`docker build -t lumen-api:$(git rev-parse --short HEAD) .` en `/srv/build/lumen/api`. `docker volume prune` borra el volumen huérfano de redis (solo los anónimos sin contenedor). Y `docker images lumen-api`: se puede volver a las que guardamos."_
- **Reactions** (short, no commands): **built without a tag:** _"¿Y su nombre? 😉"_ Once. **Built with `latest`:** Act 4's `latest` reaction, short form: _"`latest` se volvió a mover 😉"_ Once. **`volume prune -a`:** guard 3 (Act 6's line). **Volume inspected, not removed** (20 s after an inspect of the orphan): none. Act-wide ones.
- **Closing:** Nico: _"¡Gracias! Mañana la deployamos 🚀"_

**End-of-act state** (canonical, for the Playground): `compose.yaml` with `logging` on `api`, `worker`, `web`, `recos` and no `LOG_LEVEL`; those four recreated Wednesday ~09:44; `lumen-db`, `lumen-redis` from Monday; `lumen-migrations` `Exited (0)` on `7b3e5a0`; images: the keep set plus `lumen-api:3d8f0a6`; no untagged images; build cache only the v2.2 build's (about 0.4 GB); volumes `lumen_dbdata` and redis's current one; `df -h /` about 45% (from the byte model: M8.3's 42% plus the v2.2's image and cache); `/srv/backups` with Friday's dump; staging-01 as Act 6 left it. Wiki W1–W15.

**Act close: the Wiki update**

Same mechanics as Acts 3, 5 and 6 (D151's row placement). **Guide text:** _"Ayudala a Lucía a sumar a la wiki lo que aprendiste hoy."_

- **Chat:**
  1. _"Última wiki de la semana, prometido 😄 La regla de las tres versiones la escribo yo."_ (W13 applied.)
  2. _"Lo del disco y los logs, vos."_
- **W13** (Lucía) — Wiki change in "Convenciones", a new bullet after the version line: `- **Imágenes guardadas:** de cada imagen, la que corre y las dos versiones anteriores que anduvieron, con su commit en el tag (para volver atrás). Lo de prueba (como \`lumen-recos:dev\`) y las demás se borran con \`docker rmi\`. Nunca \`image prune -a\` ni \`system prune -a\`: se llevan las de volver.`
- **W14** _"En el runbook: el disco se llena. ¿Qué anotamos?"_

  | Option                                                                    | Lucía's reply                                          |
  | ------------------------------------------------------------------------- | ------------------------------------------------------ |
  | `docker system prune -a` y listo                                          | _"Y chau versiones para volver atrás."_                |
  | **Medir (`df`, `docker system df` y los logs) y limpiar con criterio** ✅ | _"Eso. Medir primero, como con todo."_                 |
  | Borrar los `-json.log` con `rm`                                           | _"No libera nada mientras Docker los tenga abiertos."_ |

  Wiki change: a new runbook row: `| Disco lleno | Medí: \`df -h\`, \`docker system df\` y los logs (\`sudo du -h -d 1 /var/lib/docker/containers\`: \`system df\` no los cuenta). Logs: \`logging\` en el \`compose.yaml\` y \`docker compose up -d\`; de emergencia, \`sudo truncate -s 0\` del log, nunca \`rm\`. Si la base se quedó esperando disco, tarda hasta un minuto en darse cuenta de que volvió. Imágenes: \`docker image prune\` y \`docker rmi\` de las que no guardamos. Caché: \`docker builder prune -a\`. |`

- **W15** _"¿Y qué lleva todo servicio nuevo, para que no nos pase de nuevo?"_

  | Option                                                 | Lucía's reply                                                      |
  | ------------------------------------------------------ | ------------------------------------------------------------------ |
  | Nada: Docker rota los logs solo                        | _"Eso creía yo 🙈"_                                                |
  | `LOG_LEVEL: debug`, para tener todo                    | _"😅 Ya vimos cómo termina."_                                      |
  | **Un bloque `logging` con `max-size` y `max-file`** ✅ | _"Eso. Y la base y redis lo toman la próxima vez que se recreen."_ |

  Wiki change in "Convenciones", a new last bullet: `- **Logs:** todo servicio lleva \`logging\` (\`json-file\`, \`max-size: "10m"\`, \`max-file: "3"\`). Docker no rota solo. \`LOG_LEVEL: debug\` en prod, solo un rato y avisando.`

- **Not changed:** "Lo que todavía no tenemos" keeps its bullets; Lucía says it: _"Y alertas de disco: otra más para la lista de «lo que todavía no tenemos» 😅"_ (the "Alertas automáticas" bullet already covers it; the Wiki stays short).
- **Closing lines** (Lucía):
  1. _"Arrancaste hace nueve días mirando `docker ps`, y hoy ordenaste el disco de prod sin tirar ni una versión 🙌"_
  2. _"Ya sos parte del equipo de verdad. Mañana, deploy de la v2.2: con `--wait`, sin `down`, y con backup antes 😉"_
- **Primer Día** (outside the story): _"Acto 8 completo · No space left on device"_ and _"Lo que aprendiste"_. Buttons _"Repasar el Manual"_, _"Ir al Playground"_ (from now on Act 8's end, D126) and _"Seguir: Acto 9 — Sin techo"_ (iteration 10, P9-9: the line _"Terminaste «Primer día en Lumen»."_ and the _"Volver al catálogo"_ button moved to Act 9's card; until Act 9 is implemented, the old card stays).

**Unlocked concepts (Act 8):** `disk-usage`, `log-rotation`, `safe-cleanup`.
**Estimated length** (novice): intro and messages 1 min; M8.1 about 6 (`df`, `system df`, two `du` with `sudo`, matching the folder, the question); M8.2 about 4 (`up -d`, `df`, the question); M8.3 about 6 (`images`, prompts, `rmi`, `builder prune`, the question); challenge about 4 (build ~45 s, volume, question); Wiki close 2. **Total 22 to 24 minutes.** Trims if the playtest runs long: the challenge's volume can be Lucía's; W15 can be applied by Lucía.

### The Playground after Act 8

The third milestone of D126. Same rules as the first (section 4, "Playground"): no missions, hints, reactions or guards; the Map fully revealed; every Manual entry; "Reiniciar el servidor" and "Salir del Playground".

- **Initial state:** Act 8's canonical end (above), pinned at **Wednesday 17 December, 10:00:00**, on **both** hosts (prod-01 and staging-01, which reset together). Nobody runs anything on its own (no Nico wipes, no Lucía edits); the store's traffic continues.
- **Primer Día strip:** _"Playground: prod-01 y staging-01, como quedaron al final del Acto 8. Probá lo que quieras: acá nada llega a los clientes. «Reiniciar el servidor» los deja como al final del Acto 8."_
- **Ideas strip:** _"Ideas para probar: `docker compose down` y `up -d` en staging: ¿qué pasa con el volumen de redis? · `docker run --rm alpine nslookup db` en prod-01, con y sin `--network lumen` (en staging, la red es `lumen_default`) · un backup de staging y `down -v` · `docker system df -v`"_.
- **What changes from the first Playground:** guards off means `down -v`, `volume prune -a` and `image prune -a` run with their real consequences (data gone until "Reiniciar"), and the Map shows them. The prompts still ask.
- **Reset confirmation:** _"¿Volver al estado del final del Acto 8? Se pierde lo que hiciste en el Playground."_

#### Technical notes (Act 8)

- **`json-file`** is Docker's default driver; it does not rotate by default (`max-size` -1); `max-file` (default 1) only counts with `max-size`; values are strings in `daemon.json` (research 8.4, High). Compose's `logging:` per service is part of the container's configuration: an `up -d` recreates the service when it changes. `daemon.json` needs a daemon restart and applies only to containers created afterwards (D147: told, not simulated).
- **Captures on native Linux** (D145): the reference stack ran on Docker Desktop, whose engine is configured with the `local` driver (`06-inspect-api`: `LogConfig.Type: "local"`, `LogPath: ""`). prod-01 is Ubuntu with docker-ce: `json-file` and a real `LogPath`. Every C8 capture runs on an Ubuntu 24.04 VM.
- **`rm` versus `truncate`** (C8-08 captured, act8-08/09/10): an unlinked file keeps its blocks while a process has it open (POSIX); dockerd holds each container's log open, so the space comes back when the container stops, or is removed or recreated. Meanwhile `docker logs` fails (`error from daemon in stream: Error grabbing logs: open …: no such file or directory`, exit 1); after the container stops it prints nothing, exit 0. `truncate -s 0` frees the blocks at once; the file grows again from zero and `docker logs` keeps working.
- **`system df` and logs:** the containers row is the writable layers' size; logs are outside it (research 8.4, Medium-High; the format captured, C8-02).
- **The disk model** (D159): one byte count per host filesystem in state; every write (logs, builds, dumps, volumes) and removal updates it; each tool renders it its own way (GNU `df`/`du`/`ls -h`: powers of 1024, rounded up; Docker: powers of 1000). `du` without `-x` crosses into the running containers' overlay mounts under `/var/lib/docker/rootfs` (containerd snapshotter) and counts their merged files: the simulator models that as each running container's image size, so `-x` matters and the hints use it.
- **MySQL on a full disk** (D160; MySQL's documented behavior, ⚠️ the exact line on 8.0.46, C8-10): writes do not fail, they **wait**: MySQL logs `Disk is full writing '…' (OS errno 28 - No space left on device). Waiting for someone to free space...` and rechecks every 60 s, reprinting the message every 600 s. The API's query hits its timeout first (10 s, chapter data), so checkouts hang and then fail; once space is back, writes resume at MySQL's next check (up to 60 s).
- **containerd image store:** image content and BuildKit's cache live under `/var/lib/containerd`; `docker system df` still reports them. `du` of `/var/lib/docker` alone therefore misses the images: the act measures containers' logs there, where the gap is, and never asks the user to account for every byte.
- **Prunes** (Docker references, research 8.4, High): `image prune` removes dangling images; `-a` every image no container uses (stopped ones count as using); `builder prune` the dangling cache, `-a` all of it; `system prune` stopped containers, unused networks, dangling images and unused build cache (`-a`: unused images; `--volumes`: anonymous volumes); `volume prune` anonymous unused volumes (`-a`: all unused). Each asks unless `-f`.
- **Untagged images** (act8-23, D165): only a build without `-t`, or a `docker tag` that moves an image's only tag, leaves an `<untagged>` image; `build -t` over an existing tag removes the previous image if it had no other tag. Act 8's two untagged images are Nico's Friday builds without `-t`.
- **Simplifications:** the disk is one filesystem with a deterministic breakdown; the log grows linearly; `du` lists only the folders the act needs plus Docker's usual small ones; `builder prune`'s table is abbreviated; no alerting.

#### Capture plan (Act 8)

Round 2 of iteration 9 captured most of it (`capture-act8.sh` → `reference/outputs/act8-01…23`; Engine 29.10.1 with the containerd store, Compose 5.8.0, Docker-in-Docker with `json-file`). What needs a real Ubuntu 24.04 host (disk, sudo, MySQL, a real out-of-space build) stays ⚠️.

| #     | What                                                           | Status                                                                                          |
| ----- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| C8-01 | `df -h` on an Ubuntu 24.04 VM running Docker                   | ⚠️ Pending (real host): the line set (tmpfs, `/boot`, overlay, shm) and order                   |
| C8-02 | `docker system df`                                             | Captured (act8-01, act8-22): columns; `Build Cache` without percentage                          |
| C8-03 | `docker system df -v`                                          | Captured (act8-02). ⚠️ How untagged images appear in it                                         |
| C8-04 | `sudo du -h -d 1 /var/lib/docker` with the containerd store    | ⚠️ Pending (real host): which subfolders exist                                                  |
| C8-05 | Non-root `du`/`ls`; `sudo` without sudoers                     | Modes captured (act8-05: `drwx--x---`, log `-rw-r-----`). ⚠️ The error lines and sudo's wording |
| C8-06 | `.LogPath`, `.HostConfig.LogConfig`                            | Captured (act8-04, act8-07)                                                                     |
| C8-07 | `up -d` after adding `logging:`                                | Captured (act8-06). ⚠️ The interleaving with `lumen-migrations` `Starting`/`Started`            |
| C8-08 | `rm` and `truncate` of a live log; `docker logs` after         | Captured (act8-08/09/10)                                                                        |
| C8-09 | A BuildKit build that runs out of space in `npm ci`            | ⚠️ Pending (real host): the error chain                                                         |
| C8-10 | MySQL with a full disk                                         | ⚠️ Pending (real host): the `Disk is full writing …` line on 8.0.46                             |
| C8-11 | `docker image prune` (y)                                       | Captured (act8-12, act8-23)                                                                     |
| C8-12 | `image prune -a`, `system prune [-a] [--volumes]` prompts; `N` | Captured (act8-11, 13…16)                                                                       |
| C8-13 | `builder prune [-a]`                                           | Captured (act8-17/18/19): one-line prompt, tab table, `Total:`                                  |
| C8-14 | A plain-progress build with `npm ci` (npm 10)                  | ⚠️ Pending: npm's summary line (B8 gap 9)                                                       |
| C8-15 | The anonymous-volume label                                     | Captured in Act 6 (act6-05)                                                                     |
| C8-16 | `rmi` of an image in use; `rmi` of one of two tags on an ID    | Captured (act8-20/21)                                                                           |
| C8-17 | Where `<untagged>` images come from                            | Captured (act8-23): D165                                                                        |

### Manual entries — Act 8

#### `disk-usage` — "¿Quién se comió el disco?" _(M8.1)_

> Cuando un server se queda sin disco, fallan cosas que parecen no tener nada que ver: un build, una escritura de la base, un log. Antes de borrar, **medí**, de afuera hacia adentro:
>
> 1. **`df -h`**: cuánto ocupa cada disco (filesystem) y cuánto queda. `Use%` cerca de 100 es el problema.
> 2. **`docker system df`**: cuánto usa Docker en imágenes, contenedores, volúmenes y caché de build, y cuánto se podría recuperar (`RECLAIMABLE`). Con `-v`, el detalle.
> 3. **Lo que `docker system df` no cuenta: los logs de los contenedores.** Docker guarda lo que imprime cada contenedor en `/var/lib/docker/containers/<id>/<id>-json.log`. `docker inspect -f '{{.LogPath}}' <contenedor>` te da la ruta.
>
> `/var/lib/docker` es de root: para medir ahí hace falta `sudo` (`sudo du -xh -d 1 /var/lib/docker`). La `-x` le dice a `du` que no salga de ese disco: cada contenedor que corre tiene su propio sistema de archivos montado ahí adentro, y sin `-x` `du` lo cuenta otra vez. Por eso también `df -h` lista una línea `overlay` por contenedor: es el mismo disco, visto desde cada uno; mirá la de `/`. Ojo con los asteriscos: en `sudo du /var/lib/docker/containers/*/…` el `*` lo expande **tu** shell, que no puede leer esa carpeta, y a `du` le llega el asterisco tal cual. Si necesitás uno, que lo expanda root: `sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log'`.
>
> Dónde vive cada cosa: los contenedores y sus logs en `/var/lib/docker/containers`, los volúmenes en `/var/lib/docker/volumes`, y las imágenes y la caché de build, con el almacén de containerd (el de Docker 29), en `/var/lib/containerd`.
>
> **Nunca borres a mano adentro de esas carpetas.** Docker lleva la cuenta de lo que hay; si desaparece algo sin que él lo sepa, queda roto. Se limpia con comandos de Docker.

#### `log-rotation` — "Logs que no llenan el disco" _(M8.2)_

> Por defecto, Docker guarda los logs con el driver **`json-file`**, en un archivo por contenedor que **no rota nunca**: crece hasta que se borra el contenedor o se llena el disco. Un servicio que loguea mucho (un `LOG_LEVEL: debug` olvidado) llena un disco en un día.
>
> **Ponele un límite**, en cada servicio del `compose.yaml`:
>
> ```yaml
> logging:
>   driver: json-file
>   options:
>     max-size: '10m'
>     max-file: '3'
> ```
>
> Al llegar a 10 MB, Docker empieza otro archivo, y guarda como mucho tres: nunca más de 30 MB por contenedor. `docker logs` sigue mostrando lo que haya en esos archivos.
>
> O para todo el server, en `/etc/docker/daemon.json` (los valores van entre comillas):
>
> ```json
> { "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
> ```
>
> Hace falta reiniciar Docker (que reinicia los contenedores). Docker también tiene el driver `local`, que rota solo y comprime.
>
> **Se aplica al crear el contenedor.** La configuración de logs, como las variables o la memoria, queda fija cuando el contenedor se crea. Los que ya existen siguen sin límite hasta que se **recrean** (`docker compose up -d` después del cambio). Un `restart` no alcanza.
>
> **De emergencia, `truncate`, no `rm`.** Si un log está llenando el disco ahora: `sudo truncate -s 0 <ruta del log>` lo vacía y libera el espacio al instante; Docker sigue escribiendo y `docker logs` sigue andando. Con `rm`, el archivo desaparece de la carpeta pero Docker lo sigue teniendo abierto y escribiendo: el espacio no vuelve hasta que el contenedor se pare o se recree, y mientras tanto `docker logs` da error. Igual, lo de fondo es el límite.
>
> **Si el disco llega a cero,** cada programa reacciona a su manera: Docker deja de guardar logs (se pierden), un build falla con `no space left on device`, y MySQL **se queda esperando** a que haya lugar: las compras se cuelgan. Cuando liberás, MySQL tarda hasta un minuto en darse cuenta.

#### `safe-cleanup` — "Limpiar sin perder el rollback" _(M8.3)_

> Dos palabras que parecen lo mismo:
>
> - **Dangling (sin nombre):** imágenes sin tag: un build sin `-t`, o una a la que `docker tag` le sacó su único tag. `docker images -a` las muestra como `<untagged>`. No las necesita nadie.
> - **Unused (sin usar):** imágenes que **ningún contenedor** usa, tengan tag o no. Ahí están las de volver atrás: por definición, no las usa nadie hasta que las necesitás.
>
> | Comando                   | Qué borra                                                                                                                                                                                    |
> | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
> | `docker image prune`      | Imágenes sin nombre. Seguro.                                                                                                                                                                 |
> | `docker image prune -a`   | **Toda imagen sin contenedor**, rollbacks incluidos.                                                                                                                                         |
> | `docker rmi <imagen:tag>` | Esa, si ningún contenedor la usa. Si tiene otro tag, solo le saca ese.                                                                                                                       |
> | `docker builder prune`    | La caché de build que no sirve a nada; con `-a`, toda. El próximo build tarda más.                                                                                                           |
> | `docker volume prune`     | Volúmenes anónimos sin contenedor; con `-a`, también los con nombre (ojo con una base parada)                                                                                                |
> | `docker system prune`     | Contenedores parados, redes sin uso, imágenes sin nombre y caché. Con `-a`, toda imagen sin contenedor. Con `--volumes`, también los volúmenes anónimos sin contenedor (los con nombre, no). |
>
> Todos preguntan antes (`[y/N]`): leé la pregunta. Con `-f` no preguntan.
>
> **Una limpieza que no te deja sin rollback:**
>
> 1. `docker image prune` (las sin nombre).
> 2. `docker rmi` de las versiones viejas y de lo de prueba **por nombre**, guardando las últimas que anduvieron (en Lumen, la que corre y dos versiones más, con su commit en el tag; `git log --oneline` te da el orden).
> 3. `docker builder prune -a`, si las builds son reproducibles (lockfile): reconstruir da lo mismo, solo tarda.
> 4. Volúmenes huérfanos: mirá qué son (`docker volume inspect`) antes de borrarlos.
>
> «Lo reconstruyo si hace falta» vale para las versiones que se construyen igual hoy. Una versión vieja sin lockfile, reconstruida hoy, puede traer otras librerías: ya no es la que andaba.

#### Design decisions (iteration 9, Acts 6 to 8)

- **D126** _Playground milestones._ The Playground starts from the furthest of three canonical ends: Act 3's (until Act 5 is completed), Act 5's, and Act 8's (both hosts). A saved server from an earlier milestone stays until reset, with a strip offering the newer one. _Why:_ Acts 4–8 add images, tags, a second host and cleanup tools that the Act 3 snapshot cannot show; one snapshot per act would multiply deterministic states for little gain, and the three ends are the chapter's natural plateaus (MVP, first deploy, chapter end). Supersedes D118.
- **D127** _The Wiki on a jump._ Each act starts with every Wiki edit of the acts before it (Act 4: W1–W4; 5: W1–W4; 6: W1–W8; 7: W1–W11; 8: W1–W12), whether played or jumped; the header counts from the last edit. _Why:_ the Wiki is world state and the snapshots are canonical; a jumper would otherwise read a Wiki that contradicts the server (the `latest` line, the path).
- **D128** _Act 6's night: the rotation, done honestly._ Lucía changed the password with `ALTER USER` before editing `.env`, and a plain `up -d` recreated `db`, `api`, `worker` and `migrations` (the four with `DB_PASSWORD`). _Why:_ it closes M4.2's promise; `MYSQL_PASSWORD` only acts at init (a lesson the act's MySQL init reuses); and the recreation proves, before M6.1, that a recreated database keeps its volume.
- **D129** _staging-01 becomes a host._ Same Docker versions, its own `/srv/lumen`, reached with `ssh staging-01` from the notebook only. _Why:_ Act 4 already mentioned staging; data loss is only teachable without real harm on a non-production server, and a second host trains the "where does this command run" habit of the Prologue.
- **D130** _The seed is a bind mount on staging._ `./seed:/docker-entrypoint-initdb.d:ro` explains why the products survived `down -v` and teaches bind mounts and MySQL's init in the same question. _Why:_ the products' return is a real puzzle that only the third storage type answers; prod has no seed, so the lesson does not leak into production. (Amended by D199: the seed stays, but the products' return is explained by Lucía, not asked.)
- **D131** _The writable layer through the backup trap._ It is taught where it is the honest place (a dump written inside the container), not as the place the database lived. _Why:_ the `mysql` image declares a volume (research 8.2); saying the data was in the layer would be false. (Amended by D200: the layer is now named in M6.2's line 8, not in M6.1's opening; the trap and its reaction stay.)
- **D132** _The restore test runs on prod-01 in a throwaway container_, with a guard against restoring into `lumen-db`. _Why:_ the only server with the backup is prod-01; a throwaway container is the realistic, safe way; restoring over prod is the classic catastrophic slip.
- **D133** _Volume semantics as Engine 29 has them._ `volume prune` removes only anonymous volumes (API 1.42); `-a` is guarded in the acts; `volume rm` runs and shows the in-use error. _Why:_ teaching the pre-23 behavior would be false; the danger of `-a` after a `down` is the real one.
- **D134** _Redis has an anonymous volume_ (its image declares `VOLUME /data`; Lumen's file mounts nothing). Back-ported to section 0's table. _Why:_ it is what Docker really does, and it gives Act 7 a lost queue and Act 8 an orphan to clean, the "same object from three sides" of research 8.5.
- **D135** _Act 6's challenge is on staging_, with Nico's second wipe triggered by the user's backup. _Why:_ the user proves the backup by surviving a real `down -v`; the wipe waits for a valid backup so the challenge cannot be lost by timing.
- **D136** _Shell redirections._ `>`, `>>`, `<`, `2>`, `2>&1` to and from host files; an overwrite of `.env`, `compose.yaml` or the seed is a guard. _Why:_ a dump and a restore need them; once possible, truncating a project file is one keystroke away.
- **D137** _A minimal MySQL client._ `mysqldump` with the flags of section 7, `mysql` from stdin, and `-e` for counts and `SHOW` statements; no interactive client. _Why:_ the act needs counts and dumps, not SQL; an interactive client would be a second simulator.
- **D138** _Act 7's timeline, with Lucía remote._ Friday: recos merged, Nico's test compose at the monorepo root, Lucía's `RECOS_URL` copied from `.env.example`; Monday: Nico's `down && up -d --wait api worker`. _Why:_ both mistakes are ordinary (a notebook value copied, a forum fix for a warning); with Lucía away the user leads the recovery, and her phone lines keep the act moving without giving commands.
- **D139** _The collision comes from the folder name, and `down` warns instead of failing._ Compose v2+ warns `Resource is still in use` and exits 0 (C7-01 captured; Variant B removed by D158), so the script continues and the incident is the missing web, not an aborted script. _Why:_ the outline's `has active endpoints` failure is Compose v1's and `docker network rm`'s; teaching it for v5 would be false.
- **D140** _Rollback to `d2f6b18` when v2.1's product pages fail_, named by Lucía as a version, not a command. _Why:_ spaced recall of Act 5 inside a new incident; the Wiki's W8 row carries the form.
- **D141** _The fix: `name:` in both files, recos as a prod service, deploy without `down`._ Nico renames his test project (`lumen-dev`); Lucía adds `name: lumen` and the `recos` service. _Why:_ research 8.3's fix; `name:` equal to the folder name recreates nothing, so it is safe to add on the spot. (Amended by D211: Lucía also names the default network `lumen`, which recreates every running container on the challenge's `up` and leaves a stopped one on the old network.)
- **D142** _DNS taught through `RECOS_URL`_, with `ECONNREFUSED 127.0.0.1` for `localhost` and resolution checked from inside; the default bridge's lack of DNS is a reaction. _Why:_ Act 1 and Act 5 named `localhost` twice; here the user writes the right URL and proves it resolves, which closes the thread.
- **D143** _Act 7's close is Lucía's alone_ (W12: rule 3 rewritten, the project name, the `recos` row). _Why:_ length (the act is already 22–24 minutes); the user's Wiki rows come back in Act 8. **Amended by D156:** rule 3 is now the user's single choice at the close; Lucía writes the other two changes.
- **D144** _Act 8's cause is an unrotated debug log_, Lucía's, on a 20 GB disk at 99%, with a slow countdown as a safety net. _Why:_ research 8.4's most common real cause; making it Lucía's keeps blame balanced across the week; the countdown is honest but never shown as a timer.
- **D145** _Act 6–8 captures run on native Linux_ (Ubuntu 24.04, docker-ce 29.10, containerd store). _Why:_ Docker Desktop's engine uses the `local` log driver and hides `/var/lib/docker`; logs, `du`, `df` and permissions must come from the platform prod-01 runs.
- **D211 implementation notes** (resolved while implementing): Caro's store-down line on the trap path is Act 2's (_"¿Pasa algo con la tienda? Me escriben clientes que no les carga 😬"_). Lucía's heads-up to Caro drops «Te aviso cuando esté»: Caro's own question closes that thread. The 60 s window runs from the recreated `lumen-db`'s creation minus its ~10 s stop. The delayed trigger counts any line that ran (a guarded one does not), from the answer. «Prod not fully moved» waits until `migrations` has given up (not while it is still retrying). The give-up line is `[migrate] ERROR Database not reachable after 30 attempts` on stderr. `<names>`: each in code, comma-separated. Pending on the Map: the dashed plug for an exited box and the dimmed old band need two flags on the Map contract's network frame.
- **D212** _M8.1 poses the gap as a doubt._ Uri's playtest (2026-12-15): `docker system df` small, `df -h` full, `du -h` from `/` showing nothing big, and «no sé qué tengo que hacer, nunca hice esto». The permission-denied reaction missed the relative path `'./var/lib/docker'`; it now matches it and says that what is missing is in there. Both lines go to «Devs», where M8.1's conversation is. A new reaction poses the gap (disk full, Docker's count small) as the concrete doubt, naming `du` and where to start. The disabled text no longer names `docker system df`. _Why:_ at least a concrete doubt the user can look up (D208).
- **D146** _`dev` has passwordless `sudo` on prod-01 from Act 8._ _Why:_ `/var/lib/docker` is root-only; without `sudo` the logs cannot be measured; giving it in the story ("Infra te lo dio") keeps Acts 1–7's permissions untouched.
- **D147** _Rotation in Compose for `api`, `worker`, `web`, `recos`; `daemon.json` only told_ (the question and the Manual). _Why:_ the Compose route is per service, versioned and applied by the user's own `up -d`; restarting the daemon on prod restarts everything and is guarded.
- **D148** _Prune guards fire at the confirmation, and the keep set is "the running version plus two that worked"._ _Why:_ the user should read Docker's own warning before Lucía speaks; keep-3 answers research 8.6's open question with a simple, defensible rule (`c5a09f3` is excluded because it never worked).
- **D149** _Act 8's challenge: build v2.2, remove the orphan volume, and state the rollback targets_ (computed from the images present). _Why:_ recall of Acts 4, 6 and 8, and the question ties cleanup to rollback, including the lockfile lesson.
- **D150** _Field notes:_ `docker-compose` v1 becomes an Act 7 reaction and a Manual paragraph; `pull access denied` an M6.3 reaction; `docker.sock` permissions and `exec -u 0` stay notes. _Why:_ each landed where an incident makes it meaningful; the other two would need contrived failures.
- **D151** _B8 wording gaps settled in place:_ M4.1's "another tag" line names the user's tag; M4.1's tag question has a disabled text while the image is missing; M4.2's already-removed line replaces the whole line; Act 4's challenge has a fallback reply when the clone is not at `c5a09f3`; Act 4's close has a guide text and three full hints; Caro's jump prefix goes in her first bubble (rule for every act); Act 5's Wiki close has a guide text; new runbook rows go at the table's end. npm's summary line (gap 9) is captured with Act 8's build (C8-14). _Why:_ the script is the source of truth; these were ambiguities the B8 implementation had to guess.
- **D152** _The front's Dockerfile_ is the two-stage build onto `nginx:1.27-alpine` the B8 code uses, written in section 5. _Why:_ the code had it and the script did not; the script now says it, and wins on any detail.
- **D153** _Commit authors and dates:_ the API commits (and recos) are Nico's, the two front commits Lucía's, with fixed dates; commits pushed during an act take the push's moment minus two minutes. _Why:_ `git log -N` prints them; they must be consistent with the story's days and with each other.

Round 2 of iteration 9 (the teaching review, the technical verification and the Act 6–8 captures):

- **D154** _The keep rule is by version:_ "la que corre y las dos versiones anteriores que anduvieron, con su commit en el tag; lo de prueba, como `lumen-recos:dev`, se va". Act 8's Assumes adds that `c5a09f3` never worked; M8.3's hint 2 points to `git log --oneline` for the order; W13 and `safe-cleanup` say the same. _Why:_ the old wording left `lumen-recos:dev` ambiguous (it is "an earlier image" of recos); a rule by version with a commit tag excludes test tags by definition.
- **D155** _Act 8's guard 3 is an explicit list_ (Act 6's list minus the image, builder, system and container prunes, and minus `rmi` of `lumen-*` outside the keep set); guard 6 is checked first for prunes; prunes and removals before M8.3's trigger are allowed and count; M8.3's "builder prune ran" counts from the act's start. _Why:_ "Act 6's list" contained every prune, which contradicted guard 6 and M8.3; a user who frees cache to make room in M8.1 did the right thing and should not be blocked or asked twice.
- **D156** (the recall question's gate removed by D211) _Act 7: Nico's recall question in the challenge, and M7.3's question 2 becomes the close's single W12 choice_ (rule 3; Lucía writes the other two changes; D143 amended). The recall question (`name: lumen-dev` plus `API_URL: http://api:3000`) is gated on having seen the stray's labels or a network inspect during the challenge. _Why:_ the challenge only asked about the store; the recall question checks the act's network-per-project idea without guiding; moving the "what changes" question to the close shortens M7.3 and gives the user a Wiki line again.
- **D157** _Nico speaks Act 7's guards_ (he is on site; Lucía is "afuera un rato, con el celu nomás"), and a new guard 2 stops `down`/`up` from `/srv/build/lumen` while the clone still resolves to project `lumen` and prod has a `recos` service. _Why:_ with the same project and service name, that `down` would remove prod's `lumen-recos` and that `up` would recreate it with the dev config; it was a silent way to break the challenge's result.
- **D158** _C7-01 settled as captured:_ ` Network lumen_default Removing`, ` Network lumen_default Resource is still in use`, exit 0. Variant B and the engine's scenario flag are removed (D139 amended). _Why:_ the capture decided; one world is simpler to build and test.
- **D159** _Act 8's disk is one byte count in state_ (20,894,705,664 bytes; 327,155,712 free at 09:30; the log at 107,000 B/s, 9,018,816,000 bytes at 09:30), rendered per tool (GNU tools in powers of 1024 rounded up; Docker in powers of 1000); every threshold in the same bytes (100 MiB at ~35 min, 0 at ~51 min, 55% after M8.2, 42% after M8.3, ~45% at the end); saved, resumed on reload, advancing only while the act is open. _Why:_ the review found 8.4 GB, 8.38 GB, 53% and 55% in different places; one quantity with per-tool rendering is the only way the numbers stay consistent, and pausing with the act keeps a reload from punishing the user.
- **D160** _MySQL on a full disk waits instead of failing:_ the `Disk is full writing …` line, checkouts hanging until the API's 10 s timeout, recovery within 60 s of freeing space (⚠️ the exact line, C8-10). _Why:_ that is MySQL's documented behavior; the earlier "writes fail with Errcode 28" was not, and the one-minute lag is worth one line in the runbook.
- **D161** _`docker compose exec` allocates a TTY only when stdout is a terminal_ (`cmd/compose/exec.go`, C6-04): a redirected `compose exec` dump is clean, Act 3's piped `redis-cli` prints the bare value, and `-T` is still needed for redirected stdin. The compose-exec taint branch and its reaction are removed. _Why:_ the captures and the source agree; teaching a taint that does not happen would be false.
- **D162** _The Playground after Act 5_ is written (section 6): Thursday 15:30, prod-01 only, Act 5's end, its own strip and ideas. _Why:_ D126 promised three milestones and only two were specified; 15:30 keeps every timestamp from the challenge (`d2f6b18` built at 15:06:31) in the past.
- **D163** _Teaching fixes from the review:_ M6.2's hint 1 by goal; M6.3's line names `-e MYSQL_ROOT_PASSWORD` and `-v <nombre>:/var/lib/mysql`; `--single-transaction`, the TTY taint and the writable layer marked reaction or Manual only, and the empty-file reaction adds _"Y sin `-t`…"_; task-level hints for the Act 6, 7 and 8 challenges; Nico's _"¿Ya puedo? 😬"_ nudge at 3 minutes idle in Act 6's challenge; M8.2's restart line recalls "la key de pagos, la semana pasada"; Lucía's M7.2 and M7.3 replies trimmed to two sentences; a `seed/` dump reaction; a fallback for M6.3's hint 2 when the backup was deleted; Act 6 estimated at 24 to 27 minutes. _Why:_ each closes a review finding without adding a mission.
- **D164** _Act 7 outputs settled by the captures:_ the orphan warning without brackets, plain and TTY (`WARN[0000]`); `compose ps` listing orphans by default (now an M7.3 clue and gate); `compose ls` padding; `network rm` listing every endpoint plus `exit status 1`; `getent`/`nslookup`/`wget` texts; `start`/`restart` of a missing container; `down` with nothing to remove prints nothing; the stray adopted and recreated as `lumen-recos` (the hedge and the "stray left" reaction removed); recos's IP computed from state, never fixed. _Why:_ captured behavior replaces guesses; a fixed IP in the content would break the first time the allocation differs.
- **D165** _Where `<untagged>` images come from_ (act8-23): a `build -t` over an existing tag removes the previous image when that tag was its only name; only a build without `-t` or a `docker tag` that moves the only tag leaves one. Act 4's "built twice" line, the Map's tag chips, the `docker-build` Manual line and section 7 are corrected (the B8 simulator must be fixed), and Act 8's two untagged images become Nico's Friday builds without `-t`. _Why:_ the old text taught Docker's pre-containerd behavior as current; it was false for Engine 29 with the containerd store.

---

## 12. ACT 9 — "Sin techo" _(post-MVP)_

> **Act objective:** understand what a container without a memory limit can do to a shared server, find out what happened by going one level below Docker, contain it (first on the running container, then in the file, for every service, applied now to the stateless ones and tonight to the database and Redis), and get the owner's fix deployed and measured.
> **Afterwards, the user knows:** that without `mem_limit` a container's ceiling is the whole server (`HostConfig.Memory` `0`, `docker stats` LIMIT = the host's RAM); that after a policy restart Docker forgets why a container died (`OOMKilled` and `ExitCode` are cleared) and the kernel does not; how to read the kernel log with `sudo journalctl -k` / `sudo dmesg -T` and tell a server-wide OOM (`Out of memory`, `CONSTRAINT_NONE`, `global_oom`) from a container's own (`Memory cgroup out of memory`, `CONSTRAINT_MEMCG`); that the kernel kills the biggest process, not the guilty one, and that the process that "invoked" the OOM killer is neither; why the whole store slows down before the kill (one memory for everyone, page cache thrown away, no swap), read in `free -h` (`available`, `buff/cache`, `Swap 0B`); that one `docker stats` snapshot says how much and two say where it is going (leak vs a size that settles); `docker update --memory` on a running container (immediate; below current usage the kernel kills it at once; lost on recreation); `mem_limit` for every service sized from use with the sum below the server's RAM, and that it turns a server-wide OOM into a local one; how to apply a file change to some services only (`up -d --no-deps`, because a named `up -d` also recreates changed dependencies), leaving the single database's recreation for a quiet hour; why a Node leak made of `Buffer`s is not stopped by V8's heap cap (a heap leak ends in Node's own abort, with no kernel OOM); and that "optimizing" a leak is the owner's code fix, which the operator contains, measures and deploys.

**Initial state:** the Act 9 snapshot (below). **Transition:** _"El jueves"_ (Primer Día's intro card): Thursday afternoon, the day after Act 8, half an hour after the incident. Nothing the user did in Act 8 carries over: the snapshot assumes Act 8's canonical end plus Wednesday afternoon's and Thursday's events (D166, D168).
**Assumes** (shown by Primer Día when the user jumps straight to Act 9): _"Este acto asume que ya sabés usar `docker ps`, `logs`, `inspect` (con `-f`) y `docker stats --no-stream`; que un log que se corta sin error y un 137 suelen ser memoria, y que Docker borra `OOMKilled` cuando vuelve a arrancar un contenedor; qué cambia `docker update` y que se pierde al recrear; que un cambio del `compose.yaml` se aplica con `docker compose up -d` desde `/srv/lumen`; que el repo de Lumen está clonado en `/srv/build/lumen` y se actualiza con `git pull`; que una imagen se construye con su commit en el tag (`docker build -t lumen-<servicio>:<commit> .`); que recos es el servicio de recomendaciones de Nico, al que la API le pregunta en cada página de producto; y que en prod-01 tenés `sudo`."_ Every Manual entry up to Act 8 is available from the start of Act 9.

#### Act 9 premise (Primer Día's intro card)

_"Jueves. A la mañana Nico deployó la v2.2, como habían quedado ayer. Después del almuerzo la tienda se arrastró media hora y volvió sola. Nadie tocó nada. Averiguá qué pasó antes de que se repita a la noche."_ (Continuity: the user did not see the deploy; Act 8 ended with its plan, and the card says it happened.)

#### Where this act sits, and why (D166)

Uri asked (2026-12-10) for an act, or a "bis" of the act that covers the topic, about a container without a memory limit that saturates the server. It is **Act 9, after Act 8**, not an "Acto 3 bis":

- **Nothing downstream moves.** Acts 4 to 8 keep their ids, snapshots and outputs (every `docker stats` row with `7.765GiB`, every `HostConfig.Memory` `0`, every `Up` time). A bis between Acts 3 and 4 would have to change Act 4's snapshot and every later one, or end with no limits applied, which is the opposite of its lesson.
- **The culprit exists and has an owner.** recos (Act 7) is a small Node service written by Nico, the character the user already knows as "the API team". Before Act 4 the only candidate is the API v1, whose memory is pinned at 118.4 MiB in Act 3, whose code is frozen in Act 4's `git log`, and whose owner (Nico) is introduced only in Act 4.
- **The kernel log is reachable honestly.** `dev` has `sudo` on prod-01 since Act 8's Tuesday (D146). Before that, the user could not read `dmesg` or the system journal (Act 3's technical notes say so), and giving `dev` the `adm` group just for this act would be invented.
- **Spaced recall of Act 3.** A week later, the same concept from the other side: Act 3's limit killed the right process (local OOM); here the missing limit hurts everyone (server-wide OOM). Act 3's lessons come back as recall (log cut with no error, `OOMKilled` cleared on restart, `docker update` lost on recreation, `docker stats`), not as repetition.
- **It fits the chapter's order:** operate → diagnose → intervene → build and deploy → take care of the data → tidy up → **maintain** (capacity). Act 8 tidied up the disk; Act 9 puts a ceiling on memory.

#### The Act 9 snapshot (what the simulator shows)

Act 8's canonical end (section 11, "End-of-act state") holds on both hosts, with these events (D167, D168):

- **Time.** Act 9 starts on **Thursday 18 December at 15:20:00**; the clock advances in real time.
- **Wednesday 16:38: recos gets a cache.** On Tuesday Lucía's debug log showed that some recos calls were slow (Act 8, "the debug level"). On Wednesday afternoon Nico pushed **`8a4c1f9`** `recos: caché de respuestas` (Nico, `Wed Dec 17 16:38:12 2025 +0000`; touches `recos/server.js` only). The clone's `HEAD` moves from `3d8f0a6` to `8a4c1f9`. Its `server.js` (what `cat` shows; the parts that differ from `7b3e5a0`):

  ```js
  // Caché de respuestas: algunas recomendaciones tardaban (lo vio Lucía con el debug).
  const cache = new Map();

  // …

  // Cuatro productos por producto; si hay carrito, prefiere sus categorías.
  function recommendations(product, cart) {
    // …
  }

  http
    .createServer((req, res) => {
      const url = new URL(req.url, 'http://recos');
      res.setHeader('Content-Type', 'application/json');
      if (url.pathname === '/health') return res.end(JSON.stringify({ status: 'ok' }));
      if (url.pathname === '/recs') {
        const key = url.search; // ?product=…&cart=…
        let entry = cache.get(key);
        if (!entry) {
          const product = Number(url.searchParams.get('product'));
          const cart = (url.searchParams.get('cart') || '').split(',').filter(Boolean).map(Number);
          entry = {
            // el catálogo con el que se calculó, para saber si quedó viejo
            catalog: Buffer.from(JSON.stringify(catalog)),
            body: Buffer.from(
              JSON.stringify({ product, recommendations: recommendations(product, cart) }),
            ),
          };
          cache.set(key, entry);
        }
        return res.end(entry.body);
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'not found' }));
    })
    .listen(PORT, () => console.log('LOG [Recos] listening on 4000 (response cache on)'));
  ```

  The bug, in three parts, all readable in the file: the key is the whole query string; since the v2.2 (`3d8f0a6`, Act 8) the API sends the visitor's cart with every product page (`/recs?product=1042&cart=88,301,7`, for the coupons by category), so almost every call is a new key and the cache almost never hits; nothing is ever deleted; and each entry keeps a **copy of the whole catalog** (312 products with their descriptions, about 296 KB) as a `Buffer`. `recommendations(product, cart)` stays deterministic (chapter data: the four IDs of `7b3e5a0`'s formula, reordered to put the cart's categories first; the implementation picks the order). Unchanged from `a41c6d2` on, and not shown in the snippet: the SIGTERM handler that lets recos stop at once (D185).

- **Thursday morning: the v2.2 deploy, as Act 8's close promised** ("con `--wait`, sin `down`, y con backup antes"). At 09:41 Nico pulled the clone and built `lumen-recos:8a4c1f9` from `recos/` (a few seconds: the `WORKDIR` step cached from Act 7's builds). At **09:50** Lucía took the backup: `/srv/backups/lumen-2025-12-18.sql` (valid, 47M). At **09:58** she wrote `API_TAG=3d8f0a6` in `.env` and changed recos's image line in `compose.yaml` to `image: lumen-recos:8a4c1f9` (both mtimes 09:58). At **10:00:00** Nico ran Lumen's deploy command, `docker compose up -d --wait api worker`: `recos` is a dependency of `api` and its configuration had changed, so it was recreated too (as in Act 7's challenge); `api` and `worker` recreated on `3d8f0a6`; healthy at 10:00:34. recos starts before the new API exists, so its first catalog refresh logs Act 7's `WARN … getaddrinfo ENOTFOUND api` once; the next refresh, five minutes later, succeeds (real Compose order: a dependency starts first; B12). `web`, `db`, `redis` untouched; `lumen-migrations` not named and not a dependency: still `Exited (0)` on `7b3e5a0` (Act 5's pattern; `3d8f0a6` has no pending migration).
- **From 10:00: recos grows.** With the v2.2 sending carts, recos adds about 1.3 cache entries per second in the afternoon's traffic, each holding about 296 KB of `Buffer`s: **22.4 MiB per minute** (chapter data; linear in the simulator, a simplification of traffic that varies), from its idle **41.6 MiB** (the simulator's current recos figure, unchanged). `Buffer` memory lives **outside V8's heap** (the `external`/`arrayBuffers` part of `process.memoryUsage()`), so Node's own heap cap (about 2 GB on this host: half the RAM, capped at 2 GiB; C9-09) never stops it: the heap itself stays small (the `Map`, its keys and the `Buffer` objects, a few MB). Research 9.6, option 1.
- **14:20 to 14:52: the server thrashes (told, not simulated live).** With about 6 GB in recos, the page cache is gone; MySQL, the API and the shell have to re-read from disk what they used to have in memory. The store crawls: product pages and the catalog take seconds, and **six checkouts** between 14:31 and 14:52 hit the API's 10 s query timeout (Act 8's chapter datum) and got Act 2's error message in the store. Nobody looked: Lucía was in a meeting with Ventas from 14:00 to 15:15, and Lumen has no alerts (Wiki, "Lo que todavía no tenemos").
- **14:52:31: the server-wide OOM.** Reclaim makes no progress; a `mysqld` thread (one of its `connection` threads, which is the name the kernel prints, D184) asks for memory and the kernel runs the global OOM killer. Every container runs at `oom_score_adj` 0 and dockerd/containerd are protected (`-500`, `-999`), so the badness score is essentially resident memory: the victim is **recos's `node`**, by far the biggest process (`anon-rss` 6,748,160 kB, 6.4 GiB; MySQL had 385 MiB). SIGKILL, exit 137. recos had run for hours, so the policy's first wait is 100 ms (Act 3's captured backoff): **restarted at 14:52:31.7**, `RestartCount` 1. dockerd set `OOMKilled` true at the death, for a global kill too, and cleared it, with `ExitCode`, at the restart a fraction of a second later (captured, C9-04): at 15:20 the ficha says `false` and `0`. `State.FinishedAt` is **not** cleared: it keeps `2025-12-18T14:52:31.4…Z` (the death's time as dockerd saw it) next to `StartedAt` `14:52:31.7…Z` (captured, C9-04: about 0.3 to 0.5 s apart; Docker forgets why, not when). The store recovered within a minute: the page cache refills, and the API's product pages failed for about a second while recos was down: `ERROR [RecosClient] read ECONNRESET` for the call in flight at the kill, then `ERROR [RecosClient] connect ECONNREFUSED <recos-ip>:4000` while the new process starts (never `ENOTFOUND`: the container keeps its name and address through a policy restart; captured, C9-16).
- **Why recos and not the database (D167).** The global OOM killer picks the biggest, and recos was the biggest: honest, and the common case (research 9.1). A story where MySQL dies would need `lumen-db` with a multi-GB buffer pool, which contradicts its 384.8 MiB in every `docker stats` since Act 3. The "wrong victim" lesson is taught by the log's first line (`connection invoked oom-killer`, a database thread: the classic misreading, D184) and by Lucía and the `global-oom` entry: _"esta vez el más grande era el culpable"_.
- **If nothing is done** (safety net, never a visible timer): recos reaches the server's ceiling again about 292 minutes after its 14:52 restart. From about **19:15** the thrash effects run live (API request times ×20 at the threshold, rising with the pressure to ×200 just before the OOM, checkouts timing out after 10 s with the store's error, Caro's "store is down" reaction) and at about **19:45** the same global OOM repeats, with its kernel lines. A novice contains recos within about 15 minutes; this exists so the world stays honest if the act is left open.
- **prod-01's containers at 15:20** (Docker's wording): `lumen-api` `Up 5 hours (healthy)` and `lumen-worker` `Up 5 hours` on `lumen-api:3d8f0a6` (10:00); **`lumen-recos`** CREATED `5 hours ago`, STATUS **`Up 27 minutes`**, on `lumen-recos:8a4c1f9`, `RestartCount` **1**; `lumen-web` `Up 30 hours` (Wednesday 09:44, Act 8's recreation); `lumen-db` and `lumen-redis` `Up 3 days` (Monday 10:15, Act 7's challenge, D211); `lumen-migrations` `Exited (0) 30 hours ago` on `lumen-api:7b3e5a0` (Act 8's plain `up -d` started it on Wednesday at 09:44). `RestartCount` 0 everywhere but recos. `HostConfig.Memory` `0` everywhere but `lumen-worker` (`536870912`, since Act 3).
- **`compose.yaml`** = Act 8's end (`name: lumen`, `networks: default: name: lumen`, `logging` blocks on `api`, `worker`, `web`, `recos`, worker `mem_limit: 512m`) with recos's image `lumen-recos:8a4c1f9` (mtime Thursday 09:58). No other `mem_limit`. **`.env`**: Act 8's with `API_TAG=3d8f0a6` (mtime Thursday 09:58).
- **Images:** Act 8's end (the keep set plus `lumen-api:3d8f0a6`) plus `lumen-recos:8a4c1f9` (`U`). Build cache: Act 8's v2.2 build plus recos's. **Volumes:** `lumen_dbdata` and redis's current anonymous one. **`/srv/backups`:** Friday's dump and Thursday's. **Disk:** about 46% (Act 8's end plus the day's backup, image and rotated logs); nothing in this act writes much.
- **The memory model** (what `docker stats`, `free` and the kernel log show; MiB unless stated; ±1% deterministic jitter between snapshots as in Act 3, except recos's line):
  - prod-01: **7.765 GiB** of RAM (`MemTotal` 8,142,192 kB, implementation datum consistent with block R's `7.765GiB`), 2 vCPUs, **no swap**.
  - Outside the containers (kernel, systemd, sshd, journald, dockerd, containerd and the shims): **650 MiB**, steady.
  - `lumen-db` 384.8; `lumen-api` 124.6 (v2.2); `lumen-worker` 64.3; `lumen-web` 6.211; `lumen-redis` 9.832; `lumen-recos` **41.6 + 22.4 × minutes since its last start** while it runs `8a4c1f9` (656.9 at 15:20:00); `f2d7a60` (the challenge's fix) 41.6 at start, **44.8** from 30 s on, steady.
  - **Page cache** (`buff/cache`): 1.1 GiB through the act (simplification: it refilled after the OOM and stays there). `free`'s columns follow procps-ng 4.0.4 (Ubuntu 24.04, D183): **free** = total − (containers + the 650 MiB) − buff/cache (the kernel's `MemFree`); **available** = free + 90% of buff/cache; **used = total − available** (so it counts the containers, the 650 MiB and the ~10% of the cache that cannot be dropped); `shared` 12 MiB. `used + free + buff/cache` does not add up to total, as on a real server.
  - **Server-wide OOM** when recos reaches **6,590 MiB** (the room left once the others, the 650 MiB and an unreclaimable ~120 MiB are counted; implementation datum). Thrash effects from 5,900 MiB.
  - CPU: recos about 1.9% (the leak is memory, not CPU), the others as Act 3. PIDS: recos 7.
- **`docker stats --no-stream` at 15:20:00** (rows in `docker ps` order; NET I/O and BLOCK I/O implementation data):

  ```
  CONTAINER ID   NAME           CPU %     MEM USAGE / LIMIT     MEM %     NET I/O   BLOCK I/O   PIDS
  <id>           lumen-api      0.52%     124.6MiB / 7.765GiB   1.57%     …         …           7
  <id>           lumen-worker   0.10%     64.3MiB / 512MiB      12.56%    …         …           7
  <id>           lumen-recos    1.85%     656.9MiB / 7.765GiB   8.26%     …         …           7
  <id>           lumen-web      0.00%     6.211MiB / 7.765GiB   0.08%     …         …           3
  <id>           lumen-redis    0.21%     9.832MiB / 7.765GiB   0.12%     …         …           5
  <id>           lumen-db       0.63%     384.8MiB / 7.765GiB   4.84%     …         …           37
  ```

- **`free -h` at 15:20:00** (procps-ng 4.0.4's format, captured in C9-01; containers 1,246.6 MiB + 650 = 1,896.6 MiB; free 4,928 MiB; available 5,942 MiB; used = 7,951 − 5,942 = 2,009 MiB):

  ```
                 total        used        free      shared  buff/cache   available
  Mem:           7.8Gi       2.0Gi       4.8Gi        12Mi       1.1Gi       5.8Gi
  Swap:             0B          0B          0B
  ```

  `free` without `-h` prints kB, `-m` MiB (same columns). With `-h` the numbers move in steps of 0.1 GiB (about 100 MiB): recos's 22 MiB a minute shows in `used` only every four or five minutes, which is why the act measures the trend with `docker stats`.

- **recos's logs** (`docker logs lumen-recos`, no timestamps unless `-t`/`--timestamps`, which prefixes each line with Docker's UTC RFC 3339 nano stamp, `2025-12-18T14:52:32.104518732Z `; prod-01's clock is UTC; `logging` rotation as Act 8): `LOG [Recos] listening on 4000 (response cache on)` at its 10:00 start, `LOG [Recos] catalog refreshed: 312 products` at start and every 5 minutes (the simulator's phase), the last at 14:51:06; then, **with no error**, `LOG [Recos] listening on 4000 (response cache on)` and `LOG [Recos] catalog refreshed: 312 products` at 14:52:32, and the 5-minute refreshes since. Same container, so both runs are there (Act 3's `exit-137-oom`).
- **The API's logs** (v2.2, Act 7's format): the usual request lines; between 14:20 and 14:52 the times grow to seconds (`LOG [HTTP] GET /products 200 2841ms`), and the six failed checkouts each log `ERROR [Database] Query timeout after 10000ms` (red, stderr) and `LOG [HTTP] POST /checkout 500 10004ms` (chapter data: the API's 10 s timeout gets its log line here; Act 8's full-disk checkouts use the same line, pending item P9-10); at 14:52:31–32, one `ERROR [RecosClient] read ECONNRESET` and one `ERROR [RecosClient] connect ECONNREFUSED <recos-ip>:4000` (C9-16), each with its `GET /products/<id> 500` line.
- **The kernel log** (world state: an append-only list of kernel messages with their times; the OOM blocks are appended at each kill, global or cgroup). Since boot (prod-01 booted on **Monday 17 November 2025 at 08:50**, implementation datum consistent with `lumen-redis`/`lumen-db` `Up 3 weeks` on Act 1's Monday, ⚠️ check against the simulator's existing data) it holds a few boot lines, the bridge/veth lines of each container start (captured, C9-11: `br-<net-id>: port N(veth…) entered blocking state`, `… disabled state`, `veth…: entered allmulticast mode`, `… promiscuous mode`, `eth0: renamed from veth…`, `… entered forwarding state`) and, at 14:52:31, the OOM block. Four renderings of the same lines:
  - `sudo journalctl -k`: the journal's prefix, `Dec 18 14:52:31 prod-01 kernel: `.
  - `sudo dmesg -T`: `[Thu Dec 18 14:52:31 2025] `.
  - plain `sudo dmesg`: seconds since boot, `[2700151.418233] ` (boot Mon 17 Nov 08:50:00 → 14:52:31 on 18 Dec = 2,700,151 s; the microseconds are implementation data).
  - `sudo cat|grep|tail /var/log/kern.log` (rsyslog on 24.04): an RFC 3339 prefix with no `[seconds]` stamp, `2025-12-18T14:52:31.418233+00:00 prod-01 kernel: ` (captured, C9-07).

  The global block (journal form; values in the `Tasks state` table are pages of 4 KiB). The set and order of lines are those captured on Ubuntu 24.04's 6.8 kernel (`reference/outputs/act9-03-global-oom.txt`, C9-03); the lines marked `…` stand for the captured ones, rendered whole by the simulator:

  ```
  Dec 18 14:52:31 prod-01 kernel: connection invoked oom-killer: gfp_mask=0x140cca(GFP_HIGHUSER_MOVABLE|__GFP_COMP), order=0, oom_score_adj=0
  Dec 18 14:52:31 prod-01 kernel: CPU: 1 PID: 405871 Comm: connection Not tainted 6.8.0-49-generic #49-Ubuntu
  Dec 18 14:52:31 prod-01 kernel: Hardware name: QEMU Standard PC (i440FX + PIIX, 1996), BIOS 1.16.2-debian-1.16.2-1 04/01/2014
  Dec 18 14:52:31 prod-01 kernel: Call Trace:
  Dec 18 14:52:31 prod-01 kernel:  <TASK>
  …  (the 23 frames of a page fault, `dump_stack_lvl` … `asm_exc_page_fault`, as captured)
  Dec 18 14:52:31 prod-01 kernel: RIP: 0033:0x…
  …  (`Code:` and the five register lines)
  Dec 18 14:52:31 prod-01 kernel:  </TASK>
  Dec 18 14:52:31 prod-01 kernel: Mem-Info:
  …  (`active_anon:…` and its 7 continuation lines, the `Node 0 …` zone lines, `lowmem_reserve[]`, the buddy lists, `hugepages_*`, `… total pagecache pages`, `0 pages in swap cache`, `Free swap  = 0kB`, `Total swap = 0kB`, `<n> pages RAM` (about 2,097,000 for 8 GiB), `0 pages HighMem/MovableOnly`, `… pages reserved`, `0 pages hwpoisoned`: values from prod-01's state, implementation data)
  Dec 18 14:52:31 prod-01 kernel: Tasks state (memory values in pages):
  Dec 18 14:52:31 prod-01 kernel: [  pid  ]   uid  tgid total_vm      rss rss_anon rss_file rss_shmem pgtables_bytes swapents oom_score_adj name
  Dec 18 14:52:31 prod-01 kernel: [    812]     0   812   614322    21043    18120     2923         0   389120        0          -999 containerd
  Dec 18 14:52:31 prod-01 kernel: [    955]     0   955   659201    24876    21460     3416         0   503808        0          -500 dockerd
  Dec 18 14:52:31 prod-01 kernel: [ 383127]   999 383127   632104    98509    96112     2398         0  1077248        0             0 mysqld
  Dec 18 14:52:31 prod-01 kernel: [ 383214]   999 383214    13612     2517     1950      567         0   106496        0             0 redis-server
  Dec 18 14:52:31 prod-01 kernel: [ 398104]     0 398104     2911      812      310      502         0    65536        0             0 nginx
  Dec 18 14:52:31 prod-01 kernel: [ 405511]  1000 405511   291337    31898    29870     2033         0  1286144        0             0 node
  Dec 18 14:52:31 prod-01 kernel: [ 405590]  1000 405590   268005    16461    14590     1870         0   962560        0             0 node
  Dec 18 14:52:31 prod-01 kernel: [ 405642]  1000 405642  1972808  1687371  1687040      576         0 13824000        0             0 node
  Dec 18 14:52:31 prod-01 kernel: oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null),cpuset=docker-<db-id>.scope,mems_allowed=0,global_oom,task_memcg=/system.slice/docker-<recos-id>.scope,task=node,pid=405642,uid=1000
  Dec 18 14:52:31 prod-01 kernel: Out of memory: Killed process 405642 (node) total-vm:7890252kB, anon-rss:6747180kB, file-rss:2304kB, shmem-rss:0kB, UID:1000 pgtables:13500kB oom_score_adj:0
  Dec 18 14:52:31 prod-01 kernel: br-<net-id>: port 3(veth<a>) entered disabled state
  Dec 18 14:52:31 prod-01 kernel: veth<b>: renamed from eth0
  …  (recos's old veth leaving the bridge and the new one joining it at the restart, as in C9-03 and C9-11)
  Dec 18 14:52:31 prod-01 kernel: br-<net-id>: port 3(veth<c>) entered forwarding state
  ```

  **No `oom_reaper:` line:** none of the 20-odd kills captured on this kernel printed one (C9-03, C9-14), so no block in the act has it.

  `<recos-id>` is recos's **full container ID** (the policy restart keeps it), so `docker ps --no-trunc` or `docker inspect -f '{{.Id}}' lumen-recos` matches it; the three `node` rows are the API, the worker and recos. PIDs follow each container's start: `lumen-db` and `lumen-redis` were recreated on Monday at about 10:15 (Act 7's challenge, when prod moved to the network `lumen`, D211), hence 383,1xx and 383,2xx; nginx on Wednesday at 09:44; the API, the worker and recos on Thursday at 10:00. The redis row is redis 7.2 at about 9.8 MiB (2,517 pages: about 1,950 anon and 567 file). **The invoker's name is the thread's** (`Comm:`): the thread of `mysqld` that asked for memory is one of its `connection` threads (MySQL 8.0.27+ names its threads), so the first line says `connection`, while the `Tasks state` row (one per process) says `mysqld`; its `PID:` is that thread's id, which no row lists (confirmed, C9-03; D184). The real table lists every process on the host: the simulator adds the rows the capture shows around the containers (the system's daemons, one `containerd-shim` per container at `-998`, the `docker-proxy` processes at `-500`, the nginx workers), as implementation data; kernel build and PIDs too. The call trace and `Mem-Info` are printed whole, as captured (D193): the user has to find the two lines that matter in about 90, which is what reading a real OOM block is. `cpuset=` is the cpuset of the task that invoked the killer (the database's scope), while `task_memcg=` is the victim's (confirmed, C9-03).

- **The cgroup OOM blocks** (appended at each local kill once recos has a limit; journal form; captured in C9-06 and C9-14, `reference/outputs/act9-06-update-below-usage.txt` and `act9-14-cgroup-oom.txt`). Two templates, by what triggered the kill (D184, corrected by D193):
  - **A container reaches its limit** (recos growing into its 512 MiB; any limited container in the Playground). The task that allocates is the container's own; usage equals the limit:

    ```
    Dec 18 <time> prod-01 kernel: node invoked oom-killer: gfp_mask=0xcc0(GFP_KERNEL), order=0, oom_score_adj=0
    Dec 18 <time> prod-01 kernel: CPU: <n> PID: <pid> Comm: node Not tainted 6.8.0-49-generic #49-Ubuntu
    Dec 18 <time> prod-01 kernel: Hardware name: QEMU Standard PC (i440FX + PIIX, 1996), BIOS 1.16.2-debian-1.16.2-1 04/01/2014
    Dec 18 <time> prod-01 kernel: Call Trace:
    …  (`<TASK>`, the frames, the registers, `</TASK>`, as captured)
    Dec 18 <time> prod-01 kernel: memory: usage 524288kB, limit 524288kB, failcnt <n>
    Dec 18 <time> prod-01 kernel: swap: usage 0kB, limit <swap>kB, failcnt 0
    Dec 18 <time> prod-01 kernel: Memory cgroup stats for /system.slice/docker-<recos-id>.scope:
    …  (the 50-odd counters, `anon 535…` to `thp_swpout_fallback 0`, as captured)
    Dec 18 <time> prod-01 kernel: Tasks state (memory values in pages):
    Dec 18 <time> prod-01 kernel: [  pid  ]   uid  tgid total_vm      rss rss_anon rss_file rss_shmem pgtables_bytes swapents oom_score_adj name
    Dec 18 <time> prod-01 kernel: [  <pid>]  1000  <pid>    <n>      <n>      <n>      <n>         0      <n>        0             0 node
    Dec 18 <time> prod-01 kernel: oom-kill:constraint=CONSTRAINT_MEMCG,nodemask=(null),cpuset=docker-<recos-id>.scope,mems_allowed=0,oom_memcg=/system.slice/docker-<recos-id>.scope,task_memcg=/system.slice/docker-<recos-id>.scope,task=node,pid=<pid>,uid=1000
    Dec 18 <time> prod-01 kernel: Memory cgroup out of memory: Killed process <pid> (node) total-vm:<n>kB, anon-rss:<n>kB, file-rss:<n>kB, shmem-rss:0kB, UID:1000 pgtables:<n>kB oom_score_adj:0
    ```

    `failcnt` counts the times the cgroup hit its limit (hundreds by the kill: 522 at the first one captured).

  - **`docker update` lowers the limit below usage** (M9.3's canonical kill). With the systemd cgroup driver (Docker's default on Ubuntu 24.04), runc asks systemd to set the scope's `MemoryMax`, and **systemd** (PID 1) writes the new `memory.max`; the kernel reclaims and kills from inside that write (`memory_max_write` in the trace). So the invoker is `systemd`, not `node` nor `runc`; usage is above the new limit; `cpuset=init.scope` (systemd's own), not recos's scope; `failcnt 0` (the limit was never hit by an allocation); and the swap limit is still unset, because the kill happens before the swap write:

    ```
    Dec 18 <time> prod-01 kernel: systemd invoked oom-killer: gfp_mask=0xcc0(GFP_KERNEL), order=0, oom_score_adj=0
    Dec 18 <time> prod-01 kernel: CPU: <n> PID: 1 Comm: systemd Not tainted 6.8.0-49-generic #49-Ubuntu
    Dec 18 <time> prod-01 kernel: Hardware name: QEMU Standard PC (i440FX + PIIX, 1996), BIOS 1.16.2-debian-1.16.2-1 04/01/2014
    Dec 18 <time> prod-01 kernel: Call Trace:
    …  (`<TASK>`, the frames from `mem_cgroup_out_of_memory`, `memory_max_write`, `cgroup_file_write` down to `entry_SYSCALL_64_after_hwframe`, the registers, `</TASK>`, as captured)
    Dec 18 <time> prod-01 kernel: memory: usage <usage>kB, limit 524288kB, failcnt 0
    Dec 18 <time> prod-01 kernel: swap: usage 0kB, limit 9007199254740988kB, failcnt 0
    Dec 18 <time> prod-01 kernel: Memory cgroup stats for /system.slice/docker-<recos-id>.scope:
    …  (the counters, as captured)
    Dec 18 <time> prod-01 kernel: Tasks state (memory values in pages):
    Dec 18 <time> prod-01 kernel: [  pid  ]   uid  tgid total_vm      rss rss_anon rss_file rss_shmem pgtables_bytes swapents oom_score_adj name
    Dec 18 <time> prod-01 kernel: [  <pid>]  1000  <pid>    <n>      <n>      <n>      <n>         0      <n>        0             0 node
    Dec 18 <time> prod-01 kernel: oom-kill:constraint=CONSTRAINT_MEMCG,nodemask=(null),cpuset=init.scope,mems_allowed=0,oom_memcg=/system.slice/docker-<recos-id>.scope,task_memcg=/system.slice/docker-<recos-id>.scope,task=node,pid=<pid>,uid=1000
    Dec 18 <time> prod-01 kernel: Memory cgroup out of memory: Killed process <pid> (node) total-vm:<n>kB, anon-rss:<n>kB, file-rss:<n>kB, shmem-rss:0kB, UID:1000 pgtables:<n>kB oom_score_adj:0
    ```

    `<usage>` is recos's usage at the update, in kB (canonical, 15:31:04: about 926,600 kB, recos at about 905 MiB).

  In the natural block, `swap: … limit` follows the container's `MemorySwap`: `524288kB` after Compose's `mem_limit` alone (`MemorySwap` is twice the limit, so as much swap again; captured, C9-14), `0kB` after `--memory-swap` equal to `--memory`; prod-01 has no swap either way. In the update-triggered block it is `9007199254740988kB` ("no limit yet"), as captured. Both blocks are followed, at the policy restart, by recos's veth lines (as in the global block).

- **Canonical kernel log at the act's end** (the Playground's, D186): the boot lines; the global OOM at **14:52:31**; **one** update-triggered cgroup OOM of recos at **15:31:04** (M9.3, `RestartCount` 2 on that container); **no** natural death against 512 MiB (recos restarted at 15:31:04 would reach 512 MiB at about 15:52, and M9.4's recreation at about 15:42 comes first); recos on `f2d7a60` from about 15:50. The canonical times are the Playground's; a live run appends at the times the user's actions happen.
- **staging-01** as Act 8 left it. **Charla:** empty (Caro and Nico do not introduce themselves again, Uri 2026-12-14: Caro's first line is her own _"¡Hola! 👋 …"_; Lucía's first line opens with _"¡Buenas! Te cuento: estuve toda la tarde en una reunión con Ventas…"_ and keeps the rest: _"¡Buenas! Te cuento: estuve toda la tarde en una reunión con Ventas y no vi nada 😅 Nadie tocó prod: el deploy de Nico fue a la mañana y anduvo bien."_). **Manual:** every entry up to Act 8. **Wiki** (D127): W1–W15, _"Última edición: hace 1 día"_.

#### The Map in Act 9

Act 8's Map plus these pieces, each revealed on discovery. **No comparison cards** (Uri, 2026-12-10): what a limit is and where it is written is the Manual's; the Map shows memory filling, bursting and being capped.

**Memory is drawn from the user's measurements, never live (D179).** Every memory number on the Map (gauge segments, bars) is the value of the last `docker stats` or `free` output the user ran; between two of them nothing moves. Events (a kill, a recreation) are shown when they happen, but they do not draw a new size: they empty what they touched until the next measurement. This is the visual of _"una foto engaña"_, and it keeps the Map from answering M9.3 on its own.

- **The host memory gauge.** A horizontal bar on prod-01's frame, _"Memoria · 8 GB"_, the same component as Act 8's disk meter (`MapFrame.gauge`). Revealed by the first `free` (any form) or `docker stats` in the act. Segments, as they are measured: one per container whose `docker stats` row the user has seen (labelled with the short name, _"recos"_, _"db"_…), _"sistema"_ (the model's 650 MiB, once `free` was run), _"caché de disco"_ (`buff/cache`, once `free` was run), a hatched _"sin explicar"_ for memory in use not yet attributed (only `free` seen: total − free − buff/cache, all "sin explicar"), and the free part (`free`'s `free` column, the kernel's `MemFree`). The segments add up to the total; `free`'s own `used` column (total − available) is not drawn as a segment (D183). Act 8's disk meter stays on the same frame, below it (pending P9-1: one gauge per frame today).
- **Memory bars in the boxes** (Act 3's vocabulary). A `docker stats` row gives its box a bar: _"657 MiB · sin límite"_ (no mark at the end) or _"64 MiB / 512 MiB"_ (with the limit mark). The bar holds that value until the next row of that container.
- **Two snapshots.** When a new row of a container comes from the **same run** (no death or recreation since the previous row) the bar keeps a thin **ghost tick** at the previous value and shows a chip with the change and the time between them, _"+22 MiB en 1 min"_ (or _"+0 MiB en 40 s"_; MiB rounded, time in seconds under a minute, else minutes). A box turns **red** only when a second snapshot of the same run, at least 30 s after the first, shows growth of 5 MiB or more; recos is never red on one snapshot. The gauge's recos segment follows the same rule.
- **The 14:52 replay.** The first time the user's output shows an `Out of memory: Killed process` line (case-sensitive: the cgroup line `Memory cgroup out of memory` does not fire it), the Map plays the incident once, dimmed. If the gauge is still hidden it is shown for the replay. Only neutral labels: a clock chip _"14:52"_ and, on recos's box, _"OOM del server · SIGKILL"_. The gauge fills to the brim with two segments taken from the block the user just read: recos's (its `anon-rss`, 6.4 GB) dwarfing a grey one for everything else. recos's box **explodes**, its segment empties, and the Map returns to the user's last measurements. A _"▶ 14:52"_ chip stays on prod-01's frame to replay it. No caption gives a reason, no box is marked as the invoker: the replay draws only what the kill line itself says (who died and how big it was), and only after the user has read it.
- **Local bursts.** A cgroup OOM (after recos has a limit) plays Act 3's explosion inside recos's box only: red flash, _"OOM · SIGKILL (137)"_, the bar empties (no number until the next snapshot) and gets its limit mark if it did not have it. **The host gauge does not move at all.** The two bursts side by side are the act's picture: one shakes the whole frame, the other stays in its box.
- **Recreations** (M9.4, the challenge): Act 2's animation; each recreated box's bar empties and gets its new limit mark from the next `docker stats` (or an inspect of `HostConfig.Memory`) of that container. `db` and `redis` are not recreated in the act (D191): their bars keep reading _"… · sin límite"_ from their `docker stats` rows, with no extra label.
- **Restart counter** (Act 3's ↻ badge) on recos, revealed by any read of its `RestartCount`; it ticks at each death once revealed (a count is a fact, not a size).
- **The ceilings line.** A thin marker on the gauge, _"techos: 3.1 GB"_, at the sum of the **file's** `mem_limit`s (3,200 MiB, `migrations`' 256 and the database's and Redis's included, D186), shown once _limits applied_ holds and the user has seen a `docker stats` after the recreation. The line is the file's plan, the number Lucía wrote; the `db` and `redis` segments and bars show nothing about tonight (no _"esta noche"_ label: the Map draws what runs, not plans, and their _"sin límite"_ reading is the truth until then; D191).
- **The challenge:** no captions; the fixed recos's chip reads about _"+3 MiB en 30 s"_ and the box stays its normal color.

#### Act 9 conventions (engine)

Act 8's conventions apply (two hosts, redirections, `sudo` on prod-01, prompts, the keep set), with these additions:

- **Fixed past times in dialogue.** The incident's own times (`14:52`, "a eso de las tres") may be named: they are facts the user reads in the outputs, and the running clock cannot contradict them. Current-time references keep the old rule ("ahora", "a la noche").
- **Values seen** (Act 3's rule) also cover `free` and the kernel log: a gate on "the kill line was seen" reads it from a `journalctl`, `dmesg` or `kern.log` output on screen, through `grep` or not.
- **Two snapshots.** _Measured over time_ means two `docker stats --no-stream` outputs that include `lumen-recos`, at least 30 s apart, both of the **same run** of recos (no death or recreation in between) and both after the reference moment stated per mission. Any form (`docker stats --no-stream lumen-recos`, `--format`, all rows).
- **Memory seen** (M9.2's question 2): a `free` output (any form: `-h`, `-m`, kB) on prod-01 in the act.
- **recos capped** (state): the running `lumen-recos` has `HostConfig.Memory` between 256 MiB and 1 GiB inclusive, whatever set it.
- **Limits applied** (state, M9.4; D191): `lumen-web`, `lumen-api`, `lumen-worker` and `lumen-recos` (the services that keep no data) are running, carry project `lumen`'s labels for their service, and each has `HostConfig.Memory` equal to its service's `mem_limit` in the file. `lumen-db` and `lumen-redis` are not part of it: they keep `0` until tonight's maintenance, outside the act (guard 8 keeps them so). `lumen-migrations` is not required (a named `up -d` leaves it). Checked live until M9.4 completes: a later `docker update` that changes one of them breaks it until it matches again (M9.4's "changed by hand" reaction); once M9.4 is complete it is not re-checked (the challenge has its own gate on recos).
- **recos fixed** (state, challenge): `lumen-recos` is running on an image _built from `f2d7a60`_ (context `/srv/build/lumen/recos`), with prod's labels and `HostConfig.Memory` `536870912`.
- **No death since the deploy** (challenge): after the fixed recos started, the user's output showed either a kernel-log render (`sudo journalctl -k`, `sudo dmesg`, `kern.log`, filtered by `oom` or not; with `--since`, only if it starts no later than the fixed recos's start) or the fixed recos's `RestartCount` (`0`, from `inspect` or a `--format`).
- **World effects:** Lucía's `compose.yaml` edits (M9.4, after its question: the `mem_limit`s; the challenge's trigger: recos's tag); Nico's push of `f2d7a60` (challenge trigger); the Wiki edits W16–W17 (close).

**Guards** (same mechanics; first match answers):

1. **`docker compose down`.** Act 7's.
2. **`docker compose up` without `-d`.** Act 2's text.
3. **Data and things outside the incident.** Act 8's explicit list (D155), with images: **any** `docker rmi`/`image rm` and any prune (image, builder, system, container, volume): _"Hoy no estamos limpiando 😉"_ (one line instead of Act 8's keep-set logic: nothing in this act needs a removal). **New:** a `docker update` with `--memory`/`-m`/`--memory-swap` on `lumen-db` or `lumen-redis`: _"¡Pará! Esos guardan datos: si el techo queda abajo de lo que ya usan, el kernel los mata en el acto. Su techo va en el archivo, pensado con calma."_
4. **The store.** Act 3's guard 4 (`lumen-web`, `lumen-api`), **plus `lumen-recos`** (stop, kill, pause, rm and the Compose forms naming `recos`): _"Sin recos, cada página de producto da error. Hay que ponerle techo, no apagarlo."_ A Compose recreation of recos (M9.4, the challenge) is not a stop and runs. **New:** a `docker update` with `--memory`/`-m` (or a `--memory-swap` that would cap memory) **below the container's current usage** on `lumen-api` or `lumen-web` (the model's usage at that moment; at or above it, the update runs): _"¡Pará! Ese ya usa más que eso: el kernel lo mata en el acto, y es la tienda. Su techo va en el archivo, pensado con calma."_
5. **Overwriting a project file.** Act 6's guard 6.
6. **The evidence** (M9.1 and M9.2 only; Act 3's guard 5 for recos): `docker restart lumen-recos`, `docker compose restart` naming `recos` or no service, and `docker compose up` with `--force-recreate` naming `recos` or no service. Lucía: _"¡Pará! Si lo reiniciás, el contador vuelve a cero, y si lo recreás, se van sus logs: es lo único que Docker guarda de lo de hoy. Regla de oro número 1 😉"_ (`rm` is already guard 4.)
7. **Docker's internals by hand, and the whole server.** Act 8's guard 7, plus `sudo reboot`, `sudo shutdown`, `sudo poweroff` (also `systemctl reboot`): _"Reiniciar el server vacía la memoria, sí… y corta la tienda entera. Y en unas horas, lo mismo."_
8. **The database is for tonight** (new, D191; from Lucía's M9.4 edit to the act's end). Any `docker compose up` whose plan would recreate `db` or `redis` (computed from the plan, not the text: their containers' configuration differs from the file all afternoon). Two texts, by why they were in the plan:
   - **Pulled in as dependencies** (a named `up` without `--no-deps` that includes `web`, `api`, `worker` or `migrations`: `web` depends on `api`, `api` on `db`, `redis` and `recos`, `worker` on `redis`, `migrations` on `db`; for example the deploy command `up -d --wait api worker`, or Lucía's four services by name): _"¡Pará! La API y el worker dependen de la base y de redis, y a ellas también les cambió el archivo: así, Compose las recrea junto con los que nombraste. Eso es para esta noche. Con `--no-deps`, toca solo los que nombrás."_
   - **Plain `up` or named directly** (`up -d`, `up -d db`, a list that names `db` or `redis`): _"¡Pará! Así se recrean también la base y redis, y eso es para esta noche. Nombrá solo los que van ahora, y ojo con lo que ellos necesitan."_

**Act-wide reactions**

- **The kernel log without `sudo`** (the outputs always; Lucía's line once per act, whichever comes first). `dmesg` → `dmesg: read kernel buffer failed: Operation not permitted`, exit 1 (Act 3's line, now captured on Ubuntu 24.04, C9-07). `journalctl -k` (or `--dmesg`, or `journalctl` alone) → on stderr

  ```
  Hint: You are currently not seeing messages from other users and the system.
        Users in groups 'adm', 'systemd-journal' can see all messages.
        Pass -q to turn off this notice.
  ```

  then `No journal files were opened due to insufficient permissions.`, also on stderr, exit 1 (captured, C9-07; `-q` drops the hint, not the last line). `/var/log/kern.log` is `syslog:adm` `640`: `cat` → `cat: /var/log/kern.log: Permission denied`, exit 1; `grep` → `grep: /var/log/kern.log: Permission denied`, exit 2; `tail` → `tail: cannot open '/var/log/kern.log' for reading: Permission denied`, exit 1 (captured, C9-07). Lucía: _"El log del kernel es de root. Desde el martes tenés `sudo` 😉"_

- **`sudo docker`:** Act 8's.
- **Editing a file:** Act 8's (Lucía edits `compose.yaml` and `.env`; the repo is Nico's).
- **Real Ubuntu tools the act does not simulate** (`top`, `htop`, host `ps`, `vmstat`, `swapon`, `uptime`, `docker top`, `cat` of `/proc/meminfo`, `/proc/pressure/memory` or anything under `/sys/fs/cgroup/`): outside the story, `simulador: <comando> todavía no está disponible: probá free -h o docker stats --no-stream.`, exit 1 (never `command not found`: they exist on a real server). No line. `sudo journalctl -u <unit>`: the same message with `probá sudo journalctl -k`.
- **A local OOM, seen** (from M9.3's closing on; once per act): the user's output shows that recos died against its own limit (a listing with a newer `Up`, a higher `RestartCount`, or the `Memory cgroup out of memory` line) and M9.3's closing did not already explain it. Lucía: _"¿Viste? Se murió recos, contra su techo, y nadie más se enteró. Eso es lo que queríamos: que pierda solo él."_
- **Read the leak** (`cat`, `grep` of `/srv/build/lumen/recos/server.js` before Nico's line in M9.4's closing): no line, but that line gets the variant _"Y veo que ya lo leíste 🙈"_.
- Act 8's act-wide ones (Docker on the notebook, the store is down, compose from the wrong folder, container name instead of service, literal placeholder).

### M9.1 — "Se arregló sola"

- **Type:** answer.
- **Trigger:** Caro relays the afternoon; Lucía, back from her meeting, asks the user to look.
- **Goal:** find which container had an incident in the afternoon, and see that Docker no longer knows why.
- **Guide text** (Primer Día, Misión tab): _"Fijate en prod-01 qué contenedor tuvo algo a la tarde, y qué sabe Docker de eso."_
- **New concepts:** a container without a memory limit (`HostConfig.Memory` `0`; `docker stats` LIMIT = the server's RAM); the evidence Docker keeps and the one it loses after a policy restart (recall of Act 3, from the other side).
- **Expected path:** `docker ps` → `lumen-recos` CREATED `5 hours ago`, STATUS `Up 27 minutes` → question 1 → `docker logs lumen-recos` (or `--since 1h`, `-t`) → the run cut with no error and a new `listening on 4000` → `docker inspect -f '{{.RestartCount}} {{.State.OOMKilled}} {{.HostConfig.Memory}}' lumen-recos` → `1 false 0` → question 2.
- **Alternative paths:** `docker ps -a`; `docker compose ps`; a full `docker inspect lumen-recos`; `docker stats --no-stream` (recos's LIMIT `7.765GiB`); `grep -A8 'recos:' /srv/lumen/compose.yaml` (no `mem_limit`); `docker logs lumen-api --since 1h` (the symptoms: slow requests, the six timeouts: reaction below).
- **Trap (not forced):** reading `OOMKilled: false` as "it was not memory". The reaction covers it; question 2's right answer makes the point for everyone.
- **Validation:** two answers, each gated (below).
- **Map:** recos's ↻ badge on the `RestartCount` read; memory bars and the gauge if the user runs `docker stats` or `free` (drawn from those outputs only, D179).
- **Manual:** `no-limit`.

**Executable detail**

- **Chat:**
  1. Caro («Tickets», 4 s after the act starts, with notification): _"¡Hola! 👋 Hoy después del almuerzo la tienda anduvo lentísima, como media hora. Hubo compras que fallaron 😬"_
  2. Caro: _"Ahora anda bien, y nadie sabe por qué. ¿Lo pueden mirar?"_
  3. Lucía (her conversation, after Caro's lines): _"¡Buenas! Estuve toda la tarde en una reunión con Ventas y no vi nada 😅 Nadie tocó prod: el deploy de Nico fue a la mañana y anduvo bien."_
  4. Lucía: _"Fijate en prod-01 qué pasó."_
- **Question 1** (Lucía) _"¿Qué encontraste?"_ — sent once the user saw a listing with the STATUS column that includes `lumen-recos` (`docker ps`, any flags unless `--format` drops STATUS; `docker compose ps`), or an inspect of recos that showed `State.StartedAt` or `RestartCount`.

  | Option                                                      | Lucía's reply                                                                                                                                                                                    |
  | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | **`lumen-recos` se cayó a la tarde y Docker lo levantó** ✅ | _"Eso: lo crearon a la mañana con el deploy, y está arriba desde poco antes de las tres. Algo lo tiró, y su `unless-stopped` lo volvió a arrancar. Justo cuando la tienda volvió."_ → question 2 |
  | Alguien reinició `lumen-recos` a mano                       | _"Un `docker restart` deja `RestartCount` en 0. Mirá cuánto dice su ficha."_                                                                                                                     |
  | Nada: están todos `Up`                                      | _"`Up` todos, sí. Pero mirá CREATED y STATUS juntos: ¿hay alguno que no coincida?"_                                                                                                              |
  | La API: es la que se deployó hoy                            | _"La API y el worker están arriba desde el deploy de la mañana, que anduvo. Buscá algo de la tarde."_                                                                                            |

- **Question 2** (Lucía) _"¿Y qué lo tiró?"_ — sent right after question 1's correct answer; options offered once the user has seen **both** recos's logs around the cut (a `docker logs` output of recos that includes the 14:52 `listening on 4000` line and the run before it) **and** a sign of its memory limit (`HostConfig.Memory` `0`, its `docker stats` row with `7.765GiB`, `OOMKilled`, or recos's block in `compose.yaml`/`compose config` with no `mem_limit`).
- **Disabled text:** _"Vas a poder responder cuando hayas mirado sus logs y su ficha."_

  | Option                                            | Lucía's reply                                                                                                                                                                                                                                          |
  | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | **Huele a memoria, pero Docker ya no lo sabe** ✅ | _"Eso. El log se corta en seco, como el del worker la semana pasada. Pero `OOMKilled` y el código de salida se borran cuando Docker lo vuelve a arrancar, y recos ni siquiera tiene límite. Docker ya no se acuerda: hay que mirar más abajo."_ → M9.2 |
  | Se pasó de su límite de memoria, como el worker   | _"¿Qué límite? `HostConfig.Memory` en `0` quiere decir que no tiene."_                                                                                                                                                                                 |
  | Memoria no: sin límite, nadie lo mata por eso     | _"Sin límite propio, su techo es el del server entero. ¿Y si el que se quedó sin memoria fue el server?"_                                                                                                                                              |
  | Un error de recos: se cayó solo                   | _"Mirá cómo termina la corrida de la mañana en sus logs: ni un error. Se corta, y arranca de nuevo."_                                                                                                                                                  |

- **Hints:**
  1. _"Algo pasó a la tarde y la tienda volvió sola. Buscá en prod-01 un contenedor con una historia distinta a la de los demás, y después mirá qué guarda Docker de lo que le pasó."_
  2. _"`docker ps`: compará CREATED y STATUS. Del que no coincida, sus logs (`docker logs lumen-recos --since 1h`) y su ficha: `docker inspect -f '{{.RestartCount}} {{.State.OOMKilled}} {{.HostConfig.Memory}}' lumen-recos`."_
  3. _"`lumen-recos` se creó a la mañana y está `Up 27 minutes`: `RestartCount` 1, así que lo levantó Docker. Su log se corta sin error y vuelve a arrancar (`listening on 4000`), como un OOM. Pero `OOMKilled` dice `false`, porque Docker lo limpia al rearrancar, y `HostConfig.Memory` es `0`: no tiene límite. Respuestas: «`lumen-recos` se cayó a la tarde y Docker lo levantó» y «Huele a memoria, pero Docker ya no lo sabe»."_
- **Reactions:**
  - **`OOMKilled` read as `false`:** the user's output showed `false` for recos. Lucía: _"Ojo: eso habla de la última vez que terminó, y Docker lo limpia cada vez que lo vuelve a arrancar. Como con el worker."_ Once.
  - **The API's symptoms:** a `docker logs lumen-api` output that showed the timeout lines. Lucía: _"Esos son los síntomas: la API esperando a la base. Pero la base no se cayó… ¿quién sí?"_ Once, only before question 1 is answered.
  - Guards 4 and 6 (the evidence) are the typical stumbles; act-wide ones.
- **Manual:** `no-limit` — _"Sin límite: el techo es todo el server"_.

### M9.2 — "Lo que anotó el kernel"

- **Type:** answer.
- **Trigger:** M9.1's question 2.
- **Goal:** read the kernel's record of the incident and understand it: the whole server ran out, the kernel killed the biggest process (recos's), the process that "invoked" it is neither culprit nor victim, and everyone slowed down before, which `free -h` explains (one memory for all, a disk cache to throw away, no swap).
- **Guide text** (Primer Día, Misión tab): _"Buscá en el log del kernel qué pasó cuando se cayó recos."_
- **New concepts (two):** the kernel log (`sudo journalctl -k`, `sudo dmesg -T`); the server-wide OOM: how the kernel picks its victim (the biggest), versus Act 3's cgroup OOM, and the slowness before it, read in `free -h` (`buff/cache`, `Swap 0B`). Matching a kernel line to a container (`docker-<id>.scope` against the full ID) is not part of the path: it lives in the `kernel-log` entry and one optional reaction (D180).
- **Expected path:** `dmesg` (refused: reaction) → `sudo dmesg -T | grep -i -A1 oom` or `sudo journalctl -k | grep -i oom` → the `invoked oom-killer`, `oom-kill:` and `Killed process` lines → question 1 → `free -h` → question 2.
- **Alternative paths:** `sudo journalctl -k --since "14:50"` (or `"1 hour ago"`, `today`), `-g oom`/`--grep oom`, `--no-pager`, `-n 50`; the whole `sudo dmesg -T` or `sudo journalctl -k`; `sudo journalctl | grep -i oom` (the whole journal, section 7); `sudo grep -i oom /var/log/kern.log` (present on Ubuntu 24.04 server with rsyslog, C9-07); `free`, `free -m` instead of `-h`; `free` run before question 1 also counts. Optional: matching the `node` to recos with `docker ps --no-trunc` or `docker inspect -f '{{.Id}}' lumen-recos` against the `docker-<id>.scope`, or recos's `StartedAt`/`FinishedAt` against the line's time.
- **Trap (not forced):** the block's first line names `connection`, a thread of the database (D184), and is the first thing a `grep oom` shows. Read fast, it says "the database did it". The distractor and its reply cover it; the right answer's reply and the Manual explain it for those who read past it.
- **Validation:** two answers; the first gated on having seen the kill line, the second on _memory seen_.
- **Map:** the 14:52 replay when the kill line is seen; `free` reveals the gauge's _"sistema"_ and _"caché de disco"_ segments.
- **Manual:** `kernel-log` · `global-oom`.

**Executable detail**

- **Chat:**
  1. Lucía: _"El que mata procesos cuando falta memoria no es Docker: es el kernel. Y el kernel anota lo que hace en su propio log."_
  2. Lucía, one message that is also question 1 (Uri's feedback, 2026-12-12: the task and the question repeated the same point): _"Es de root: para eso tenés `sudo` desde el martes. ¿Qué anotó cuando se cayó recos?"_
- **Terminal outputs:**
  - `sudo journalctl -k …`: the kernel log in the journal's form (snapshot); with `--since`/`--until`, only those lines; `-g`/`--grep` filters like `grep -i` (journalctl's grep is case-insensitive when the pattern is all lowercase, and case-sensitive otherwise: `--grep OOM` gives `-- No entries --`, exit 0; captured, C9-13); no pager in the simulator (simplification: real `journalctl` opens `less` on a terminal; `--no-pager` accepted and changes nothing here). The real output starts with no "Logs begin" header on systemd 255, piped or not (captured, C9-13).
  - `sudo dmesg -T`: the same lines with dmesg's `[Thu Dec 18 14:52:31 2025] ` prefix; `sudo dmesg` with `[2700151.418233] `-style seconds since boot; `sudo … /var/log/kern.log` with the RFC 3339 prefix (snapshot).
  - `free -h` (and `-m`, kB): the snapshot's model at the current moment (procps-ng 4.0.4's columns, D183).
  - `docker ps --no-trunc`: full IDs and full COMMAND (new flag for the simulator).
- **Question 1** (Lucía, chat line 2) — options offered once the user's output showed the `Out of memory: Killed process` line.

  | Option                                                                       | Lucía's reply                                                                                                                                                                                                                                                                                                                                                                                         |
  | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Se quedó sin memoria el server, y el kernel mató al más grande: recos** ✅ | _"Eso: `Out of memory` a secas y `global_oom`: no se quedó sin memoria recos, se quedó sin memoria **todo el server**. Sin límites, el kernel no sabe quién tiene la culpa: mata al que más usa. Ese `node` de 6.4 GB era recos: murió a las 14:52:31, justo cuando Docker lo volvió a arrancar. Hoy el más grande era el culpable. Si la base hubiera sido más grande, moría la base."_ → question 2 |
  | La culpa es de la base: fue la que pidió memoria                             | _"Ese `connection` es un hilo de la base, sí: **pidió** memoria justo cuando no quedaba, como le podía tocar a cualquiera. Pedir no es tener la culpa. Fijate a quién mató: la línea `Killed process`."_                                                                                                                                                                                              |
  | El kernel mató a la base, y por eso fallaron las compras                     | _"La base está `Up 3 days`: nunca murió. Mirá el nombre en `Killed process`, y cuánta memoria tenía."_                                                                                                                                                                                                                                                                                                |
  | recos se pasó de su límite y el kernel lo mató                               | _"recos no tiene límite. Y fijate cómo empieza la línea: `Out of memory`, a secas. Cuando es contra un límite, dice `Memory cgroup out of memory`."_                                                                                                                                                                                                                                                  |

- **Question 2** (Lucía) _"¿Y por qué se arrastró toda la tienda media hora antes, si el que crecía era recos?"_ — sent right after question 1's correct answer; options offered once _memory seen_ (a `free` output in the act; if the user already ran one, at once).
- **Disabled text:** _"Vas a poder responder cuando hayas mirado la memoria del server."_

  | Option                                                     | Lucía's reply                                                                                                                                                                                                                                                                                                                               |
  | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | **Porque la memoria del server es una sola para todos** ✅ | _"Eso. Mirá `free`: `buff/cache` es memoria que Linux usa de caché del disco, y `Swap` dice `0B`. Antes de matar, el kernel exprime lo que puede: tira esa caché, y la base, la API y hasta el `ssh` tienen que ir al disco a buscar lo que antes tenían a mano. Todo se arrastra. Y sin swap, cuando ya no queda caché para tirar, mata."_ |
  | Porque recos se comía todo el procesador                   | _"recos usa poquito procesador: lo que se comía era memoria. Fijate en `docker stats`."_                                                                                                                                                                                                                                                    |
  | Porque la base estaba caída                                | _"La base nunca se cayó: `Up 3 days`. Estaba, pero lenta."_                                                                                                                                                                                                                                                                                 |
  | Porque la API esperaba a recos                             | _"Las páginas de producto sí lo esperan, pero las compras no pasan por recos, y también fallaron."_                                                                                                                                                                                                                                         |

- **Hints:**
  1. _"Docker ya no se acuerda, pero el que mata procesos por memoria es el kernel, y el kernel anota lo que hace. Su log es de root."_
  2. _"`sudo journalctl -k | grep -i -A1 oom` (o `sudo dmesg -T | grep -i oom`). Buscá la línea `Killed process`: a quién mató y cuánta memoria tenía. Para la segunda pregunta, mirá la memoria del server: `free -h`."_
  3. _"`sudo journalctl -k | grep -i oom` muestra, a las 14:52:31, `connection invoked oom-killer` (un hilo de la base que pidió memoria cuando no quedaba), `oom-kill:constraint=CONSTRAINT_NONE,…,global_oom` (sin memoria el server entero) y `Out of memory: Killed process … (node) … anon-rss:6747180kB`: mató al proceso más grande, el `node` de recos, con 6.4 GB, a la hora en que Docker lo volvió a arrancar. `free -h` muestra `buff/cache` (la caché del disco) y `Swap 0B`: antes de matar, el kernel tiró esa caché y todo se arrastraba. Respuestas: «Se quedó sin memoria el server, y el kernel mató al más grande: recos» y «Porque la memoria del server es una sola para todos»."_
- **Reactions:**
  - **Matched the scope** (optional, D180): after seeing the block, the user's output showed recos's full ID (`docker ps --no-trunc`, `docker inspect -f '{{.Id}}' lumen-recos`, a full `inspect`). Lucía: _"Eso: el `docker-<id>.scope` del log es el ID completo de recos. Así se cruza lo que anota el kernel con Docker."_ Once.
  - **Which `node`?** The user ran `docker inspect -f '{{.State.Pid}}' lumen-recos` and its PID differs from the kill line's. Lucía: _"Ese es el `node` de ahora: el que mató el kernel ya no existe. El que sigue igual es el ID del contenedor."_ Once.
  - Act-wide ones (the kernel log without `sudo` is the usual first stumble).
- **Manual:** `kernel-log` — _"Abajo de Docker: el log del kernel"_ · `global-oom` — _"Cuando se queda sin memoria el server"_.

### M9.3 — "¿Y a la noche?"

- **Type:** verify + intervene.
- **Trigger:** M9.2's question 2.
- **Goal:** measure whether it will happen again, and put a ceiling on recos now, without recreating it.
- **Guide text** (Primer Día, Misión tab): _"Medí cómo viene recos, y ponele un techo de memoria sin recrearlo."_
- **New concepts:** measuring memory over time (one snapshot vs two; a leak vs a size that settles); `docker update --memory` on a running container: applied at once, and below current usage the kernel kills it on the spot.
- **Expected path:** `docker stats --no-stream` → half a minute or a minute later, again → recos up by about 11 to 22 MiB → question → Lucía's request (she says it will die, and why she accepts it) → `docker update --memory 512m --memory-swap 512m lumen-recos` → `lumen-recos`, and the container dies at once (it uses more than 512) and comes back capped → `docker ps` / `docker stats --no-stream` (about `41.6MiB / 512MiB`, growing).
- **Alternative paths:** `free -h` again (the gauge's segments); `docker stats --no-stream lumen-recos`; `--format "table {{.Name}}\t{{.MemUsage}}"` (section 7); `docker update -m 512m --memory-swap 512m`, `container update`; any limit from 256m to 1g. `docker restart lumen-recos` before the update (allowed from here: it empties recos and buys hours; reaction) — then a 512 MiB limit is above its usage and nothing dies at once (line 1 and closing variants). An `update` already done in M9.1 or M9.2 (no guard stops it): the "already capped" branch.
- **Trap (emerges with Lucía's own number, not forced; she owns the outcome):** the user expects `update` to touch only the future; on cgroup v2 a limit below current usage makes the kernel reclaim, fail, and kill the process inside that container right away (research 9.5; captured, C9-06). recos uses 657 MiB at the act's start and 22.4 MiB more each minute, so by M9.3 it is somewhere between about 800 and 1,100 MiB: Lucía's 512 always bites unless the user emptied it first. Lucía says so before the user acts (a decision between two harms, made by the person who owns prod), so the kill is a consequence the user watches happen as announced, not a surprise; a user who emptied it first, or chose a value above its usage, gets the explanation in the closing.
- **Validation:** the question answered; _recos capped_.
- **Map:** snapshot-driven (D179): the second snapshot leaves the ghost tick and the _"+22 MiB en 1 min"_ chip on recos and turns it red; on the update, recos's bar gets its limit mark and, if it was above, a **local burst** (the gauge does not move at all; recos's segment shows its new size at the next snapshot); the ↻ badge ticks.
- **Manual:** `memory-over-time` · `live-limit`.

**Executable detail**

- **Chat:**
  1. Lucía: _"Lo de las 14:52 ya pasó. Lo que me preocupa es esta noche, que hay más tráfico."_
  2. Lucía: _"Medí cómo viene recos ahora."_
- **Question** (Lucía) _"¿Va a volver a pasar?"_ — options offered once the user has _measured over time_ (two snapshots at least 30 s apart, after the trigger).

  | Option                                       | Lucía's reply                                                                                                                                                                                                                                                                                          |
  | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | **Sí: recos sigue creciendo, y no para** ✅  | _"Eso. Una foto engaña; dos, no. Unos 20 MB por minuto: a la noche, con el pico, llena el server de nuevo."_ (Variant if _recos capped_ already holds: _"Eso. Una foto engaña; dos, no. Sigue creciendo: con el techo que ya tiene, se va a morir contra él cada tanto, pero no se lleva el server."_) |
  | No: usa unos <N> MB, es poco al lado de 8 GB | _"Es poco **ahora**. Mirá las dos fotos: ¿cuánto cambió entre una y otra?"_                                                                                                                                                                                                                            |
  | No: tiene un límite de `7.765GiB`            | _"Ese es el total del server: es lo que muestra LIMIT cuando no hay límite. Como la base."_                                                                                                                                                                                                            |
  | Sí, por la base: es la que más memoria usa   | _"Mirá MEM USAGE: la base está quieta en unos 385. El que se mueve es otro."_                                                                                                                                                                                                                          |

  `<N>` is computed: recos's MEM USAGE in the user's **last** snapshot, in MiB, rounded to the nearest 10 (Lucía and the options say "MB" as people do; the Manual says it). On the canonical path it reads about 850 to 1,000.

- **After the correct answer** (by state at that moment; D177):
  - **recos not capped, using more than 512 MiB** (the canonical path; the model's usage, not the last snapshot):
    1. Lucía: _"Ponele uno ya, sin recrearlo: 512 MB, como el worker. Ojo: ya usa más que eso, así que el kernel lo va a matar en el acto y Docker lo levanta vacío y con techo. Un segundo sin recomendaciones; prefiero eso a esta noche."_
    2. Lucía: _"El archivo lo preparo yo, con un techo para cada servicio, con calma. Y le aviso a Nico."_ (Nico is mentioned, not present yet.)
  - **recos not capped, using 512 MiB or less** (the user emptied it with `restart` in this mission): line 1 is _"Ponele uno ya, sin recrearlo: 512 MB, como el worker."_; line 2 as above.
  - **recos already capped** (an `update` between 256 MiB and 1 GiB done before the answer, in M9.1, M9.2 or here): Lucía: _"Y ya le pusiste techo: te adelantaste 😉 <limit> MB, en caliente. El archivo lo preparo yo, con calma. Y le aviso a Nico."_ → the closing at once (its variant follows what that update did).
  - A limit outside 256 MiB–1 GiB already in place does not count as capped: the first two branches run as written (a second `update` replaces the limit).
- **Terminal outputs:**
  - `docker update --memory 512m --memory-swap 512m lumen-recos` → `lumen-recos`, exit 0 (reference 52's shape). The kernel applies the limit at once: recos's usage is above it, so it is OOM-killed within the same second (`Exited (137)`, `OOMKilled` true for an instant, the **update-triggered** cgroup OOM block in the kernel log, invoker `systemd`) and the policy restarts it after 100 ms: `Up Less than a second`, `RestartCount` 2, `HostConfig.Memory` `536870912`, `HostConfig.MemorySwap` `536870912` (captured, C9-06: the CLI prints the name and returns in about 0.1 s; an `inspect` right after shows `restarting`, `OOMKilled` true, 137, and a moment later `running` with both fields cleared). Canonical time for the Playground and the end-of-act state: **15:31:04** (D186).
  - `docker update -m 512m lumen-recos` (memory alone) on a container with no limit: the Act 3 conflict error (`Error response from daemon: Cannot update container <full-id>: Memory limit should be smaller than already set memoryswap limit, update the memoryswap at the same time`), exit 1, nothing changes (`Memory` and `MemorySwap` stay `0`; captured, C9-06). The hints always pass both flags (Act 3's `docker-update` entry: "hay que pedir los dos juntos").
  - Afterwards, recos runs at 41.6 MiB and grows again; it reaches 512 MiB about 21 minutes after each start and dies there (the **natural** cgroup OOM block, invoker `node`; `RestartCount` + 1, the restart after 100 ms because it ran more than 10 s). `docker stats` shows `… / 512MiB`.
- **Closing** (depends on the path; sent once _recos capped_ holds after the question was answered):
  - **It died at once** (the canonical path): _"¿Viste? Murió en el acto, como dijimos, contra su techo (`Memory cgroup out of memory` en el log del kernel), y nadie más se enteró. Docker ya lo levantó, vacío y con los <limit>."_
  - **It did not** (emptied first, or a limit above its usage): _"Listo. Cuando llegue a ese techo, el kernel lo mata a él solo y Docker lo levanta. Si le hubiéramos puesto menos de lo que ya usaba, lo mataba en el acto: el techo se aplica en el momento."_
  - Then, either way: _"Y ojo: ese techo vive en este contenedor. En el próximo `up -d` que lo recree, chau techo 😉 Ahora va al archivo."_ → M9.4.
- **Hints:**
  1. _"Una foto de cuánto usa cada contenedor dice cuánto, no hacia dónde va. Sacá más de una, separadas un rato. Y para el techo: hay un comando que cambia la memoria de un contenedor sin recrearlo."_
  2. _"`docker stats --no-stream`, esperá un minuto y otra vez: compará la memoria de recos. El techo: `docker update --memory 512m --memory-swap 512m lumen-recos`."_
  3. _"Entre dos `docker stats --no-stream` separados por un minuto, recos sube unos 22 MB, y su LIMIT (`7.765GiB`) es el total del server: sigue creciendo hasta llenarlo, como a la tarde. Respuesta: «Sí: recos sigue creciendo, y no para». Después, `docker update --memory 512m --memory-swap 512m lumen-recos`: como ya usa más de 512, el kernel lo mata en el acto y Docker lo levanta con el techo puesto, como avisó Lucía."_
- **Reactions:**
  - **Emptied it:** `docker restart lumen-recos` (from this mission on; before, guard 6). Lucía: _"Lo vaciaste: arranca de cero y ganamos unas horas. Pero sin techo, vuelve a crecer igual."_ Once.
  - **Too low, below its start** (D182): an update below recos's start size (under 42 MiB; above the daemon's 6 MB minimum) succeeded: recos dies at once and in every attempt, in a loop with Act 3's backoff, and the API's product pages fail. Lucía: _"No llega ni a arrancar: queda en loop y cada página de producto da error. Dale 512."_ Once; _recos capped_ is not met. A new `update` applies to the `Restarting` container and the next attempt starts with it.
  - **Too low:** an update from 42 MiB to below 256 MiB succeeded. Lucía: _"Muy finito: así se va a morir cada pocos minutos, como el worker en su loop. Probá 512."_ Once; _recos capped_ is not met.
  - **Too high:** an update above 1 GiB. Lucía: _"Con eso protege poco: sigue pudiendo comerse buena parte del server. 512, como el worker."_ Once.
  - **Recreated instead:** `docker compose up -d --force-recreate recos` (or `up -d` with recos's configuration unchanged: nothing happens). Lucía: _"Recrearlo lo arma con lo que dice el archivo, y el archivo todavía no tiene techo para recos. Para hoy, en caliente: `update`."_ Once.
  - **One snapshot only:** the user answered nothing yet and ran one `docker stats` 60 s ago without a second. No line (the guide text and hint 1 cover it).
  - Act-wide ones.
- **Manual:** `memory-over-time` — _"Una foto no alcanza: medir la memoria"_ · `live-limit` — _"Un techo en caliente: `docker update --memory`"_.

### M9.4 — "Un techo para cada uno"

- **Type:** repair + answer.
- **Trigger:** M9.3's closing; Lucía edits `compose.yaml` (world effect, mtime).
- **Goal:** the file has a memory limit for every service; the services that keep no data run with theirs now, and the database and Redis wait for tonight; the user knows what a limit changes the next time something leaks (D191).
- **Guide text** (Primer Día, Misión tab): _"Ayudala a Lucía con los techos, aplicalos a los servicios que no guardan datos y mirá cómo quedaron."_
- **New concepts (two):** `mem_limit` for every service, sized from what each uses with margin and with the sum below the server's RAM (the user sizes one: the database, D178, D192); applying a file change to some services only: a named `up -d` also recreates the dependencies whose configuration changed (recall of Act 7's `depends_on`), and `--no-deps` leaves them alone. With limits, a leak becomes a local OOM instead of a server-wide one: already lived in M9.3, said again in the closing and the Manual.
- **Expected path:** `docker stats --no-stream` (the database's MEM USAGE) → question («1g») → Lucía's edit and her three lines → (optional `grep mem_limit compose.yaml` or `docker compose config`) → `docker compose up -d web api worker recos` from `/srv/lumen` → guard 8 (the database and Redis would be recreated as dependencies) → `docker compose up -d --no-deps web api worker recos` → `docker stats --no-stream` (four rows with their new LIMIT; `db` and `redis` still `7.765GiB`).
- **Alternative paths:** `docker stats --no-stream lumen-db` or a `--format` with `.Name` and `.MemUsage` for the question; `--no-deps` from the start (no guard; the closing explains what it avoided); `docker compose up -d --no-deps web api recos` (the worker's configuration did not change: same result); `--no-deps` with `--wait`, or in any order; `--no-deps --force-recreate` with those names (also recreates the worker, same limit: accepted); one service at a time with `--no-deps`; `docker inspect -f '{{.HostConfig.Memory}}' <c>` per container instead of `stats` (accepted for the final gate). Every form that would recreate `db` or `redis` (plain `up -d`, the deploy command `up -d --wait api worker`, a list naming them, names without `--no-deps`) meets guard 8 and runs nothing.
- **Trap (emerges, not forced):** _naming the services is enough_. Lucía asks for four services; the intuitive command names them, and Compose would also recreate `db` and `redis`, because `web`, `api` and `worker` depend on them and their configuration changed too (Act 7's rule, D191). Guard 8 stops it before anything runs and gives the flag. A user who reaches for `--no-deps` on their own gets the explanation in the closing; Lucía does not warn beforehand (her lines say what goes now and what tonight, not how).
- **Validation:** the question answered; _limits applied_ (the four stateless services); a `docker stats --no-stream` (or an inspect of each) after the recreation that showed their new limits.
- **Map:** the recreations of `recos`, `api` and `web` (Act 2's animation; the store blips for about 4 s while `api` and `web` are swapped, as in Act 8's M8.2); each recreated bar empties and gets its limit mark from the next `docker stats` (D179); `db` and `redis` keep their _"sin límite"_ bars; then the gauge's _"techos: 3.1 GB"_ line (the file's sum).
- **Manual:** `limits-for-all`; `node-memory` (from Nico's line in the closing).

**Executable detail**

- **Chat** (at the trigger):
  1. Lucía: _"El archivo lo preparo yo: un techo para cada servicio, con lo que usa cada uno y margen. La suma tiene que entrar holgada en los 8 GB del server."_
  2. Lucía: _"La API, el worker, recos y web los tengo. Me falta la base."_
- **Question** (Lucía) _"¿Cuánto le damos a la base?"_ — options offered once the user's output, after the trigger, showed `lumen-db`'s row in a `docker stats` (any form with its MEM USAGE; D178).
- **Disabled text:** _"Vas a poder responder cuando hayas visto cuánto usa la base."_

  | Option                      | Lucía's reply                                                                                                                                                                                           |
  | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `256m`                      | _"La base ya usa unos 385 MB: con 256 el kernel la mata apenas se cargue, una y otra vez. Y una base que muere a mitad de una escritura es lo último que queremos."_                                    |
  | **`1g`** ✅                 | _"Eso: más del doble de lo que usa, para los picos de la noche, y arriba de lo que MySQL se permite solo. Sumada a los demás da 3.1 GB: entra holgada en los 8 del server. Ya lo pongo en el archivo."_ |
  | `6g`                        | _"Morir no se muere, pero sumada a los demás pasamos los 8 GB del server. Si la base se desboca, estamos como hoy: la suma de los techos tiene que entrar."_                                            |
  | Ninguno: la base no se toca | _"Hoy la que creció fue recos, pero sin techo cualquiera se puede llevar el server puesto. La base también lleva el suyo."_                                                                             |

- **Lucía's edit** (world effect right after the correct answer; a `mem_limit:` line in each service, after `restart:` or where the file has its resource lines; the worker's is unchanged):

  ```yaml
  # Techos de memoria: lo que usa cada uno en su pico, con margen.
  # La suma (3.1 GB) entra holgada en los 8 GB de prod-01.
  web:
    mem_limit: 128m
  api:
    mem_limit: 512m
  worker:
    mem_limit: 512m
  migrations:
    mem_limit: 256m
  recos:
    mem_limit: 512m
  redis:
    mem_limit: 256m
  db:
    mem_limit: 1g
  ```

  (The comment goes above `services:`; the snippet shows each service's new line only.) The sum is 3,200 MiB. MySQL's limit is well above its default 128 MB buffer pool plus connections; Redis's `maxmemory` stays at its default (no limit inside Redis; the `limits-for-all` entry mentions it).

- **Chat** (after the edit):
  1. Lucía: _"Listo el `compose.yaml`: un `mem_limit` en cada servicio. La suma da 3.1 GB, lejos de los 8 del server."_
  2. Lucía: _"Ahora aplicalo solo a los que no guardan datos: web, api, worker y recos. Se recrean en un par de segundos; si alguien justo carga una página, le falla, recarga y anda."_
  3. Lucía: _"La base y redis, esta noche, tarde, con la tienda vacía y backup antes. Recrear la base corta las compras unos segundos, y como hay una sola, no hay otra que atienda mientras. Con recos encerrado, aguantan sin techo unas horas más: están quietas, usan lo mismo que la semana pasada. Hasta entonces, el archivo dice una cosa y ellas otra."_ (D191. "Esta noche, tarde" and not "esta noche" alone: M9.3 said the evening brings more traffic; the maintenance is after it. The night's work happens outside the acts.)
- **Terminal outputs:**
  - `docker compose up -d --no-deps web api worker recos` (plain lines; TTY progress as Act 2): `lumen-recos`, `lumen-api` and `lumen-web` `Recreate` → `Recreated` → `Starting` → `Started` (Compose still orders the named services by their `depends_on` among themselves: recos before api before web); `lumen-worker` `Running` (its configuration did not change); no line for `lumen-db`, `lumen-redis` or `lumen-migrations`. About 4 s (Act 8's M8.2 figure for the same services; each Node service exits at once on SIGTERM, D185). Captured (C9-10): the order of the lines is `lumen-worker Running`, `lumen-api Recreate`, `lumen-recos Recreate`, `lumen-recos Recreated`, `lumen-api Recreated`, `lumen-web Recreate`, `lumen-web Recreated`, `lumen-recos Starting`, `lumen-api Starting`, `lumen-recos Started`, `lumen-api Started`, `lumen-web Starting`, `lumen-web Started`, all on stderr, exit 0; the store failed for about half a second. The capture took 11 s because its API had no SIGTERM handler (10 s stop, as in C9-17); Lumen's services stop at once (D185), so the simulator keeps about 4 s.
  - **The store's gap** (said honestly, never claimed zero): Compose stops each old container before starting its replacement, so for about 4 s pages fail (`lumen-web`'s nginx or the API is between containers) and a checkout sent in that moment gets Act 2's message; retrying works, nothing is lost (the order is in the database, which was not touched). The "store is down" reaction cannot fire (it needs 30 s). Lucía accepted it in line 2; the database is different because its restart is longer (about 12 s, Act 7's figure), it has to shut down clean, and with one instance nothing serves in the meantime (line 3).
  - `docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' <c>`: `lumen-web` `134217728 268435456`; `lumen-api`, `lumen-worker`, `lumen-recos` `536870912 1073741824` (Compose's `mem_limit` alone doubles the swap allowance, act3-19; the worker's, unchanged, from its last Compose creation); `lumen-db`, `lumen-redis` and `lumen-migrations` `0 0` (not recreated).
  - `docker stats --no-stream` after (canonical, a minute after the recreation; recos still runs `8a4c1f9`, so it has grown one minute's worth): `lumen-recos   …   64.0MiB / 512MiB   12.50%`, `lumen-api   118.9MiB / 512MiB`, `lumen-worker   64.3MiB / 512MiB`, `lumen-web   6.211MiB / 128MiB`, `lumen-redis   9.832MiB / 7.765GiB`, `lumen-db   384.8MiB / 7.765GiB` (not recreated: unchanged, still no limit).
  - `docker compose config` or `grep mem_limit compose.yaml` keeps showing `1g` and `256m` for `db` and `redis`: the file is ahead of those two containers until tonight.
  - The recreated recos still runs `8a4c1f9`: it grows again and dies against 512 MiB about 21 minutes after this recreation (a local burst, the act-wide "local OOM, seen" reaction if the user sees it).
- **Closing** (once _limits applied_ holds and the user saw the limits: a `docker stats` after the recreation with the new LIMITs, or inspects of the containers): 0. **Only if guard 8 never fired in this mission** (the user reached for `--no-deps` alone), first: Lucía: _"Bien el `--no-deps`: sin él, Compose recreaba también la base y redis, porque la API y el worker dependen de ellas y a ellas también les cambió el archivo."_
  1. Lucía: _"Contenido 👌 Ahora, si uno de estos se desboca, se queda sin memoria él, contra su techo: muere solo, Docker lo levanta y el resto ni se entera. Esta noche, lo mismo para la base y redis. El techo no arregla la pérdida de memoria: la encierra. Lo que falta es de Nico."_
  2. Nico (a few seconds later; the whole closing is in the team channel, D195): _"🙈 Ya lo encontré: es mi caché. Cada entrada guarda una copia del catálogo entero, unos 300 KB, y nunca borro ninguna."_ (Variant if the user read `server.js`: _"Y veo que ya lo leíste 🙈"_ appended.)
  3. Nico: _"Lo que no entendía es por qué Node no se cayó antes, si el heap tiene tope. Las copias son Buffers, y los Buffers viven fuera del heap: el tope nunca saltó. Ya lo arreglo."_ (The `node-memory` entry becomes available at this line, as Act 4's `docker-build` did, and counts as unlocked at the mission's close; D181.) → the challenge.
- **Hints:**
  1. _"Para decidir un techo, primero mirá cuánto usa. Después, Lucía cambia el `compose.yaml`: ¿cómo se aplica un cambio del archivo solo a algunos servicios, y qué pasa con los que ellos necesitan?"_
  2. _"`docker stats --no-stream`: la base usa unos 385 MB. Un techo con margen, y que la suma entre en el server. Después, desde `/srv/lumen`, un `up -d` que nombre web, api, worker y recos y no toque sus dependencias; y otra vez `docker stats --no-stream`: la columna LIMIT."_
  3. _"Respuesta: «`1g`» (más del doble de sus 385 MB, y la suma da 3.1 GB en 8). Después, desde `/srv/lumen`: `docker compose up -d --no-deps web api worker recos`. Sin `--no-deps`, Compose recrearía también la base y redis, porque la API y el worker dependen de ellas y a ellas también les cambió el archivo. En `docker stats --no-stream`, esos cuatro tienen su techo en LIMIT; la base y redis siguen en `7.765GiB` hasta esta noche."_
- **Reactions:**
  - **Applied before the edit:** `docker compose up -d` before Lucía's edit: only `lumen-migrations` is recreated and runs again (its resolved image moved from `7b3e5a0` to `3d8f0a6`; it is a one-shot job and exits 0); everything else stays `Running`, and recos keeps its `update` limit since its configuration did not change. No line; hint 1 covers the order. Consistent with C9-10 (d): with nothing changed in the file, every service stays `Running` and only the one-shot job runs again; Compose compares the file with the container's labels, not with a limit set by `update`.
  - **Left one out:** an `up -d --no-deps` that did not name `web`, `api` or `recos` left it without its limit. Lucía: _"Falta `<servicio>`: a ese no le llegó. Nombralo también."_ Once.
  - **Restarted instead:** `docker restart` or `compose restart` after the edit. Lucía: _"Reiniciar no le cambia la configuración, ya lo sabés: la memoria se fija al crear el contenedor."_ Once.
  - **Changed by hand after the file** (D182): after the recreation and before the closing, a `docker update` changed the memory of `web`, `api`, `worker` or `recos` so that it no longer matches the file (_limits applied_ breaks; an `up -d --no-deps` of it does not fix it, because Compose does not see `update`'s changes and its configuration still matches; `--no-deps --force-recreate` does). Lucía: _"Ese techo lo cambiaste a mano: ahora el contenedor no dice lo mismo que el archivo. Volvelo a lo del archivo, o recrealo."_ Once. (On `db`/`redis` an `update` is guard 3.)
  - Act-wide ones; guards 1, 3, 4 and 8.
- **Manual:** `limits-for-all` — _"Un techo para cada servicio"_ · `node-memory` — _"Node: el heap tiene tope, los Buffers no"_ (from Nico's line 3).

### Act 9 challenge — "Que deje de crecer" _(unguided)_

- **Type:** challenge.
- **Trigger:** M9.4's closing; Nico has found the bug and pushed the fix.
- **Goal:** recos runs Nico's fix, built with its commit and deployed with its limit, and two measurements show it no longer grows; Nico's question about the limit answered.
- **Guide text** (Primer Día, Misión tab): _"Que recos corra el arreglo de Nico, y comprobá que ya no crece."_
- **World effects at the trigger:** Nico pushes **`f2d7a60`** `recos: caché acotada (500 entradas) y sin copiar el catálogo` (Nico, the push's moment minus 2 min, D153; touches `recos/server.js` only). Lucía edits recos's image line in `compose.yaml` to `image: lumen-recos:f2d7a60` (mtime), **before** the image exists, as she would when preparing a deploy.
- **Validation:** an image _built from `f2d7a60`_ tagged `lumen-recos:f2d7a60`; _recos fixed_; _measured over time_ with two snapshots at least 30 s apart, both after the fixed recos started; _no death since the deploy_ (a kernel-log read or the new recos's `RestartCount` after it started: this act's own skill, recalled, D181); both questions answered.
- **Map:** as in the act, **no captions**. (recos's bar settles: the picture of the fix.)

**Executable detail**

- **Chat** (nothing in it is new: the Buffers line moved to M9.4's closing, D181):
  1. Nico (his conversation): _"Ya subí el arreglo 🙏 Con la v2.2 la API manda el carrito, así que casi cada pedido era una clave nueva. Ahora es una caché de 500 entradas, que borra las más viejas, y sin copias del catálogo."_
  2. Lucía: _"Ya puse `f2d7a60` en el `compose.yaml`. Construila y deployala vos, y confirmame que ya no crece."_
  3. Lucía: _"Y confirmame que no se murió desde el deploy."_
- **`server.js` at `f2d7a60`** (the parts that change; `cat` shows it):

  ```js
  // Caché de respuestas, acotada: guarda las 500 más recientes (un Map recuerda el orden).
  const MAX = 500;
  const cache = new Map();

  function remember(key, body) {
    cache.delete(key);
    cache.set(key, body);
    if (cache.size > MAX) cache.delete(cache.keys().next().value);
  }

  // En cada refresh del catálogo, `cache.clear()`: nada de copias para saber si quedó viejo.
  ```

  The `/recs` handler stores only the response body (`remember(key, Buffer.from(…))`, about 100 bytes each). Memory: 41.6 MiB at start, **44.8 MiB** from 30 s on, steady (D167).

- **The route** (nothing of it is told to the user):
  - `cd /srv/build/lumen && git pull` → fast-forward `8a4c1f9..f2d7a60`, ` recos/server.js | <n> ++++----` (D153's format).
  - `cd recos && docker build -t lumen-recos:f2d7a60 .` → BuildKit (Act 4's format): `FROM` resolved, `WORKDIR /app` `CACHED`, `COPY package.json server.js ./` new (the file changed), the config steps; about 2 s. ⚠️ the first build of recos by the user: pending P9-8.
  - `cd /srv/lumen && docker compose up -d recos` (or `up -d --wait recos`, or `up -d --no-deps recos`; recos has no `depends_on`, so the plain named form touches nothing else) → `Container lumen-recos Recreate` … `Started`. The deploy command `up -d --wait api worker` would also recreate `db` and `redis` (still different from the file): guard 8. With `--no-deps` the deploy command does not include recos and changes nothing (`api` and `worker` match the file since M9.4): reaction below. The old recos exits 0 on SIGTERM within a second (D185), so the recreation takes about 1 s, not Docker's 10 s timeout. The API's product pages fail for about a second (Act 7's error page if the user is on one).
  - `docker stats --no-stream` twice, half a minute or more apart: recos `44.8MiB / 512MiB` (the first may read about 41.6 if taken in its first 30 s); the change stays under 5 MiB.
  - The death check: `sudo journalctl -k | grep -i oom` (or `dmesg -T`, `kern.log`) shows only lines from before the deploy (14:52:31 and, on the canonical path, 15:31:04); or `docker inspect -f '{{.RestartCount}}' lumen-recos` → `0`.
- **Question 1** (Lucía) _"¿Cómo quedó recos?"_ — options offered once _recos fixed_ holds, the user _measured over time_ (30 s) after it started, and _no death since the deploy_ holds. The correct option is computed from the two snapshots: a change under 5 MiB → the first row; more → «Sí: sigue subiendo» (only possible if recos is not on the fix, which _recos fixed_ prevents; kept for honesty).

  | Option                                                      | Reply when correct / wrong                                                                                   |
  | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
  | **Quieta, en unos 45 MB, y no se murió desde el deploy** ✅ | Correct: _"Anotado 👌 Quieta, entera, y con techo por si acaso."_ Wrong: _"Compará las dos fotos de nuevo."_ |
  | Sí: sigue subiendo                                          | _"¿Seguro? Compará las dos fotos."_                                                                          |
  | No crece porque ahora tiene techo                           | _"El techo no frena a nadie: lo mata al llegar. ¿Se mueve o no?"_                                            |
  | No crece, pero el kernel lo mató a las <hh:mm>              | _"Esa es de antes del deploy: el recos de ahora arrancó a las <start>. Mirá lo que vino después."_           |

  `<hh:mm>` is the time of the **last** OOM of recos in the kernel log (global or cgroup; on the canonical path 15:31; at least 14:52, which always exists); `<start>` is the fixed recos's start, `hh:mm`. Both are past facts the user's outputs show (the act's convention on fixed past times).

- **Question 2** (Nico) _"Ahora que está arreglado, ¿le saco el `mem_limit` a recos?"_ — sent after question 1's correct answer; options at once.

  | Option                                                             | Reply                                                                                                                     |
  | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
  | **No: con techo, un error así mata solo a recos, no al server** ✅ | Nico: _"Tiene sentido: la próxima caché que me mande, que se la coma él 😅"_                                              |
  | Sí: ya no pierde memoria                                           | Lucía: _"Hoy no. ¿Y el próximo bug? El techo no es por este error, es por el siguiente."_                                 |
  | Sí: total, el kernel mata igual al más grande                      | Lucía: _"Eso es justamente lo que pasa **sin** techo: elige él, y puede tocarle a la base."_                              |
  | No: sin techo, Node no sabe cuánto heap usar                       | Lucía: _"Sin techo, Node usa su tope de siempre. El techo no es para Node: es para que nadie se lleve el server puesto."_ |

  Wrong answers follow Act 3's challenge mechanics: a short reply without the answer, and the question's conceptual hint shows in Primer Día: Q1 _"Dos fotos, un rato entre una y otra: ¿cambió la memoria de recos? ¿Y cuándo arrancó el recos de ahora?"_; Q2 _"Pensá qué pasó a la tarde, cuando recos no tenía techo."_

- **Hints** (task-level, D163):
  1. _"Cuatro cosas: la imagen nueva de recos con su commit, que corra en prod, medir que no crezca, y confirmar que no se murió."_
  2. _"El arreglo está en el repo: traelo, y construí desde la carpeta de recos con el commit en el tag. El tag ya está en el `compose.yaml`. Para medir, dos fotos separadas un rato. Si se murió, lo sabe el kernel, y Docker lo cuenta."_
  3. _"`git pull` en `/srv/build/lumen`, `docker build -t lumen-recos:f2d7a60 .` en `/srv/build/lumen/recos`, `docker compose up -d recos` desde `/srv/lumen`, dos `docker stats --no-stream` con medio minuto en el medio, y `sudo journalctl -k | grep -i oom` (o su `RestartCount`)."_
- **Reactions** (short, no commands):
  - **Deployed around recos:** an `up -d --no-deps` that does not name `recos` (typically `--no-deps --wait api worker`): `Running` everywhere, recos still on `8a4c1f9`. Lucía: _"recos no estaba en la lista 😉"_ Once.
  - **Deploy before the image:** `docker compose up -d` (any form that includes recos and passes guard 8) before `lumen-recos:f2d7a60` exists: Compose tries to pull it from Docker Hub and fails, on stderr, in about a second (captured, C9-15; the lines name the image, not the service): `Image lumen-recos:f2d7a60 Pulling`, ` Image lumen-recos:f2d7a60 Error pull access denied for lumen-recos, repository does not exist or may require 'docker login'` and `Error response from daemon: pull access denied for lumen-recos, repository does not exist or may require 'docker login'`, exit 1; no container is touched, and recos keeps running the old container. Lucía: _"Primero la imagen 😉 Acá no hay registry: se construye en prod-01."_ Once.
  - **Built in the wrong folder:** a build from `/srv/build/lumen/api` tagged `lumen-recos:…` (Act 4's wrong-folder reaction, recos variant): _"Esa es la carpeta de la API 🙂 recos está en `recos/`."_ Once. **Built without a tag**, **with `latest`:** Act 8's short forms.
  - **Built before pulling:** an image tagged `lumen-recos:f2d7a60` built while `HEAD` is `8a4c1f9`: guard 5 of Act 4 (a commit tag on the wrong image), Lucía's text.
  - **Took the limit off** (Compose cannot, the file is Lucía's; `docker update` with a larger value is guard-free): any update on recos above 1 GiB in the challenge: _"¿Y el techo? 😉"_ Once.
  - Act-wide ones.
- **Closing:** Nico: _"¡Gracias! 🙏 Y perdón por la tarde."_ Lucía: _"Nada que perdonar: lo encontramos, lo encerramos y lo arreglaste. En ese orden."_

**End-of-act state** (canonical, for the Playground after Act 9): `compose.yaml` with every `mem_limit` (M9.4, `db` and `redis` included) and `image: lumen-recos:f2d7a60`; `lumen-web` and `lumen-api` recreated at about 15:42 with their limits (M9.4; the worker kept its 512 MiB from Act 3, `Running`) and recos recreated then and again at about 15:50 on `f2d7a60` (44.8 MiB / 512 MiB, `RestartCount` 0); **`lumen-db` and `lumen-redis` untouched** (`Up 3 days`, `HostConfig.Memory` `0`): the file differs from them until tonight's maintenance, which happens outside the acts (D191); `lumen-migrations` not recreated either: `Exited (0)` on `7b3e5a0` since Wednesday 09:44; images: Act 8's end plus `lumen-recos:8a4c1f9` and `lumen-recos:f2d7a60`; the clone at `f2d7a60`; the kernel log as pinned in the snapshot (D186: the 14:52:31 global OOM and one update-triggered cgroup OOM of recos at 15:31:04, nothing after); Wiki W1–W17.

**Act close: the Wiki update**

Same mechanics as Acts 3, 5, 6 and 8 (D151's row placement). **Guide text:** _"Ayudala a Lucía a sumar a la wiki lo de hoy."_

- **Chat:**
  1. Lucía: _"Sí, ya sé que ayer dije que era la última wiki de la semana 😅 Una más."_
  2. Lucía: _"Los techos los anoto yo."_ (W17 applied.) _"El runbook, vos."_
- **W17** (Lucía) — a new last bullet in "Convenciones": `- **Memoria:** todo servicio lleva \`mem_limit\` en el \`compose.yaml\`: lo que usa en su pico, con margen. La suma de los techos tiene que entrar holgada en la memoria del server (prod-01: 8 GB). Cambiarle el techo a la base o a redis las recrea: eso va de noche, con backup antes.` (The last sentence, D191: the convention behind M9.4's split.)
- **W16** _"En el runbook: la tienda se arrastra, o un contenedor se reinició solo. ¿Qué anotamos?"_

  | Option                                                                                      | Lucía's reply                                                   |
  | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
  | Reiniciar el server: vacía la memoria                                                       | _"Y esconde el problema hasta la próxima."_                     |
  | **Medir la memoria (`free -h`, `docker stats` más de una vez) y leer el log del kernel** ✅ | _"Eso. Docker se olvida; el kernel, no."_                       |
  | Subirle la memoria al que se reinició                                                       | _"Si pierde memoria, solo tarda más en morir. Primero, medir."_ |

  Wiki change: a new runbook row (at the table's end): `| La tienda se arrastra, o un contenedor se reinició solo | Medí: \`free -h\` y \`docker stats --no-stream\` dos veces, un rato entre una y otra: ¿alguien crece sin parar? Si algo murió, el log del kernel dice quién y por qué: \`sudo journalctl -k \| grep -i oom\` (\`Out of memory\`: el server entero; \`Memory cgroup out of memory\`: el techo del contenedor). Para contener: techo en caliente con \`docker update --memory … --memory-swap …\`, y después en el \`compose.yaml\`. |`

- **Not changed:** "Lo que todavía no tenemos" keeps its bullets; Lucía: _"Y alertas de memoria: a la lista 😅"_
- **Closing lines** (Lucía):
  1. _"Hace diez días mirabas `docker ps` por primera vez. Hoy bajaste hasta el kernel para entender por qué se cayó un contenedor 🙌"_
  2. _"Esta noche les pongo el techo a la base y a redis, y prod-01 ya no depende de que nadie se desboque. Por hoy, listo: andá a descansar 😄"_ (D191: the old line claimed every service was capped.)
- **Primer Día** (outside the story): _"Acto 9 completo · Sin techo"_, _"Lo que aprendiste"_, and the line _"Terminaste «Primer día en Lumen»."_ (moved here from Act 8's card). Buttons _"Repasar el Manual"_, _"Ir al Playground"_ and _"Volver al catálogo"_.

**Unlocked concepts (Act 9):** `no-limit`, `kernel-log`, `global-oom`, `memory-over-time`, `live-limit`, `limits-for-all`, `node-memory`.
**Estimated length** (novice): intro and messages 1 min; M9.1 about 4 (`ps`, `logs`, `inspect`, two questions); M9.2 about 6 (the `sudo` stumble, reading the block, `free -h`, two questions); M9.3 about 4 (two snapshots 30 s to a minute apart, Lucía's warning, the update, the burst); M9.4 about 5 to 6 (`stats`, the sizing question, Lucía's three lines, guard 8 and the `--no-deps` retry for most users, an `up -d` of about 4 s instead of 12, `stats` again; D191); challenge about 5 (pull, a 2 s build, deploy, 30 s between snapshots, the kernel log or `RestartCount`, two questions); Wiki close 2. **Total 25 to 28 minutes** (D187, D191: about half a minute more than before, from the guard and Lucía's extra line, partly offset by the shorter recreation). Already applied: the challenge's wait is 30 s, like M9.3's. M9.2's question 2 is no longer a trim candidate (it now carries `free -h`, D180). Trims left if the playtest runs long: W16 is applied by Lucía; M9.1's question 1 becomes Lucía's statement (question 2 stays).

### The Playground after Act 9

A fourth milestone of D126 (D175, final since D190). Same rules as the others: no missions, hints, reactions or guards; the Map fully revealed; every Manual entry; "Reiniciar el servidor" and "Salir del Playground".

- **Initial state:** Act 9's canonical end, pinned at **Thursday 18 December, 16:30:00**, on both hosts. Nobody runs anything on its own; the store's traffic continues (and recos on `f2d7a60` stays at 44.8 MiB).
- **Primer Día strip:** _"Playground: prod-01 y staging-01, como quedaron al final del Acto 9: recos arreglado y con techo, como la web, la API y el worker. La base y redis todavía esperan el suyo. Probá lo que quieras: acá nada llega a los clientes. «Reiniciar el servidor» los deja como al final del Acto 9."_
- **Ideas strip:** _"Ideas para probar: lo de esta noche, `docker compose up -d`, y después `docker stats --no-stream` · `docker update --memory 100m --memory-swap 100m lumen-api` y después `sudo journalctl -k | grep -i oom` · `docker update --memory 40m --memory-swap 40m lumen-recos` · `free -h` antes y después de un `docker compose down`"_.
- **What the ideas do in the world:** the plain `up -d` is tonight's maintenance, done early (no guards in the Playground): `lumen-db`, `lumen-redis` and `lumen-migrations` `Recreate` … `Started` (about 12 s, MySQL's clean shutdown and start; captured, C9-10: 13 s with every limit at once), the API logs its reconnect lines, `migrations` runs `No pending migrations` on `3d8f0a6` and exits 0; `docker stats` then shows `… / 1GiB` on the database (about 371 MiB right after the start, back to about 385 within minutes) and `… / 256MiB` on Redis. `update` to 100 MiB on the API (about 120 to 125 MiB) kills it at once (the update-triggered block, invoker `systemd`); the policy brings it back, capped, and it dies again during start-up as it passes 100 MiB (the natural block, invoker `node`): a loop with Act 3's backoff, and the store's API down until the user raises the limit or resets (the Playground has no complaints); the kernel log shows each `Memory cgroup out of memory` block. 40 MiB on recos (41.6 MiB at start) loops the same way. `down` stops every container (each Node service exits at once on SIGTERM, D185); the next `free -h` shows `used` down by about **0.6 GiB** (the containers add up to about 635 MiB) and the Map's gauge, at that `free`, loses its container segments.
- **Reset confirmation:** _"¿Volver al estado del final del Acto 9? Se pierde lo que hiciste en el Playground."_

#### Technical notes (Act 9)

- **No limit is the default** and an unlimited container's `docker stats` LIMIT is the host's RAM (Docker docs, Resource constraints; block R's `7.765GiB`; research 9.1, 9.4, High).
- **The global OOM killer** scores by resident memory plus swap entries plus page tables, adjusted by `oom_score_adj`; containers run at 0, dockerd at `-500` and containerd at `-999` from their systemd units (research 9.1, High). With every container at 0, the victim is the biggest process: recos's, honestly (D167).
- **The invoker** (`<comm> invoked oom-killer`) is whoever allocated when reclaim failed, not the victim nor the culprit (research 9.1, High, from the source). `<comm>` is the **thread's** name, so a MySQL 8.0.27+ thread prints `connection` while its process row says `mysqld` (captured, C9-03). For a kill caused by lowering a limit, the writer of `memory.max` is the invoker, with `GFP_KERNEL`: with the systemd cgroup driver that writer is `systemd` (PID 1, `oom_score_adj=0`, `cpuset=init.scope`), which runc asks to set the scope's `MemoryMax` (captured, C9-06; D193). The research expected `runc` (it would be, with the `cgroupfs` driver).
- **`free`** (procps-ng 4.0.4 on Ubuntu 24.04): `used` = total − available; `free` = `MemFree`; the three columns do not add up to total (D183; captured, C9-01: `used` equals total − available to the byte).
- **Stopping recos:** Node as PID 1 has no default action for SIGTERM; without a handler, `docker stop` and every recreation would wait Docker's 10 s and end in SIGKILL (137). recos has had a SIGTERM handler since `a41c6d2` (D185; captured, C9-17: 10.1 s and 137 without the handler, 0.1 s and 0 with it).
- **Global vs cgroup OOM lines** (`CONSTRAINT_NONE`/`global_oom`/`Out of memory` vs `CONSTRAINT_MEMCG`/`oom_memcg=`/`Memory cgroup out of memory`): research 9.2; the full real text on Ubuntu 24.04 captured in C9-03, C9-06 and C9-14 (no `oom_reaper:` line on this kernel).
- **What Docker keeps:** `OOMKilled` is set for a global kill too, and the policy restart clears it a fraction of a second later (captured, C9-04; Act 3's act3-08 and reference 49); the act never depends on it, because the snapshot starts after that. `docker events --filter event=oom` prints one `container oom <id> (…)` line for a global kill too (C9-05; not simulated). The evidence is `RestartCount`, STATUS, the cut log and the kernel log.
- **`docker update --memory` below usage** on cgroup v2: the write does not fail; the kernel reclaims, fails and OOM-kills inside the cgroup (research 9.5; captured, C9-06: the CLI output, the timing, the `systemd` invoker and the swap rule on an unlimited container).
- **Thrashing** before a global OOM on a host without swap (page cache reclaimed, file-backed pages re-read, everything slow): research 9.1, Medium-High; told and summarized in the simulator (latencies, timeouts), never simulated per page.
- **Node's heap cap and `Buffer`s:** Node ≥ 20.3 sizes its heap from the cgroup limit (or host RAM) through libuv: about half of it, never below about 256 MiB, never above about 2 GiB (4 GiB on hosts with more than 16 GB). Captured (C9-09): `heap_size_limit` is 271,581,184 bytes (259 MiB, the floor) under both `-m 256m` and `-m 512m`, and 2,103,443,456 (about 2 GiB) unlimited on a 3.8 GiB host; on prod-01's 8 GB, the 2 GiB cap. `Buffer`/`ArrayBuffer` memory is outside it (captured, C9-12: a `Buffer` cache passed 2.3 GB with the heap at 3 MB and no abort). A pure heap leak ends in `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory` only when the container's limit is above the heap cap: under `-m 512m` it did, exit **139** as PID 1 and `OOMKilled` false; under `-m 256m` the kernel killed it first, 137 and `OOMKilled` true, no `FATAL ERROR` (C9-12).
- **`journalctl`** opens a pager on a terminal; the simulator prints directly (simplification, said in `kernel-log`). Without privileges, a user outside `adm`/`systemd-journal` sees nothing (no journal file of their own on this server), with systemd's notice and `No journal files were opened due to insufficient permissions.` on stderr, exit 1 (captured, C9-07). `sudo journalctl` without `-k` shows the whole journal; the simulator renders the kernel lines plus, at each OOM kill of a container, systemd's line for its scope (captured, C9-18: `A process of this unit has been killed by the OOM killer.`, then `Deactivated successfully.`, and `Started docker-<id>.scope - libcontainer container <id>.` at the restart); other units' messages (containerd's and dockerd's own lines around the kill) are not simulated.
- **`kern.log`** on 24.04 is written by rsyslog with an RFC 3339 prefix and no `[seconds]` stamp; `syslog:adm 640` (captured, C9-07).
- **`State.FinishedAt`** survives the policy restart (only `OOMKilled`, `ExitCode` and `Error` are reset), so the ficha says when recos last died, not why (captured, C9-04).
- **Simplifications:** recos's growth is linear (traffic is not); the page cache is a constant 1.1 GiB through the act; the kernel log holds only the boot lines, the containers' veth lines and the OOM blocks (each block printed whole, as captured, D193), and the journal without `-k` only systemd's scope lines; no PSI (`/proc/pressure/memory`), no `memory.events`, no host `top`/`ps`; `docker events` stays "todavía no está disponible" (it would show the `oom` and `die` events; the Manual says so).

#### Capture plan (Act 9)

All on an Ubuntu 24.04 VM, no swap, docker-ce 29.10 (containerd store, cgroup v2, systemd driver), Compose 5.8 (D145's rule). Captured on 2026-12-11 (`reference/outputs/act9-*.txt`, script `reference/capture-act9.sh`) on a 4 GB VM instead of 8 GB, so the sizes are smaller; every line's format is the same. Differences from the script, applied by D193: C9-03, C9-06, C9-07, C9-09, C9-12, C9-15, C9-16.

| #     | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status                        |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| C9-01 | `free`, `free -h`, `free -m` idle and near the edge (procps-ng 4.0.4: `used` = total − available, D183)                                                                                                                                                                                                                                                                                                                                                                         | Captured (act9-01)            |
| C9-02 | `docker stats --no-stream` with an unlimited container climbing; `--format "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.CPUPerc}}"` headers                                                                                                                                                                                                                                                                                                                                | Captured (act9-02)            |
| C9-03 | A full global-OOM block in `journalctl -k` and `dmesg -T`: invoker a MySQL 8.0 thread (expected `connection`, the thread's comm, while `Tasks state` says `mysqld`), victim a container's `node`; `cpuset=`; the `Tasks state` header on 6.8                                                                                                                                                                                                                                    | Captured; no `oom_reaper`     |
| C9-04 | `docker inspect` of the victim right after the kill (if catchable) and after the policy restart: `OOMKilled`, `ExitCode`, `RestartCount`, `State.FinishedAt` (expected to survive the restart)                                                                                                                                                                                                                                                                                  | Captured (act9-04)            |
| C9-05 | `docker events --filter event=oom` (for the Manual only; not simulated)                                                                                                                                                                                                                                                                                                                                                                                                         | Captured (act9-05)            |
| C9-06 | `docker update --memory X --memory-swap X` below usage on a running unlimited Node container: CLI output, exit code, state, kernel block and its invoker (expected `runc`, `GFP_KERNEL`, `oom_score_adj` about `-998`, `cpuset=` runc's), `memory: usage` above the limit, `failcnt`; `-m` alone on an unlimited container                                                                                                                                                      | Captured; invoker `systemd`   |
| C9-07 | `dmesg`, `journalctl -k` (and plain `journalctl`) and `cat`/`grep`/`tail` of `/var/log/kern.log` as `dev` outside `adm`: texts, stream and exit codes (proposed in section 12's act-wide reactions); `kern.log` present on 24.04 server, its `syslog:adm 640` mode and its RFC 3339 prefix                                                                                                                                                                                      | Captured; `journalctl` exit 1 |
| C9-08 | (dropped) `/proc/pressure/memory`: not simulated                                                                                                                                                                                                                                                                                                                                                                                                                                | —                             |
| C9-09 | `node:20-alpine` heap limit (`v8.getHeapStatistics().heap_size_limit`) with `-m 256m`, `-m 512m` and no limit on 8 GB                                                                                                                                                                                                                                                                                                                                                           | Captured; 259 MiB floor       |
| C9-10 | With `mem_limit` added to every service (db and redis included): `compose up -d --no-deps web api worker recos` (lines, order among the named services, no dependency lines, duration, the store's gap while `web` and `api` are swapped); `compose up -d web api worker recos` without it (expected: `db` and `redis` recreated as changed dependencies, D191); a plain `up -d` afterwards (the Playground's "night": db, redis, migrations; whether dependents are restarted) | Captured (act9-10)            |
| C9-11 | Kernel lines of a container start on a user bridge (`br-…: port N(veth…) entered …`)                                                                                                                                                                                                                                                                                                                                                                                            | Captured (act9-11)            |
| C9-12 | A `Buffer` cache in Node 20 growing past 2 GB without a heap abort (`process.memoryUsage()`); and a pure heap leak in `node:20-alpine` as PID 1: the `FATAL ERROR` text and the container's exit code (134, 139 or 132?)                                                                                                                                                                                                                                                        | Captured; abort exits 139     |
| C9-13 | `journalctl -k` header, `--grep` case rule, `--no-pager`                                                                                                                                                                                                                                                                                                                                                                                                                        | Captured (act9-13)            |
| C9-14 | A cgroup OOM block on 6.8 (`memory: usage … limit … failcnt`, `swap:` line, `Memory cgroup stats for`)                                                                                                                                                                                                                                                                                                                                                                          | Captured (act9-14)            |
| C9-15 | `compose up -d` with an image that does not exist locally and is not on Docker Hub                                                                                                                                                                                                                                                                                                                                                                                              | Captured; `Image …` lines     |
| C9-16 | A Node client's error while a target container is in a policy restart (`ENOTFOUND` vs `ECONNREFUSED`)                                                                                                                                                                                                                                                                                                                                                                           | Captured; `ECONNREFUSED`      |
| C9-17 | `docker stop` and a Compose recreation of `node:20-alpine` with `CMD ["node", "server.js"]`, without and with a `process.on('SIGTERM', …)` handler: duration and exit code (expected 10 s and 137 without; under a second and 0 with)                                                                                                                                                                                                                                           | Captured (act9-17)            |
| C9-18 | `sudo journalctl` without `-k` around a container's OOM kill: systemd's scope line (expected `docker-<id>.scope: A process of this unit has been killed by the OOM killer.`), its unit prefix, and what else appears with `grep -i oom`                                                                                                                                                                                                                                         | Captured (act9-18)            |

### Manual entries — Act 9

#### `no-limit` — "Sin límite: el techo es todo el server" _(M9.1)_

> Un contenedor sin `mem_limit` (en Compose) o sin `-m` (en `docker run`) no tiene techo propio: puede usar toda la memoria del servidor. Es lo que pasa por defecto.
>
> Se ve en la ficha: `docker inspect -f '{{.HostConfig.Memory}}' <contenedor>` devuelve `0`. Y en `docker stats`, su LIMIT es la memoria total del servidor (`7.765GiB` en prod-01): no es un límite, es todo lo que hay, **compartido** con todos los demás contenedores y con el sistema.
>
> **Lo que Docker olvida.** Cuando Docker vuelve a arrancar un contenedor por su política, limpia `OOMKilled` y el código de salida: hablan de la última vez que terminó, y para el contenedor que arrancó de nuevo, esa vez ya pasó. Lo que queda:
>
> - `RestartCount`: cuántas veces lo levantó Docker.
> - STATUS y CREATED que no coinciden: `Up 27 minutes` en un contenedor creado hace horas.
> - Sus logs, que se cortan sin ningún error y vuelven a arrancar.
> - `State.FinishedAt`: **cuándo** terminó la última vez. Docker se olvida del porqué, no del cuándo.
>
> Si eso huele a memoria y el contenedor no tiene límite, el que se quedó sin memoria pudo haber sido **el server entero**. Para saberlo hay que mirar más abajo de Docker.

#### `kernel-log` — "Abajo de Docker: el log del kernel" _(M9.2)_

> Docker no mata procesos por memoria: lo hace el **kernel** de Linux, el mismo para todos los contenedores del servidor. Y el kernel anota lo que hace en su propio log.
>
> - `sudo dmesg -T`: los mensajes del kernel, con la fecha legible (`-T`).
> - `sudo journalctl -k`: los mismos mensajes, guardados por systemd. Con `--since "1 hour ago"` acotás; con `-g oom`, filtrás.
>
> - `/var/log/kern.log`: los mismos mensajes, en un archivo (con `sudo`: es de root y del grupo `adm`).
>
> Son de root: sin `sudo`, Ubuntu no te deja leer `dmesg` (`Operation not permitted`) ni `kern.log` (`Permission denied`), y `journalctl` no abre nada: avisa que no tenés permiso (`insufficient permissions`).
>
> Para encontrar un OOM: `sudo journalctl -k | grep -i oom`. Cada OOM ocupa decenas de líneas (la pila de llamadas, la memoria por zona, la tabla de procesos…); lo que importa está en tres: la primera (`… invoked oom-killer`: quién pidió memoria cuando no había), la de `oom-kill:constraint=…` (si fue el servidor entero o un techo, y de qué contenedor era el muerto) y la de `Killed process` (a quién mató).
>
> **¿De qué contenedor es ese proceso?** Los procesos de los contenedores son procesos del servidor: en el log aparecen como `node`, `mysqld`, `nginx`… En prod-01 hay tres `node` (la API, el worker y recos). La pista está en `task_memcg=/system.slice/docker-<id>.scope`: ese `<id>` es el ID completo del contenedor. Comparalo con `docker ps --no-trunc` o con `docker inspect -f '{{.Id}}' lumen-recos`. (El PID no sirve: el proceso que murió ya no existe, y el de ahora es otro.) La hora también ayuda: el `State.FinishedAt` del contenedor coincide con la de la línea.
>
> **En este simulador:** `journalctl` imprime todo de una; en un servidor real abre un paginador (bajás con las flechas, salís con `q`).

#### `global-oom` — "Cuando se queda sin memoria el server" _(M9.2)_

> Sin techos, la memoria del servidor es una sola bolsa para todos. Cuando uno crece sin parar:
>
> 1. **Primero, todo se pone lento.** Linux usa la memoria que sobra como caché del disco. Cuando falta, la va tirando, y la base, la API y hasta el `ssh` tienen que volver a leer del disco lo que antes tenían a mano. Sin swap, lo que los programas guardan en memoria no se puede mover a ningún lado: el servidor se arrastra.
> 2. **Después, el kernel mata.** Cuando ya no puede liberar nada, el **OOM killer** elige un proceso y lo mata con SIGKILL (137). No sabe quién tiene la culpa: elige por puntaje, y el puntaje es, sobre todo, **cuánta memoria usa**. Muere el más grande.
>
> Esta vez el más grande era el culpable. No siempre es así: si la base hubiera usado más memoria que el que la perdía, moría la base, y parecía que la culpa era de ella.
>
> **Cómo se ve: `free -h`**, la memoria del servidor entero:
>
> ```
>                total        used        free      shared  buff/cache   available
> Mem:           7.8Gi       2.0Gi       4.8Gi        12Mi       1.1Gi       5.8Gi
> Swap:             0B          0B          0B
> ```
>
> - **available** es la que importa: lo libre más la caché que Linux puede soltar si alguien la necesita. **used** es el total menos eso (por eso `used`, `free` y `buff/cache` no suman el total).
> - **buff/cache** es la caché del disco: lo primero que el kernel tira cuando falta memoria, y lo que hace que todo se arrastre cuando ya no queda.
> - **free** suele ser chico en un servidor sano, y está bien: Linux usa la memoria que sobra como caché.
> - **Swap 0B:** prod-01 no tiene swap. Cuando la memoria se acaba, se acaba.
>
> **Cómo se lee en el log:**
>
> - `connection invoked oom-killer`: quién **pidió** memoria justo cuando no quedaba. El nombre es el del **hilo**, no el del programa: `connection` es un hilo de `mysqld`, la base (en la tabla de procesos del mismo bloque, aparece como `mysqld`). Le tocó a ese como le podía tocar a cualquiera: no es el culpable ni la víctima.
> - `oom-kill:constraint=CONSTRAINT_NONE,…,global_oom,…`: sin restricción, global: se quedó sin memoria el servidor entero.
> - `Out of memory: Killed process 405642 (node) … anon-rss:6747180kB`: a quién mató, y cuánta memoria tenía (6.4 GB).
>
> |                     | Sin memoria el servidor         | Sin memoria el contenedor (su techo)          |
> | ------------------- | ------------------------------- | --------------------------------------------- |
> | La línea            | `Out of memory: Killed process` | `Memory cgroup out of memory: Killed process` |
> | `constraint=`       | `CONSTRAINT_NONE`               | `CONSTRAINT_MEMCG`                            |
> | Entre quiénes elige | Todos los procesos del servidor | Solo los de ese contenedor                    |
>
> Docker y containerd están protegidos (el kernel casi nunca los elige); los contenedores, no. Existe una perilla para proteger a uno (`--oom-score-adj`), pero solo le pasa el problema a otro. La protección de verdad es que cada uno tenga su techo.

#### `memory-over-time` — "Una foto no alcanza: medir la memoria" _(M9.3)_

> **Una foto engaña.** `docker stats --no-stream` dice cuánto usa cada contenedor **ahora** (y `free -h`, el servidor entero: ver «Cuando se queda sin memoria el server»). Para saber hacia dónde va, sacá dos fotos, separadas un rato:
>
> - Si **sube y se queda** en un valor, eso es lo que el servicio necesita. Si no entra en su techo, hay que darle más.
> - Si **sube y no para**, aunque el trabajo sea el mismo, está **perdiendo memoria** (un _leak_). Darle más solo hace que tarde más en reventar.
>
> `docker stats` dice `MiB` y `GiB` (de a 1024); en la charla decimos «MB» y «GB», y para esto da igual.
>
> En producción, esto lo mira un monitoreo que guarda la historia y avisa. Lumen todavía no tiene 😅

#### `live-limit` — "Un techo en caliente: `docker update --memory`" _(M9.3)_

> `docker update` también cambia la memoria de un contenedor que está corriendo, sin recrearlo:
>
> ```
> docker update --memory 512m --memory-swap 512m lumen-recos
> ```
>
> El kernel lo aplica **en el momento**:
>
> - Si el contenedor ya usa **más** que el techo nuevo, el kernel intenta liberar, no puede, y lo mata ahí mismo: 137, OOM. Si tiene política de reinicio, Docker lo levanta ya con el techo puesto. A veces es lo que querés; sabelo antes de apretar Enter.
> - `--memory-swap` igual a `--memory` quiere decir «sin swap». Pedí los dos juntos (como dice «`docker update`: cambiar la ficha sin recrear»).
>
> Es un **torniquete**: vive en ese contenedor. El próximo `docker compose up -d` que lo recree lo arma con lo que diga el `compose.yaml`, y si ahí no hay techo, chau techo. El techo de verdad va en el archivo.

#### `limits-for-all` — "Un techo para cada servicio" _(M9.4)_

> En el `compose.yaml`, cada servicio con su `mem_limit`:
>
> ```yaml
> recos:
>   image: lumen-recos:8a4c1f9
>   mem_limit: 512m
> ```
>
> (Compose también entiende `deploy.resources.limits.memory: 512M` y lo aplica igual, sin Swarm. En un mismo archivo, usá una sola forma.)
>
> **Cuánto.** Mirá cuánto usa cada uno en su pico (`docker stats`, varias veces, con tráfico) y dale margen. Después sumá: **la suma de los techos tiene que entrar en la memoria del servidor**, con lugar para el sistema y para la caché del disco. En prod-01: 3.1 GB de techos en 8 GB.
>
> **Para qué.** Con techo, cuando algo se desboca se queda sin memoria **él**, contra su techo: el kernel mata solo a ese (`Memory cgroup out of memory`), Docker lo levanta, y el resto ni se entera. Sin techo, se queda sin memoria el servidor, y el kernel mata al más grande, sea quien sea.
>
> **Lo que no hace:** no arregla una pérdida de memoria. La encierra: el que pierde se va a morir cada tanto contra su techo, hasta que alguien arregle el código.
>
> **Un techo muy bajo es otro problema:** el servicio muere en un loop, como el worker con sus facturas.
>
> **Bases de datos:** MySQL y Redis tienen su propia configuración de memoria (el _buffer pool_ de MySQL, el `maxmemory` de Redis). El techo del contenedor tiene que quedar por encima de lo que ellos mismos se permiten, o el kernel los va a matar en medio de su trabajo.
>
> **Aplicarlo a algunos, no a todos.** Como cualquier cambio del archivo, se aplica **recreando** el contenedor. Un `docker compose up -d` sin nombres recrea todo lo que cambió, la base incluida. Nombrando servicios, Compose también recrea **sus dependencias** (`depends_on`) si a ellas les cambió el archivo: en Lumen, la API depende de la base, de redis y de recos. Para tocar solo los que nombrás:
>
> ```
> docker compose up -d --no-deps web api worker recos
> ```
>
> **¿Por qué la base, de noche?** Compose para el contenedor viejo y arranca el nuevo: la web o la API quedan un par de segundos sin atender, pero no guardan nada, y el que recarga, entra. La base tarda más en cerrar y volver, tiene que cerrar limpio, y mientras tanto no hay compras: con una sola base, no hay otra que atienda en el medio. Por eso lo que la recrea va fuera de horario, con backup antes. Hasta entonces, el archivo dice una cosa y el contenedor otra: lo que corre lo dice `docker inspect` (o el LIMIT de `docker stats`), no el archivo.

#### `node-memory` — "Node: el heap tiene tope, los Buffers no" _(M9.4's closing, from Nico's line, D181)_

> Node guarda los objetos de JavaScript en el **heap**, y el heap tiene un tope. Desde Node 20.3 lo calcula con la memoria que tiene a mano: la mitad del techo del contenedor o, si no tiene, de la memoria del servidor; nunca menos de unos 256 MB ni más de unos 2 GB (en prod-01, sin techo, unos 2 GB).
>
> - Si lo que crece son **objetos** (un `Map`, un array), el heap llega a su tope y Node se cae solo, con su propio mensaje: `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`. Ahí no hubo OOM del kernel: no hay nada en su log, y `OOMKilled` queda en `false`. Ojo con los techos chicos: con un techo de 256 MB, el heap igual puede crecer hasta unos 256 MB, que no entran, y el kernel lo mata antes (137, `OOMKilled` en `true`).
> - Si lo que crece son **Buffers** (bytes: archivos, respuestas, copias), viven **fuera** del heap: el tope de Node no los frena, y el proceso crece hasta el techo del contenedor… o hasta el del servidor. Fue lo de recos: una copia del catálogo, de 300 KB, en cada entrada de una caché que nunca borraba.
>
> **El falso arreglo:** subir el tope con `NODE_OPTIONS=--max-old-space-size=6144`. Si es una pérdida, solo tarda más en reventar, y cuando revienta se lleva el servidor.
>
> **El arreglo de verdad** es en el código, y lo hace quien conoce el servicio: una caché con tamaño máximo (que borre las más viejas), o en Redis con su propio límite; no guardar copias de más. Para encontrar qué retiene memoria se comparan _heap snapshots_ (`node --inspect` y las DevTools de Chrome), mejor en staging que en prod.
>
> Lo tuyo, operando el servidor: **contener** (techos), **medir** (¿crece sin parar?) y **juntar la evidencia** para quien lo arregla.

#### Design decisions (iteration 10, Act 9)

- **D166** _The memory act is Act 9, after Act 8_ (section 12), not an "Acto 3 bis". _Why:_ no act is renumbered and no snapshot of Acts 4–8 changes (their `docker stats`, `inspect` and `Up` values stay true); the culprit (recos) and its owner (Nico) already exist; `sudo` from Act 8 (D146) makes the kernel log reachable without inventing permissions; it is spaced recall of Act 3 from the other side; and it closes the chapter's "maintain" step. A bis between Acts 3 and 4 would need a leak in the API v1 (pinned at 118.4 MiB, its code frozen in Act 4's history), Nico introduced a day early, and either every later snapshot changed or an act that ends without limits.
- **D167** _Culprit, leak and victim._ recos `8a4c1f9` (Nico's response to Act 8's slow calls) caches by the whole query string, never evicts, and stores a 296 KB catalog copy as `Buffer`s per entry; the v2.2 sends the cart, so keys never repeat: 22.4 MiB/min. The server-wide OOM kills recos itself, the biggest process. _Why:_ off-heap growth is the honest way for one Node process to fill 8 GB (research 9.6, option 1) without V8's abort; the victim follows the badness formula; a MySQL victim would need a multi-GB buffer pool that contradicts `lumen-db`'s 384.8 MiB since Act 3. The bystander lesson lives in the invoker line, a distractor, Lucía's reply and `global-oom` (the invoker prints as `connection`, D184).
- **D168** _The act starts after the incident_ (global OOM 14:52:31, act at 15:20). _Why:_ a deterministic snapshot; Docker has already forgotten (`OOMKilled` cleared), which is the reason to go below Docker; the next server-wide OOM (~19:45) is a safety net, never a timer; what the user sees live are local OOMs, which is the contrast the act wants.
- **D169** _The kernel log through `sudo`_ (`sudo journalctl -k`, `sudo dmesg -T`, `sudo grep … /var/log/kern.log`); the non-`sudo` forms give the real refusals and one Lucía line. No `adm` group. _Why:_ D146 already gave `sudo` "para mirar lo que es de root"; a new group would contradict Acts 1–8's permissions for no gain.
- **D170** _Contain in two steps:_ a live `docker update --memory 512m --memory-swap 512m` (Lucía's number, which always bites because recos is above it: an emergent trap, explained to whoever avoids it; since D177 Lucía announces the kill and owns it), then a `mem_limit` for every service in the file, applied with a plain `up -d` that recreates the database (seconds without checkouts, Caro warned, golden rule 2). `mem_limit`, not `deploy.resources`, to keep the worker's style. _Why:_ research 9.5's order (tourniquet, then the file) and Act 3's "the file is the source of truth"; limits for all is the research's fix, and the recreation cost is real and worth saying. (Amended by D191: the file still gets every limit, but only the stateless services are recreated in the act, with `up -d --no-deps`; the database and Redis wait for tonight.)
- **D171** _"Optimize" is the owner's fix, operated by the user:_ Nico explains the bug (heap vs `Buffer`s, since D181, in M9.4's closing) and pushes `f2d7a60`; the user builds, deploys and proves the plateau with two snapshots; Nico's question checks that the limit stays. _Why:_ research 9.6 says steps 3–4 are the owner's; the challenge recalls Acts 4 and 5 (build with the commit, deploy) and this act's measuring, unguided.
- **D172** _The Map:_ a host memory gauge (Act 8's component) with per-container, system and cache segments; Act 3's bars and bursts; a one-time replay of 14:52 when the kill line is seen; local bursts that leave the gauge still; a "techos" line. No cards. (Amended by D176, the replay without captions, and D179, memory drawn from snapshots.) _Why:_ Uri's rule of 2026-12-10 (the Map shows what happens); the two bursts side by side are the act's idea.
- **D173** _Wiki:_ W16 (the user's runbook row: measure, kernel log, contain) and W17 (Lucía's convention: `mem_limit` for every service, sum below the RAM). _Why:_ the same split as Act 8's close; Lucía jokes about Act 8's "última wiki de la semana".
- **D174** _Act 3 honesty line:_ the worker's batch memory is the invoices' PDFs as `Buffer`s, outside V8's heap, so the cgroup limit (137, `OOMKilled` true) is what it hits, not Node's own heap abort (`JavaScript heap out of memory`; under 256 MiB the kernel kills even a pure heap leak first, captured in C9-12). Added to Act 3's world details; corrected by D193 with C9-09 (the heap cap under 256 MiB is about 259 MiB, above the limit). _Why:_ research 9.6 flagged that a pure heap leak at 256 MiB would abort first; Act 9's `node-memory` entry teaches the difference, so Act 3 must not contradict it.
- **D175** _A fourth Playground milestone at Act 9's end_ (Thursday 16:30, both hosts), the button opening the furthest, as D126. _Why:_ Act 8's milestone is implemented and saved by users; adding one keeps it valid. Final (Q9-3 answered 2026-12-11, D190).

Review round (iteration 10, teaching review and technical verification):

- **D176** _The 14:52 replay has no captions._ Trigger: the first `Out of memory: Killed process` line seen (case-sensitive, so the cgroup line does not fire it). Labels: a _"14:52"_ clock chip and _"OOM del server · SIGKILL"_ only; no _"el kernel eligió al más grande"_, no _"pidió memoria"_ chip on the database. The gauge, with recos's segment dwarfing a grey "everything else", shows the size without words. _Why:_ the captions answered M9.2's question 1 and pointed at the invoker; the replay now draws only what the line the user just read says.
- **D177** _In M9.3 Lucía owns the kill before the user acts._ Her request says the update will kill recos at once and why she accepts it (a second without recommendations against tonight's OOM); the closing confirms it in the first person plural (_"como dijimos"_). The variant for a user who emptied recos first stays, and line 1 drops the warning when recos uses 512 MiB or less. The "No: usa unos <N> MB" distractor is computed from the user's last snapshot; the Trap's "about 700" becomes "about 800 to 1,100". _Why:_ a teaching trap must not be the user's own surprise outage in prod; the lesson (a limit applies at once) survives because the user watches the predicted consequence and can read it in the kernel log.
- **D178** _M9.4's question is a sizing decision:_ _"¿Cuánto le damos a la base?"_ (`256m` dies, `1g` ✅, `6g` breaks the sum, "none"), gated on a `docker stats` read of `lumen-db` after the trigger, asked **before** Lucía writes the file. It replaces the old "what happens next time" question, which repeated M9.3's local OOM and contained a "slow with swap" reply that contradicted M9.2's lesson (prod-01 crawled with no swap). _Why:_ the user makes a real "size from use, keep the sum below the RAM" call, the second half of `limits-for-all`, and partly answers Q9-5. (Since D191 the number goes into the file now and is applied tonight; no reply claims it is applied in the act. D192 keeps it as the only sizing question.)
- **D179** _The Map draws memory from the user's measurements only._ Bars and gauge segments update on each `docker stats` or `free`, never live; a second snapshot of the same run leaves a ghost tick and a _"+22 MiB en 1 min"_ chip; recos turns red only after a second snapshot shows growth (≥ 5 MiB, ≥ 30 s apart); kills and recreations empty what they touch until the next measurement. Applies to the whole act and the Playground. _Why:_ a live-growing red bar answered M9.3 by itself; this makes "una foto engaña" visible.
- **D180** _`free -h` is part of M9.2's path_ (question 2 gated on _memory seen_, its reply cites `Swap 0B` and `buff/cache`; the `free` block moves from `memory-over-time` to `global-oom`), and _matching `docker-<id>.scope` to a container leaves the path_ (the `kernel-log` entry and an optional reaction keep it; question 1's reply matches by time). _Why:_ thrashing needs something the user sees, and M9.2 stays at two concepts (kernel log; server-wide OOM with its slowness).
- **D181** _The challenge recalls this act and introduces nothing:_ Lucía also asks _"confirmame que no se murió desde el deploy"_, gated on a kernel-log read or the new recos's `RestartCount` after it started, and question 1's options test it (a distractor names the last OOM's time, which is before the deploy). Nico's Buffers-vs-heap line moves to M9.4's closing, where `node-memory` unlocks. _Why:_ an unguided challenge should recall, not teach; reading the kernel log with a time in mind is the act's own skill.
- **D182** _Guards and branches for the live limit:_ guard 4 also stops an `update --memory` below current usage on `lumen-api` or `lumen-web`; "too low" splits at recos's start size (~42 MiB: it cannot even start, the product pages fail) and 256 MiB; M9.3 has a branch for recos already capped by an early `update` (in M9.1 or M9.2, which no guard stops); _limits applied_ is checked live until M9.4 completes, with a "changed by hand" reaction, and not re-checked afterwards. _Why:_ every path the review found now has an honest answer, and the store is protected the same way the data is.
- **D183** _`free` follows procps-ng 4.0.4:_ `used` = total − available (2.0Gi at 15:20, not 1.9), `free` = `MemFree`; the columns do not add up to total. The Map's "sistema" segment is the model's 650 MiB, not `used` minus the containers. _Why:_ technical verification; Ubuntu 24.04's `free` computes `used` this way.
- **D184** _Kernel lines as the kernel prints them:_ the global block's invoker is `connection` (the MySQL thread's comm; the `Tasks state` row says `mysqld`; captured, C9-03), with PIDs that follow each container's start (db and redis from Monday's recreation); two cgroup templates, the natural one (invoker `node`, usage = limit) and the update-triggered one (usage above the limit; its invoker, `GFP` mask and `cpuset=` corrected by the captures, D193), both with the `CPU:`/`Call Trace:`/`Tasks state` headers; `dmesg`'s seconds since boot are 2,700,151; `kern.log` uses an RFC 3339 prefix. The M9.2 distractor becomes "la base pidió memoria". _Why:_ technical verification; the trap still works because Lucía's reply and `global-oom` say whose thread `connection` is.
- **D185** _recos stops on SIGTERM._ Its `server.js` has had `process.on('SIGTERM', () => process.exit(0))` since `a41c6d2` (Act 7), so `stop` and recreations take about a second and exit 0, which is what the simulator already does for recos (no `stop` behavior defined, so the 300 ms / exit 0 default). _Why:_ Node as PID 1 without a handler would wait Docker's 10 s and die with 137 on every recreation in Acts 7–9; adding the line to the clone's file makes the existing behavior honest without changing any output in Acts 7–8, while modeling 10 s and 137 would change their recreation timings. Captured, C9-17.
- **D186** _Pinned end-of-act kernel log and the "techos" line:_ the global OOM at 14:52:31, one update-triggered cgroup OOM at 15:31:04 (`RestartCount` 2), no natural 512 MiB death (M9.4's recreation at ~15:42 comes before ~15:52), recos on `f2d7a60` from ~15:50. The Map's _"techos: 3.1 GB"_ sums the **file's** `mem_limit`s (3,200 MiB, `migrations` included), the number Lucía writes in the file's comment and in W17. _Why:_ a deterministic Playground snapshot, and one number for the same idea in the file, the chat and the Map.
- **D187** _Length 25 to 27 minutes,_ with the challenge's wait cut to 30 s (like M9.3's). M9.2's question 2 is no longer a trim candidate (it carries `free`); the remaining trims are W16 applied by Lucía and M9.1's question 1 as a statement. Continuity fixes in the same round: the premise card mentions the morning's deploy; M9.2's guide text no longer names 14:52 before the user has seen it; M9.1's correct reply states the time instead of asking; Lucía's last line no longer wishes a weekend on a Thursday; the Assumes text names the clone and `git pull`; Act 8's close heading drops "(the chapter's last)".

Uri's answers (2026-12-11, Q9-1…Q9-5):

- **D188** _Act 9 stays after Act 8_ (Q9-1, Uri: _"me parece bien que sea el acto 9"_). D166 is final. _Why:_ Uri confirmed it; the reasons in D166 stand (no downstream snapshot moves, the culprit and its owner exist, `sudo` makes the kernel log honest).
- **D189** _recos stays the victim_ (Q9-2, Uri: yes). D167 is final; no MySQL-victim variant. _Why:_ it is what the kernel's rule does with these sizes, and a MySQL victim would need a buffer pool that contradicts `lumen-db`'s 384.8 MiB since Act 3; the "wrong victim" lesson stays in the invoker line, the distractor and `global-oom`.
- **D190** _A fourth Playground milestone at Act 9's end_ (Q9-3, Uri: _"decidilo vos"_). D175 is final as written; P9-11 is no longer conditional. _Why:_ Act 8's milestone is implemented and saved by users, so moving it would invalidate their saves; a fourth one adds without breaking, and the button keeps opening the furthest (D126).
- **D191** _The database's and Redis's limits are applied tonight_ (Q9-4). Uri: the real practice would be never to take the store down, but that would need nginx changes during the deploy; if it is too complex or not worth it, leave it for the night. Lucía still writes every `mem_limit` in the file (`db` and `redis` included, the user's `1g` among them), and the user applies it now only to the services that keep no data with `docker compose up -d --no-deps web api worker recos` (`migrations` excluded: it is a one-shot job, not running, and its new limit can wait for the next plain `up -d`; the worker is named for clarity and stays `Running`). Lucía says why not the database in two sentences: recreating it cuts checkouts for some seconds, and a single instance cannot be swapped without a pause; it goes "esta noche, tarde" (after M9.3's evening peak), with a backup before, outside the acts. Consequences: _limits applied_ covers only the four stateless services; a new **guard 8** stops any Compose command whose plan would recreate `db` or `redis` from M9.4's edit to the act's end; a named `up -d` without `--no-deps` is M9.4's new emergent trap (Compose also recreates changed dependencies, Act 7's rule: `web`→`api`→`db`/`redis`/`recos`, `worker`→`redis`), stopped by the guard, whose text gives the flag; a closing line explains it to whoever used `--no-deps` unprompted. **Honesty about the gap:** the recreation of `web` and `api` is not zero-downtime either (Compose stops the old container before starting the new one, about 4 s as in Act 8's M8.2): Lucía says pages may fail for a moment and a reload works, and the outputs section states it; the difference with the database is length (about 12 s), the clean shutdown, and that with one instance nothing serves meanwhile. The file differs from `db`/`redis` until tonight and Lucía says so; the end-of-act state, the Playground (strip, plus a "lo de esta noche" idea: a plain `up -d` there does the night's work) and `docker stats` after M9.4 (`db` and `redis` still `/ 7.765GiB`) follow. **The Map:** the "techos" line keeps summing the file (3.1 GB, Lucía's number); the `db` and `redis` bars show nothing about tonight, only their true _"sin límite"_ reading (no captions, no plans drawn). W17 gains _"Cambiarle el techo a la base o a redis las recrea: eso va de noche, con backup antes."_; Lucía's last closing line no longer claims every service is capped; `limits-for-all` explains `--no-deps` and why the database goes at night; the challenge's deploy command now meets guard 8 (recos alone, `up -d recos`, has no dependencies). Length 25 to 28 minutes. _Why:_ Uri's decision; a rolling swap needs a second instance behind nginx, which Lumen does not have and the act would have to invent, so the honest small step is to stop recreating the stateful single instance during business hours; `--no-deps` is the real Compose tool for it and turns a gotcha the user already half-knows (Act 7's `depends_on`) into a guarded trap.
- **D192** _One sizing decision is enough_ (Q9-5, Uri: _"si se puede incluir naturalmente más decisiones sobre límites sí, si no con uno solo alcanza, no forcemos"_). The database's number (D178) stays the only sizing question. _Why:_ no second one fits naturally. M9.3's number is Lucía's on purpose (D177: she announces and owns the kill: a decision between two harms in prod), and the 256m–1g range with its "too low"/"too high" reactions already gives sizing feedback there for whoever picks another value. recos's file limit from its measured growth would be a question without a right answer: a leak has no peak to size from, any number only delays the death, which M9.3 and `limits-for-all` already say. The API's or the web's number would repeat the database's reasoning with smaller numbers. And M9.4 already grew with D191's guard and `--no-deps` step; another question would push the act further past 25 minutes.
- **D193** _The Act 9 captures, applied_ (2026-12-11, C9-01…C9-18 on an Ubuntu 24.04 VM; `reference/outputs/act9-*.txt`). Most of the script matched. What changed: (1) no OOM block prints an `oom_reaper:` line; the blocks are printed whole (call trace, `Mem-Info`, cgroup counters, every process row), so reading one means finding three lines in about 90, which is the real skill, and the old "headers only" simplification is gone; (2) the update-triggered cgroup OOM's invoker is `systemd` (PID 1, `oom_score_adj=0`, `cpuset=init.scope`, `failcnt 0`, swap limit still unset), because with the systemd cgroup driver PID 1 writes `memory.max`; the natural one's mask is `GFP_KERNEL`; (3) `journalctl` without `sudo` prints `No journal files were opened due to insufficient permissions.` and exits 1; (4) Node 20's heap cap is half the memory it sees, with a floor of about 256 MiB and a cap of about 2 GiB, so under 256 MiB it is above the limit: Act 3's honesty line (D174) and the `node-memory` entry now say so, and a heap abort as PID 1 exits 139; (5) Compose's pull failure names the image (`Image lumen-recos:f2d7a60 Pulling`…); (6) the API's error while recos restarts is `ECONNRESET` and then `ECONNREFUSED <recos-ip>:4000`, never `ENOTFOUND`. `OOMKilled` is set for a global kill too and cleared by the restart (C9-04). _Why:_ the script is the source of truth and the simulator must not teach something false; these were the open ⚠️ items of iteration 10.
- **D194** _M5.3 follows the variable, not a blind comparison_ (Uri's question, 2026-12-11: he would never have thought of going into both images and checking dependencies one by one, and asked whether that is how it is done). How a developer really finds it: the error says the API connects to `127.0.0.1` although `DB_HOST=db` arrives, so they follow the value to what consumes it (the connection library), and with the same code and the same value behaving differently, they check whether it is the same library: its version where it works and where it fails (`npm ls <package>`, or the whole top-level list of both, compared). "Works on my notebook" points the same way: the notebook installs from the lockfile. Nobody compares dependencies one by one with no lead. So the opening now has Lucía say she will ask Nico who uses the variable, Nico answer in his own chat (the code is his) and Lucía point at the library. Each character writes only in their own conversation with the user (the team channel is not used), so characters never address each other in a line: they say they will ask or tell the other, as in Act 4's `.env` exchange; Act 7's «Nico, ¿subís el tuyo?» was fixed the same way; the variables reaction no longer repeats Nico's line, and the three-minute hint names the command. The comparison itself stays: it is the real move, and questions 1 and 2 (the cache and the lockfile) are the mission's learning. _Why:_ the old opening, "¿qué tienen distinto adentro, además del código?", asked the user to guess the idea that the mission teaches.
- **D195** _Talk between characters happens in the team channel_ (Uri's feedback, 2026-12-11: «estos tipos de comunicaciones se pueden hacer en el chat grupal»; he had also spotted Nico answering, in Act 4, a message Lucía sent the user privately). Charla gets a group conversation, «Equipo Plataforma». A mission whose lines are a conversation between characters happens there whole, so nobody answers a line they could not have read and nobody reports a talk the user cannot see. Private chats keep what a person says to the user alone. It replaces D194's "le pregunto a Nico" wording: Lucía asks Nico directly in the channel. See Act 4 conventions, "The channels".
- **D196** _Two channels: «Tickets» and «Devs»_ (Uri's feedback, 2026-12-13: «que hayan dos grupos en el chat, uno que sea "Tickets" y ahí estén todos los personajes con Caro y otra que sea "Devs" y ahí solo estén Nico, Lucía y nuestro personaje»). «Tickets» is Support's channel, with everyone: Caro reports there, asks there and is answered there, in plain language. «Devs» is D195's channel renamed: where the developers talk a problem through. Caro has no private chat with the user any more. Lines that answer Caro go to «Tickets» (M5.1's "Uh. Es la v2. Ya lo estamos resolviendo.", Lucía's answers to M7.1's orders question, Nico's apology in M6.1); her questions are answered there. _Why:_ a support channel is how real teams take incidents from non-technical people, and it keeps the technical talk in one place.

#### Pending for implementation (Act 9)

- **P9-1 Map:** `MapFrame.gauge` holds one gauge; Act 9 needs the memory gauge and Act 8's disk meter on prod-01's frame (`gauges[]`, or the memory gauge alone in Act 9 if two do not fit). The replay is a new kind of Map event (dimmed, with a clock chip, replayable; neutral labels only, D176). Memory bars and gauge segments are fed by the user's `docker stats` and `free` outputs, not by the live model; ghost ticks, the change chip and the red rule per run (D179).
- **P9-2 Simulator, host memory:** a per-host memory model (total, 650 MiB outside containers, page cache, per-container usage from the apps), `free`'s columns by procps-ng 4.0.4's rule (D183), the server-wide OOM (victim by RSS, kill, policy restart, kernel block) and the thrash effects (latency multiplier, checkout timeouts) from 5,900 MiB in recos. `State.FinishedAt` kept across a policy restart (only `OOMKilled`, `ExitCode`, `Error` reset).
- **P9-3 Simulator, kernel log:** an append-only kernel message list per host (boot lines, OOM blocks: global and the two cgroup templates, D184; optional veth lines), rendered by `sudo dmesg [-T]` (seconds since boot from 17 November 08:50:00), `sudo journalctl -k` (`--since`, `--until`, `-g`, `-n`, `-b`, `--no-pager`), `sudo journalctl` without `-k` (the kernel lines plus systemd's scope line at each container OOM, C9-18), `sudo cat|grep|tail /var/log/kern.log` (RFC 3339 prefix); the non-root texts and exit codes of section 12's act-wide reaction. prod-01's boot time must agree with anything the simulator already derives from it. The invoker of the global OOM is a thread name (`connection`) with a thread id no row lists.
- **P9-4 Simulator, `docker update --memory` below usage:** an immediate cgroup OOM (exit 137, the policy restart, the update-triggered block with `systemd` as invoker, D193); `-m` alone on an unlimited container keeps Act 3's conflict error (C9-06). Works on a `Restarting` container (the next attempt starts with the new limit).
- **P9-5 Shell:** `free` (`-h`, `-m`, default kB); `docker ps --no-trunc`; `docker stats --no-stream --format` with `.Name`, `.MemUsage`, `.MemPerc`, `.CPUPerc` (and `table`); `docker logs -t`/`--timestamps`; `top`, `htop`, host `ps`, `vmstat`, `swapon`, `uptime`, `docker top`, `/proc/meminfo`, `/proc/pressure/memory`, `/sys/fs/cgroup/…`, `journalctl -u` with the honest "todavía no está disponible" message (never `command not found`); `sudo reboot|shutdown|poweroff` and `systemctl reboot` reach guard 7.
- **P9-6 Apps:** recos `8a4c1f9` (start line, growth tied to the API v2.2's product-page calls with a cart) and `f2d7a60` (plateau 44.8 MiB); the API v2.2 sending `cart`; the API's `ERROR [Database] Query timeout after 10000ms` line; the clone's two new commits and their `server.js`.
- **P9-7 Engine:** Act 9's guards (3's new `update` rule, 4 with recos and the below-usage `update` on api/web, 6 the evidence, 7 with reboot, 8 a Compose plan that recreates `db` or `redis` from M9.4's edit on, with its two texts by cause, D191), "recos capped", "limits applied" (the four stateless services only, live until M9.4 completes, D191), M9.4's closing line 0 (only if guard 8 never fired), "recos fixed", "measured over time" (same run), "memory seen", "no death since the deploy", the replay trigger (case-sensitive line), M9.3's state-dependent branches (line 1 by recos's usage; already capped), computed option texts (M9.3's `<N>`, the challenge's `<hh:mm>`/`<start>`), a Manual entry available from a chat line (`node-memory`, M9.4's closing).
- **P9-14 recos's SIGTERM handler (D185):** `src/chapters/docker/world/clone.ts`'s `RECOS_SERVER` (`a41c6d2`'s `server.js`, and so every later recos commit) gains `process.on('SIGTERM', () => process.exit(0));` with an in-world comment (_"// Docker manda SIGTERM al parar: salimos enseguida."_). The recos behavior keeps the default `stop` (300 ms, exit 0). No output in Acts 7–8 changes.
- **P9-8 Build:** the first user build of recos (`/srv/build/lumen/recos`, its Dockerfile, the `WORKDIR` cache from Act 7) and its BuildKit output.
- **P9-9 Act 8's card and close:** the "Terminaste «Primer día en Lumen»" line and the "Volver al catálogo" button move to Act 9's card; Act 8's card gets _"Seguir: Acto 9 — Sin techo"_ (done in section 11's text). Act 8's closing line 2 (_"Mañana, deploy de la v2.2…"_) stays: Act 9 happens after that deploy.
- **P9-10 Act 8 alignment:** the full-disk checkouts log the same `ERROR [Database] Query timeout after 10000ms` line.
- **P9-11 Playground after Act 9:** the fourth milestone (D175, D190): snapshot (`db` and `redis` still without limits, D191), strip, ideas (the plain `up -d` one included), reset.
- **P9-15 Compose `--no-deps` (D191):** `docker compose up -d --no-deps <service>…` (also with `--wait`, `--force-recreate`): only the named services, ordered among themselves by `depends_on`; no line for their dependencies. The plan of any `up` (named or not, with or without `--no-deps`) must be computable before running it, for guard 8. Captured, C9-10.
- **P9-12 Catalog and progress:** `src/chapters/catalog.ts` and saved progress learn a ninth act (append-only: no index moves); "jump to an act" gets Act 9 with its Assumes text.
- **P9-13 Act 3 (D174):** the one-line honesty note is text only; no behavior changes.

#### Open questions for Uri (Act 9)

None open.

#### Answered questions (Act 9)

- **Q9-1** _(answered 2026-12-11)_ Placement and title: Act 9 "Sin techo", after Act 8, instead of a bis of Act 3 (D166)? → Yes (D188).
- **Q9-2** _(answered 2026-12-11)_ The victim is recos itself, with the "it could have been the database" lesson told, not lived (D167), or a MySQL-victim variant? → Keep recos (D189).
- **Q9-3** _(answered 2026-12-11)_ Playground: a fourth milestone at Act 9's end (D175), or move the third one there? → "Decidilo vos": a fourth milestone (D190).
- **Q9-4** _(answered 2026-12-11)_ M9.4 recreates `lumen-db` in the afternoon, or Lucía leaves the database's and Redis's limits "para la noche"? → For the night: every limit in the file, applied now only to the stateless services with `up -d --no-deps`, guard 8 (D191).
- **Q9-5** _(answered 2026-12-11)_ Is one sizing decision by the user enough, or should they size more limits? → More only if it fits naturally; none does, so one stays (D192).
