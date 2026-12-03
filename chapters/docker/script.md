# Chapter 1 — Docker: "Primer día en Lumen"

> Chapter script. **Version 0.5 — iteration 4 (SSH from the notebook)** (see the [iteration log](iterations.md)).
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

| Service      | Container          | Image               | What it does                                           | Ports           | Notes                                            |
| ------------ | ------------------ | ------------------- | ------------------------------------------------------ | --------------- | ------------------------------------------------ |
| `web`        | `lumen-web`        | `lumen-web:4f2a91c` | nginx serving the front end (Vue) and proxying the API | `80:80`         |                                                  |
| `api`        | `lumen-api`        | `lumen-api:4f2a91c` | Backend (NestJS)                                       | internal `3000` | healthcheck `/health`, `restart: unless-stopped` |
| `worker`     | `lumen-worker`     | `lumen-api:4f2a91c` | Processes queues: emails and invoices                  | —               | `mem_limit: 256m`                                |
| `redis`      | `lumen-redis`      | `redis:7.2`         | Queues                                                 | —               |                                                  |
| `db`         | `lumen-db`         | `mysql:8.0`         | Database                                               | —               | volume `lumen_dbdata`                            |
| `migrations` | `lumen-migrations` | `lumen-api:4f2a91c` | Runs migrations and exits                              | —               | `Exited (0)`: normal                             |

- Network: `lumen_default`, created implicitly by Compose. Seeded for the Act 6 incident.
- Files: `/srv/lumen/compose.yaml` and `/srv/lumen/.env`.
- Local images: `lumen-api` and `lumen-web` with the tags `4f2a91c` (current) and `latest` (same ID), plus `9c1d2e0` (the previous version, not in use). Seeded for the Act 4 rollback and the Act 7 cleanup.
- API variables: `DB_HOST=db` (the **service** name), `REDIS_HOST=redis`.
- **How the variables arrive:** each service declares in `environment:` only the ones it uses, interpolated from `.env` (`PAYMENT_API_KEY: ${PAYMENT_API_KEY}` in `api`, `SMTP_PASSWORD: ${SMTP_PASSWORD}` in `worker`). So when a variable changes in `.env`, `docker compose up -d` recreates **only** the services that use it. This behavior is real and is the basis of Acts 2 and 4. If the services shared an `env_file`, all of them would be recreated; that is left as a note in the Manual.

#### World details for Act 1 (what the simulator shows)

Decided in iteration 3 so the simulator does not invent them. IDs, digests and exact byte sizes are implementation data: the code picks them, deterministic and consistent between commands.

- **Time.** The server and the notebook use the same time zone, UTC, so `ls -l`, `docker logs -t`, `inspect` and the panel clock agree. Act 1 starts on **Monday at 09:40**, in early December. The clock then advances with real time (1 simulated second = 1 real second).
- **Last deploy:** the previous Friday at 18:20, when `4f2a91c` was deployed with `docker compose up -d`. So `web`, `api` and `worker` show `Up 2 days`; `migrations` shows `Exited (0) 2 days ago`, a few seconds after starting. `redis` and `db` were not recreated by that deploy and show `Up 3 weeks`. `compose.yaml` has the deploy's date; `.env` is older.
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
- **The store's requests** reach the logs from B4 on, when the Browser is connected. Until then, a `curl` from inside a container also produces the matching log lines.

### Prologue — "Tu escritorio" _(3 to 4 minutes)_

- **Login:** the user picks Docker in the Primer Día catalog (outside the story) and Lumen's notebook lock screen turns on, with the time, the date and the user `dev`. It asks for no password. Everything that happens on its own (Lucía's messages) only starts after logging in. "Cerrar sesión" goes back to the catalog.
- **Calm arrival:** the desktop starts with no open windows, like a freshly turned-on notebook. The user can look at the desktop and open whatever they want.
- A few seconds later, Lucía's first message arrives in Charla, the company chat, with an on-screen **notification** and an **unread badge** on the Charla icon in the panel:
  - _"¡Hola! Soy Lucía, la tech lead del equipo. ¡Bienvenida/o a Lumen!"_
