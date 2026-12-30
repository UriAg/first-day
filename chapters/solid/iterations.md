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

## Iteration 3: Act 1 again, after Uri played it (2026-12-30)

- **Uri's feedback.** The critical one: he solved the first mission twice, once with the rule in one place and once with a copy of it. Both were accepted with the same message, and he learned nothing. Also:
  - The story starts with nothing: two messages from Nico and «Pedidos» already open. In Docker there is a welcome and somebody who guides.
  - The problem has to be clear, with where it was born, and somebody has to look at the solution and say if it is right, always by the principle of the chapter.
  - It does not feel real: Caro's ticket, the «Pedidos» app, production changing on save. The player should commit, push and let the CI deploy.
  - «Ventas cambió el cupón, `onSale`» came from nowhere.
  - The local environment is started by the player, on a copy of production's database, and Lumen is a monorepo, as in Docker.
- **Rule from now on: each mission closes with the review, by the principle.** Working is not enough. The verdict comes from objective probes on the player's own code, never from comparing it with a solution, and every comment says what works, what will happen and what is expected.
- **What changes, in the prologue and Act 1 only.** We take it chapter by chapter: Acts 2 to 5 keep the old form until their turn, and the script says so.
  - **Marina**, tech lead of the API team, welcomes, gives the work and reviews. Nico is a teammate, and his honest shortcuts are where each problem is born.
  - **Three tickets, one idea:** join a rule that was copied, separate two texts with different owners, and notice alone that an invoice is not the rule. SRP is named after the second, on what the player did.
  - The store in the browser, in production and in local, replaces «Pedidos». Then a commit, a pull request, the CI and a deploy.
  - Whoever gets it right at once answers one question of Marina's, about why. Whoever copied first already lived it. Both see what a copy does when Sales raises the cap to $ 8.000, with the code really run.
  - The third copy in the abandoned cart email is gone from this act: it would send back a player who did it right.
- **Code:** `base/act1` has 10 files, and there are 49 solutions of Act 1 (18 accepted, 31 sent back), each with the verdict and the remark expected.
- **Decided while writing it:**
  - A shared constant with the sum copied is sent back too, and so is the cap cut in two places. The number is only a part of the rule.
  - In mission 2, products and total may stay shared, and a line passed in already written is accepted: each owner still has its own text.
  - Whoever reads `order.discount` in mission 2 solves the challenge before it opens. Then Vera's message is another one, and Marina asks why it adds up now.
  - A copy of the rule that nobody uses does not block: it is a detail in the approval.
- **Known limits of the probes:** a cap written as text, or a function that receives the cap and is called with it in two places, would pass. A `Descuento` in a shared error message would be sent back.
- **On the screen (2026-12-30).** The prologue and Act 1 are played whole, copying first and doing it right. What the screen changed in the script:
  - The next ticket waits 8 seconds after a closing: two closings and three messages at once felt sudden.
  - A red CI is told by the page of the pull request, not by Marina. The nudges never come together.
  - Ana's cart says next to its total what was charged, so the problem is seen on one page.
  - M1.2 has its list of steps too. The third hint keeps the player's structure when the rule is still in the checkout.
  - Whoever already had the invoice right gets no comparison: there is no pull request.
  - What the email and the invoice share gets no owner on the map.
- **After two blind players (2026-12-30).** Nobody got stuck and no good design was sent back. What changed:
  - The whole request comes with its ticket, and the ticket waits until the closing was read. The name SRP was being buried.
  - Every comment was read against every solution: she no longer says «una línea» when there are two, nor «probé con otro tope» as if a table of dates had no way out. «Tu primera versión» is only said of the first one.
  - Each comparison is run on the player's project. M1.2 has its own. It adds a line, because changing the words would not hurt the `if`.
  - The email that still uses the rule is noted in the challenge. It is right today.
  - Repeating a line of text is accepted, and Marina says why, one mission after refusing a copy of the rule.
  - The base has five real tests. The three tickets are spread along the day.
  - Whoever solved the challenge before checks the invoices in the store before the question.
- **Not timed yet.** The 25 minutes are an estimate, and at the limit. Next: a blind playtest with whoever copies first and whoever does not, and Uri.
