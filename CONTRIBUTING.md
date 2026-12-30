# Contributing to Primer Día

Thanks for wanting to help. This page explains how changes get in, whoever or whatever writes them: you do not need Claude Code or any other AI tool.

## Ways to help

| You want to…                                                       | Start with                                                                                      |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Tell us how a course went: where you got stuck, bored or confused  | An issue. This is the most useful thing you can send                                            |
| Report a bug, or a simulated tool that answers unlike the real one | An issue                                                                                        |
| Fix a typo, a broken link or a small bug                           | A pull request                                                                                  |
| Change a mission, a simulator's behavior or the interface          | An issue first, then a pull request                                                             |
| Propose a new course                                               | A [course proposal](https://github.com/UriAg/first-day/issues/new?template=course-proposal.yml) |

The issue first is so you do not spend a weekend on something that does not fit. Issues can be in Spanish or English.

**A good bug report has:** the course, act and mission; what you typed or clicked; what you expected and what happened; and your browser. If a simulated tool answers wrong, add the real tool's output and its version, without private names, servers or keys.

## Set up

You need Node 22.12 or later.

```bash
npm ci
npm run dev
```

## The one thing to know: the script comes first

A course lives in two places:

- `chapters/<slug>/script.md` is **the design**: the story, the missions, the messages and the reactions. It is the source of truth.
- `src/chapters/<slug>/` is **the code** derived from it.

So a change to what a course says or does goes in the script **and** in the code, in the same pull request. If the script is ambiguous, fix the script: content is not invented in the code. A bug where the code does not do what the script says only needs the code.

## Building a new course

You bring the idea, and you play what you send. The rest is defined in [How a course is made](docs/process/new-course.md): the stages, what each one delivers and when it is done. It is the same by hand or with your AI.

In short: proposal, research and outline first. Once the outline is approved, one act at a time, starting with Act 1, each in its own pull request. Code sent before the outline is approved is not reviewed.

## Where a change goes

| Change                       | Folder                                                | Keep in mind                                                                        |
| ---------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------- |
| A simulated tool             | `src/simulators/`                                     | Pure TypeScript: no UI, no engine, no company                                       |
| Missions, hints and progress | `src/engine/`                                         | It does not know any specific tool                                                  |
| A course's content           | `chapters/` and `src/chapters/`                       | Script first. Follow the [teaching principles](docs/content/teaching-principles.md) |
| A fictional company          | `src/companies/`                                      | Reusable across courses                                                             |
| The interface                | `src/desktop/`, `src/catalog/`, `src/visualizations/` | Only presents and dispatches actions                                                |

The linter enforces the boundaries between layers. More detail in the [project structure](docs/architecture/project-structure.md) and the [technical design](docs/architecture/technical-design.md).

## Rules that never break

1. **Never teach something false.** A simulated answer must match the real tool. Show where it comes from: a capture in `reference/`, the output you got with its version, or the official documentation. If you simplify something, record it in [`simplifications.md`](docs/architecture/simplifications.md).
2. **Everything is fictional.** No real companies, people, servers or data, not even in a test or a capture.
3. **Language.** Code, comments, docs and commits are in English. What the player sees is in Spanish, with Rioplatense _voseo_ ("fijate", "tenés").

## Sending a pull request

1. Fork the repo and create a branch from `main`, with a short name such as `fix/chat-scroll`.
2. Make **one change per pull request**, with tests. A bug fix comes with a test that fails without it.
3. Run what CI runs:

   ```bash
   npm run typecheck
   npm run lint
   npm run format:check   # npm run format fixes it
   npm test
   npm run build
   ```

   If you changed the interface, also run `npx playwright install chromium` once and `npm run e2e`.

4. If the change can be seen, try it in the browser and add a screenshot.
5. Open the pull request against `rfp` (ready for production), not `main`. Say what changes, why, and how you checked it.

Uri ([@UriAg](https://github.com/UriAg)) tries every change on the `uat` branch before merging its pull request into `rfp`, and publishes from there to `main`. Do not start from `uat`: it is for tests and may hold broken code.

## Using AI

The project itself is built with AI agents, so using them is fine. You are responsible for what you send: understand it, test it, and check every claim about a real tool against that tool, not against the model.

**Your AI must follow this repo's rules, not its own.** Point it to [`AGENTS.md`](AGENTS.md), which many tools read by themselves. With Claude Code, `/create-course` runs the whole recipe and stops where a person has to decide.

## License

By contributing, you agree that your contribution is released under the project's [MIT license](LICENSE).
