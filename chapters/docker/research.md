# Day-to-day Docker — Research for Chapter 1

> Goal: define **what a dev really uses from Docker in production and day to day**, which concepts they need to understand and which typical problems they face. It is the basis for writing the chapter script. Uri's personal experience is used later, as reinforcement and contrast.

---

## 1. Sources and confidence level

| Type     | Sources                                                                                                                                                                                 | What it was used for                                                                          |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Official | Docker Docs: _Get Started workshop_, _Building best practices_, Compose guides                                                                                                          | Canonical teaching sequence and best practices                                                |
| Books    | _Docker Deep Dive_ (Poulton), _Docker: Up & Running_ 3rd ed. (Kane & Matthias, 2023), _Docker in Action_ 2nd ed. (Nickoloff & Kuenzli), _Learn Docker in a Month of Lunches_ (Stoneman) | Topic structure and progression. Partial tables of contents were available, not the full text |
| Security | OWASP Docker Security Cheat Sheet, CIS / Aqua                                                                                                                                           | Which security practices are part of day-to-day work                                          |
| Real use | Stack Overflow Survey 2025, troubleshooting articles and post-mortems, Docker forums                                                                                                    | Frequent problems and most-used commands                                                      |

**Adoption context:** in the Stack Overflow 2025 survey, Docker reached ~71% usage (≈74% among professionals), the largest year-over-year jump of any surveyed technology. Knowing Docker is now a baseline expectation, not a plus.

**Caveat:** several "real use" sources are blogs. What appears below as consensus is what repeats across official sources, books and practice; anything doubtful is marked.

---

## 2. The progression all sources agree on

The official workshop and the books follow practically the same order:

1. What a container is and what an image is
2. Running containers (`run`, ports, lifecycle)
3. Building your own images (Dockerfile)
4. Updating the app (rebuild + replace the container)
5. Sharing images (registry, tags)
6. Persisting data (volumes)
7. Bind mounts (development)
8. Multi-container apps (networks)
9. Docker Compose
10. Image best practices (layers, cache, multi-stage, security)
11. _(Later)_ Orchestration: Swarm / Kubernetes

**Teaching detail to copy:** the official workshop introduces every topic **from a problem**. For example, "Persist the DB" starts with _"the todo list is empty every time you start the container"_. It is exactly the "first the need, then the command" approach we want.

**Difference from our approach:** the sources teach from the side of whoever _builds_ (Dockerfile first). At a real job, the first thing a new dev usually does is **operate something that already exists**: look at what is running, read logs, diagnose. So our story can invert the order: **operate → diagnose → build/deploy**.

---

## 3. Usage map by level

### Level 1 — Daily core (essential)

| Need                  | Commands                                             | Concepts                                                                  |
| --------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| See what is running   | `docker ps`, `docker ps -a`                          | Container states (running, exited, restarting)                            |
| Read logs             | `docker logs`, `-f`, `--tail`, `--since`             | stdout/stderr as the container's logs                                     |
| Get into a container  | `docker exec -it <c> sh`                             | A container is an isolated process with its own filesystem                |
| Inspect configuration | `docker inspect` (with `--format`)                   | Env vars, ports, mounts, restart policy and state live in the metadata    |
| Run a container       | `docker run -d --name -p -e -v --restart`            | `host:container` ports, environment variables                             |
| Lifecycle             | `start`, `stop`, `restart`, `rm`                     | A container **is not edited**: it is recreated with another configuration |
| Images                | `docker images`, `pull`, `rmi`                       | Image vs container, tags                                                  |
| Compose               | `docker compose up -d`, `down`, `ps`, `logs`, `exec` | The whole system declared in a file                                       |

### Level 2 — Frequent (weekly or on every deploy)

| Need                | Commands                                                                                       | Concepts                                               |
| ------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Build images        | `docker build -t app:1.4.2 .`                                                                  | Dockerfile, layers, build cache                        |
| Version and publish | `docker tag`, `push`, `login`                                                                  | Registry, immutable tags vs `latest`                   |
| Persist data        | `docker volume ls/create/inspect`, `-v`                                                        | Volume vs bind mount vs the container's writable layer |
| Connect services    | `docker network ls/create/inspect`, `--network`                                                | User-defined network, DNS by service name              |
| Resources           | `docker stats`, `--memory`, `--cpus`                                                           | Resource limits, OOM                                   |
| Cleanup             | `docker system df`, `image prune`, `system prune`                                              | Dangling images, unused volumes, logs                  |
| Copy files          | `docker cp`                                                                                    | Works even if the container is stopped                 |
| Advanced Compose    | `healthcheck`, `depends_on: condition: service_healthy`, `restart: unless-stopped`, `env_file` | Startup order vs "being ready"                         |

### Level 3 — Occasional / intermediate

- Multi-stage builds and `.dockerignore` (small images and fast builds)
- Log rotation (`json-file` with `max-size` and `max-file`)
- `docker events` (who killed a container and when)
- Non-root user (`USER`), no secrets in the image, do not expose `docker.sock`
- Pinning base image versions and deploying by digest
- Different architectures (`--platform`, amd64 vs arm64: "it works on my Mac")

### Out of scope for Chapter 1

Swarm, Kubernetes (its own chapter), deep internals (namespaces and cgroups in detail, overlay networking), rootless Docker, image signing, advanced BuildKit, storage drivers.

---

## 4. Mental model: what you have to _understand_, not just type

These concepts are the real teaching goal; the commands are the vehicle. Each one should have a **visualization** in the simulator.

1. **Image vs container:** the image is the (read-only) template, the container is a running instance. One image, many containers.
2. **Layers and cache:** each Dockerfile instruction is a layer. If one changes, the following ones are invalidated, so order matters.
3. **Lifecycle and exit codes:** `0` finished fine; `1` app error; `137` killed by SIGKILL (OOM or kill); `143` SIGTERM.
4. **Containers are disposable:** configuration is not changed "hot"; the container is recreated. What must persist goes outside, in volumes.
5. **`host:container` ports:** publishing a port is only needed to access it _from the host_, not between containers.
6. **`localhost` inside a container is the container itself.** It is the most repeated confusion in forums.
7. **User-defined networks and DNS:** on your own network, containers find each other by name. On the default `bridge` network **there is no DNS**.
8. **Three kinds of storage:** writable layer (lost when the container is deleted), volume (managed by Docker) and bind mount (a host folder).
9. **A tag is a pointer, not a version:** `latest` moves and breaks rollbacks. Use semantic versioning or the commit SHA.
10. **Main process and signals:** the container lives as long as its main process lives. With `CMD` in shell form, the app may not receive SIGTERM.

---

## 5. Typical production problems (raw material for the incidents)

| #   | Symptom the dev sees                                             | Real cause                                                       | How it is diagnosed                           | Concept it teaches                                           |
| --- | ---------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------ |
| 1   | "An endpoint returns 500"                                        | App error                                                        | `logs --tail`, `logs -f`                      | Logs are the container's stdout                              |
| 2   | The app does not start: "missing env var"                        | Missing or misspelled environment variable                       | `logs`, `inspect`                             | Recreate with `-e` / `env_file`; the container is not edited |
| 3   | The container restarts in a loop                                 | Crash at startup + restart policy                                | `ps` (Restarting), `logs`, `inspect`          | Restart policies, exit codes                                 |
| 4   | It dies with no errors in the log, exit 137                      | Out of memory (OOMKilled)                                        | `inspect` → `OOMKilled: true`, `stats`        | Memory limits                                                |
| 5   | "port is already allocated"                                      | Another container or process uses the host port                  | `ps`, check published ports                   | `host:container` ports                                       |
| 6   | The app cannot connect to the DB ("ECONNREFUSED localhost:5432") | Using `localhost` or the default network                         | `exec` + `getent hosts db`, `network inspect` | User networks, DNS by name                                   |
| 7   | Data was lost after recreating the DB                            | Data in the writable layer, no volume                            | `inspect` (mounts), `volume ls`               | Volumes                                                      |
| 8   | Broken deploy and the rollback "does not go back"                | `latest` was deployed, and it already points to the broken image | `images`, tag history                         | Immutable tags                                               |
| 9   | Server disk full                                                 | Old images, unrotated logs, orphaned volumes                     | `system df`, `df -h`                          | Cleanup, log rotation                                        |
| 10  | The API starts before the DB and fails                           | `depends_on` without a healthcheck                               | `compose ps`, `logs`                          | Healthchecks; "started" ≠ "ready"                            |
| 11  | "It works on my machine" but not on the server                   | Different architecture (arm vs amd64) or unpinned base versions  | `inspect` (Architecture), `--platform`        | Reproducibility                                              |
| 12  | The build takes 10 minutes for every change                      | Bad layer order in the Dockerfile                                | `build` output (CACHED or not)                | Layer cache                                                  |
| 13  | A credential ended up inside the image                           | `ENV`/`COPY` of secrets in the Dockerfile                        | `history`, `inspect`                          | Secrets outside the image                                    |

Incidents 1 to 10 are the most repeated across sources. 11 to 13 are more intermediate: candidates for the end of the chapter or for a chapter 2.

---

## 6. Implications for the simulator

### Entities the engine has to model (MVP)

- **Images:** name, tag, digest, layers, size, architecture
- **Containers:** id, name, image, state, exit code, ports, env, mounts, network, restart policy, memory limit, logs (generated by the simulated "app")
- **Volumes**, **networks** (with DNS on user networks), simulated **registry**
- **Host:** taken ports, used disk
- **Simulated apps** that _react_ to the state: the API fails if it cannot find the DB, the DB loses data without a volume, the simulated OS browser shows the website if the port is published

> Key: incidents are not "scripted" as text, **they emerge from the state**. If the user does not mount a volume, the data is really lost in the simulation.

### Minimum commands for the MVP

`ps`, `logs`, `exec` (with a limited shell), `inspect`, `run` (main flags), `start`/`stop`/`restart`/`rm`, `images`, `pull`, `build` (with a simulated Dockerfile), `tag`, `volume`, `network`, `stats`, `system df`/`prune`, `compose up/down/ps/logs`.

### Possible backbone of the story (draft, NOT the script)

| Act                     | Situation                                                            | Problems it brings in                     |
| ----------------------- | -------------------------------------------------------------------- | ----------------------------------------- |
| Prologue                | First day at a fictional company (for example, an online store)      | —                                         |
| 1. Reconnaissance       | "Find out what is running on the server"                             | `ps`, `images`, `inspect`, `logs`, `exec` |
| 2. First incident       | "A user reports an error on `/checkout`"                             | 1, 2, 3                                   |
| 3. The server complains | Strange crashes and a blocked deploy                                 | 4, 5                                      |
| 4. New version          | Build and deploy v2; something goes wrong and it must be rolled back | Build, tags, 8, 12                        |
| 5. The data             | The DB "forgot" the orders                                           | 7                                         |
| 6. Tidy up              | Move everything to Compose with networks and healthchecks            | 6, 10                                     |
| 7. Maintenance          | Disk full                                                            | 9                                         |
| Playground              | The environment is left free and bounded                             | —                                         |

