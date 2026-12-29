# SOLID day to day: research

> Goal: define which design problems a developer really meets, what each SOLID principle says about them, when to leave it alone, and how a browser course can check a real TypeScript change by its outcome.
> Researched on 2026-12-29. This is the first **type B** course (software design).

**Where this adapts the [template](../../docs/content/chapter-template.md).** There is no tool to copy, so:

- "Usage map" (section 3) orders **decisions**, not commands.
- "The tool's version" is the TypeScript compiler the browser runs (section 8).
- Three sections are new: what the authors say (4), idiomatic TypeScript (6) and validation by outcome (9).

---

## 1. Sources and confidence level

| Type          | Sources                                                                                              | Used for                          |
| ------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------- |
| Authors       | Martin's 1996 papers (OCP, ISP, DIP) and his 2014 and 2020 posts; Liskov and Wing (1994)             | What each principle says          |
| Criticism     | Dan North, Jon Skeet, Sandi Metz, "DIP in the Wild" (martinfowler.com), a Hacker News thread         | Limits, and when not to apply it  |
| Real accounts | Shopify, Airtasker, AWS, a team testing on SQLite, Google's testing chapter                          | The incidents                     |
| Studies       | A survey of 71 developers (JSERD), an experiment with 100 data scientists (CAIN 2024)                | Use and effect                    |
| Practice      | Gilded Rose, Racing Car Katas, Codurance's kata list                                                 | How it is practised today         |
| Official      | TypeScript handbook, tsconfig reference and release posts; npm registry, jsDelivr, Bundlephobia; MDN | Compiler behavior, versions, size |

**Confidence legend**

- **High:** the author or the official docs say it, or several independent sources agree.
- **Medium:** one real account, or a direct consequence of documented behavior.
- **Low:** generic articles or our own inference.
- **Capture:** run it before the script depends on it.

**Limits of this research**

- Nothing was executed. Every compiler behavior marked Capture still needs a run on the chosen version.
- Web pages were read through a summarizing tool. **Check any literal quote against its page before it goes into the script.**
- Meyer's book was not read: his definition comes from Martin's paper and Wikipedia. The chapter on SRP in _Clean Architecture_ was only available as a preview.
- No source measures how often each principle is used at work. Section 3's order is a judgment, not data.

---

## 2. The progression the sources agree on

Books, posts and tutorials mostly follow the acronym: S, O, L, I, D, each with its own small example. Katas skip the theory: ugly code, a request, and a refactoring under tests.

**Our approach differs in four ways:**

1. **The change request comes first.** The player has to deliver it in code that resists, and the principle names what hurt.
2. **One codebase for the whole course.** Tutorials change example for each letter, so no decision ever has a later cost.
3. **The order is S, D, O, L, I** (section 3.2), not the acronym.
4. **Not applying a principle is also a right answer,** in every act and not only in a final warning.

---

## 3. Usage map

### 3.1 By level

| Level            | Decision at work                                                           | Principle       | Confidence |
| ---------------- | -------------------------------------------------------------------------- | --------------- | ---------- |
| **Daily**        | Where does this change go? Who else uses this function?                    | SRP             | Medium     |
| **Daily**        | How do I test this without the database, the clock or the payment gateway? | DIP             | Medium     |
| **Frequent**     | A third variant arrived: another `if`, a union, a table or a new module?   | OCP             | Medium     |
| **Frequent**     | Is this abstraction worth it yet?                                          | All (judgment)  | Medium     |
| **Occasional**   | Can this implementation replace the other without surprising its callers?  | LSP             | Medium     |
| **Occasional**   | Why does this function ask for the whole object when it uses two fields?   | ISP             | Medium     |
| **Out of scope** | DI containers, class hierarchies, GoF catalog, hexagonal architecture, DDD | (other courses) | n/a        |

What the evidence does say:

