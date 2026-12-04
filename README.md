# Primer Día — Learn by doing in (simulated) production

A website to learn technologies and software design by **solving real situations** in a simulated environment: a production server running Docker, a Kubernetes cluster or a backend that needs refactoring. Each course is a first day at a fictional company: you start working there and learn as problems show up. The first company is **Lumen**, an online store.

The website is in Spanish; the code and docs are in English.

> 🚧 In design. The first chapter is **Docker**.

## Chapters

| Chapter                        | Status                                     |
| ------------------------------ | ------------------------------------------ |
| Docker — "Primer día en Lumen" | Script v0.3 (Acts 1 to 3) · B0 and B1 done |

## How it is organized

- [`docs/vision.md`](docs/vision.md): what the project is and why
- [`docs/content/`](docs/content/): teaching principles and chapter template
- [`docs/process/`](docs/process/): how chapters are designed and iterated, and how code is built
- [`chapters/`](chapters/): the design of each chapter
- [`src/`](src/): the app (React + TypeScript + Vite)

## Running it

```bash
npm ci
npm run dev
npm test
```
