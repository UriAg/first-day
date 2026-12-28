# Chapter template

> Required structure of a chapter. Reference example: [Docker chapter](../../chapters/docker/script.md).

## Chapter files

```
chapters/<slug>/
├── course.json        Where the course is and its exceptions (see the recipe)
├── research.md        What is really used (see "Research")
├── outline.md         The plan Uri approves before the script (see "Outline")
├── script.md          The full design (see "Script")
├── <company>-wiki.md  The company's internal docs (see "Wiki"), e.g. lumen-wiki.md
├── iterations.md      Iteration log (format in the iteration workflow)
└── private/           Personal or work context: NOT committed
```

---

## Research (`research.md`)

1. **Sources and confidence level:** official documentation, reference books and real usage (surveys, forums, post-mortems). State what is consensus and what is doubtful.
2. **The progression the sources agree on,** and where our approach differs.
3. **Usage map by level:** daily core / frequent / occasional / out of scope. For each need: tools or commands, and concepts.
4. **Mental model:** the concepts that must be _understood_. They are the real teaching goal.
5. **Typical production problems:** symptom → cause → diagnosis → concept it teaches. The raw material for incidents.
6. **Implications for the simulator:** which entities to model and which actions to support.
7. **Questions to check** against real experience.
8. **Sources** with links.

---

## Outline (`outline.md`)

One or two pages, enough to decide whether the course is worth building. The [recipe](../process/new-course.md) explains when it is approved.

1. **The idea:** the real problem, what makes it original and who it is for.
2. **Where it happens:** company, role and moment.
3. **The acts:** for each one, the incident, what the user does with their hands and what they know after.
4. **What it assumes and what stays out,** with the other tools that appear and how the user avoids needing them.
5. **The simulator:** the tool's version, what has to be modeled, what exists already and what the captures need to run.
6. **Doubts** for Uri.

---

## Wiki (`<company>-wiki.md`)

The internal documentation you would find when joining the chapter's area. It is read in the Browser, inside the story, as a site of the company's intranet. Example: [Docker chapter wiki](../../chapters/docker/lumen-wiki.md).

- **Written in Spanish with voseo:** the user reads it inside the website. Only the design notes at the top are in English.
- **Short:** one onboarding page. What you need for your first week, not a treatise.
- **Typical content:** what the system is, how it is built (diagram), where it runs, conventions, golden rules, a basic runbook and what is still missing.
- **The company's voice, not the course's.** It does not explain the technology (that is the Manual's job); it explains _how things are done here_.
- **Realistic:** it may have outdated data or a TODO, **always used on purpose in the script** (for example, "the docs guide you, the system is the source of truth").
- **It does not solve missions:** it says what exists, not how to diagnose.
- At the top of the file, an HTML comment with the design notes: which gaps are intentional and in which mission they are used.

---

## Script (`script.md`)

The script is written in English. What the user sees (chat messages, Manual texts, UI labels, wiki) is quoted in Spanish with voseo, exactly as it will appear.

### 0. Premise

- **Course card** (mirrored in the catalog, `src/chapters/catalog.ts`):
  - `company`: which fictional company it happens at (see "Courses and companies" in the [vision](../vision.md)). If no existing one fits credibly, propose a new one.
  - `role`: the user's job.
  - `moment`: at which point of the company's story it happens ("first day", "six months later"…). The course is playable on its own: what happened before is told, never required.
  - `topic`: the catalog group (containers, architecture…).
- **Situation:** why the user is there and what they have to solve.
- **Learning order** the chapter follows, and why.
- **Structure:** prologue → acts → playground.
- **The system:** what exists at the start (type A: servers, services and files; type B: the code and its architecture).
- **Characters** and **apps** of the environment.
- **Playable prologue** (3 to 4 minutes): reading the onboarding Wiki, a tour of the interface and the Manual entry "¿Qué es X?".

### 1. Principles

A link to the [teaching principles](teaching-principles.md), plus any exception or note specific to the chapter.

### 2…N. Acts

Each act defines:

| Field                  | Description                                          |
| ---------------------- | ---------------------------------------------------- |
| `objective`            | What the user learns in this act                     |
| `knows_after`          | Concrete list of skills                              |
| `initial_state`        | Deterministic snapshot the act starts from           |
| `narrative_transition` | How the story justifies that state ("the next day…") |
| `missions`             | List of missions (card below)                        |
| `closing_challenge`    | Unguided challenge, with only a conceptual hint      |
| `unlocked_concepts`    | Manual entries that become available                 |
| `estimated_length`     | Between 15 and 25 minutes                            |

### Mission card

| Field               | Description                                                                            |
| ------------------- | -------------------------------------------------------------------------------------- |
| `id`                | `M<act>.<n>`                                                                           |
| `title`             | Short phrase, in the story's voice                                                     |
| `type`              | `answer` · `repair` · `verify` · `intervene` · `challenge`                             |
| `trigger`           | Message, ticket or event that raises the need                                          |
| `goal`              | What the user has to achieve, as an outcome                                            |
| `new_concepts`      | One or two at most                                                                     |
| `expected_path`     | The typical route                                                                      |
| `alternative_paths` | Other valid routes, and the dangerous ones with their feedback                         |
| `trap`              | _(optional)_ Intuitive path that fails. Must have an explanation for whoever avoids it |
| `validation`        | Condition on the **state** and/or an answer with options                               |
| `hints`             | Three levels: conceptual → action/command → explained solution                         |
| `map`               | What is revealed or animated in the visualization                                      |
| `manual`            | Manual entries that get unlocked (the why)                                             |

**Extra fields for type B (software design):**

| Field             | Description                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `base_code`       | Which part of the project is explored or changed                                                                              |
| `required_change` | The new requirement that triggers the mission                                                                                 |
| `comparison`      | The two implementations (for example, coupled vs hexagonal) and what is compared: files touched, dependencies, tests affected |
| `execution`       | What runs to see the result (tests, request, output)                                                                          |

### Future acts outline

Acts outside the current delivery, with the planned incidents.

### Field notes

Side tips that do not deserve a mission.

### Supported actions

- **Type A:** the exact list of commands, flags and implicit behaviors the simulator must support for this delivery.
- **Type B:** the editing and execution actions needed.