- In the [JSERD survey](https://journals-sol.sbc.org.br/index.php/jserd/article/download/6765/4217/43308), 68 of 71 developers said they knew SOLID, but only 14 kept all five in mind daily. SRP was the most cited, and LSP was rated the hardest to apply. These are opinions about code smells, not observed use.
- In a [controlled experiment](https://arxiv.org/abs/2402.05337), 100 data scientists found machine learning code easier to understand once it was restructured with SOLID. It measures perceived understanding on one codebase, with a 0.1 significance level. It does **not** prove that SOLID makes changes cheaper.

### 3.2 The order that helps a newcomer

| Order | Principle | Why here                                                                                         |
| ----- | --------- | ------------------------------------------------------------------------------------------------ |
| 0     | (tests)   | Without a net, no change is safe. The player reads and runs tests; the course does not teach TDD |
| 1     | **SRP**   | The first question of any ticket is where the change goes                                        |
| 2     | **DIP**   | The second pain is a test that needs the outside world. It gives something visible at once       |
| 3     | **OCP**   | It only makes sense when a second or third variant is real                                       |
| 4     | **LSP**   | It needs two implementations behind one contract, which acts 2 and 3 have just created           |
| 5     | **ISP**   | The smallest: in TypeScript it is often one line. It can share an act with LSP                   |
| 6     | Judgment  | An abstraction that got in the way, and undoing it                                               |

Confidence: Low to Medium, our inference. The alternative is OCP before DIP, if the discounts story is stronger than the payments one.

---

## 4. What each principle says, and when to leave it alone

### 4.1 Single Responsibility (SRP)

- **What it says.** Martin's wording moved over time:
  - "One and only one reason to change", which his [2014 post](https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html) explains as being about **people**: each reason is a group with one business function. His example is an `Employee` class that answers to the CFO, the COO and the CTO.
  - The same post ends with: "Gather together the things that change for the same reasons. Separate those things that change for different reasons."
  - _Clean Architecture_ (2017) words it around one "actor". The preview cuts off before that sentence, so take the wording from the book.
- **Misreading:** "it does one thing". Martin names this error himself in [_Clean Architecture_, ch. 7](https://www.oreilly.com/library/view/clean-architecture-a/9780134494272/ch7.xhtml). High.
- **Disputed:** Dan North calls it the ["Pointlessly Vague Principle"](https://dannorth.net/blog/cupid-the-back-story/): any real code has many possible reasons to change, and nobody can list them in advance.
- **When not:** when one person asks for every change, or when splitting only scatters the logic. Commenters call that a ["shell game"](https://news.ycombinator.com/item?id=19955467).
- **Two failures, not one.** [Divergent change](https://refactoring.guru/smells/shotgun-surgery) is one module that changes for many reasons. Shotgun surgery is one reason that touches many modules, and splitting too much can cause it. **A course that only teaches splitting teaches half.**

### 4.2 Open/Closed (OCP)

- **What it says.** Meyer (1988): software entities should be "open for extension, but closed for modification". [His version](https://en.wikipedia.org/wiki/Open%E2%80%93closed_principle) relied on inheriting an implementation; the 1990s version relies on abstract interfaces.
- **Its own limit, from the author:** ["no significant program can be 100% closed"](https://www.cs.utexas.edu/~downing/papers/OCP-1996.pdf), so closure "must be strategic". High.
- **Misreading:** "existing code is never edited". Fixing a bug or editing a private function does not break it.
- **Disputed:** Jon Skeet finds the name confusing and prefers [protected variation](https://codeblog.jonskeet.uk/2013/03/15/the-open-closed-principle-in-review/): find where change is predicted and put a stable interface around it. North's version is simpler: change the code.
- **When not:** with one variant, or when the variants are few and known. A `switch` that the compiler checks is easier to read than a plugin system.

### 4.3 Liskov Substitution (LSP)

- **What it says.** [Liskov and Wing (1994)](https://www.cs.columbia.edu/~wing/publications/LiskovWing94.pdf): whatever can be proved about objects of a type must hold for objects of its subtypes. In practice, a subtype:
  - may accept more, but not demand more (preconditions);
  - may promise more, but not less (postconditions);
  - signals only the exceptions its supertype already signals;
  - keeps the invariants, and the rules on how state may evolve (the history or constraint rule).
- **Misreading:** "it is about inheritance". Martin, [2020](https://blog.cleancoder.com/uncle-bob/2020/10/18/Solid-Relevance.html): "It is not. It is about sub-typing." It covers every implementation of an interface, and duck types too. High.
- **Disputed:** the least contested one. North finds it sensible, and only objects to thinking in "is-a" hierarchies.
- **When not:** if nobody uses the two things interchangeably, there is no contract to keep. Then the honest fix is to stop sharing the type.

### 4.4 Interface Segregation (ISP)

- **What it says.** [Martin, 1996](https://cs.utexas.edu/~downing/papers/ISP-1996.pdf): clients should not be forced to depend on interfaces they do not use. The harm is indirect: a change made for one client reaches the others through the shared interface.
- **Misreading:** "one method per interface", or cutting by implementation. The cut follows **who uses it**.
- **Disputed:** North sees it as a pattern for rescuing a class that is already too big, not a principle.
- **When not:** when every client uses almost everything, or when the interface has a single small client.
- **Honesty note:** part of the 1996 harm was C++ recompilation. In TypeScript what remains is reading cost, bigger fakes in tests, and at package level, size.

### 4.5 Dependency Inversion (DIP)

- **What it says.** [Martin, 1996](https://cs.utexas.edu/~downing/papers/DIP-1996.pdf): high-level modules should not depend on low-level ones; both depend on abstractions, and details depend on abstractions. The same paper defines bad design as **rigid** (one change forces many), **fragile** (it breaks somewhere unrelated) and **immobile** (it cannot be reused apart). Those three words describe our symptoms well.
- **Misreading:** "use a DI container". ["DI is about wiring, IoC is about direction, and DIP is about shape."](https://martinfowler.com/articles/dipInTheWild.html) A function parameter is enough. High.
- **Second misreading:** "add an interface". If the interface copies the provider's API (its IDs, its statuses), the dependency is still there. The abstraction speaks the domain's language.
- **Disputed:** North argues that most dependencies are not options, so inverting them all only builds a maze.
- **When not:** stable things (strings, dates as values, the standard library), short-lived code, and domains that are still poorly understood, where the same article prefers YAGNI.

### 4.6 The general criticism

| Criticism                                                             | Source                                                                   | What the course does with it                                      |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| Layers and one-implementation interfaces with no payoff               | [Hacker News thread](https://news.ycombinator.com/item?id=19955467)      | A mission where the right change **removes** an interface         |
| A premature abstraction collects flags until nobody understands it    | [Sandi Metz](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction) | A mission that inlines it back: "the fastest way forward is back" |
| Principles work as rules: you comply or you do not                    | [CUPID](https://dannorth.net/blog/cupid-for-joyful-coding/)              | Never grade "complies with SRP"; show what the next change costs  |
| Beginners apply them mechanically, without the experience behind them | [Hacker News thread](https://news.ycombinator.com/item?id=19955467)      | The pain is played before the name appears                        |

CUPID stands for composable, Unix philosophy, predictable, idiomatic and domain-based. It deserves a Manual entry, not an act. Martin's reply to "just write simple code" is worth showing next to it: he agrees with the goal, and argues that simplicity needs disciplines to get there.

---

## 5. Production problems (raw material for the acts)

The type column says how real the source is: **Account** (a team tells what happened to it), **Author** (an example from the principle's own author) or **Advice** (a generic article).

| #   | Change request that hurts                           | Symptom                                                                        | Cause                                                               | Diagnosis                                                                  | Teaches               | Source and type                                                                                                                                                                                              |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | "Change how tax is calculated"                      | Shipping prices change too, and unrelated tests fail                           | The shipping code calls the tax code                                | Which tests failed; follow the imports between them                        | SRP, boundaries       | [Shopify](https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity). Account                                                                                  |
| 2   | "Add one more setting to the shop"                  | Nobody knows what else it touches; slow tests                                  | A god object of over 3000 lines, with settings read from everywhere | List who imports it, and which fields each one uses                        | SRP, then ISP         | [Shopify](https://shopify.engineering/refactoring-legacy-code-strangler-fig-pattern). Account                                                                                                                |
| 3   | "The discount now has a cap"                        | Checkout is right, the invoice or the admin panel is not                       | The rule was copied to each place that needed it                    | Search for the rule, not the name; compare totals for one order            | SRP as **gathering**  | [Billing rules in code](https://oleg.is/blog/billing-rules-in-code). Advice. Smell: [shotgun surgery](https://refactoring.guru/smells/shotgun-surgery)                                                       |
| 4   | "Finance needs overtime counted differently"        | Another department's report changes and nobody asked for it                    | Two departments share a function because it looked the same         | Ask who requested each caller                                              | SRP as **separating** | [Martin, 2014](https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html), adapted from his `Employee` example. Author                                                              |
| 5   | "We add a second payment provider"                  | Payment code everywhere, and tables shaped like the first provider             | The app depends on the provider's model, not on its own             | Search for the provider's names outside its module                         | DIP                   | [Airtasker](https://medium.com/airtribe/stripe-in-the-uk-dec797a7585b). Account. Leaks (IDs, statuses, webhooks, errors): [Fathom](https://fathomdev.io/notes/payments-you-can-swap)                         |
| 6   | "Add a test for this bug"                           | The test needs the real service, or fails at random                            | The function creates its own dependency                             | Read what the function builds or reads that is not a parameter             | DIP                   | [Racing Car Katas](https://github.com/xDD-CLE/Racing-Car-Katas) (sensor, telemetry), exercise. When to prefer the real thing: [Google, ch. 13](https://abseil.io/resources/swe-book/html/ch13.html). Account |
| 7   | "The promotion ends on Sunday at midnight"          | It cannot be tested until Sunday                                               | The code reads the system clock                                     | Look for `Date.now()` or `new Date()` in the rule                          | DIP with a parameter  | ["DIP in the Wild"](https://martinfowler.com/articles/dipInTheWild.html), business-time example. Account                                                                                                     |
| 8   | "Add a new shipping (or payment) type"              | It works in checkout; the label or the email shows the wrong thing             | The same `switch` is repeated, and one has a silent `default`       | Search for every branch on that type                                       | OCP, exhaustiveness   | [TypeScript handbook](https://www.typescriptlang.org/docs/handbook/2/narrowing.html) for the mechanism; 17 of 71 developers tied repeated switches to OCP (JSERD). No single account                         |
| 9   | "Use the fast in-memory version in tests"           | Tests are green, production fails                                              | The substitute accepts what the real one rejects                    | Run the same tests against both                                            | LSP, contract tests   | [SQLite in tests, PostgreSQL in production](https://dev.to/enderyentar/sqlite-doesnt-enforce-foreign-keys-by-default-and-it-cost-us-three-bugs-1ii9): three bugs. Account                                    |
| 10  | "The new provider does not support refunds"         | A method throws "not supported", and callers start asking which provider it is | A type promises more than one implementation can keep               | Search for `throw` in implementations, and for callers that check the type | LSP, then ISP         | [Martin, 2020](https://blog.cleancoder.com/uncle-bob/2020/10/18/Solid-Relevance.html) on `if`s spreading; [ISP paper](https://cs.utexas.edu/~downing/papers/ISP-1996.pdf) on stubbed methods. Author         |
| 11  | "This function needs one more field from the order" | A two-line test has to build a 30-field object                                 | The function asks for more than it uses                             | List the fields it really reads                                            | ISP                   | Small scale: ISP paper, `UI` example. Author. Package scale: [AWS SDK](https://aws.amazon.com/blogs/developer/modular-packages-in-aws-sdk-for-javascript), functions from about 817 kB to 23 kB. Account     |
| 12  | "One more special case"                             | A shared helper has five boolean parameters, and nobody dares to touch it      | An abstraction made before the cases were understood                | For each caller, which branches does it really use?                        | Judgment: undo it     | [Sandi Metz](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction). Author, from experience                                                                                                            |

**The strongest spine is number 5.** Airtasker's account has the coupling and also the restraint: they considered a generic `Provider` class, dropped it as over-engineering, and kept a payments engine tied to the new provider but isolated from the rest of the app. The seam that paid off was between the app and payments, **not** between providers. It lets one story teach DIP and its limit.

**The weakest are 3, 8 and 10:** the pattern is well known, but no first-hand incident was found. They need the check in section 11.

**Not recommended:** the Knight Capital loss (2012), often quoted in design talks. The [SEC order](https://www.sec.gov/files/litigation/admin/2013/34-70694.pdf) does describe a reused flag, dead code left in place and a function moved without retesting. But deployment and controls weigh too much in that story to use it as a SOLID example.

---

## 6. SOLID in idiomatic TypeScript

### 6.1 What changes from the textbook

| Principle | Textbook shape                 | Idiomatic TypeScript                                                                                         |
| --------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| SRP       | Split the class                | Split the **module**: what it exports and who imports it                                                     |
| OCP       | Abstract class plus subclasses | A discriminated union with an exhaustive check, a `Record<Kind, Rule>` table, or a list of functions         |
| LSP       | Rectangle and Square           | Any object with the right shape is a substitute, so contracts matter more, not less                          |
| ISP       | Split `IWorker`                | Ask for `Pick<Order, 'items' \| 'country'>`, or a small type declared next to the function that uses it      |
| DIP       | Interface plus container       | A function parameter, or a small object passed at the entry point. The type lives with the code that uses it |

[Structural typing](https://www.typescriptlang.org/docs/handbook/type-compatibility.html) is what makes ISP and DIP cheap: the implementation does not have to declare or import the interface. High. Classes are still common, above all in frameworks, so the base code should mix classes and functions.

### 6.2 The union against OCP

This is the best design discussion TypeScript offers, and both answers are right in some case:

| Next change                               | Union with exhaustive `switch`                       | Table or objects with a common type |
| ----------------------------------------- | ---------------------------------------------------- | ----------------------------------- |
| A new **variant** (another shipping type) | Edit every `switch`; **the compiler lists them all** | Add one module and register it      |
| A new **operation** (print a label)       | Add one function                                     | Edit every variant                  |
| Variants come from outside (plugins)      | Not possible                                         | The natural choice                  |

It is known as the expression problem. The union breaks the letter of OCP and still solves its pain, because nothing gets forgotten. The handbook shows the mechanism: assign the value to `never` in the `default`, and a new member fails with `Type 'Triangle' is not assignable to type 'never'.` High.

### 6.3 What the compiler catches, and what only a test does

| Failure                                                         | Compiler                                                                                                                           | Confidence      |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| A missing method, or a wrong parameter type                     | Catches it                                                                                                                         | High, Capture   |
| A new union member that nobody handles                          | Only with an exhaustive check. A `default` with a normal value hides it                                                            | High            |
| An implementation that demands a narrower parameter             | Catches it in function syntax, **not in method syntax** ([docs](https://www.typescriptlang.org/tsconfig/strictFunctionTypes.html)) | High, Capture   |
| An `async` implementation of a method that returns `void`       | Does not catch it: nobody awaits, and errors are lost                                                                              | Medium, Capture |
| An implementation that throws "not supported"                   | Does not catch it: exceptions are not part of the type                                                                             | High            |
| Cents against pesos, or percentage against fraction             | Does not catch it: both are `number`                                                                                               | High            |
| "Paid" that means "pending" in one provider                     | Does not catch it                                                                                                                  | High            |
| A substitute that mutates its input or returns in another order | Mostly does not catch it                                                                                                           | Medium, Capture |
| A module that imports a detail it should not                    | Does not catch it: it is valid code. It needs a rule on imports                                                                    | High            |

The lesson for LSP: **the signature is the part of the contract that the compiler checks; tests check the rest.** The practical tool is a contract test, one suite that runs against every implementation. [Google's chapter](https://abseil.io/resources/swe-book/html/ch13.html) recommends it for keeping fakes honest, and [this example](https://dev.to/gabrielanhaia/one-pytest-suite-on-a-fake-sqlite-and-postgres-3-tests-sqlite-passes-that-postgres-fails-4co4) runs one suite on a fake, SQLite and PostgreSQL.

### 6.4 Mental model: what the player has to _understand_

1. **Design is measured by the next change,** not by how the code looks today.
2. **A reason to change is a person who asks.** Equal code with different owners is not duplication.
3. **Gathering and separating are the same principle.** Doing only one of them creates the opposite problem.
4. **An import is a dependency, and it has a direction.** Business rules should not import details.
5. **An abstraction belongs to whoever uses it,** and speaks their language.
6. **A contract is more than its types.**
7. **An abstraction has a price,** paid by everyone who reads it. Two or three real cases pay for it; one imagined case does not.
8. **Undoing an abstraction is normal work,** not a defeat.

---

## 7. How it is practised today

| Material                                                                                         | What works                                                                              | What is missing for us                                                              |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [Gilded Rose](https://cdn.jsdelivr.net/gh/emilybache/gildedrose-refactoring-kata@main/README.md) | A real request on ugly code, a constraint that forbids the easy way out, many languages | Its goal is refactoring and test design. Nobody tells you if your design was better |
| [Racing Car Katas](https://github.com/xDD-CLE/Racing-Car-Katas)                                  | Every exercise breaks some principle, and you notice because **it is hard to test**     | Small isolated classes; the README does not say which principle each one breaks     |
| [Codurance's list](https://www.codurance.com/publications/intermediate-refactoring-katas)        | A path by skill: Tennis, Parrot, Trip Service, Lift Pass Pricing                        | It assumes a mentor or a pair who gives feedback                                    |
| SOLID tutorials                                                                                  | Short, and good for an interview                                                        | Invented shapes and animals; the "after" is always better and never has a cost      |

**What learners complain about:**

- The principles stay abstract until you have experience ([Hacker News](https://news.ycombinator.com/item?id=19955467)). Medium.
- Interviews ask people to recite them (same thread). Medium.
- With a complete specification, [rewriting Gilded Rose can beat refactoring it](https://learn.microsoft.com/nl-nl/archive/blogs/ericgu/rational-behavior-and-the-gilded-rose-kata), so the exercise loses its point. Medium. For us: the base code must be too large to rewrite, and its behavior is found in tests, not in a full spec.

No solid source was found on where players abandon katas. Low.

**What none of the materials reviewed gives (our opportunity):** the next requirement arriving on **your own** design, with its cost shown. It is the project's "requirement change" mechanic.

---

## 8. Feasibility in the browser

### 8.1 The TypeScript version

**Proposal: TypeScript `6.0.3`, exact.** It is also the version this repo already uses.

- `latest` on npm is **7.1.2**, the compiler rewritten in Go. Its package has no JavaScript compiler to import in a page: it installs a native binary per platform ([registry](https://registry.npmjs.org/typescript/latest)). High.
- 7.1 (2026-12-17) added an API and an **experimental** [WebAssembly build](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/) that runs in browsers. Its `tsc.wasm` weighs **53.7 MB** uncompressed ([jsDelivr](https://data.jsdelivr.com/v1/packages/npm/@typescript/typescript-wasip1-wasm@7.1.2?structure=flat)). Too heavy and too new for this course. High.
- 6.0 is the [last release based on JavaScript](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/), so it runs in a page as it is. High.
- **Risk:** 6.x will age. The course should only use language features that work the same in 6 and 7, and the Manual says which version runs. Capture: compile the base code with both and compare the errors.

### 8.2 The pieces, with sizes checked on 2026-12-29

| Piece                          | Version | Size                                                                                                           | Licence                                                                             | Verdict                                                                     |
| ------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `typescript`                   | 6.0.3   | 3.47 MB minified, **982 kB gzip** ([Bundlephobia](https://bundlephobia.com/api/size?package=typescript@6.0.3)) | Apache-2.0                                                                          | **Use it,** in a worker loaded only by this course                          |
| `@typescript/vfs`              | 1.6.6   | 257 kB unpacked                                                                                                | MIT                                                                                 | Optional: in-memory files for the compiler. Our own host is small           |
| Standard type files            | 6.0.3   | `lib.es5.d.ts` 219 kB; `lib.dom.d.ts` **2.35 MB**, uncompressed                                                | Apache-2.0                                                                          | Bundle only the ES ones. No DOM: the base code does not need it             |
| CodeMirror 6 (`codemirror`)    | 6.0.2   | 373 kB, **119 kB gzip**                                                                                        | MIT                                                                                 | **Proposed editor.** `lang-javascript` supports TypeScript syntax           |
| `monaco-editor`                | 0.58.0  | Editor 2.88 MB plus TypeScript worker **7.08 MB**, minified, uncompressed                                      | MIT                                                                                 | Heavier, and its worker is built on TypeScript `^5.9.3`, not 6.0.3          |
| `sucrase`                      | 3.35.1  | 198 kB, **44 kB gzip**                                                                                         | MIT                                                                                 | Removes types without checking them. Only for a version with no type errors |
| `esbuild-wasm`                 | 0.28.2  | 14.5 MB unpacked                                                                                               | MIT                                                                                 | No: it does not check types either, and it weighs more                      |
| QuickJS (`quickjs-emscripten`) | 0.32.0  | About 500 kB of WebAssembly per variant                                                                        | MIT                                                                                 | Plan B for isolation: deadline and memory limit built in                    |
| WebContainers                  | n/a     | n/a                                                                                                            | [Commercial licence](https://webcontainers.io/enterprise) for for-profit production | No: licence, special headers, and partial Safari and Firefox support        |

**Conflict with the current docs:** [project-structure.md](../../docs/architecture/project-structure.md) lists Monaco as the type B editor. With Monaco, squiggles would come from TypeScript 5.9 and results from 6.0.3, unless its TypeScript service is turned off, and then its main advantage is gone. This decision belongs to the outline.

### 8.3 Proposed pipeline

1. **Compiler worker:** receives the files, type-checks the whole project with `ts.createProgram` on an in-memory host, and returns errors, JavaScript and the import graph.
2. **Runner:** a small module loader and a `test`/`expect` subset with Vitest's names. The Manual says it is a subset.
3. **Isolation:** the player's code runs in a **worker, inside an iframe** with `sandbox="allow-scripts"` and a policy of `default-src 'none'`.
4. **Watchdog:** the page terminates the worker if it does not answer in time (about 2 s, to be tuned).

**Why these layers**

- **Infinite loops:** [`terminate()`](https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate) stops a worker at once. Without a worker, a `while (true)` freezes the tab. High.
- **Storage:** an iframe without `allow-same-origin` gets [an origin of its own](https://web.dev/articles/sandboxed-iframes), so the code cannot read our cookies or `localStorage`, where progress lives. High.
- **Network:** a worker alone can still call `fetch`. The content policy blocks it, as [this example](https://github.com/manuel/fully-isolated-web-workers) shows. Medium, Capture in Safari and Firefox.
- **Results are data:** validate the message's source and shape, and never insert it as HTML.
- **Threat model:** today the player only runs their own code, so the risk is low. **If solutions can ever be shared by link, isolation becomes mandatory.**
- **Known hole:** the player's code shares its worker with the test runner, so it can fake a "pass". It only cheats the cheater. Do not spend effort there.

**Determinism:** the base code receives its clock and its random numbers from outside. It is a requirement for stable tests, and also what act 2 teaches.

### 8.3.1 Prototype (2026-12-29)

A throwaway page, outside the repo, with TypeScript 6.0.3 in a worker and the player's code in another worker inside a sandboxed iframe. Run in desktop Chrome with small files:

| Checked                                               | Result                                                                 |
| ----------------------------------------------------- | ---------------------------------------------------------------------- |
| First check, with the compiler already served locally | 330 ms; the next ones, 56 to 94 ms                                     |
| Type files for `es2022`                               | 57 files, 52 kB gzip                                                   |
| A new case in a union with a `never` default          | TS2322, _"Type '{ kind: \"qr\"; }' is not assignable to type 'never'"_ |
| A missing method                                      | TS2420, with the name of the method                                    |
| A method that throws "Not supported"                  | No compile error; it fails when it runs                                |
| `while (true) {}`                                     | Killed after 1.5 s, and the page goes on                               |
| The site's storage from the iframe                    | Blocked                                                                |

A second round, the same day, with a content policy in the iframe (`default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:`):

| Checked                                                        | Result                                   |
| -------------------------------------------------------------- | ---------------------------------------- |
| The runner with that policy                                    | Works, with the same results             |
| `fetch` and `importScripts` from the player's code             | Blocked                                  |
| 31 files that import each other, checked and run               | 529 ms, with the compiler already loaded |
| CodeMirror's basic setup plus its TypeScript language, bundled | 170 kB gzip                              |
| The compiler, minified by us                                   | 1031 kB gzip                             |

**Still not measured:** the download on a slow network, a mid-range laptop, Firefox and Safari.

### 8.4 Cheaper alternatives

| Option                                                   | Extra download (gzip)        | What it lets us validate by outcome                                                    | What it loses                                                          |
| -------------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **A. Free editing** of the project, with type-check      | About 1.1 MB plus type files | Everything in section 9: behavior, types, files touched, imports, the next requirement | The most work, and the widest range of solutions to support            |
| **B. Editing marked parts,** with type-check             | The same as A                | Behavior, types and the contract of that part                                          | Where the change goes is already decided: **SRP disappears**           |
| **C. B without type-check** (`sucrase`)                  | About 160 kB                 | Behavior only                                                                          | Half of section 6: no exhaustiveness, no compile errors                |
| **D. Choosing among prepared changes,** built beforehand | Almost nothing               | Real tests and the real cost of the next requirement, for each prepared option         | The player does not write. It turns into a quiz (principles 21 and 22) |

**Recommendation: A as the base, with D for decisions.** The compiler is downloaded once, when entering the course. D fits the judgment missions ("which of these three designs do we merge?"), where both options really run and the next requirement hits both. B works as a hint: open the right file at the right place. Small screens need a decision: writing code on a phone is not realistic.

**Prototype:** done in desktop Chrome, see 8.3.1, with what is still not measured.

---

## 9. Validating "done well" by the outcome

| #   | Check                    | How                                                                                                        | What it proves                         | How it can be fooled                                                      |
| --- | ------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------- |
| 1   | **Existing tests**       | They still pass                                                                                            | Nothing broke                          | Editing the tests: run our own copy                                       |
| 2   | **Hidden tests**         | Cases the request implies, run through the public entry point                                              | The change is complete in every place  | Weak tests                                                                |
| 3   | **Type-check**           | Zero errors, counting `any`, `as` and `@ts-ignore` added                                                   | The compiler's help was not turned off | Report them; do not forbid them                                           |
| 4   | **The next requirement** | It arrives in the next mission and **the player applies it on their own design**                           | The real cost of the earlier decision  | See the warning below                                                     |
| 5   | **Import direction**     | Read imports from the compiler's tree: the business rules do not reach the gateway module, even indirectly | DIP, with no required names            | A detail passed as a global, or the provider's vocabulary in our own type |
| 6   | **Planted substitute**   | Run the player's function with our fake gateway or clock                                                   | The dependency can really be replaced  | It needs one agreed signature                                             |
| 7   | **Contract suite**       | The same tests against every implementation                                                                | LSP                                    | It only covers what the suite asks                                        |
| 8   | **Planted bugs**         | The tests **the player wrote** must pass on good code and fail on our broken versions                      | Their test really protects something   | Too few planted bugs                                                      |

**Warning: "files touched" alone teaches the wrong thing.** A single giant file always scores one. So:

- Compare it with the **same change on the original code**, which is the comparison type B promises.
- Combine it with **who asked**: two requests from different people should not land on the same module.
- Look also at **which unrelated tests had to change**.
- Show it as a consequence ("this touched 7 files; before, 12"), **never as a score or a condition to pass**.

**Only behavior blocks progress** (checks 1, 2, 3 without counting escapes, and 6 or 7 where the mission needs them). The rest is shown on the map. If the player passes with a design that will hurt, they continue, and the next requirement makes them feel it (principle 9).

**A dead end to avoid.** If their design makes the next requirement too hard, offer to continue from the team's version (principles 10 and 25). Every act then starts from a fixed codebase, and their own design lives **within** the act. That limits check 4 to missions of the same act.

**Hidden tests are never complete.** A [study of SWE-bench](https://arxiv.org/html/2503.15223v2) estimates that about 11% of the patches that passed its tests were still wrong. For us: before publishing, try each mission with several wrong solutions written on purpose, and confirm that each one fails for the right reason.

For import rules at a real job, [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) (MIT) does check 5 in CI. It is worth a field note.

---

## 10. Implications for the simulator

**Entities:** project files (original, current and the team's version), diagnostics, test results, import graph, change requests with **who asks**, and a change log with files touched per request.

**Player actions:** open, search across the project, edit, create, rename and delete files, run the tests, see the diff and undo everything. Search matters most: it is the diagnosis tool in half of section 5.

**The map:** modules as boxes, imports as arrows, details in another color. After a change it lights up what was touched and which tests failed.

**Base code:** a store's order flow (discounts, tax, shipping, payment, email), about 20 to 30 short files, with classes and functions mixed and its problems spread out credibly. It must not look like a trap on every line. It avoids `enum` and parameter properties, which [cannot be erased](https://www.typescriptlang.org/tsconfig/erasableSyntaxOnly.html), to keep any runner possible.

**Company:** Lumen fits without bending, because an online store has all of these problems naturally. The Docker script already runs the API from `dist/main…`, a compiled output, so a TypeScript source is consistent with it. The outline must check the rest of the API's details there.

**Overlap to solve:** the catalog has a single entry, "Arquitectura hexagonal y SOLID". This research supports splitting it: SOLID ends with a direction for dependencies, and ports and adapters stay for the other course.

**Captures (stage 4):** instead of a tool's outputs, `reference/solid/` would hold the base code run in Node with TypeScript 6.0.3: its errors, its test results and each prepared change. The browser must give the same answers.

### Possible backbone (draft, NOT the outline)

| Act | Request                                            | Problems | Teaches                       | "Not here" decision                                  |
| --- | -------------------------------------------------- | -------- | ----------------------------- | ---------------------------------------------------- |
| 1   | The discount has a cap; then, tax changes          | 3, 1, 4  | SRP, in both directions       | Two equal functions with different owners stay apart |
| 2   | A payment bug that cannot be reproduced; the clock | 6, 7     | DIP with parameters           | Do not invert the currency formatter                 |
| 3   | New shipping types                                 | 8        | OCP, union against table      | A `switch` with two cases stays                      |
| 4   | The second payment provider                        | 5, 9, 10 | LSP and ISP, contract tests   | Do not force refunds into the common type            |
| 5   | "One more special case"                            | 12, 11   | Judgment: undo an abstraction | The whole act                                        |

---

## 11. Questions to check against real experience

1. Which request looked like one line and ended up touching many files? What was repeated in each one?
2. Has a fix broken something that seemed unrelated? How was it noticed: a test, a customer or a colleague? (Problems 3 and 8 need this most.)
3. Has a second provider ever arrived (payments, email, storage)? Was the abstraction made before or after, and did it help?
4. Which abstraction, yours or someone else's, would you delete today?
5. Has an implementation that "met the interface" failed in production? What did the type not say?
6. In code review, do people name the principles, or talk about "this will be hard to change"? It decides how much the characters use the names.
7. Do people on real teams write contract tests, or is that only in books?

---

## Sources

**The authors**

- Robert C. Martin: [The Single Responsibility Principle](https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html) (2014) · [Solid Relevance](https://blog.cleancoder.com/uncle-bob/2020/10/18/Solid-Relevance.html) (2020) · [OCP](https://www.cs.utexas.edu/~downing/papers/OCP-1996.pdf), [ISP](https://cs.utexas.edu/~downing/papers/ISP-1996.pdf) and [DIP](https://cs.utexas.edu/~downing/papers/DIP-1996.pdf) (1996) · [_Clean Architecture_, ch. 7](https://www.oreilly.com/library/view/clean-architecture-a/9780134494272/ch7.xhtml) (preview)
- Liskov and Wing: [A Behavioral Notion of Subtyping](https://www.cs.columbia.edu/~wing/publications/LiskovWing94.pdf) (1994)
- Meyer, through [Open–closed principle, Wikipedia](https://en.wikipedia.org/wiki/Open%E2%80%93closed_principle)

**Criticism and judgment**

- Dan North: [CUPID, the back story](https://dannorth.net/blog/cupid-the-back-story/) · [CUPID, for joyful coding](https://dannorth.net/blog/cupid-for-joyful-coding/)
- Jon Skeet: [The Open-Closed Principle, in review](https://codeblog.jonskeet.uk/2013/03/15/the-open-closed-principle-in-review/)
- Sandi Metz: [The Wrong Abstraction](https://sandimetz.com/blog/2016/1/20/the-wrong-abstraction)
- [DIP in the Wild](https://martinfowler.com/articles/dipInTheWild.html), martinfowler.com
- [Hacker News thread on SOLID](https://news.ycombinator.com/item?id=19955467)

**Real accounts**

- Shopify: [Deconstructing the Monolith](https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity) · [Strangler Fig Pattern](https://shopify.engineering/refactoring-legacy-code-strangler-fig-pattern)
- Airtasker: [Stripe in the UK, part 2](https://medium.com/airtribe/stripe-in-the-uk-dec797a7585b)
- Fathom: [Building payments you can swap](https://fathomdev.io/notes/payments-you-can-swap)
- AWS: [Modular packages in the SDK for JavaScript](https://aws.amazon.com/blogs/developer/modular-packages-in-aws-sdk-for-javascript)
- [SQLite doesn't enforce foreign keys by default](https://dev.to/enderyentar/sqlite-doesnt-enforce-foreign-keys-by-default-and-it-cost-us-three-bugs-1ii9) · [One suite on a fake, SQLite and Postgres](https://dev.to/gabrielanhaia/one-pytest-suite-on-a-fake-sqlite-and-postgres-3-tests-sqlite-passes-that-postgres-fails-4co4)
- [Software Engineering at Google, ch. 13](https://abseil.io/resources/swe-book/html/ch13.html)
- [SEC order on Knight Capital](https://www.sec.gov/files/litigation/admin/2013/34-70694.pdf)
- Advice, not accounts: [Billing rules in code](https://oleg.is/blog/billing-rules-in-code) · [Shotgun Surgery](https://refactoring.guru/smells/shotgun-surgery)

**Studies**

- [SOLID and code smells, a survey](https://journals-sol.sbc.org.br/index.php/jserd/article/view/6765) (JSERD) · [SOLID and machine learning code understanding](https://arxiv.org/abs/2402.05337) (CAIN 2024) · [Are "Solved Issues" in SWE-bench really solved correctly?](https://arxiv.org/html/2503.15223v2)

**Practice**

- [Gilded Rose](https://cdn.jsdelivr.net/gh/emilybache/gildedrose-refactoring-kata@main/README.md) · [Racing Car Katas](https://github.com/xDD-CLE/Racing-Car-Katas) (a fork) · [Intermediate refactoring katas](https://www.codurance.com/publications/intermediate-refactoring-katas) · [Rational behavior and the Gilded Rose kata](https://learn.microsoft.com/nl-nl/archive/blogs/ericgu/rational-behavior-and-the-gilded-rose-kata)

**TypeScript and the browser**

- Handbook: [Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html) · [Type compatibility](https://www.typescriptlang.org/docs/handbook/type-compatibility.html) · [`strictFunctionTypes`](https://www.typescriptlang.org/tsconfig/strictFunctionTypes.html) · [`erasableSyntaxOnly`](https://www.typescriptlang.org/tsconfig/erasableSyntaxOnly.html) · [`@typescript/vfs`](https://www.typescriptlang.org/dev/typescript-vfs/)
- Releases: [TypeScript 6.0](https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/) · [TypeScript 7.1](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/)
- Versions and licences, npm registry: [typescript latest](https://registry.npmjs.org/typescript/latest) · [typescript 6.0.3](https://registry.npmjs.org/typescript/6.0.3) · [@typescript/vfs](https://registry.npmjs.org/@typescript/vfs/latest) · [codemirror](https://registry.npmjs.org/codemirror/latest) · [monaco-editor](https://registry.npmjs.org/monaco-editor/latest) · [sucrase](https://registry.npmjs.org/sucrase/latest) · [esbuild-wasm](https://registry.npmjs.org/esbuild-wasm/latest) · [quickjs-emscripten](https://registry.npmjs.org/quickjs-emscripten/latest)
- Sizes: Bundlephobia for [typescript](https://bundlephobia.com/api/size?package=typescript@6.0.3), [codemirror](https://bundlephobia.com/api/size?package=codemirror@6.0.2) and [sucrase](https://bundlephobia.com/api/size?package=sucrase@3.35.1); jsDelivr for [type files](https://data.jsdelivr.com/v1/packages/npm/typescript@6.0.3?structure=flat), [monaco-editor](https://data.jsdelivr.com/v1/packages/npm/monaco-editor@0.58.0?structure=flat) and [the WebAssembly build](https://data.jsdelivr.com/v1/packages/npm/@typescript/typescript-wasip1-wasm@7.1.2?structure=flat)
- [Monaco's `package.json`](https://raw.githubusercontent.com/microsoft/monaco-editor/main/package.json) · [CodeMirror's JavaScript package](https://raw.githubusercontent.com/codemirror/lang-javascript/main/README.md) · [QuickJS README](https://raw.githubusercontent.com/justjake/quickjs-emscripten/main/README.md) · [WebContainers browser support](https://webcontainers.io/guides/browser-support)
- Isolation: [`Worker.terminate()`](https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate) · [Sandboxed iframes](https://web.dev/articles/sandboxed-iframes) · [Fully isolated web workers](https://github.com/manuel/fully-isolated-web-workers) · [Executing untrusted JavaScript in a browser](https://www.meziantou.net/executing-untrusted-javascript-code-in-a-browser.htm)
- [dependency-cruiser](https://github.com/sverweij/dependency-cruiser)
