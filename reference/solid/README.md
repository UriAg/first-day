# SOLID: the code of the course

The orders project of Lumen, the changes a player could make to it, and the checks that judge them.
Everything is run with TypeScript 6.0.3 and the real Vitest of this repo.

```sh
node reference/solid/capture.ts   # about a minute; needs only `npm ci`
```

It exits with 1 if anything is not as expected, and writes `outputs/`.

## What is here

- `base/act1` to `base/act5`: the whole project at the start of each act. Each one is our version of
  the act before (`team` in `cases/index.ts`) plus what the story added (`outputs/story.txt`).
- The files live in `api/` of Lumen's monorepo: the player reads `api/src/…`, and here it is `src/…`.
- `cases/<act>/<step>/<name>/`: only the files that solution changes. `cases/index.ts` says which
  state it starts from, if it is valid, weak (it passes, and will hurt) or wrong, and which checks
  must reject it. `red/` holds the files as they were when the player saw their test fail.
- `checks/`: what the course asks in each step, without Vitest or Node, so that the browser can run
  it. It needs a `Project` (`checks/types.ts`): files, compiler errors, and a way to run a module.
- `harness/`: that `Project` for Node, the tests with the real Vitest, and the count of lines.
  `vitest-subset.d.ts` is the part of Vitest the course offers.
- `checks/act1-*.ts`, `source.ts` and `comments.ts`: the review of Act 1 (below). `act1-store.ts` has
  the carts and orders of the store, and `comments.ts` what the reviewer says: both can be loaded
  without the compiler, and the others only inside the sandbox.
- `outputs/`: `before.txt` (each incident happens), one file per step with every verdict and its
  reason, and `costs.txt`.

## How a solution is judged

- **Two kinds of checks in Act 1.** The ones of behavior, and the ones of the review, with `remark`:
  why Marina asks for changes, in which line (from 0) and with which names. They pass while the
  behavior is wrong, because first it has to work. `remarks` in `cases/index.ts` is what is expected.
- **The review changes the player's own code, and never compares it with ours:**
  - `rule-in-one-place`: each number, and each place where the cap is applied, changed alone. Cart,
    charge, email and invoice must move together. And no two functions that work out a percentage
    may have different users.
  - `each-text-apart`: what the email and the invoice both use, by following the imports, may hold
    neither «¡Ahorraste» nor «Descuento».
  - `invoice-remembers`: each number and the name of the coupon, changed alone. The invoices of two
    orders already paid must not move.
  - `raiseTheCap` is the «¿y si…?» that the player sees after the approval.
- `capture.ts` also fails if a text of `comments.ts` is not in the script, word by word.
- The checks only call `src/orders-api.ts` and `src/sales/price-at.ts`. Names, shapes and literal
  values there are fixed; inside, everything is free. Two more things are: the type `ShippingKind`
  keeps its name, and `src/payments/qr-provider.ts` exports `qrProvider(post)`.
- A wrong solution must fail on exactly the checks listed for it, and on no other.
- Clock and network are ours. Everything runs in three time zones and must give the same.
- **The planted type** (`checks/planted-type.ts`) asks one operation at a time. A line that the
  compiler flags with `never` is made to throw, so a checked `switch` with a fallback counts as
  watched, and a `default` that only throws does not.
- **`costs.txt`** counts files, places (groups of lines), lines added, and existing lines touched. Test
  files are apart. It is shown to compare two versions of a change, never as a score.
