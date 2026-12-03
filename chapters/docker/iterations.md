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

| #   | Decision | Why |
| --- | --- | --- |
| D22 | The Prologue's tour is a visible **"Primeros pasos" checklist** (5 items) in Primer Día, outside the story; clicking an item pulses the matching panel icon. No modal tours | Makes the Prologue validation concrete and visible without breaking the "calm arrival", and keeps course scaffolding outside the story, where "Pedir ayuda" and progress already live (technical design). |
| D23 | The Prologue closes with Lucía asking _"¿Pudiste entrar a prod-01?"_ and a single quick reply; M1.1 starts when the user answers | The user decides when Act 1 starts, as in a real chat, and Act 1 never starts while they are still reading the Wiki. |
| D24 | Lucía's lines avoid "/o" forms (_"¡Qué bueno tenerte en Lumen!"_), and the M1.1 trigger no longer repeats the welcome and the access | Real people do not write "Bienvenida/o" in a chat. After the SSH Prologue (D20), repeating "ya tenés acceso" read as a second welcome. |
| D25 | **Gated questions:** the question is sent with the trigger and its options appear once a relevant command ran successfully **on prod-01** (any route, including `ssh prod-01 <command>`); M1.2's question is sent only once `lumen-migrations` was seen | Validation by state also for answers: the user cannot answer before looking at the system, which is the lesson of the act (and of M1.3 in particular). |
| D26 | Hints are written in the course's voice, because "Pedir ayuda" lives in Primer Día; wrong-answer replies and reactions are Lucía's | Keeps the story/course split (D11) consistent: the mentor talks in the chat, the course helps from outside. |
| D27 | A wrong option stays visible as tried and the user can pick another one; every reply teaches | No dead ends, and the distractor replies are the content (principle 12). |
| D28 | **Act 1 is read-only:** mutating commands are stopped by an engine guard with Lucía's line ("Hoy es de reconocimiento…"), `compose down` with an extra warning | Resolves the "destructive actions" pending item for Act 1 in the story's own terms (golden rule 1 of the Wiki), and avoids a broken state before any mission teaches mutation. The simulator itself stays honest. |
| D29 | M1.5 validates "a new request line logged by `lumen-api` while a follow stream is open", whatever its source (Browser expected; `curl` from a container accepted, D18) | Validation by state; it also lets B3 test M1.5 before the store is connected in B4. |
| D30 | M1.7's closing reply states that Compose does not stay running: after a reboot, the Docker daemon brings containers back by their restart policy | The trigger asks "¿qué lo vuelve a poner en pie?"; answering "Compose" would teach something false. It also ties M1.4 with M1.7. |
| D31 | New Manual entry `ssh-notebook-vs-server`, unlocked on the first connection, carrying the `known_hosts` note from D21 | D21 promised a Manual note; it also gives the "your machine is not the server" lesson its why (keys, `~/.ssh/config`, the prompt). |
| D32 | The "Docker on the notebook" nudge is act-wide, at most once per mission; every new Terminal window opens on the notebook | Real behavior; a user who opens a second Terminal in M1.5 or exits one time too many meets it again, and gets the nudge again. |
| D33 | New Manual entry `docs-vs-system` (M1.3) | The script already named the lesson "documentation guides you; the system is the source of truth"; it needed its entry. |
| D34 | No time-of-day references in Act 1 (_"Última de la recorrida"_, _"Para cerrar la recorrida"_); the close sends the user to HR talks | The clock runs in real time from 09:40, so "del día" or "antes de irte" at 10:05 would contradict the panel clock. |
| D35 | Manual entries unlock when their mission closes (except the two Prologue ones) | Unlocking at the start would reveal the concept's name before the user meets the need. |
| D36 | Section 7 lists `grep` inside containers and the notebook commands (`ssh`, `exit`, `logout`) | Both were already used by the script (M1.6's path, D20); the contract with the simulator was incomplete, not extended. |

### Rubric (only ⚠️ and ❌)

| Criterion | Status | Detail |
| --- | --- | --- |
| A3 Dependencies | ✅ | Hints and replies only use concepts already introduced; M1.6's reply that mentions `curl localhost` uses `exec`, introduced in that same mission. `restart policy` is named in M1.4 before the challenge asks it. |
| A8 Forced traps | ✅ | M1.2, M1.3 and M1.6 explain the trap in the correct-option reply too. |
| C1 Realism | ⚠️ | The notebook's "command not found" text and Compose's error outside a project are marked ⚠️ verify. |
| E4 Length | ⚠️ | Act 1 now has 9 answer points (M1.4 and M1.6 have two questions each). Still estimated at 20–25 minutes; measured at Milestone 1. |

### Mental playtest

- **Novice:** follows the checklist, connects with the hint, and in M1.1 answers "6" after reading the Wiki table → the reply sends them to STATUS and seeds M1.2. In M1.4 gets lost in the JSON → the reaction suggests `-f` before they press help.
- **Practitioner:** answers M1.3 with `4f2a91c` straight away and still gets the "images vs ps" and outdated-Wiki explanation. In M1.7 goes `ls /srv` instead of the labels → accepted.
- **Breaker:** runs `docker restart lumen-api` in M1.4 → guard. Runs `docker compose ps` from home in M1.7 → reaction. Tries to answer before looking → options are not there yet.

### Pending

- ⚠️ verify (technical verifier): `bash: docker: command not found` vs the simulator's `docker: command not found`; the exact Compose error outside a project (`no configuration file provided: not found`).
- Final copy review of all Act 1 texts by the teaching reviewer (they are now concrete, not intent).
- B3 vs B4: M1.5's expected path needs the store connected to the API, which the plan puts in B4. Until then only the `curl` path completes it.
