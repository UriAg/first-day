# How a course is made

> The recipe for every new course, from the idea to the catalog. It is the same for the maintainer, for a contributor working by hand and for any AI agent.
> The person brings the idea and the judgment. Everything else is defined here.

## Who does what

| Who                 | What they bring                                                                                                 |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| **The author**      | The idea and why it is worth a course. They play every act they send. By hand or with an AI, they answer for it |
| **The AI, if used** | Research, outline, captures, script, code, tests and playtests, following this recipe                           |
| **Uri**             | Approves at the three gates below, by merging the pull request. Nobody else can pass a gate, and no agent does  |

## The stages

| #   | Stage               | You deliver                                                            | It is done when                                                                                     |
| --- | ------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 1   | **Proposal**        | An issue with the course proposal form                                 | Uri accepts the issue                                                                               |
| 2   | **Research**        | `chapters/<slug>/research.md`                                          | Every production problem has a source, and the tool's version is chosen                             |
| 3   | **Outline**         | `chapters/<slug>/outline.md` and `course.json`                         | 🚦 **Gate 1:** Uri merges the outline. No script or code before this                                |
| 4   | **Captures, Act 1** | `reference/<slug>/`: a script that runs the real tool, and its outputs | Every command the act needs, errors included, has a real output                                     |
| 5   | **Script, Act 1**   | `chapters/<slug>/script.md`                                            | The [rubric](iteration-workflow.md) has no ❌, after both reviews (teaching and technical)          |
| 6   | **Build, Act 1**    | The simulator in `src/simulators/`, the act in `src/chapters/<slug>/`  | CI is green, and the simulator's answers are tested against the captures                            |
| 7   | **Blind playtest**  | The findings, in `chapters/<slug>/iterations.md`                       | Someone who has not read the script finishes the act in the browser, and what blocked them is fixed |
|     |                     |                                                                        | 🚦 **Gate 2:** Uri plays Act 1. The rest is not built before this                                   |
| 8   | **The other acts**  | Stages 4 to 7 again, one act at a time                                 | Each act passes its own stage 7                                                                     |
| 9   | **Publish**         | `available` in the catalog                                             | A person who does not know the tool played it, and 🚦 **Gate 3:** Uri merges                        |

**One pull request per stage or per act.** A whole course in one pull request cannot be reviewed, so it is sent back.

If a stage does not pass after **3 rounds** of fixing, stop and ask in the issue. Do not lower the bar to move on.

## `course.json`

Each course has `chapters/<slug>/course.json`. It says where the course is, so a person or an agent can pick it up:

- `stage`: the stage in progress. `outline` (1 to 3), `first-act` (4 to 7), `acts` (8) or `published` (9). It changes in the pull request that passes the gate.
- `proposal`: the issue's link.
- `tool`: its name and the exact versions the course copies.
- `assumes`: what the player must already know. Keep it as short as you can.
- `outsideCommands`: commands of other tools that no hint or goal may ask for.
- `reference`: the folder with the real outputs.
- `exceptions`: rules this course breaks on purpose, each with its why. Uri accepts them by merging.

## What CI checks

`npm test` runs `src/test/course-rules.test.ts` on every course:

- The files of its stage exist, there is no code before gate 1, and the catalog only offers published courses.
- Every act has a closing challenge, a preview and a length of up to 25 minutes. After the first, also a recap and what it assumes.
- Missions have three levels of hints, and a way to complete them.
- Messages have up to 45 words, and up to three go in a row.
- No fixed hint or goal asks for a command in `outsideCommands`.

It reads fixed texts, not the ones a function builds. And it cannot tell whether the course is fun, clear or true: that is what the reviews, the playtests and the gates are for.

## Working with an AI

- **Claude Code:** the `create-course` skill runs the whole recipe and stops at each gate. `/create-course <technology>` starts a course and `/create-course <slug>` continues one.
- **Any other agent:** point it to [`AGENTS.md`](../../AGENTS.md), which leads here. The prompts in `.claude/agents/` are plain text: use them for each role.

Two rules for agents:

- **Whoever writes does not review.** The reviewers and the blind playtester start from a clean context.
- **Run the real tool only in something disposable** (a container or a virtual machine), never against real servers or accounts.

## Known limits

Docker is the only course so far. A course brings its own desktop, with its apps and its world, and shares the rest ([technical design](../architecture/technical-design.md), "A course's desktop"). Two texts still speak of a server: the button that resets the Playground, and the boxes of the map in `src/visualizations/`. The first course that uses either has to make them its own.
An unpublished course is `preview` in the catalog: it opens locally, in CI and on its branch's Vercel preview, never in production.
