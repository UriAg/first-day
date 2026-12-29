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
- **Base code and captures** (`reference/solid/`): 134 solutions, each with the verdict expected. What the code changed in the outline is in the script.