- When the user opens Charla, Lucía shows as **escribiendo…** and sends two more messages:
  - _"Ya tenés acceso a prod-01, nuestro servidor de producción. Entrás por SSH desde la Terminal: `ssh prod-01`."_
  - _"Antes de tocar nada, leé la página de onboarding de nuestra Wiki. Es cortita: https://wiki.lumen.example/plataforma/onboarding"_
- **The link opens the Wiki in the Browser**, as in a real chat. The Wiki is also in the Browser's bookmarks, so the user knows where to find it later.
- **Onboarding Wiki** ([content](lumen-wiki.md)): the internal documentation you would find on your first day. It explains what Lumen is, how it is built, where it runs, the conventions, the golden rules and a basic runbook.
- **Connecting to the server** (decided in iteration 4): the Terminal opens on **the notebook** (`dev@lumen-nb:~# Chapter 1 — Docker: "Primer día en Lumen"

> Chapter script. **Version 0.5 — iteration 4 (SSH from the notebook)** (see the [iteration log](iterations.md)).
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

| Service      | Container          | Image               | What it does                                           | Ports           | Notes                                            |
| ------------ | ------------------ | ------------------- | ------------------------------------------------------ | --------------- | ------------------------------------------------ |
| `web`        | `lumen-web`        | `lumen-web:4f2a91c` | nginx serving the front end (Vue) and proxying the API | `80:80`         |                                                  |
| `api`        | `lumen-api`        | `lumen-api:4f2a91c` | Backend (NestJS)                                       | internal `3000` | healthcheck `/health`, `restart: unless-stopped` |
| `worker`     | `lumen-worker`     | `lumen-api:4f2a91c` | Processes queues: emails and invoices                  | —               | `mem_limit: 256m`                                |
| `redis`      | `lumen-redis`      | `redis:7.2`         | Queues                                                 | —               |                                                  |
| `db`         | `lumen-db`         | `mysql:8.0`         | Database                                               | —               | volume `lumen_dbdata`                            |
| `migrations` | `lumen-migrations` | `lumen-api:4f2a91c` | Runs migrations and exits                              | —               | `Exited (0)`: normal                             |

- Network: `lumen_default`, created implicitly by Compose. Seeded for the Act 6 incident.
- Files: `/srv/lumen/compose.yaml` and `/srv/lumen/.env`.
- Local images: `lumen-api` and `lumen-web` with the tags `4f2a91c` (current) and `latest` (same ID), plus `9c1d2e0` (the previous version, not in use). Seeded for the Act 4 rollback and the Act 7 cleanup.
- API variables: `DB_HOST=db` (the **service** name), `REDIS_HOST=redis`.
- **How the variables arrive:** each service declares in `environment:` only the ones it uses, interpolated from `.env` (`PAYMENT_API_KEY: ${PAYMENT_API_KEY}` in `api`, `SMTP_PASSWORD: ${SMTP_PASSWORD}` in `worker`). So when a variable changes in `.env`, `docker compose up -d` recreates **only** the services that use it. This behavior is real and is the basis of Acts 2 and 4. If the services shared an `env_file`, all of them would be recreated; that is left as a note in the Manual.

#### World details for Act 1 (what the simulator shows)

Decided in iteration 3 so the simulator does not invent them. IDs, digests and exact byte sizes are implementation data: the code picks them, deterministic and consistent between commands.

- **Time.** The server and the notebook use the same time zone, UTC, so `ls -l`, `docker logs -t`, `inspect` and the panel clock agree. Act 1 starts on **Monday at 09:40**, in early December. The clock then advances with real time (1 simulated second = 1 real second).
- **Last deploy:** the previous Friday at 18:20, when `4f2a91c` was deployed with `docker compose up -d`. So `web`, `api` and `worker` show `Up 2 days`; `migrations` shows `Exited (0) 2 days ago`, a few seconds after starting. `redis` and `db` were not recreated by that deploy and show `Up 3 weeks`. `compose.yaml` has the deploy's date; `.env` is older.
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
- **The store's requests** reach the logs from B4 on, when the Browser is connected. Until then, a `curl` from inside a container also produces the matching log lines.

### Prologue — "Tu escritorio" _(3 to 4 minutes)_

- **Login:** the user picks Docker in the Primer Día catalog (outside the story) and Lumen's notebook lock screen turns on, with the time, the date and the user `dev`. It asks for no password. Everything that happens on its own (Lucía's messages) only starts after logging in. "Cerrar sesión" goes back to the catalog.
- **Calm arrival:** the desktop starts with no open windows, like a freshly turned-on notebook. The user can look at the desktop and open whatever they want.
- A few seconds later, Lucía's first message arrives in Charla, the company chat, with an on-screen **notification** and an **unread badge** on the Charla icon in the panel:
  - _"¡Hola! Soy Lucía, la tech lead del equipo. ¡Bienvenida/o a Lumen!"_
- When the user opens Charla, Lucía shows as **escribiendo…** and sends two more messages:
  - _"Ya tenés acceso a prod-01, nuestro servidor de producción. Entrás por SSH desde la Terminal: `ssh prod-01`."_
  - _"Antes de tocar nada, leé la página de onboarding de nuestra Wiki. Es cortita: https://wiki.lumen.example/plataforma/onboarding"_
- **The link opens the Wiki in the Browser**, as in a real chat. The Wiki is also in the Browser's bookmarks, so the user knows where to find it later.
- **Onboarding Wiki** ([content](lumen-wiki.md)): the internal documentation you would find on your first day. It explains what Lumen is, how it is built, where it runs, the conventions, the golden rules and a basic runbook.
  ), not on the server. The notebook has no Docker: there, `docker ps` answers `docker: command not found`. IT left `~/.ssh/config` ready (alias `prod-01` → `prod-01.lumen.example`, user `dev`, key `~/.ssh/id_ed25519`) and the server's key in `known_hosts`, so `ssh prod-01` connects with no password and no fingerprint question. On connecting, Ubuntu's short welcome and the last login are shown, and the prompt changes to `dev@prod-01:~# Chapter 1 — Docker: "Primer día en Lumen"

> Chapter script. **Version 0.5 — iteration 4 (SSH from the notebook)** (see the [iteration log](iterations.md)).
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

| Service      | Container          | Image               | What it does                                           | Ports           | Notes                                            |
| ------------ | ------------------ | ------------------- | ------------------------------------------------------ | --------------- | ------------------------------------------------ |
| `web`        | `lumen-web`        | `lumen-web:4f2a91c` | nginx serving the front end (Vue) and proxying the API | `80:80`         |                                                  |
| `api`        | `lumen-api`        | `lumen-api:4f2a91c` | Backend (NestJS)                                       | internal `3000` | healthcheck `/health`, `restart: unless-stopped` |
| `worker`     | `lumen-worker`     | `lumen-api:4f2a91c` | Processes queues: emails and invoices                  | —               | `mem_limit: 256m`                                |
| `redis`      | `lumen-redis`      | `redis:7.2`         | Queues                                                 | —               |                                                  |
| `db`         | `lumen-db`         | `mysql:8.0`         | Database                                               | —               | volume `lumen_dbdata`                            |
| `migrations` | `lumen-migrations` | `lumen-api:4f2a91c` | Runs migrations and exits                              | —               | `Exited (0)`: normal                             |

- Network: `lumen_default`, created implicitly by Compose. Seeded for the Act 6 incident.
- Files: `/srv/lumen/compose.yaml` and `/srv/lumen/.env`.
- Local images: `lumen-api` and `lumen-web` with the tags `4f2a91c` (current) and `latest` (same ID), plus `9c1d2e0` (the previous version, not in use). Seeded for the Act 4 rollback and the Act 7 cleanup.
- API variables: `DB_HOST=db` (the **service** name), `REDIS_HOST=redis`.
- **How the variables arrive:** each service declares in `environment:` only the ones it uses, interpolated from `.env` (`PAYMENT_API_KEY: ${PAYMENT_API_KEY}` in `api`, `SMTP_PASSWORD: ${SMTP_PASSWORD}` in `worker`). So when a variable changes in `.env`, `docker compose up -d` recreates **only** the services that use it. This behavior is real and is the basis of Acts 2 and 4. If the services shared an `env_file`, all of them would be recreated; that is left as a note in the Manual.

#### World details for Act 1 (what the simulator shows)

Decided in iteration 3 so the simulator does not invent them. IDs, digests and exact byte sizes are implementation data: the code picks them, deterministic and consistent between commands.

- **Time.** The server and the notebook use the same time zone, UTC, so `ls -l`, `docker logs -t`, `inspect` and the panel clock agree. Act 1 starts on **Monday at 09:40**, in early December. The clock then advances with real time (1 simulated second = 1 real second).
- **Last deploy:** the previous Friday at 18:20, when `4f2a91c` was deployed with `docker compose up -d`. So `web`, `api` and `worker` show `Up 2 days`; `migrations` shows `Exited (0) 2 days ago`, a few seconds after starting. `redis` and `db` were not recreated by that deploy and show `Up 3 weeks`. `compose.yaml` has the deploy's date; `.env` is older.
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
- **The store's requests** reach the logs from B4 on, when the Browser is connected. Until then, a `curl` from inside a container also produces the matching log lines.

### Prologue — "Tu escritorio" _(3 to 4 minutes)_

- **Login:** the user picks Docker in the Primer Día catalog (outside the story) and Lumen's notebook lock screen turns on, with the time, the date and the user `dev`. It asks for no password. Everything that happens on its own (Lucía's messages) only starts after logging in. "Cerrar sesión" goes back to the catalog.
- **Calm arrival:** the desktop starts with no open windows, like a freshly turned-on notebook. The user can look at the desktop and open whatever they want.
- A few seconds later, Lucía's first message arrives in Charla, the company chat, with an on-screen **notification** and an **unread badge** on the Charla icon in the panel:
  - _"¡Hola! Soy Lucía, la tech lead del equipo. ¡Bienvenida/o a Lumen!"_
