# Chapter 1 — Iteration log

Process: [iteration workflow](../../docs/process/iteration-workflow.md)

---

## Iteration 1 — v0.1 → v0.2 (2026-12-03)

### Inputs

- [Research on day-to-day Docker](research.md)
- Real production experience contributed by Uri (as reinforcement, with no identifiable data in the script)
- Uri's decision: the MVP is Acts 1 to 3

### Decisions

| #   | Decision                                                                                             | Why                                                                                                                                                                                                                      |
| --- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | **Continuous story split into checkpoint acts**, instead of loose sub-chapters or one long session   | Keeps the immersion ("my server") with 15 to 25 minute sessions that can be resumed, tested and delivered per block. A single session would be 2 to 3 hours without breaks, and an early mistake would taint everything. |
| D2  | Each act starts from a **deterministic initial state**, justified in the story ("al día siguiente…") | Allows skipping or restarting acts and testing them separately, and avoids carrying broken states.                                                                                                                       |
| D3  | **Playable 2-minute Prologue** (interface) and the Manual entry "¿Qué es Docker?"                    | The playtest with the Novice showed that Act 1 assumed knowing what Docker is and how the interface is used.                                                                                                             |
| D4  | **Unguided challenge** at the close of each act                                                      | Active recall: without unaided recall, there is no way to know whether the concept stuck.                                                                                                                                |
| D5  | Chat answers are **with options**, not free text                                                     | Robust validation, and the distractors also teach (for example, `latest` in M1.3).                                                                                                                                       |
| D6  | **Traps are not forced:** M2.3 now has two branches                                                  | Before, Lucía ordered the `restart`. If the user already knew, they were forced to make the mistake. Now the trap appears if they fall in, and if not, it is explained anyway.                                           |
| D7  | Services use `container_name` and variables come in through `environment:` interpolated from `.env`  | Realism: with a shared `env_file`, `up -d` would recreate the API and the worker at once, and the mission would teach something false.                                                                                   |
| D8  | `DB_HOST=db` (the service name), not `lumen-db`                                                      | Consistent with what Act 6 teaches (DNS by service name).                                                                                                                                                                |
| D9  | There is an old image (`9c1d2e0`) present from the start                                             | M1.3 gains a real trap ("what is there" vs "what is running"), and rollback (Act 4) and cleanup (Act 7) are seeded.                                                                                                      |

### Rubric (only ⚠️ and ❌)

| Criterion            | Status  | Detail                                                                                                                                   |
| -------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| A3 Dependencies      | ❌ → ✅ | M1.7 used "service" without introducing it and there was no difference between service and container. Added to the M1.7 Manual entry.    |
| A7 Closing challenge | ❌ → ✅ | It did not exist. Challenges were added to the three acts.                                                                               |
| A8 Forced traps      | ❌ → ✅ | M2.3 was fixed (D6).                                                                                                                     |
| C1 Realism           | ❌ → ✅ | Service recreation with a shared `.env` (D7). Added the implicit `pull` of `run` and the `Created` state when the port bind fails.       |
| E3 Variety           | ⚠️      | Act 1 is still mostly "answer". Mitigated with M1.5 (live Browser) and with the Map that reveals itself. Evaluated in the real playtest. |
| E4 Length            | ⚠️      | Act 1 (7 missions + challenge) is at the 25-minute limit. Measured in the real playtest; if it runs over, M1.2 merges with M1.1.         |
| A5 Visualization     | ⚠️      | Exit codes and the restart policy have a weak visualization (icons). Reviewed when the Map is designed.                                  |

### Mental playtest findings

- **Novice:**
  - Does not know what Docker is → D3.
  - In M1.4, the `-f` template syntax is cryptic → the command hint gives the exact template and the Manual explains it is Go template syntax (without going deep).
  - In M1.5, `-f` "hangs" the terminal → added the `Ctrl+C` notice.
- **Practitioner:**
  - M2.3 with the direct branch feels natural; the explanation afterwards gives the why that was missing.
  - In M3.2, the repeated pattern in the logs is what they see in reality → added.
- **Breaker:**
  - `docker compose down` in Act 2 → Lucía stops it before it runs.
  - In the Act 2 challenge, uses `up -d` without a service → it is valid and the state is correct (D7).
  - `docker rm -f lumen-db` → **pending** (see below).

### Pending for the next iteration

- **Destructive actions policy:** what happens if the user deletes the database or runs `prune` in the middle of an act. Proposal: Lucía warns before high-risk actions, and if the user still breaks the state, "restart the act" is offered with an explanation of what broke. Defined together with the engine.
- Visual design of the Map (A5).
- Final Chat and Manual texts (for now they are intent, not final copy).
- Measure the real length in the playtest with the app.

### Questions for Uri

None blocking.

---

## Iteration 2 — v0.2 → v0.3 (2026-12-03)

### Inputs

- Uri's observation: each section needs internal documentation, like the one you find when you start a job. For Docker it must be short and work as an introduction as a worker.

### Decisions

| #   | Decision                                                                                                            | Why                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| D10 | New **Wiki** app with Lumen's onboarding page ([lumen-wiki.md](lumen-wiki.md))                                      | Simulates the real documentation of a first day. Generalized to all chapters (template + principle 18).                              |
| D11 | **Wiki ≠ Manual**: the Wiki is inside the story (how we work here) and the Manual outside it (how it works and why) | If they are mixed, the Wiki turns into a course and loses realism.                                                                   |
| D12 | The Wiki has **one outdated fact** (version `9c1d2e0`) and **one TODO** (project path), both used on purpose        | Teaches using documentation with judgment: it guides you, but the system is the source of truth. Reinforces M1.3 and justifies M1.7. |
| D13 | The runbook says `docker restart` for a hung service                                                                | It is correct for that case, which makes the M2.3 trap more credible without the Wiki lying.                                         |
| D14 | At the close of the MVP, the user **updates the Wiki**                                                              | It is a narrative reward: they now know more than the documentation.                                                                 |

### Rubric (only ⚠️ and ❌)

| Criterion                      | Status | Detail                                                                                                            |
| ------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------- |
| A3 Dependencies                | ✅     | The Wiki uses no concepts that are not introduced later in the Manual; it only names services and conventions.    |
| B3 The mentor does not deceive | ✅     | The outdated Wiki is not a character's deception: it is a realistic situation, flagged as "editada hace 4 meses". |
| E4 Length                      | ⚠️     | The Prologue goes from 2 to 3-4 minutes. Act 1's total is still at the limit; measured at Milestone 1.            |

### Mental playtest

- **Novice:** the Wiki gives the big picture before starting and reduces the feeling of "I don't know what anything is". Risk: skipping it. That is why the Prologue checks they reached the end.
- **Practitioner:** recognizes the "half-done" wiki of any job; the old fact in M1.3 feels credible.
- **Breaker:** answers `9c1d2e0` in M1.3 copying the Wiki → Lucía asks again. It is valid and teaches.

### Review

Small change: validated with the rubric and the mental playtest in this same iteration, without launching the reviewer and the verifier, because there are no new technical behaviors.

### Pending

- Visual design of the Wiki (corporate-wiki style) in B3.

---

## Iteration 3 — v0.3 → v0.4 (2026-12-03)

### Inputs

- B2 needs concrete world data for Act 1 (time, uptimes, logs, what is inside each container) that the script did not define. The rule is that ambiguities are resolved in the script, not in the code.
- Translation of the repo to English (prose only; what the user sees stays in Spanish).

### Decisions

| #   | Decision                                                                                              | Why                                                                                                                         |
| --- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| D15 | New section "World details for Act 1": UTC everywhere, Monday 09:40, last deploy on Friday at 18:20   | `ps`, `logs -t`, `inspect`, `ls -l` and the panel clock must agree. One time zone avoids teaching a false offset.           |
| D16 | Containers of the same image (`api`, `worker`, `migrations`) run as `node` in `/app`; prompt `/app $` | It is the real behavior of a BusyBox `sh` in an Alpine Node image that does not run as root, a good practice worth showing. |
| D17 | Logs carry no personal data: orders and customers only as numeric IDs                                 | Realistic good practice, and it keeps the fiction safe.                                                                     |
| D18 | Until the Browser is connected (B4), a `curl` from inside a container also produces log lines         | Lets M1.5 and M1.6 be tested in B2 without inventing a different behavior later.                                            |
| D19 | M3.4 uses `docker compose up -d worker` (service name)                                                | `docker compose up -d lumen-worker` fails with `no such service`: Compose takes service names, not container names.         |

### Rubric (only ⚠️ and ❌)

| Criterion        | Status  | Detail                                                |
| ---------------- | ------- | ----------------------------------------------------- |
| C1 Realism       | ❌ → ✅ | M3.4 used the container name with `compose up` (D19). |
| D3 Initial state | ✅      | Act 1 now has a fully determined initial state.       |

### Pending for the next iteration (before B5)

- **M2.1 and stderr:** NestJS logs errors to stderr, and `docker logs` keeps stderr on stderr, so `docker logs lumen-api --tail 50 | grep -i error` would not find the error in real Docker. The simulator does not support `2>&1` yet. Decide whether the alternative path changes or `2>&1` gets supported.
- **M2.2 continuity:** in Act 1 the API has `PAYMENT_API_KEY` and the checkout works; in Act 2 the variable is missing from the container and Lucía says "rotamos la key ayer". Rotating a key would leave a wrong value, not a missing one. Rewrite the trigger so the story explains why the variable is missing (for example, it was renamed in the code and the new name was added to `.env` but not to `compose.yaml`… or the snapshot starts without it).

---

## Iteration 4 — v0.4 → v0.5 (2026-12-03)

### Inputs

- Uri, after trying B2: the Terminal opened already on the server, which is not how it works. You open a terminal on your own machine and connect to the server with SSH.

### Decisions

| #   | Decision                                                                                                                                                 | Why                                                                                                                                                                                                                                          |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D20 | The Terminal opens on the notebook (`dev@lumen-nb`); `ssh prod-01` connects to the server thanks to `~/.ssh/config` and a key; `exit`/`Ctrl+D` come back | It is how a dev reaches a server on a real first day, and it teaches early that the local machine and the server are different places (the notebook has no Docker). Key authentication avoids a fake password and is the real good practice. |
| D21 | The notebook already has the server in `known_hosts`                                                                                                     | The fingerprint question is real, but it would need an interactive yes/no prompt that adds nothing to the Docker chapter. It is left as a Manual note.                                                                                       |

### Rubric (only ⚠️ and ❌)

| Criterion  | Status  | Detail                                               |
| ---------- | ------- | ---------------------------------------------------- |
| C1 Realism | ⚠️ → ✅ | The Terminal no longer opens on the server by magic. |

### Pending

- The full review (teaching reviewer and technical verifier) of D20–D21 runs in the next complete iteration, before B3 validates the Prologue.

---

## Iteration 5 — v0.5 → v0.6 (2026-12-03)

### Inputs

- B3 makes the Prologue and Act 1 playable, and the code is derived from the script: every user-visible text the engine needs (chat lines, options and replies, gates, hints, reactions, Manual texts, the act close) had to exist in the script first.
- Pending from iteration 4: review D20–D21 (SSH from the notebook) and make the Prologue read coherently with it.
- Constraint: the design of the missions (goals, paths, traps) does not change; only the gaps are filled.

### Decisions

