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
