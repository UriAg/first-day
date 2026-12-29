# SOLID: iteration log

## Iteration 1: research and outline (2026-12-29)

- **Inputs:** Uri asked for the course. Web research, and a throwaway prototype of the compiler and runner in the browser (research, 8.3.1).
- **Decisions:**
  - Lumen, in the API team, with a new character, Vera (Administration): SRP needs two business functions that ask for different things.
  - Order S, D, O, L and I, and a last act on undoing an abstraction. It is our inference: no source measures it.
  - Only behavior and types block progress. The next request lands on the player's own design.
  - Free editing, so the player also decides where the change goes.
- **Round 1:** the teaching and the technical reviews found 7 ❌ each. The main ones: Act 1 made an invoice recalculate an order already charged; the "not here" pull request was always Nico's and always wrong; several later requests did not hurt a bad design; Act 2's test proved less than it said; Act 4 was two acts in one. All corrected.
- **Round 2:** two new ❌. Act 3's pull request came after the challenge: moved before it. Act 2's planted version needed the player's own signature: replaced by the same test seen failing and then passing. Both corrected as each reviewer asked; there was no third review.
- **Pending for the script:**
  - Act 1: what the order view shows of the email's copy during the incident; the order stores what was charged and its discount.
  - Act 2: it is the longest act. If it passes 25 minutes, its pull request goes first.
  - Act 3: check price, label and email apart with the planted type; count "one edit against three" in the captures.
  - Act 4: the provider's "pending" and our `pending` share a name: say whose word each one is.
  - Act 5: a believable reason for Lucía's proposal, and a recap for who enters directly.
  - Which clock the panel shows (UTC or customers' time), and coupons by category, which the Docker course already has.
- **Questions for Uri:** the five at the end of the outline.

## Iteration 2: the whole course, before the gates (2026-12-29)

- **Uri's instruction:** iterate as much as possible, put it on the `uat` branch once it passes the agents' tests, and he plays it there when it is finished. So gates 1 and 2 are not passed: the building goes on without them, nothing reaches `main`, and he may still change the outline. The risk was told to him: what he corrects in Act 1 may mean redoing the others.
- **Doubts of the outline:** unanswered, so its recommendations are used.
- **Base code and captures** (`reference/solid/`): 138 solutions (134 at first), each with the verdict expected. What the code changed in the outline is in the script.
- **Round 1 of the script.** Reviewed by a teaching reviewer (7 ❌, 12 ⚠️) and by a technical check that ran the code (8 ❌, the compiler table and about 20 ⚠️).
  - **Places to get stuck:** a test with no date or with no time zone (M2.2), a price with `default: return 0` (M3.1, M3.2), a third answer with another name (M4.1), hints of M4.2 that did not compile, hints of M5.2 that did not name the data. Each has now its own reaction or hint. Four became cases in `reference/solid`, which now has 138; the time zone one is a test of the judge, because with the real Vitest it depends on the machine.
  - **False texts:** «Hiciste lo que pidieron» with something still wrong, the deleted tests that never looked at `in_review`, and a button blamed on the wrong provider. Rewritten.
  - **The team's shared test** (M4.2) is now registered only for a provider that can wait. Before, the one for cards passed without checking anything. So `base/act5` has 9 tests, not 10.
  - **M5.3** asks which version warns about a forgotten place. The answer is neither, and that is the point: one place against two.
  - **Predictions** come back when the comparison opens.
  - **Where the reviews met:** in M4.2 one asked for a test registered under a condition and the other for a `const` that keeps the check inside the closure. Both are in.
- **Not taken:** in M4.2 the technical wording (`if (!waiting) return;`), because the other form checks more. An unchanged save in Act 4's challenge stays silent. The two pull requests of Acts 2 and 3 keep their question: only the payoff and M5.3 changed.
- **Not timed yet:** every length is still an estimate. Act 2 goes first.

### Blind playtests of the whole course (2026-12-29)

Three agents that had not read the script: a novice in Acts 1 and 2, a novice in Acts 3 to 5, and a stubborn practitioner in the whole course. All finished with no hints. Their minutes are guesses, so the lengths are still not measured.

- **Broken:** the Project window lost its title bar in the pull request. The browser scrolled the window from the inside. Fixed at the root, with an e2e test that fails on the version they played.
- **False praise:** several closings and counts spoke of a design that the player had not made. Now every line reads the code or the results, and there is a neutral one when nothing can be told (section 1, rule 10). The counts line speaks only of files, and only in M1.3 and M5.2.
- **Weak passes with no cost:** the final challenge let the Sales panel go on with the old price (`sales-panel-agrees` is new), and copies of the 15 % were not named. M5.2 passed with the invoice's line on the packing slip (`slip-has-no-invoice-line`), and did not say which case wins when two meet (`footer-when-two-meet`). Whoever fakes the clock or the network for the whole program is told what was not done.
- **The code of one act does not follow to the next:** it was only said on the last screen. A strip says it when each act begins, and the catalog no longer promises it.
- **Answers given away:** the «Cuándo no» of DIP and OCP moved to the entries that open after each pull request, and M4.1's panel no longer lists the design before the first save.
- **142 cases** now, four of them new: `slip-too`, `gift-first`, `panel-left-out`, `copied-in-four-places`.
- **Not taken:** carrying the player's code across acts (each act's checks need a known start, and a weak design would make the next act harder for the wrong reason); blocking weak designs; a mark in «Pedidos» on Friday's wrong price in M2.3; practising ISP by hand; naming the order in «Esperábamos {x} y da {y}»; a shorter pull request in M5.3.

### Second round of blind plays

Two new players went through the whole course: a novice who asks for every hint, and an experienced developer who looks for shortcuts. Both finished, with no lost work.

- **What they found:** third hints that assume clean code and leave stuck whoever had tried something else; a test with a clock of its own that was refused with false sentences; «Pedidos» mixing a charge with documents of a fixed order; M5.2 accepting any text with the word «empresa»; praise for an interface that nobody separated; an empty results panel at the end of each act; old messages after restarting an act.
- **What changed:**
  - Hints name what to undo, and the last one offers to go back first.
  - Any test that names its moment counts as seen failing.
  - The emails and documents of an order come from what the code charged, on the day of the act.
  - M5.2 asks for Vera's words, with no count of files: whoever splits a function touches more.
  - The act card says «Lo que viste». The refund written in the button has its comment.
  - A failure says which cart, document or day it is about. The name `pending` is told on the first save that needs it.
  - Restarting an act takes its messages away. This is the engine's, so Docker does it too.
- **Left:** M3.3's first hints do not know what the player already did; M1.1 asks to open again a file of the prologue; M3.1's last hint tells most of M3.2; `pay-order.ts` with the receipt is only seen in the pull request.