It is probably too much for an MVP. One option is to make Acts 1 to 3 the first playable delivery and add the rest in blocks.

---

## 7. Questions to contrast with Uri's document

1. What from your day-to-day **does not appear** here? That is the most valuable part: what the books do not tell.
2. Which incidents in the table did you really live through? The ones that happened to you are usually the best for the script, because you know how they _feel_.
3. Do you use Compose in production, or something else (ECS, a PaaS, scripts)? It defines how central Compose is in the chapter.
4. Is there anything in the table you never used? It may mean it is less "daily" than the blogs say.

---

## 8. Post-MVP acts (4–7)

Scope: the outline in `script.md` section 8 (Acts 4 and 5, written from 8.1, are sections 5 and 6 of the script; the outline's acts were renumbered 6 to 8 when the original Act 4 was split in two, iteration 8). For each act: what is really used, the exact outputs where a source gives them, the beginner misconceptions and a confidence level. Target engine: **Docker Engine 29.x with Compose v2**.

**Confidence legend:**

- **High:** stated by official docs (Docker docs, Compose docs, npm/MySQL docs). Cited inline.
- **Medium:** read in source code, repeated across several community reports, or a direct consequence of documented behavior.
- **Capture:** the exact text or layout must be checked on a real Engine 29.x before it goes into the simulator.

**Engine 29 changes that touch these acts** ([release notes](https://docs.docker.com/engine/release-notes/29/)), High:

- The **containerd image store is the default for fresh installs**. Upgraded hosts may still use the classic store. It changes sizes in `system df` and `image ls`, not the concepts.
- `docker image ls` **uses the new collapsed tree view by default** and **hides untagged images unless `--all`**. Old tutorials show the classic `REPOSITORY TAG IMAGE ID CREATED SIZE` table. Capture: the exact columns of the new default view (from memory: `IMAGE`, `ID`, `DISK USAGE`, `CONTENT SIZE`, `EXTRA`, with a `U` marker for "in use"), and whether `--filter`/`--format` fall back to the classic table. This also affects Act 1's `docker images` output.

### 8.1 Acts 4 and 5 — "La imagen de la v2" and "Deploy con red" (written as one act, "Deploy de la v2"): build, tags, cache, leaked secret, `--wait`, rollback

**Commands actually used**

| Need                              | Command                                                                                              | Confidence |
| --------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------- |
| Build with an immutable tag       | `docker build -t lumen-api:$(git rev-parse --short HEAD) .`                                          | High       |
| See every step (CI, debugging)    | `docker build --progress=plain ...`                                                                  | High       |
| Rebuild from scratch / fresh base | `--no-cache`, `--pull`                                                                               | High       |
| See layers and the commands       | `docker history lumen-api:<sha>`, `--no-trunc`                                                       | High       |
| List the versions there are       | `docker image ls lumen-api`, `--filter reference='lumen-api:*'`, `before=`/`since=`, `dangling=true` | High       |
| What tag a container runs         | `docker inspect --format '{{.Config.Image}}' <c>` (`.Image` is the ID)                               | High       |
| Deploy and wait for health        | `TAG=<sha> docker compose up -d --wait [--wait-timeout 60]`                                          | High       |
| See the resolved YAML             | `docker compose config`                                                                              | High       |
| Health detail                     | `docker inspect --format '{{json .State.Health}}' <c>`, `docker ps` STATUS                           | High       |
| Rollback                          | `TAG=<previous sha> docker compose up -d`                                                            | High       |

**BuildKit and its output.** `docker build` is an alias of `docker buildx build` ([reference](https://docs.docker.com/reference/cli/docker/buildx/build/)), and BuildKit is the default builder on Linux since Engine 23. `--progress` accepts `auto`, `none`, `plain`, `quiet`, `rawjson`, `tty`; `auto` (default) "Uses the `tty` mode if the client is a TTY, or `plain` otherwise". Plain output, from the docs:

```
#1 [internal] load build definition from Dockerfile
#1 transferring dockerfile: 227B 0.0s done
#1 DONE 0.1s
```

A cached step in plain mode shows as `#6 [3/6] COPY package*.json ./` followed by `#6 CACHED`; in tty mode, a header like `[+] Building 4.2s (11/11) FINISHED` and lines like `=> CACHED [3/6] COPY package*.json ./`. Medium (practice, not in the docs page). Capture the exact tty header on 29.x.

Misconception (High): old tutorials show the **legacy builder** output (`Step 1/8 : FROM ...`, `---> Using cache`). A first-week dev reading a blog post will expect that format, but it is not what Engine 29 prints.

**Layer cache and invalidation order.** "If a layer changes, all other layers that come after it are also affected" ([Build cache](https://docs.docker.com/build/cache/)). The canonical Node order (High as a pattern, it is the workshop's example in [Image-building best practices](https://docs.docker.com/get-started/workshop/09_image_best/)):

```dockerfile
COPY package*.json ./
RUN npm ci
COPY . .
```

A code change invalidates only `COPY . .` onward; a dependency change invalidates from `COPY package*.json`. With `COPY . .` first, every change reinstalls everything.

**Lockfile and `npm ci`** ([npm docs](https://docs.npmjs.com/cli/v10/commands/npm-ci)), High: the project "**must** have an existing `package-lock.json`"; if lock and `package.json` do not match, "`npm ci` will exit with an error"; it "will never write to `package.json` or any of the package-locks". The "worked until built from scratch" incident: with `npm install` and caret ranges, the cached layer keeps old versions; a `--no-cache` build or a new server resolves a newer, incompatible version. Lesson: the cache hid the non-reproducibility; the lockfile fixes it, not the cache.

**The leaked `.env`.**

- `COPY . .` copies everything in the build context not excluded by `.dockerignore`. The context's `.dockerignore` sits "in the root directory of the context" ([Build context](https://docs.docker.com/build/concepts/context/)). High.
- **Misconception:** "`.gitignore` already excludes `.env`". The build context does not read `.gitignore`. High (only `.dockerignore` is documented as the filter).
- **Deleting it later does not remove it.** "Each layer is only a set of differences from the layer before it"; a file removed in a later layer "will still be available in the previous layer and add up to the image's total size" ([Storage drivers](https://docs.docker.com/engine/storage/drivers/)). Same for `ENV`: "even if you unset the environment variable in a future layer, it still persists in this layer" ([Best practices](https://docs.docker.com/build/building/best-practices/)). High.
- **What `docker history` really shows** ([reference](https://docs.docker.com/reference/cli/docker/image/history/)): columns `IMAGE CREATED CREATED BY SIZE COMMENT`; `--no-trunc` "Don't truncate output". It shows the **instruction and the layer size, not the files**. A `COPY . .` line (BuildKit adds `# buildkit` to `CREATED BY`, and IMAGE shows `<missing>` for most layers: Medium, Capture) with an unexpected size is the clue; the `.env` itself is confirmed by looking inside: `docker run --rm --entrypoint ls lumen-api:<sha> -la /app` or `cat /app/.env`. `ENV`/`ARG` values, instead, **are** visible in `history --no-trunc` and `inspect`. **Honesty note for the script:** "found with `docker history`" alone overstates what history shows; history points to the layer, a look into the filesystem proves it.
- **The real fix** has three parts: `.dockerignore` (`.env`, `.git`, `node_modules`), rebuild and redeploy, and **rotate the credential** if the image was pushed or shared. Rotation is what a real team does; beginners stop at `.dockerignore`. High (consequence of the layer model).
- **Multi-stage** "selectively copy artifacts from one stage to another, leaving behind everything you don't want in the final image" ([Multi-stage](https://docs.docker.com/build/building/multi-stage/)). It helps only if the final stage copies specific paths (`COPY --from=build /app/dist ./dist`), not `COPY . .` again. High.
- **Current secrets practice:** runtime secrets go in at run time (`env_file:`), never in the image. For build-time secrets (a private npm token) the current tool is `RUN --mount=type=secret,id=npmrc,target=/root/.npmrc npm ci` + `docker build --secret id=npmrc,src=$HOME/.npmrc .`; default path `/run/secrets/<id>`. The docs warn: "Build arguments and environment variables are inappropriate for passing secrets to your build" ([Build secrets](https://docs.docker.com/build/building/secrets/)). High. For a first-week dev: knowing it exists is enough; it can be a field note.

**Tags: SHA vs `latest`.** A tag is a movable pointer. `latest` is only "the previous version" until someone builds or pulls a new `latest`; after that, rollback to `latest` redeploys the broken one. Tagging by commit SHA gives one immutable name per build and links the running container to a commit. High (consensus: [Microsoft Learn](https://learn.microsoft.com/en-us/azure/container-registry/container-registry-image-tag-version), already cited in section 5).

**Healthchecks.** Dockerfile `HEALTHCHECK` defaults ([reference](https://docs.docker.com/reference/dockerfile/#healthcheck)): `interval` 30s, `timeout` 30s, `start-period` 0s, `start-interval` 5s, `retries` 3. Probe exit codes: `0` healthy, `1` unhealthy, `2` reserved. States: `starting` → `healthy`/`unhealthy` (after `retries` consecutive failures, once the start period ends). Compose uses the same fields (`test`, `interval`, `timeout`, `retries`, `start_period`, `start_interval`):

```yaml
healthcheck:
  test: ['CMD', 'wget', '-qO-', 'http://localhost:3000/health']
  interval: 10s
  retries: 3
  start_period: 20s
```

- `docker ps` STATUS shows `Up 2 minutes (healthy)`, `(health: starting)` or `(unhealthy)`. High.
- `.State.Health.Log` keeps the last probe results with their output: the first place to look. Medium-High.
- **Misconceptions:** (1) "Docker restarts unhealthy containers": standalone Engine and Compose do **not**; only orchestrators (Swarm, Kubernetes) act on health. Medium-High. (2) The probe runs **inside** the container, so `localhost` there is correct (useful contrast with Act 7), and the tool must exist in the image: `curl` missing from a slim image makes it permanently unhealthy. Medium (frequent in forums).

**`docker compose up -d --wait`.** Docs ([up reference](https://docs.docker.com/reference/cli/docker/compose/up/)), High: "With `--wait`, the command exits once the services are running or healthy, and leaves them running"; `--wait-timeout` is the "Maximum duration in seconds to wait for the project to be running|healthy"; "If the process encounters an error, the exit code for this command is `1`."

- Message when a service ends up unhealthy: CI logs show `dependency failed to start: container <name> is unhealthy` with exit 1. Medium. Capture on 29.x.
- Message on timeout, from the Compose source (`pkg/compose/start.go`): `application not healthy after %s` (a Go duration, e.g. `1m0s`). Medium. Capture.
- Without a healthcheck, `--wait` only waits for `running`; it says nothing about the app working. A one-shot container that exits 0 has made `--wait` fail in some versions ([forum](https://forums.docker.com/t/behavior-of-up-wait-changed/147699)). Medium.
- **Key misconception:** `--wait` is **not** a safe deploy. When it reports `unhealthy`, the v1 container has already been replaced by v2. It tells you that you must roll back; it does not roll back. High (it follows from how `up` recreates).

**Rollback with interpolation.** `image: lumen-api:${TAG:-latest}`. `${VAR:-default}` = "value of `VAR` if set and non-empty, otherwise `default`"; `${VAR-default}` only when unset ([Interpolation](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)). Shell variables take precedence over `--env-file` and the project `.env`. High.

- `TAG=<previous sha> docker compose up -d` recreates only services whose resolved config changed. High.
- **Trap:** `TAG=...` on the command line lives for that command. The next person who runs `docker compose up -d` without it gets `latest` (or whatever `.env` says) and redeploys the broken version. The durable rollback writes `TAG=` into the interpolation `.env`. Medium (consequence of the documented precedence; frequent in practice).
- `docker compose config` shows the YAML with `${TAG}` already resolved: the way to check before deploying. High.

**`env_file:` vs `--env-file`** ([Set environment variables](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/), [Interpolation](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)), High:

|              | `env_file:` (service attribute)                                 | `.env` / `--env-file` (CLI)                                                                                            |
| ------------ | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Goes to      | The **container's** environment                                 | **Interpolation** of `${...}` in the YAML                                                                              |
| Path         | Relative to `compose.yaml`; `required: false` makes it optional | `.env` in the project directory; `--env-file` "overrides the default file path", relative to where you run the command |
| Missing file | Error, unless `required: false`                                 | `Couldn't find env file` for an explicit `--env-file`                                                                  |

Misconception: "I put `DB_HOST` in `.env`, so the container has it". Not unless the YAML references it (`environment:` or `env_file: .env`).

**Production problems for the act**

| Symptom                                                 | Cause                                            | Diagnosis                                            | Concept                                      |
| ------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------------------- | -------------------------------------------- |
| Build takes minutes on every change                     | `COPY . .` before `npm ci`                       | `--progress=plain`, no `CACHED`                      | Cache invalidation order                     |
| Build fails only on the new server or with `--no-cache` | No lockfile, `npm install` resolves new versions | Compare `npm ls`, `npm ci` error                     | Reproducibility; the cache hides it          |
| A credential is inside the image                        | `COPY . .` without `.dockerignore`               | `history` → big `COPY` layer → `run --rm ... ls -la` | Layers are immutable; rotate the secret      |
| `up --wait` exits 1, v2 `unhealthy`                     | App or healthcheck failing                       | `ps`, `inspect .State.Health`, `logs`                | Started ≠ ready; `--wait` does not roll back |
| Rollback "doesn't go back"                              | `latest` was overwritten, or `TAG` not persisted | `inspect .Config.Image`, `image ls lumen-api`        | Immutable tags; interpolation precedence     |

### 8.2 Act 6 — "¿Dónde están los pedidos?": volumes and backups

**Commands actually used:** `docker volume ls`, `docker volume inspect <v>`, `docker inspect --format '{{json .Mounts}}' lumen-db`, `docker compose down` (with and without `-v`), `docker exec lumen-db mysqldump ...`, `docker exec -i lumen-db mysql ...`.

**Three kinds of storage**, High:

- **Writable layer:** "When the container is deleted, the writable layer is also deleted" ([Storage drivers](https://docs.docker.com/engine/storage/drivers/)).
- **Named volume:** "A volume's contents exist outside the lifecycle of a given container" ([Volumes](https://docs.docker.com/engine/storage/volumes/)). `volume inspect` shows `"Driver": "local"`, `"Mountpoint": "/var/lib/docker/volumes/my-vol/_data"`, `"Name": "my-vol"`.
- **Bind mount:** a host path; "dependent on the directory structure and OS of the host machine".

**Honesty nuance (High):** the official MySQL image declares `VOLUME /var/lib/mysql`. Without a mount in the YAML, the data does **not** go to the writable layer: it goes to an **anonymous volume** (a hash name). Compose reuses it when it recreates the container, but `down` + `up` creates a new container with a **new** anonymous volume: the data "disappears", but it is still on disk, orphaned (it shows up again in Act 8). If the script says "the data was in the writable layer", it must use an image without `VOLUME`, or tell this nuance.

**`docker compose down -v`** ([down reference](https://docs.docker.com/reference/cli/docker/compose/down/)), High: by default it removes only containers and networks. `-v` = "Remove named volumes declared in the "volumes" section of the Compose file and anonymous volumes attached to containers". "Networks and volumes defined as external are never removed": `external: true` on the DB volume is the protection. Compose asks no confirmation: there is no "are you sure". Medium-High.

Misconceptions: "`down` deletes my data" (only with `-v`); "`-v` is verbose" (in `down` it means volumes); "a volume is a backup" (a volume dies with `down -v`, `volume rm` or `volume prune -a`; a backup is a file outside Docker).

**Backup and restore**, from the [MySQL image page](https://hub.docker.com/_/mysql), High:

```
docker exec lumen-db sh -c 'exec mysqldump --all-databases -uroot -p"$MYSQL_ROOT_PASSWORD"' > backup.sql
docker exec -i lumen-db sh -c 'exec mysql -uroot -p"$MYSQL_ROOT_PASSWORD"' < backup.sql
```

- **The password warning.** With a password on the command line, MySQL 8 prints `mysqldump: [Warning] Using a password on the command line interface can be insecure.` to **stderr**. Medium-High (standard client behavior; the [MySQL manual](https://dev.mysql.com/doc/refman/8.4/en/password-security-user.html) explains why it is insecure). Capture the exact line on the current `mysql:8` tag.
- Without `-t`, stderr stays separate and `backup.sql` is clean; the warning only shows in the terminal. **With `-it`**, the TTY merges stderr into stdout: the warning ends up as the first line of the dump and the restore fails with `ERROR 1064` pointing at that line ([forum report](https://forums.docker.com/t/restoring-a-dump-file-no-longer-works-change-in-command/99127)). Medium.
- **Restore needs `-i`.** Without it stdin is not attached: `mysql` receives nothing. With `-t` and redirected input, Docker refuses with `the input device is not a TTY`. Medium (practice). Capture both.
- **Quoting:** `'...$MYSQL_ROOT_PASSWORD...'` in single quotes inside `sh -c` expands **inside the container**, where the variable exists. Without `sh -c`, the host shell expands it to empty. Medium-High.
- **Verify the backup:** `head backup.sql`, file size > 0. A backup nobody restored is not a backup. Medium (consensus practice).
- The docs' generic alternative for any volume is `docker run --rm --volumes-from <c> -v $(pwd):/backup ubuntu tar cvf /backup/backup.tar /dbdata` ([Volumes](https://docs.docker.com/engine/storage/volumes/)); for a live DB, a logical dump is the safe option. High.

**Production problems:** staging lost its data after `down -v` (diagnosis: `volume ls` no longer lists `<project>_dbdata`; `inspect` of the new container shows a new volume); "the data disappeared" after `down` + `up` with an anonymous volume (diagnosis: `volume ls` shows two hash volumes, `inspect .Mounts` shows which one is mounted); empty or corrupt backup (diagnosis: `head`, file size).

### 8.3 Act 7 — "El deploy que tiró prod": networks, DNS, project names

**Commands actually used:** `docker network ls`, `docker network inspect <net>` (and `-f '{{range .Containers}}{{.Name}} {{end}}'`), `docker exec <c> getent hosts lumen-db`, `docker compose ls`, `docker compose -p <name>`, `docker inspect --format '{{json .NetworkSettings.Networks}}' <c>`.

**User networks and embedded DNS** ([Networking](https://docs.docker.com/engine/network/)), High: on a user-defined network, "containers can communicate with each other using container IP addresses or container names" through the embedded DNS server at `127.0.0.11`; on the default `bridge`, "They cannot refer to each other by name". Compose creates `<project-name>_default` and services reach each other "using the service name directly"; the host port "is only used when accessing the service from outside the network" ([Compose networking](https://docs.docker.com/compose/how-tos/networking/)).

**`localhost` inside a container** is the container itself. Symptoms: Node `connect ECONNREFUSED 127.0.0.1:3306` (wrong host: nothing listens there); `getaddrinfo ENOTFOUND lumen-db` (right name, but the container is on another network or the name is misspelled). Medium (error texts from Node; the concept is High).

**Project name from the folder** ([Project name](https://docs.docker.com/compose/how-tos/project-name/)), High. Precedence: `-p` > `COMPOSE_PROJECT_NAME` > top-level `name:` > "base name of the project directory containing your Compose file". Allowed: "lowercase letters, decimal digits, dashes, and underscores". Two `compose.yaml` files in two folders with the **same base name** (`/srv/app` and `/home/deploy/app`) are the **same project** `app` to Compose: same labels, same `app_default` network.

- `up` from one folder warns about the other's containers as orphans: `Found orphan containers ([...]) for this project. If you removed or renamed this service in your compose file, you can run this command with the --remove-orphans flag to clean it up.` Medium. Capture.
- `down` from one folder removes its containers and then fails to remove the network, because the other project's containers are still attached. Docs: "To remove a network, you must first disconnect any containers connected to it" ([network rm](https://docs.docker.com/reference/cli/docker/network/rm/)). Text reported in forums: `error while removing network: network app_default id <id> has active endpoints` ([forum](https://forums.docker.com/t/error-while-removing-network-network-has-active-endpoints/109028)). Medium. Capture: recent engines may append the endpoint names, and the Compose prefix (`failed to remove network ...`) and exit code must be confirmed.
- A deploy script with `set -e` doing `down && up -d` aborts after `down` already stopped the API: prod is down. That is the act's incident. Medium (common pattern, not a doc).
- **Trap in the fix:** `down --remove-orphans` from the wrong folder deletes the **other** project's containers. Medium ([Baeldung](https://www.baeldung.com/ops/docker-networking-network-has-active-endpoints-error)).
- **Fix:** a unique `name:` per project (or `-p`), an explicit network (`networks: lumen: name: lumen-net`, or `external: true` if it is shared on purpose), and deploying with `up -d` (it recreates only what changed) instead of `down` + `up`. High.

### 8.4 Act 8 — "No space left on device": disk and cleanup

**Commands actually used:** `df -h /var/lib/docker`, `docker system df`, `docker system df -v`, `docker image ls` (`-a`, `--filter dangling=true`), `docker image prune`, `docker image prune -a [--filter until=240h]`, `docker builder prune [-a]`, `docker volume ls -f dangling=true`, `docker volume prune [-a]`, `docker inspect --format '{{.LogPath}}' <c>`, `du -sh /var/lib/docker/containers/*/*-json.log`.

**`docker system df`** ([reference](https://docs.docker.com/reference/cli/docker/system/df/)), High for the columns: `TYPE TOTAL ACTIVE SIZE RECLAIMABLE`, rows `Images`, `Containers`, `Local Volumes` (the docs' example is old; current versions add a `Build Cache` row, Medium). `-v` adds sections `Images space usage:`, `Containers space usage:`, `Local Volumes space usage:` (plus build cache in current versions, Medium) with `SHARED SIZE` / `UNIQUE SIZE` per image. Capture the full 29.x output (29.5 fixed the shared/unique sizes in `-v`). **`system df` does not count container logs**: they are under `/var/lib/docker/containers/` and must be measured with `du`. Medium-High.

**Dangling vs unused** ([image ls](https://docs.docker.com/reference/cli/docker/image/ls/), [image prune](https://docs.docker.com/reference/cli/docker/image/prune/)), High:

- **Dangling:** untagged images, `<none>:<none>`, that appear when a new build takes the tag away from the previous image. Hidden by default.
- **Unused:** any image no container (running or stopped) uses, even if tagged.
- `docker image prune`: "Remove all dangling images". Safe.
- `docker image prune -a`: "also remove all images not referenced by any container". Prompt: `WARNING! This will remove all images without at least one container associated to them.` / `Are you sure you want to continue? [y/N]`. Output: `Deleted Images:` ... `Total reclaimed space: ...`.
- **The rollback danger:** `lumen-api:<previous sha>` has no container (that is the point of a rollback image), so `-a` deletes it. `--filter until=240h` does not protect it either if it is old. Safe cleanup: `image prune` (dangling), then `docker rmi` of explicit old tags, keeping the last N SHAs. If the registry has the image, rollback still works but needs a `pull` (slower, and impossible if the registry is down). High (from the definitions) / Medium (keep-N as practice).

**Build cache:** `docker builder prune` removes dangling build cache; `-a` "Remove all unused build cache, not just dangling ones"; `--filter until=24h`; `--keep-storage` ([reference](https://docs.docker.com/reference/cli/docker/builder/prune/)). High. Deleting it only makes the next build slower. Newer Buildx versions add `--reserved-space`, `--max-used-space`, `--min-free-space`: Capture before mentioning them.

**`system prune`** ([reference](https://docs.docker.com/reference/cli/docker/system/prune/)), High. Default prompt: `WARNING! This will remove:` / `- all stopped containers` / `- all networks not used by at least one container` / `- all dangling images` / `- unused build cache`. Volumes only with `--volumes`; with `-a` it removes "all images without at least one container associated to them" (the rollback danger again). Misconception: "`system prune` is the safe cleanup button".

**Orphaned volumes** ([volume prune](https://docs.docker.com/reference/cli/docker/volume/prune/)), High: since API 1.42, `docker volume prune` removes only **anonymous** volumes: prompt `WARNING! This will remove anonymous local volumes not used by at least one container.`; `-a` "Remove all unused volumes, not just anonymous ones". **Danger linking to Act 6:** after a `compose down` (without `-v`) the DB's named volume has no container, so it counts as "unused" and `volume prune -a` deletes it. Act 6's orphaned anonymous volumes are the legitimate thing to clean, after checking with `volume inspect` that no data is needed.

**Logs** ([json-file](https://docs.docker.com/engine/logging/drivers/json-file/), [Configure logging](https://docs.docker.com/engine/logging/configure/)), High:

- "The default logging driver is `json-file`." "By default, no log-rotation is performed." `max-size` "Defaults to -1 (unlimited)"; `max-file` defaults to 1 and is "Only effective when `max-size` is also set". The docs recommend "Use the `local` logging driver to prevent disk-exhaustion".
- Global, in `/etc/docker/daemon.json` (values as **strings**): `{"log-driver": "json-file", "log-opts": {"max-size": "10m", "max-file": "3"}}`. Needs a daemon restart and applies only "for newly created containers": existing containers keep unlimited logs until they are **recreated** (Act 2's lesson again).
- Per service in Compose: `logging: { driver: json-file, options: { max-size: "10m", max-file: "3" } }`. Takes effect when `up -d` recreates the service. High (`logging` is a documented service attribute).
- Emergency: `truncate -s 0 "$(docker inspect --format '{{.LogPath}}' <c>)"`. **Misconception:** `rm` of the `-json.log` does not free space while the daemon keeps it open. Medium (Linux behavior, common advice).

**`no space left on device` symptoms** (Medium, the texts vary by component; Capture the ones the simulator shows): `docker build` fails with `ERROR: failed to solve: ... no space left on device`; `docker pull` fails writing a layer; MySQL errors with `Errcode: 28 - No space left on device` and the API starts returning 500; the app stops writing logs. Diagnosis order: `df -h` (which filesystem), `docker system df` (images, cache, volumes), `du` on container logs.

**Production problems:** disk full from unrotated logs of a chatty container; from old SHA images plus build cache on the build server; cleanup that deleted the rollback image (`prune -a`) right before a rollback was needed; `volume prune -a` that deleted a stopped DB's data.

### 8.5 Where these acts differ from the classic progression

- Books teach `build` before `run`; here the dev builds only after three acts of operating, so Act 4 can start from "why did the deploy fail" instead of "write your first Dockerfile". The Dockerfile already exists; the dev **reads and fixes** it (order, `.dockerignore`, multi-stage).
- Books present volumes as "how to persist"; here they appear as **data loss** (Act 6) and later as **disk usage** (Act 8). The same object is seen from three sides.
- Books treat `prune` as a hygiene footnote; in production it collides with rollback (Act 5) and with data (Act 6). Act 8 is the act where earlier decisions come back.
- Health and `--wait` are usually an appendix of Compose; here they are the deploy gate and the trigger for the rollback.

### 8.6 Open questions to check against real experience

1. Is deploy really `up -d --wait` on the server, or a CI pipeline that pulls from a registry? It defines whether rollback is "local image" or "pull".
2. How many old SHA images does a real team keep for rollback, and who cleans them (cron, CI, by hand)?
3. Was the leaked secret caught by `history`, by an image scanner, or by someone exploring the image?
4. Are backups `mysqldump` via `docker exec`, or a managed DB? A logical dump on a single server is credible for Lumen's size.
5. Has the "same folder name" collision actually been seen, or is a shared external network more common?

---

## 9. A container with no memory limit saturates the host

Scope: the incident where one container **without** `-m` / `mem_limit` grows until the whole of `prod-01` runs out of memory. World facts taken from `script.md`: Ubuntu, **8 GB of RAM (`docker stats` LIMIT `7.765GiB`), 2 vCPUs, no swap**; services `lumen-web` (nginx), `lumen-api`, `lumen-worker` (`mem_limit: 512m` after Act 3), `lumen-redis`, `lumen-db` (`mysql:8.0`) and, in later acts, `lumen-recos`; the Node services build from `node:20-alpine`. Target stack: **Docker Engine 29, cgroup v2 with the systemd cgroup driver, Ubuntu 24.04 (kernel 6.8 GA)**. Same confidence legend as section 8 (High / Medium / Capture).

This incident is the mirror of Act 3: there the **cgroup** OOM killer enforced a limit and killed the right process; here there is no limit, so the **global** OOM killer acts for the whole machine and may kill a bystander.

### 9.1 What really happens without a limit

- **No limit is the default.** Docker docs: by default a container has no resource constraints, and if the host runs out of memory the kernel "starts killing processes to free up memory. Any process is subject to killing, including Docker and other important applications" ([Resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)). High.
- **The order of degradation on a host with no swap** (Medium-High: kernel reclaim behavior, consistent across troubleshooting write-ups; Capture for timings):
  1. Free memory falls; the kernel reclaims **page cache** first (`buff/cache` in `free -h` shrinks). Reads that used to hit cache go to disk: MySQL and the apps get slower.
  2. Without swap, **anonymous memory (heaps, buffer pools) cannot be reclaimed at all**; only file-backed pages can. When cache is gone, the kernel keeps evicting the code pages of running programs, which must be re-read from disk: the machine **thrashes**. SSH logins, `docker` commands and the store itself become very slow, sometimes for minutes; `kswapd0` shows up with high CPU in `top` and I/O wait rises. With swap, the same phase is longer and slower, and the kill comes later.
  3. When reclaim makes no progress, the kernel runs the **global OOM killer** and kills one process with SIGKILL.
- **Who dies: the badness score.** `oom_badness()` in the kernel scores each process as resident memory + swap entries + page tables, then adds `oom_score_adj` scaled to the machine's size; `-1000` means "never" ([mm/oom_kill.c](https://github.com/torvalds/linux/blob/v6.8/mm/oom_kill.c)). High. Visible per process in `/proc/<pid>/oom_score` and `/proc/<pid>/oom_score_adj`.
  - **Containers default to `oom_score_adj` 0** ("The OOM priority on containers isn't adjusted", [Resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)). High.
  - **dockerd runs at `-500` and containerd at `-999`**, set by the systemd units shipped with the packages (`OOMScoreAdjust=-500` in [docker.service](https://github.com/moby/moby/blob/master/contrib/init/systemd/docker.service), `OOMScoreAdjust=-999` in [containerd.service](https://github.com/containerd/containerd/blob/main/containerd.service)). The daemon flag `--oom-score-adjust` that used to do it was deprecated in v24 and removed in v25; since v20.10 the daemon no longer adjusts its own score ([Deprecated features](https://docs.docker.com/engine/deprecated/)). High. Old blog posts that say "dockerd sets -500 on itself" describe the old mechanism; the value is the same.
  - **Honesty point for the script (High, from the formula):** with every container at 0, the victim is simply **the process with the most memory at that moment**. That is usually the **leaker itself**, not MySQL. MySQL is the victim only if `mysqld` is bigger than the culprit when the kill happens. That happens for real, and it is the classic "MySQL died but it wasn't MySQL's fault" story, when MySQL was sized for a dedicated server on a shared host: the MySQL manual says "On dedicated servers, up to 80% of physical memory is often assigned to the buffer pool" ([Buffer Pool](https://dev.mysql.com/doc/refman/8.4/en/innodb-buffer-pool.html)), and `innodb_dedicated_server` sets the pool to 0.75 × detected memory above 4 GB ([dedicated server](https://dev.mysql.com/doc/refman/8.4/en/innodb-dedicated-server.html)). The default pool is 128 MB ([resize page](https://dev.mysql.com/doc/refman/8.4/en/innodb-buffer-pool-resize.html)), with which `mysqld` stays far smaller than a leaking app. The manual does not say whether `innodb_dedicated_server` reads a cgroup limit or host RAM inside a container: not verified. So, for the script: **if the story needs MySQL to die, `lumen-db` must be configured with a large buffer pool** (for example `--innodb-buffer-pool-size=4G` in the Compose `command:`) and the culprit must still be smaller than `mysqld` when the memory runs out. After the restart MySQL's pool starts empty and small, so the **next** OOM kills the culprit: a believable sawtooth.
  - **The process that triggers the OOM is not necessarily the victim or the culprit.** The first line names whoever happened to ask for memory (`<comm> invoked oom-killer: ...`). High (source). A classic misreading in forums.
- **`memory.oom.group`** (kill a whole cgroup together) exists in cgroup v2 ([cgroup v2 docs](https://docs.kernel.org/admin-guide/cgroup-v2.html)); Docker does not expose it as a flag. Medium (no `docker run` flag documented for it). Out of scope.

### 9.2 What the kernel log shows

Format strings from the kernel source ([mm/oom_kill.c](https://github.com/torvalds/linux/blob/v6.8/mm/oom_kill.c), [mm/memcontrol.c](https://github.com/torvalds/linux/blob/v6.8/mm/memcontrol.c), v6.8 = Ubuntu 24.04 GA), High for the format:

```
<comm> invoked oom-killer: gfp_mask=%#x(%pGg), order=%d, oom_score_adj=%hd
...                                   (Mem-Info, per-zone counters)
Tasks state (memory values in pages):
[  pid  ]   uid  tgid total_vm      rss rss_anon rss_file rss_shmem pgtables_bytes swapents oom_score_adj name
...                                   (one row per process: mysqld, node, nginx, redis-server, dockerd...)
oom-kill:constraint=<CONSTRAINT>,nodemask=...,cpuset=...,mems_allowed=0,<context>,task=<comm>,pid=<pid>,uid=<uid>
<message>: Killed process <pid> (<comm>) total-vm:<n>kB, anon-rss:<n>kB, file-rss:<n>kB, shmem-rss:<n>kB, UID:<uid> pgtables:<n>kB oom_score_adj:<n>
oom_reaper: reaped process <pid> (<comm>), now anon-rss:0kB, file-rss:0kB, shmem-rss:0kB
```

(Captured in iteration 10, 9.11: on Ubuntu 24.04's 6.8.0 no kill printed the `oom_reaper:` line, and the real block also prints `Hardware name:`, the call trace and, for a cgroup OOM, about 50 counters under `Memory cgroup stats for …`.)

How to tell the two kinds of OOM apart:

|                   | Global OOM (no limit, host out of memory)                | cgroup OOM (container over its limit, Act 3)                   |
| ----------------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| `constraint=`     | `CONSTRAINT_NONE`                                        | `CONSTRAINT_MEMCG`                                             |
| Context           | `,global_oom,task_memcg=/system.slice/docker-<id>.scope` | `,oom_memcg=/system.slice/docker-<id>.scope,task_memcg=...`    |
| Kill line starts  | `Out of memory: Killed process ...`                      | `Memory cgroup out of memory: Killed process ...`              |
| Extra lines       | Host-wide Mem-Info                                       | `memory: usage <n>kB, limit <n>kB, failcnt <n>` for the cgroup |
| Candidate victims | **Every** process on the host                            | Only the processes in that container                           |

- **A real global-OOM capture with a container** (MySQL 5.7 image, from a [Docker forum thread](https://forums.docker.com/t/mysql-5-7-docker-image-breaks-the-system/132678)): `oom-kill:constraint=CONSTRAINT_NONE,nodemask=(null),cpuset=user.slice,mems_allowed=0,global_oom,task_memcg=/system.slice/docker-<id>.scope,task=mysqld,...` and `Out of memory: Killed process 874860 (mysqld) total-vm:16859328kB, anon-rss:11693008kB, file-rss:4kB, ...`. It confirms the shape and that `task_memcg` is how you map the victim to a container: the `<id>` in `docker-<id>.scope` is the full container ID. Medium-High (one real capture plus the source).
- **Where to read it:** `sudo dmesg -T | grep -i -A1 'killed process'` or `journalctl -k --since "1 hour ago" | grep -i oom` (journal lines look like `<date> prod-01 kernel: Out of memory: Killed process ...`). High.
- **Permissions gotcha (Medium-High):** Ubuntu has restricted `dmesg` to root since 20.10 (`kernel.dmesg_restrict=1`, [Launchpad](https://launchpad.net/bugs/1886112)): a non-root user gets `dmesg: read kernel buffer failed: Operation not permitted` ([bug 1952353](https://bugs.launchpad.net/bugs/1952353)). `journalctl` without `sudo` shows only the user's own messages unless the user is in `adm` or `systemd-journal` (Medium, standard systemd behavior; captured in 9.11: on a server where the user has no journal file of their own, it opens nothing, `No journal files were opened due to insufficient permissions.`, exit 1). **World decision needed:** the `dev` user on `prod-01` has no `sudo` so far. Either `dev` is in `adm` (then `journalctl -k` works), or Lucía reads the kernel log, or the simulator gives `sudo` for these two commands. Capture the exact `journalctl` hint text on 24.04.

### 9.3 What Docker shows for the victim

- **`docker ps` / `inspect`:** if the victim is the container's main process (PID 1, like `mysqld` in `lumen-db`), the container exits with **137** and the restart policy brings it back (`unless-stopped`): `RestartCount` +1, `Up 2 minutes` while the others say `Up 3 days`. MySQL then runs **crash recovery** on start (InnoDB log lines about recovery). High for 137 and the restart; Capture for MySQL 8.0's exact recovery lines.
- **`State.OOMKilled` for a global OOM: `true` on cgroup v2, confirmed by the capture (9.11), and cleared by the policy restart a fraction of a second later.** The chain, read in source code:
  1. The kernel increments `oom_kill` in the victim's cgroup `memory.events` for **any** OOM kill: "The number of processes belonging to this cgroup killed by any kind of OOM killer" ([cgroup v2 docs](https://docs.kernel.org/admin-guide/cgroup-v2.html); the call is `memcg_memory_event_mm(mm, MEMCG_OOM_KILL)` in `__oom_kill_process`, global or not).
  2. containerd's cgroup v2 OOM watcher publishes the OOM event when that `oom_kill` counter grows (it used to watch `oom`, which a global OOM does not raise; changed in [containerd commit 1c68f50](https://github.com/containerd/containerd/commit/1c68f50378b3562e7497d42973ba610945c4bc66)).
  3. dockerd sets `c.State.OOMKilled = true` on that event and emits the `oom` event ([daemon/monitor.go](https://github.com/moby/moby/blob/master/daemon/monitor.go)); `setRunning` resets it to `false` on the next start ([daemon/container/state.go](https://github.com/moby/moby/blob/master/daemon/container/state.go)).
  - Consequences, if the capture confirms it: (a) on cgroup v2, `OOMKilled: true` does **not** prove the container exceeded **its own** limit: `HostConfig.Memory` `0` plus `OOMKilled: true` means "the host ran out and the kernel picked this one". That contrast is the diagnostic key of the incident. (b) On cgroup v1 the old OOM notification only fired for limit OOMs, which is why older forum answers say `OOMKilled` stays `false` for host OOMs ([forum](https://forums.docker.com/t/understanding-the-oom-killer/94575)). (c) It is set even if the killed process was not PID 1 and the container kept running. (d) After the restart, `OOMKilled` is back to `false`, so after an `unless-stopped` restart the evidence is in `docker events`, the kernel log and `RestartCount`, not in `inspect`. Detection has also been reported as flaky on cgroup v2 ([moby#41929](https://github.com/moby/moby/issues/41929)). The script should not hinge on `OOMKilled` alone.
- **`docker events --filter event=oom --since 1h`** lists the `oom` events with the container name. Medium; Capture the exact line format on 29.x.

### 9.4 How a dev sees it (day-to-day order)

| Need                                 | Command                                                                                   | What it teaches / gotcha                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is the host short of memory?         | `free -h`                                                                                 | Columns `total used free shared buff/cache available`, rows `Mem:` and `Swap:` (procps). Look at **`available`**, not `free`: Linux uses free RAM as cache. `Swap: 0B 0B 0B` on prod-01. High (format); Capture with prod-01's numbers.                                                                                                                                                   |
| Which container is eating it?        | `docker stats --no-stream` (or `--format "table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}"`) | **Without a limit, LIMIT shows the host's total** (`7.765GiB` on prod-01, already captured in block R) and MEM % is relative to the host. Misconception: "it has a 7.7 GiB limit". On cgroup v2, MEM USAGE subtracts `inactive_file` (cache) ([stats reference](https://docs.docker.com/reference/cli/docker/container/stats/)). High.                                                    |
| Which process, from the host's side? | `top` (Shift+M sorts by memory), `ps -eo pid,rss,comm --sort=-rss \| head`                | Containers are host processes: `top` shows `mysqld`, three `node`, `nginx`, `redis-server`. **Three `node` processes**: which container is which? `cat /proc/<pid>/cgroup` → `0::/system.slice/docker-<id>.scope`, or `docker top <c>`, or `docker inspect -f '{{.State.Pid}}' <c>`. Medium-High ([runmetrics](https://docs.docker.com/engine/containers/runmetrics/) gives the v2 path). |
| Who was killed, and why?             | `journalctl -k \| grep -i oom`, `dmesg -T`                                                | Section 9.2.                                                                                                                                                                                                                                                                                                                                                                              |
| Is the host under pressure now?      | `cat /proc/pressure/memory`                                                               | PSI: `some avg10=... avg60=... avg300=... total=...` and `full ...`; "some" = share of time at least some tasks stall on memory, "full" = all non-idle tasks stall ([PSI docs](https://docs.kernel.org/accounting/psi.html)). High for the format; Medium that it is enabled on Ubuntu's kernel (Capture). **Rare** for an app dev: monitoring tools read it, people seldom do.           |
| Per-container kernel counters        | `cat /sys/fs/cgroup/system.slice/docker-<id>.scope/memory.events`                         | `oom`, `oom_kill`, `max`, `high`... **Rare**; useful only to confirm 9.3.                                                                                                                                                                                                                                                                                                                 |

Misconception worth an explicit beat: the `docker stats` of the **culprit** may look small right after the kill (it was the victim and restarted, or it was not killed but MySQL was), so the evidence is a **time series**: `docker stats` twice a few minutes apart, or the monitoring graph, showing one container climbing. Medium (consequence of the mechanics).

### 9.5 Containing it

**Live, on the running container: `docker update`.**

- `docker update --memory 1g --memory-swap 1g lumen-recos` "dynamically updates container configuration" ([update reference](https://docs.docker.com/reference/cli/docker/container/update/)); on cgroup v2 runc writes `memory.max` (and `memory.swap.max`, and `memory.low` for a reservation) of the running container's cgroup ([opencontainers/cgroups fs2/memory.go](https://github.com/opencontainers/cgroups/blob/main/fs2/memory.go)). It applies **immediately**, no restart. High (docs) / Medium (source for the file names).
- **If current usage is above the new limit (cgroup v2):** the write does **not** fail. The kernel's `memory_max_write` loops: drains per-CPU stock, tries reclaim, and when reclaim cannot bring usage under the new max it records an `oom` event and **runs the cgroup OOM killer** inside that container ([mm/memcontrol.c](https://github.com/torvalds/linux/blob/v6.8/mm/memcontrol.c)). With a single-process Node container that means: the container dies at once with 137 (`CONSTRAINT_MEMCG` in the kernel log, `OOMKilled: true`) and restarts under its policy, now capped. Medium-High (kernel source); Capture the exact `docker update` output and the container state on 29.x.
  - runc has a pre-check that would refuse instead (`rejecting memory limit %d <= usage %d`, `CheckMemoryUsage` in [fs2/fs2.go](https://github.com/opencontainers/cgroups/blob/main/fs2/fs2.go)), but it only runs when the runtime spec asks for `checkBeforeUpdate`, and dockerd does not set it ([daemon/update_linux.go](https://github.com/moby/moby/blob/master/daemon/update_linux.go) sets only Limit, Reservation and Swap). Medium.
  - On **cgroup v1** the same write fails with `EBUSY` and runc reports `unable to set memory limit to <n> (current usage: <n>, peak usage: <n>)` ([runc#3986](https://github.com/opencontainers/runc/issues/3986)). Old answers describe that behavior; it is not prod-01's. Medium.
- **Swap pairing:** the script already captured the `Memory limit should be smaller than already set memoryswap limit` error for a container that **had** a limit (act3-17). For a container with **no** limit, `-m 1g` alone: Captured (9.11): the same conflict error, exit 1, and nothing changes (`Memory` and `MemorySwap` stay `0`).
- **`docker update` is a tourniquet, not the fix:** the next `docker compose up -d` recreates the container from the file and the limit disappears if it is not in `compose.yaml` (Act 3's lesson). High.

**Durable, in `compose.yaml`.**

- `mem_limit: 1g` (service attribute) or `deploy.resources.limits.memory: 1G`; "When both are set, `mem_limit` must be consistent with the `limits.memory` attribute" ([Compose container spec](https://github.com/compose-spec/compose-spec/blob/main/container_spec.md), [deploy spec](https://docs.docker.com/reference/compose-file/deploy/)). High.
- `memswap_limit` equal to the memory value means no swap; unset means as much swap again "if the host ... has swap memory configured" (same spec). High.
- Misconception: "`deploy:` is only for Swarm and Compose ignores it". That was true for the old `docker-compose` v1 without `--compatibility`; Compose v2 applies `deploy.resources.limits` to plain containers. Medium (practice and community consensus; the deploy page itself does not say). Capture: `docker compose up -d` with `deploy.resources.limits.memory` and `inspect .HostConfig.Memory`.
- `mem_reservation` / `--memory-reservation`: Docker calls it a soft limit "activated when Docker detects contention or low memory" ([Resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)); on cgroup v2 runc writes it to `memory.low`, a best-effort **protection** from reclaim, not a cap. Medium. Occasional; not the fix for this incident.
- `oom_score_adj` / `--oom-score-adj` (range -1000 to 1000): makes a container a preferred or protected victim. The docs warn not to "circumvent these safeguards by manually setting `--oom-score-adj` to an extreme negative number ... or by setting `--oom-kill-disable`", and to disable the OOM killer only where `-m` is also set ([Resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)). High. **Rare** in day-to-day work; a senior might give `lumen-db` a negative value so that a leak elsewhere does not take the database, but it only moves the problem: the real protection is limits everywhere.

**Why every service gets a limit.** With a limit, a leak becomes a **local** cgroup OOM (the culprit dies, Act 3) instead of a **global** one (anyone dies). Sizing practice (Medium, consensus of guides, not an official rule): observe `docker stats` under normal load, set each limit above the observed peak with headroom, and keep the **sum of limits** below host RAM minus a reserve for the OS, dockerd and the page cache. On prod-01 that means something like: MySQL's limit above its buffer pool plus per-connection memory; Redis with its own `maxmemory` (default `0`, no limit, on 64-bit: [Redis docs](https://redis.io/docs/latest/develop/reference/eviction/)) and a container limit above it; Node services sized from their heap plus off-heap. A limit set **below** what a service really needs turns it into a restart loop (Act 3 again).

### 9.6 Root cause in a Node.js service, and what "optimize" means

**Typical causes (Medium, consensus of troubleshooting articles; High for the Node APIs named):** an unbounded in-memory cache (`const cache = new Map()` keyed by product, user or query, never evicted: by far the most common story); arrays or maps that only grow (sessions, per-request records); event listeners or timers added per request and never removed; closures holding large objects; big `Buffer`s kept around (images, PDFs, response bodies).

**The Node heap limit changes the story. Read before writing the incident.**

- V8 caps the JavaScript heap. `--max-old-space-size=SIZE` (MiB) "Sets the max memory size of V8's old memory section"; the docs suggest 1536 on a 2 GiB machine "to leave some memory for other uses" ([Node CLI](https://nodejs.org/api/cli.html)). Newer Node lines also have `--max-old-space-size-percentage` ("percentage of available system memory"). High. Both work in `NODE_OPTIONS`.
- **Default size:** Node reads the memory it may use (cgroup limit or host RAM) through libuv; Kubernetes' docs state that Node "reads cgroup v2 memory limits (through libuv) starting with Node.js v20.3.0", and that older lines "may read the host's total memory" ([Kubernetes cgroups](https://kubernetes.io/docs/concepts/architecture/cgroups/)). High. Red Hat measured on Node 20: heap about 50 % of the container's memory up to 4 GiB, then flat at about 2 GiB (table: 1 Gi → 520 Mi, 4 Gi → 2080 Mi, 5 Gi → 2080 Mi) ([Red Hat](https://developers.redhat.com/articles/2025/10/10/nodejs-20-memory-management-containers)). Medium (one vendor measurement).
- **Consequence for an unlimited container on an 8 GB host:** a pure **JS-heap** leak in one Node process hits V8's ~2 GiB cap and the process **aborts itself** with `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory` (often preceded by `Ineffective mark-compacts near heap limit`), **no** OOM killer involved. Medium-High (very consistent across community reports). The exit code is not 134: with node as PID 1 the capture gave **139** (9.11). That is **not** enough to exhaust 8 GB. For the host to saturate honestly, the story needs one of:
  1. **Off-heap growth:** `Buffer`/`ArrayBuffer` memory is outside the old-space limit (visible as `external` / `arrayBuffers` in `process.memoryUsage()`), so a cache of Buffers grows RSS without a heap-limit crash. Medium-High.
  2. **A raised heap cap:** someone "fixed" an earlier heap crash with `NODE_OPTIONS=--max-old-space-size=6144`. Very realistic, and it teaches that raising the cap "only delays an OutOfMemory exception" (Red Hat). Medium-High.
  3. **Several big processes** together (e.g. a 4 GB MySQL pool plus a 2.5 GB Node leak plus the rest), which also makes `mysqld` the largest process and the global victim (9.1).
     Option 3 combined with 1 or 2 is the most believable way to get "MySQL dies, recos is the culprit".
- **Honesty check for Act 3 (flag, not a research claim; settled by the capture in 9.11: under 256 MiB the heap cap is its 259 MiB floor, above the limit, and even a pure heap leak ends in the cgroup kill, 137):** the worker runs on `node:20-alpine` with `mem_limit: 256m`. If Node 20 sizes its heap at roughly half the cgroup limit, a JS-heap leak in the worker would end in the **heap-limit abort (134, `OOMKilled: false`)** before the cgroup kill at 256 MiB. Act 3's 137 + `OOMKilled: true` is honest if the batch's memory is mostly off-heap (for example PDF or file Buffers) or the worker sets a higher `--max-old-space-size`. Capture: `docker run --rm -m 256m node:20-alpine node -e "console.log(require('v8').getHeapStatistics().heap_size_limit/1048576)"`, and the same without `-m` on an 8 GB host.

**What "optimize" realistically means, after containing** (Medium, consensus practice):

1. **Contain first:** a limit on the culprit (and on everything), so the next leak kills only the culprit. A restart policy turns the leak into periodic restarts while the fix is written. This is a **stopgap**, and teams say so.
2. **Confirm it is a leak and not just a working set that needs more:** memory that plateaus is a size problem (raise the limit); memory that grows with traffic or time and never comes back after GC is a leak. `docker stats` over time, `process.memoryUsage()` in a debug endpoint or log line.
3. **Find what holds the memory:** heap snapshots (`node --heapsnapshot-signal=SIGUSR2`, `v8.writeHeapSnapshot()`, `--heapsnapshot-near-heap-limit`, Chrome DevTools via `--inspect`) and compare two snapshots taken minutes apart. High (Node APIs); in practice this is done on staging or a local repro, not on prod-01.
4. **Fix the code:** bound the cache (an LRU with `max` entries / `maxSize` / TTL), or move it to Redis with `maxmemory` and an eviction policy such as `allkeys-lru` ([Redis eviction](https://redis.io/docs/latest/develop/reference/eviction/)); remove listeners; stop keeping Buffers. **Trap (High, from the Redis docs):** `lumen-redis` also holds the email queue, and `allkeys-*` policies may evict **any** key, queue included. The docs suggest `volatile-*` policies (only keys with a TTL) when one instance mixes cache and persistent keys, or better "two separate Redis instances".
5. **Make heap and limit coherent:** keep the default (Node ≥20.3 follows the cgroup limit) or set `--max-old-space-size` explicitly **below** the container limit, leaving room for off-heap memory. Common advice is around 75 % of the limit: Medium, blog consensus, not an official figure.

For a first-week dev, steps 1 and 2 are the job; 3 and 4 are "open the ticket with evidence" for whoever owns `recos`. Medium (judgment, matches the chapter's operate-first stance).

### 9.7 Production problems for the incident

| Symptom                                                                     | Cause                                                                     | Diagnosis                                                                                                    | Concept                                               |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| The whole store is slow, SSH is slow, then recovers                         | Host near OOM: page cache gone, thrashing                                 | `free -h` (`available` low, `buff/cache` tiny), `top` (`kswapd0`, I/O wait), PSI                             | Memory is shared by every container on the host       |
| `lumen-db` restarted on its own, checkout errors for a minute               | Global OOM killer picked `mysqld` (largest RSS)                           | `docker ps` (`Up 2 minutes`), `inspect` (137, `RestartCount`), `journalctl -k` (`CONSTRAINT_NONE`, `mysqld`) | The victim is not the culprit; badness = biggest RSS  |
| `OOMKilled: true` on a container with `HostConfig.Memory` `0`               | Global OOM, counted in the container's cgroup (cgroup v2, to be captured) | `inspect` both fields, then the kernel log                                                                   | Global vs cgroup OOM                                  |
| `docker stats` shows LIMIT `7.765GiB` for almost everything                 | No limits set                                                             | `stats`, `inspect .HostConfig.Memory`, `compose.yaml`                                                        | Unlimited = the whole host                            |
| `recos` restarts every few hours, exit 134, "JavaScript heap out of memory" | JS-heap leak reaching V8's cap                                            | `logs`, exit code                                                                                            | 134 (abort) vs 137 (killed); heap cap vs cgroup limit |
| After `docker update -m` the container died at once                         | New limit below current usage: the kernel OOM-killed inside the cgroup    | `inspect` (137, OOMKilled), kernel log (`CONSTRAINT_MEMCG`)                                                  | Limits are enforced immediately on cgroup v2          |
| The limit "came back off" after a deploy                                    | `docker update` only; `compose up -d` recreated from the file             | `inspect .HostConfig.Memory` → `0`                                                                           | The file is the source of truth                       |

**Day-to-day vs rare** (Medium, judgment from the sources' emphasis): daily or weekly: `docker stats`, `free -h`, reading `OOMKilled`/exit codes, setting `mem_limit` in Compose. Occasional (a few times a year, during an incident): the kernel log, `docker update` on a live container, mapping a PID to a container. Rare for an app dev: `oom_score_adj`, `memory-reservation`, PSI, `memory.events`, `--oom-kill-disable`.

### 9.8 Where this differs from the classic progression

- Books present `--memory` in a "resource constraints" chapter as a tuning option, usually after Compose. Here limits arrive as **the cure for an outage**, and in two steps: Act 3 shows a limit doing its job (local OOM), this incident shows what the absence of a limit costs (global OOM, wrong victim). The concept is the same, seen from both sides.
- Books stop at the container; this incident forces one step **below Docker** (host memory, kernel log, process-to-container mapping), which is where real on-call work happens and where the "a container is a process on the host" model from Act 1 pays off.
- Books treat "optimize memory" as code work. Here the order is the operator's: **contain, then measure, then fix**, and the dev's deliverable is evidence for the owner of the service.

### 9.9 Captures needed (Engine 29, Ubuntu 24.04, cgroup v2, no swap)

1. `free -h` on an 8 GB VM: idle, and near OOM.
2. `docker stats --no-stream` with one unlimited container climbing (LIMIT and MEM % columns).
3. A full global-OOM kernel log (`journalctl -k`) where `mysqld` in a container is the victim: the `invoked oom-killer` line, the `oom-kill:constraint=CONSTRAINT_NONE,...` line with Ubuntu's real `cpuset=` value, the `Out of memory: Killed process` line and the `oom_reaper` line.
4. `docker inspect lumen-db` right after that kill and after its restart: `State.OOMKilled`, `ExitCode`, `RestartCount` (confirms or refutes 9.3).
5. `docker events --filter event=oom` line format.
6. `docker update --memory <below usage>` on a running unlimited Node container: CLI output, exit code, container state, kernel log; and `HostConfig.MemorySwap` after `-m` alone on an unlimited container.
7. `dmesg` as a non-root user and `journalctl -k` as a user outside `adm` on Ubuntu 24.04 (exact error and hint texts).
8. `cat /proc/pressure/memory` on Ubuntu 24.04's kernel (PSI enabled by default?).
9. `node:20-alpine` heap limit with `-m 256m`, `-m 1g` and no limit on an 8 GB host; the exact heap-OOM output and exit code.
10. MySQL 8.0's error-log lines on restart after a SIGKILL (crash recovery).
11. `compose up -d` with `deploy.resources.limits.memory` (no Swarm): `HostConfig.Memory` set.

### 9.10 Questions to check against real experience

1. Was the victim in a real host OOM the culprit or a bystander (and which one: the DB, Redis, a sidecar)?
2. How was it noticed: an alert (which metric), slowness, or a DB restart? Was the kernel log consulted, or only Docker?
3. Do real teams set limits on every service in Compose, or only on the ones that once misbehaved?
4. Is the database usually on the same host as the apps at Lumen's size, and with what buffer pool?
5. Is `NODE_OPTIONS=--max-old-space-size=...` common in real Dockerfiles, and was it ever the cause of a host OOM?

### 9.11 Capture results (iteration 10, 2026-12-11)

Captured on a disposable Ubuntu 24.04 VM (kernel 6.8.0, docker-ce 29.10, Compose 5.8, cgroup v2 with the systemd driver, containerd image store, no swap), with 4 GB instead of 8 GB: the sizes are smaller, every line's format is the same. Outputs in `reference/outputs/act9-*.txt`, script in `reference/capture-act9.sh`. High for everything below (observed).

- **Global OOM (C9-03):** invoker `connection` (a MySQL thread's comm) while its process row says `mysqld`; `cpuset=` is the **invoker's** cgroup (`docker-<db id>.scope`) and `task_memcg=` the victim's; the victim was the biggest process, recos's `node`. Getting a MySQL thread as invoker took several runs: the invoker is whatever process faults first (`docker`, `dockerd`, `redis-server`, `sshd`, `node` also appeared). With more MySQL memory than recos, `mysqld` became the victim (9.1's point). **No `oom_reaper:` line** in more than 20 kills. After the kill, the victim's veth leaves and re-joins the bridge (the same lines as any container start, C9-11).
- **`inspect` around a global kill (C9-04):** for one poll `running OOMKilled=true ExitCode=0`, then `restarting OOMKilled=true ExitCode=137 RestartCount=1`, then, about 0.3 s later, `running OOMKilled=false ExitCode=0 RestartCount=1` with `FinishedAt` at the kill. `docker events --filter event=oom` prints one `container oom <id> (labels…)` line (C9-05).
- **`docker update` below usage (C9-06):** prints the name, exit 0, in 0.1 s; the container is OOM-killed at once and restarts capped. The kernel block's invoker is **`systemd`** (PID 1, `oom_score_adj=0`, `cpuset=init.scope`), not `runc`: with the systemd cgroup driver runc asks systemd to set the scope's `MemoryMax`, and PID 1 writes `memory.max` (`memory_max_write` in the trace). `failcnt 0`, and the swap line still says `limit 9007199254740988kB` (the swap limit is written after the kill). `-m` alone on an unlimited container: Act 3's conflict error, exit 1.
- **Logs without privileges (C9-07):** `dmesg` → `read kernel buffer failed: Operation not permitted`, exit 1; `journalctl` and `journalctl -k` → systemd's three-line hint and `No journal files were opened due to insufficient permissions.`, exit 1; `kern.log` is `syslog adm 640` (`cat`/`tail` exit 1, `grep` exit 2); its prefix is `2026-12-11T11:32:37.162912+00:00 prod-01 kernel: `.
- **Node's heap cap (C9-09):** `heap_size_limit` 271,581,184 (259 MiB) under both `-m 256m` and `-m 512m`, 2,103,443,456 (about 2 GiB) unlimited on 3.8 GiB (Node 20.20). Half the memory Node sees, with a floor of about 256 MiB and a cap of about 2 GiB (Red Hat's table agrees). Under small limits the heap cap is **above** the container's limit.
- **`--no-deps` and Compose recreations (C9-10):** `up -d --no-deps web api worker recos` recreates only the services whose configuration changed (`lumen-worker Running`), no dependency lines; the store failed for about 0.5 s. Without `--no-deps`, `db` and `redis` are recreated too when their configuration changed. A plain `up -d` with nothing changed only runs the one-shot job again.
- **Buffers and heap leaks (C9-12):** a `Buffer` cache passed 2.3 GB with the heap at 3 MB and no abort. A pure heap leak under `-m 256m` is killed by the kernel (137, `OOMKilled=true`, no `FATAL ERROR`); under `-m 512m` V8 aborts first: `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`, exit **139** as PID 1, `OOMKilled=false`.
- **`journalctl -k` (C9-13):** no header line on systemd 255; `--grep` is case-insensitive only for an all-lowercase pattern (`--grep OOM` → `-- No entries --`).
- **cgroup OOM (C9-14):** invoker `node`, `GFP_KERNEL`, `memory: usage 524288kB, limit 524288kB, failcnt <hundreds>`, `swap: … limit 524288kB` (Compose's `mem_limit` gives `MemorySwap` twice the limit), `Memory cgroup stats for /system.slice/docker-<id>.scope:`.
- **Missing image (C9-15):** `Image lumen-recos:<tag> Pulling`, ` Image lumen-recos:<tag> Error pull access denied for lumen-recos, repository does not exist or may require 'docker login'` and the daemon's `Error response from daemon: …` line, exit 1, about 1 s.
- **A client during a policy restart (C9-16):** never `ENOTFOUND` (the name and the address survive the restart): `read ECONNRESET` at the kill and `connect ECONNREFUSED <ip>:<port>` until the new process listens.
- **SIGTERM (C9-17):** Node as PID 1 without a handler: `docker stop` 10.1 s, exit 137; with `process.on('SIGTERM', () => process.exit(0))`: 0.1 s, exit 0.
- **The journal without `-k` (C9-18):** `systemd[1]: docker-<id>.scope: A process of this unit has been killed by the OOM killer.`, `… Deactivated successfully.`, sometimes `… Consumed <n>s CPU time.`, and `Started docker-<id>.scope - libcontainer container <id>.` at the restart; containerd and dockerd log their own lines (`shim disconnected`, `restarting container … exitCode=137 … restartCount=1`).

---

## Sources

- [Docker Docs — Get Started workshop](https://docs.docker.com/get-started/workshop/)
- [Docker Docs — Persist the DB](https://docs.docker.com/get-started/workshop/05_persisting_data.md)
- [Docker Docs — Bind mounts](https://docs.docker.com/get-started/workshop/06_bind_mounts/)
- [Docker Docs — Using Compose](https://docs.docker.com/get-started/workshop/08_using_compose/)
- [Docker Docs — Image-building best practices](https://docs.docker.com/get-started/workshop/09_image_best/)
- [Docker Docs — Building best practices](https://docs.docker.com/build/building/best-practices.md)
- [Docker Deep Dive (Leanpub)](https://leanpub.com/dockerdeepdive)
- [Docker: Up & Running, 3rd ed. (O'Reilly)](https://oreilly.com/library/view/docker-up/9781098131814)
- [Docker in Action, 2nd ed. (Manning)](https://livebook.manning.com/book/docker-in-action-second-edition/table-of-contents)
- [Learn Docker in a Month of Lunches (Manning)](https://manning.com/books/learn-docker-in-a-month-of-lunches)
- [OWASP Docker Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html)
- [Aqua — Docker security best practices](https://www.aquasec.com/blog/docker-security-best-practices/)
- [Docker blog — 2025 State of Application Development](https://www.docker.com/blog/2025-docker-state-of-app-dev/)
- [Byteiota — Docker 71% adoption (SO Survey 2025)](https://byteiota.com/docker-hits-71-adoption-largest-tech-surge-in-2025-survey/)
- [Atatus — Fix Docker container issues](https://app.atatus.com/guides/fix-docker-container-issues)
- [DEV — Container troubleshooting playbook: OOMs, CPU, IO](https://dev.to/sajjasudhakararao/the-container-troubleshooting-playbook-ooms-cpu-and-io-19g4)
- [SadServers — Docker troubleshooting labs](https://sadservers.com/labs/docker/troubleshooting)
- [DEV — Docker networking: how containers find each other](https://dev.to/yasasbanuka/docker-networking-how-containers-actually-find-each-other-1im5)
- [OneUptime — Compose services not finding each other](https://oneuptime.com/blog/post/2026-02-08-how-to-fix-docker-compose-services-not-finding-each-other-by-name/view)
- [DEV — Docker Compose for production (lessons)](https://dev.to/polliog/docker-compose-for-production-lessons-from-deploying-a-log-management-platform-37eo)
- [Microsoft Learn — Tagging and versioning container images](https://learn.microsoft.com/en-us/azure/container-registry/container-registry-image-tag-version)
- [Codefresh — Docker tagging strategies for production](https://codefresh.io/blog/docker-tagging-strategies-deploying-production)

**Section 8 (post-MVP acts)**

- [Docker Engine 29 release notes](https://docs.docker.com/engine/release-notes/29/)
- [docker buildx build reference](https://docs.docker.com/reference/cli/docker/buildx/build/)
- [Docker Docs — Build cache](https://docs.docker.com/build/cache/)
- [Docker Docs — Build context and .dockerignore](https://docs.docker.com/build/concepts/context/)
- [Docker Docs — Multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
- [Docker Docs — Build secrets](https://docs.docker.com/build/building/secrets/)
- [Docker Docs — Building best practices](https://docs.docker.com/build/building/best-practices/)
- [Docker Docs — Storage drivers (layers)](https://docs.docker.com/engine/storage/drivers/)
- [Docker Docs — Volumes](https://docs.docker.com/engine/storage/volumes/)
- [Dockerfile reference — HEALTHCHECK](https://docs.docker.com/reference/dockerfile/#healthcheck)
- [docker image history reference](https://docs.docker.com/reference/cli/docker/image/history/)
- [docker image ls reference](https://docs.docker.com/reference/cli/docker/image/ls/)
- [docker image prune reference](https://docs.docker.com/reference/cli/docker/image/prune/)
- [docker builder prune reference](https://docs.docker.com/reference/cli/docker/builder/prune/)
- [docker system df reference](https://docs.docker.com/reference/cli/docker/system/df/)
- [docker system prune reference](https://docs.docker.com/reference/cli/docker/system/prune/)
- [docker volume prune reference](https://docs.docker.com/reference/cli/docker/volume/prune/)
- [docker network rm reference](https://docs.docker.com/reference/cli/docker/network/rm/)
- [docker compose up reference](https://docs.docker.com/reference/cli/docker/compose/up/)
- [docker compose down reference](https://docs.docker.com/reference/cli/docker/compose/down/)
- [Compose — Variable interpolation](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)
- [Compose — Set environment variables](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/)
- [Compose — Project name](https://docs.docker.com/compose/how-tos/project-name/)
- [Compose — Networking](https://docs.docker.com/compose/how-tos/networking/)
- [Docker Docs — Networking overview](https://docs.docker.com/engine/network/)
- [Docker Docs — Configure logging drivers](https://docs.docker.com/engine/logging/configure/)
- [Docker Docs — JSON File logging driver](https://docs.docker.com/engine/logging/drivers/json-file/)
- [Compose source — pkg/compose/start.go (`--wait` timeout error)](https://github.com/docker/compose/blob/main/pkg/compose/start.go)
- [Docker Hub — mysql official image (dumps and restore)](https://hub.docker.com/_/mysql)
- [MySQL 8.4 manual — End-user guidelines for password security](https://dev.mysql.com/doc/refman/8.4/en/password-security-user.html)
- [npm docs — npm ci](https://docs.npmjs.com/cli/v10/commands/npm-ci)
- [Docker forums — Behavior of up --wait changed](https://forums.docker.com/t/behavior-of-up-wait-changed/147699)
- [Docker forums — network has active endpoints](https://forums.docker.com/t/error-while-removing-network-network-has-active-endpoints/109028)
- [Docker forums — restoring a dump file no longer works](https://forums.docker.com/t/restoring-a-dump-file-no-longer-works-change-in-command/99127)
- [Baeldung — network has active endpoints](https://www.baeldung.com/ops/docker-networking-network-has-active-endpoints-error)
- [GitHub — trino-gateway issue with `up --wait` unhealthy output](https://www.github.com/trinodb/trino-gateway/issues/223)

**Section 9 (host memory saturation)**

- [Docker Docs — Resource constraints](https://docs.docker.com/engine/containers/resource_constraints/)
- [Docker Docs — Runtime metrics (cgroup paths)](https://docs.docker.com/engine/containers/runmetrics/)
- [docker container stats reference](https://docs.docker.com/reference/cli/docker/container/stats/)
- [docker container update reference](https://docs.docker.com/reference/cli/docker/container/update/)
- [Docker Docs — Deprecated features (`oom-score-adjust`)](https://docs.docker.com/engine/deprecated/)
- [Compose spec — container attributes (`mem_limit`, `memswap_limit`, `oom_score_adj`)](https://github.com/compose-spec/compose-spec/blob/main/container_spec.md)
- [Compose — Deploy specification (`resources`)](https://docs.docker.com/reference/compose-file/deploy/)
- [moby — contrib/init/systemd/docker.service](https://github.com/moby/moby/blob/master/contrib/init/systemd/docker.service)
- [containerd — containerd.service](https://github.com/containerd/containerd/blob/main/containerd.service)
- [moby — daemon/monitor.go (OOM event → `OOMKilled`)](https://github.com/moby/moby/blob/master/daemon/monitor.go)
- [moby — daemon/container/state.go (`setRunning` resets `OOMKilled`)](https://github.com/moby/moby/blob/master/daemon/container/state.go)
- [moby — daemon/update_linux.go](https://github.com/moby/moby/blob/master/daemon/update_linux.go)
- [moby#41929 — TestInspectOomKilledTrue flaky on cgroup2](https://github.com/moby/moby/issues/41929)
- [containerd commit 1c68f50 — cgroup2: monitor OOMKill instead of OOM](https://github.com/containerd/containerd/commit/1c68f50378b3562e7497d42973ba610945c4bc66)
- [opencontainers/cgroups — fs2/memory.go](https://github.com/opencontainers/cgroups/blob/main/fs2/memory.go) and [fs2/fs2.go (`CheckMemoryUsage`)](https://github.com/opencontainers/cgroups/blob/main/fs2/fs2.go)
- [runc#3986 — `unable to set memory limit` (cgroup v1 EBUSY)](https://github.com/opencontainers/runc/issues/3986)
- [Linux v6.8 — mm/oom_kill.c](https://github.com/torvalds/linux/blob/v6.8/mm/oom_kill.c)
- [Linux v6.8 — mm/memcontrol.c](https://github.com/torvalds/linux/blob/v6.8/mm/memcontrol.c)
- [Kernel docs — Control Group v2](https://docs.kernel.org/admin-guide/cgroup-v2.html)
- [Kernel docs — PSI](https://docs.kernel.org/accounting/psi.html)
- [Launchpad — Enabling DMESG_RESTRICT from Groovy](https://launchpad.net/bugs/1886112)
- [Launchpad bug 1952353 — dmesg: read kernel buffer failed](https://bugs.launchpad.net/bugs/1952353)
- [Docker forums — MySQL 5.7 image breaks the system (global OOM capture)](https://forums.docker.com/t/mysql-5-7-docker-image-breaks-the-system/132678)
- [Docker forums — Understanding the OOM killer](https://forums.docker.com/t/understanding-the-oom-killer/94575)
- [MySQL 8.4 — The InnoDB buffer pool](https://dev.mysql.com/doc/refman/8.4/en/innodb-buffer-pool.html)
- [MySQL 8.4 — Automatic configuration for a dedicated server](https://dev.mysql.com/doc/refman/8.4/en/innodb-dedicated-server.html)
- [MySQL 8.4 — Configuring buffer pool size](https://dev.mysql.com/doc/refman/8.4/en/innodb-buffer-pool-resize.html)
- [Node.js — Command-line options](https://nodejs.org/api/cli.html)
- [Kubernetes — About cgroup v2 (Node.js ≥ 20.3.0 reads cgroup v2 limits)](https://kubernetes.io/docs/concepts/architecture/cgroups/)
- [Red Hat Developer — Node.js 20 memory management in containers](https://developers.redhat.com/articles/2025/10/10/nodejs-20-memory-management-containers)
- [nodejs/node#47259 — libuv constrained memory without cgroup v2](https://github.com/nodejs/node/issues/47259)
- [Redis — Key eviction](https://redis.io/docs/latest/develop/reference/eviction/)