- When the user opens Charla, Lucía shows as **escribiendo…** and sends two more messages:
  - _"Ya tenés acceso a prod-01, nuestro servidor de producción. Entrás por SSH desde la Terminal: `ssh prod-01`."_
  - _"Antes de tocar nada, leé la página de onboarding de nuestra Wiki. Es cortita: https://wiki.lumen.example/plataforma/onboarding"_
- **The link opens the Wiki in the Browser**, as in a real chat. The Wiki is also in the Browser's bookmarks, so the user knows where to find it later.
- **Onboarding Wiki** ([content](lumen-wiki.md)): the internal documentation you would find on your first day. It explains what Lumen is, how it is built, where it runs, the conventions, the golden rules and a basic runbook.
  . `exit`, `logout` or `Ctrl+D` close the connection (`Connection to prod-01.lumen.example closed.`) and go back to the notebook. `ssh prod-01 <command>` runs one command on the server and comes back. Lesson: **your machine is not the server**; what you see depends on where the command runs.
- Then a short guided tour of the desktop: Terminal (`help`), Browser (the store and the Wiki in the bookmarks) and the Primer Día app (the empty Map, with fog, and the Manual).
- The Manual offers the entry **"¿Qué es Docker y para qué sirve?"**, optional for those who already know.
- **Validation:** read the Wiki (reached the end of the page), opened each app, ran `help` and connected to `prod-01` with `ssh`.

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