| #   | Decision                                                                                                                                                                                                                                                                                                        | Why                                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D22 | The Prologue's tour is a visible **"Primeros pasos" checklist** (5 items) in Primer Día, outside the story; clicking an item pulses the matching panel icon. No modal tours                                                                                                                                     | Makes the Prologue validation concrete and visible without breaking the "calm arrival", and keeps course scaffolding outside the story, where "Pedir ayuda" and progress already live (technical design).         |
| D23 | The Prologue closes with Lucía asking _"¿Pudiste entrar a prod-01?"_ and a single quick reply; M1.1 starts when the user answers                                                                                                                                                                                | The user decides when Act 1 starts, as in a real chat, and Act 1 never starts while they are still reading the Wiki.                                                                                              |
| D24 | Lucía's lines avoid "/o" forms (_"¡Qué bueno tenerte en Lumen!"_), and the M1.1 trigger no longer repeats the welcome and the access                                                                                                                                                                            | Real people do not write "Bienvenida/o" in a chat. After the SSH Prologue (D20), repeating "ya tenés acceso" read as a second welcome.                                                                            |
| D25 | **Gated questions:** the question is sent with the trigger and its options appear once a relevant command ran successfully **on prod-01** (any route, including `ssh prod-01 <command>`); M1.2's question is sent only once `lumen-migrations` was seen                                                         | Validation by state also for answers: the user cannot answer before looking at the system, which is the lesson of the act (and of M1.3 in particular).                                                            |
| D26 | Hints are written in the course's voice, because "Pedir ayuda" lives in Primer Día; wrong-answer replies and reactions are Lucía's                                                                                                                                                                              | Keeps the story/course split (D11) consistent: the mentor talks in the chat, the course helps from outside.                                                                                                       |
| D27 | A wrong option stays visible as tried and the user can pick another one; every reply teaches                                                                                                                                                                                                                    | No dead ends, and the distractor replies are the content (principle 12).                                                                                                                                          |
| D28 | **Act 1 is read-only:** mutating commands are stopped by an engine guard with Lucía's line ("Hoy es de reconocimiento…"), `compose down` with an extra warning                                                                                                                                                  | Resolves the "destructive actions" pending item for Act 1 in the story's own terms (golden rule 1 of the Wiki), and avoids a broken state before any mission teaches mutation. The simulator itself stays honest. |
| D29 | M1.5 validates "a new request line logged by `lumen-api` while a follow stream is open", whatever its source (Browser expected; `curl` from a container accepted, D18)                                                                                                                                          | Validation by state; it also lets B3 test M1.5 before the store is connected in B4.                                                                                                                               |
| D30 | M1.7's closing reply states that Compose does not stay running: after a reboot, the Docker daemon brings containers back by their restart policy                                                                                                                                                                | The trigger asks "¿qué lo vuelve a poner en pie?"; answering "Compose" would teach something false. It also ties M1.4 with M1.7.                                                                                  |
| D31 | New Manual entry `ssh-notebook-vs-server`, unlocked on the first connection, carrying the `known_hosts` note from D21                                                                                                                                                                                           | D21 promised a Manual note; it also gives the "your machine is not the server" lesson its why (keys, `~/.ssh/config`, the prompt).                                                                                |
| D32 | The "Docker on the notebook" nudge is act-wide, at most once per mission; every new Terminal window opens on the notebook                                                                                                                                                                                       | Real behavior; a user who opens a second Terminal in M1.5 or exits one time too many meets it again, and gets the nudge again.                                                                                    |
| D33 | New Manual entry `docs-vs-system` (M1.3)                                                                                                                                                                                                                                                                        | The script already named the lesson "documentation guides you; the system is the source of truth"; it needed its entry.                                                                                           |
| D34 | No time-of-day references in Act 1 (_"Última de la recorrida"_, _"Para cerrar la recorrida"_); the close sends the user to HR talks                                                                                                                                                                             | The clock runs in real time from 09:40, so "del día" or "antes de irte" at 10:05 would contradict the panel clock.                                                                                                |
| D35 | Manual entries unlock when their mission closes (except the two Prologue ones)                                                                                                                                                                                                                                  | Unlocking at the start would reveal the concept's name before the user meets the need.                                                                                                                            |
| D36 | Section 7 lists `grep` inside containers and the notebook commands (`ssh`, `exit`, `logout`)                                                                                                                                                                                                                    | Both were already used by the script (M1.6's path, D20); the contract with the simulator was incomplete, not extended.                                                                                            |
| D37 | Every service has an explicit restart policy and healthcheck in section 0: `unless-stopped` for web, api, worker, redis and db; `no` for migrations; healthcheck only on api (30s / 5s / 3 retries)                                                                                                             | The challenge asks the worker's policy and M1.7's close generalizes the API's; without the data the simulator would invent it.                                                                                    |
| D38 | "Where a command counts" accepts aliases (`docker container ls`, `docker image ls`…), IDs and unique ID prefixes, and, once the project is known, `docker compose ps/logs/exec <service>`                                                                                                                       | Validation by state: these are the same look at the system, and the Manual itself (`reading-docker-ps`) tells the user they can use the ID.                                                                       |
| D39 | The read-only guard covers every command that mutates containers, images, networks or volumes, in short and long form, skipping Compose global options; the command does not run and the Terminal prints one line outside the story (`simulador: en el Acto 1 este comando está deshabilitado: no se ejecutó.`) | A partial list let `docker container restart` or `compose -p lumen restart` through. The Terminal line keeps the simulator honest: it does not fake Docker output for a command that did not run.                 |
| D40 | M1.3's gate opens with any command, at any point in the act, whose output showed the API's image                                                                                                                                                                                                                | A user who read the IMAGE column in M1.1 already looked at the system; asking again was busywork.                                                                                                                 |
| D41 | M1.6's question opens after the trigger, with an `exec` or an `inspect` that showed the environment; the inspect route gets a variant reply that shows `docker exec … printenv DB_HOST`; own disabled text                                                                                                      | Without "after the trigger", M1.4's full inspect opened it before the mission's concept (`exec`) was tried. The inspect route is still a valid state, so it is accepted and redirected, not blocked.              |
| D42 | M1.7 validates `docker compose ps` against project `lumen` by any route (folder or subfolder, `-f`, `--project-directory`, `-p`); `docker compose ls` is supported and gets a reaction                                                                                                                          | Validation by state: all of them are real ways to reach the project, and `compose ls` is how many people find it.                                                                                                 |
| D43 | Challenge questions are gated on a relevant command run after the challenge trigger; Q2 becomes "¿Qué contenedores no se tocaron en el último deploy?" (redis and db, `Up 3 weeks`)                                                                                                                             | Recall of how to look, not of what was seen; the old ports question repeated M1.1's closing reply word for word. The new one reads STATUS with intent and seeds Act 4's "recreates only what changed".            |
| D44 | Prologue hints are about finishing "Primeros pasos" (checklist → `ssh prod-01` → explained solution), quick reply "Sí, ya entré"                                                                                                                                                                                | The Prologue's goal is the checklist, not only SSH; the old hints left a user stuck on another item without help.                                                                                                 |
| D45 | The notebook prints `bash: docker: command not found` (no `command-not-found` package); `dev` is in the `docker` group on prod-01                                                                                                                                                                               | Closes iteration 5's ⚠️ with the real bash text; the group is what makes `docker` work without `sudo`, and the Manual notes it equals root.                                                                       |
| D46 | One-shot `ssh prod-01 docker logs -f …` is not supported: the Terminal says to connect first                                                                                                                                                                                                                    | Stated simplification: the simulator's one-shot commands must finish; it says so instead of pretending.                                                                                                           |
| D47 | B3 ships a minimal store connected to the simulated API, so M1.5's expected path is the Browser                                                                                                                                                                                                                 | Resolves the B3/B4 pending item; the `curl` route stays valid (D29).                                                                                                                                              |

### Rubric (only ⚠️ and ❌)

| Criterion       | Status | Detail                                                                                                                                                                                                            |
| --------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A3 Dependencies | ✅     | Hints and replies only use concepts already introduced; M1.6's reply that mentions `curl localhost` uses `exec`, introduced in that same mission. `restart policy` is named in M1.4 before the challenge asks it. |
| A8 Forced traps | ✅     | M1.2, M1.3 and M1.6 explain the trap in the correct-option reply too.                                                                                                                                             |
| C1 Realism      | ✅     | After review: the notebook's `bash: docker: command not found` and Compose's `no configuration file provided: not found` are confirmed (D45).                                                                     |
| E4 Length       | ⚠️     | Act 1 now has 9 answer points (M1.4 and M1.6 have two questions each). Still estimated at 20–25 minutes; measured at Milestone 1.                                                                                 |

### Mental playtest

- **Novice:** follows the checklist, connects with the hint, and in M1.1 answers "6" after reading the Wiki table → the reply sends them to STATUS and seeds M1.2. In M1.4 gets lost in the JSON → the reaction suggests `-f` before they press help.
- **Practitioner:** answers M1.3 with `4f2a91c` straight away and still gets the "images vs ps" and outdated-Wiki explanation. In M1.7 goes `ls /srv` instead of the labels → accepted.
- **Breaker:** runs `docker restart lumen-api` in M1.4 → guard. Runs `docker compose ps` from home in M1.7 → reaction. Tries to answer before looking → options are not there yet.

### Review

Teaching reviewer and technical verifier findings, all applied (D37–D47 plus copy):

- **Section 0:** restart policy and healthcheck per service (table and world details); `docker ps` PORTS per container (`lumen-web`: `0.0.0.0:80->80/tcp, [::]:80->80/tcp`); `dev` in the `docker` group; the notebook's `bash: docker: command not found`; the store is live from B3.
- **Conventions:** aliases, IDs and Compose service forms count; per-mission "Disabled text"; full read-only guard list and its Terminal line.
- **M1.1:** trigger copy ("Para arrancar, contame…"), the "6" reply, PORTS with IPv6 in hint 3.
- **M1.2:** trigger copy ("Perfecto. ¿Y hay algo que no esté corriendo?"); gate adds `docker compose ps -a`.
- **M1.3:** gate on any output that showed the API's image; correct reply opens with "¡Ahí está!".
- **M1.4:** restart-policy replies and hint 3 explain `unless-stopped` vs `always` with the reboot case; "Docker no la reinicia por su cuenta".
- **M1.5:** "request" in hint 3; reaction for following `lumen-web`; one-shot follow simplification; `/health` does not log.
- **M1.6:** gate after the trigger, own disabled text, "Correcto." and the inspect-route variant; Q2 shortened.
- **M1.7:** validation by project, `docker compose ls` reaction, closing line 2 generalizes the policy; ⚠️ on the Compose error dropped (confirmed).
- **Challenge and close:** gated questions, new Q2, close copy.
- **Manual:** `what-is-docker` (architecture caveat, VM paragraph cut to a pointer), `ssh-notebook-vs-server` (`-i` only if needed, merged exit/new-window paragraph, `docker` group equals root), `what-is-a-container` ("sobre todo"), `reading-docker-ps` (off-focus sentence dropped), `image-vs-container` (volumes), `what-inspect-stores` (`RestartCount` at top level), `healthchecks` (copy), `container-localhost` (DNS only on user-defined networks), `what-is-compose` (upward search, `-p`/`-f`, `compose ls`, `-a`).
- **Section 7:** aliases, `compose ls`/`exec`/`logs -f`/global options, the not-found texts, the one-shot follow notice, the guard line.

### Pending

- Exit code of `docker exec` when the binary is missing stays a TODO(reference) for the technical verifier.
- `compose.yaml`'s exact content (literal tag or `${TAG:-latest}`) is fixed with Act 4; the challenge's Q1 gate does not depend on it (`cat compose.yaml` does not open it).

## Milestone 1 playtest — Act 1 in the app (2026-12-04)

Played in the browser by Claude, driving the real app (Terminal, Charla, Primer Día, Map). **Not a human playtest:** Claude knows the script, so it cannot measure confusion or the act's real length (E4 is still unmeasured). Uri's own playthrough is the real check.

### Novice

- Ran `docker ps` on the notebook → `bash: docker: command not found`, and Lucía pointed to `ssh prod-01`. `ssh prod01` gives the real `Could not resolve hostname` error. `docker sp` gives Docker's "not a docker command".
- "Pedir ayuda" three times shows hint, command and explained solution, then disables itself.
- Answered "6" in M1.1 → the reply sends them to STATUS; then "5" closes the mission with the PORTS explanation.
- Answered the M1.2 question correctly after `ps -a`; the next mission opens with its messages.

### Practitioner

- `docker container ls`, `docker container ls -a --filter status=exited` and `docker ps -aq` work as in Docker. The filter alone was enough to discover `lumen-migrations` (gray box, "tarea de una sola vez" on the Map).
- `docker logs` with a real ID prefix (`c8b`) works; a non-existent prefix gives the real `No such container` error.
- Earlier in B4 (same build): `inspect -f` templates, `compose ps` and the store-or-`curl` routes closed their missions, and the Map showed what each one revealed.

### Breaker

- `docker restart`, `docker rm`, `docker compose down` → "en el Acto 1 este comando está deshabilitado: no se ejecutó."; the world did not change.
- An unclosed quote → the simulator explains it; `rm -rf /` and `sudo …` → "existe en un servidor real, pero no está disponible en esta terminal simulada".
- Reload in the middle of M1.3: the mission, the Manual (6) and every box already on the Map came back.

### Findings

- No bugs found in this pass. Known items still open, all in `docs/plan/log.md`:
  - The catalog says "Empezar" with progress saved.
  - The clock restarts at 09:40 after a reload.
  - M1.2's question can arrive one action late.
- The "6" reply says "Seis contenedores hay, sí": true in the world (6 exist), but the player only saw 5 with `docker ps`. It reads well because it is followed by "¿están todos corriendo?"; kept.

## Iteration 6 — v0.6 → v0.7 (2026-12-05)

### Inputs

- B5 implements Act 2, and the code is derived from the script: Act 2 had to reach Act 1's executable detail (chat lines, options and replies, gates, hints, reactions, guards, Manual texts, world state).
- Ground truth: the reference stack's captures (`reference/outputs/`, Engine 29.10.1 and Compose v5.8.1), plus the Act 2 extras captured during this iteration (`act2-*.txt`, `extra-recreate-keeps-ip.txt`).
- Pending from iteration 3: the continuity of the empty key and stdout/stderr with `grep`.
- Uri's standing instruction: decide and close autonomously, except for architecture or style doubts.

### Decisions

| #   | Decision                                                                                                                                                                                                                                                                                          | Why                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D48 | The key is empty because Monday's rotation pasted it empty into `.env` and someone applied it with `up -d` without trying a purchase                                                                                                                                                              | It is exactly the captured sequence (36 → 38), and a missing value (not a wrong one) is what `printenv` and the Map can show.                                                                                                                                            |
| D49 | The API's failure line is `ERROR [CheckoutService] PAYMENT_API_KEY is not set`, in the world's Nest format, on stderr                                                                                                                                                                             | Consistent with the world's `[CheckoutService] Order <n> paid` and with the reference stack; the sketch's stack trace is not what Nest's logger prints.                                                                                                                  |
| D50 | Lucía edits `.env`; the user never does                                                                                                                                                                                                                                                           | The shell has no editor, and Act 2 teaches applying a change, not editing a file.                                                                                                                                                                                        |
| D51 | M2.2 teaches where variables come from (`${…}` in `compose.yaml` filled from `.env`); "fixed at creation" moves to M2.3's Manual                                                                                                                                                                  | Unlocking the second earlier would give the trap away.                                                                                                                                                                                                                   |
| D52 | M2.3's branches are read from state: same ID with a new start is "restarted in place", a new ID with the Compose service label and the new value is "recreated with the change"                                                                                                                   | Covers `restart`, `compose restart`, `stop`+`start` and every valid `up` route without matching command text, and a hand-made `docker run --name lumen-api` does not pass.                                                                                               |
| D53 | Lumen's nginx resolves `api` through Docker's DNS on every request (`resolver 127.0.0.11 valid=10s`, variable upstream), in every act                                                                                                                                                             | Docker gives a starting container the lowest free address. On Monday the recreated API moved from .5 to .4 (freed by migrations), so a static `proxy_pass` would have answered 502 all night. Verified in moby's source and captured in the reference stack (`act2-04`). |
| D54 | The world moves to Engine 29.10.1 and Compose v5.8.1 (label, `docker --version`, `[+] up 6/6` headers), in every act                                                                                                                                                                              | Every string the simulator copies comes from those versions; a v2 label with v5 output would be inconsistent. Decided without Uri: it does not change the course's style.                                                                                                |
| D55 | New character: **Caro, from Support**, in her own Charla conversation; Lucía introduces her                                                                                                                                                                                                       | Her questions in the customer's terms teach to report "can the customer pay?", not "the container is healthy".                                                                                                                                                           |
| D56 | The **frozen envelope** on the Map compares the container's variables at creation with `.env` now (masked values, red rows when they differ). In branch A it opens at the first evidence; in branch B a ghost of the old envelope stays for the mission. "Sobre" is introduced once in the Manual | The reviewer found it opened too early in branch A and vanished too soon in branch B. One metaphor, introduced where it is explained.                                                                                                                                    |
| D57 | No character mentions the Map; a Primer Día signal (pulsing badge and strip) points to it                                                                                                                                                                                                         | Same story/course split as D11 and D26.                                                                                                                                                                                                                                  |
| D58 | The challenge asks first "¿Qué se va a recrear?", motivated by the Wiki's golden rule 2, and completes on the right prediction plus the state                                                                                                                                                     | Running M2.3's same command again was repetition, not recall. Knowing that only the worker uses `SMTP_PASSWORD` is the point.                                                                                                                                            |
| D59 | Guards: `compose down`, `compose up` without `-d`, and anything that stops or deletes db/redis or removes volumes, images or the network. A guarded line does not run and exits 1                                                                                                                 | Each one would break Lumen or end the act; exit 1 keeps `down && up -d` from running its second half.                                                                                                                                                                    |
| D60 | `grep` in the simulator matches the raw log text, color codes included; no hint relies on a pattern that spans a color code. M2.1 reacts once to `docker logs … \| grep X` without `2>&1`                                                                                                         | Same as reality; it turns stdout/stderr (pending from iteration 3) into something the user sees, not only reads.                                                                                                                                                         |

### Rubric (only ⚠️ and ❌)

| Criterion               | Status | Detail                                                                                                                                                                                                    |
| ----------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B3 Story frame          | ✅     | Was ❌ in round 1 (Lucía pointed to the Map); fixed by D57.                                                                                                                                               |
| A7 Recall in challenges | ✅     | Was ❌ in round 1 (the challenge repeated M2.3); fixed by D58.                                                                                                                                            |
| C1 Realism              | ✅     | Was ❌ in round 1: IP model ("next free" → lowest free), `-p lumen up -d` from another folder (fails for real), `RestartCount` (reset to 0, not unchanged). All fixed against captures and moby's source. |
| E3 Chat-answer density  | ⚠️     | Most missions end in a chat question; no pure quiz without an action was added.                                                                                                                           |

### Mental playtest

- **Novice:** buys, reads `docker logs`, answers. In M2.3 follows the runbook with `restart` (the trap), checks, gets Lucía's "still empty" and the envelope, then the "¿quién creó ese contenedor la primera vez?" nudge leads to `up -d`. The challenge makes them look for who uses `SMTP_PASSWORD`.
- **Practitioner:** `logs | grep -i error` → the stderr reaction. Goes straight to `up -d` → branch B, the neutral follow-up question and the envelope ghost explain why `restart` would not have worked.
- **Breaker:** `compose down && up -d` → guard, neither half runs. `rm -f lumen-api` → reaction; `up -d` creates it again. `docker run --name lumen-api …` → does not pass validation. `-p lumen up -d` from `~` → the real error and the wrong-folder reaction.

### Review

- **Teaching reviewer, round 1:** 2 ❌ (B3, A7) and 15 ⚠️; all applied: Caro's entrance and M2.4 line, M2.4's lesson not given away earlier, M2.2 gates and the single-variable `printenv` reply, the neutral M2.3 follow-up, branch A bridge and silence nudges, "too early" restart reaction, branch A closing variant.
- **Teaching reviewer, round 2 (challenge and reworked pieces):** B3 and A7 pass. 1 new ❌ (in branch B the envelope folded at the same moment the strip pointed to it) and 5 ⚠️, all applied: the envelope stays open while the strip shows; red rows without a caption until the strip fires; the challenge's options carry no reasons; rule 2 also applies after a restart; the question becomes "¿Qué se recreó?" if the user applied before warning; M2.1's question is sent after Lucía's line 4; `up -d api` in the challenge recreates nothing and the reaction fires on the command.
- **Technical verifier:** 3 ❌ (IP model, `-p` for `up`, `RestartCount`) and 12 ⚠️; all resolved, with new captures for `compose restart` (one service and all, which re-runs migrations), `up -d api`, `up -d` after `rm -f`, `-p` without a file, and Compose progress on stderr. Section 7 lists what B5 needs (including `--project-directory` and `curl -X` parsing).

### Pending

- Measure Act 2's length in the Milestone 2 playtest (estimated 13–19 minutes).

## Milestone 2 playtest — Act 2 in the app (2026-12-05)

Played in the browser by Claude, driving the real app. **Not a human playtest:** Claude knows the script, so confusion and length (E4) are still unmeasured; Uri's playthrough is the real check. Act 2 was reached from saves made with the scenario harness, and once through the real Act 1 → Act 2 transition.

### Novice (branch A)

- Store → «Comprar» → "No pudimos procesar tu pago" (500); `compose logs api | tail -5` shows the `ERROR` lines anyway, because they are on stderr (true to Docker).
- M2.2: `printenv PAYMENT_API_KEY` prints an empty line; the source question waits until `compose.yaml` and `.env` are read.
- `compose restart api` → the key still empty, "Up 49 seconds", Lucía's nudge and Primer Día's strip; the envelope shows the drift. `up -d` → recreated, Lucía explains restart vs recreate and `lumen-migrations`.
- Store → "Pedido #…", Caro closes #1042; challenge "Solo `lumen-worker`" → `up -d` recreates only the worker; act card with the act's five lessons.

### Practitioner (branch B)

- Straight to `up -d`: the API is recreated, the follow-up question arrives, and the Map shows the new envelope ("al día") with the old one's ghost.
- `cd /srv/lumen; grep PAYMENT .env`, `grep -n -B4 PAYMENT compose.yaml`, `echo $?`: all work.

### Breaker

- Wrong follow-up answer ("restart vuelve a leer el .env") → Lucía corrects `docker restart` vs `docker compose restart` precisely.
- `docker compose down` → "Lucía te frenó antes de que corriera: no se ejecutó." and her message.
- Reloads mid-act: the server (recreated containers, edited `.env`) and the clock come back.

### Findings (fixed in B5)

- The clock stayed on Monday after Act 1, so Act 2's world did not advance → it jumps to the act's start.
- Charla jumped to the top when its window came to the front, and the question hid behind the answers.
- `$?` and `grep -A` were missing (both usual); `readsFile` ignored a `cd` earlier on the line.
- A blank line after Compose's progress; "Last login" on Friday in Act 2; raw backticks in the mission goal, the envelope and toasts; the `.env` node overlapping; a recreated container inheriting the restart pulse; toasts cut off on narrow screens; the act card listing Act 1's lessons.

## Iteration 7 — v0.7 → v0.8 (2026-12-05)

### Inputs

- B6 implements Act 3, the MVP close and the Playground: Act 3 had to reach Act 2's executable detail.
- Ground truth: real captures made in this iteration on Engine 29.10.1 / Compose v5.8.1 (`reference/capture-act3.sh`, `reference/outputs/act3-01…34`), plus a few one-off checks (`update -m` below 6 MB, `exec` on a stopped container, `pull` when up to date, `rmi` lines and its conflict).
- Pending from B5: five script gaps (Act 2's "15 hours", the challenge's after-the-fact replies, the ghost title, `compose logs` with no service, the order of Compose's parallel lines).
- Uri's standing instruction: decide and close autonomously, except for architecture or style doubts.

### Decisions

D61–D98 are written in the script next to what they decide (section 4 and section 7). The main ones:

- **D61–D63:** Act 3 is Wednesday 10 Dec from 09:00. A promo made the midnight invoice batch 5000 invoices; the worker loads it all and is OOM-killed at 256 MiB. The loop follows Docker's real backoff (100 ms doubling to 60 s, reset after a 10 s run), so at 09:00 it sits at the cap with `RestartCount` 503.
- **D64, D89:** `OOMKilled`/`ExitCode` read `true`/`137` only during the `Restarting` wait; `RestartCount` goes up when the container enters `Restarting` (both captured).
- **D67, D68:** two Act 3 guards: no `restart`/`rm`/forced recreation of the worker while diagnosing (they destroy the evidence), and no stopping the store (`lumen-web`, `lumen-api`).
- **D70–D72, D91:** M3.3 is done when the loop is cut by any route; `docker update --memory` is accepted but never counts as the fix, because `compose.yaml` is the source of truth (Lucía edits it, as she edited `.env` in Act 2).
- **D74–D76, D93:** Redis queues give M3.4 a timing-safe check; prod-01 has 8 GB, 2 vCPUs and no swap; M3.4 asks "¿Le alcanza con 512?", answered from the peak, not the resting value.
- **D78–D80, D94:** M3.5 branches like M2.3: the ambiguity of "el 80" (container's or server's) is the trap, not an order. Addresses use `http://prod-01.lumen.example:<port>`; `localhost` in the Browser is the notebook.
- **D81, D95:** the challenge asks whether anything is restarting, who uses the most memory, and which host ports are published and by whom, all computed from live state.
- **D82, D96:** MVP close: Lucía applies the Wiki's version and path herself; the user writes the two runbook rows; "Primera semana superada" is the last word.
- **D83, D97:** the Playground starts from a pinned end-of-Act-3 snapshot, with no guards, missions or reactions, and a strip of ideas.
- **D84–D88:** B5's gaps: "15 hours" is right (Docker rounds hours); the after-the-fact replies; the ghost title; `compose logs` with no service counts; Compose's parallel order is not fixed in reality.
- **D98:** section 7 lists every command B6 needs (`kill`, `stats`, `update`, `run` variants, `pull`, `rmi`, host `curl`, foreground `up`/`run`, honest messages for `pause` and `compose kill`/`rm`).

### Rubric (only ⚠️ and ❌)

| Criterion       | Status | Detail                                                                                                                         |
| --------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------ |
| E1 No dead ends | ✅     | Was ❌ in round 1: stopping or patching the worker early left M3.2's gate unreachable. Fixed by D90 (fallback evidence).       |
| C1 Realism      | ✅     | Was ❌ in round 1: `RestartCount` timing, `docker start` wording, nginx's new welcome page, Compose on a restarting container. |
| A2 ≤2 concepts  | ⚠️     | M3.5 still carries `run` plus `-p`; `run`'s sub-lessons (implicit pull, `Created`, name conflict) live in reactions.           |
| E4 Length       | ⚠️     | Estimated 20–25 min for a novice after the cuts; to measure in the Milestone 3 playtest.                                       |

### Review

- **Teaching reviewer:** 1 ❌ (M3.2 dead end) and 11 ⚠️ (concept load in M3.4/M3.5, a forced trap in M3.5, `run` without `-d`, `localhost` in the Browser, a false "no es un nginx", `--force-recreate` with no feedback, measuring at rest, a give-away challenge question, seven chat answers in a row at the close). All applied.
- **Technical verifier:** 5 ❌ (`RestartCount` timing, `failed to start containers` wording, nginx's welcome page, `up -d worker` on a restarting worker, the `-p 8080:8080` page) and missing supported actions. All fixed against the captures and moby's source.
- **Captures:** settled 12 of the 14 open points; two corrected the script (`RestartCount`, Compose on a restarting container).

### Pending

- Not captured: `dmesg` as non-root on Ubuntu 24.04, the exit code of a foreground `docker run nginx` after Ctrl+C, Compose's lines when a foreground `up` is stopped, and the host curl's wording on Ubuntu 24.04. Implemented as written.
- Act 7 must seed its own leftover images (the Playground starts without nginx).

## Milestone 3 playtest — Act 3 and the MVP close in the app (2026-12-05)

Played in the browser by Claude, driving the real app from harness saves (start of Act 3, M3.5, the Wiki close). **Not a human playtest:** length and confusion are still unmeasured; Uri's playthrough is the real check.

- **M3.1:** `docker ps` shows `lumen-worker … Restarting (137) 42 seconds ago` with empty PORTS; `inspect` gives `504 true`; `stats --no-stream` shows the worker in zeros and the rest against 7.765GiB, as the captures.
- **Map:** the host frame, the worker blinking with "próximo intento en N s" under the box, `↻ 504`, the memory bars and the "OOM · SIGKILL (137)" flash at each death. The countdown and the pulse first overlapped the box's text; moved under the box and to its corner.
- **M3.5:** `docker run -d --name status -p 80:80 nginx` pulls, fails with the real error and Lucía asks "¿Quién?"; on 8080 the Browser shows nginx's welcome page; `localhost:8080` shows "rechazó la conexión" and Lucía's reaction.
- **MVP close:** the two runbook questions, the Wiki updated ("Última edición: hace unos segundos"), the act card with "Ir al Playground".
- **Playground:** opens at Wednesday 09:30; `docker compose down` runs (no guard); "Reiniciar el servidor" brings back the pinned snapshot (worker `Up 18 minutes`); "Salir del Playground" returns to the catalog, which then offers "Playground".
- Fixed during the playtest: the Map's overlaps, the guide's header in the Playground ("Playground", not the act), a notification on entering it, links in server pages.

## Iteration 8 — v0.8 → v0.9 (2026-12-06)

### Inputs

- Uri: "terminá todo el capítulo de Docker" (Acts 4 onward, autonomously).
- Research: new section 8 of `research.md` (post-MVP acts, Engine 29 defaults: BuildKit, containerd image store).
- Real captures on Engine 29.10.1 / Compose v5.8.1: `reference/capture-act4.sh` and `capture-act4b.sh` (`outputs/act4-*`).

### Decisions

D99–D125 in the script (sections 5 and 6). The main ones:

- **D100** `API_TAG`, not `TAG`: web and API share the monorepo's commit; one variable would force a web build on every API deploy.
- **D104** The leaked `.env` is discovered honestly: `docker history` points at `COPY . .`, looking inside the image proves it.
- **D116** The outline's Act 4 became two acts (same Thursday): Act 4 "La imagen de la v2" (build by commit, the leaked `.env`, Nico's fix) and Act 5 "Deploy con red" (`--wait`, rollback by tag, the lockfile). The outline's Acts 5–7 are now 6–8. _Why:_ the novice walk-through gave 33–44 min for one act; each half is about 20.
- **D120** The deploy is `docker compose up -d --wait api worker`: the captures show plain `--wait` fails as soon as the one-off `migrations` exits, even with 0. Plain `--wait` is accepted with a reaction.
- **D125** Images are tracked by origin (commit), not ID: with the containerd store every build gets a new ID (provenance attestations), even fully cached.

### Rubric (only ⚠️ and ❌)

| Criterion       | Status | Detail                                                                                                                                  |
| --------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| E4 Length       | ⚠️     | Was ❌ in round 1 (33–44 min). After the split: Act 4 about 19–21, Act 5 about 22–25 (at the cap; trim ready: Lucía applies W8).        |
| E1 No dead ends | ✅     | Was ❌ in rounds 1 and 2: early rollback, early `rmi` of the leaky image, `rmi` of `c5a09f3`. Fallback evidence, reactions and guard 8. |
| A2 ≤2 concepts  | ✅     | Was ❌: M4.2 carried five ideas. `.dockerignore` and multi-stage moved to Act 4's challenge and close.                                  |
| A3 Dependencies | ✅     | Was ❌: `API_TAG` and shell-over-`.env` precedence were used before being taught. Lucía explains both first.                            |
| C1 Realism      | ✅     | Was ❌: deploy command, unhealthy frame, migrations left on the old image, layer and container ages, history/npm/BuildKit formats.      |

### Review

- **Teaching reviewer:** round 1, 4 ❌ (A2, A3/B2, E1, E4) and about 20 ⚠️; round 2, 1 ❌ (a narrower M4.2 dead end) and 9 ⚠️. All applied in round 3.
- **Technical verifier:** round 1, 14 ❌ against the captures; round 2, 5 ❌ (three container ages by Docker's rounding, a gate, a line of Lucía's) and polish. All applied.
- **Captures:** 40 outputs. They settled the `--wait` behavior with one-off services, the unhealthy and timeout messages, Ctrl+C during the wait (exit 130, containers stay), the health log, `<untagged>` images and the multi-stage cache.

### Pending

- The `-f …/api/Dockerfile` error with the wrong context is not captured.
- The Playground still starts at Act 3's end (D118); whether Acts 4 and 5 get their own snapshot is open.
- Engine behaviors to confirm when implementing: a Manual entry unlocked by a character's line, a gated question after a challenge unlocking the close's entry, "looked inside" over every image of one origin.

## Iteration 9 — v0.9 → v0.10 (2026-12-06)

### Inputs

- Uri: "dale, seguí con los actos 6 a 8" (within "terminá todo el capítulo de Docker").
- The outline of the later acts (old section 8) and its field notes; the B8 script gaps marked `// script gap:` in the code; iteration 8's pending items (Playground snapshots, Wiki rows when jumping).
- Real captures, 53 outputs, in an isolated Docker-in-Docker daemon (Engine 29.10.1, containerd store, Compose 5.8.0; C7-01 on Docker Desktop with Compose 5.8.1): `reference/capture-act6.sh`, `capture-act7.sh`, `capture-act8.sh` (`outputs/act6-*`, `act7-*`, `act8-*`). Prunes never ran on the host's daemon.

### Decisions

D126–D165 in the script (sections 9–11, list at the end of section 11). The main ones:

- **D126** The Playground has three milestones: the ends of Act 3, Act 5 and Act 8 (both servers). Supersedes D118.
- **D127** Jumping to an act shows every earlier Wiki edit.
- **D129** staging-01 is a second server, reachable only from the notebook (Act 6).
- **D139/D158** The project collision comes from the folder name; Compose v5's `down` warns `Resource is still in use` and exits 0 (captured). The outline's `has active endpoints` failure is `docker network rm`'s, not `down`'s.
- **D144/D159** Act 8's cause is a forgotten debug log on a 20 GB disk; free space is one byte count in state, rendered in powers of 1024 by `df`/`du`/`ls` and in decimal by Docker, advancing only while the act is open.
- **D148/D154** The rollback keep set is by version: the running one and the two previous versions that worked; test images go.
- **D160** On a full disk MySQL waits (binlog), it does not fail: checkouts hang.
- **D161** `compose exec` allocates a TTY only when stdout is a terminal (captured: a redirected dump is clean; `exec -t` taints it with the warning and CRLF).
- **D165** A `build -t` over an existing tag removes the previous image; only a build without `-t` or a `docker tag` move leaves `<untagged>` (captured, act8-23). This corrects Act 4 and the B8 simulator.

### Rubric (only ⚠️ and ❌)

| Criterion       | Status | Detail                                                                                                                                             |
| --------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1 No dead ends | ✅     | Was ❌: Act 8's guard 3 blocked M8.3's own path. Explicit list; prune guards fire at the confirmation (D155).                                      |
| A3 Consistency  | ✅     | Was ❌: `lumen-recos:dev` removal contradicted Lucía's rule. The rule is by version (D154).                                                        |
| A7 Recall       | ✅     | Was ❌: Act 7's challenge recalled little and the stray vanished on its own. Nico's recall question on project name + DNS (D156).                  |
| A2 ≤2 concepts  | ⚠️     | Act 6 missions carry more; the extras live in reactions and the Manual (M3.5 precedent).                                                           |
| E4 Length       | ⚠️     | Act 6 about 24–27 min; Acts 7 and 8 about 22–24.                                                                                                   |
| C1 Realism      | ✅     | Was ❌ on about 20 items (compose ps orphans, curl/wget/exec texts, MySQL full disk, GiB vs GB, `-it`, prune prompts). Fixed against the captures. |

### Review

- **Teaching reviewer:** 3 ❌ (above) and about 12 ⚠️ (concepts before their introduction, missing challenge hints, continuity, the Act 5 Playground). All applied.
- **Technical verifier:** C7-01 settled from Compose's source (Variant A); 11 ❌ and about 20 ⚠️; missing supported actions listed in section 7. All applied; where the captures disagreed with it (pull error wording, `down` with nothing to remove), the captures won.
- **Captures:** settled C6-01…13, C6-15…17, C7-01…13, C8-02, C8-03, C8-06…08, C8-11…13, C8-15, and found the build-over-tag behavior (D165).

### Pending

- Need a real Ubuntu 24.04 host (marked ⚠️): C8-01 (`df` lines), C8-04 (`du`), C8-05 (sudo wording), C8-09 (BuildKit out of space), C8-10 (MySQL's disk-full line on 8.0.46), C8-14 (npm summary), C6-14 (ssh unknown host).
- Smaller unverified points: the `docker cp` TTY line, `network inspect` JSON, the TTY glyph of the network warning, untagged images in `system df -v`.
- B8 simulator fix (D165): a build over an existing tag must remove the previous image, and the Map's "sin nombre" node only appears for builds without `-t` or `docker tag` moves.
- Chapter data to check in playtest: the API's 10 s query timeout and MySQL's 60 s recovery.
- Large simulator work for Acts 6–8 (section 7): shell redirections and stdin, a second host, volumes, a MySQL model, networks and DNS, a disk model, `[y/N]` prompts.

## Playtest — Acts 4–8 (B8–B11, 2026-12-07)

What was played, and how far it goes:

- **Engine, end to end:** each act's expected path (`EXPECTED4`…`EXPECTED8` in the scenario harness) plays from the act's snapshot to its close, then to the next act. Act 8 also has a run of its hidden countdown with nothing done (about 51 simulated minutes from 312M to a full disk). Each mission's alternative paths, guards and wrong answers have their own scenario tests (1328 tests in total).
- **Browser, by act:**
  - Act 6: the two servers on the Map, the dumps, and the staging store.
  - Act 7: the ghosts, Nico's stray and its chip, the orphan volume, and the product error page.
  - Act 8: `sudo` on prod-01 (and its refusal on staging-01), and the disk meter splitting as `df`, `system df` and `du` run.
  - The chapter's end card.
  - The Playground: the strip for a newer milestone, then the reset to Act 8 with both servers, Wednesday 10:00, rotation in effect and the disk at 45%.
- **Not done yet:** a full play in the browser of Acts 4–8 with the three profiles (Novice, Practitioner, Breaker). It is the first item of the polish pass with Uri.

Found and fixed while playing:

- The Playground had stopped opening after Act 3: the catalog waited for the whole chapter (`finished`). It now opens once Act 3 is done (D126).
- A saved course more than a week after Monday restarted its clock (Acts 7 and 8 are 7 to 9 days in): the limit is now a month.
- The Playground had prod-01 only; after Act 8 it gets staging-01 too, saved and reset with it.

## Polish — Uri's feedback on Prologue–Act 3 (2026-12-07)

Uri played up to Act 3. Applied:

- **Prologue:** the "read the wiki" step is gone (Lucía already sends you there). The checklist has four steps.
- **One question at a time:** a character's opening line states the task, and the question comes only in Charla's options. This covers M1.1–M1.6, M3.2 and the openings of Acts 4, 6 and 8 (teaching principle 12).
- **Evidence-gated options:** an option that is a number or tag taken from the data shows only once the user has seen that data (`Option.when`). M1.1's «6» needs `docker ps -a`. `latest` in M1.3 and in the worker reflection needs `docker images`. Misconceptions are always offered (principle 12).
- **`docker images`:** no mission requires it. Uri does not use it day to day, and `ps` answers M1.3. M1.3's ✅ reply mentions it when the user did not run it.
- **Migrations:** Lucía's reply says where to look: the wiki's services table ("hace algo y termina"). The Primer Día hint points to the Map's «tarea de una sola vez».
- **Manual:** newest entries first. An entry of the current act that was not opened gets a red dot and an outline, and the tab counts them. The `image-vs-container` entry has a diagram of Lumen's image and three containers, plus an example from outside Lumen: three country copies of one system sharing a base image of old dependencies through `FROM`.

Recorded as ideas, not implemented:

- **Several monitors** (tabs that share the desktop: move a window across, Alt+Tab, Win+Shift+arrows). It needs the course state synced across tabs, through `BroadcastChannel` and storage events. Worth it after the chapter's playtest, as its own block.
- **Free-text answers:** evidence-gated options cover the concern (an answer you could not have seen is never offered). We will reconsider free text for numeric answers if the playtest shows people guessing.

## Polish — Uri's feedback on Acts 1–2, round 2 (2026-12-07)

- **One question at a time, for real:** the first question of a mission is sent when its gate opens, so it follows the user's finding instead of Lucía's opening line. This covers M1.1, M1.3, M1.4, M1.6, M2.1, M2.2, M3.1 and M3.2; M1.2 already worked this way. It also fixes Act 2's «¿Qué encontraste?», which used to arrive right after the ticket.
- **M1.7:** Lucía says what to do with the folder: show the content of the file that describes the system. A user who doesn't know `cat` can then ask their AI the right question. `nano`, `vi` and `vim` answer that the terminal has no editors and that a file is read by showing its content.
- **M2.1:** «fijate en los logs de la API qué pasa cuando alguien compra».
- **M2.2:** «Está escrita en el `compose.yaml`» appears once that file was read. The other three answers appear with the `.env`. `compose config` offers all four.
- **Charla:**
  - A message notifies unless its own conversation is in front, so Caro writing while you read Lucía notifies. The notification opens her conversation.
  - A day separator works like messaging apps: «Hoy», «Ayer», then the date. Each message keeps its day; older saves fall back to their act's first day.
- **Manual:** entries are grouped by act, newest act first.
- **Map envelope:**
  - React Flow turned off pointer events on non-selectable nodes, so the card's × and the ✉ badge could not be clicked. They take clicks now, and dragging anywhere else pans the Map.
  - Every guided card first says what it is.
  - In Act 2 it stays open after the close, next to the Manual entry that explains it.
- **Not reproduced:** Lucía's late reply in M1.7 that did not notify. In the browser, a message delivered after switching to the Terminal notified. The per-conversation tracking above also covers the case where Charla was in front on another conversation.

## Polish — Uri's feedback on Acts 1–3, round 3 (2026-12-10)

- **Manual notices:** clicking one opens Primer Día on the Manual's index, from any tab or open entry. Unread entries keep their red dot across acts. Jumping to an act marks the earlier acts' entries as read.
- **M1.5:** «Ahora fijate los logs» instead of «Ahora escuchá a la app». The mission title follows.
- **M2.2:** after «Está escrita en el `compose.yaml`», Lucía asks «¿Y qué hay ahí?», so the options answer that: «La línea de la key está vacía» or «La key está, con su valor». They wait for the `.env`.
- **The Map's comparison card** (the "envelope") had no word the user could hold on to. It no longer says "sobre":
  - The title says what it compares: «Variables de `lumen-api`», «Configuración de `lumen-worker`», «Versión de la API».
  - A line under the title says when the container was created.
  - A pill says «≠ No coinciden» or «= Coinciden».
  - The explanation is plain and highlighted: a container gets its variables once, when it is created.
  - The Manual entries that used the metaphor point at the card by its title.
- **M3.1:** «No se puede saber» no longer waits for the ficha. It shows once the user leaves Charla with the question asked and comes back (the desktop reports `chat.left`), and its reply sends them to the ficha.
- **M3.5:**
  - Lucía's «quedó pegado a tu terminal» fires only when a `docker run` without `-d` really started a container, not on `docker run -help`.
  - A third trigger line says where to look: the server in the browser is `http://prod-01.lumen.example`, the full name of `prod-01` from `~/.ssh/config`, and `lumen.example` is the store.
  - New reactions for `https://` on the plain HTTP nginx, and for the store's name with a port.

Open questions for Uri (not implemented): an act about a container without memory limits that saturates the server, and how much to teach before a problem versus after (a short intro, a per-act command list, or the Manual as it is).

## Polish — Uri's feedback on round 3 (2026-12-10)

- **The Map's comparison cards are gone, in every act** (Acts 2, 3, 5 and 8). Uri: the explanation belongs in the Manual, which already gives it. The Map keeps what the user sees happen: the restart pulse, the recreation, the API's red badge. The `restart-vs-recreate` entry now says how to check it by hand: `printenv` in the container against `grep` in the `.env`, and CREATED in `docker ps`.
- **The server's address in the Browser.** Uri asked for `http://prod-01:8080`, then asked whether the full name was right. It was, and it is the safer one: it works from any network, while the short name works only thanks to the notebook's search domain (`/etc/resolv.conf`), never thanks to the ssh alias. So Lucía gives `http://prod-01.lumen.example:8080` again, the short name is accepted, and the Manual's `publishing-ports` entry explains name vs IP and why the short name works here. The reaction «`prod-01` es un alias…» stays gone: it is no longer true.
- **`--help` explains the flags.** Instead of «en este escenario podés usar -d, --name…», every simulated command answers `--help` in Docker's format: the real usage line, description, aliases and option texts, only the options that work here, then a `simulador:` line saying the help is trimmed. The texts are the CLI reference's, in English, as Docker prints them.
- **Decided with Uri:** no per-act command intro or dictionary. `docker --help` and each command's `--help` already list the commands, and now the flags too.

Pending: the act about a container without memory limits that saturates the server.

### Uri's feedback on the follow-up (2026-12-10)

- **Act 3, the runbook question:** the right answer named only `update --restart=no`, but M3.3 accepts `docker stop` too. It now reads «cortar el loop con `docker stop` o `update --restart=no`», and Lucía's reply says the difference. The wiki row follows.
- **Act 4, «¡Bien! … ¿por qué el commit y no `latest`?»:** asked only once the image with its commit tag exists (`askWhen`).
- **Bug:** `docker build -h` fired «La construiste, pero sin nombre». A help request is no longer a build for any reaction. The help itself is buildx's, in the new format.

## Iteration 10 — v0.10 → v0.11 (2026-12-11)

### Inputs

- Uri: "el acto del contenedor sin limite lo podemos agregar como un bis del acto que toca ese tema, o estructuralo como te parezca mejor, iteralo". The idea: a container without a memory limit saturates prod-01; contain it with a limit first, then optimize.
- New research, section 9 of [research](research.md): global vs cgroup OOM, how the kernel picks its victim, `OOMKilled` after a global OOM, `docker update -m` below current usage on cgroup v2, Node 20's heap sizing and Buffers outside the heap, reading the kernel log without root.
- Script only. Implementation is a later block.

### Decisions

D166–D187 in the script (section 12, at the end of Act 9). The main ones:

- **D166** Act 9 "Sin techo" goes after Act 8, not as an Act 3 bis. Acts 4–8 keep every snapshot and output (`HostConfig.Memory` 0, 7.765GiB, `Up` times). recos (Act 7, Nico's service) is the only credible culprit, and `dev` has `sudo` on prod-01 since Act 8, which reading the kernel log needs. It also works as spaced recall of Act 3 from the other side.
- **D167** The leak: recos's new response cache keys on the whole query string, which now carries the cart, and every entry keeps a copy of the catalog as Buffers. It grows outside V8's heap, so Node's ~2 GB heap cap never stops it. The victim of the global OOM is recos itself, the biggest process. That is honest; a MySQL victim would need a multi-GB buffer pool that contradicts `lumen-db`'s 384.8 MiB. The trap is the invoker line: a database thread (`connection`) asked for memory when none was left.
- **D168** The act starts at 15:20, after the 14:52 OOM: "se arregló sola". Safety net, never a visible timer: a second global OOM at about 19:45.
- **D169** The kernel log is read with `sudo` (`journalctl -k`, `dmesg -T`, `kern.log`). The non-root forms give their real refusals.
- **D170/D177** Contain in two steps: a live `docker update --memory 512m --memory-swap 512m`, then `mem_limit` in the file. Lucía says before the user acts that 512 is below recos's use and the kernel will kill it at once, and owns that choice.
- **D171/D181** "Optimize" is Nico's code fix, which the user builds, deploys and measures as a plateau. The challenge also asks the user to confirm in the kernel log that recos did not die after the deploy.
- **D172/D176/D179** The Map: no cards. A host memory gauge, Act 3's bars in the boxes, a caption-free replay of 14:52 when the user reads the kill line. Memory is drawn only from the user's own `docker stats` and `free`; a second snapshot leaves a ghost tick and a growth chip, so the Map shows "una foto engaña" without answering it.
- **D174** Act 3's worker batch is PDF Buffers outside the heap, so its 137 stays consistent with Act 9's Node memory lesson.
- **D178** M9.4 asks the user to size the database's limit from `docker stats` («¿Cuánto le damos a la base?»), so the user decides one number.
- **D183/D184** `free`'s `used` is total − available (procps-ng 4.0.4); the kernel lines follow v6.8's format, with separate templates for a natural cgroup OOM and one triggered by `docker update`.
- **D185** recos's `server.js` handles SIGTERM from `a41c6d2` on, so its existing fast stop in Acts 7–8 is honest.

### Rubric (only ⚠️ and ❌)

| Criterion         | Status | Detail                                                                                                                                                            |
| ----------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A/E, Map rule     | ✅     | Was ❌: the 14:52 replay's captions answered M9.2's question and explained on the Map. Neutral labels only (D176).                                                |
| A8 Mentor honesty | ✅     | Was ❌: Lucía ordered a limit below recos's use and then blamed the user. She warns and owns it (D177).                                                           |
| A2 ≤2 concepts    | ⚠️     | M9.2 still carries the kernel log and the global OOM; matching `docker-<id>.scope` moved to the Manual and a reaction (D180).                                     |
| A6 Skills used    | ✅     | Was ⚠️: `free -h` was optional but expected by the Wiki. M9.2's second question needs it now.                                                                     |
| A7 Recall         | ✅     | Was ⚠️: the challenge recalled mostly Acts 4–8. It now asks to confirm with the kernel log, and introduces nothing new.                                           |
| E4 Length         | ⚠️     | 25–27 min. Remaining trims: W16 applied by Lucía, M9.1's first question as a statement.                                                                           |
| C1 Realism        | ✅     | Was ❌ on `free`'s `used`, the cgroup OOM template, a distractor that contradicted M9.2, and several numbers (dmesg seconds, PIDs, the Playground's drop). Fixed. |

### Review

- **Teaching reviewer:** 2 ❌ and about 10 ⚠️ (overloaded M9.2, optional `free`, M9.4's repeated question, the live Map, breaker guards, continuity). All applied in one round.
- **Technical verifier:** 7 ❌ (4 realism, 3 numeric), 11 ⚠️ and 4 missing supported actions. All applied. From moby's source, `docker update -m` alone on an unlimited container gives the memoryswap conflict error, as the script already had.
- **Mental playtest:** see the review. The Novice's slow point is reading the kernel block in M9.2; the Practitioner now has the sizing question; the Breaker's `update` on api/web and very low limits on recos have guards.

### Pending

- Captures on a real Ubuntu 24.04 host with Docker 29 (all marked ⚠️ verify): C9-01 `free`, C9-03/C9-14 the global and cgroup OOM blocks (including the invoker thread name), C9-04 `OOMKilled`/`FinishedAt` after a global OOM, C9-06 `docker update` below usage, C9-07 non-root `journalctl`/`dmesg`/`kern.log`, C9-09/C9-12 Node's heap limit and the heap-abort exit code as PID 1, C9-10 `compose up -d` adding limits everywhere, C9-13, C9-15, C9-16, C9-17 recos's stop time, C9-18 systemd's scope line.
- Simulator and UI work (section 12, P9-1…14): a host memory model with global OOM, a kernel log per host, `free`, the journalctl/dmesg/kern.log forms, `docker update` killing below usage, `stats --format`, `logs -t`, `ps --no-trunc`, the two recos versions and the API's cart parameter, the gauge component with two gauges per frame, the catalog's ninth act and saved progress, and the SIGTERM line in recos's `server.js` (`clone.ts`).
- The Act 3 worker check (256m limit and Node's heap sizing) is covered by D174 and C9-09.

### Questions for Uri

- **Q9-1** Act 9 after Act 8, instead of an Act 3 bis?
- **Q9-2** recos as the victim (honest), or a variant where MySQL dies? That needs a big buffer pool and new `lumen-db` numbers from Act 9 on.
- **Q9-3** A fourth Playground milestone at Act 9's end, or move the third one there?
- **Q9-4** Recreate `lumen-db` in the afternoon in M9.4 (a few seconds without checkouts), or leave the database's and Redis's limits for the night?
- **Q9-5** Is "optimize" Nico's code fix (D171), or should the user size more of the limits than the database's (D178)?

### Uri's answers on Act 9 and feedback on Acts 4–5 (2026-12-11)

- **Act 9:** Uri approved it as Act 9, after Act 8 (D188), with recos as the victim (D189). He left the Playground to us: a fourth milestone, so Act 8's saved milestone stays valid (D190).
- **The database at night (D191):** Uri: the real practice would be to never stop, but if that is complex, leave it for the night. Keeping a single database instance up while recreating it needs replication, not only nginx changes. So Lucía writes every `mem_limit` in the file, and the user applies only the stateless ones with `docker compose up -d --no-deps web api worker recos`. Without `--no-deps`, a named `up -d` would still recreate db and redis as changed dependencies; a new guard stops that and teaches the flag. The database and Redis get their limits tonight, with a backup first.
- **More sizing decisions (D192):** Uri: only if they fit naturally. None does, so the database's number stays the user's only sizing call.
- **Act 4:** Lucía tells Nico about the `.env` before he answers it. The challenge's task and its tag question are one message.
- **Charla:** conversations sort by their latest message, so a chat with new messages moves to the top.
- **Act 5:**
  - M5.1 asks «¿En qué estado quedó prod?» only once the deploy ended.
  - M5.3: Uri compared variables, `inspect`, `history` and files and did not find the cause: a library version (`dbpool-lite`) that npm installed fresh. Lucía's opening now gives the symptom (`127.0.0.1` although `DB_HOST=db`), and three reactions narrow the path by what the user tries: variables (they are the same; Nico names the library), the v2's history (the libraries were installed today), and three minutes with no version seen (`npm ls` inside each image).

### Act 9 captures applied (2026-12-11, D193)

- **Inputs:** Uri ran the capture prompt (`reference/capture-act9-prompt.md`) on another machine. An agent produced C9-01…C9-18 on a disposable Ubuntu 24.04 VM: kernel 6.8, docker-ce 29.10, Compose 5.8, cgroup v2 with the systemd driver, no swap, 4 GB instead of 8 for safety. The outputs are in `reference/outputs/act9-*.txt` and the capture script is `reference/capture-act9.sh`.
- **Matched:** `free` (`used` = total − available to the byte), `docker stats`, the global block's invoker `connection` and its `cpuset=`, `OOMKilled` and `FinishedAt` around the kill, `docker events`, `kern.log`, `--no-deps`, the veth lines, `journalctl --grep`, the cgroup OOM block, the SIGTERM timings and systemd's scope line.
- **Differed (applied in the script, research 9.11):**
  - No `oom_reaper:` line.
  - The update-triggered kill's invoker is `systemd`, not `runc`.
  - The natural cgroup kill uses `GFP_KERNEL`.
  - `journalctl` without `sudo` exits 1 with `No journal files were opened…`.
  - Node's heap cap has a 259 MiB floor, so under 256 MiB it is above the limit. This corrects Act 3's honesty line (D174) and the `node-memory` entry.
  - A heap abort as PID 1 exits 139.
  - Compose's pull lines name the image.
  - The API sees `ECONNRESET`/`ECONNREFUSED` while recos restarts, never `ENOTFOUND`.
- **Decision:** the OOM blocks are now printed whole, as captured. That replaces the "headers only" simplification: finding the three lines that matter among about 90 is what reading a real OOM is.
- **Pending:** none from the captures. Act 9's implementation (P9-1…P9-15) waits for its block. The Mem-Info and counter values for 8 GB are implementation data.

### Act 5 M5.3: how a developer finds the library (2026-12-11, D194)

- **Input:** Uri said he would never have thought of going into both images and checking dependencies one by one, and asked whether that is how it is done in practice (he flagged he has never done it, so the call is ours).
- **Decision:** the comparison stays, since checking a library's version where it works and where it fails is the real move. What changed is how the user gets there: by following the variable the way a developer would. Lucía asks who uses `DB_HOST`, Nico says `dbpool-lite` and that the code is the same, and Lucía asks whether both images have the same library. The variables reaction no longer repeats Nico, and the three-minute hint gives the command. Comparing the whole `npm ls` of both images is listed as an alternative path.
- **Code:** `act5.ts` (opening, goal, hint 1, two reactions) and a new scenario test for the opening.
- **Follow-up (Uri: «¿esa conversación entre Lucía y Nico se da en el grupo?»):** no. Each character writes only in their own chat with the user, and the team channel is empty, so Lucía addressing Nico in her chat with the user made no sense. Lucía now says she will ask him, and Nico answers in his chat («Me preguntó Lucía por `DB_HOST`…»). Act 7's «Nico, ¿subís el tuyo?» became «Le pido a Nico que suba el suyo.»

### The team channel (2026-12-11, D195)

- **Input:** Uri: talk between characters can happen in the group chat (Lucía asks Nico where `DB_HOST` is used, and Nico answers `dbpool-lite`). He also recalled that in Act 4 Nico answered a message Lucía had sent the user privately.
- **Decision:** Charla gets «Equipo Plataforma», a group channel where each message shows its author. A mission whose lines are a conversation between characters happens there whole: trigger, questions, replies, reactions and closing. Questions asked there are answered there. Private chats keep only what a person says to the user. The "le pregunto a Nico" lines of the follow-up above are gone: Lucía asks him in the channel.
- **Missions in the channel:** M4.2, the Act 4 challenge and close, M5.3, M6.1, the Act 6 challenge, M7.1–M7.3, M8.1, M8.3, the Act 8 challenge. Also Caro's «¿Están tocando algo?» (Act 5) and Act 7's medialunas.
- **Code:**
  - The engine: messages carry an optional `to` (a channel), and an answer goes where its question was asked. `inChannel`/`sayIn` route a mission's lines.
  - Content: the company declares its channels. `teamMission` and `inTeam` are in `events.ts`.
  - Desktop: Charla lists the channel with authors, typing, unread counts and notifications (`Nombre · Equipo Plataforma`).
  - Tests check the channel for M4.2's `.env` exchange and M5.3's opening.

## Iteration 11 — v0.11 → v0.12 (2026-12-14)

### Inputs

- Uri's playtest of Act 6 (2026-12-14): one thing at a time (the three storage places explained up front "no suma, pierde"); a realistic flow (the tech lead answers the reporter, then asks the dev explicitly why the orders were deleted, gives at most a lead, and waits); the dev reads MySQL's logs, reports that it started from zero, and that is the cue for volumes; Nico does not introduce himself again; the products are explained (the seed's bind mount), not guessed; M6.2 teaches `sh`, `-c` and `>` by the situation they are for, with the dump as the worked example; M6.3's four steps stay; Caro, from Support, knows only what staging is.

### Decisions

D197–D207 in the script (section 9, end of Act 6). The main ones:

- **D197/D198** M6.1 in «Devs»: Lucía answers Caro in «Tickets», asks the user why the orders were deleted with a lead to the database's logs, and waits. The user reports what the logs show (question 1, gated on an init line seen); only then is the volume explained, and its `CreatedAt` reported (question 2).
- **D199/D205** The products: Lucía says why they came back (a seed file mounted with a bind mount), asks the user to look at the mount, and explains it on what they see. No guessing question; the mission validates the mount seen.
- **D200** The writable layer is first named in M6.2, where a `>` inside the quotes would put the dump there.
- **D201/D206** M6.2: `sh -c '…'` and `>` taught by their situations with the dump as the example. Line 3 depends on the state (empty, failed dump, a valid dump already made, the staging folder). One reaction per quoting mistake (double quotes, single quotes without `sh -c`, no `sh -c`, `>` inside the quotes to a folder the container lacks, a dump into the volume).
- **D202** Caro's replies in her own terms; corrections go to Lucía in «Devs».
- **D203** Nico does not introduce himself in Act 6.
- **D204** M6.3's four steps: playtest with someone new to the act.
- **D207** Hints use Lucía's form (no `exec` before `mysqldump`); the Manual and Wiki keep it.

### Rubric (only ⚠️ and ❌)

| Criterion       | Status | Detail                                                                                                                                      |
| --------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| E1/B2 Dead ends | ✅     | Was ❌: in M6.2, a dump made before listing `/srv/backups` got a false «Vacía» or never got the question. Line 3 by state (D206).           |
| E2 Feedback     | ✅     | Was ❌: `sh -c` with double quotes had no reaction, and the host-expansion line said «sin `sh -c`». One reaction per quoting cause.         |
| A3 Order        | ✅     | Was ❌: the `volumes-and-data` entry used the writable layer before M6.2. Fixed.                                                            |
| C1 Realism      | ✅     | Was ❌: «`>` guarda todo lo que imprime» (only stdout) and the `--single-transaction` rationale (it avoids locking, `--opt` already locks). |
| A2 ≤2 concepts  | ⚠️     | M6.2 lines 4–9 are six messages before the user acts; the Docker load is two ideas (`sh -c`, `>`).                                          |
| E4 Length       | ⚠️     | 24–27 min, still over the cap; M6.1 gained reading time. Needs the playtest.                                                                |

### Review

- **Teaching reviewer:** 3 ❌ and 8 ⚠️. The ❌ and the cheap ⚠️ (mount seen before it is explained, hints without `exec`, `>` inside the quotes, leftover copy) applied in round 2.
- **Technical verifier:** 2 ❌ (realism) and gaps in supported actions (a redirection inside `sh -c` to a missing folder, a dump into the volume, two quoting forms). All applied; the missing-folder `sh` error is ⚠️ not captured (C6-18).

### Pending

- C6-18: capture the `sh: line 1: … No such file or directory` wording on bash 5.1.
- The Caro and Nico intro prefixes of Acts 5–9 fire on every run (Charla starts empty): to decide.
- E4: Act 6's length, after the playtest.

## Iteration 12 — v0.12 → v0.13 (2026-12-16)

### Inputs

- Uri's retro request (2026-12-15): check that Acts 1–7 keep the project's essence (a place to practice, not a course). The retro found Acts 5–7 drifting toward course: longer lines (24 words on average in Acts 6–7 against 17–18 before), explanation before action, M7.3 with too many concepts, and an Act 7 challenge that stated its rule and steps. Uri approved iterating it, and asked for an in-depth review of Acts 8 and 9, which he had not played.
- Uri's accumulated rules from Acts 1–7: a concrete doubt instead of the answer when stuck (D208/D212); the why after the user acts; about 20 words per line, none over ~45; one thing at a time; cross-talk only in «Devs»/«Tickets»; Caro without technical knowledge; questions only when answerable; no re-introductions; recall-only challenges.

### Decisions

D213–D221 in the script. The main ones:

- **D213** M7.3 keeps two concepts (folder → project name; the labels as evidence); the precedence goes to the Manual; its question is sent on the evidence.
- **D214/D219** The named network gets its own mission, M7.4, where the user moves prod and removes `lumen_default`; the why comes after. It follows Compose 5.8.1, the world's version: renaming the network stops, moves and restarts every container of the plan without recreating it, and Compose leaves the old network with a warning while Nico's orphan is attached. The v5.0.0 lessons (a stopped `migrations` left behind, a failed start after removal) are gone: they do not happen on 5.8.1.
- **D215** The Act 7 challenge is recall only: one opening line, the runbook deploy.
- **D216/D218** Chat budget: lines over ~45 words trimmed, theory to the Manual, repeated lines removed.
- **D217** No bursts: a mission after a closing opens on the next command or after 45 s (Acts 8 and 9); follow-up questions are sent when answerable; Acts 8 and 9 talk in «Devs».
- **D218/D221** No silent dead ends: nudges for M8.1 (only `df`), M8.2 (partial apply), M8.3 (untagged images, build cache, extra tags), M9.3 (one snapshot), the Act 7 and Act 9 challenges. Disabled texts no longer give the answer. Caro is answered in «Tickets» in Act 9. Act 9's preview no longer says the kernel killed another container.
- **D219/D221** Act 8's Tuesday snapshot recreates `migrations`; M9.4's validation fits the worker that is not recreated.

### Rubric (only ⚠️ and ❌)

| Criterion     | Status | Detail                                                                                                                                          |
| ------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| C1 Realism    | ✅     | Was ❌: M7.4 and `compose-network-name` taught Compose v5.0.0's network rule in a world on 5.8.1. Rewritten on 5.8.1's reconcile engine (D219). |
| B2 Continuity | ✅     | Was ❌: Act 8's Tuesday `up` "started" a `migrations` whose image had changed. Now recreated.                                                   |
| E1 Dead ends  | ✅     | Was ❌: M8.2's partial apply, M8.3's hidden untagged images and M9.3's single snapshot were silent. Each has a nudge.                           |
| D Feasibility | ✅     | Was ❌: M9.4's validation required a recreated worker that the expected path does not recreate.                                                 |
| E4 Length     | ⚠️     | Act 7 estimated at 24.5 min with no slack; Act 9 at 25–28. Needs a playtest with someone new.                                                   |
| C1 Captures   | ⚠️     | C7-17/C7-18 on Compose 5.8.x: the rename plan's progress lines, the left-in-place warning, the later-`up` warning, nginx's 502 log line.        |

### Review

- **Teaching reviewer:** audit of Acts 8–9 (11 ❌), then a review of the iteration (2 ❌ and 13 ⚠️). All ❌ and the cheap ⚠️ applied in round 2.
- **Technical verifier:** 3 ❌ (the Compose version of M7.4's rule, Act 8's Tuesday snapshot, M9.4's validation), settled from Compose v5.8.1's source.

### Pending

- C7-17/C7-18 captures on Compose 5.8.x (see above).
- A playtest of Acts 7–9 with someone who does not know the content (E4, and Uri's course-vs-practice question).
- A simple file editor, so the user writes the fixes Lucía writes today (retro, future).

## Iteration 13 — v0.13 → v0.14 (2026-12-16)

### Inputs

- The M7.4 captures on the real Compose v5.8.1 CLI against an isolated Docker-in-Docker Engine 29.10.1: `reference/outputs/act7-net-01…38`, summarized in `reference/README.md` ("Act 7: the named default network on Compose v5.8.1"). They contradict the script's model: the rename plan reconnects the containers without aliases and keeps their `NetworkMode` on the old network; the "left in place" warning never fires on Engine 29.10, so with a running container attached the `up` exits 1 with prod stopped; without one, the first start fails on the network mode; only `--force-recreate` moves prod cleanly.
- Uri's approval (2026-12-16) to make the world run the real Compose v5.8.1 again, with the plain `up -d` as a real trap and recovery through `--force-recreate`.
- Round 2: the `teaching-reviewer` and `technical-verifier` reports on round 1, and a single new capture run, `act7-net-01…60` (commit b51498b), that replaces all earlier ones and adds a stopped stray (39–40), the half-recreated state end to end (41–42, 45–52), a `migrations` with a changed hash (53–55), `docker start`/`restart` and `compose start`/`restart` with and without the old network (43–44, 56–59), and `up -d --wait api worker` (60).

### Decisions

D223 in the script (section 10, end of Act 7). It replaces D222 entirely (the fictional 5.8.2) and D219's move model (its snapshot labels stay); D211, D214, D141 and D211's implementation notes carry the amendment.

- **Canonical path:** Lucía's opening plants one doubt (who else is plugged into `lumen_default`); Nico says to delete his stray when it shows up; `docker compose up -d --force-recreate` from `/srv/lumen`. Validation by state: every prod service running, created on `lumen` with its aliases, and `lumen_default` gone.
- **The trap:** the plain `up -d` (and the usual named deploy) is allowed and fails honestly. Four failure states (removal failed, start failed on the network mode, up without names, half-recreated) and the named `up` each get one short line with a concrete doubt (D208/D212), plus Nico's stray line and a nudge when only `lumen_default` is left. One hint ladder; hint 3 gives the commands that get out of any state.
- **The why after acting:** the closing says `<proyecto>_default`, that for Compose changing network is recreating (as with the `.env`), and that "esta versión" tries to move them without recreating and it goes wrong. The Manual's `compose-network-name` separates the general rule from 5.8.1's behaviour.
- **Round 2 (review applied):** every quoted block re-quoted from the single run (canonical net-20, state A net-53, state B net-14 and net-26, state D net-45/47); state D and its way out rebuilt from 45–52 (the temporary name is `<old-id>_<name>`; `--force-recreate` after D leaves one container `Created`, a plain `up` starts it); a new "created, not started" reaction and a "creado, sin arrancar" box on the Map; "prod not fully moved" generalized to any prod service not running on `lumen` after an `up` that exited 0; B fires on any command whose output carries the network-mode error, with a second line that points to `compose-up` and a third to `docker compose up --help`; the C follow-up says "este Compose"; Nico's stray line waits for the next command or 15 s and says why the network cannot be removed; guard 1 has a variant when prod is already stopped, guard 4's `connect`/`disconnect` text no longer claims applying the file fixes it; hints 2 and 3 rewritten; a path-dependent closing that says why the cut happened now; the Manual separates the general rule (a normal `up` recreates a container not connected to the network the file gives it; wording corrected in round 4) from 5.8.1's behaviour and reconciles Act 2's "sin `--force-recreate`"; section 7 gains a fourth rule (start and restart outside `up`, captured); the validation excludes `migrations`; C7-19 trimmed to what is still uncaptured.
- **Ripples:** section 7's network rules (state-driven rules, four after round 2), the act's "prod on its network" condition, the `network rm` act-wide line, the `--wait` line, the Map (hollow plugs, "creado para `lumen_default`" tags, failed-start ✖, half-recreated leftovers), the challenge (no `--no-recreate` case), the end-of-act state and Acts 8–9 (db, redis and web recreated at Monday 10:05: same rendered ages, IDs from state), the technical notes, the capture plan (C7-17/C7-18 captured, C7-19 opened).

### Rubric (only ⚠️ and ❌)

| Criterion      | Status | Detail                                                                                                                                                                                                                                                                                                                                                              |
| -------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1 Realism     | ✅     | Was ❌: M7.4 taught a move the real Compose 5.8.1 does not make (D219), then a release that does not exist (D222). Rebuilt on the captures (D223).                                                                                                                                                                                                                  |
| E1 Dead ends   | ✅     | Round 1 left state D's way out (a container left `Created`) without a line; round 2 adds the "created, not started" reaction, the generalized fallback and hint 3's "otro `up -d`". Every failure state now has a line and a way out.                                                                                                                               |
| E4 Length      | ⚠️     | Act 7 is 24 minutes on the canonical path and 26–29.5 on the trap paths (stray first then a plain `up`, about 5.5 for M7.4; plain `up` first, about 8; state D then a plain `up`, about 9), over the 25-minute cap. Accepted (the trap is the lesson); needs the playtest.                                                                                          |
| C1 Captures    | ⚠️     | C7-19 (still uncaptured): nginx's 502 log line, TTY forms, the API's `ENOTFOUND` line, `nslookup`/`curl` wording, `Aliases` `null` vs `[]`, a `--force-recreate` after D with the stray still attached, the world's exact order of the after-D lines (adapted by symmetry), the removal error's order, a stopped stray's adoption, the `config-hash` first version. |
| A2 ≤2 concepts | ⚠️     | M7.4's second concept bundles "recreate to move" (a recall) with "a network is removed when nothing running is attached". Watch in the playtest.                                                                                                                                                                                                                    |

### Review

- Round 1 reviewed by the `teaching-reviewer` (❌ on state D's dead end, B's repeat line, guard 4's text, B only on `up`) and the `technical-verifier` (❌ on state D, out-of-date quotes, the stopped stray, rule 2's wording, Manual claims, stale ⚠️). Applied in round 2.
- Confirming round on rounds 2–3: technical ❌ on rule 2's criterion (backwards), "only `--force-recreate`" and the adapted `web` recreate; teaching ❌ on reactions firing only after `up` and on the temporary name's trigger. Applied in round 4.

### Pending

- C7-19 captures (see the capture plan).
- The simulator: per-container `NetworkMode` and per-endpoint aliases, the four rename rules of section 7 (races fixed to the quoted captures), the state reactions A–D, "created, not started" and "temporary name".
- A playtest of M7.4 with someone new, on both paths (E4).

### Round 3

- A plain `up` straight after the half-recreated state, captured (act7-net-61…65, a second run where the temporary name fell on `db`; the world's `api` adapted by symmetry). The state table, state D's section, section 7 rule 2 and the technical note now describe it: the old container removed, the temporary-named one `Created`, the next `up` runs the API **under its temporary name**. Decision: _prod on its network_ requires the usual `container_name`s (the runbook, the Map and Acts 8–9 use them), with a new "temporary name" reaction (a doubt pointing to recreation). C7-19 swaps that item for the uncaptured `web` recreate in that path (superseded by round 4).

### Round 4

- Inputs: the confirming reviews and act7-net-66…84 (three more runs). Rule 2 corrected everywhere (section 7, state C, technical note, Manual): a plain `up` recreates a container **not connected** to the network the file gives it; one already on `lumen`, aliases or not, is only started (act7-net-73…75). So after D the old `web` stays alias-less, and the plain-up path ends in state C plus a temporary name (act7-net-76…78); the world's block is act7-net-74 with `db`/`api` swapped in place. A recreation gives the name back: `--force-recreate` (66…68, 82…84) or `rm -f` of the temporary container and `up -d` (79…81, an alternative path that still needs the recreation for `web`). Reactions C, "created, not started", "temporary name" and the fallback fire after any start or restart that exits 0; "temporary name" takes over from "created, not started" for a temporary-named container and drops "el Mapa" for "nuestros scripts"; the fallback covers running containers without aliases or with the old `NetworkMode`; C has a `web` variant. A D-path closing. B's second line reworded. The named deploy's orphan warning only if the stray exists. The longest path (D) is about 9 minutes; Act 7 26–29.5 on the trap paths. C7-19 trimmed.

## Iteration 15 — M8.3: the images, not the commits (v0.16, 2026-12-17)

- **Input:** Uri replayed M8.3 and built the keep set from `git log`: recos "should be `5f0d9e3`", the worker "has no commit", `lumen-api:4f2a91c` "is just an old commit". The design was right (a tag is the clone's HEAD at build time; the worker runs the API image; `c5a09f3` never worked), but hint 2 sent the user to `git log`, and "las que anduvieron" relied on remembering Act 5.
- **Decisions (D234):** hint 2 points to `docker images` ("no qué commits: solo tiene imagen lo que alguien construyó"); a once-only `git log` reaction after line 2 says what a tag is and that the worker uses the API image; line 5 is followed by Lucía naming `c5a09f3` as the broken v2 nobody removed back then (Uri's wording), so it goes.
- **Review:** small change, checked by hand (word counts, the reaction's scope); no review round.
- **Pending:** none new.

## Iteration 16 — Practice, not course (v0.16 → v0.17, 2026-12-19)

### Inputs

- Six blind playtests (a novice and an intermediate profile, Acts 1–9, run on a separate account with no context), consolidated in a feedback report Uri brought on 2026-12-19. Uri approved applying every finding, with two decisions of his own: M9.4's mistake must run and show its consequence (#15), and entering an act directly must give a story recap (#24). Mid-iteration he added #19: a simple file editor, and one or two places from Act 5 on where the user writes the change. #20 (leftovers) was already fixed in code and is not part of this iteration.

### Decisions (D236–D247; summaries in the script, section 11's "Decisions of v0.17")

- **D236** (#7) The syllabus previews of Acts 2, 3, 4, 5, 7 and 9 say symptoms, not causes; topics reworded to match.
- **D237** (#9) Lucía asks instead of dictating in M3.4, M4.2, M5.1, M5.3, M6.1, M8.1 and Act 8's glob reaction: her commands move to hint 2, and her instant readings of an output become questions the user answers (M4.2 "¿Ves algo en esa lista…?", M5.1 "¿Adónde se quiere conectar?", M8.1 "¿Lo que cuenta Docker alcanza para llenar los 20 GB?"). Amends D198 (M6.1's line 9).
- **D238** (#11) Pacing becomes chapter-wide: a mission after a closing opens on the next command or 10 s; at most three messages in a row; each mission states its split. Applied at M3.2→M3.3, M3.3→M3.4, M3.4→M3.5, M4.1→M4.2, M4.2→challenge, M5.2→M5.3, M6.1 (three splits), M6.2, M6.3 (its four steps sent by situation), M6.3→challenge, M7.1→M7.2, M9.2→M9.3, M9.3→M9.4.
- **D239** (#12) Waits are said: M5.1's plain-`--wait` reaction, M6.3's steps, M7.3's "ya te paso lo que sigue" (M7.4's trigger drops from 45 s to 20 s), M7.4's "la base tarda unos segundos" and state C at 10 s, M9.3's "medí de nuevo en un rato" (replaces the 60 s reaction) and "too soon", M9.4's Nico "dame un minuto". M9.3's gate: two snapshots of one recos run, 20 s apart, the second higher, at any time in the act.
- **D240** (#13) M3.4 asks the memory question first, right after the recreation ("medilo ahora, mientras las procesa"); it opens on a snapshot under load (≥ 300 MiB) or, if the batch ended unmeasured, on a snapshot after it plus proof it finished alive; the correct reply quotes the user's own peak. Question 1's correct option drops «y la cola baja».
- **D241** (#10) M6.2: line 3 states the task, line 4 gives MySQL's part, line 5 says "probá". Former lines 5–7 and 9 removed. `sh -c` is explained by the reaction to the empty password, `>` by the reaction to the dump on screen (a new simulator output: head, a `simulador:` truncation note, tail), the writable layer by the inside-the-container reaction or by line 8 after the first valid dump. Variants for "worked at once" and "worked after failing"; a 90 s idle doubt. Per-cause reactions kept. Amends D200, D201.
- **D242** (#15, Uri's decision) M9.4: guard 8 removed. An `up` that recreates `db`/`redis` runs: MySQL stops clean and comes back with its limit on the same volume, about 12 s of failed requests (catalog errors, Act 2's checkout message), no data lost, redis keeps its anonymous volume (queue empty at that hour). Lucía: the cost, then the doubt (why did Compose touch them?), then the why after the user looks at `depends_on`. Challenge variant; closing, Map and close-line variants. Amends D191.
- **D243** (#17) M7.challenge's wrong replies (Caro's question and Nico's) leave a doubt and the question stays open; M7.2's question is sent when `RECOS_URL` was seen (no disabled text); the `docker-build` Manual's example is `lumen-api:4f2a91c`.
- **D244** (#18) Credible decoys: Act 1 Q1 (`latest`, `unless-stopped`), Act 3 Q3 (declared vs published ports), M3.4's at-rest option, M8.1's new question, W14, W15, W16. M7's close options were already credible; W17 is Lucía's.
- **D245** (#21) M5.2's line 2 shows `VARIABLE=valor comando` as one line; W10's correct reply no longer mentions `-t`.
- **D246** (#24, Uri's decision) A recap (two or three Lucía lines) when Acts 2–9 are entered from the catalog; «Qué asume que ya sabés» starts open in that flow (UI note). Extends D151.
- **D247** (#19) The file editor and its rules (chapter-wide section); M8.2's `logging` blocks and M9.4's `db` `mem_limit` are written by the user, validated on the parsed file, with reactions for YAML/schema errors, an unknown log option, saved-not-applied, the wrong service or level, and `db`/`redis` blocks in M8.2 (guarded there: a midday cut nobody asked for). Lucía keeps editing everywhere else; her "los cambios los hago yo" reactions stay outside the two editing windows. Act 8 rises to 26–28 min and Act 9 to 26–29 (over the cap, accepted for the practice value).

### Rubric (only ⚠️ and ❌)

| Criterion           | Result | Note                                                                                                                                          |
| ------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Length              | ⚠️     | Acts 8 and 9 go over 25 minutes with the editing (D247), as Act 7 already did on its trap paths (D223). Trims listed in each act.             |
| Technical honesty   | ⚠️     | New behaviours not captured: the editor's strings, Compose's YAML/schema error texts, M9.4's recreation lines and timing (verify list below). |
| One thing at a time | ⚠️     | M8.2's line 2 is 38 words and carries the ask; within the budget, but it is the longest new line.                                             |

### Review

- No reviewer round in this iteration (the coordinator applies Uri's approved findings); the script was checked by hand for word counts of new lines (none over 45), that no hint names a concept before it is introduced, and that every removed guard or line has its references updated (guard 8 in sections 7, 12 and the challenge; M6.2's line numbers in the Map and D200/D201).

### Technical verifier's fixes (same day)

- Compose error texts set to the verified forms: root key `validating <path>: additional properties '<key>' not allowed` (⚠️ spacing after the colon), under `deploy` `services.db.deploy additional properties 'mem_limit' not allowed`; a mapping under `environment` `… must be a boolean, null, number or string`; YAML `failed to parse <path>: yaml: line <N>: <message>` (inner message ⚠️). Section 7 updated.
- M9.4: `mem_limit` inside `db`'s `environment` parses without error (an env var `mem_limit=1g`, no limit): its own doubt reaction, not validated. `deploy.resources.limits.memory` is accepted only as a string (`1g`); an unquoted number fails with `… memory must be a string` (reaction).
- M9.4 without `--no-deps`: `lumen-worker` stays `Running` (short `depends_on` never restarts it); `lumen-api`'s logs show only the new container's `ECONNREFUSED <db-ip>:3306` until mysqld listens; the gap's `ENOTFOUND`/`ECONNREFUSED` are in `lumen-worker`'s logs; on a plain `up`, `lumen-migrations` shows its `Waiting for database (n/30)` retries before `No pending migrations`.
- M6.2: `mysqldump` with no `-p` at all prints only the `Access denied … (using password: NO)` line (no prompt, no warning); the first-time «using password: NO» reaction covers it with its own first message.
- Editor: nano's unwritable notice uses the name as typed; a directory or unreadable file gets a `simulador:` message (simplification of nano's two texts); `/etc/docker` exists on both servers (root, `755`, no `daemon.json`); vi/vim open the same nano-like window, said once in the `compose-up` Manual entry from M8.2 on.

### Pending

- **Technical verifier** (new ⚠️, after the fixes above: the inner go-yaml messages, the spacing after `validating …:`, nano's write-error string, the worker's exact error texts, M9.4's line order and timing):
  - C9-E1: nano's status strings (`[ File '<path>' is unwritable ]`, `[ Error writing <path>: Permission denied ]`); the simplification of opening read-only.
  - C9-E2: Compose v5.8.1's error texts and prefixes for a YAML syntax error, `(root) Additional property logging is not allowed`, a mapping under `environment`; the daemon's `unknown log opt` text and at which step Compose shows it; that `max-file`/`max-size` accept unquoted numbers; that `mem_limit` accepts `1G`, `1gb`, `1024m`, `1073741824`; that `deploy.resources.limits.memory` applies on a plain `up`.
  - C9-E3: the lines, order and timing of `docker compose up -d web api worker recos` when `db` and `redis` diverged (whether `lumen-worker` is restarted when `redis` is recreated; MySQL's shutdown time in the command).
  - M6.2's no-redirection output is a simplification (truncated with a `simulador:` note).
- **Implementation:** the editor window and its rules (D247); the recap messages and the open «Qué asume» in the jump flow (D246); the preview texts in `src/chapters/docker/acts/*.ts` (D236); guard 8's removal and the new act-wide reaction (D242); M3.4's, M6.2's, M8.1's and M9.3's new gates; the pacing splits (D238).
- **A third-party playtest** of M6.2 (try-then-explain), M8.2 and M9.4 (editing), and the jump recaps.
- **Noted:** the remark about `4f2a91c` being kept as a backup "although rebuilding it would break everything" appears already answered in the script by **D235** (M8 challenge, "la imagen guardada tiene el `dbpool-lite` que andaba"), but D235 has no entry in this log; to be recorded when Uri confirms.

## Iteration 18 — The user edits and deploys; fewer questions (v0.18 → v0.19, 2026-12-23)

(Placed above iteration 17 so both sit at the end of the log.)

### Inputs

- Six blind playtests, findings #3 (Lucía edits the files for the user) and #4 (about 67 questions, most guessable by shape). Uri approved doing both together: the site is a place to practice.

### Decisions (the script's section 0, "The user edits and deploys; fewer questions")

- **D250** Project files are `dev`'s and writable in every act; D247's read-only rule is withdrawn. A warning fires only when the saved file breaks something. Fixes the `Permission denied` on `.env` in Act 7.
- **D251** Every edit is checked by value on the parsed file, and the mission ends on the system's state, not on the edit.
- **D252** Eleven places move to the user: M3.4, M5.1, M5.2, M7.1, M7.3, M7.4, M8.2, M9.4 and the challenges of Acts 5, 7 and 9. They grow from one value to a block; M3.4 is the first and says how to use `nano`.
- **D253** Lucía keeps only Act 2's two secrets, and says so: a secret is not pasted in a chat.
- **D254** 79 questions become 28 (table below). The evidence that opened a removed question is now the gate.
- **D255** Kept questions: options within about 1.3× in length, no reason inside an option, believable wrong ones, and a gate text that does not name the command.
- **D256** The `recos` service comes as a block Nico pastes from his test, with one value wrong for production (the image). Nobody types 15 lines of YAML from nothing.
- **D257** M9.4 accepts ranges per service and a cap on the sum, because the right number is a judgment. The «how much for the database» question goes.
- **D258** The closes ask nothing: Lucía writes the runbook from what the user did.
- **D259** The new section wins over the mission blocks not yet updated. Folding it into each block is pending (below).

### Questions, one by one

| Act | Id → decision                                                                                                          | Reason                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1   | m11-running, m14-policy, m14-health, m16-db-host, r-worker → remove                                                    | Read off the screen                                                           |
| 1   | m12-broken, m16-why → rewrite; m13-version, r-untouched, r-unused → keep                                               | Real misconceptions; the last two compare two outputs                         |
| 2   | m21-found, m22-has-key, m24-paid, ch-recreated → remove                                                                | The log, the variable, the purchase and Compose's output prove them           |
| 2   | m22-source, m23-restart → rewrite; ch-predict → keep                                                                   | A diagnosis, the act's why, and a prediction before touching prod             |
| 3   | m31-found, m31-count, m32-why, M3.4 memory, M3.4 emails, m35-who, m35-would-80, h-restarting, h-ports, w3, w4 → remove | State or output proves them                                                   |
| 3   | m32-cause, m32-cause-fallback → rewrite; h-memory → keep                                                               | The diagnosis; MEM % against MEM USAGE is a real slip                         |
| 4   | M4.2 `.env`, ch4-tag, m4-keep-out → remove                                                                             | The user opens the file; the built image is the answer; «both» was a giveaway |
| 4   | m41-why-commit, m42-rm, m42-rotate → rewrite                                                                           | Two whys and a decision with a cost                                           |
| 5   | M5.1 logs, m52-next-up, m52-fix, m53-lockfile, ch5-tag, ch5-caro, w7, w8 → remove                                      | The user now writes the file, deploys and buys                                |
| 5   | m51-state, m53-why-v1 → rewrite                                                                                        | Believing `--wait` rolls back; the cache                                      |
| 6   | M6.1 first report, m63-snapshot, ch6-caro, w10 → remove                                                                | Seen in the log and the counts                                                |
| 6   | M6.1 volume, m62-where → rewrite                                                                                       | A diagnosis and a real why                                                    |
| 7   | m71-orders, m72-url, ch7-caro, w12 → remove                                                                            | The volume, the name that resolves and the page prove them                    |
| 7   | m71-web, m73-why, ch7-nico → keep                                                                                      | Three whys, one per mission                                                   |
| 8   | M8.1 enough, found, final, w14, w15 → remove                                                                           | Measured by the user                                                          |
| 8   | M8.1 whose, m82-daemon, m83-prune, ch8-rollback → keep                                                                 | The user's own finding, and decisions with a cost                             |
| 9   | m92-kernel, m93-again, m94-db, ch9-recos, w16 → remove                                                                 | Kernel log, measurements and the file prove them                              |
| 9   | m91-why, m92-slow, ch9-limit → keep                                                                                    | Two diagnoses and a decision                                                  |

Before → after by act: 12 → 5, 7 → 3, 14 → 3, 6 → 3, 10 → 2, 6 → 2, 7 → 3, 9 → 4, 8 → 3.

### Review

- **Teaching (❌ → fixed):** many removed questions were also the only ask, so the story went silent (17 places: the ask now stays as a message without options); free editing could destroy the evidence of Acts 3, 6, 8 and 9 (a common guard); M9.4's rule failed its own ranges; m23-restart's right option was false (the variable was empty, not old).
- **Technical (❌ → fixed):** where M7.4's block really lands, Nico's block indentation, `RECOS_URL` already existing, `latest` existing in Act 5, the sum of the limits (2.9 GB).
- **Captured:** 40 bad edits of a `compose.yaml` on Compose v5.8.1 (`reference/outputs/edit-*.txt`), which the simulator now reproduces.
- Folded into every mission by four writers, one per group of acts. The joined text was checked for leftovers and long chat lines, **not** reviewed again as a whole.

### Amendments to the decisions

- **D250** The evidence guard covers M2.1–M2.2, M3.1–M3.2, M6.1, M8.1 and M9.1–M9.2. An edit made early stays and counts later.
- **D254** m81-whose is removed too: 26 questions stay, plus m32-cause's fallback.
- **D257** Ranges: web and redis from 64m, api from 192m, db from 640m, recos 256m–1g; only the sum has a cap (6 GiB).
- Act 7 gains guards 9 to 11 (another project name, another network name, recos deployed early).

### Pending

- **Length (estimates, not playtested):** Act 7 about 28 min (30 to 36 on the trap paths) and Act 9 about 28, over the 25-minute cap. The script marks what to trim first and Act 7's clean cut point, after M7.3.
- **To capture (needs a daemon):** what `up` prints when a limit is under 6 MB, and two services sharing a missing image.

## Iteration 17 — Second blind playtest: bugs (v0.17 → v0.18, 2026-12-23)

- **Input:** six blind runs (novice and intermediate; Acts 1–3, 4–7, 8–9) on the published site.
- **D248 — M5.2 reads the real `.env`.** A tester rolled back by editing the file; the questions assumed it still said the v2 and Lucía credited them with an override they never typed.
- **D249 — The Prologue completes with Lucía's messages and `ssh`.** `help` and the Manual are optional. After an act, the chat and the catalog offer the next one.
- **Findings rejected, with evidence:**
  - "`up -d` says Started when it recreates; real Docker says Recreated": Compose v5.8.1's last terminal frame says `Started` (`act3-20-tty-up-d-worker-mem-512.txt`).
  - "M7.4 uses an invented Compose": its behavior is captured (`act7-net-*.txt`). What stands is that the user is left with prod down and no clear way out.
- **Pending (design; the first two are taken up in iteration 18):** fewer guessable options, the user editing `.env`/`compose.yaml` in more missions, Manual entries unlocked at the start of a mission, three-step hints, `prune -a` running for real, the end of the course.

## Iteration 19 — In Act 1 the user reports the data (v0.19 → v0.20, 2026-12-23)

- **Input:** Uri, replaying Act 1: the look-up missions never ask for the datum; Lucía takes for granted that the user knows it as soon as it is on screen.
- **D260 — When the datum is the task, the user says it.** D254 removed questions whose answer the state proves, but in a read-only act nothing proves it: `docker inspect lumen-worker` prints everything and Lucía answered "Anotado." to a user who had said nothing. Back, with believable wrong options that name where to look: `m11-door`, `m14-care`, `m16-host`, `m17-reboot`, `r-worker`. M1.4 loses its 45 s timer. 26 → 31 questions.
- **Kept without a question:** M1.5 (following the logs is an action, not a datum) and the other acts, where the datum leads to a fix or a diagnosis.
- **Pending:** not reviewed by the teaching agent; Act 1's length (20 to 25 min) is an estimate.

## Iteration 20 — Mistakes that can be undone run (v0.20 → v0.21, 2026-12-23)

- **Input:** Uri, replaying Acts 2 and 3: he wants `up` without `-d` and a mistaken `stop` of the API to run, with Caro despairing and Lucía correcting; the `restart` line at Act 2's close talked about something he had not done; the line explaining `nano` in M3.4 is not needed.
- **D261 — What can be recovered runs; only lost data or lost evidence is stopped.** A guard that prevents the mistake teaches less than its consequence. The rule and its lines are in section 0, shared by Acts 2 to 9.
- **Captures:** `reference/capture-attached-up.sh`, `up-attached-01…08`. An attached `up` of one service stops only that one.
- **Kept stopped:** `down`, `db` and `redis`, a project-wide `compose stop`, recos in Act 9.
- **Pending:** not reviewed by the teaching agent; Compose's `d` (detach) key is not simulated.

## Iteration 21 — The user fixes the Dockerfile in Acts 4 and 5 (v0.21 → v0.22, 2026-12-29)

- **Input:** Uri, 2026-12-28: the course teaches how to solve problems, but not how to build the files; and his doubt, how to accept a Dockerfile that can be written in many ways. Checked: the user edits `compose.yaml` in five acts and never a Dockerfile; Nico made both fixes.
- **Tried first:** 18 Dockerfiles for Act 4's problem on the simulator's test project. Seven different ones came out clean, a typo got BuildKit's real error, six valid ones were not understood, and `node:22-alpine` was said not to exist, which is false.
- **Decisions:** D262 to D268 (section 6 of the script). In short: the user fixes, Nico reviews and commits; the image is validated, never the text; Nico's commit always has the canonical files, so the later acts do not change; a mission ships only when the simulator understands 95% of a corpus of valid answers.
- **Script only.** No code changed.

### Review (one round of each)

- **Teaching, 6 ❌ → fixed:** the Manual entry of M5.3 gave M5.4's solution (split in `build-cache` and `lockfile`); Nico's line gave the diagnosis; _"la receta"_ pointed away from `.dockerignore`; Nico's lines did not cover who copied by name; no reaction to a failed step; Lucía saying that the `.env` _"volvió"_ after deleting it.
- **Technical, 13 ❌ → fixed in the text or listed in section 7:** `;` does not stop a chain; `git checkout` cannot restore an untracked file; the world's lockfile is out of sync with its `package.json`, so the canonical C would fail in real life; four valid answers and two broken ones that today's simulator judges wrong; the two engine properties need data it does not keep.
- **Not reviewed again** after the fixes.

### Pending

- Uri approves the script. Then, in order: the simulator's fixes, the corpus (D266), the two missions.
- Captures C4-22 to C4-26 (need a daemon).
- Length: both acts are estimated at the 25-minute cap.
- The code still says v0.21 in Acts 4 and 5.
