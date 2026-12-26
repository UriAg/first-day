# Primer Día — Learn by doing in (simulated) production

**[Play it → first-day-one.vercel.app](https://first-day-one.vercel.app/)** · in Spanish, on a computer (it does not run on phones)

A website to learn technologies and software design by **solving real situations** in a simulated environment. Each course is a first day at a fictional company: you get a laptop, your team writes to you, and you learn as problems show up. Everything runs in the browser, with nothing to install and nothing real to break.

![Terminal connected to the simulated server, next to the team chat](docs/images/terminal-and-chat.png)

## Courses

| Course                           | Company             | Status           |
| -------------------------------- | ------------------- | ---------------- |
| Docker                           | Lumen, online store | Playable, 9 acts |
| Kubernetes                       | Lumen, online store | Planned          |
| Hexagonal architecture and SOLID | To be decided       | Planned          |

The Docker course goes from reading what runs on a production server to deploying a new version, recovering lost data, fixing networks, freeing a full disk and sizing memory limits. It ends in a free playground.

## What is inside

- **A simulated Linux desktop:** terminal, browser, team chat and a guide with the missions and a manual.
- **A Docker and Compose simulator** in TypeScript: containers, images, networks, volumes, logs and memory limits. Its answers are checked against [output captured from real Docker](reference/).
- **A live map** of the system that changes with every command.
- **Consequences:** mistakes that can be undone run, and you deal with what they cause.

![Live map of the server: images, containers, network and volumes](docs/images/system-map.png)

## How it is built

React, TypeScript and Vite, with xterm.js for the terminal and React Flow for the map. There is no backend.

The code is split into layers with lint-enforced boundaries, so a new course can reuse what exists:

| Folder                                       | What it holds                                   |
| -------------------------------------------- | ----------------------------------------------- |
| [`src/simulators/`](src/simulators/)         | The simulated tools: shell, SSH, Git and Docker |
| [`src/engine/`](src/engine/)                 | Missions, hints, questions and progress         |
| [`src/chapters/`](src/chapters/)             | The content of each course                      |
| [`src/companies/`](src/companies/)           | The fictional companies, reused across courses  |
| [`src/desktop/`](src/desktop/)               | The desktop and its apps                        |
| [`src/visualizations/`](src/visualizations/) | The system map                                  |

More than 2,000 automated tests cover the simulator, the engine and every act. CI runs them with the type check, the lint, the build and an end-to-end smoke test in Chromium.

### Working with AI agents

The project is developed with Claude Code. Specialized agents research each topic, write the script, review it for teaching quality and technical accuracy, and implement it. I set the product direction and the principles, playtest the acts, and approve each iteration. The process is documented in [`docs/process/`](docs/process/) and the decisions in [`chapters/docker/iterations.md`](chapters/docker/iterations.md).

## Running it

Needs Node 22.12 or later.

```bash
npm ci
npm run dev
npm test
```

The end-to-end test needs Chromium once (`npx playwright install chromium`), then `npm run e2e`.

## Documentation

- [`docs/vision.md`](docs/vision.md): what the project is and why
- [`docs/content/`](docs/content/): teaching principles and chapter template
- [`docs/architecture/`](docs/architecture/): technical design and [what the simulator simplifies](docs/architecture/simplifications.md)
- [`chapters/docker/`](chapters/docker/): research, script and iterations of the Docker course

The website is in Spanish; the code and docs are in English.