### M1.1 — "¿Qué hay corriendo?"

- **Chat (Lucía):** _"¡Bienvenida/o! Ya tenés acceso a prod-01. Antes de tocar nada, contame: ¿qué servicios están corriendo?"_
- **Goal:** list the running containers.
- **New concepts:** container, state, published ports.
- **Expected path:** `docker ps` (`docker compose ps` is also valid, but the user does not yet know where the project is).
- **Validation:** the user ran a listing **and** answers in the Chat how many services are running (5).
- **Map:** the 5 containers appear as boxes, with their state and their ports.
- **Manual:** _What is a container?_ An isolated process, not a VM. How to read each column of `docker ps`.

### M1.2 — "¿Hay algo que no esté corriendo?"

- **Chat:** _"Bien. ¿Y hay algo detenido? A veces lo que no está corriendo dice más."_
- **Goal:** also see stopped containers.
- **New concepts:** lifecycle, exit codes.
- **Expected path:** `docker ps -a`, which shows `lumen-migrations — Exited (0)`.
- **Validation:** the user answers whether `lumen-migrations` is broken. Answer: no, it exited with `0` because it is a job that runs once and finishes.
- **Trap:** "Exited" does not mean error. What matters is the code.
- **Map:** `lumen-migrations` appears in gray, labeled as a "one-off job".
- **Manual:** _Container lifecycle_ (created → running → exited) and _exit codes_: 0, 1, 137, 143.

