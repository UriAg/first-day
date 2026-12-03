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
