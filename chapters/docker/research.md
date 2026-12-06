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