### M1.3 — "¿De qué está hecho cada uno?"

- **Chat:** _"¿Qué versión de la API tenemos en prod?"_
- **Goal:** relate containers to images and tags.
- **New concepts:** image vs container, tag.
- **Expected path:** `docker images` and/or the IMAGE column of `docker ps`, or `docker inspect -f '{{.Config.Image}}' lumen-api`.
- **Validation:** the user answers `4f2a91c`. The options include `9c1d2e0` and `latest` as distractors.
- **Trap:** `docker images` shows three `lumen-api` tags (`4f2a91c`, `latest` and `9c1d2e0`). With that alone you cannot tell which one runs: `images` shows **what is there** and `ps`, **what runs**. Also, the Wiki says `9c1d2e0`, which is outdated: if the user answers that, Lucía replies _"Eso dice la wiki… ¿y el servidor qué dice?"_. Manual: _documentation guides you; the system is the source of truth._
- **Teaching detail:** `lumen-api`, `lumen-worker` and `lumen-migrations` use **the same image**. One image, many containers.
- **Map:** the image layer appears. There are image → container arrows, and `latest` and `4f2a91c` point to the same image ID.
- **Manual:** _Image vs container_ (mold and part). _Where does a tag come from?_ It is a label someone set when building: here, the commit SHA. Covered in depth in Act 4.

### M1.4 — "La ficha técnica"

- **Chat:** _"Si la API se cae, ¿se levanta sola? ¿Está sana ahora?"_
- **Goal:** use `inspect` as the source of truth.
- **New concepts:** container metadata, restart policy, healthcheck, `--format`.
- **Expected path:** `docker inspect lumen-api` (full JSON) → filter with `-f '{{.HostConfig.RestartPolicy.Name}}'` and `-f '{{.State.Health.Status}}'`.
- **Validation:** the user answers the policy (`unless-stopped`) and the health status (`healthy`).
- **Progressive help:** if they get lost in the JSON, the hint suggests `-f`. Using `inspect` for a specific field is a core day-to-day habit.
- **Map:** each box shows a health icon and a restart-policy icon.
- **Manual:** _What `inspect` stores_ (configuration + state). _Healthchecks_: what they are and who runs them. _Restart policies._

### M1.5 — "Escuchá a la app"

- **Chat:** _"Abrí la tienda en el navegador y mirá qué registra la API mientras navegás."_
- **Goal:** read logs, first historical and then live.
- **New concepts:** logs are the process's stdout/stderr.
- **Expected path:** `docker logs lumen-api --tail 20` → `docker logs -f lumen-api` while browsing the store.
- **Validation:** the user follows the logs live (`-f`) and generates at least one request from the Browser.
- **Interface detail:** `-f` keeps the terminal "busy"; you leave it with `Ctrl+C`. The first time, the terminal says so. The Terminal and the Browser must be visible at the same time.
- **Map:** the browser → web → api flow animates on each request.
- **Manual:** _Where logs come from._ Why an app in Docker logs to stdout and not to a file. `--tail`, `--since` and `-f`.

