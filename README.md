# Primer Día — Learn by doing in (simulated) production

**[Play it → first-day-one.vercel.app](https://first-day-one.vercel.app/)** · in Spanish, on a computer (it does not run on phones)

A website to learn technologies and software design by **solving real situations** in a simulated environment. Each course is a first day at a fictional company: you get a laptop, your team writes to you, and you learn as problems show up. Everything runs in the browser, with nothing to install and nothing real to break.

![Terminal connected to the simulated server, next to the team chat](docs/images/terminal-and-chat.png)

## Courses

| Course                 | Company             | Status   | Design                                 |
| ---------------------- | ------------------- | -------- | -------------------------------------- |
| Docker                 | Lumen, online store | Playable | [`chapters/docker/`](chapters/docker/) |
| Kubernetes             | Lumen, online store | Planned  |                                        |
| SOLID                  | Lumen, online store | Building | [`chapters/solid/`](chapters/solid/)   |
| Hexagonal architecture | To be decided       | Planned  |                                        |

Each course is playable on its own: a linear story split into acts, with missions that build on each other.

## What a course has

- **A simulated work environment:** a desktop with the tools of the job, a team that writes to you, and a guide with the missions and a manual.
- **Simulated tools that behave like the real ones.** They may simplify, but never teach something false: their answers are checked against [output captured from the real tools](reference/).
- **A visualization** of what happens inside, which changes with what you do.
- **Consequences:** mistakes that can be undone run, and you deal with what they cause.

![Live map of the simulated system](docs/images/system-map.png)

## How it is built

React, TypeScript and Vite, with xterm.js for the terminal and React Flow for the map. There is no backend.

The code is split into layers with lint-enforced boundaries, so a new course can reuse what exists:

| Folder                                       | What it holds                                   |
| -------------------------------------------- | ----------------------------------------------- |
| [`src/simulators/`](src/simulators/)         | The simulated tools, independent of any company |
| [`src/engine/`](src/engine/)                 | Missions, hints, questions and progress         |
| [`src/chapters/`](src/chapters/)             | The content of each course                      |
| [`src/companies/`](src/companies/)           | The fictional companies, reused across courses  |
| [`src/desktop/`](src/desktop/)               | The desktop and its apps                        |
| [`src/visualizations/`](src/visualizations/) | The visual maps                                 |

Automated tests cover the simulators, the engine and the missions of each course. CI runs them with the type check, the lint, the build and an end-to-end smoke test in Chromium.

### Working with AI agents

The project is developed with Claude Code. Specialized agents research each topic, write the script, review it for teaching quality and technical accuracy, and implement it. I set the product direction and the principles, playtest the acts, and approve each iteration. The process is documented in [`docs/process/`](docs/process/), and each course keeps its decisions in its own `iterations.md`.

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
- [`chapters/`](chapters/): research, script and iterations of each course

The website is in Spanish; the code and docs are in English.

## Contributing

Ideas, bug reports and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE): use it, change it and share it, keeping the copyright notice.
