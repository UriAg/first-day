# Project vision

## The problem

Studying a technology or a way of designing software is hard when you cannot apply it to a real situation. You read the theory, but you do not learn it until one of these two things happens:

1. **You use it in production.** Without a job you cannot; and with a job, if the system does not need it, you cannot either.
2. **You see how someone else used it** in a real system, so you can replicate it.

## The proposal

A website with **simulated production scenarios**, where you learn a technology or a concept **by using it to solve real situations**, with a guided explanation of the why and a visualization of what happens inside.

It is like a flight simulator for developers: a mistake breaks nothing real, but it feels real.

## Product principles

1. **Teaching first.** When choosing between something flashy and something that teaches better, the latter wins. Being portfolio-worthy is a consequence, not the goal.
2. **Real context, not isolated exercises.** Each chapter is a linear story at a company, with goals that build on each other and end in a free playground.
3. **Visual.** Every important concept can be seen: what changed, what connects to what, what broke.
4. **Always the why.** Knowing which command to use is not enough; you have to understand what happens underneath.
5. **Technically honest.** The simulation may simplify, but never teach something false.

The principles applied to the design of each chapter are in [content/teaching-principles.md](content/teaching-principles.md).

## Chapter types

| Type                   | Examples                                | Environment                                    | Visuals                                                           |
| ---------------------- | --------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| **A. Tools**           | Docker, Kubernetes, Git, Linux          | Simulated OS with terminal, browser and chat   | Live map of the system that changes with every command            |
| **B. Software design** | SOLID, hexagonal architecture, patterns | Code explorer, editor and in-browser execution | Architecture map, impact of a change and side-by-side comparisons |

The core mechanic of type B is the **"requirement change"**: the same system is implemented in two ways, a new requirement arrives, and you see what has to change in each one.

## Courses and companies

The website will teach many technologies, architectures and practices, and not all of them fit the story of a single company. So the content is organized in three pieces:

- **Course** (a _chapter_ in the repo): a first day at work that is playable on its own. It has its story, its missions and its initial state, and does not depend on having done another course.
- **Company:** a fictional company reused across courses. It has its business, its stack, its characters, its Wiki, its internal sites and the notebook it gives the user. **Lumen**, an online store, is the first one.
- **Simulator:** the simulated tool (shell, Docker…). It belongs to no company: the same simulator works in any of them.

Each course declares which company it happens at, the user's role, and at which point of that company's story it takes place:

- **If the technology fits an existing company,** the course stays there. Continuity is a nod to whoever did another course, never a requirement.
- **If it does not fit,** a new company is created, with a business where that problem is credible. A company is not bent to make a technology fit.
- **The role can change** from course to course: backend, operations, data…

Current and candidate courses:

| Course                                           | Company       | Moment                                                                                                              |
| ------------------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Docker**                                       | Lumen         | First day, operating the production server                                                                          |
| **Kubernetes** _(candidate)_                     | Lumen         | Lumen grew and one server is no longer enough                                                                       |
| **Hexagonal architecture / SOLID** _(candidate)_ | To be defined | A backend that became hard to change. It may happen at Lumen or at a new company: decided when designing the course |

**Where you choose:** entering the website you see the **Primer Día catalog**, outside the story: courses grouped by topic, each with its company and role. Picking one turns on that company's notebook. "Cerrar sesión" goes back to the catalog.

Decided by Uri on 2026-12-03.

## Name and language

- **The website is called Primer Día.** Each course is your first day at a company.
- **The companies are fictional** and have their own names, so they are not confused with the website. Lumen is the first one.
- **The website is in Spanish with Rioplatense voseo** (UI, chat, Manual, wiki). **The repo is in English:** code, docs, branches and commits.

Decided by Uri on 2026-12-03.

## Current scope

- **MVP:** the Docker chapter, Acts 1 to 3.
- **No backend:** everything runs in the browser and progress is stored in `localStorage`. The site is published as static files.
- **Out of scope for now:** user accounts, external contributions (`CONTRIBUTING.md`) and internationalization.