### M1.6 — "Adentro del contenedor"

- **Chat:** _"¿Con qué base de datos habla la API? Fijate desde adentro."_
- **Goal:** run commands inside a container.
- **New concepts:** `exec`, isolated filesystem, `localhost` _inside_ the container.
- **Expected path:** `docker exec lumen-api printenv` (or `exec -it lumen-api sh` → `printenv | grep DB`) → `DB_HOST=db`. Bonus: `docker exec lumen-api curl -s localhost:3000/health`.
- **Validation:** the user answers the database host: `db`.
- **Teaching detail:** the Chat asks why it is `db` and not `localhost`. Options: "porque `localhost` sería el propio contenedor de la API" ✅ / "porque la base está en otro servidor" / "es lo mismo". This seeds Act 6.
- **Map:** the api → db connection is drawn with the host name.
- **Manual:** _`exec` runs a new process inside a container that already exists._ _Each container has its own `localhost`._

### M1.7 — "¿Quién levantó todo esto?"

- **Chat:** _"Última del día: ¿cómo se levanta este sistema? Si mañana se reinicia el server, ¿qué lo vuelve a poner en pie?"_
- **Goal:** discover that the system is declared with Compose.
- **New concepts:** Docker Compose, project, labels.
- **Context:** the Wiki has the project path as a _TODO_, so it has to be found in the system.
- **Expected path:** `docker inspect -f '{{json .Config.Labels}}' lumen-api` → `com.docker.compose.project.working_dir=/srv/lumen` → `cd /srv/lumen && cat compose.yaml` → `docker compose ps`.
- **Validation:** the user ran `docker compose ps` from `/srv/lumen`.
- **Map:** a frame is revealed around everything: "proyecto `lumen` — compose.yaml". Clicking a service in the YAML highlights its box.
- **Manual:** _What is Compose?_ A whole system in one file. How each YAML block turns into a container. _Service vs container:_ `api` is the service and `lumen-api` the container (because of `container_name`); on the network, both names resolve. That is why `DB_HOST=db` works.

### Act 1 challenge — "El reporte para Lucía" _(unguided)_

- **Chat:** _"Antes de irte, armame un mini reporte."_ Three questions with options and no command hints (only the conceptual hint):
  1. _"¿Qué versión corre el **worker** y cuál es su restart policy?"_ (`ps`/`inspect`)
  2. _"¿Qué contenedor está publicado al host, y en qué puerto?"_ (`ps`)
  3. _"¿Hay alguna versión de la API descargada que **no** esté en uso?"_ → `9c1d2e0` (`images` versus `ps`)
- **Validation:** all three answers are correct. On a mistake, Lucía asks again and the conceptual hint appears.
- **Seeding:** question 3 raises the topic of rollback (Act 4) and cleanup (Act 7).

**Act close:** the map is complete. Lucía: _"Mañana arrancás en serio."_ A summary of the unlocked concepts is shown.
**Estimated length:** 20 to 25 minutes.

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

- **docker:** `ps` (`-a`, `--format`, `--filter`), `images`, `inspect` (`-f`/`--format`, `json`), `logs` (`--tail`, `--since`, `-f`), `exec` (`-it`, `-u`; inside: `sh`, `printenv`, `env`, `curl`, `ls`, `cat`, `redis-cli llen`), `restart`, `stop`, `start`, `rm` (`-f`), `run` (`-d`, `--name`, `-p`), `stats --no-stream`, `update --restart`
- **docker compose:** `ps`, `up -d [service]` (`--force-recreate`), `logs`, `config`, `down` (with the script's warning)
- **Shell:** `cd`, `ls`, `cat`, `grep` (with pipe), `clear`, `help`, `history`
- **Terminal:** `Ctrl+C` to stop `logs -f`; history with arrows; basic autocompletion (nice to have, not required)
- **Implicit behaviors:** `run` does a `pull` if the image does not exist; a `run` that fails to publish the port leaves the container in the `Created` state
