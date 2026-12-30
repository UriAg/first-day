# SOLID: outline

> Stage 3 of the [recipe](../../docs/process/new-course.md). It includes the proposal, because this course has no issue.
> Base: [research](research.md). Nothing here is built until Uri merges it.

## 1. The idea

**The problem.** You can recite the five principles and still not know where to put a change on Monday. In tutorials you never pay for a decision.

**What makes it original.** You change real code, and minutes later **the next request lands on the design you just wrote**. There is no correct solution to match. Every act also has one place where applying the principle makes things worse.

**Who it is for.** Someone who can already write a small function and has heard of SOLID, or has an interview coming.

## 2. Where it happens

- **Lumen**, the online store. You join the **API team** in January. The course does not need the Docker one.
- **Nico** wrote most of this code, works with you, and is sometimes wrong. **Lucía** leads Plataforma, another team: she only appears when something touches the payment accounts, which she keeps.
- **Caro** (Support) brings what customers see and passes on what Sales asks for. **New: Vera, from Administration**, who answers for invoices. A "reason to change" is a business function, and here we have two: Sales and Administration.
- **It fits the Docker course.** Coupons exist, prices include VAT, and one codebase serves the API and the worker that sends emails and invoices. Its servers run on UTC; this course's Wiki adds that customers are at UTC-3.
- **Lumen uses NestJS, and the player never needs it.** They open only the plain TypeScript for orders, which Nest calls from outside.

## 3. The acts

A prologue, five acts and a playground. There is no tour: the prologue opens on an order with the problem in view. **Each act aims at 25 minutes or less for a novice.** We promise no total until a novice has been timed on Act 1.

To fit, an act opens 3 or 4 files of up to 60 lines, a guided change is about 5 lines, and a challenge about 10. The Manual names the principle after you have lived the problem.

**Three acts have a pull request** (a change someone proposes; you merge it or close it). First you predict what the next request will cost, then that request runs on both versions. Sometimes merging is right.

### Act 1. "It said 40.000" (SRP)

- **Incident:** Caro has a customer whose cart said $ 40.000 and who was charged $ 45.000. The player finds why: a $ 5.000 cap on the coupon that only the checkout knows. The cap is right: the cart is what lies.
- **Hands:** run the order, search for the rule, and make both agree. Copying the cap works; so does one shared rule.
- **It hits your design:** Sales changes the rule's shape: the coupon no longer counts on products already on sale. Nobody mentions that the abandoned cart email has its own copy. If you miss it, the order view shows it.
- **Challenge, and "not here":** Vera wants the discount on the invoice. Reusing the shared rule is tempting and wrong: an invoice says what **was charged**, not what it would cost today.
- **Validated by:** cart, checkout and email agree on several orders, and the invoice of an order from before the cap still says $ 40.000.
- **Map:** each copy of the rule, and which business function asks for each module.
- **Knows after:** finding every copy of a rule; gathering what changes together; separating what only looks the same.

### Act 2. "It ended at nine" (DIP)

