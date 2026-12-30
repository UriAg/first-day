---
name: iterate-chapter
description: Runs a full design iteration of an existing chapter following the project workflow. Research if missing, script, teaching review and technical verification in parallel, adjustments, iteration log and a summary for Uri. Use it when asked to add acts, iterate a script or apply Uri's feedback to a chapter.
---

# Iterate a chapter

This is for one script. To create a course from zero or continue an unfinished one, use `create-course`.

Follow the cycle in `docs/process/iteration-workflow.md`. The agents are in `.claude/agents/`.

## 0. Prepare

- Identify the chapter `<slug>` (for example, `docker`) and what this iteration asks for: a new chapter, new acts or Uri's feedback.
- Read `chapters/<slug>/iterations.md` (if it exists): pending items and earlier decisions.
- If there is feedback from Uri, note it as input.

## 1. Inputs

- If `chapters/<slug>/research.md` does not exist, or the iteration needs topics it does not cover, launch **`topic-researcher`**.
- If `chapters/<slug>/private/` exists, tell the scriptwriter it can use it as inspiration. Remember the rule: none of its content leaves that folder.

## 2. Design

Launch **`scriptwriter`** with: the slug, what this iteration asks for, the pending items from the log and Uri's feedback.

## 3. Validation (in parallel)

Launch **`teaching-reviewer`** and **`technical-verifier`** in the same message, on the updated script.

## 4. Adjust

- If there are ❌, launch **`scriptwriter`** with the findings to fix them.
- If the changes are big (a new act, a restructure), repeat step 3 only on what was affected.
- If the changes are small, it is enough for you to check they were applied.
- At most 3 rounds. If ❌ remain, record them as questions for Uri.

## 5. Close

1. Add the iteration to `chapters/<slug>/iterations.md` with the format in section 5 of the workflow: version, inputs, decisions with their why, rubric (⚠️/❌), playtest, changes, pending items and questions.
2. Update the version in the script header.
3. Give Uri a **short summary**: what was decided, what changed, what is pending, and the questions (only the ones the workflow marks as "Uri decides").
4. Commit on the working branch; **do not push or merge into `rfp` or `main`** until Uri approves closing the iteration.
