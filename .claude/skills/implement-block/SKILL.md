---
name: implement-block
description: Runs a block of the Primer Día development plan (B0…B7, R) following the development workflow. Prepares, implements with the simulator-engineer and scenario-implementer agents, verifies (tests and browser), reviews, records it in the log and commits. Use it when asked to start or continue a block or milestone.
---

# Implement a block

Follow `docs/process/development-workflow.md`. The plan is in `docs/plan/development-plan.md`.

## 1. Prepare

- Identify the block and read its section of the plan: goal, scope and "done when".
- Read `docs/plan/log.md` (pending items from earlier blocks) and the script missions the block enables.
- In a git repo, create the branch `block/<id>-<name>`.
- If the script is ambiguous for what needs implementing, resolve it **in the script first** (with the `iterate-chapter` skill if it is a design decision) and only then continue.

## 2. Implement

- **Simulator** (commands, rules, shell): launch `simulator-engineer` with the exact scope.
- **Content** (acts, missions, apps, Manual, scenario tests): launch `scenario-implementer`.
- If they are independent, launch them in parallel. If the content needs new commands, the simulator goes first.
- **UI** (desktop, Map, Browser): you implement it yourself.
- Ambiguities the agents report are resolved in the script or the technical design, not in the code.

## 3. Verify

- `npm run typecheck && npm run lint && npm test`, all green and no skipped tests.
- Browser check (preview) of everything visible: walk through the block's missions.
- Docker behaviors: check against `reference/outputs/` or launch `technical-verifier`.

## 4. Review

Review the diff looking for bugs, layer-boundary violations, simplifications that teach something false, and real data.

## 5. Close

1. Add the block's entry to `docs/plan/log.md`.
2. Commit on the block branch (commit messages in English).
3. **If the block closes a milestone:** real playtest with the 3 profiles (recorded in `chapters/<slug>/iterations.md`) and a summary for Uri: what can be tried, how, and what is pending. **Do not merge into `main` or push without his approval.**
4. If it is not a milestone: merge into local `main` and continue with the next block only if Uri asked for it. Otherwise, present the summary.
