# Teaching principles

> The rules **every** chapter follows. The rubric in the [iteration workflow](../process/iteration-workflow.md) checks them.

## How we teach

1. **First the need, then the tool.** Never "learn `docker logs`". The mission raises a problem and the command, pattern or technique shows up as the solution.
2. **One or two new concepts per mission.** The following missions reuse them.
3. **No concept is used before it is introduced,** not in a goal and not in a hint.
4. **Always the why.** Every concept has its Manual entry explaining what happens underneath, not just what it does.
5. **Every concept can be seen.** Every important concept has its representation on the Map (type A) or in the architecture diagram (type B).
6. **Active recall.** Every act ends with an unguided challenge that forces the user to remember what they learned.

## How it plays

7. **Validate the outcome, not the path.** Validations are conditions on the state (or the user's answers), never on the exact text of a command. Valid alternative paths are accepted.
8. **Traps are not forced.** A teaching trap is an intuitive path that fails. If the user falls in, they learn from the mistake; if they avoid it, they still get the explanation of why the other path fails.
9. **Dangerous paths get narrative feedback.** A character warns before a destructive action, as a teammate would.
10. **No dead ends.** Help is tiered (conceptual hint → command hint → explained solution) and the act can always be restarted.
11. **Variety.** Answer, repair, verify and intervene missions are mixed. Not everything is a quiz.
12. **Answers with options.** When the user has to answer, they choose among options. Distractors are chosen to teach: they are the common mistakes. A distractor that comes from data (a number in a listing, a tag in `docker images`) is offered only once the user has seen that data; misconceptions are always offered. Options are never a hint of where else to look (Uri, 2026-12-07). **One question at a time:** a character's opening line states the task; the question to answer is asked once, when it can be answered. An opening never asks a question that is not the one the user answers.

## How we tell it

13. **Linear, motivated story.** Every mission comes from something in the story (a ticket, a request, an event), not from "now let's look at X".
14. **Incidents emerge from the state.** What happens is a consequence of what exists and what the user did, not fixed text (type A). In type B, the code really runs.
15. **Characters with a consistent voice.** The mentor can be wrong, but never deceives.
16. **Everything is fictional.** No real companies, people or data. Real experience inspires the incidents, but is not transcribed.
17. **It ends in a bounded playground** for free exploration.
18. **There is internal documentation, as in a real job.** Every chapter has an onboarding Wiki: short, in the company's voice, separate from the teaching Manual. It also teaches how to use documentation with judgment: it guides you, but the system is the source of truth.

## What we teach

19. **What is really used.** The content comes from research on real day-to-day usage, not from a documentation index.
20. **Technical honesty.** Commands, outputs, errors and behaviors match the real tool. If the simulator simplifies something, the Manual says so.
