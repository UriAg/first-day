# Analytics

> What the site counts, how to read it and how a new course gets it.

Vercel Web Analytics, on its free plan, which has no custom events. So each step is sent as a **visit to a page that does not exist**. The site itself is `/`. It is anonymous, with no cookies, and only runs in a Vercel build.

## What is sent

`<course>` is the course's slug, `<act>` is the act's id (`prologue`, `act1`…) and `<mission>` is the mission's id in lower case.

| Page                                         | When                                                                                     |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `/<course>/<act>/start`                      | An act starts                                                                            |
| `/<course>/<act>/jump`                       | It was started from the catalog, without playing the previous ones                       |
| `/<course>/<act>/<mission>/done`             | A mission or challenge closes                                                            |
| `/<course>/<act>/<mission>/hint1`…           | A hint is shown, by level                                                                |
| `/<course>/<act>/<mission>/wrong/<question>` | A wrong answer in the chat                                                               |
| `/<course>/<act>/done`                       | An act closes                                                                            |
| `/<course>/<act>/minutes/<range>`            | With it, the minutes played: `0-to-10`, `10-to-20`, `20-to-30`, `30-to-45`, `45-or-more` |
| `/<course>/<act>/restart`                    | "Reiniciar el acto"                                                                      |
| `/<course>/done`                             | The whole course closes                                                                  |
| `/<course>/resume`                           | Someone comes back to a course they had started                                          |
| `/<course>/playground`                       | The Playground is opened                                                                 |
| `/<course>/server-lost`                      | The saved server was missing                                                             |
| `/docker/unsupported/<command>`              | A real command the simulator does not have                                               |
| `/screen/phone`, `/screen/narrow`            | The site was opened where it cannot be played                                            |
| `/failure/<kind>`                            | An error of the page, once per kind and visit                                            |

**Never sent:** what someone writes (code, whole commands, option values), an error's message, or anything that identifies a person. A command goes with its known words and the names of its options.

## How to read it

In Vercel, Analytics → Pages, with the environment set to **Production** (`uat` counts apart, as Preview).

- **Where people leave:** compare the visitors of each `start` and `done`, in order. Not the page views: one person can repeat an act.
- **Which mission is hard:** visitors of `hint3` or `wrong` against those of `done`.
- **Whether the length is right:** the `minutes` ranges against the 25-minute limit. A pause of more than two minutes counts as two.
- Vercel tells people apart only within a day: someone who plays on two days counts twice.
- Developers often block analytics, so the totals come out low. Compare missions with each other rather than trusting a total.
- The free plan shows one month and includes 50,000 events a month. A whole Docker course sends about a hundred.

## A new course

It has everything but the unsupported commands with nothing to add: `useMissions` measures its engine's state. A course with a terminal also calls `measureUnsupported`.

Only `src/desktop/metrics/send.ts` knows the service. To change it, change that file and `src/main.tsx`.