- **Incident:** a coupon valid until Sunday at midnight stopped working at 21:00. Today is Monday, and nobody can reproduce it.
- **Hands, one step at a time:** read and run a test that is already there; let the code accept the moment; write the case for Sunday at 22:00 and see it fail for the right reason; fix it with a time zone helper that is already written.
- **It hits your design:** Sales wants to know today what a cart will cost on Friday. If the moment comes in as a parameter, it is one call. If only the test fakes the clock, there is more to do.
- **Not here (Nico's pull request, before the challenge):** he passes the price formatter as a parameter too. Then a new email needs a price, and it has to receive and pass on a formatter that nobody ever varies. Better closed.
- **Challenge:** a rejected card still gets a confirmation email. Prove it with a test that never calls the provider, and fix it. The provider's code is synchronous here, and the Manual says so.
- **Validated by:** the test gives the same result on any day, and **Friday's price, asked through a fixed function, proves that the moment can be replaced**. In the challenge, any attempt to use the network is recorded and fails; an approved card must still send its email; and the same test must be seen failing before the fix and passing after it.
- **Map:** arrows to the clock and to the provider, before and after.
- **Knows after:** spotting what a function reads from outside; passing it in; leaving stable things alone.

### Act 3. "I waited at home" (OCP)

- **Incident:** you add store pickup and the price is right. If you miss a place, the order view shows it: the email says "llega a tu domicilio", because a `switch` has a silent `default`. Whoever finds them all gets the explanation anyway.
- **Hands:** make sure the next type cannot be forgotten, with a checked `switch` or a complete table. We plant an invented type: **your code must fail to compile, not answer wrongly.**
- **It hits your design:** express shipping arrives, and the compiler takes you to each place your design needs.
- **Not here (Nico's pull request, before the challenge):** invoices have two cases, person and company, each in its own registered module. He replaces them with one `if`. Then Vera wants the buyer's tax number in both: one edit against three. Better merged.
- **Challenge:** show the delivery time of every type. This is a new operation, not a new type. A table with one row per type, holding everything about it, now has to change in every row; a `switch` or a table per operation only adds one piece.
- **Validated by:** price, label and email for every type, and the planted type.
- **Map:** every place that depends on the shipping type, and which ones the compiler watches.
- **Knows after:** making the compiler remember for you; choosing by which change is likely. The Manual is clear: a checked `switch` solves the pain, but not the letter of open/closed, because you still edit it.

### Act 4. "Paid, but not really" (LSP and ISP)

- **Incident:** Lumen adds QR payments with a second provider. The contract says **`paid` only when the money was captured**, and the common type has two answers: `paid` and `rejected`. The new provider also says "pending", and nothing in the types warns you.
- **Hands:** complete the module's skeleton from a short page of docs, then add the missing case to the shared tests, which are given and receive the provider.
- **What each choice causes:** "pending" as `paid` ships an order without the money. As `rejected`, the order is cancelled, the customer pays later, and we have money with no order. The contract needs a third answer, `pending`, and the order waits.
- **Challenge, "not here" and what hits your design:** Caro needs to cancel orders, and the new provider has no refunds. Putting `refund` in the common type makes one provider promise what it cannot do, and the button fails for QR. Cancelling must refund cards and leave QR orders on a list for Administration.
- **Validated by:** what happens to each order. Your tests must **pass on both good providers and fail on the broken ones we plant**.
- **Map:** the contract between the checkout and the two providers, with what each one keeps.
- **Knows after:** a contract is more than its types; testing two implementations with the same tests; asking only for what you use.

### Act 5. "One more special case" (judgment)

- **Incident:** a gift arrived with its price in the package. In the January rush, Nico joined the email, the invoice and the packing slip in one function with five boolean options.
- **Not here (Lucía's pull request, while you look for it):** she proposes removing the payments type, so that each provider's account is visible where it is used. Then the rule for waiting orders changes, and every caller has to ask which provider it has. This abstraction pays: better closed.
- **Hands:** hide the price with a sixth option, or take that document out.
- **It hits your design:** Vera's new invoice footer is different for companies, pickups and gifts, so it collides with the options. The same change is then shown on the version you did not choose.
- **Challenge:** wholesale customers have their own discount, and their invoice says so. You decide where each part goes.
- **Validated by:** the three documents for normal, gift and pickup orders, and the total and invoice for wholesale ones.
- **Map:** which options each document really uses.
- **Knows after:** noticing an abstraction that costs more than it gives; undoing it safely; defending one that pays.

## 4. How it is checked, and how nobody gets stuck

**What blocks progress:** behavior and types, nothing else. We run our own copy of the tests, plus cases that the request implies. What the rest of Lumen uses is fixed and listed in the Wiki: function names, the shape of the data and its literal values. Everything inside is free. Added `any` or `as` are shown, not forbidden.

**What is only shown:** files touched, next to the same change on the original code. It is never a score, because one giant file would always win.

**Help, in three levels:**

1. **A doubt** about the idea.
2. **The "command hint" is a place and a shape:** the right file and line, and the form of the change on a different example.
3. **The explained solution:** one possible change, with its why. A button in the guide, outside the story, can apply it. The next request is still yours.

**Ways out:** undo, go back to the last version that worked, restart the mission, or continue from the team's version, which is also where every act starts. The guide explains common compiler errors in Spanish.

## 5. What it assumes and what stays out

- **Assumes:** small functions in JavaScript or TypeScript, `import` and `export`, and reading a simple type. Unions, `never` and the tests' syntax are explained when they appear.
- **Other tools:** none to operate. There is no terminal: running tests and merging are buttons.
- **Out:** NestJS, dependency injection containers, class hierarchies, design patterns, TDD as a method, and hexagonal architecture.

## 6. The simulator

**Version:** TypeScript 6.0.3, the last line that is plain JavaScript and runs in a page as it is. It becomes a runtime dependency. In the prototype the first check took 330 ms and the next ones under 100 ms, on desktop Chrome with small files; 31 files take about half a second. The compiler weighs about 1 MB compressed.

**What exists:** the mission engine, chat, Browser, Wiki, Manual, windows and saved progress.

**What is new:**

- **The project:** search, edit, create, rename and delete files, see the changes and undo.
- **The compiler,** in a worker, and an isolated **runner** with a small part of Vitest, a time limit, and our own clock and network. Results must be the same in any time zone.
- **The order view:** what the customer pays and receives, produced by the player's code.
- **The map** of modules and imports, and **the base code**, 20 to 30 short files.

**To separate from Docker first, in its own pull request:**

- **Loading:** `courseDesktops.ts` puts all courses in one chunk, and the catalog reads the acts from it. Each course must load on its own.
- **Session:** `App.tsx`, the Docker desktop and session, `serverLost.ts`, `serverState.ts`, `useShellSession.ts` and `jumpToAct.ts`.
- **Wording:** terminal and commands in the guide, chat, screen notice and catalog; `commands` is required in an act's preview.
- **Map:** the types of boxes, edges and frames.
- **Data:** Vera in `lumen.ts`, and the course's slug in the catalog.

**Captures** (`reference/solid/`): the base code run in Node with TypeScript 6.0.3 and real Vitest. For each mission: the starting state, several valid changes, and wrong ones written on purpose. The browser must give the same answers.

**Size of the work:** large, and most of it comes before Act 1 can be played. The later acts are mostly content.

**Still to measure:** a slow network, a mid-range laptop, Firefox and Safari.

## 7. Positions

- **Split the catalog entry** into "SOLID" and "Arquitectura hexagonal". This course ends with dependencies that point the right way; ports and adapters need their own story.
- **CodeMirror, not Monaco:** 170 kB compressed in our prototype, with its TypeScript language, against several MB uncompressed. Monaco also brings TypeScript 5.9, which could disagree with our results. We lose autocomplete by type at first.
- **Phones: no.** Writing code there is not realistic. It needs 1024 px, as today.

## 8. Doubts for Uri

1. **Do we split the catalog entry in two?** Recommended: yes.
2. **Is it fine to require writing small functions in JavaScript or TypeScript?** Recommended: yes. Teaching the language too would make every act much longer.
3. **Which "one-line" change ended up touching many places?** It decides Acts 1 and 3, which have the weakest sources. Recommended: keep the coupon and the shipping types unless yours is more believable.
4. **Did you ever get a second provider, and what did the types not warn you about?** It decides Act 4. Recommended: keep "pending" and the missing refunds.
5. **Which abstraction would you delete today?** It decides Act 5. Recommended: keep the function with five options, unless yours hurts more.

For 3 to 5, the kind of problem is enough: no names or data from work.
