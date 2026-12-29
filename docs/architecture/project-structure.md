# Project structure

> This is the high-level structure. The technical detail (data model, contracts between layers) is in the [technical design](technical-design.md).

## Repository

```
/
├── AGENTS.md                     Instructions for any AI agent
├── CLAUDE.md                     Instructions for Claude Code in this repo
├── README.md
├── .claude/
│   ├── agents/                   Specialized agents (see "Agents")
│   └── skills/
│       ├── iterate-chapter/      Coordinates the design of a chapter
│       └── implement-block/      Coordinates the implementation of a plan block
├── docs/
│   ├── vision.md                 What the project is and why
│   ├── process/                  Iteration (design) and development (code) workflows
│   ├── content/                  Teaching principles and chapter template
│   ├── architecture/             Structure, technical design and simplifications
│   └── plan/                     Development plan and log (log.md)
├── chapters/                     Design of each chapter (documents, not code)
│   └── docker/
│       ├── research.md
│       ├── script.md             The script: source of truth for the content
│       ├── lumen-wiki.md
│       ├── iterations.md
│       └── private/              Personal context, outside git (.gitignore)
└── src/                          The app
    ├── catalog/                  Primer Día course catalog (UI, outside the story)
    ├── companies/                Reusable fictional companies: Lumen, …
    ├── desktop/                  The simulated "OS" (UI): desktop, windows, apps, and each course's desktop
    ├── engine/                   Generic mission engine
    ├── simulators/
    │   ├── shell/                Generic shell: tokenizer, virtual filesystem and builtins
    │   ├── docker/               Docker state model and commands
    │   └── typescript/           A TypeScript project: files, real compiler, isolated runner
    ├── visualizations/           Map and diagrams
    └── chapters/
        ├── catalog.ts            Course catalog, with the wording of each course outside the story
        └── docker/               The script translated into data for the engine
```

**Key separation:** `chapters/` holds **the design** (what is discussed and iterated) and `src/chapters/` holds **the executable content** (what runs). The script is the source of truth, and the data is derived from it.

## App layers

```
 ┌───────────────────────────────────────────────┐
 │ desktop      Linux desktop: windows,          │  React (UI)
 │              Terminal, Chat, Browser, …       │
 └──────────────┬────────────────────────────────┘
                │ events / state
 ┌──────────────▼──────────────┐  ┌──────────────┐
 │ engine                       │◄─┤ chapters     │  data (TS)
 │ acts, missions, validation,  │  │ (content)    │
 │ hints, progress              │  └──────────────┘
 └──────────────┬──────────────┘
                │ queries the state
 ┌──────────────▼──────────────┐
 │ simulators/<tool>            │  pure TS, no UI
 │ state + commands + outputs   │
 └─────────────────────────────┘
```

Dependency rules:

- **`simulators/`** is pure TypeScript: it knows nothing about the UI or the engine. It receives a command and a state, and returns a new state and an output. It can be fully tested without a browser.
- **`engine/`** does not know what Docker is. It evaluates conditions on a simulator's state and manages missions, hints and progress.
- **`companies/`** is data about each fictional company (name, notebook, characters, sites). It knows nothing about chapters, the engine, the simulators or the UI, so it can be reused across courses.
- **`chapters/`** is data: acts, missions, messages, validations and initial states. Adding a chapter should not require touching the engine.
- **`desktop/`** and **`visualizations/`** only present and dispatch actions.

## Stack (confirmed; details in the [technical design](technical-design.md))

| Need                 | Choice                    | Why                                                                  |
| -------------------- | ------------------------- | -------------------------------------------------------------------- |
| UI                   | React + TypeScript + Vite | Mature ecosystem and typing for a complex domain                     |
| Terminal             | xterm.js                  | It is the standard (VS Code uses it)                                 |
| Map                  | React Flow or custom SVG  | Interactive, animatable diagrams                                     |
| Code editor (type B) | Monaco                    | Same editor as VS Code                                               |
| Tests                | Vitest                    | Fast, native to Vite; the simulator and engine are tested without UI |
| Progress             | `localStorage`            | No backend needed                                                    |
| Hosting              | Vercel or Netlify         | Static site, deploy on every push                                    |

## Agents

They live in `.claude/agents/` and follow the [iteration workflow](../process/iteration-workflow.md):

| Agent                  | Role                                                                                                  | Writes                        |
| ---------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------- |
| `topic-researcher`     | Researches what is really used day to day in a technology or concept                                  | `chapters/<slug>/research.md` |
| `scriptwriter`         | Designs and adjusts the script following the template and the principles                              | `chapters/<slug>/script.md`   |
| `teaching-reviewer`    | Applies the rubric (teaching, narrative, playability, scope) and the playtest with three profiles     | Only returns findings         |
| `technical-verifier`   | Checks realism and feasibility: commands, outputs and behaviors against the official documentation    | Only returns findings         |
| `simulator-engineer`   | Implements Docker commands and rules, the shell and the virtual filesystem, faithfully and with tests | `src/simulators/`             |
| `scenario-implementer` | Translates the script into executable content and writes the scenario tests                           | `src/chapters/<slug>/`        |
| `blind-playtester`     | Plays an act in the browser without having read the course                                            | Only returns findings         |

Three skills coordinate them:

- **`create-course`** (a whole course): the [recipe](../process/new-course.md), stage by stage, stopping at Uri's gates.
- **`iterate-chapter`** (design): research → script → review and verification in parallel → adjust → log → summary for Uri.
- **`implement-block`** (code): prepare → implement → verify → review → log → commit. See the [development workflow](../process/development-workflow.md).

The technical detail is in the [technical design](technical-design.md) and the order of work, in the [development plan](../plan/development-plan.md).
