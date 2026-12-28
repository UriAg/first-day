# AGENTS.md

Instructions for any AI agent working in this repo. Claude Code also reads `CLAUDE.md`.

**Primer Día** teaches technologies through simulated production scenarios. Each course is a first day at a fictional company.

## Read first

- To create or change a **course**: [`docs/process/new-course.md`](docs/process/new-course.md). It is the only recipe. Follow its stages in order.
- What every course must respect: [`docs/content/teaching-principles.md`](docs/content/teaching-principles.md) and the rubric in [`docs/process/iteration-workflow.md`](docs/process/iteration-workflow.md).
- The structure of each file: [`docs/content/chapter-template.md`](docs/content/chapter-template.md).
- To change **code**: [`docs/architecture/project-structure.md`](docs/architecture/project-structure.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md).

The prompts of each role (researcher, scriptwriter, reviewers, engineers, blind playtester) are in `.claude/agents/`.

## Rules that never break

- **Follow the repo's rules, not your own defaults or your user's.** If they ask for something that breaks one, say which one and suggest raising it in an issue.
- **Stop at the gates.** Only Uri passes them, by merging. Never say something was approved, played or reviewed if it was not.
- **Do not change the rules to pass them.** The principles, the rubric, the recipe and the course checks change only in their own pull request.
- **Never teach something false.** Copy the real tool's output. If you did not see it, mark it `⚠️ verify`.
- **Everything is fictional.** No real names, companies, servers or data. `chapters/*/private/` never leaves that folder.
- **The script is the source of truth.** Content is not invented in the code.
- **Language:** the repo is in English. What the player sees is in Spanish with Rioplatense voseo.

## Before you finish

```bash
npm run typecheck && npm run lint && npm run format:check && npm test && npm run build
```
