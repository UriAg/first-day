# CLAUDE.md

**Primer Día**: a teaching website about technologies and software design through **simulated production scenarios**. Each course is a first day at a reusable **fictional company**; the first one is **Lumen**, an online store. See `docs/vision.md` ("Courses and companies").

## Where things are

- `docs/vision.md`: purpose, chapter types and scope
- `docs/content/teaching-principles.md`: rules every chapter follows
- `docs/content/chapter-template.md`: required structure for research and script
- `docs/process/new-course.md`: **the recipe for a course**, from the idea to the catalog, with Uri's three gates
- `docs/process/iteration-workflow.md`: design cycle, rubric, playtest and log
- `docs/architecture/project-structure.md`: repo structure and app layers
- `docs/architecture/technical-design.md`: contracts between simulator, engine, content and UI; testing
- `docs/plan/development-plan.md`: MVP blocks and milestones. `docs/plan/log.md`: what was done in each block
- `docs/process/development-workflow.md`: how a block is carried out
- `chapters/<slug>/`: design of each chapter (research, script, iterations)
- `src/`: the app. `src/companies/` holds the fictional companies and `src/chapters/catalog.ts`, the course catalog

## How we work

- **Courses:** to create or continue one, use the `create-course` skill, which follows the recipe and stops at each gate.
- **Chapters:** to iterate an existing one, use the `iterate-chapter` skill, which coordinates the `topic-researcher`, `scriptwriter`, `teaching-reviewer` and `technical-verifier` agents.
- **Code:** for each block of the plan, use the `implement-block` skill, which coordinates `simulator-engineer` and `scenario-implementer`. The script rules: ambiguities are resolved in the script, not in the code.
- **Roles:** Claude designs and iterates autonomously; Uri gives feedback and approves the close of each iteration. Decisions that need Uri are listed in the iteration workflow (section 1).
- **Commits:** commit each of Uri's requests as soon as it is verified, on the block branch. Do not push or merge a milestone into `main` without his approval.
- **Publishing:** every change goes from its own branch to `uat`, where Uri tries it; with his OK, that same branch goes to `rfp`, and `rfp` goes to `main`. **Never merge `uat` into `rfp`, `main` or a work branch.** See `docs/process/development-workflow.md` ("From a branch to production"). Decided by Uri on 2026-12-29.

## Rules that never break

- **Everything is fictional.** The repo is public. No real names, companies, servers, dates or data. `chapters/*/private/` is outside git, and its content is never copied outside that folder.
- **Technical honesty.** The simulator may simplify, but it must never teach something false.
- **The script is the source of truth** for content. The code in `src/chapters/` is derived from it.
- **Language:** everything in the repo is in English: code, identifiers, CSS classes, comments, tests, file and folder names, docs, branches (`block/<id>-<name>`) and commit messages. What the website's user sees (UI text, terminal messages, chat messages, the in-world wiki) is in Spanish with Rioplatense voseo. Decided by Uri on 2026-12-03.
