# Development workflow per block

> How each block of the [development plan](../plan/development-plan.md) is carried out.
> It is the code counterpart of the scripts' [iteration workflow](iteration-workflow.md).

## Roles

- **Claude** implements, tests and reviews autonomously, and records the technical decisions.
- **Uri** tests at the milestones and approves merges into `main`, pushes and releases.

**Ask Uri:** changes to the plan (moving something between blocks, adding or removing), decisions that change the product (something the user sees differently from what the script says), paid dependencies or ones with unusual licenses, and any push or release.

## Cycle of a block

```
1. Prepare → 2. Implement → 3. Verify → 4. Review → 5. Close
```

1. **Prepare.** Reread the block in the plan, the script missions it enables and the technical design. If the script is ambiguous for implementing something, it is resolved **in the script first**, with `iterate-chapter` if it is a design change. Content is never invented in the code.
2. **Implement.** With the agents:
   - `simulator-engineer`: commands, Docker rules, shell.
   - `scenario-implementer`: acts, missions, company apps, Manual and scenario tests.
   - The UI (desktop, Map, Browser) is implemented by Claude directly: it depends heavily on visual context.
3. **Verify.**
   - `typecheck`, `lint` and `test` green. A block is never closed with red or skipped tests.
   - Scenario tests for the block's missions.
   - **Real test in the browser** (preview) of what the block makes visible.
   - If the block touches Docker behaviors: compare against the reference stack (`reference/`) or with the `technical-verifier`.
4. **Review.** Review of the diff (`/code-review`, or a self-review with the same criteria): bugs, layer boundaries and simplifications that teach something false.
5. **Close.**
   - Record in `docs/plan/log.md`: block, what was done, technical decisions with their why, deviations from the plan and pending items.
   - **Commit** on the block branch, with a descriptive message in English.
   - **At milestones:** real playtest with the 3 profiles (recorded in `chapters/docker/iterations.md`), summary to Uri, joint test and, with his approval, the way to production (below).

## Branches and commits

- One branch per block: `block/b2-simulator-read`.
- The remote is `origin` (GitHub).

## From a branch to production

Every change follows this path, whatever its size:

```
work branch ──→ uat                 Uri tries it
     └────────→ rfp ──→ main        with his OK; main publishes the site
```

1. **Work branch**, created from `main`, one per change. Push it to `origin`.
2. **`uat`** (tests): merge the work branch into it and tell Uri what to try. It has its own address on Vercel.
3. **`rfp`** (ready for production): once Uri approves what he tried, merge **the same work branch** into it, by pull request with the CI green. It only holds approved changes.
4. **`main`**: a pull request from `rfp`, with Uri's approval. Then bring `main` back into `rfp`.

**`uat` is never merged into `rfp`, `main` or a work branch.** It is a place for tests: it may hold broken, unfinished or discarded code. For the same reason:

- A fix found in `uat` is made in the work branch and merged into `uat` again, never committed only there.
- A conflict that only exists between two changes in `uat` is solved in that merge, and again when both reach `rfp`.
- `uat` can be thrown away and created again from `main` at any time.

## Definition of done (every block)

- [ ] Meets the plan's "done when"
- [ ] `typecheck`, `lint` and `test` green; CI green if pushed
- [ ] What is visible was tested in the browser
- [ ] No simulated output or behavior contradicts real Docker; simplifications are recorded
- [ ] Log updated
- [ ] No real data (names, servers, companies)
