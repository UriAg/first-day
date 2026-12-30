# SOLID: "El pedido que viene"

> Script of the whole course: prologue, five acts and playground. Built on [research](research.md), [outline](outline.md) and the code in [`reference/solid/`](../../reference/solid/README.md), which is the truth about files, checks and costs.
> Spanish text is final and is copied to the code as it is. `⚠️ verify` marks what no capture shows.
>
> **Two forms live here (iteration 3, 2026-12-30).** The prologue and Act 1 have the new one: tickets, a local environment, a pull request reviewed by Marina, a deploy. **Acts 2 to 5 still have the old form** («Pedidos», «Guardar y probar», Nico giving the work, no review). They are redone later, one at a time, and until then nothing of theirs is valid for Act 1. What follows says «Act 1» or «Acts 2 to 5» when they differ.

---

## 0. Premise

### Course card

- `company`: Lumen (`src/companies/lumen.ts`, plus Vera, below).
- `slug`: `solid`. `title`: «SOLID».
- `role`: «Dev del equipo API».
- `moment`: a Thursday in January, your first day in the API team. The Docker course is not needed.
- `topic`: «Diseño de software».
- `premise`: «Entrás al equipo que cobra. Cambiás código de verdad, te lo revisan y el ticket siguiente cae sobre lo que dejaste.»
- `known`: «Ya escribo TypeScript».
- `usesTitle`: «Lo que vas a usar en el código».
- `workspace`: `{ tools: 'un editor de código', main: 'el Proyecto' }`.

### Situation

You join the API team, which owns Lumen's orders: three people with you. The code works and was written in a hurry. Support and Administration bring tickets, Marina reviews what you do, and each ticket lands on the code you left after the previous one.

### Learning order

S, D, O, L and I, and a last act about undoing.

1. **SRP** first: it needs only functions and `import`.
2. **DIP** second: it brings the test, which acts 3 to 5 reuse.
3. **OCP** third: it brings the compiler as a helper.
4. **LSP and ISP** together, because one provider breaks both.
5. **Judgment**: an abstraction that costs and another that pays.

The Manual names each principle only after the player has lived its problem. This order is our inference (research, 3.2).

### Structure

| Part       | Day         | Steps of the engine (`reference/solid/checks`)                                           | Minutes |
| ---------- | ----------- | ---------------------------------------------------------------------------------------- | ------- |
| Prologue   | Thursday 14 | none                                                                                     | 4       |
| Act 1      | Thursday 14 | `act1/cart`, `act1/invoice`, `act1/challenge`                                            | 25      |
| Act 2      | Monday 18   | `act2/incident`, `act2/request`, `act2/pr`, `act2/pr-next`, `act2/challenge`             | 24      |
| Act 3      | Tuesday 19  | `act3/pickup`, `act3/guard`, `act3/express`, `act3/pr`, `act3/pr-next`, `act3/challenge` | 23      |
| Act 4      | Monday 25   | `act4/pending`, `act4/shared-tests`, `act4/challenge`                                    | 22      |
| Act 5      | Friday 29   | `act5/gift`, `act5/footer`, `act5/pr`, `act5/pr-next`, `act5/challenge`                  | 24      |
| Playground | free        | none                                                                                     | free    |

The year (2027) appears only in code and in printed documents. Nobody says it in the chat. How the minutes were estimated: section 9.

### The system

Each act starts from `reference/solid/base/act<n>`: 12, 17, 26, 31 and 32 files, none over 50 lines. The server of Lumen calls `src/orders-api.ts` and, from Act 2 on, `src/sales/price-at.ts`. Those names, shapes and literal values are fixed and listed in the Wiki. Inside, everything is free.

Lumen is a monorepo, `lumen/lumen`, as in the Docker course: `api/`, which is this project, and `web/`, which is there to look at and nobody asks to change. The files of `reference/solid` live under `api/`, so the player always reads `api/src/…` (Act 1). In December the deploys were made by hand on prod-01 (Docker course). Now the CI builds and deploys what is merged to `main`: the Wiki says it in one line.

### Characters

| Id       | Who                                                                                                                                                                     | Voice                                                    |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `marina` | **New.** Tech lead of the API team. She welcomes you, gives you the work and reviews your pull requests (Act 1). She asks before she explains, and never gives the code | Warm, clear, short. Says what works before what does not |
| `nico`   | The other dev of the API team. Wrote most of this code. In Act 1 his honest shortcuts are where each problem is born. In Acts 2 to 5 (old form) he gives the work       | Relaxed, short, says so when it was him                  |
| `caro`   | Support. Opens tickets with what customers see, and closes them                                                                                                         | Quick, concrete, always with a customer behind           |
| `vera`   | **New.** Administration: invoices, refunds, money that came in or did not. Opens tickets too                                                                            | Precise, numbers first, no jargon                        |
| `lucia`  | Tech lead of Plataforma, another team. She keeps the payment accounts. Appears only in Act 5                                                                            | Direct, open to being told no                            |

Marina for `lumen.ts`: `{ id: 'marina', name: 'Marina', title: 'Tech lead · API', initials: 'MA', color: '#5a6fc0' }`. Lucía leads Plataforma. Vera: `{ id: 'vera', name: 'Vera', title: 'Administración', initials: 'VE', color: '#8a6d1f' }`. In Act 1, tickets go to the «Tickets» channel, where Marina answers that somebody is on it, and the work arrives in her private chat. That is the shape of every ticket: report, short answer, private message. In Acts 2 to 5 (old form) all lines go to the speaker's own chat.

### Apps

- **«Editor»** (Act 1): the monorepo on the left, search in the whole project, «Problemas» and «Tests» below, a terminal, and «Cambios»: what changed, the message, commit, push and «Abrir pull request». The pull request opens in the Navegador.
- **«Navegador»** (Act 1): Lumen's store in production (`https://lumen.example`) and in local (`http://localhost:3000`), the pull requests, and the [Wiki](lumen-wiki.md). Bookmarks: «Lumen», «Lumen en local», «Pull requests», «Wiki».
- **«Proyecto» and «Pedidos»** (Acts 2 to 5, old form): the editor with the button **«Guardar y probar»**, «Ver cambios», «Deshacer» and «Volver a la última versión que anduvo»; and what the customer sees and is charged, with the documents and emails that go out.
- **«Charla»** and **«Primer Día»** (goal, hints, map, Manual).

### Settled points of `iterations.md`

| Pending                              | Settled as                                                                                                                                                                              |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Act 1: what the order stores         | `discount` and `total` of that day. The Wiki says so                                                                                                                                    |
| Act 2: too long                      | Estimated at 24 minutes, so its pull request stays. If the blind playtest goes over 25, M2.4 is what goes: no later mission needs it, and `pass-a-function` then opens in the challenge |
| Act 3: planted type                  | Price, label and email are asked apart, and the panel shows one line for each                                                                                                           |
| Act 3: "one edit against three"      | 1 line in 1 file against 4 lines in 3 files (`outputs/costs.txt`)                                                                                                                       |
| Act 4: two words that look alike     | `PENDING` in capitals is the provider's word; `pending` is ours. Every text says whose it is                                                                                            |
| Act 5: Lucía's reason, and the recap | She closes the month and cannot see from which account each charge went out. The recap says what `pending` is and that both providers share a type                                      |
| Which clock                          | Always the customers' time (UTC-3), in the panel and in the pages. The UTC time appears next to it only after M2.1                                                                      |
| Coupons by category                  | They belong to the catalog, not to this project. The Wiki says it in one line                                                                                                           |

---

## 1. Principles and rules of this course

The [teaching principles](../../docs/content/teaching-principles.md) apply. Notes for this course:

1. **What blocks:** `compiles`, `tests-pass` and the behavior checks of the step, and in Act 1 also the checks of the review (the ones with `remark`). **Each mission closes with the review, by the principle:** what is asked works, and Marina approves how it was done. The verdict comes from changing the player's own code and looking at what moves, never from comparing it with ours. The checks of the review never appear in the test panel: only Marina speaks of them, in the pull request. Checks with level `shown` never block: only «Pedidos» shows what they see (Acts 2 to 5).
2. **Costs are not a score.** They compare two versions of the same change. They are files, places and lines, always together.
3. **Reactions.** They are evaluated after each save: first the table of the mission, in its order, then the ones of every act. **Only the first that matches speaks**, and each fires once per mission: if the first one already spoke, that save gets silence. Only `escape-added` leaves its turn once it spoke. A line that names an amount fires only for that amount. Two cases stay silent:
   - With compiler errors nobody writes: the «Problemas» panel explains them. (In Act 1, a pull request with a red CI says it in its own page.)
   - A check whose reason starts with `it breaks:` does not fire a reaction, because the code is probably half written. «Pedidos» shows the error. The exceptions say so (`button-fails`, `card-breaks`).
4. **Numbers and texts** that come from the player's code are written `{así}` and filled with the real value.
5. **Three hints, also in challenges.** Exception to the template: in a course where you write code, one conceptual hint can leave a novice with no way out. Nobody offers them; the player asks.
6. **Applying the solution.** Level 3 has a button outside the story, «Seguir con la versión del equipo». It replaces the whole project with the state of the case named in each mission: its base, the chain of its `from` and its own files. Copying only its files would break a player who used other names. It warns first: «Reemplaza tu proyecto por el del equipo. Si con eso queda resuelto, seguís desde ahí y tu versión no vuelve.» Once the mission closes there is no «Deshacer»: the player's old code would come into the next request with the last one broken again. The half that only puts the failing test can be undone, and says so: «Reemplaza tu proyecto por el del equipo. Lo podés deshacer.» In missions with a `red` project it also replaces `red` with the case's own, or the last check could never pass.
7. **A pull request never changes the player's project.** Both versions are prepared copies. That way a decision never breaks the next mission.
8. **Closings:** a closing plus the next trigger never add up to more than three messages. In Act 1 they do, so the next ticket waits until the closing is read (its last message in front), plus a pause to read it: 45 ms a letter, between 8 and 20 seconds. Meanwhile Primer Día says «Leé lo que te escribieron» in the place of the next mission, and nothing of it is suggested. Whoever does not open the chat gets the ticket after 2 minutes. The whole request comes with its ticket. What had not arrived when the page was closed arrives after a reload.
9. **Entering an act directly** unlocks the Manual entries of the previous ones.
10. **Nobody praises what the player did not do.** The approvals of Act 1 name only what the probe read in the code. Every closing, reaction and count names only what is read in the code or in the results. When nothing can be told apart, the line is neutral. A design that passes and will cost later is told, once, with what it costs.
11. **Each act starts from the team's version**, so the code of one act does not follow the player to the next. A strip over the Project says it from Act 2 on, outside the story, until the player changes something or closes it: «Este acto empieza con la versión del equipo. Si venís del acto anterior, tu código no sigue acá.» Inside an act, the next request always lands on the player's own code.
12. **A prediction is always picked up.** Every option is accepted, and the comparison opens with what the player said: «Dijiste: «{opción}». Mirá qué pasó.» Under it, «Lo que pasó», given in each mission.

### Reactions of every act

In Act 1 Marina says these lines, with the same words. In Acts 2 to 5, Nico.

| Id               | When                                                                                            | Says                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `escape-added`   | The compiler reports a new `any`, `as` or `@ts-ignore`. Once per act                            | Nico: «Con eso el compilador deja de mirar esa línea. Si es a propósito, dale. Si es para que se calle, algo te quería decir.» |
| `old-test-broke` | `tests-pass` fails in a test that passed when the mission started and the player did not change | Nico: «Se cayó un test que ya estaba: «{nombre}». ¿Qué cambió para él?»                                                        |
| `fixed-name`     | An entry point of the Wiki disappeared, or now takes other parameters                           | Nico: «A `{función}` la llama el resto de Lumen con ese nombre y esos datos. Adentro cambiá lo que quieras.»                   |
| `endless-loop`   | The run was stopped by the time limit                                                           | Nico: «Tu código no terminaba nunca y lo corté. ¿Hay algún bucle que no sale?»                                                 |

### Texts of the windows

Written for the old form (Acts 2 to 5). In Act 1 the ones about compiler errors, failures of a check and escapes are the same. «Pedidos», the cost and the strip of the team's version do not appear in it, and the button is only «Guardar»: a save updates «Problemas», «Tests» and the local store, never production. «Tests» does not list what was asked: whoever saves reads «Compila, en tu máquina. Si hace lo que te pidieron, lo ves en la tienda local.»

- Save with everything right: «Anda: compila y pasa lo que se revisa acá.» It never says that everything asked is done: some checks are only shown.
- Save with something missing: «Todavía no. Mirá qué falta en Tests, o el pedido en Pedidos.» Next to the button, «Falta 1» or «Faltan {n}». «{n} problemas» is only for the player's own mistakes: it does not compile, a test that should pass fails, or the code stops halfway.
- Save with the test that shows the bug failing, and the bug still there: «Tu test falla con el error todavía ahí: es lo que buscábamos. Ahora, el arreglo.»
- «Pedidos» after the save that closes a mission: the same orders, with «Pasa lo que se revisa acá. Así sale ahora con tu código.» The ones of the next mission come in when its request is read (in the chat or in Primer Día), or with «Ver los pedidos de lo que sigue».
- «Pedidos», in the list: how many differences are marked. With none, only the amount: nobody says that an order is right, because its price can be wrong in every document.
- A function that the story left to be written: «Todavía no está escrita». It is not an error.
- Compiler errors: «No compila: {n} problemas.» and one line for each (section 8).
- Failure of a check: its label (section 7) and «{lugar}: esperábamos {x} y da {y}.» The place says which cart, document or day it is about. When the cart and the charge do not agree: «Con {carrito}: el carrito dice {x} y se cobran {y}.» Each pair of values is said once.
- Code that throws in «Pedidos»: «Tu código se cortó acá: {mensaje}»
- Escapes: «Le pediste al compilador que no mire {n} líneas. No es un error.»
- Cost: one sentence, only in the missions that give it (**cost**), and only about what the player did since the mission began: «Tocaste {n} archivos.» It speaks of files. Places and lines are only in the comparison of a pull request, with a note under it: «Un lugar es un grupo de líneas seguidas que cambian.»
- A strip when an act starts from the team's version (rule 11).
- Under the last hint, if the player already changed something and no test was seen failing yet: «¿Ya cambiaste otras cosas y no era por ahí? En Proyecto, «Volver atrás» y «Deshacer todo», y empezá desde esta solución.»
- A mission whose code is ready and whose question waits: «Falta tu respuesta en la Charla.» In Primer Día, under the goal, and next to the result of the save.
- The card of a complete act lists its Manual entries as «Lo que viste», not as something the player solved: a design without the principle also gets here.
- `vi.mock`, `vi.spyOn`, `vi.stubGlobal` and the rest that is not here: «Este Vitest no tiene `vi.{nombre}`. Para elegir qué contesta algo de afuera, pasáselo a la función como parámetro. Para la hora, está `vi.setSystemTime`.»
- «Los tests dan lo mismo cualquier día» is not told while some test fails: there is nothing to compare yet.
- «Cambió», in «Pedidos», compares with the last version that worked, not with a save that did not compile.

---

## 2. Prologue: "El equipo API"

- `initial_state`: `base/act1`, in the monorepo `lumen/lumen`, on `main`. `estimated_length`: 4 minutes. `flowsIntoNext`: yes.
- The desktop starts with no open windows. The notebook has everything installed and the repo cloned in `~/lumen`.
- Messages arrive in the private chat with Marina, with the pace of the Docker course: the first one a few seconds after logging in, the others when the chat is open.

### P.1 «Primeros pasos»

- **type:** `tour`
- **trigger**, private chat with Marina:
  1. «¡Hola! Soy Marina, la tech lead del equipo API. ¡Qué bueno que ya estés en Lumen! 👋»
  2. «Somos los que calculamos cuánto sale una compra, la cobramos y armamos los mails y las facturas. Con vos somos tres: Nico es el otro dev, y escribió buena parte de lo que vas a ver.»
  3. «Para arrancar, leé la bienvenida del equipo en la Wiki. Es cortita: https://wiki.lumen.example/api/bienvenida»
- **goal:** «Leé a Marina y la bienvenida del equipo, y abrí el proyecto. Con eso arranca el día.»
- **steps:**

| Id        | Label                                                  | Done when            |
| --------- | ------------------------------------------------------ | -------------------- |
| `chat`    | «Leé los mensajes de Marina en Charla»                 | The chat is read     |
| `wiki`    | «Leé la bienvenida del equipo en la Wiki»              | The Wiki page opened |
| `project` | «Abrí el proyecto en el Editor»                        | The editor opened    |
| `manual`  | «Abrí el Manual: ahí está «¿Qué es SOLID?»» (optional) | Manual tab opened    |

- **hints:**
  1. «Lo que falta está en «Primeros pasos», en Primer Día. Si hacés clic en un paso, se ilumina la app que tenés que abrir.»
  2. «La Wiki se abre con el link que te pasó Marina, o desde los favoritos del Navegador. El proyecto está en el Editor, en el panel de abajo.»
  3. «Hacé clic en el link de Marina: es una página corta, y no hace falta aprenderla. Después abrí el Editor. A la izquierda vas a ver `api`, que es lo nuestro, y `web`, que es de otro equipo. Con eso alcanza para empezar.»
- **manual (from the start):** `what-is-solid`, `reading-this-code`, `how-a-change-ships`, `how-code-is-checked`, `compiler-errors`.

### P.2 «Primeros pasos»

- **type:** `tour`, with no trigger. **goal:** «Contale a Marina cuando estés listo para arrancar.»
- **question** `p-ready`, Marina: «¿Cómo vas? ¿Pudiste leer la Wiki y abrir el proyecto?» One option, «Sí, ya está», correct. Reply, Marina:
  1. «¡Genial! Acá se trabaja así: cambiás el código en tu máquina, lo probás en local y abrís una PR. Yo la reviso y, cuando la mergeás, el CI la lleva a producción.»
  2. «Los pedidos llegan por «Tickets». Ahí están Caro, de Soporte, y Vera, de Administración. Si algo no se entiende, preguntá sin vueltas 🙂»
- **hints:** none. **closing:** none. The first ticket arrives 8 seconds later.
- **map:** the modules of the project with their arrows. Only `orders-api` has a name. The others say «todavía no lo viste», until the player opens the file or a mission gives it its name.

---

## 3. ACT 1: "Decía 40.000" (SRP)

- `title`: «Acto 1: Decía 40.000»
- `objective`: gather what changes for the same reason and separate what does not.
- `knows_after`: sharing a function between files; asking who will request the next change; telling a rule from a fact already stored; taking a change from a ticket to production.
- `initial_state`: `reference/solid/base/act1`.
- `narrative_transition`: none, the same morning as the prologue.
- `estimated_length`: 25 minutes.
- `preview.summary`: «Tu primer día en el equipo API. A una clienta le cobraron más de lo que decía el carrito. Lo arreglás, lo probás en tu máquina y lo defendés en una revisión.»
- `preview.topics`: «Compartir una regla entre archivos», «Qué se junta y qué se separa», «Que te revisen una PR», «SRP».
- `preview.uses`: `import`, `export`.
- `recap`, only for whoever enters the act directly, private chat with Marina:
  1. «¡Hola! Soy Marina, la tech lead del equipo API de Lumen, una tienda online. Calculamos cuánto sale una compra, la cobramos y armamos los mails y las facturas.»
  2. «Los pedidos llegan por «Tickets». Cambiás el código en tu máquina, lo probás en local y abrís una PR. Yo la reviso, y el CI la lleva a producción.»

**The three missions are one idea.** The first asks to join (one rule, three readers), the second to separate (two texts, two owners), and the third to notice alone that something which looks like the rule is not. The name arrives after the second.

**Where each problem is born.** All three are honest shortcuts of Nico: the cap written only in the checkout (December), one function for two documents that looked the same, and an invoice that works out again what the order already knows. They are in the history of the repo, by commit:

| Day       | Who    | Commit                                              |
| --------- | ------ | --------------------------------------------------- |
| 12 August | Nico   | `api: resumen del pedido para el mail y la factura` |
| 21 Sept.  | Nico   | `api: guardar el descuento en el pedido`            |
| 9 Dec.    | Nico   | `api: tope de descuento en el checkout`             |
| 4 January | Marina | `ci: construir y deployar lo que se mergea a main`  |
| 7 January | Nico   | `api: decir cuánto se ahorró en el mail de compra`  |

### How a mission closes

The same six steps in the three missions. `reference/solid/checks` decides steps 3 and 5.

1. The ticket arrives in «Tickets». Marina answers there and then writes in private.
2. The player changes the code. With the local environment on, `http://localhost:3000` shows what the saved code does. Production does not change.
3. They commit, push and open the pull request, from the editor or its terminal. The CI runs «Tipos», «Tests» and «Build».
4. Marina reads it («Marina está leyendo tu código…», a few seconds). With a red CI nobody reads: the page shows the log and, next to it, where to look (the first two rows of the table). **First, if it works:** with the first check of behavior that fails, one general comment (table «What Marina writes when it does not work yet»). **Then the design:** the first remark of the step, on the line it names.
5. With both right, she asks her question if it is due, and approves.
6. The player merges. The CI deploys, production changes, and whoever opened the ticket closes it.

**Rule: each mission closes with the review, and the review looks at the principle.** Working is not enough, and no design is compared with ours: each remark comes from changing one thing in the player's own code and looking at what else moves. Whatever shape passes, passes.

- A new push to the same pull request asks for another review, and nothing else does. The count of times is by reason and by mission: a different mistake starts from its first text.
- The pull request asks for changes with one remark at a time, the first in the order of the checks.
- With changes requested, the summary is: «Te dejé un comentario en la línea.» The second time: «Cerca. Mirá el comentario.» From the third: «Vamos de nuevo, con más detalle.»
- When approved: «Aprobada 👏 Mergeala cuando quieras.»
- If the player did not ask for a review with the local environment on, nothing stops them.

**The pull request.** Title: the message of the last commit. The description is already written, and may be changed or left:

> **Ticket:** #1187
>
> **Qué cambia:**
>
> **Cómo lo probé:**

The editor suggests a branch and an example of a message, once the ticket arrived:

| Ticket | Branch                     | Message                                      |
| ------ | -------------------------- | -------------------------------------------- |
| #1187  | `api/1187-carrito`         | `api: el carrito dice lo que se cobra`       |
| #1192  | `api/1192-factura`         | `api: la factura dice «Descuento»`           |
| #1195  | `api/1195-facturas-viejas` | `api: corregir el descuento de las facturas` |

**Two asides,** at the end of a review, each one once in the act. They stop nothing: «¿La viste andando en local? Con `npm run dev` ves lo mismo que yo, sin esperarme.», if the store was never up and `no-local` did not speak; and «En «Cómo lo probé» no pusiste nada. Con una línea alcanza, y me ayuda a revisar.»

**The day.** The first ticket comes at 9:05, the second at 12:20 and the third at 15:40: the clock moves when the ticket arrives. It stays if the player already began to work.

The page goes by itself to each new review and to the deploy. After merging, in the pull request: «Deploy listo: `lumen-api:{sha}` está en producción.»

### The pages of the store

The same addresses in production (`https://lumen.example`, the code that was deployed) and in local (`http://localhost:3000`, the code saved, only while the environment runs). The local one uses last night's copy of the production database, so the links of a ticket open the same cart. Data: `reference/solid/checks/act1-store.ts`.

| Page                       | What it shows                                                                                                                    | From the code of the player     |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `/carrito/7f3k`            | Ana's cart: 2 Lámpara, VERANO20, subtotal, discount and total. «Este carrito ya se compró: pedido 2071, y se cobraron $ 45.000.» | `viewCart`                      |
| `/pedidos/2071`            | Ana's purchase as it was saved: discount $ 5.000, «Se cobró $ 45.000»                                                            | Stored. A new one, `placeOrder` |
| `/admin/pedidos/2071/mail` | The purchase email of an order of these days: a preview                                                                          | `confirmationFor`               |
| `/admin/facturas`          | The list: order, day, customer and total charged                                                                                 | Stored                          |
| `/admin/facturas/<id>`     | An invoice. They are not kept: each one is written when somebody opens it                                                        | `invoiceFor`                    |

- In production the cart of a customer is only to look at. In local it has «Comprar con la tarjeta de prueba», which makes a new order with the player's code and shows it: number from 2072, today, what was charged, and links to its email and invoice. Stopping the environment takes those orders away.
- `/admin` opens with the player's Lumen user, in both. The invoice and the email of an order are two tabs of one page: «Se arma cada vez que alguien la abre.» and «Vista previa: el mail de una compra como esta, con este código.» The emails of November and December are not shown: «Ese mail salió el 12/11/2026, con la compra, y no se guarda copia.»
- A bar of the team says «PRODUCCIÓN» or «LOCAL», and goes to the same page of the other.
- With the environment off, `localhost:3000` answers «No se puede acceder a este sitio», `ERR_CONNECTION_REFUSED`. With code that does not compile, it keeps the last version that did, with the strip «Tu código no compila: esto es lo último que andaba.»
- Code that throws: the page says «Error 500», and the terminal, the message and its line.

| Order | Day        | Customer      | Purchase                      | Discount | Charged  |
| ----- | ---------- | ------------- | ----------------------------- | -------- | -------- |
| 1893  | 12/11/2026 | Julián Paz    | 2 Lámpara at 25.000, VERANO20 | $ 10.000 | $ 40.000 |
| 1907  | 27/11/2026 | Bar El Faro   | 3 Silla at 20.000, VERANO20   | $ 12.000 | $ 48.000 |
| 1931  | 30/11/2026 | Lola Vega     | 1 Manta at 30.000, no coupon  | $ 0      | $ 30.000 |
| 1985  | 22/12/2026 | Pablo Sosa    | 2 Taza at 5.000, VERANO20     | $ 2.000  | $ 8.000  |
| 2064  | 11/01/2027 | Estudio Norte | 4 Silla at 20.000, VERANO20   | $ 5.000  | $ 75.000 |
| 2071  | 13/01/2027 | Ana Ríos      | 2 Lámpara at 25.000, VERANO20 | $ 5.000  | $ 45.000 |

The cap started on 9 December. Julián and Ana bought the same with the same coupon: the challenge lives on that difference.

### M1.1 «Me cobraron de más»

- **type:** `repair`. **step:** `act1/cart`.
- **trigger**, in «Tickets»:
  1. Caro: «Ticket #1187: Ana Ríos compró con el cupón VERANO20. El carrito le decía $ 40.000 y le cobramos $ 45.000. Está enojada 😬 Dejo la captura y el link: https://lumen.example/carrito/7f3k»
     Attached, `carrito-ana.png`: her cart on a phone, with «Total $ 40.000», and under it the message of her card: «Compra en LUMEN por $ 45.000».
  2. Marina: «Gracias, Caro. Ya lo estamos mirando.»
- **trigger**, private chat with Marina:
  1. «Este es para vos 🙂 El cobro está bien: en diciembre Ventas pidió un tope de $ 5.000 por cupón. Nico lo puso en el checkout, pero el carrito hace su propia cuenta y quedó sin tope.»
  2. «Arreglá el carrito. Para probar, levantá la tienda en tu máquina: `npm run dev` en la terminal del Editor. Tocá tranqui, usa una copia de la base de producción.»
  3. «Mirá ahí el carrito de Ana y, cuando esté bien, abrí la PR. Yo la reviso. Si nunca abriste una, en el Manual está «Cómo llega un cambio a producción».»
- **goal:** «Que el carrito de Ana diga lo que se le cobra, y que Marina apruebe tu cambio.»
- **steps shown in Primer Día**, ticked by what happens, in any order: «Levantá la tienda en tu máquina», «Arreglá el carrito y miralo en local», «Abrí la PR», «Marina la aprueba», «Mergeala».
- **new_concepts:** sharing a rule between files; the way of a change to production.
- **base_code:** `api/src/cart/cart-summary.ts`, `api/src/checkout/create-order.ts`. `api/src/orders/order-summary.ts` already asks the checkout for the discount: it is the example at hand.
- **validation:** `compiles`, `tests-pass`, `charge-keeps-the-cap`, `cart-equals-charge`, `cart-adds-up`, `documents-are-unchanged`, and in the review `rule-in-one-place`.
- **Accepted designs:** `exported-from-the-checkout`, `shared-rule`, `checkout-uses-cart`, `cart-asks-the-order`, `cap-in-each-coupon`, `written-another-way`, `old-copy-left` (approved, with a detail).
- **Changes requested:** the cap written twice, in any way (`cap-twice`: `copied-cap`, `copied-function`, `copied-with-if`, `shared-only-by-the-cart`, `documents-keep-the-old-one`, `two-copies-in-one-file`), or written once with the sum made twice (`sum-twice`: `shared-cap-copied-sum`, `cap-applied-twice`).
- **How `rule-in-one-place` decides.** It takes each number of the player's code, one at a time, and changes it (5.000 becomes 8.000); then each place where the cap is applied. After each change it buys two carts and compares four discounts: cart, charge, email and invoice. If a change reaches some and not others, the rule is in two places. It also looks at how many functions make a sum with `percent`, and who uses each.
- **question** `m11-why`, in the pull request, before approving, **only if no design remark was made in this mission**. Whoever copied first already lived it. Marina: «Una pregunta antes de aprobar. Copiar el tope en el carrito también cerraba el ticket. ¿Por qué no conviene?»

| Option                                                           |     | Reply                                                                                                                                         |
| ---------------------------------------------------------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| «El próximo cambio de Ventas habría que hacerlo en dos archivos» | ✔   | Marina: «Eso. Y el que lo haga puede no saber que son dos. Así nació este ticket.»                                                            |
| «Con dos topes, el descuento se aplicaría dos veces»             |     | Marina: «No: cada uno hace su cuenta, y Ana vería los mismos $ 45.000. Hoy las dos formas dan lo mismo. ¿Y el día que Ventas pida otro tope?» |
| «Dos partes del código que se parecen siempre hay que juntarlas» |     | Marina: «Siempre no, ya te va a tocar un caso al revés. En este, ¿qué pasa el día que Ventas pida otro tope?»                                 |

- **reactions**, private chat with Marina, once each:

| Id          | When                                                                                                                | Says                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `only-prod` | The player looks at Ana's cart in production after a save that fixes it, before merging                             | «En producción sigue lo de antes: tu cambio todavía está en tu máquina. Miralo en local: http://localhost:3000/carrito/7f3k» |
| `no-local`  | 90 s after the first save, with the environment never on and no pull request                                        | «¿Lo viste andando? Levantá la tienda en local y abrí el link del ticket con `localhost:3000` en lugar de `lumen.example`.»  |
| `not-sent`  | The behavior is right, and 90 s go by with no pull request. Never together with `no-local`: its 90 s start after it | «Si ya te cierra en local, commiteá, pusheá y abrí la PR. Está todo en Cambios, en el Editor.»                               |

- **hints:**
  1. «El checkout ya hace bien la cuenta. ¿Hace falta escribirla otra vez, o el carrito se la puede pedir?»
  2. «La regla completa es `couponDiscount`, en `api/src/checkout/create-order.ts`. `api/src/orders/order-summary.ts` ya la usa: con un `import` arriba y una llamada. Para ver el carrito de Ana en local, abrí el link del ticket con `localhost:3000` en lugar de `lumen.example`.»
  3. «Si copiaste el tope o la cuenta, sacalos primero. En `api/src/cart/cart-summary.ts` importá `couponDiscount` de `'../checkout/create-order'` y dejá `const discount = couponDiscount(cart)`. Así el carrito no sabe cuánto es el tope: se entera solo cuando cambie.»
- **solution (button):** `act1/cart/exported-from-the-checkout`. It leaves the code in the player's branch: the pull request is still theirs to open.
- **comparison,** after approving, in the pull request, before the button to merge and signed by Primer Día: «¿Y si mañana Ventas sube el tope a $ 8.000?» In each version we change the fewest lines that make the charge right for any purchase (`raiseTheCap` in `checks/act1-design.ts`: with the cap in each coupon they are two), show them, and run it with Ana's cart:

| Column                                                                                                                                                                                  | Cart     | Charge   | Under it                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------- | ------------------------------------------------------------- |
| «Tu versión»                                                                                                                                                                            | $ 42.000 | $ 42.000 | «El carrito y el cobro dicen lo mismo.»                       |
| «Con el tope copiado en el carrito». If one of theirs was sent back and gives this: «Tu primera versión», or «Una versión tuya de antes» when it was not the first one that Marina read | $ 45.000 | $ 42.000 | «El cobro cambió y nadie se acordó del carrito. Otro ticket.» |

- **closing**, after the deploy:
  1. Caro, in «Tickets»: «¡Ya lo veo bien! El carrito de Ana dice $ 45.000. Le expliqué lo del tope y le pedí disculpas. Cierro el #1187 ✅»
  2. Nico, in private: «El tope lo puse yo en diciembre 🤦 No sabía que el carrito hacía la cuenta por su lado. ¡Gracias!»
- **world effect:** the Wiki's line on coupons gains «con un tope de $ 5.000».
- **manual:** `one-rule-many-copies`, on opening the mission's first review, whatever it says.
- **map:** `cart`, `checkout`, `coupons` and `order-summary` get their names. Each file with a sum of the coupon has the badge «regla del cupón».

### M1.2 «La factura dice ¡Ahorraste!»

- **type:** `repair`. **step:** `act1/invoice`. On the player's own code.
- **trigger**, in «Tickets»:
  1. Vera: «Hola, soy Vera, de Administración. Ticket #1192: Estudio Norte nos devolvió una factura que dice «¡Ahorraste $ 5.000!». Su contador necesita que diga «Descuento: $ 5.000». Es esta: https://lumen.example/admin/facturas/2064»
  2. Marina: «Lo vemos, Vera.»
- **trigger**, private chat with Marina:
  1. «La semana pasada Ventas pidió ese texto para el mail de compra. Salió también en las facturas, porque Nico usa una sola función para los dos: se veían iguales.»
  2. «El mail queda como está, que a Ventas le funciona. En la factura va lo que pide Vera. Mirá los dos en local antes de abrir la PR.»
- **goal:** «Que la factura diga «Descuento», que el mail siga diciendo «¡Ahorraste!», y que Marina apruebe tu cambio.»
- **steps shown in Primer Día**, as in M1.1: «Arreglá la factura y mirala en local», «Mirá en local que el mail siga igual», «Abrí la PR», «Marina la aprueba», «Mergeala».
- **new_concepts:** two things that look the same and have different owners. The name SRP arrives at the close.
- **base_code:** `api/src/orders/order-summary.ts`, `api/src/emails/order-confirmed.ts`, `api/src/invoices/invoice.ts`.
- **validation:** `compiles`, `tests-pass`, `invoice-says-discount`, `email-keeps-its-text`, `rest-of-the-documents`, `prices-are-unchanged`, and in the review `each-text-apart` and `rule-in-one-place`. A minus sign before the amount is accepted, and the line may be missing when there was no discount.
- **Accepted designs:** `discount-apart`, `each-one-writes-all`, `two-functions-in-one-file`, `text-passed-in` (each document brings its line written), `reads-the-order-already`, `on-exported-from-the-checkout`.
- **Changes requested:** both texts reached through one shared function (`two-texts`: `flag`, `table-of-texts`, `chooses-the-function`), one of the texts inside something the other document also goes through (`one-text`: `fixed-afterwards`, `default-text`, `from-the-email`), or the rule of the coupon copied again on the way (`copied-again`: `invoice-copies-the-rule`).
- **How `each-text-apart` decides.** It follows, from `confirmationFor` and from `invoiceFor`, every function and constant that each one uses. What both use may not contain «¡Ahorraste» nor «Descuento». Products and total may stay shared: nobody asked for them to differ.
- **question** `m12-why`, in the pull request, before approving, only if no design remark was made in this mission. Marina: «Antes de aprobar: con un `if` adentro de la función que compartían también quedaba. ¿Qué problema seguía?»

| Option                                                         |     | Reply                                                                                                                        |
| -------------------------------------------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------- |
| «Ventas y Administración seguirían cambiando la misma función» | ✔   | Marina: «Eso. Hoy es un texto. Mañana uno de los dos pide otra cosa, y al otro le cambia algo que no pidió.»                 |
| «La factura seguiría diciendo «¡Ahorraste!» en algunos casos»  |     | Marina: «Con el `if` bien puesto, no: cada uno dice lo suyo. Pensá en el próximo pedido. ¿Quién va a tocar esa función?»     |
| «Un `if` hace que el código sea más lento y difícil de leer»   |     | Marina: «Uno solo casi no se nota. Lo que me preocupa es quién pide lo que hay de cada lado. ¿Quién va a tocar esa función?» |

- **reactions:** the ones of M1.1 that did not speak yet, with the page of this ticket (`/admin/facturas/2064`). And, private chat with Marina, once:

| Id          | When                                                                                         | Says                                                                                                |
| ----------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `email-too` | Three saves in a row with `email-keeps-its-text` failing and `invoice-says-discount` passing | «La factura ya está, pero mirá el mail en local: también cambió. ¿Desde dónde se escriben los dos?» |

- **hints:**
  1. «¿Quién pide los cambios del texto del mail, y quién los de la factura? Buscá qué función están usando los dos.»
  2. «Es `orderSummary`, en `api/src/orders/order-summary.ts`: escribe los productos, el descuento y el total. Los productos pueden seguir compartidos. La línea del descuento, que la escriba cada documento en su archivo.»
  3. «Si probaste con un `if` o una opción, deshacelo. En `order-summary.ts` dejá solo los productos. En `order-confirmed.ts` agregá después «¡Ahorraste…!» y el total, y en `invoice.ts`, «Descuento: …» y el total. Así, lo que pide uno no le cambia nada al otro.»
- **solution (button):** `act1/invoice/discount-apart`, or `on-exported-from-the-checkout` for whoever left the rule in the checkout: nothing else of theirs moves.
- **comparison,** in the same place: «¿Y si mañana Ventas suma una línea al mail?» They ask for «Invitá a alguien y ganan los dos.» under «¡Ahorraste…!». In each version we write it right there, with nothing else (`addASalesLine`), and run it:

| Column                                                        | The email | The invoice       | Under it                                                          |
| ------------------------------------------------------------- | --------- | ----------------- | ----------------------------------------------------------------- |
| «Tu versión»                                                  | «La dice» | «Sigue igual»     | «La factura no se entera.»                                        |
| «Con un `if` en la función compartida», or theirs, as in M1.1 | «La dice» | «También la dice» | «Salió en las facturas. Hacía falta acordarse de otra condición.» |

Changing only the words of «¡Ahorraste!» would not show it: with an `if` in its place, the invoice is safe that day.

- **closing**, after the deploy:
  1. Vera, in «Tickets»: «Ahora sí: el contador la aceptó. Cierro el #1192 ✅»
  2. Marina, in private: «Fijate que hiciste dos cosas opuestas. La cuenta del cupón quedó en un solo lugar, porque cuando Ventas la cambia tiene que cambiar para todos.»
  3. Marina, in private: «Los textos los separaste, porque uno lo pide Ventas y el otro, Administración. Mirar quién pide cada cambio tiene nombre: SRP. Está en el Manual 🙂»
- **manual:** `srp`.
- **map:** each module gets a tag with who asks for its changes: `cart`, `checkout`, `coupons` and `emails`, «Ventas»; `invoices`, «Administración». What both use has none: after this mission it only says what nobody asked to be different.

### Act 1 challenge «No suma»

- **id:** `M1.challenge`. **type:** `challenge`, unguided. **step:** `act1/challenge`. On the player's own code.
- **trigger**, in «Tickets»:
  1. Vera: «Ticket #1195: estoy cerrando noviembre y hay facturas que no suman. La 1893 tiene $ 50.000 en productos, $ 5.000 de descuento y un total de $ 40.000.»
  2. Vera: «Las de este mes cierran bien. Te dejo la lista: https://lumen.example/admin/facturas»
- **trigger**, private chat with Marina:
  1. «Este miralo vos de punta a punta. Cuando lo tengas, mandame la PR.»
- **goal:** «Que todas las facturas cierren, las de noviembre y las de ahora, con un cambio que Marina apruebe.»
- Nobody says the cause, and the messages do not name a rule or a date. Mission 2 leads here: the player just wrote, in the invoice, the line that is wrong.
- **new_concepts:** a rule in force against a fact already stored.
- **trap:** the rule was just gathered in one place, and it looks right to use it for the invoice too.
- **validation:** `compiles`, `tests-pass`, `invoice-total-is-unchanged`, `invoice-says-what-was-charged`, `email-keeps-its-text`, `prices-are-unchanged`, and in the review `invoice-remembers` and `rule-in-one-place`.
- **Accepted designs:** `stored-discount`, `from-the-total`, `stored-in-both`, `on-text-passed-in`, `on-exported-from-the-checkout`.
- **Changes requested:** the date chooses the rule (`date-chooses`: `date-condition`, `whole-rule-by-date`), the invoice still follows the rule of today by another way (`today-rules`: `date-in-the-rule`, `when-it-does-not-add-up`), or the old rule is written in it (`old-rule-kept`: `old-rule-for-old-orders`).
- **How `invoice-remembers` decides.** It takes two orders already paid, Ana's and November's, and changes each number of the player's code and the name of the coupon, one at a time, as Sales would. The discount of those two invoices may not move.
- **hints:**
  1. «Por la compra 1893 se cobraron $ 40.000 y los productos valían $ 50.000. ¿Cuánto se descontó ese día? ¿De dónde saca la factura el número que muestra?»
  2. «La factura vuelve a calcular el descuento con la regla de hoy, y en noviembre no había tope. Mirá en `api/src/orders/types.ts` qué guarda un `Order` del día en que se hizo.»
  3. «Si agregaste una fecha o una cuenta con la regla vieja, sacala. En la línea «Descuento» de la factura usá `order.discount`, en lugar de calcularlo. Es lo que se descontó ese día, y sigue igual aunque Ventas cambie el cupón.»
- **solution (button):** `act1/challenge/stored-discount`, or `on-exported-from-the-checkout` for the same reason. In the other version of the challenge there is no button.
- **comparison,** in the same place: «¿Y si mañana Ventas sube el tope a $ 8.000?», with the invoice of Ana, who already paid $ 45.000. The other side is always of the player's own project:

| Column                                                                                      | The invoice says                   | Under it                                                                                       |
| ------------------------------------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------- |
| «Tu versión»                                                                                | Descuento $ 5.000 · Total $ 45.000 | «Lo que se cobró no cambia.»                                                                   |
| Theirs that was sent back, as in M1.1. If there is none, «Como estaba antes de este ticket» | Descuento $ 8.000 · Total $ 45.000 | «Otra factura que no suma.» With a date that chooses the rule, also «Faltó agregar una fecha.» |

- **closing**, after the deploy:
  1. Vera, in «Tickets»: «Noviembre cierra entero, y enero también. Cierro el #1195 ✅ ¡Gracias!»
  2. Nico, in private: «La cuenta de la factura la escribí cuando el pedido todavía no guardaba el descuento. Después empezó a guardarlo y nadie volvió a mirar la factura.»
- **manual:** `stored-or-worked-out`.
- **map:** the arrow from `invoices` to the rule of the coupon disappears. While it is there, it says «lo pide otra gente».

**If it was already right.** Whoever read `order.discount` in mission 2 (or before) has nothing to repair: every check of the step passes when it begins. Then the ticket would be false, so another version of the challenge opens, with no pull request:

- **trigger**, in «Tickets», Vera: «Estoy cerrando noviembre y tengo una duda. Hasta hoy la factura 1893 decía $ 5.000 de descuento y no sumaba. Recién la abrí, dice $ 10.000 y cierra. ¿Qué tocaron? ¿Y las otras de noviembre?»
- **trigger**, private chat with Marina: «Que ahora cierre es por tu cambio en la factura, y ese ticket pedía otra cosa 👀 Antes de contestarle, fijate si cierran todas: abrí las tres de noviembre y una de enero. https://lumen.example/admin/facturas»
- **goal:** «Comprobá si cierran todas las facturas, y contale a Marina por qué.»
- **steps shown in Primer Día:** «Abrí las tres facturas de noviembre», «Abrí una de enero».
- **question** `m1c-why`, once they opened them, Marina: «¿Viste? Cierran todas. ¿Por qué ahora sí? Contame, así le contesto a Vera.»

| Option                                                             |     | Reply                                                                                                                                 |
| ------------------------------------------------------------------ | --- | ------------------------------------------------------------------------------------------------------------------------------------- |
| «La factura ahora usa lo que se cobró ese día, no la regla de hoy» | ✔   | Marina: «Exacto: la factura lee lo que se cobró ese día. En noviembre no había tope, y con la regla de hoy la cuenta daba otra cosa.» |
| «El tope de $ 5.000 dejó de aplicarse a las compras de noviembre»  |     | Marina: «La regla no sabe de fechas: es una sola, con su tope. ¿De dónde saca ahora la factura el descuento?»                         |
| «La copia de la base trajo de nuevo los datos de noviembre»        |     | Marina: «La copia vive en tu máquina, y Vera miró producción. Los datos son los mismos. ¿Qué cambió en la factura?»                   |

- **hints:**
  1. «Los datos del pedido no cambiaron. Cambió de dónde saca la factura el descuento.»
  2. «Abrí tu factura y buscá la línea «Descuento». ¿El número se calcula con el cupón, o sale del pedido?»
  3. «Tu factura lee lo que el pedido guardó el día de la compra. Antes hacía la cuenta de nuevo, con el tope de hoy. Respuesta: «La factura ahora usa lo que se cobró ese día, no la regla de hoy».»
- The Manual is the same. There is no comparison, because there is no pull request to put it in. The closing is the same, but Vera says: «Ahora entiendo. Noviembre cierra entero, y enero también. Cierro el #1195 ✅ ¡Gracias!»

### Act 1 closing

Private chat with Marina:

1. «El carrito pregunta cuánto se descuenta hoy. La factura, cuánto se descontó ese día. El día de la compra dan lo mismo, y por eso es fácil mezclarlos.»
2. «Tres tickets en tu primer día, y los tres en producción. Mañana seguimos 👏»

### What Marina writes in the review

The text of each remark, copied in `reference/solid/checks/comments.ts`: the capture fails if they differ. It goes on the line that the probe gives. `{otro}` is another place (`` `api/src/checkout/create-order.ts` `` or «la línea 14 de este archivo»), `{función}` a name of the player's code, and `{dueño}` and `{monto}` what the probe found. Each paragraph is a line of the table.

| Remark          | Time | Paragraph                                                                                                                                                                        |
| --------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cap-twice`     | 1    | «Anda: todos dicen lo que se cobra. Pero ahora el tope está escrito acá y también en {otro}.»                                                                                    |
|                 |      | «Así nació este ticket: se cambió un lugar y nadie se acordó del otro. Cuando Ventas pida otro tope, vuelve a pasar.»                                                            |
|                 |      | «Dejá la regla entera en un solo lugar, con la cuenta y el tope juntos, y que los demás se la pidan.»                                                                            |
|                 | 2    | «Sigue habiendo dos topes: este y el de {otro}.»                                                                                                                                 |
|                 |      | «Hacé la prueba: poné 8000 en uno solo, guardá y comprá ese carrito en local. Entre el carrito, el cobro y la factura, alguno va a decir otra cosa. Después dejalo como estaba.» |
|                 |      | «Lo que busco es que con cambiar un lugar alcance.»                                                                                                                              |
|                 | 3    | «Vamos con más detalle: elegí cuál de los dos lugares se queda con la regla entera, este o {otro}.»                                                                              |
|                 |      | «En el que no elijas, borrá el número y la cuenta, y pedile el descuento a esa función. En el Manual, «Una regla, varias copias» muestra cómo se comparte.»                      |
| `sum-twice`     | 1    | «Anda: todos dicen lo que se cobra. Pero la cuenta del cupón se hace acá y también en {otro}.»                                                                                   |
|                 |      | «Si Ventas cambia la forma de calcularlo, hay que acordarse de las dos. Así nació este ticket.»                                                                                  |
|                 |      | «Que la cuenta entera, con el tope adentro, esté en un solo lugar.»                                                                                                              |
|                 | 2    | «El tope es solo una parte de la regla. También están el porcentaje y cómo se aplican juntos, y eso sigue acá y en {otro}.»                                                      |
|                 |      | «Lo que busco es una sola función que reciba la compra y devuelva cuánto se descuenta.»                                                                                          |
|                 | 3    | «Vamos con más detalle: elegí una sola función para toda la cuenta, con el porcentaje y el tope adentro.»                                                                        |
|                 |      | «En los demás lugares no se calcula nada: se le pide a esa función el descuento ya hecho.»                                                                                       |
| `copied-again`  | 1    | «Lo que pidieron anda. Pero ahora la cuenta del cupón está hecha acá y también en {otro}.»                                                                                       |
|                 |      | «Es lo que le pasó a Ana: cuando Ventas cambie la regla, alguien se va a tener que acordar de los dos lugares.»                                                                  |
|                 |      | «Que la haga uno solo.»                                                                                                                                                          |
|                 | 2    | «Sigue habiendo dos cuentas del mismo cupón: esta y la de {otro}. Hoy dan igual.»                                                                                                |
|                 |      | «¿Hace falta hacerla acá, o alcanza con pedirle el resultado a quien ya la hizo?»                                                                                                |
|                 | 3    | «Vamos con más detalle: borrá la cuenta de uno de los dos lugares y pedile el descuento a la función que queda.»                                                                 |
| `two-texts`     | 1    | «La factura ya dice «Descuento» y el mail quedó igual. Bien ahí.»                                                                                                                |
|                 |      | «Pero los dos siguen pasando por `{función}`, y de ahí salen los dos textos. El próximo pedido de Ventas toca lo mismo que usan las facturas.»                                   |
|                 |      | «Separá lo que pide cada uno: que ninguno tenga que pasar por el texto del otro.»                                                                                                |
|                 | 2    | «El mail y la factura todavía entran por `{función}`, y adentro se decide cuál de los dos textos va.»                                                                            |
|                 |      | «Imaginate que mañana Vera pide otra línea y Ventas, un emoji. ¿Cuántas condiciones más entran acá?»                                                                             |
|                 |      | «La línea del descuento tendría que estar del lado de cada documento.»                                                                                                           |
|                 | 3    | «Vamos con más detalle. Sacá de `{función}` la línea del descuento, sin condición ni opción que la reemplace.»                                                                   |
|                 |      | «Después, el mail escribe la suya y la factura, la suya. Lo que nadie pidió distinto puede seguir compartido.»                                                                   |
| `one-text`      | 1    | «La factura y el mail ya dicen lo que tienen que decir.»                                                                                                                         |
|                 |      | «Pero los dos pasan por `{función}`, que tiene escrito el texto de {dueño}. Cuando {dueño} lo cambie, hay que revisar también {otro}.»                                           |
|                 |      | «Ese texto tendría que estar solo del lado de quien lo pide.»                                                                                                                    |
|                 | 2    | «Sigue estando acá: es el texto de {dueño}, adentro de algo que también usa {otro}.»                                                                                             |
|                 |      | «Quien venga a cambiarlo va a tener que revisar los dos documentos, aunque le hayan pedido uno solo.»                                                                            |
|                 | 3    | «Vamos con más detalle: sacá esta línea de `{función}` y escribila en el documento que la necesita.»                                                                             |
|                 |      | «El otro documento escribe la suya. Lo que nadie pidió distinto puede seguir compartido.»                                                                                        |
| `date-chooses`  | 1    | «Las facturas viejas ya cierran. Pero acá la fecha decide con qué regla se calcula.»                                                                                             |
|                 |      | «Si alguien cambia el número del tope sin agregar otra fecha, cambian facturas ya cobradas. Lo probé con {monto}: la de Ana pasó a descontar {monto}.»                           |
|                 |      | «Lo que ya se cobró no tendría que depender de la regla.»                                                                                                                        |
|                 | 2    | «Sigue dependiendo de la fecha: cada cambio de Ventas va a necesitar una más, y alguien que se acuerde de agregarla.»                                                            |
|                 |      | «La factura no pregunta cuánto se descuenta. Pregunta cuánto se descontó. ¿Quién lo sabe?»                                                                                       |
|                 | 3    | «Vamos con más detalle: el día de la compra ya se hizo esta cuenta, y el resultado se guardó.»                                                                                   |
|                 |      | «Mirá qué datos tiene un `Order` en `api/src/orders/types.ts`. Con eso no hace falta ni la fecha ni la regla.»                                                                   |
| `today-rules`   | 1    | «Las facturas viejas ya cierran. Pero acá la factura sigue calculando el descuento con la regla del cupón.»                                                                      |
|                 |      | «Si alguien cambia el número del tope, cambian facturas ya cobradas. Lo probé con {monto}: la de Ana pasó a descontar {monto}.»                                                  |
|                 |      | «Lo que ya se cobró no tendría que depender de la regla.»                                                                                                                        |
|                 | 2    | «Todavía se calcula. Mientras la factura use la regla, quien toque la regla puede cambiarle el pasado.»                                                                          |
|                 |      | «La factura no pregunta cuánto se descuenta. Pregunta cuánto se descontó. ¿Quién lo sabe?»                                                                                       |
|                 | 3    | «Vamos con más detalle: el día de la compra ya se hizo esta cuenta, y el resultado se guardó.»                                                                                   |
|                 |      | «Mirá qué datos tiene un `Order` en `api/src/orders/types.ts`. Con eso no hace falta la regla.»                                                                                  |
| `old-rule-kept` | 1    | «Las facturas viejas ya cierran. Pero para algunas se vuelve a hacer la cuenta acá, con una regla que ya no existe.»                                                             |
|                 |      | «Cuando un cupón cambie o se borre, esas facturas van a decir otra cosa.»                                                                                                        |
|                 |      | «Una compra ya hecha no tendría que cambiar por nada de eso.»                                                                                                                    |
|                 | 2    | «Sigue habiendo una cuenta para las compras viejas. Hoy da bien porque conocemos esa regla.»                                                                                     |
|                 |      | «La factura no pregunta cuánto se descontaría. Pregunta cuánto se descontó. ¿Quién lo sabe?»                                                                                     |
|                 | 3    | «Vamos con más detalle: el día de la compra ya se hizo esta cuenta, y el resultado se guardó.»                                                                                   |
|                 |      | «Mirá qué datos tiene un `Order` en `api/src/orders/types.ts`. Sirve igual para las viejas y para las nuevas.»                                                                   |

**When she approves,** on the line where the rule, the text or the stored value is. `left-behind` goes next to `rule-approved` and blocks nothing.

| Remark                  | Paragraph                                                                                                                    |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `rule-approved`         | «La cuenta del cupón está en un solo lugar, `{función}`, y de ahí sale lo que dicen todos.»                                  |
|                         | «Cuando Ventas cambie la regla, el carrito, el cobro, el mail y la factura se enteran juntos.»                               |
| `left-behind`           | «Un detalle, que no frena nada: `{función}` quedó acá y ya no la usa nadie. Si la borrás, el próximo no se confunde.»        |
| `texts-approved`        | «El mail y la factura ya escriben cada uno lo suyo.»                                                                         |
|                         | «Ventas puede cambiar su texto cuando quiera, y esta línea no se entera.»                                                    |
|                         |                                                                                                                              | «Si te quedaron líneas parecidas en los dos, acá está bien. La cuenta del cupón era una sola regla, para todos. Estos textos los pide gente distinta, y van a cambiar por separado.» |
| `texts-approved-common` | «Cada documento escribe su línea del descuento, y lo que nadie pidió distinto sigue junto en `{función}`.»                   |
|                         | «Ventas puede cambiar su texto cuando quiera, y esta línea no se entera.»                                                    |
|                         |                                                                                                                              | «Si te quedaron líneas parecidas en los dos, acá está bien. La cuenta del cupón era una sola regla, para todos. Estos textos los pide gente distinta, y van a cambiar por separado.» |
| `invoice-reads-it`      | «La factura lee lo que se guardó ese día. Ventas puede cambiar el cupón mil veces, y lo que ya se cobró queda como fue.»     |
| `invoice-works-it-out`  | «La factura saca el descuento de lo que se cobró ese día, sin preguntarle a la regla de hoy. Lo que ya pasó queda como fue.» |
| `email-asks-the-rule`   |                                                                                                                              | «Lo anoto para más adelante, no frena nada: el mail sigue calculando el descuento con la regla del cupón. Hoy está bien, porque sale el mismo día de la compra.»                     |
| `approved`              | «El carrito y el cobro dicen lo mismo, y si cambia la regla cambian juntos.»                                                 |

### What Marina writes when it does not work yet

One general comment, with the first check that fails, in the order of the step. Under it, what was tried, with its cart or its document: «En la factura 1893, esperábamos $ 10.000 y da $ 5.000.» With `compiles` or `tests-pass` she does not review: the CI is red, and the page itself says those two lines under the log.

| Check                           | Marina                                                                                                                                                |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compiles`                      | «El CI quedó en rojo: no compila. En el editor, en Problemas, está la línea.»                                                                         |
| `tests-pass`                    | «El CI quedó en rojo: hay un test que no pasa. Miralo antes de que lo revise.»                                                                        |
| `charge-keeps-the-cap`          | «Levanté tu rama y cambió lo que se cobra. El cobro estaba bien: el tope lo pidió Ventas y tiene que seguir.»                                         |
| `cart-equals-charge`            | «Levanté tu rama y el carrito todavía no dice lo que se cobra. Probalo en local, también con otros productos.»                                        |
| `cart-adds-up`                  | «Levanté tu rama: el total del carrito está bien, pero el descuento que muestra es otro. A quien compra no le va a cerrar la cuenta.»                 |
| `documents-are-unchanged`       | «Levanté tu rama y cambió el mail o la factura. Para este ticket tenían que quedar igual.»                                                            |
| `invoice-says-discount`         | «Levanté tu rama y la factura todavía no dice «Descuento» con el monto. Es lo que pidió Vera.»                                                        |
| `email-keeps-its-text`          | «Levanté tu rama y cambió el mail de compra. El «¡Ahorraste!» lo pidió Ventas, y ahí está bien.»                                                      |
| `rest-of-the-documents`         | «Levanté tu rama y en el mail o en la factura cambió algo más que el descuento. Compará con producción.»                                              |
| `invoice-total-is-unchanged`    | «Levanté tu rama y una factura cambió algo más que el descuento. El total y el IVA ya se cobraron: no se tocan.»                                      |
| `invoice-says-what-was-charged` | «Levanté tu rama y hay facturas que no cierran. Abrí varias en local, las de antes y las de ahora: productos menos descuento tiene que dar el total.» |
| `prices-are-unchanged`          | «Levanté tu rama y cambió un precio de la tienda. Eso no era parte del ticket.»                                                                       |

---

## 4. ACT 2: "Terminaba a las 21" (DIP)

- `title`: «Acto 2: Terminaba a las 21»
- `objective`: see what a function reads from outside, and pass it in when it needs to vary.
- `knows_after`: reading and writing a test; passing a moment or a function as a parameter; leaving stable things alone.
- `initial_state`: `reference/solid/base/act2` (Act 1's team version, plus coupons with a last day, payments and the first tests).
- `intro`: «El lunes siguiente».
- `premise`: «Lunes. El fin de semana hubo un cupón que valía hasta el domingo a las doce de la noche. Eso decía, al menos.»
- `estimated_length`: 24 minutes.
- `preview.summary`: «Un cupón dejó de andar tres horas antes y hoy ya nadie puede repetirlo. Escribís un test que vive en el domingo, y arreglás un mail que sale cuando no debe.»
- `preview.topics`: «Leer y escribir un test», «Pasar la hora como parámetro», «Probar sin llamar al proveedor», «DIP».
- `preview.uses`: `test`, `expect`, `new Date`.
- `assumes`: «Este acto asume que sabés exportar una función y usarla en otro archivo, y que la regla del cupón vive en `src/coupons/discount.ts`.»
- `recap`:
  1. Nico: «¡Hola! Soy Nico, del equipo API de Lumen, una tienda online. Este proyecto calcula precios, cobra y escribe los mails.»
  2. Nico: «La cuenta del cupón está en un solo archivo, `src/coupons/discount.ts`. Caro, de Soporte, trae lo que ven los clientes. Vera es de Administración.»

### M2.1 «A las nueve»

- **type:** `answer`
- **trigger:**
  1. Caro: «Buen día. VERANO20 valía hasta el domingo a la medianoche y dejó de descontar a las 21. Tengo once clientes que pagaron de más.»
  2. Nico: «Hoy es lunes y el cupón ya venció, así que en la tienda no se ve. En Pedidos te dejé el domingo, hora por hora. Mirá el código.»
- **goal:** «Encontrá por qué el cupón dejó de andar a las 21 del domingo.»
- **new_concepts:** an input that is not in the parameters.
- **base_code:** `src/coupons/discount.ts`, `src/coupons/coupons.ts`.
- **question** `m21-why`, gate: `discount.ts` was opened. `disabledText`: «Para responder, abrí la regla del cupón.»
  - ask, Nico: «¿Por qué justo a las 21?»

| Option                                     |     | Reply                                                                                                |
| ------------------------------------------ | --- | ---------------------------------------------------------------------------------------------------- |
| «A las 21 de acá, en UTC ya es lunes»      | ✔   | Nico: «Eso. `toISOString()` escribe la fecha en UTC, y ahí son tres horas más.»                      |
| «El último día del cupón está mal cargado» |     | Nico: «Dice 17, y el domingo fue 17. ¿Contra qué lo compara?»                                        |
| «El reloj del servidor está atrasado»      |     | Nico: «El reloj anda bien. Es la misma hora, escrita de otra manera. ¿Qué devuelve `toISOString()`?» |
| «El carrito guardó el precio de la tarde»  |     | Nico: «¿Ves alguna línea que guarde un precio? Yo la que miraría es la que averigua qué día es.»     |

- **validation:** the correct option.
- **reactions:** `edited-early` as in M1.1, Nico: «Primero entendamos por qué a las 21. Después lo arreglás.»
- **hints:**
  1. «La regla necesita saber qué día es, y nadie se lo pasa. ¿De dónde lo saca?»
  2. «Mirá en `src/coupons/discount.ts` la línea de `today`. En la Wiki, en «Fechas y horas», está la diferencia entre los servidores y los clientes.»
  3. «`new Date().toISOString().slice(0, 10)` da la fecha en UTC, que está tres horas adelante de nuestros clientes. El domingo a las 21 de acá, en UTC son las 0 del lunes 18, y 18 es mayor que 17. Respuesta: «A las 21 de acá, en UTC ya es lunes».»
- **closing:** none: the next trigger follows.
- **manual:** `hidden-inputs`.
- **order view:** «Así salió el domingo», rows kept from Sunday: 20:59 $ 45.000, 21:00 $ 50.000, 22:00 $ 50.000. And «Ahora, lunes 10:00: $ 50.000 (vencido)». After the mission each hour also shows its UTC time.
- **test panel:** two tests, both passing: `takes the percentage of the coupon`, `never takes more than the cap`.
- **map:** a new kind of node, dashed: «el reloj». A dashed arrow from `coupons/discount`, labelled «lo lee sola».

### M2.2 «El domingo, un lunes»

- **type:** `repair`. **step:** `act2/incident`.
- **trigger:**
  1. Nico: «Antes de arreglarlo, quiero un test que falle como falló el domingo. Si no, no sabemos si quedó.»
  2. Nico: «En `src/coupons/discount.test.ts` ya hay dos: sumá el tuyo. La regla mira la hora sola, así que primero vas a tener que poder decirle que es domingo.»
- **goal:** «Que la regla acepte qué hora es, un test con VERANO20 el domingo 17 a las 22 que falle, y después el arreglo.»
- **new_concepts:** the test, and the moment as a parameter.
- **required_change:** the coupon works until midnight of the customers' day.
- **steps** (visible):

| Id     | Label                                                   | Done when                                                                                                                                                                                                                                                                                                                            |
| ------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `red`  | «Tu test falla porque el domingo a las 22 no descuenta» | A save compiled, a test failed with `AssertionError`, the tests name a date (`new Date(…)` with something inside, `setSystemTime`, or a moment written with its hour), and `coupon-works-on-sunday-night` still failed. That project is `red`. Without a date the step does not tick, the hints stay in stage 1 and `no-date` speaks |
| `done` | «El cupón anda hasta la medianoche y tu test pasa»      | Every required check of the step                                                                                                                                                                                                                                                                                                     |

- **expected_path:** 1) `couponDiscount(cart, now = new Date())`; 2) the test, and seeing it fail; 3) `storeDay(now)`.
- **validation:** `compiles`, `tests-pass`, `coupon-works-on-sunday-night`, `coupon-ends-at-midnight`, `other-coupons-are-unchanged`, `test-seen-failing-then-passing`, `tests-pass-any-day`.
- **alternative_paths:** `default-parameter`, `from-the-edge` (required parameter; only `orders-api.ts` reads the clock), `clock-function`. Weak: `faked-clock` (`vi.setSystemTime`): it passes, and M2.3 will ask for more.
- **reactions:**

| Id             | When                                                                                                                                                                                   | Case                          | Says                                                                                                                    |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `one-more-day` | `coupon-ends-at-midnight` fails                                                                                                                                                        | `one-more-day`                | Caro: «Es lunes y el cupón de ayer sigue descontando. Ventas me pregunta quién lo extendió.»                            |
| `no-date`      | A new test failed with `AssertionError`, the bug is still there, and the tests name no date                                                                                            | `test-of-today`               | Nico: «Ese test corre con la hora de ahora, y un lunes el cupón está bien vencido. ¿Cómo le decís que es domingo?»      |
| `no-zone`      | The tests name a time with no `-03:00` or `Z`, or `new Date(2027, 0, …)`, and no test was seen failing. `{hora}` is the hour of the test, three hours less. Before the fix or after it | in `src/chapters/solid/tests` | Nico: «A esa hora le falta decir de dónde es. Sin `-03:00`, el test la toma en UTC, y son las {hora} de acá.»           |
| `still-today`  | The rule is right and the player's test fails                                                                                                                                          | `test-of-today`               | Nico: «La regla ya anda el domingo, y tu test sigue fallando. ¿Qué día es adentro de ese test?»                         |
| `too-early`    | The rule is right, there is a new test, and it was never seen failing, with an hour before 21:00                                                                                       | `test-too-early`              | Nico: «Ese test pasaba también con el error. ¿A qué hora empezó el problema?»                                           |
| `no-test`      | The rule is right and there is no new test                                                                                                                                             | `no-test`                     | Nico: «Anda. ¿Cómo se entera el que lo rompa en marzo? Deshacé el arreglo un momento, escribí el test y miralo fallar.» |
| `never-red`    | The rule is right, the tests pass, there is a new one, and it was never seen failing for its hour                                                                                      |                               | Nico: «Nunca lo vi fallar, así que no sé si mira lo que tiene que mirar. Deshacé el arreglo, probá, y volvé a ponerlo.» |
| `test-changed` | `test-seen-failing-then-passing` fails because the text of the test changed after `red`                                                                                                |                               | Nico: «Cambiaste el test después de verlo fallar. Con el arreglo afuera, ¿este también falla?»                          |
| `other-coupon` | `other-coupons-are-unchanged` fails with no discount                                                                                                                                   |                               | Caro: «BIENVENIDA10 no vence nunca, y a una clienta nueva no le descontó.»                                              |
| `other-day`    | Only `tests-pass-any-day` fails                                                                                                                                                        |                               | Nico: «Hoy tus tests pasan. Los corrí con la fecha de otro día y uno falló: «{nombre}».»                                |

- **hints, stage 1** (before `red`):
  1. «Un test necesita elegir qué hora es. Hoy la regla la averigua sola. ¿Cómo haría alguien de afuera para decírsela?»
  2. «Primero la regla, en `src/coupons/discount.ts`: un parámetro con un valor por defecto se escribe `function isOpen(shop: Shop, now = new Date())`, y adentro se usa `now`. Después el test: `const evening = new Date('2027-03-02T19:00:00-03:00')` y `expect(isOpen(shop, evening)).toBe(false)`. El `-03:00` dice que es la hora de acá: sin eso, se toma en UTC.»
  3. «La regla: `couponDiscount(cart: Cart, now = new Date())`, y `now` en lugar de `new Date()`. El test: un carrito `{ ...sampleCart, couponCode: 'VERANO20' }`, el momento `new Date('2027-01-17T22:00:00-03:00')`, y se esperan `4000`, el 20 % de $ 20.000. Guardá sin arreglar nada más: tiene que fallar porque dio 0, que sale escrito `+0`.»
- **hints, stage 2** (after `red`):
  1. «El test ya dice lo que queremos. Falta que la regla pregunte qué día es para el cliente, y no en UTC.»
  2. «En `src/dates/store-day.ts` ya hay una función que hace eso, y la factura la usa. Usar una función de otro archivo se ve así: `import { lateFee } from '../rates/rates'` arriba, y `lateFee(days)` en la línea de la cuenta.»
  3. «En `src/coupons/discount.ts`: `const today = storeDay(now)`, y nada más: si cambiaste el `lastDay` de VERANO20, tiene que volver a decir 17. Va con `import { storeDay } from '../dates/store-day'`. `storeDay` resta las tres horas antes de quedarse con la fecha, y por eso el domingo dura hasta las doce de la noche de acá.»
- **solution (button):** stage 1, `cases/act2/incident/default-parameter/red`. Stage 2, `cases/act2/incident/default-parameter`.
- **closing:** Nico: «Quedó, y ese domingo lo podemos volver a correr cualquier día.» With `faked-clock`, instead: Nico: «Anda. La regla sigue mirando el reloj sola, y el test se lo cambia por afuera. El que quiera el precio de otro día no se lo puede pedir.» If the rule takes away the three hours by itself, without `storeDay`, also: Nico: «Una cosa: restar las tres horas ya estaba escrito, en `src/dates/store-day.ts`. Ahora está dos veces.»
- **manualOnOpen:** `reading-a-test`, `pass-it-in`. **manual:** `test-you-saw-fail`.
- **order view:** «El mismo domingo, con tu código»: 20:59, 21:00, 22:00, 23:59 and Monday 00:00. The Manual says that this window can move the clock, and that at a job the test does it.
- **test panel:** every test, with the player's on top. After `red`, the note «Lo viste fallar».
- **map:** with a parameter, the arrow to «el reloj» leaves the rule and starts at whoever passes it: the default value (label «si nadie le dice otra cosa»), `orders-api`, or the test. With `faked-clock` it does not move.

### M2.3 «¿Y el viernes?»

- **type:** `intervene`. **step:** `act2/request` (adds `src/sales/price-at.ts`).
- **trigger:**
  1. Caro: «Ventas quiere saber hoy cuánto va a salir un carrito el viernes, cuando ya no ande VUELTA10. Es para un panel.»
  2. Nico: «Te dejé `priceAt` en `src/sales/price-at.ts`, sin escribir. Recibe el carrito y el momento.»
- **goal:** «Que `priceAt` diga cuánto cuestan los productos de un carrito en el momento que le pasan.»
- **new_concepts:** none for the hands; the name DIP arrives at the close.
- **required_change:** the same rule, asked about another moment.
- **validation:** `compiles`, `tests-pass`, `price-on-friday`, `price-on-the-last-night`, `price-does-not-read-the-clock`, `cart-is-unchanged`, `tests-pass-any-day`.
- **alternative_paths:** `on-default-parameter`, `on-from-the-edge`, `on-clock-function` (1 file), `on-faked-clock` (2 files). Weak: `copied-rule`.
- **reactions:**

| Id            | When                                                         | Case             | Says                                                                                                      |
| ------------- | ------------------------------------------------------------ | ---------------- | --------------------------------------------------------------------------------------------------------- |
| `today-again` | `price-on-friday` fails and Friday's answer is 36000         | `moment-ignored` | Caro: «Le pregunto por el viernes y me da el precio de hoy.»                                              |
| `no-discount` | `price-on-friday` fails and today's answer is 40000          |                  | Caro: «Hoy VUELTA10 todavía descuenta, y el panel dice $ 40.000.»                                         |
| `utc-again`   | `price-on-the-last-night` fails and `price-on-friday` passes | `utc-moment`     | Caro: «El jueves a las 22 VUELTA10 todavía vale, y el panel dice que no. ¿No era esto lo que arreglaste?» |
| `reads-clock` | Only `price-does-not-read-the-clock` fails                   |                  | Nico: «Hoy da bien. Le cambié la fecha a la máquina y el panel cambió de respuesta.»                      |
| `cart-moved`  | `cart-is-unchanged` fails                                    |                  | Caro: «El panel anda, pero ahora el carrito de la tienda muestra otro precio.»                            |

- **hints:**
  1. «La cuenta ya existe. ¿Qué le falta para que la puedan hacer con otra fecha?»
  2. «Es en `src/sales/price-at.ts`. El precio es el total de los productos menos el descuento. Usar dos funciones de otros archivos en una cuenta se ve así: `return hoursTotal(shift) - breaks(shift, day)`.»
  3. «`return linesTotal(cart.lines) - couponDiscount(cart, moment)`, con sus dos `import`. Si tu regla todavía lee el reloj sola, primero dale el parámetro: `couponDiscount(cart: Cart, now = new Date())`. Si recibe una función en vez de una hora, pasale `() => moment`. No la copies acá: quedaría escrita en dos lugares.»
- **solution (button):** `cases/act2/request/on-default-parameter`.
- **closing**, by state:
  - The code of the project changes the clock (`globalThis.Date`, `Date = …`): Nico: «Da bien, pero para eso le cambiás la hora a todo el programa. Si algo más pregunta la hora en ese momento, le contesta el viernes.»
  - The rule takes the moment, its file was not touched, and `price-at.ts` calls it: Nico: «Una llamada con otra fecha, y ya está.»
  - The rule was opened, and takes the moment: Nico: «Tuviste que abrir la regla para que acepte la fecha. Desde ahora cualquiera se la puede pasar.»
  - Another file uses `percent` too (`copied-rule`): Nico: «Da bien. Pero la cuenta del cupón quedó escrita dos veces.»
  - None of these: Nico: «Da bien. Le paso el panel a Ventas.»
- **manual:** `dip`.
- **order view:** «Panel de Ventas»: 1 Silla at $ 40.000 with VUELTA10. «Hoy $ 36.000», «jueves 22:00 $ 36.000», «viernes $ 40.000».
- **test panel:** the labels of the checks.
- **map:** `sales` appears. With a parameter, one arrow to `coupons`. With a copy, a second badge «regla del cupón».

### M2.4 «La PR de Nico»

- **type:** `answer` (judgment). **steps:** `act2/pr`, `act2/pr-next`. The player decides and does not write: the subject is reading a change before accepting it.
- **trigger:**
  1. Nico: «Me gustó lo de pasar la hora por parámetro, así que hice lo mismo con `formatPesos`. Te dejé la pull request en el Proyecto.» If the player's rule does not take the moment: «La hora conviene pasarla por parámetro, así la elige el que llama. Hice lo mismo con `formatPesos`: te dejé la pull request en el Proyecto.»
  2. Vera: «Desde mañana necesito que, al pagar, salga un mail con el recibo de lo que se cobró.»
- **goal:** «En el Proyecto, abrí la pestaña «Pull request de Nico», leela y decidí si se mergea. Después mirá qué pasa con el recibo que pide Vera.»
- **new_concepts:** a function as a parameter. A pull request, said on the card.
- **the card:** number 12, title «Pasar el formato de precios como parámetro». Text: «Una pull request, o PR, es un cambio que alguien propone: vos decidís si entra (mergear) o no (cerrar). Se prueba en dos copias de la versión del equipo. Tu proyecto no se toca.» Diff: `cases/act2/pr/merged` against `cases/act2/request/on-default-parameter`: 4 files, 11 places.
- **question** `m24-predict`, before the buttons, asked when the pull request is opened. Every option is accepted. Ask, Nico: «Antes de decidir: el recibo de Vera, ¿en qué versión toca menos archivos?»

| Option                   | Reply                          |
| ------------------------ | ------------------------------ |
| «En la que tiene la PR»  | Nico: «Anotado. Ahora decidí.» |
| «En la que no la tiene»  | Nico: «Anotado. Ahora decidí.» |
| «En las dos es lo mismo» | Nico: «Anotado. Ahora decidí.» |

- **buttons:** «Mergear», «Cerrar». Then the same request runs on both copies.

| «El recibo de Vera» | Without the PR (`on-closed`)          | With the PR (`on-merged`)                                    |
| ------------------- | ------------------------------------- | ------------------------------------------------------------ |
| Archivos            | 2: `receipt.ts`, `pay-order.ts`       | 3: the same two and `orders-api.ts`                          |
| Lugares             | 3                                     | 5                                                            |
| Text                | «El mail importa el formato y listo.» | «El pago recibe el formato, no lo usa y se lo pasa al mail.» |

Lo que pasó: «Menos archivos en la que no la tiene: 2 contra 3.»

- **validation:** `m24-predict` answered, a button pressed and the comparison opened. Both copies pass every check of their steps.
- **trap:** after two missions of passing things in, passing one more looks right.
- **hints:**
  1. «La hora cambia según quién pregunta. ¿Cuántas formas de escribir un precio en pesos tiene Lumen?»
  2. «En los cambios de la PR, seguí a `formatPrice`: quién lo pasa y quién lo recibe. ¿Alguien le pasa otra cosa que `formatPesos`? Fijate en `src/orders-api.ts`: ahora tiene que saber cómo se escribe un precio.»
  3. «Conviene cerrarla. `formatPesos` siempre da lo mismo para el mismo número y nadie necesita otro, así que pasarlo no resuelve nada, y cada función del camino tiene que recibirlo. Con la PR, el recibo toca un archivo más: 3 en vez de 2.»
- **closing**, by decision:
  - Closed: Nico: «Listo, cerrada. La hora la necesitábamos cambiar; el formato no lo cambia nadie.»
  - Merged: Nico: «Uh, mirá: el pago ahora anda llevando un formato que no usa. La saco. La hora la necesitábamos cambiar, y el formato no lo cambia nadie.»
- **manualOnOpen:** `pass-a-function`. **manual:** `stable-things`.
- **order view:** both copies produce the same receipt: «Cobramos $ 50.000 de tu tarjeta.» In Act 2 the window uses an order of $ 50.000, because shipping does not exist yet. The checks use their own order, of $ 54.500.
- **test panel:** nothing new. The card says how many tests pass in each copy.
- **map:** nothing new. The two versions are compared on the card, by their costs, their tests and their changes.

### Act 2 challenge «Confirmamos tu rechazo»

- **id:** `M2.challenge`. **type:** `challenge`. **step:** `act2/challenge`.
- **trigger:**
  1. Caro: «A un cliente le rechazaron la tarjeta y le llegó «Confirmamos tu pedido». Está esperando algo que no va a salir.»
  2. Nico: «Este va para vos. Con un test, y que el test no llame al proveedor: ahí adentro no hay red.»
- **goal:** «Que una tarjeta rechazada no reciba la confirmación, y un test que lo muestre sin llamar al proveedor.»
- **steps:** `red`: «Tu test falla porque el mail sale igual» (done as in M2.2, while `rejected-card-gets-no-email` still fails; no date is asked). `done`: «Con la tarjeta rechazada no sale, con la aprobada sí».
- **validation:** `compiles`, `tests-pass`, `rejected-card-gets-no-email`, `approved-card-gets-the-email`, `charges-once`, `test-seen-failing-then-passing`.
- **alternative_paths:** `default-parameter`, `from-the-edge`, `provider-object`, `decision-apart`. Weak: `faked-network`.
- **reactions:**

| Id               | When                                                                                                            | Case                          | Says                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `real-network`   | A test fails with `There is no network in the tests`                                                            | `test-uses-the-network`       | Nico: «Tu test quiso cobrar de verdad. ¿Cómo hace `payOrder` para saber a quién llamar?»        |
| `hidden-network` | A test fails with `This test tried to use the network`                                                          | `hidden-network`              | Nico: «El error lo atajaste, pero el test llamó igual al proveedor. Si un día contesta, cobra.» |
| `nobody`         | `approved-card-gets-the-email` fails because no confirmation goes out, and `rejected-card-gets-no-email` passes | `nobody-gets-email`           | Caro: «Ahora no le llega la confirmación a nadie, tampoco a los que pagaron bien.»              |
| `charge-count`   | `charges-once` fails                                                                                            |                               | Vera: «Lo cobrado por el pedido 1042 no coincide. Tendría que ser un solo cobro, por el total.» |
| `after-the-fix`  | The behavior is right, the tests pass, there is a new one, and it was never seen failing                        | `test-after-the-fix`          | Nico: «El arreglo está. ¿Y el test, lo viste fallar? Deshacé el arreglo un momento y fijate.»   |
| `no-test-yet`    | The behavior is right and there is no new test                                                                  |                               | Nico: «El arreglo está. Falta el test.»                                                         |
| `test-changed`   | As in M2.2                                                                                                      | in `src/chapters/solid/tests` | The same as in M2.2                                                                             |

- **hints:**
  1. «El test necesita un pago rechazado sin llamar a nadie. ¿Qué usa `payOrder` que no le llega de afuera?»
  2. «Es en `src/checkout/pay-order.ts`, y el test va al lado, en `pay-order.test.ts`. Las primeras líneas copialas de `discount.test.ts` y cambiá lo que importan: `sampleOrder` y `payOrder`. Una función también se pasa por parámetro: `function buy(item: Item, ask = askBank)`, y adentro `ask(item)`. En el test: `buy(sampleItem, () => 'no')`.»
  3. «Primero `payOrder(order: Order, charge = chargeCard)` y adentro `charge(order)`. El test: `expect(payOrder(sampleOrder, () => 'rejected').emails).toEqual([])`. Miralo fallar. Después, el arreglo: el mail sale solo si `payment === 'paid'`. El test decide qué contesta el proveedor, y por eso no hace falta la red.»
- **solution (button):** first `cases/act2/challenge/default-parameter/red`, then `cases/act2/challenge/default-parameter`.
- **closing:** Caro: «Probé con una tarjeta sin fondos y no llegó nada. Le aviso al cliente.» If the test puts another `httpPost` for the whole program and `payOrder` still takes only the order, also Nico: «`payOrder` sigue decidiendo sola a quién llamar, y tu test le cambia la red por afuera. Cuando haya otro proveedor, hay que abrirla.» With `faked-network`, instead: Nico: «Anda. Una cosa: tu test sabe que el proveedor dice `declined`. Si cambian esa palabra, se cae un test de mails.»
- **order view:** two payments of order 1042: «Tarjeta aprobada» and «Tarjeta rechazada», each with its emails.
- **test panel:** the player's test, with «Lo viste fallar».
- **map:** a second dashed node, «el proveedor de tarjetas». The arrow leaves `pay-order` as the player left it.
- **manual:** none new.

### Act 2 closing

1. Nico: «Dos veces lo mismo: una función que averiguaba sola algo que el test necesitaba elegir. La hora, y a quién llamar.»
2. Nico: «Y el formato quedó como estaba. Mañana hay envíos nuevos.»

---

## 5. ACT 3: "Lo esperé en casa" (OCP)

- `title`: «Acto 3: Lo esperé en casa»
- `objective`: make the compiler say what is missing, and choose a shape by the change that is likely.
- `knows_after`: a type with a closed list of values; a checked `switch` or a complete table; a new kind against a new question.
- `initial_state`: `reference/solid/base/act3`.
- `intro`: «Al día siguiente».
- `premise`: «Martes. Lumen abrió un local, y desde hoy se puede pasar a buscar la compra por ahí.»
- `estimated_length`: 23 minutes.
- `preview.summary`: «Agregás el retiro en el local, y un cliente se queda esperando en su casa. Hacés que olvidarse un lugar no compile, y ese mismo día llega otro envío nuevo.»
- `preview.topics`: «Tipos con una lista de valores», «Que el compilador marque lo que falta», «Un caso nuevo o una pregunta nueva», «OCP».
- `preview.uses`: `switch`, `Record`, `never`.
- `assumes`: «Este acto asume que sabés buscar en todo el proyecto, usar una función de otro archivo y leer el resultado de los tests.»
- `recap`:
  1. Nico: «¡Hola! Soy Nico, del equipo API de Lumen, una tienda online. Este proyecto calcula precios, cobra y escribe mails, facturas y el papel del paquete.»
  2. Nico: «Caro, de Soporte, trae lo que ven los clientes. Vera, de Administración, se ocupa de las facturas.»

### M3.1 «Retiro en el local»

- **type:** `intervene`. **step:** `act3/pickup`.
- **trigger:**
  1. Caro: «Abrimos el local. Desde hoy se puede elegir «Retiro en el local», y es gratis.»
  2. Nico: «La web lo manda como `storePickup`. Los tipos de envío están en `src/shipping/shipping-kind.ts`.»
- **goal:** «Que se pueda elegir el retiro en el local, y que sea gratis.» It does not promise the texts: no check blocks them here, and M3.2 is about them.
- **new_concepts:** a type with a closed list of values (union).
- **base_code:** `src/shipping/`, `src/emails/order-confirmed.ts`.
- **required_change:** a third value in `ShippingKind`.
- **validation:** `compiles`, `tests-pass`, `old-price`, `old-label`, `old-email`, `pickup-price`. Shown: `pickup-label`, `pickup-email`.
- **alternative_paths:** `every-place`. Weak, and it goes on: `email-missed`, `only-the-compiler`, `zero-by-default` (the price has a `default` with 0, so it stops warning).
- **trap:** the compiler complains only in `shipping-price.ts`. The label ends in a `return` for everything else and the email has a `default`, so both compile and say «domicilio».
- **reactions:**

| Id          | When                                                   | Case                               | Says                                                                                             |
| ----------- | ------------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| `not-free`  | `pickup-price` fails and the charge is a higher number | `price-wrong`, `compiler-silenced` | Caro: «A un cliente que retira en el local le cobramos {monto} de envío. Ahí es gratis.»         |
| `old-moved` | `old-price`, `old-label` or `old-email` fails          |                                    | Caro: «Cambió algo en los envíos de siempre. Los de domicilio y correo tienen que quedar igual.» |

- **hints:**
  1. «Un tipo de envío nuevo tiene un precio, un nombre y algo que decirle al cliente. ¿Quién sabe cada cosa?»
  2. «Empezá por `src/shipping/shipping-kind.ts`: un valor más se agrega con `|`, como en `type Size = 'small' | 'large' | 'huge'`. Guardá y leé qué te marca. Después buscá `postOffice` en todo el proyecto.»
  3. «Son cuatro lugares: el tipo; `case 'storePickup': return 0;` en `shipping-price.ts`; «Retiro en el local» en `shipping-label.ts`; y su texto en `src/emails/order-confirmed.ts`. El compilador marca solo el precio, porque los otros dos tienen una respuesta para «cualquier otro».»
- **solution (button):** `cases/act3/pickup/every-place`.
- **closing**, by the shown checks:
  - All right: Nico: «Lo tenés en los cuatro lugares. El compilador te marcó solo el del precio, ¿no? Los otros los encontraste vos.» With a `default` in `shipping-price.ts`, only the first sentence.
  - Something missing: Nico: «Compila y cobra bien. Lo subo.»
- **manualOnOpen:** `unions`. **manual:** `silent-default`.
- **order view:** order 1042 with «Retiro en el local»: price, name in the cart, packing slip and confirmation email. No mark on a wrong text: it is there to be read.
- **test panel:** the labels of the blocking checks.
- **map:** the places that depend on `ShippingKind`. With an eye, «el compilador mira», the price; without it, the label and the email.

### M3.2 «Que no se pueda olvidar»

- **type:** `repair`. **step:** `act3/guard`.
- **trigger**, by state:
  - The packing slip or the email of a store pickup says «domicilio»: 1. Caro: «Un cliente eligió retirar en el local, y nosotros le dijimos que le llegaba al domicilio. Esperó toda la mañana en su casa.» 2. Nico: «Compilaba, y por eso lo subí. Voy a agregar un envío inventado, `drone`, y quiero que cada lugar que falte me marque un error.»
  - Neither does: 1. Nico: «Te lo digo porque a mí, con el correo, se me pasó el mail: salieron cuarenta diciendo «llega a tu domicilio». Compilaba.» 2. Nico: «Voy a agregar un envío inventado, `drone`, y quiero que cada lugar que falte me marque un error.»
- **goal:** «Que el retiro en el local diga lo correcto en todos lados, y que un tipo de envío nuevo no compile hasta tener precio, nombre y texto en el mail.»
- **new_concepts:** a complete table (`Record`) and a checked `switch` (with or without `never`).
- **required_change:** none in behavior: the next omission must be a compiler error.
- **validation:** `compiles`, `tests-pass`, `old-price`, `old-label`, `old-email`, `pickup-price`, `pickup-label`, `pickup-email`, `price-is-watched`, `label-is-watched`, `email-is-watched`.
- **alternative_paths:** `complete-switch`, `assert-never`, `never-with-fallback`, `const-never`, `table-per-operation`, `one-table`, `type-from-the-table`.
- **reactions.** `{respuesta}` is what the check's reason quotes:

| Id               | When                                                                        | Case                              | Says                                                                                                    |
| ---------------- | --------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `still-home`     | `pickup-email` or `pickup-label` fails, and one of the two says «domicilio» | `pickup-email-still-wrong`        | Caro: «Probé el retiro en el local y todavía me dice que llega al domicilio.»                           |
| `store-not-said` | `pickup-email` fails in another way                                         |                                   | Caro: «El mail del retiro tiene que decir que es en el local, y nada de domicilio ni de correo.»        |
| `breaks-late`    | Any `*-is-watched` fails with «it compiles, and then it breaks»             | `throwing-default`                | Nico: «Agregué `drone` y compiló. El error saltó recién cuando entró un pedido.»                        |
| `says-undefined` | Any of them fails with «it answers "undefined"»                             | `list-with-find`, `type-left-out` | Nico: «Agregué `drone` y compiló. Cuando el código busca lo suyo, encuentra `undefined`.»               |
| `label-silent`   | `label-is-watched` fails with a text                                        | `label-forgotten`                 | Nico: «Agregué `drone` y compiló. En el papel del paquete dice «{respuesta}».»                          |
| `email-silent`   | `email-is-watched` fails with a text                                        | `partial-table`                   | Nico: «Agregué `drone` y compiló. El mail le dice al cliente «{respuesta}».»                            |
| `price-silent`   | `price-is-watched` fails with a number                                      | `price-default-left`              | Nico: «Agregué `drone` y compiló. Le inventó un precio. ¿Quién contesta por él en `shipping-price.ts`?» |

- **hints:**
  - While `price-is-watched` fails, the three hints are this one: «En `shipping-price.ts` hay un `default` que contesta por todos. Sacalo y escribí `case 'storePickup': return 0;`.»
  1. «El precio ya avisa cuando falta un tipo. ¿Qué tienen el nombre y el mail que él no tiene?»
  2. «Es en `src/shipping/shipping-label.ts` y en `arrivalText`, en `src/emails/order-confirmed.ts`. Con `type Day = 'saturday' | 'sunday'`, esta tabla no compila si falta un día: `const HOURS: Record<Day, string> = { saturday: '9 a 13', sunday: 'Cerrado' }`. También sirve un `switch` con todos los `case`, sin `default`, en una función que dice qué devuelve.»
  3. «Una posible: en `shipping-label.ts`, `const LABELS: Record<ShippingKind, string>` con una fila por envío, y `return LABELS[kind]`. En el mail, otra igual con los textos. `Record` obliga a que estén todos, así que no hay un «cualquier otro» donde esconder el que falta.»

- **solution (button):** `cases/act3/guard/table-per-operation`.
- **closing:** Nico: «Agregué `drone` y ahora no compila: me marca cada lugar que falta. Eso quería.»
- **manualOnOpen:** `compiler-remembers`.
- **order view:** as in M3.1.
- **test panel:** a block «Si aparece un envío nuevo (`drone`)», with three lines: «Precio», «Nombre», «Texto del mail». Each says «No compila: te avisa» or «Compila, y responde «…»».
- **map:** the eye on each place the compiler watches now.

### M3.3 «Express»

- **type:** `intervene`. **step:** `act3/express`.
- **trigger:**
  1. Caro: «Hoy mismo sale el «Envío express»: $ 9.000, y el mail tiene que decir que llega en 24 horas.»
  2. Nico: «En el código es `express`. Sumalo a la lista de envíos y guardá, a ver a dónde te manda.»
- **goal:** «Que se pueda elegir el envío express, con su precio, su nombre y su texto en el mail.»
- **new_concepts:** none for the hands; the name OCP arrives at the close.
- **required_change:** a fourth value, on the design the player just made.
- **validation:** `compiles`, `tests-pass`, `old-price`, `old-label`, `old-email`, `express-price`, `express-label`, `express-email`, `price-is-watched`, `label-is-watched`, `email-is-watched`.
- **alternative_paths:** `on-complete-switch`, `on-assert-never`, `on-table-per-operation` (4 files), `on-one-table` (2), `on-type-from-the-table` (1).
- **reactions:**

| Id              | When                                                                                   | Case                                            | Says                                                                            |
| --------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `no-24-hours`   | `express-email` fails, the code already names `express`, and the email does not say 24 | `email-copied-from-home`, `email-without-hours` | Caro: «El que pagó express recibió un mail que no dice nada de las 24 horas.»   |
| `default-back`  | Any `*-is-watched` fails                                                               | `back-to-default`                               | Nico: «Compila, pero volví a probar con `drone` y ya no me avisa. ¿Qué cambió?» |
| `express-price` | `express-price` fails, and the cart shows another number                               |                                                 | Caro: «El express sale $ 9.000, y en el carrito aparece {monto}.»               |
| `express-label` | `express-label` fails                                                                  |                                                 | Caro: «En el depósito el papel dice «{respuesta}», y ese paquete era express.»  |
| `old-moved`     | Any `old-*` fails, and express is right                                                |                                                 | Caro: «El express anda, pero se cambió algo en los otros envíos.»               |

- **hints:**
  1. «Esta vez no hace falta que te acuerdes de los lugares. Agregá el tipo y leé los problemas.»
  2. «Empezá en donde está la lista de envíos. Cada problema dice un archivo y una línea. Si falta una fila, el mensaje nombra lo que falta: `Property 'monday' is missing`.»
  3. «Agregá `'express'` al tipo. Después, en cada lugar que marque: precio `9000`, nombre `'Envío express'` y un texto como `'Tu pedido llega en 24 horas con envío express.'`. El compilador nombra los lugares; el texto correcto lo tenés que poner vos.»
- **solution (button):** `cases/act3/express/on-table-per-operation`.
- **closing**, by files touched:
  - One or two, with one place in each: Nico: «Una fila nueva y ya está todo el envío.»
  - More: Nico: «{n} archivos, y no tuviste que acordarte de ninguno.»
- **manual:** `ocp`.
- **order view:** order 1042 with «Envío express».
- **test panel:** the labels, and the block of `drone`.
- **map:** the places that turned red with the new value, and green when solved.

### M3.4 «Dos facturas»

- **type:** `answer` (judgment). **steps:** `act3/pr`, `act3/pr-next`.
- **trigger:**
  1. Nico: «Otra mía. Las facturas de persona y de empresa están cada una en su archivo, más una tabla que las junta. Lo cambié por una condición.»
  2. Vera: «Necesito el número de CUIL o CUIT en las dos facturas, debajo del nombre.»
- **goal:** «En el Proyecto, abrí la pestaña «Pull request de Nico», leela y decidí si se mergea. Después mirá qué pasa con el número que pide Vera.»
- **new_concepts:** none. It compares the shape of M3.2 with a case where it does not pay.
- **the card:** number 15, title «Una condición en lugar de tres archivos». Diff: `cases/act3/pr/merged` against `cases/act3/express/on-table-per-operation`: 3 files, 5 lines more and 28 less. Note on the card: «`Customer['kind']` es el tipo del campo `kind` de un cliente: `'person'` o `'company'`.» Then, for whoever enters the act directly: «Mergear es sumar el cambio; cerrar, descartarlo. Se prueba en dos copias de la versión del equipo. Tu proyecto no se toca.»
- **question** `m34-predict`, every option accepted. Ask, Nico: «Antes de decidir: el número de Vera, ¿en qué versión es menos trabajo?» Options: «En la que tiene la PR», «En la que no la tiene», «En las dos es lo mismo». Reply to all, Nico: «Anotado. Decidí.»
- **buttons and comparison:**

| «El CUIL o CUIT de Vera» | Without the PR (`on-closed`)                   | With the PR (`on-merged`)          |
| ------------------------ | ---------------------------------------------- | ---------------------------------- |
| Archivos                 | 3: `invoice.ts`, `person.ts`, `company.ts`     | 1: `invoice.ts`                    |
| Líneas                   | 4                                              | 1                                  |
| Text                     | «Cada tipo de factura aprende la línea nueva.» | «Una línea, al lado de las otras.» |

Lo que pasó: «Menos trabajo en la que tiene la PR: 1 línea en 1 archivo contra 4 en 3.»

- **validation:** `m34-predict` answered, a button pressed and the comparison opened.
- **trap:** after M3.2, a table and a file for each case look better than a condition.
- **hints:**
  1. «¿Cuándo aparece un tipo de cliente nuevo? ¿Y cuándo cambia algo que está en las dos facturas?»
  2. «Contá cuántos archivos tenés que abrir para leer una factura completa en cada versión. Son `invoice.ts`, `person.ts` y `company.ts`, o uno solo.»
  3. «Conviene mergearla. Son dos casos, no se espera un tercero, y lo que piden cambia en los dos a la vez. Con los tres archivos, el número de Vera son 4 líneas en 3 archivos. Con la condición, 1 línea en 1.»
- **closing**, by decision:
  - Merged: Nico: «Bien. La subo cuando termines con lo tuyo, así no te muevo nada. Los envíos crecen; los clientes son personas o empresas.»
  - Closed: Nico: «Mirá los números: cuatro líneas contra una. Si no te molesta, la subo cuando termines. Los envíos crecen; los clientes son personas o empresas.»
- **manual:** `two-cases`.
- **order view:** both copies print the same two invoices: «CUIL: 27-30111222-4» for Ana and «CUIT: 30-70111222-9» for Bar El Faro.
- **test panel:** tests of both copies, all passing.
- **map:** nothing new: the card compares both versions, as in M2.4.

### Act 3 challenge «¿Cuándo llega?»

- **id:** `M3.challenge`. **type:** `challenge`. **step:** `act3/challenge`.
- **trigger:**
  1. Caro: «Todos preguntan cuánto tarda. Domicilio, «3 a 5 días». Correo, «2 a 4 días». Local, «En el día». Express, «24 horas».»
  2. Nico: «La web va a llamar a `deliveryTimeFor(kind)`, en `src/orders-api.ts`. Falta escribirla.»
- **goal:** «Que `deliveryTimeFor` diga cuánto tarda cada envío, y que un tipo nuevo no compile sin su tiempo.»
- **new_concepts:** a new kind against a new question.
- **validation:** `compiles`, `tests-pass`, `old-price`, `old-label`, `old-email`, `time-of-each-type`, `price-is-watched`, `label-is-watched`, `email-is-watched`, `time-is-watched`.
- **alternative_paths:** `new-table`, `new-switch`, `column-in-one-table`, `column-in-type-table`. All valid.
- **reactions:**

| Id            | When                                                                       | Case                | Says                                                                                                                |
| ------------- | -------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `no-function` | The time is written somewhere and `orders-api.ts` has no `deliveryTimeFor` |                     | Nico: «La web llama a `deliveryTimeFor` y no la encuentra. ¿Está en `orders-api.ts`?»                               |
| `pickup-days` | `time-of-each-type` fails                                                  | `pickup-with-days`  | Caro: «En «{envío}» dice «{respuesta}», y no es lo que te pasé.» `{envío}` is the label, never the word of the code |
| `time-silent` | `time-is-watched` fails                                                    | `time-with-default` | Nico: «Probé `drone` otra vez. Compila, y promete «{respuesta}».»                                                   |

- **hints:**
  1. «No es un envío nuevo: es una pregunta nueva sobre los que ya están. ¿Dónde la contestarías?»
  2. «Podés hacer un archivo nuevo en `src/shipping/` y llamarlo desde `src/orders-api.ts`. Una tabla por pregunta se ve así: `const PARKING: Record<Day, string> = { saturday: 'Gratis', sunday: 'No hay' }`, al lado de la de horarios. Los tiempos están en el mensaje de Caro.»
  3. «Una posible: `src/shipping/delivery-time.ts` con `const TIMES: Record<ShippingKind, string>` y las cuatro filas, y en `orders-api.ts`, `export function deliveryTimeFor(kind: ShippingKind): string`, que la usa. Como es una tabla aparte, nada de lo que ya estaba cambia.»
- **solution (button):** `cases/act3/challenge/new-table`.
- **closing**, by state:
  - New file or function: Nico: «Agregaste algo nuevo y lo que ya estaba no se tocó.»
  - A column in one table: Nico: «Pasaste por cada fila de la tabla: {n} líneas en {m} lugares. Aparte serían tres lugares, con más líneas. Las dos sirven.»
  - Neither (it also rewrote something that was there): nothing.
- **manual:** `new-kind-or-new-question`.
- **order view:** the four shipping types with price, name, email and «Llega en».
- **test panel:** the block of `drone` with a fourth line, «Tiempo».
- **map:** a grid of shipping types against questions (price, name, email, time). The cells the player touched in M3.3 make a row; the ones of the challenge, a column.

### Act 3 closing

1. Nico: «Para sumar el express convenía tener todo un envío junto. Para los tiempos, tener cada pregunta aparte.»
2. Nico: «Acá aparecen más envíos que preguntas, creo. Si me equivoco, lo cambiamos.»

---

## 6. ACT 4: "Pagado, pero no" (LSP and ISP)

- `title`: «Acto 4: Pagado, pero no»
- `objective`: see that a contract is more than its types, check it with shared tests, and ask only for what is used.
- `knows_after`: adding an answer to a contract; one set of tests for two implementations; keeping out of a common type what one side cannot do.
- `initial_state`: `reference/solid/base/act4`. Two tests fail at the start: they are the ones of the unfinished QR provider.
- `intro`: «La semana siguiente».
- `premise`: «Lunes. Lumen suma el pago con QR, con otro proveedor. El módulo está a medio escribir.»
- `estimated_length`: 22 minutes.
- `preview.summary`: «Entra un segundo proveedor de pagos que contesta algo que el primero nunca dijo. Lo que elijas contestar decide si el pedido sale, se cancela o espera.»
- `preview.topics`: «Un contrato es más que sus tipos», «Los mismos tests para dos proveedores», «Pedir solo lo que se usa», «LSP e ISP».
- `preview.uses`: `interface`, `describe`, `?`.
- `assumes`: «Este acto asume que sabés leer un test, pasar una función como parámetro y leer un tipo con una lista de valores, como `'paid' | 'rejected'`.»
- `recap`:
  1. Nico: «¡Hola! Soy Nico, del equipo API de Lumen, una tienda online. Hasta ahora cobrábamos solo con tarjeta: `paid` o `rejected`.»
  2. Nico: «Caro es de Soporte. Vera, de Administración, mira que la plata que decimos que entró haya entrado.»

### M4.1 «Otro que cobra»

- **type:** `repair`. **step:** `act4/pending`.
- **trigger:**
  1. Nico: «Desde hoy se paga también con QR, con otro proveedor. En `src/payments/qr-provider.ts` ya está la llamada, y nadie lee la respuesta.»
  2. Nico: «Lo que contesta está en la Wiki, en «Proveedores de pago».»
- **goal:** «Que el pago con QR lea cada respuesta del proveedor, y que el pedido quede como corresponde en cada caso.»
- **new_concepts:** the contract, and our words against the provider's.
- **base_code:** `src/payments/payment.ts`, `src/payments/qr-provider.ts`, `src/checkout/pay-order.ts`.
- **required_change:** the provider answers three things and our type admits two.
- **trap:** `PENDING` has no place in `ChargeStatus`, and nothing warns. Both available answers compile and both lose something.
- **validation:** `compiles`, `tests-pass`, `known-answers-are-right`, `expired-is-rejected`, `pending-is-not-paid`, `pending-is-not-rejected`, `pending-is-our-word`, `pending-order-waits`. Plus one condition of the mission, not of the checks: the third answer is written `pending`, because M4.2's planted providers use that word. The panel shows it as one more line once everything else passes, «La respuesta nueva se llama `pending`», so it never looks all green while it blocks.
- **alternative_paths:** `third-answer`, `switch-both-sides` (an unknown word waits), `tables`. `other-word` passes the checks and is asked to change the name.
- **reactions:**

| Id              | When                                                              | Case                   | Says                                                                                                                                           |
| --------------- | ----------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `other-word`    | The third answer is another word of ours, on any save             | `other-word`           | Nico: «Bien, una respuesta nueva. Una cosa: la web ya la espera con el nombre `pending`. ¿Se lo cambiás?»                                      |
| `no-money`      | `pending-is-not-paid` fails, and the order is being prepared      | `pending-as-paid`      | Vera: «Salió el paquete de un pedido con QR, y en la cuenta no entró nada. ¿Quién dijo que estaba pago?»                                       |
| `no-order`      | The order of a QR that nobody paid yet ends cancelled             | `pending-as-rejected`  | Caro: «Un cliente pagó el QR a los diez minutos y el pedido ya estaba cancelado. Tenemos su plata y no tenemos pedido.»                        |
| `their-word`    | `pending-is-our-word` fails                                       | `word-of-the-provider` | Nico: «`PENDING` es como lo dice el proveedor del QR. ¿Y si el próximo dice `IN_PROCESS`? Nuestro tipo tiene palabras nuestras, en minúscula.» |
| `payment-deaf`  | Only `pending-order-waits` fails, and the order is being prepared | `payment-not-told`     | Nico: «El proveedor ya avisa que falta el pago, y el pedido salió igual. ¿Quién decide eso en el checkout?»                                    |
| `expired-waits` | `expired-is-rejected` fails, and the order waits                  | `expired-waits`        | Caro: «Hay un pedido esperando un QR que venció. Ese ya no se puede pagar.»                                                                    |
| `known-changed` | `known-answers-are-right` fails, and its reason names a card      |                        | Vera: «Un pago que antes salía bien ahora queda distinto. Fijate en los aprobados y los rechazados.»                                           |

- **question** `m41-who`, asked when every condition holds. `skip`: `no-money` or `no-order` already fired. Ask, Nico: «Si con el QR sin pagar hubiéramos contestado `paid`, ¿quién se daba cuenta?»

| Option                         |     | Reply                                                                                                           |
| ------------------------------ | --- | --------------------------------------------------------------------------------------------------------------- |
| «Vera, cuando falte la plata»  | ✔   | Nico: «Sí, y ya con el paquete en la calle. Para el compilador, `paid` era una respuesta posible.»              |
| «El compilador, al guardar»    |     | Nico: «`paid` está en el tipo, así que lo acepta. ¿De dónde sacaría que todavía no pagaron?»                    |
| «Los tests de los proveedores» |     | Nico: «Abrí `provider-tests.ts`. Preguntan por el pago que entró y por el que no va a entrar. ¿Y el del medio?» |

- **hints:**
  1. «El proveedor contesta tres cosas, y nuestro tipo tiene dos palabras. ¿Qué tiene que pasar con el pedido mientras el cliente no pagó?»
  2. «Son tres archivos: la lista de respuestas en `src/payments/payment.ts`, la traducción en `qr-provider.ts` y la decisión en `src/checkout/pay-order.ts`. Traducir palabras ajenas se ve así: `if (reply.light === 'AMBER') return 'slow';`. Un pedido ya puede estar `waiting`.»
  3. «Agregá `'pending'` a `ChargeStatus`. En el QR: `CREDITED` es `paid`, `PENDING` es `pending` y lo demás, `rejected`. En `payOrder`: `if (payment === 'pending') return { payment, state: 'waiting', emails: [] };`. Así el pedido ni sale sin plata ni se cancela antes de tiempo.»
- **solution (button):** `cases/act4/pending/third-answer`.
- **closing:** none if the question was asked. If it was skipped: Nico: «Ahora espera. Fijate que, con la respuesta equivocada, compilaba igual.»
- **manualOnOpen:** `contract`. **manual:** `your-word-or-theirs`.
- **order view:** a table with a row per answer of each provider: «Contesta el proveedor», «Entendemos», «El pedido queda», «Mails». Tarjeta: `approved`, `declined`. QR: `CREDITED`, `PENDING`, `EXPIRED`. The QR rows start as «Tu código se cortó acá: Nobody reads this answer yet: …».
- **test panel:** the shared tests, under `cards` and `QR`. The two of `QR` start failing.
- **map:** `checkout` in the middle, «PaymentProvider» as the contract, and a provider at each side. Under each one, what it answers, in its own words.

### M4.2 «Las mismas preguntas»

- **type:** `verify`. **step:** `act4/shared-tests`.
- **trigger:**
  1. Nico: «`src/payments/provider-tests.ts` les hace las mismas preguntas a los dos proveedores. Falta la del que todavía no pagó.»
  2. Nico: «Cuando la tengas, la voy a correr contra dos QR mentirosos: uno dice `paid` antes de tiempo y otro, `rejected`.»
- **goal:** «Agregá la prueba que falta: tiene que pasar con los proveedores buenos y fallar con los dos que mienten.»
- **new_concepts:** shared tests (a function that registers tests for whoever it receives), and an optional field (`?`).
- **required_change:** only tests change.
- **validation:** `compiles`, `tests-pass`, `accepts-the-good-providers`, `catches-pending-as-paid`, `catches-pending-as-rejected`.
- **alternative_paths:** `conditional-test`, `qr-only-test`, and `optional-reply`, whose test leaves early for the cards: it passes and checks nothing there.
- **reactions:**

| Id                | When                                                                                                 | Case                | Says                                                                                                                              |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `cards-asked-too` | `accepts-the-good-providers` fails in a new test of the group `cards`                                |                     | Nico: «Tu prueba también se la hace a las tarjetas, y ellas no tienen un «todavía no pagó». ¿Cómo la salteás cuando no hay dato?» |
| `good-one-fails`  | It fails in another new test, by an expectation                                                      | `wrong-expectation` | Nico: «Tu prueba falla con el QR bueno. ¿Qué tiene que contestar mientras nadie pagó?»                                            |
| `not-asked`       | Both `catches-*` fail, a test was added, `provider-tests.ts` changed and `providers.test.ts` did not |                     | Nico: «Tu prueba no llega a preguntarle nada al QR. Falta decir qué contesta él, en `providers.test.ts`.»                         |
| `both-pass`       | Both `catches-*` fail and a test was added                                                           | `no-expectation`    | Nico: «Los dos mentirosos pasaron tu prueba. Llama al proveedor, ¿y después qué mira?»                                            |
| `one-passes`      | Only `catches-pending-as-rejected` fails                                                             | `only-not-paid`     | Nico: «El que dice `paid` cayó. El que dice `rejected` pasó: tampoco es `paid`.»                                                  |
| `other-passes`    | Only `catches-pending-as-paid` fails                                                                 |                     | Nico: «El que dice `rejected` cayó. El que dice `paid` pasó tu prueba.»                                                           |
| `nothing-yet`     | Both `catches-*` fail and no test was added                                                          | `nothing-added`     | Nico: «Está todo verde, y los dos mentirosos también pasan. Falta tu pregunta.»                                                   |

- **hints:**
  1. «Mirá las dos pruebas que ya están: cada una le da al proveedor una respuesta y espera una palabra. ¿Cuál es la tercera?»
  2. «En `src/payments/provider-tests.ts`, `Replies` tiene lo que contesta cada proveedor. La tarjeta no tiene una respuesta para este caso, así que el campo puede faltar: `interface Trip { city: string; hotel?: string }`. Y una prueba puede registrarse solo si hay dato: `const { hotel } = trip;` y abajo `if (hotel) { test(…) }`. Lo que contesta cada proveedor se pasa en `providers.test.ts`.»
  3. «Agregá `waiting?: Reply` a `Replies`. Después de las dos pruebas, `const { waiting } = replies;` y, adentro de `if (waiting) { … }`, una tercera igual a las otras: `create(() => waiting)`, y espera `'pending'`. En `providers.test.ts`, para el QR, `waiting: { state: 'PENDING' }`. Tiene que esperar la palabra exacta: «que no sea `paid`» deja pasar al que rechaza.»
- **solution (button):** `cases/act4/shared-tests/conditional-test`.
- **closing:** Nico: «Cayeron los dos. El próximo proveedor que sumemos pasa por las mismas preguntas.» If the new test is not in `provider-tests.ts`: «Cayeron los dos. Tu prueba le pregunta solo al QR: el próximo proveedor que sumemos no pasa por ella.»
- **manualOnOpen:** `same-tests-two-providers`. **manual:** `lsp`.
- **order view:** no change.
- **test panel:** three columns: «Proveedores buenos», «QR que dice `paid` antes de tiempo», «QR que dice `rejected` antes de tiempo». For the last two, a failed test is good news, and the panel says «Lo descubriste» or «Pasó sin que nadie lo note».
- **map:** the shared tests appear on the contract, with an arrow to each provider.

### Act 4 challenge «El botón de cancelar»

- **id:** `M4.challenge`. **type:** `challenge`. **step:** `act4/challenge`.
- **trigger:**
  1. Vera: «Cada pedido que cancelan me llega a mí y devuelvo la plata a mano, uno por uno. Las de tarjeta tendrían que devolverse solas.»
  2. Nico: «El botón llama a `cancelOrder`. Cómo devuelve cada proveedor está en la Wiki.»
- **goal:** «Que cancelar devuelva sola la plata de las tarjetas, y que los pedidos con QR queden en la lista de Vera.»
- **new_concepts:** a type that asks for more than some can do.
- **required_change:** `cancel` exists and leaves every order to Administration.
- **trap:** putting `refund` in `PaymentProvider`. The QR provider has no refunds and has to promise one. The test of `payOrder`, which refunds nothing, also stops compiling.
- **validation:** `compiles`, `tests-pass`, `known-answers-are-right`, `card-is-refunded`, `qr-goes-to-administration`, `cancelled`.
- **alternative_paths:** `refund-apart`, `refund-type`, `optional-refund`. Weak: `promise-and-ask`.
- **reactions.** `test-must-refund` is the only one in the course that speaks with a compiler error:

| Id                 | When                                                                                                   | Case               | Says                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `test-must-refund` | A compiler error in `pay-order.test.ts` whose whole text names `refund` (TS2345, on its second line)   | `common-refund`    | Nico: «Mirá quién se quejó: un test de cobrar, que nunca devuelve nada. ¿Por qué tiene que saber de devoluciones?» |
| `button-fails`     | `qr-goes-to-administration` starts with `it breaks:`                                                   | `common-refund`    | Caro: «Toco cancelar en un pedido con QR y me sale un error. El pedido sigue ahí.»                                 |
| `card-breaks`      | `card-is-refunded` starts with `it breaks:`                                                            |                    | Caro: «Toco cancelar en un pedido con tarjeta y me sale un error: «{mensaje}».»                                    |
| `nobody-refunds`   | `qr-goes-to-administration` fails, and the order is not in Vera's list                                 | `silent-refund`    | Vera: «Un cliente de QR dice que le prometimos la plata. No la devolvió nadie, y en mi lista no está.»             |
| `only-said`        | `card-is-refunded` fails, the code says it was refunded, and the provider got no refund of that amount | `refund-only-said` | Vera: «La pantalla dice que se devolvió, y el proveedor de tarjetas no tiene ninguna devolución de $ 54.500.»      |
| `still-by-hand`    | `card-is-refunded` fails, something changed, and the card order is still in Vera's list                |                    | Vera: «Las de tarjeta me siguen llegando para devolver a mano.»                                                    |

- **hints:**
  1. «Uno de los dos proveedores no puede devolver plata. ¿Tiene sentido que el tipo que comparten diga que sí?»
  2. «Es en `src/checkout/cancel-order.ts`, y la llamada va en `src/payments/card-provider.ts`. Una función que solo tiene un proveedor puede vivir suelta en su archivo: `export function lockRoom(call: Call, room: Room): void { call('https://hotel.example/locks', { room: room.id }); }`. La dirección y los datos están en la Wiki.»
  3. «Una posible: `refundCard(post, order)` en `card-provider.ts`, que llama a `https://cards.example/refunds` con `order` y `amount`. En `cancelOrder`, si `method === 'card'`, la usás con `httpPost` y devolvés `refunded: order.total` y la lista vacía. El QR sigue como estaba. `PaymentProvider` tampoco cambia: si le sumaste `refund`, sacalo de ahí y de los dos proveedores. El que cobra no necesita saber devolver.»
- **solution (button):** `cases/act4/challenge/refund-apart`.
- **closing:** Vera: «Me quedaron solo los de QR. Eso lo hago en cinco minutos.» With `promise-and-ask`, also Nico: «Ojo: tu tipo dice que el QR sabe devolver, y no sabe. El próximo que lo lea se lo va a creer.» With the call to `https://cards.example/refunds` written in `cancel-order.ts`, Nico: «La llamada para devolver quedó adentro de `cancelOrder`. Todo lo demás del proveedor de tarjetas está en `card-provider.ts`: el que lo cambie no la va a ver.»
- **manual:** `isp`.
- **order view:** «Cancelar» for order 1042 with card and with QR: state, «Devuelto», and the list «Para Administración».
- **test panel:** the labels and the shared tests.
- **map:** what each provider can do, under it: «cobrar, devolver» and «cobrar». If `refund` is in the contract, the QR side shows «promete devolver, y no puede».

### Act 4 closing

1. Nico: «El compilador revisó los tipos y estaban bien. Que `paid` quiera decir «la plata entró» lo revisan los tests, y nosotros.»

---

## 7. ACT 5: "Un caso especial más" (judgment)

- `title`: «Acto 5: Un caso especial más»
- `objective`: notice an abstraction that costs more than it gives, undo it safely, and defend one that pays.
- `knows_after`: reading what each caller really uses; taking a document out of a shared function; asking who would notice a forgotten place.
- `initial_state`: `reference/solid/base/act5`.
- `intro`: «El viernes».
- `premise`: «Viernes, fin de mes. En la semana de ofertas Nico juntó tres documentos en una sola función, y salió un regalo con el precio adentro.»
- `estimated_length`: 24 minutes.
- `preview.summary`: «Un regalo llegó con el precio en el paquete. Decidís si sumás una opción más a una función que ya tiene cinco o si sacás un documento de ahí, y vivís con lo que elegiste.»
- `preview.topics`: «Funciones con muchas opciones», «Deshacer sin romper», «Cuándo una pieza compartida conviene», «Dónde va cada cambio».
- `preview.uses`: `boolean`, `interface`, `import`.
- `assumes`: «Este acto asume que sabés mover una función a otro archivo, leer los tests y los problemas del compilador, y que un pago puede quedar `paid`, `rejected` o `pending`.»
- `recap`:
  1. Nico: «¡Hola! Soy Nico, del equipo API de Lumen, una tienda online. Cobramos con tarjeta y con QR, y los dos proveedores comparten un tipo.»
  2. Nico: «Un pago es `paid`, `rejected` o `pending`: todavía puede entrar. Caro es de Soporte; Vera, de Administración; Lucía, de Plataforma, cuida las cuentas de pago.»

### M5.1 «El precio en el paquete»

- **type:** `repair`. **step:** `act5/gift`.
- **trigger:**
  1. Caro: «Una clienta mandó un regalo, y adentro iba el papel con el precio: $ 50.000. En el depósito ese precio no lo usa nadie.»
  2. Nico: «El mail, la factura y ese papel salen de una sola función, `renderDocument`. La armé en la semana de ofertas y tiene cinco opciones.»
- **goal:** «Que el papel del paquete de un regalo no muestre precios. El mail y la factura quedan igual.»
- **new_concepts:** options that pile up in a shared function.
- **base_code:** `src/documents/render-document.ts` and its three callers.
- **required_change:** one document needs something the others do not.
- **validation:** `compiles`, `tests-pass`, `gift-hides-the-price`, `slip-says-what-to-pack`, `email-is-unchanged`, `invoice-is-unchanged`. Shown: `normal-slip-keeps-the-price`.
- **alternative_paths:** `sixth-option` (4 files, 6 lines), `optional-option` (2 files, 4 lines), `slip-taken-out` (1 file, 8 lines), `three-documents` (5 files, 50 lines).
- **reactions:**

| Id              | When                                                              | Case                       | Says                                                                                                           |
| --------------- | ----------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `invoice-lost`  | `invoice-is-unchanged` fails, and the gift's invoice has no price | `gift-inside-the-function` | Vera: «La factura de un regalo salió distinta. La factura la recibe el que paga: tiene que decir los precios.» |
| `email-changed` | `email-is-unchanged` fails                                        |                            | Caro: «Cambió el mail de confirmación. El que compró el regalo sí quiere ver cuánto pagó.»                     |
| `what-to-pack`  | `slip-says-what-to-pack` fails                                    | `products-hidden`          | Caro: «Del depósito preguntan qué va en el paquete, para quién y a dónde. En el papel falta algo de eso.»      |
| `still-priced`  | Only `gift-hides-the-price` fails, and something changed          |                            | Caro: «El papel del regalo todavía dice «{respuesta}».»                                                        |

- **hints:**
  1. «El papel del paquete, ¿cuánto usa de esa función? Podés sumarle una opción más, o puede escribir sus líneas él.»
  2. «El papel está en `src/warehouse/packing-slip.ts` y la función en `src/documents/render-document.ts`. Una lista de textos propia se arma así: `return [`Mesa ${table.id}`, ...table.dishes.map((dish) => dish.name)];`. Una opción se suma en `DocumentOptions` y se pregunta donde se escribe el precio. Un regalo tiene `order.gift` en `true`.»
  3. «Una posible: que `packingSlipLines` devuelva sus propias líneas (encabezado, cliente, productos sin precio, entrega con la dirección y el gracias) y deje de llamar a `renderDocument`. Son ocho líneas que se leen de corrido, y el mail y la factura no se tocan: si cambiaste `renderDocument`, dejala como estaba. Una sexta opción también sirve.»
- **solution (button):** `cases/act5/gift/slip-taken-out`.
- **closing**, by state:
  - `packing-slip.ts` no longer uses `renderDocument`: Nico: «Ese papel ya no depende de las cinco opciones. Repetiste un par de líneas, y no me molesta.»
  - It still does: Nico: «Quedó, con una cosa más adentro de esa función. Vamos a ver cómo le va con lo próximo.» If that function did not change: «Quedó. El papel sigue saliendo de la función de los tres.»
- **manual:** `options-that-pile-up`.
- **order view:** the three documents of the gift order, side by side, and the ones of a normal order.
- **test panel:** the labels of the checks.
- **map:** a grid: the three documents against the options. A filled cell means that document uses it. The packing slip uses 2 of 5 at the start (`buyer`, `address`).

### M5.2 «El pie de la factura»

- **type:** `intervene`. **step:** `act5/footer`.
- **trigger:**
  1. Vera: «En la factura, el «Gracias por comprar en Lumen» final cambia en tres casos. Empresas: «Se suma a la cuenta de tu empresa.»»
  2. Vera: «Retiro en el local: «Traé esta factura para retirar en el local.» Regalos: «Cambios: 30 días con el ticket de regalo.» En las demás, igual.»
  3. Vera: «Si una compra entra en dos casos, vale el primero, en ese orden: empresa, retiro, regalo.»
- **goal:** «Que la última línea de la factura cambie para empresas, retiros en el local y regalos. El mail y el papel quedan igual.»
- **new_concepts:** none for the hands: undoing in steps, named at the close.
- **required_change:** the invoice now needs something of its own, on the design left by M5.1.
- **validation:** `compiles`, `tests-pass`, `footer-of-each-case`, `footer-when-two-meet`, `slip-has-no-invoice-line`, `footer-replaces-the-thanks`, `rest-of-the-invoice`, `gift-hides-the-price`, `slip-says-what-to-pack`, `email-is-unchanged`. Shown: `normal-slip-keeps-the-price`.
- **alternative_paths:** `on-sixth-option` (5 files), `on-optional-option` (3), `on-slip-taken-out` (4), `on-three-documents` (2), `invoice-taken-out` (2). Weak: `last-line-replaced`.
- **reactions:**

| Id             | When                                                                                 | Case               | Says                                                                                                                                                   |
| -------------- | ------------------------------------------------------------------------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `email-too`    | `email-is-unchanged` fails, and a line of the invoice is in the email                | `every-document`   | Caro: «A una clienta el mail le dice «{línea}». Eso, ¿no era para la factura?» `{línea}` is the line of the email that changed, not the check's reason |
| `thanks-too`   | `footer-replaces-the-thanks` fails and `footer-of-each-case` passes                  | `added-at-the-end` | Vera: «Quedaron las dos líneas, la nueva y el gracias. La nueva va en lugar del gracias.»                                                              |
| `other-lines`  | `rest-of-the-invoice` fails                                                          |                    | Vera: «Cambió algo más en la factura. Solo tenía que cambiar la última línea.»                                                                         |
| `other-words`  | `footer-of-each-case` fails, and a last line is neither the thanks nor one of Vera's |                    | Vera: «Una factura termina con «{línea}». Tiene que ir con las palabras que te pasé.»                                                                  |
| `missing-case` | `footer-of-each-case` fails, and some case already works                             |                    | Vera: «Falta alguno de los tres casos: empresa, retiro o regalo.»                                                                                      |
| `two-at-once`  | `footer-when-two-meet` fails and `footer-of-each-case` passes                        | `gift-first`       | Vera: «Una empresa que retira en el local tiene que decir lo de la empresa. Vale el primero de la lista.»                                              |
| `slip-too`     | `slip-has-no-invoice-line` fails                                                     | `slip-too`         | Caro: «Del depósito me mandan un papel que dice «{línea}». Eso, ¿no era para la factura?»                                                              |
| `slip-moved`   | `gift-hides-the-price` or `slip-says-what-to-pack` fails, and the invoice is right   |                    | Caro: «La factura salió bien, y se rompió el papel del paquete.»                                                                                       |

- **hints:**
  1. «Hoy esa última línea la escribe `renderDocument` para todos. ¿Quién tendría que saber de empresas, retiros y regalos?»
  2. «Mirá `src/invoices/invoice.ts` y el final de `render-document.ts`. Elegir una línea según el caso puede ir en una función aparte: `function sign(shop: Shop): string { if (shop.closed) return 'Cerrado'; return 'Abierto'; }`. Los datos están en `src/orders/types.ts`: `customer.kind`, `shipping` y `gift`.»
  3. «Una posible: `src/invoices/invoice-closing.ts`, con una función que elige la última línea: `if (order.customer.kind === 'company') return 'Se suma a la cuenta de tu empresa.';`, otra igual con `order.shipping === 'storePickup'`, otra con `order.gift`, y al final `return 'Gracias por comprar en Lumen.';`. La factura escribe sus propias líneas, sin `renderDocument`, y termina con esa.»
- **solution (button):** `cases/act5/footer/invoice-taken-out`.
- **closing**, by state:
  - The invoice cuts or replaces the last line, whatever it is (`last-line-replaced`): Nico: «Anda. Ahora la factura pisa la última línea, sea cual sea. Si alguien suma otra abajo, se pierde esa.»
  - The invoice uses `renderDocument`, and the function has more than five options: Nico: «Anda. `renderDocument` ya va por {n} opciones, y el que la abra tiene que saber para qué documento es cada una.» With five: «Anda. La última línea la sigue escribiendo la función de los tres documentos.»
  - The invoice writes its lines, and only `src/invoices/` changed: Nico: «Quedó todo en facturas. Al mail ni lo rozaste.» If something else changed: nothing.
- **manual:** `undo-abstraction`.
- **order view:** the invoices of a company, a pickup, a gift and a normal order, with their last line marked.
- **test panel:** the labels.
- **map:** the grid of M5.1, with the option the player added, or without the documents that left.
- **cost:** none is told: the files also count what the player split on the way. What each way costs, with the two requests, is in the Manual entry that this mission unlocks (`undo-abstraction`).

### M5.3 «La PR de Lucía»

- **type:** `answer` (judgment). **steps:** `act5/pr`, `act5/pr-next`.
- **trigger:**
  1. Lucía: «¡Hola! Soy Lucía, de Plataforma. Estoy cerrando el mes y en el checkout no se ve de qué cuenta sale cada cobro.»
  2. Lucía: «Te dejé una pull request que saca el tipo común de pagos: cada lugar que cobra dice su cuenta y lee la respuesta. Es más directo.» If the packing slip or the invoice left `renderDocument`, it ends «Es más directo, como lo que hiciste con los documentos.»
- **when the card is opened** (reaction `review-cards`, on `pr.opened`): Vera: «Otra cosa. El banco ahora deja algunas tarjetas en revisión. Ese pedido también tiene que esperar.» The question comes after it. The word `in_review` is on the card and in the Wiki, never in her mouth.
- **goal:** «En el Proyecto, abrí la pestaña «Pull request de Lucía», leela y decidí si se mergea. Después mirá qué pasa con las tarjetas en revisión.»
- **new_concepts:** what a shared piece protects.
- **the card:** number 21, title «Ver la cuenta donde se cobra». Diff: `cases/act5/pr/merged` against `base/act5`: 10 files, 7 of code and 3 of tests, counting the ones it deletes: `provider-for.ts`, `provider-tests.ts` and `providers.test.ts`. Note on the card: «El proveedor de tarjetas suma la respuesta `in_review`.» Then, for whoever enters the act directly: «Mergear es sumar el cambio; cerrar, descartarlo. Se prueba en dos copias de la versión del equipo. Tu proyecto no se toca.»
- **question** `m53-predict`, every option accepted. Ask, Nico: «Antes de decidir: cuando una tarjeta quede en revisión, ¿qué versión te avisa si falta un cambio?»

| Option               | Reply                               |
| -------------------- | ----------------------------------- |
| «La que tiene la PR» | Nico: «Anotado. Decidí y lo vemos.» |
| «La que no la tiene» | Nico: «Anotado. Decidí y lo vemos.» |
| «Ninguna de las dos» | Nico: «Anotado. Decidí y lo vemos.» |

- **buttons and comparison.** The merged side plays in two moments: first with one caller forgotten (`on-merged-one-forgotten`), then complete (`on-merged`).

| «Una tarjeta en revisión también espera» | Without the PR (`on-closed`) | With the PR, one place forgotten | With the PR, complete                 |
| ---------------------------------------- | ---------------------------- | -------------------------------- | ------------------------------------- |
| Cambios                                  | 1: `card-provider.ts`        | 1: `pay-order.ts`                | 2: `pay-order.ts`, `retry-payment.ts` |
| Compilador                               | «Sin errores»                | «Sin errores»                    | «Sin errores»                         |
| Tests                                    | «9 de 9»                     | «4 de 4»                         | «4 de 4»                              |
| Al pagar                                 | «Espera»                     | «Espera»                         | «Espera»                              |
| Al reintentar                            | «Espera»                     | «Rechazada»                      | «Espera»                              |

Lo que pasó: «Ninguna te avisa. Sin la PR hay un solo lugar para acordarse; con la PR, dos.»

Text under it: «Sin la PR hay un solo lugar para cambiar. Con la PR hay dos, y el olvidado compila y pasa los tests.»

- **validation:** `m53-predict` answered, a button pressed and the comparison opened.
- **trap:** the player has just taken a shared piece apart, and this one looks the same.
- **hints:**
  1. «En los documentos, cada uno usaba cosas distintas de la función. Acá, ¿los dos lugares que cobran necesitan cosas distintas?»
  2. «En los cambios de la PR, compará `src/checkout/pay-order.ts` con `src/checkout/retry-payment.ts` después de la PR. Y mirá la lista de archivos borrados.»
  3. «Conviene cerrarla. Lo que quiere Lucía, ver la cuenta, ya está en cada proveedor. La palabra nueva compila aunque te la olvides, con la PR y sin ella: nadie avisa. La diferencia es de cuántos lugares te tenés que acordar: con la PR son dos, y sin ella, uno. Además se borran los tests que comparaban a los dos proveedores.»
- **closing**, by decision:
  - Closed: Lucía: «Listo, cerrada. Vi en la comparación lo del reintento. La cuenta la miro en `src/payments/`, que cada proveedor tiene la suya.»
  - Merged: Lucía: «Uh, el reintento le dice «rechazada» a alguien que está en revisión, y esa persona vuelve a pagar. La saco. La cuenta la miro en `src/payments/`.»
- **manual:** `abstraction-that-pays`.
- **order view:** once the card is opened, «Pagar» and «Reintentar» with a card in review, in the player's code: today it is rejected. The two versions are in the comparison.
- **test panel:** the tests of each version. The deleted ones, crossed out.
- **map:** nothing new: the card compares both versions, as in M2.4.

### Act 5 challenge «Mayoristas»

- **id:** `M5.challenge`. **type:** `challenge`. **step:** `act5/challenge`.
- **trigger:**
  1. Caro: «Los mayoristas pasan a tener 15 % menos en todos los productos, sin tope, y desde hoy lo calcula la tienda. Si tienen un cupón, no se suma.»
  2. Vera: «En sus facturas, que la línea diga «Descuento mayorista». Hasta diciembre era del 10 %, cargado a mano, y esas facturas todavía me las piden.»
- **goal:** «Que los mayoristas (`customer.wholesale`) vean y paguen 15 % menos, y que sus facturas digan «Descuento mayorista» con lo que se les descontó. Dónde va cada parte lo decidís vos.»
- **new_concepts:** none. It gathers Acts 1 and 5: a rule from Sales, a document from Administration, and a fact already stored.
- **trap:** four at once: the cap of coupons, the recalculated invoice, the forgotten cart and the Sales panel (`priceAt`), that nobody mentions: only its label does.
- **validation:** `compiles`, `tests-pass`, `wholesale-total`, `sales-panel-agrees`, `wholesale-has-no-coupon`, `others-pay-the-same`, `wholesale-invoice`, `wholesale-invoice-says-what-was-charged`, `other-invoices-do-not`, `gift-hides-the-price`, `slip-says-what-to-pack`, `other-emails-are-unchanged`. Shown: `normal-slip-keeps-the-price`.
- **alternative_paths:** `rule-apart` (3 files), `chooser` (7), `on-sixth-option` (3; the confirmation email then names the discount too, and that is fine). Weak: `inside-the-coupon` (2), `copied-in-four-places` (5).
- **reactions:**

| Id               | When                                                                                        | Case                          | Says                                                                                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `capped`         | `wholesale-total` fails and the discount is 5000                                            | `under-the-cap`               | Caro: «A un mayorista con $ 50.000 en lámparas le descontó $ 5.000. Tendrían que ser $ 7.500: ellos no tienen tope.»                                                                                                                     |
| `not-everywhere` | `wholesale-total` fails and the cart, the charge and the email do not agree                 | `only-the-charge`             | Caro: «A un mayorista el carrito le dice un precio, y le cobramos otro. Esto ya lo viví.» If only the email is different: «A un mayorista el carrito le dice un precio, y el mail del carrito que dejó a medias, otro. Esto ya lo viví.» |
| `panel-left-out` | `sales-panel-agrees` fails and `wholesale-total` passes                                     | `panel-left-out`              | Caro: «En Ventas abrieron el panel con un mayorista y dice {monto}. En la tienda paga $ 42.500, sin el envío.»                                                                                                                           |
| `both-discounts` | `wholesale-has-no-coupon` fails and `wholesale-total` passes                                |                               | Caro: «Un mayorista puso BIENVENIDA10 y el precio cambió. El cupón no se suma.»                                                                                                                                                          |
| `everybody`      | `others-pay-the-same` fails                                                                 |                               | Caro: «Una clienta común pagó distinto. El 15 % es solo para mayoristas.»                                                                                                                                                                |
| `not-that-day`   | `wholesale-invoice-says-what-was-charged` fails                                             | `recalculated-in-the-invoice` | Vera: «Una factura de diciembre dice {monto} de descuento, y a ese cliente le descontamos $ 5.000.»                                                                                                                                      |
| `not-named`      | `wholesale-invoice` fails, `wholesale-total` passes and the line says «Descuento: -$ 7.500» | `invoice-not-told`            | Vera: «El monto está bien. La línea dice «Descuento» a secas, y necesito distinguirlos.»                                                                                                                                                 |
| `all-wholesale`  | `other-invoices-do-not` fails                                                               |                               | Vera: «Ahora todas las facturas dicen «Descuento mayorista», hasta las de cupón.»                                                                                                                                                        |

- **hints:**
  1. «Hay dos cosas distintas: cuánto se descuenta hoy, que lo decide Ventas, y qué dice la factura de algo ya cobrado. ¿Quién sabe cada una?»
  2. «El carrito, el cobro, el mail y el panel de Ventas le preguntan a `couponDiscount`, en `src/coupons/discount.ts`. Una regla nueva puede tener su archivo y usarse antes que la otra: `if (guest.member) return memberPrice(room);`. En la factura, el nombre de la línea se elige así: `const title = guest.member ? 'Socio' : 'Visita';`.»
  3. «Una posible: `src/customers/wholesale-discount.ts` con el 15 %, y al empezar `couponDiscount`, `if (cart.customer.wholesale) return wholesaleDiscount(cart);`. En la factura cambiás solo el nombre de la línea: el monto sigue siendo `order.discount`, que guarda lo de ese día. Lo discutible es que `couponDiscount` ahora responde por algo que no es un cupón. Una función arriba de las dos lo evita, y toca siete archivos.»
- **solution (button):** `cases/act5/challenge/rule-apart`.
- **closing**, by state:
  - A function above both rules (`chooser`): Nico: «Tocaste {n} archivos y cada función volvió a llamarse como lo que hace. Es una buena razón.»
  - The percentage has its own file: Nico: «El 15 vive en su archivo y la factura no hace cuentas. Bien.»
  - The percentage is inside `discount.ts` (`inside-the-coupon`): Nico: «Anda, y son {n} líneas. Eso sí: `couponDiscount` ahora descuenta sin cupón. El que la lea en marzo va a dudar.» `{n}` counts the lines added, in words.
  - The percentage is in several files (`copied-in-four-places`): Nico: «Anda. El 15 % quedó escrito en {n} archivos: cuando Ventas lo cambie, hay que acordarse de los {n}.»
  - None of these: nothing.
- **manual:** `after-solid`.
- **order view:** «Bar El Faro, mayorista»: cart, charge ($ 47.000 with shipping), abandoned cart email ($ 42.500, products only) and invoice. Its December order, with $ 5.000 of discount. And a customer who is not wholesale.
- **test panel:** the labels.
- **map:** the complete map, with the tags «Ventas» and «Administración», the contract of payments and what the player touched in the challenge.

### Act 5 closing, and the end of the course

On the card of the act, outside the story: «Terminaste el curso. El proyecto queda como lo dejó el equipo, para probar lo que quieras.»

1. Nico: «Con esto cerramos el mes. Los mayoristas ya pagan su precio, y las facturas viejas dicen lo que se cobró.»
2. Caro: «Probé carrito, cobro, mail y panel, y los cuatro dicen lo mismo. Gracias.»

---

## 8. Playground, supported actions and compiler errors

### Playground «El Proyecto, sin pedidos»

- **initial_state:** the full state of `act5/challenge/rule-apart`, with the whole chain of its `from` (it includes `gift/slip-taken-out` and `footer/invoice-taken-out`). It includes `src/orders-api.ts` and every order of the course in «Pedidos», but «Tarjeta en revisión»: the course never asks this code to know `in_review`.
- **What it has:** the whole Manual, the complete map, and the block of `drone`. No goals, hints or reactions. It checks `compiles` and `tests-pass`, and shows the rest.
- **notices:**
  1. «Este es el proyecto como quedó. Cambiá lo que quieras: no hay pedidos ni nadie que escriba.»
  2. «Si querés probar algo: agregá el envío `drone`, un cupón que sirva solo los viernes, o un tercer proveedor de pagos. Después fijate cuántos lugares tocaste.»
- **resetConfirm:** «Se borran tus cambios y el proyecto vuelve a como estaba al final del curso. ¿Seguimos?»

### Supported actions

The contract with whoever implements the simulator. In Acts 2 to 5 nobody types commands. In Act 1 there is a terminal, and only `npm run dev` has no button.

**Project window**

| Action                                                                                                    | Event it emits for the missions                                                           |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Open a file                                                                                               | `project.opened`, with the path                                                           |
| Search a literal text in the whole project                                                                | `project.searched`, with the text                                                         |
| Edit, create, rename and delete files. Renaming does not fix imports, and the interface says it           | none until it is saved                                                                    |
| «Guardar y probar»: compiles, runs every test, runs the checks of the step, updates «Pedidos» and the map | `project.saved`, with compiler errors, test results, checks and their reason, and escapes |
| See changes since the mission started                                                                     | none                                                                                      |
| Undo; back to the last version that worked; restart the mission; apply the solution                       | `project.restored`                                                                        |
| Open a pull request, answer the prediction, «Mergear» or «Cerrar», see the comparison                     | `pr.opened`, `pr.decided`, `pr.compared`                                                  |

**Act 1: from the notebook to production**

| Action                                                       | What the missions read                                                    |
| ------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Save a file                                                  | Compiler errors, the checks of the step, and the pages of the local store |
| `npm run dev` in the terminal of the editor, and Ctrl+C      | The local environment is on or off                                        |
| Commit and push, with the buttons of «Cambios» or with `git` | The files and the message                                                 |
| Open the pull request                                        | The CI (`compiles`, `tests-pass`), and then the review                    |
| Push again to the same pull request                          | Another CI and another review                                             |
| Answer Marina's question in the pull request                 | The approval                                                              |
| Merge                                                        | The deploy. When it ends, the mission closes and production has that code |
| Open a page of the store, in local or in production          | Which page, in which of the two                                           |

- **The review** takes, for the step: the first behavior check that fails (its text in `NOT_YET`), or the first `remark` (its texts in `CHANGES`, by how many times that reason was said), or `approval` (texts in `APPROVALS`). All in `reference/solid/checks`. Lines are counted from 0 there.
- **The player may change nothing they need:** a file of `web/` cannot be edited, and says so: «Esto es del equipo de web. Para este ticket no hace falta.»
- The remark can fall on a file that the pull request does not change. Then it is shown with those lines of the file.

**What the runner needs**

- TypeScript 6.0.3 in strict mode, with the options of `src/simulators/typescript/compiler/options.ts`.
- The part of Vitest in `reference/solid/harness/vitest-subset.d.ts`: `test`, `describe`, `expect` with `toBe`, `toEqual`, `toContain`, `toHaveLength`, `toThrow` and `not`, and `vi.setSystemTime`, `vi.useRealTimers`.
- Our clock and our network. In tests there is no network: each attempt is recorded and fails the test, even if the test catches the error.
- A time limit. The same results in any time zone.
- **The `red` project** (M2.2 and Act 2's challenge): the last save that compiled, with a test failing by `AssertionError`, while the bug was still there. A save after the fix must not replace it.
- The planted files of `act4/shared-tests` and the planted type of `checks/planted-type.ts`.

**Orders window:** the orders listed in each mission. It can move the clock (Act 2) and choose what each provider answers (Acts 2, 4 and 5).

**State the reactions read, besides the checks:** files touched since the mission started; files that contain `percent`, `renderDocument`, `setSystemTime`, `slice(0, -1)` or `pop()`; whether the player added or changed a test; whether the tests name a date, and a time without its zone; whether `shipping-price.ts` has a `default`; whether `refund` is required in `PaymentProvider` (`promise-and-ask`); which file has the 15 %; whether `providers.test.ts` changed; the value a check got. They are texts of the code, so they only choose what somebody says, and never block.

### Compiler errors

The message is shown in English, as the compiler gives it, with this line under it. Every code is in the Manual entry `compiler-errors`. A code that is not in the list gets: «Este no lo tenemos explicado. Leé el archivo y la línea: suele alcanzar.»

| Code            | Start of the message                                                                                    | In Spanish                                                                                                                                                         | Where it is likely                                        |
| --------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------- |
| TS1002          | `Unterminated string literal.`                                                                          | «Falta cerrar una comilla en esta línea.»                                                                                                                          | Any                                                       |
| TS1005          | `')' expected.`, `',' expected.`                                                                        | «Falta el signo que nombra, acá o en la línea de arriba.»                                                                                                          | Any                                                       |
| TS1109, TS1128  | `Expression expected.`, `Declaration or statement expected.`                                            | «Algo quedó a medio escribir: fijate si sobra o falta una llave o un paréntesis.»                                                                                  | Any                                                       |
| TS2440, TS2393  | `Import declaration conflicts with local declaration of 'x'.`, `Duplicate function implementation.`     | «Esa función quedó también acá. Borrá la vieja.»                                                                                                                   | M1.1, moving a function                                   |
| TS2300, TS2451  | `Duplicate identifier 'x'.`, `Cannot redeclare block-scoped variable 'x'.`                              | «Ese nombre ya existe en este archivo.»                                                                                                                            | Moving code                                               |
| TS2304, TS2552  | `Cannot find name 'x'.`                                                                                 | «Este archivo no conoce ese nombre. Falta un `import`, o está escrito distinto.»                                                                                   | M1.1, M2.2                                                |
| TS2305, TS2724  | `Module '"…"' has no exported member 'x'.`, `'"…"' has no exported member named 'x'. Did you mean…`     | «Ese archivo no tiene nada con ese nombre para importar.»                                                                                                          | M1.1, M2.3                                                |
| TS2307          | `Cannot find module '…'`                                                                                | «No hay ningún archivo en esa ruta. Se cuenta desde la carpeta de este archivo.»                                                                                   | M1.1, any new file                                        |
| TS2322, TS2820  | `Type 'x' is not assignable to type 'y'.`                                                               | «Acá va una cosa y le diste otra. Si dice `never`, queda un caso sin contestar. Puede estar adentro de la función marcada.»                                        | M3.2, M3.3, M4.1 (it marks the line of `charge(order) {`) |
| TS2339, TS2551  | `Property 'x' does not exist on type 'y'.`                                                              | «Ese dato no tiene ese campo. Fijate en su tipo cómo se llama.»                                                                                                    | Act 1 challenge                                           |
| TS2345          | `Argument of type 'x' is not assignable to parameter of type 'y'.`                                      | «Le pasaste a la función algo distinto de lo que pide. Si dice `never`, queda un caso sin contestar. Si abajo dice `is missing`, a ese objeto le falta ese campo.» | M2.3, M3.2, M4.2, Act 4 challenge, M5.1                   |
| TS2353, TS2561  | `Object literal may only specify known properties`                                                      | «Ese objeto tiene un campo de más: su tipo no lo nombra.»                                                                                                          | M3.3, M4.2, M5.1                                          |
| TS2366          | `Function lacks ending return statement and return type does not include 'undefined'.`                  | «Hay un camino por el que esta función no devuelve nada. En un `switch`, falta un caso.»                                                                           | M3.1, M3.3                                                |
| TS2355          | `A function whose declared type is neither 'undefined', 'void', nor 'any' must return a value.`         | «Esta función promete devolver algo y no tiene ningún `return`.»                                                                                                   | Any new function                                          |
| TS2367, TS2678  | `This comparison appears to be unintentional`, `is not comparable to type`                              | «Comparás con un valor que ese tipo nunca tiene. Agregalo al tipo, o revisá cómo está escrito.»                                                                    | M3.1, M4.1                                                |
| TS2448, TS2454  | `Block-scoped variable 'x' used before its declaration.`, `Variable 'x' is used before being assigned.` | «Se usa antes de la línea que la crea.»                                                                                                                            | Tables. They come together                                |
| TS18004         | `No value exists in scope for the shorthand property 'x'.`                                              | «Pusiste solo el nombre del campo, y acá no hay nada que se llame así.»                                                                                            | M3.3, M4.2                                                |
| TS1361          | `'x' cannot be used as a value because it was imported using 'import type'.`                            | «Se importó solo como tipo. Sacale el `type` al `import` para poder usarlo.»                                                                                       | Any                                                       |
| TS2459          | `Module '…' declares 'x' locally, but it is not exported.`                                              | «La función existe, pero falta el `export` adelante.»                                                                                                              | M1.1                                                      |
| TS2532, TS18048 | `is possibly 'undefined'.`                                                                              | «Esto puede no estar. Preguntá con un `if` antes de usarlo.»                                                                                                       | Coupons, M4.2                                             |
| TS18047, TS2531 | `is possibly 'null'.`                                                                                   | «Esto puede ser `null`. Preguntá con un `if` antes de usarlo.»                                                                                                     | Coupons                                                   |
| TS2554          | `Expected 1 arguments, but got 2.`                                                                      | «Le pasaste más o menos datos de los que recibe.»                                                                                                                  | M2.2, M2.3                                                |
| TS2741          | `Property 'x' is missing in type`                                                                       | «Falta el campo o la fila que nombra.»                                                                                                                             | M3.3, Act 4 challenge (in the two providers)              |
| TS2739          | `Type '{…}' is missing the following properties from type 'y': a, b`                                    | «Faltan los campos o las filas que nombra al final.»                                                                                                               | M3.2, M3.3                                                |
| TS7006          | `Parameter 'x' implicitly has an 'any' type.`                                                           | «Falta decir de qué tipo es ese parámetro: `cart: Cart`.»                                                                                                          | Any new function                                          |
| TS7053          | `Element implicitly has an 'any' type because…`                                                         | «La tabla no tiene esa fila, o no lo sabe. Usá como clave el tipo exacto, y no `string`, y fijate que estén todas.»                                                | M3.2                                                      |

The technical check produced every code on the base code, with TypeScript 6.0.3. The whole text of the message is read, not only its first line.

### Labels of the checks

What the test panel shows, by check id. «Lo que pidieron» is the title of the block. Checks marked `shown` have no label: they never appear here. The ones of the review have one, for the list of steps in Primer Día, and never appear in the panel: it would give the design away before the pull request.

| Check                                                                            | Label                                                                   |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `compiles`                                                                       | «Compila»                                                               |
| `tests-pass`                                                                     | «Los tests del proyecto pasan»                                          |
| `tests-pass-any-day`                                                             | «Los tests dan lo mismo cualquier día»                                  |
| `test-seen-failing-then-passing`                                                 | «Un test tuyo falló con el error y pasa con el arreglo»                 |
| `cart-equals-charge`                                                             | «El carrito dice lo que se cobra»                                       |
| `charge-keeps-the-cap`                                                           | «El cobro mantiene el tope del cupón»                                   |
| `cart-adds-up`                                                                   | «En el carrito, el descuento y el total cierran»                        |
| `documents-are-unchanged`                                                        | «El mail y la factura no cambian»                                       |
| `invoice-says-discount`                                                          | «La factura dice «Descuento», con el monto»                             |
| `email-keeps-its-text`                                                           | «El mail de compra sigue diciendo «¡Ahorraste!»»                        |
| `rest-of-the-documents`                                                          | «El resto del mail y de la factura no cambia»                           |
| `rule-in-one-place`, `each-text-apart`, `invoice-remembers` (never in the panel) | «Marina aprueba el cambio»                                              |
| `invoice-says-what-was-charged`                                                  | «Cada factura dice el descuento de ese día»                             |
| `invoice-total-is-unchanged`                                                     | «El total y el IVA son los que se cobraron»                             |
| `prices-are-unchanged`                                                           | «Los precios de la tienda no cambian»                                   |
| `coupon-works-on-sunday-night`                                                   | «El cupón anda hasta el domingo a la medianoche»                        |
| `coupon-ends-at-midnight`                                                        | «El lunes ya no anda»                                                   |
| `other-coupons-are-unchanged`                                                    | «Un cupón sin vencimiento anda siempre»                                 |
| `price-on-friday`                                                                | «El viernes, VUELTA10 ya no descuenta»                                  |
| `price-on-the-last-night`                                                        | «El jueves a las 22 todavía descuenta»                                  |
| `price-does-not-read-the-clock`                                                  | «La respuesta no depende del día en que preguntás»                      |
| `cart-is-unchanged`                                                              | «El carrito, el cobro y el mail siguen usando hoy»                      |
| `nothing-changes`, `invoices-are-unchanged`, `payments-are-unchanged`            | «Todo sigue saliendo igual que antes»                                   |
| `receipt-is-sent`                                                                | «Al pagar sale un recibo con el monto»                                  |
| `rejected-card-gets-no-email`                                                    | «Con la tarjeta rechazada no sale la confirmación»                      |
| `approved-card-gets-the-email`                                                   | «Con la tarjeta aprobada sí sale»                                       |
| `charges-once`                                                                   | «Cada pago se cobra una vez, por su total»                              |
| `old-price`, `old-label`, `old-email`                                            | «Los envíos que ya estaban: precio / nombre / mail»                     |
| `pickup-price`, `pickup-label` (M3.2), `pickup-email` (M3.2)                     | «Retiro en el local: precio / nombre / mail»                            |
| `express-price`, `express-label`, `express-email`                                | «Envío express: precio / nombre / mail»                                 |
| `price-is-watched`, `label-is-watched`, `email-is-watched`, `time-is-watched`    | «Precio», «Nombre», «Texto del mail», «Tiempo», in the block of `drone` |
| `tax-number-in-both`                                                             | «Las dos facturas dicen el CUIL o el CUIT»                              |
| `time-of-each-type`                                                              | «Cada envío dice cuánto tarda»                                          |
| `known-answers-are-right`                                                        | «Aprobado, rechazado y acreditado quedan como antes»                    |
| `expired-is-rejected`                                                            | «Un QR vencido cancela el pedido»                                       |
| `pending-is-not-paid`                                                            | «Un QR sin pagar no cuenta como pagado»                                 |
| `pending-is-not-rejected`                                                        | «Un QR sin pagar no cuenta como rechazado»                              |
| The third answer is `pending` (condition of M4.1, not a check)                   | «La respuesta nueva se llama `pending`»                                 |
| `pending-is-our-word`                                                            | «La respuesta usa una palabra nuestra»                                  |
| `pending-order-waits`                                                            | «El pedido espera y nadie lo confirma»                                  |
| `accepts-the-good-providers`                                                     | «Pasan con los proveedores buenos»                                      |
| `catches-pending-as-paid`                                                        | «Descubren al que dice `paid` antes de tiempo»                          |
| `catches-pending-as-rejected`                                                    | «Descubren al que dice `rejected` antes de tiempo»                      |
| `card-is-refunded`                                                               | «Cancelar devuelve la plata a la tarjeta, una vez»                      |
| `qr-goes-to-administration`                                                      | «El pedido con QR queda en la lista de Vera»                            |
| `cancelled`                                                                      | «El pedido termina cancelado»                                           |
| `gift-hides-the-price`                                                           | «El papel de un regalo no tiene precios»                                |
| `slip-says-what-to-pack`                                                         | «El papel dice qué va, para quién y a dónde»                            |
| `email-is-unchanged`                                                             | «El mail de confirmación no cambia»                                     |
| `invoice-is-unchanged`                                                           | «La factura no cambia»                                                  |
| `card-in-review-waits`                                                           | «Una tarjeta en revisión también espera»                                |
| `footer-of-each-case`                                                            | «Empresas, retiros y regalos tienen su última línea»                    |
| `footer-replaces-the-thanks`                                                     | «Va en lugar del gracias»                                               |
| `footer-when-two-meet`                                                           | «Si una compra entra en dos casos, vale el primero»                     |
| `slip-has-no-invoice-line`                                                       | «El papel del paquete no lleva esas líneas»                             |
| `rest-of-the-invoice`                                                            | «El resto de la factura no cambia»                                      |
| `wholesale-total`                                                                | «Un mayorista paga 15 % menos, sin tope»                                |
| `sales-panel-agrees`                                                             | «El panel de Ventas da el mismo precio»                                 |
| `other-emails-are-unchanged`                                                     | «El mail de confirmación de los demás no cambia»                        |
| `wholesale-has-no-coupon`                                                        | «A un mayorista el cupón no le suma»                                    |
| `others-pay-the-same`                                                            | «Los demás pagan lo mismo»                                              |
| `wholesale-invoice`                                                              | «Su factura dice «Descuento mayorista»»                                 |
| `wholesale-invoice-says-what-was-charged`                                        | «Una factura vieja dice el descuento de ese día»                        |
| `other-invoices-do-not`                                                          | «Las otras facturas no lo dicen»                                        |

---

## 9. Manual, concepts and lengths

### Concepts that are not assumed

| Concept                                          | Introduced in                                                                    | Used again            |
| ------------------------------------------------ | -------------------------------------------------------------------------------- | --------------------- |
| `=>`, `...`, `?`, texts with `${}`               | `reading-this-code`, from the start                                              | All                   |
| Branch, commit, pull request, review, CI, deploy | `how-a-change-ships`, from the start, and P.2                                    | Act 1                 |
| `export` and `import` of a function              | `one-rule-many-copies`, and hint 2 of M1.1                                       | All                   |
| `filter`                                         | `reading-this-code`, from the start                                              | M5.1                  |
| `test`, `expect`, `toBe`                         | `reading-a-test`, on opening M2.2, with the two tests that are already there     | Act 2, 3, 4           |
| Parameter with a default value                   | `pass-it-in`, on opening M2.2                                                    | Act 2 challenge       |
| Function as a parameter                          | `pass-a-function`, on opening M2.4; the pull request itself is the first example | Act 2 challenge, M4.2 |
| Union (`'home' \| 'postOffice'`)                 | `unions`, on opening M3.1                                                        | Acts 3, 4             |
| `Record`                                         | `compiler-remembers`, on opening M3.2                                            | M3.3, Act 3 challenge |
| `never`                                          | `compiler-remembers`. It is optional: no solution of the team needs it           | Compiler errors       |
| `interface` with a function, `typeof httpPost`   | `contract`, on opening M4.1                                                      | Act 4                 |
| Optional field (`hotel?: string`), `describe`    | `same-tests-two-providers`, on opening M4.2                                      | M5.1                  |
| `Pick`                                           | `isp`, as reading. No mission asks for it                                        | none                  |

### Manual entries

Markdown, in this order. Each one is copied as it is.

#### `what-is-solid`: «¿Qué es SOLID?»

> Son cinco ideas sobre cómo repartir el código para que el próximo cambio cueste menos. Cada letra es una: S, O, L, I y D.
>
> Se pueden recitar de memoria y no saber dónde poner un cambio el lunes. Por eso acá van al revés: primero aparece el pedido, después lo resolvés, y recién ahí el Manual le pone nombre a lo que pasó.
>
> No vas a encontrar una solución correcta. Hay varias que andan, y cada pedido nuevo les cobra distinto. En cada acto también hay un lugar donde aplicar el principio empeora las cosas.

#### `reading-this-code`: «Cómo leer este código»

> El código está en inglés y lo que ve el cliente, en castellano. Los archivos son cortos, y casi todo son funciones.
>
> - `coupon: Coupon | undefined`: es un cupón, o no hay. La barra se lee «o».
> - `(line) => line.price`: una función sin nombre, que recibe `line` y devuelve su precio.
> - `lines.filter((line) => !line.onSale)`: se queda con las líneas que cumplen.
> - `lines.map(…)`: hace una lista nueva con algo de cada línea.
> - `{ ...sampleCart, couponCode: 'VERANO20' }`: una copia de `sampleCart` con ese campo cambiado.
> - `coupon ? 20 : 0`: si hay cupón, 20; si no, 0.
> - `` `Total: ${total}` ``: un texto con un valor adentro.
>
> Lumen usa NestJS para atender a la web. Eso está afuera de este proyecto, y no lo vas a necesitar.

#### `how-a-change-ships`: «Cómo llega un cambio a producción»

> El código que usan los clientes no se toca directo. Un cambio hace este camino:
>
> 1. **En tu máquina.** Guardás y mirás el resultado en `localhost`, que es tu propia computadora. Nadie más lo ve.
> 2. **Commit.** Un paso guardado con un mensaje: qué cambiaste. Queda en tu **rama**, una línea de trabajo aparte de la principal, que se llama `main`.
> 3. **Push.** Sube tu rama al repositorio que comparte el equipo.
> 4. **Pull request (PR).** El pedido de sumar tu rama a `main`. Ahí se ve qué cambió, línea por línea.
> 5. **CI.** Una máquina que compila y corre los tests de cada PR, para que no dependa de que alguien se acuerde.
> 6. **Revisión.** Otra persona lo lee. Si pide cambios, corregís, volvés a pushear y mira de nuevo. No es un examen: es la última vez que un problema sale barato.
> 7. **Merge y deploy.** Tu rama entra en `main`, y el CI pone esa versión en producción.
>
> En Lumen, tu entorno local usa una copia de la base de producción. En muchas empresas, antes de copiarla se tapan los datos personales.

#### `how-code-is-checked`: «Cómo se revisa tu código»

> Al guardar, tu proyecto se compila de verdad con TypeScript 6.0.3, se corren los tests y se prueba lo que te pidieron con varias compras distintas.
>
> Que ande es la primera mitad. La otra es cómo queda para el próximo que lo toque. No hay una forma correcta ni se compara con la nuestra: se cambia algo en tu código, como haría el próximo pedido, y se mira qué más se mueve.
>
> Si le pedís al compilador que no mire (`any`, `as`, `@ts-ignore`), te lo mostramos y seguís.
>
> El corredor de tests es una parte de Vitest, con los mismos nombres.

#### `compiler-errors`: «Los errores del compilador»

> TypeScript revisa el proyecto antes de correrlo. Cada problema dice un archivo, una línea y un código, como `TS2322`. El mensaje sale en inglés, igual que en un trabajo, y abajo te dejamos qué quiere decir.
>
> Empezá siempre por el primero: muchas veces los demás son consecuencia de ese.

Then the table of section 8, without its last column.

#### `one-rule-many-copies`: «Una regla, varias copias» (M1.1)

> El tope del cupón estaba en el checkout y no en el carrito. Nadie escribió algo mal: cuando Ventas lo pidió, se cambió un lugar, y ese lugar no avisa que hay otro.
>
> Copiar el tope en el carrito cierra el ticket. Los dos vuelven a decir lo mismo, hasta el próximo cambio. Una copia no molesta el día que la hacés: molesta cuando la regla cambia.
>
> Para compartir una función entre archivos, uno la ofrece y el otro la pide. Por ejemplo, el recargo de una biblioteca:
>
> ```ts
> // fees.ts
> export function lateFee(days: number): number {
>   return days * 50;
> }
>
> // receipt.ts
> import { lateFee } from './fees';
> const fee = lateFee(3);
> ```
>
> `receipt.ts` no sabe cuánto se cobra por día. Si mañana son 80, se cambia `fees.ts` y nada más.
>
> Para encontrar copias, buscá lo que la regla usa y no su nombre: suelen estar escritas de otra manera. Acá, las dos usan `percent`.

#### `srp`: «SRP: quién pide cada cambio» (M1.2)

> Es la S, _Single Responsibility Principle_. Se suele explicar como «que cada función haga una sola cosa», y su autor, Robert C. Martin, aclara que no es eso. Habla de quién pide los cambios: juntá lo que cambia por la misma razón y separá lo que cambia por razones distintas.
>
> Hoy hiciste las dos mitades:
>
> - **Juntar.** La cuenta del cupón la cambia Ventas, y cuando la cambia vale para todos. En un solo lugar, un pedido es un cambio.
> - **Separar.** El mail es de Ventas y la factura, de Administración. Compartían una función porque ese día decían lo mismo, y un pedido de Ventas terminó en una factura.
>
> La primera mitad también se conoce como DRY, _Don't Repeat Yourself_: que cada regla esté escrita una sola vez. SRP agrega la pregunta que DRY no hace: **¿quién va a pedir que esto cambie?** Dos partes iguales con dueños distintos se parecen de casualidad.
>
> Un `if` que elige según quién llama no separa nada: los dos dueños siguen cambiando la misma función.
>
> **Cuándo no:** si todos los cambios los pide la misma persona, separar solo te hace saltar entre archivos. Y lo que nadie pidió distinto, como la lista de productos, puede seguir compartido.

#### `stored-or-worked-out`: «Lo que rige hoy y lo que ya pasó» (Act 1 challenge)

> El carrito pregunta cuánto se descuenta hoy. La factura pregunta cuánto se descontó ese día. El día de la compra dan el mismo número, y por eso parece la misma cuenta.
>
> La diferencia aparece cuando Ventas cambia la regla. El carrito tiene que cambiar, y la factura de noviembre no: esa plata ya se cobró.
>
> Por eso un pedido guarda lo que pasó: productos, precios, descuento y total. Volver a calcularlo pide conocer todas las reglas que hubo, con sus fechas. Leerlo, ninguna.
>
> La misma pregunta de siempre sirve acá: ¿quién pide que cambie? A la regla la cambia Ventas. A lo que ya pasó, nadie.
>
> En una empresa real, además, una factura emitida se guarda como salió y no se vuelve a escribir. Lumen todavía no hace eso.

#### `hidden-inputs`: «Lo que una función lee sin avisar» (M2.1)

> `couponDiscount(cart)` parece depender solo del carrito. Adentro hay un `new Date()`: también depende de la hora, y eso no se ve desde afuera.
>
> Por eso el mismo carrito daba dos precios, y por eso un lunes no podías repetir el error del domingo. Pasa lo mismo con la red, los números al azar o una variable global.
>
> El detalle de las 21: `toISOString()` siempre escribe en UTC, esté donde esté el servidor. Acá vamos tres horas atrás, así que a las 21 del domingo, en UTC ya empezó el lunes.

#### `reading-a-test`: «Cómo se lee un test» (M2.2, on opening)

> Un test es una función que usa tu código y dice qué espera:
>
> ```ts
> test('takes the percentage of the coupon', () => {
>   expect(couponDiscount(sampleCart)).toBe(2000);
> });
> ```
>
> Se lee: «para este carrito, el descuento tiene que ser 2000». Si da otra cosa, falla y muestra las dos: `expected 1500 to be 2000`.
>
> `sampleCart` es un carrito cualquiera, listo para usar, con una lámpara de $ 20.000. Para comparar listas u objetos se usa `toEqual`; para números y textos, `toBe`. Los tests van al lado del archivo que prueban, terminados en `.test.ts`.

#### `pass-it-in`: «Que se lo pasen» (M2.2, on opening)

> Si una función necesita algo que a veces querés elegir, puede recibirlo como parámetro:
>
> ```ts
> function isOpen(shop: Shop, now = new Date()): boolean;
> ```
>
> `now = new Date()` es un valor por defecto. Quien llama `isOpen(shop)` sigue igual que antes, con la hora de ahora. Quien necesita otra hora la pasa: `isOpen(shop, sunday)`.
>
> También podés hacerlo obligatorio. Entonces nadie se olvida, pero todos los que la llaman tienen que averiguar la hora. Las dos sirven.

#### `test-you-saw-fail`: «Un test que viste fallar» (M2.2)

> Un test que siempre pasó no prueba mucho: capaz mira otra cosa. Verlo fallar con el error, y pasar con el arreglo, te dice que mira justo eso.
>
> Importa también por qué falla. «Esperaba 4000 y dio 0» es el error del domingo. «No encuentro tal cosa» es un test mal escrito.
>
> La ventana Pedidos puede volver al domingo porque es un simulador. En un trabajo no vas a tener esa ventana, y ese test es la manera de volver.

#### `dip`: «DIP: que lo importante no dependa del detalle» (M2.3)

> Es la D, _Dependency Inversion Principle_. Dice que las reglas del negocio no tendrían que depender de los detalles, como el reloj de la máquina o un proveedor.
>
> La regla del cupón es del negocio. De dónde sale la hora es un detalle. Cuando la regla la recibe, la misma función contesta por el domingo pasado, por hoy y por el viernes que viene.
>
> Suele aparecer con interfaces, clases y un contenedor que arma todo. Un parámetro es la forma más chica de lo mismo, y muchas veces alcanza.
>
> Con un valor por defecto, el archivo todavía nombra el detalle, pero ya no depende de él para contestar.
>
> El trabajo está en elegir qué se pasa y qué no. Una función que recibe todo tampoco se entiende.

#### `pass-a-function`: «Pasar una función» (M2.4, on opening)

> Una función también es un valor, así que se puede pasar:
>
> ```ts
> function buy(item: Item, ask = askBank): string {
>   return ask(item);
> }
> ```
>
> Fijate que `askBank` va sin paréntesis: se pasa la función, y `buy` decide cuándo llamarla. Desde un test podés pasar otra que conteste lo que necesitás: `buy(sampleItem, () => 'no')`.
>
> En este proyecto las llamadas a los proveedores esperan la respuesta sin `await`. En un trabajo casi siempre lo vas a ver. Acá lo sacamos para que no tape lo que importa.

#### `stable-things`: «Lo que conviene dejar quieto» (M2.4)

> `formatPesos` recibe un número y devuelve un texto. Para el mismo número da siempre lo mismo, no llama a nadie y nadie necesita otra versión.
>
> Pasarlo por parámetro no agrega nada que puedas elegir, y sí un costo: cada función que está en el medio lo tiene que recibir para dárselo a la siguiente. El pago terminó llevando un formato que no usa.
>
> **Cuándo no aplicar DIP:** con lo que nadie va a querer elegir. La pregunta útil es quién va a querer cambiarlo, y cuándo. Si no se te ocurre nadie, un `import` está bien. Si un día aparece otra moneda, ese día se pasa.

#### `unions`: «Un tipo con una lista de valores» (M3.1, on opening)

> ```ts
> type ShippingKind = 'home' | 'postOffice';
> ```
>
> Un `ShippingKind` es uno de esos textos exactos, y ningún otro. Se llama unión. Si escribís `'casa'`, no compila.
>
> Lo interesante es lo que el compilador puede hacer con la lista. En una función que promete devolver un número, un `switch` con todos los casos está completo. Si después agregás un valor, hay un camino que no devuelve nada, y te lo marca: `Function lacks ending return statement`.

#### `silent-default`: «El `default` que contesta por todos» (M3.1)

> Como estaba escrito, el precio de los envíos avisa cuando aparece un tipo nuevo. El nombre y el mail no avisaban, porque tenían una respuesta para «cualquier otro»: un `return` al final, o un `default`.
>
> Cuando se escribió había dos envíos, y «cualquier otro» quería decir «a domicilio». Con el tercero pasó a querer decir otra cosa, sin que nadie tocara esa línea.
>
> No todos los `default` son malos. Sirven cuando la respuesta es buena también para lo que todavía no existe. Acá no lo era.

#### `compiler-remembers`: «Que el compilador se acuerde por vos» (M3.2, on opening)

> Hay varias maneras de que falte un caso y no compile. Con `type Day = 'saturday' | 'sunday'`:
>
> **Una tabla completa.** `Record<Day, string>` quiere decir «una fila por cada `Day`, y cada una es un texto»:
>
> ```ts
> const HOURS: Record<Day, string> = { saturday: '9 a 13', sunday: 'Cerrado' };
> ```
>
> **Un `switch` con todos los casos y sin `default`,** en una función que dice qué devuelve. Si no lo dice, el hueco compila y sale `undefined`.
>
> **Un `default` que no acepta nada.** `never` es el tipo de lo que no puede pasar. Si todos los casos están, en el `default` no queda ninguno, y esto compila. Si falta uno, no:
>
> ```ts
> default: {
>   const nobody: never = day;
>   return nobody;
> }
> ```
>
> Un `default` que solo tira un error no sirve para esto: compila, y te enterás cuando entra un pedido.

#### `ocp`: «OCP: sumar sin romper lo que está» (M3.3)

> Es la O, _Open/Closed Principle_: abierto para agregar, cerrado para modificar. La idea es que sumar un caso no te obligue a revisar lo que ya andaba.
>
> Lo que hiciste resuelve el problema de fondo, porque nadie se olvida de un lugar. Pero no cumple la letra: si tenés un `switch` o una tabla por pregunta, los volviste a abrir para agregar el express. Con todo en una sola tabla te acercás más, y también la abriste.
>
> Robert Martin, que lo hizo conocido, dice que ningún programa grande puede estar cerrado del todo. Hay que elegir qué cambio esperás y cerrarse a ese.
>
> Cerrarse a un cambio cuesta algo en todos los demás. Por eso se elige mirando lo que de verdad cambia.

#### `two-cases`: «Con dos casos, una condición» (M3.4)

> Las facturas tenían un archivo para personas, otro para empresas y una tabla que las juntaba. Es una forma pensada para que aparezcan casos nuevos.
>
> Los casos no aparecieron. Lo que cambió fue algo que está en las dos facturas, y ese cambio pasaba por los tres archivos.
>
> **Cuándo no aplicar OCP:** cuando los casos son dos y no van a ser tres. Una condición no es peor diseño. Es la forma más barata de decir que hay dos opciones. Si un día hay cuatro tipos de factura, cambiarla lleva un rato, y ese día vas a saber qué tienen de distinto.

#### `new-kind-or-new-question`: «¿Un caso nuevo o una pregunta nueva?» (Act 3 challenge)

> Pensalo como una grilla. En las filas, los envíos. En las columnas, lo que se pregunta: precio, nombre, mail, tiempo.
>
> - Si guardás **todo lo de un envío junto**, un envío nuevo es una fila en un lugar. Una pregunta nueva pasa por todas las filas.
> - Si guardás **cada pregunta aparte**, una pregunta nueva es un archivo nuevo. Un envío nuevo pasa por todas las tablas.
>
> Con cuatro envíos, la diferencia es chica: 7 lugares contra 3, y en líneas gana la tabla única. Crece cuando la grilla crece.
>
> No hay una forma que gane siempre. Se elige mirando qué se agregó en el último año. En los dos casos, que el compilador marque los huecos es lo que más ayuda.

#### `contract`: «Qué promete un tipo» (M4.1, on opening)

> ```ts
> /** `paid` only when the money was captured. */
> export type ChargeStatus = 'paid' | 'rejected';
>
> export interface PaymentProvider {
>   charge(order: Order): ChargeStatus;
> }
> ```
>
> Esto dice que un proveedor es cualquier objeto con una función `charge`, que recibe un pedido y devuelve una de esas palabras.
>
> El compilador revisa que la palabra sea de la lista. Que `paid` quiera decir «la plata ya entró» está en un comentario, y eso no lo revisa nadie. Las dos partes son el contrato.
>
> `Post` es `typeof httpPost`, o sea «una función igual a `httpPost`». Los proveedores la reciben para que los tests puedan pasar otra.

#### `your-word-or-theirs`: «¿De quién es la palabra?» (M4.1)

> El proveedor del QR dice `PENDING`, en mayúsculas. Nosotros decimos `pending`. Se parecen, y son de dos dueños.
>
> `PENDING` es de ellos: la pueden cambiar mañana, o partirla en dos. `pending` es nuestra, y quiere decir «todavía puede entrar la plata, el pedido espera». Traducir una a la otra es el trabajo de `qr-provider.ts`, y de nadie más.
>
> Si `PENDING` llega hasta el checkout, el día que ellos la cambien hay que tocar el checkout. Con tarjetas pasa igual: `approved` y `declined` nunca salen de su archivo.

#### `same-tests-two-providers`: «Las mismas pruebas para los dos» (M4.2, on opening)

> `testProvider` es una función que registra tests. Recibe un nombre, cómo crear el proveedor y qué contesta en cada caso, y hace las mismas preguntas:
>
> ```ts
> testProvider('QR', qrProvider, {
>   captured: { state: 'CREDITED' },
>   refused: { state: 'EXPIRED' },
> });
> ```
>
> `create` es una función, y por eso adentro se lee `create(() => replies.captured)`: el segundo `() =>` es otra función, la que hace de proveedor y contesta siempre lo mismo. Está contado en «Pasar una función».
>
> Las palabras cambian con cada proveedor, y lo que esperamos no. `describe` solo agrupa los tests bajo un nombre.
>
> Un campo con `?`, como en `interface Trip { city: string; hotel?: string }`, puede faltar. Antes de usarlo hay que preguntar si está. Guardalo primero en una constante, `const { hotel } = trip`: adentro de otra función, el compilador se olvida de que ya preguntaste por `trip.hotel`.

#### `lsp`: «LSP: que el nuevo cumpla lo que prometía el otro» (M4.2)

> Es la L, _Liskov Substitution Principle_. Si dos cosas comparten un tipo, el que las usa tiene que poder recibir cualquiera sin enterarse.
>
> `payOrder` no sabe con qué se paga. Si un proveedor dice `paid` cuando todavía no cobró, el código compila y los paquetes salen gratis. El tipo coincide y la promesa no.
>
> Se suele enseñar con herencia y con figuras geométricas. Vale para cualquier par de objetos con el mismo tipo, haya clases o no.
>
> Acá la salida no fue forzar al QR a decir una de las dos palabras, sino agregar al contrato la que faltaba. Los tests compartidos revisan la parte que el compilador no ve, y solo los casos que se te ocurrió preguntar.

#### `isp`: «ISP: pedir solo lo que usás» (Act 4 challenge)

> Es la I, _Interface Segregation Principle_: nadie tendría que depender de cosas que no usa.
>
> Con `refund` en el tipo común, el QR tiene que prometer algo que no sabe hacer. Y el que cobra, que no devuelve nada, igual lo recibe: un test que solo cobra también tendría que inventar una devolución.
>
> El corte sigue a quién lo usa. Cobrar lo usa el checkout; devolver, la cancelación. No hace falta un tipo por cada función.
>
> En TypeScript también se puede pedir un pedazo de un tipo: `Pick<Order, 'id' | 'total'>` es «un pedido, del que solo necesito `id` y `total`». Una función que lo pide así se prueba con un objeto de dos campos.
>
> **Cuándo no:** si todos usan casi todo, partirlo solo agrega nombres.

#### `options-that-pile-up`: «Una función con cinco opciones» (M5.1)

> El mail, la factura y el papel del paquete se parecían, y juntarlos fue razonable. Después cada uno pidió algo suyo, y cada pedido entró como una opción más.
>
> Las señales: los que la llaman pasan casi todo distinto, para cambiar uno hay que pensar en los otros, y nadie sabe si se usan todas las combinaciones. Con cinco opciones de sí o no hay 32, y acá se usan tres.
>
> No siempre conviene desarmarla. Una opción que se puede omitir, y que usa uno solo, toca pocos lugares. Lo que pesa es la suma.

#### `undo-abstraction`: «Desarmar algo compartido» (M5.2)

> Se hace de a un caso:
>
> 1. Copiá lo que ese documento usa de la función compartida.
> 2. Borrá de la copia las opciones que para él son siempre iguales.
> 3. Dejá de llamar a la función compartida, y probá que salga lo mismo.
>
> Vas a repetir unas líneas, y al principio parece un paso atrás. Después de verlas separadas suele quedar claro qué era realmente común: acá, escribir un precio y calcular el IVA, que ya estaban aparte.
>
> No hace falta desarmar todo. Podés sacar el que molesta y dejar el resto.
>
> Lo que costaba cada manera, con los dos pedidos de este acto:
>
> | Versión                             | Primero, el regalo    | Después, el pie       |
> | ----------------------------------- | --------------------- | --------------------- |
> | Sexta opción para todos             | 4 archivos, 6 líneas  | 5 archivos, 14 líneas |
> | Sexta opción que se puede omitir    | 2 archivos, 4 líneas  | 3 archivos, 12 líneas |
> | Sacar el papel                      | 1 archivo, 8 líneas   | 4 archivos, 13 líneas |
> | Sacar el papel y después la factura | 1 archivo, 8 líneas   | 2 archivos, 23 líneas |
> | Los tres documentos por separado    | 5 archivos, 50 líneas | 2 archivos, 10 líneas |
>
> Separar todo cuesta mucho una vez. Una opción que se puede omitir salió barata las dos veces. Lo que no se ve en la tabla es cuánto hay que leer para tocar la factura sin miedo.

#### `abstraction-that-pays`: «Una pieza compartida que conviene» (M5.3)

> La función de documentos y el tipo de pagos son piezas compartidas. ¿Por qué sacar una y dejar la otra?
>
> - Los tres documentos querían **cosas distintas**. Los dos lugares que cobran quieren **la misma respuesta**.
> - La función sumaba una opción por caso. El tipo no creció con la tarjeta en revisión: la palabra nueva quedó adentro del proveedor.
> - Los tests compartidos revisan que los dos proveedores cumplan lo mismo. Al sacar el tipo se van con él. Ninguno miraba `in_review`: eso lo resuelve tener un solo lugar.
>
> En archivos la diferencia era chica, uno contra dos. Lo que pesaba era que el lugar olvidado compilaba, pasaba los tests y le decía «rechazada» a alguien que estaba en revisión.
>
> Antes de sacar algo, fijate qué deja de revisarse.

#### `after-solid`: «Después de SOLID» (Act 5 challenge)

> |     | Lo que viste                            | Cuándo no                                      |
> | --- | --------------------------------------- | ---------------------------------------------- |
> | S   | El cupón en un lugar, la factura aparte | Si los cambios los pide siempre la misma gente |
> | O   | Un envío nuevo que no se puede olvidar  | Con dos casos que no van a ser tres            |
> | L   | Un QR que cumple lo que promete `paid`  | Si nadie usa las dos cosas de la misma manera  |
> | I   | Cobrar sin saber devolver               | Si todos usan casi todo                        |
> | D   | La hora y el proveedor, por parámetro   | Con lo que nadie va a querer cambiar           |
>
> Hay gente con experiencia que prefiere otras guías. Dan North propone CUPID, que habla de propiedades del código y no de reglas, y critica que SOLID se aplique como una lista de cosas a cumplir. Vale la pena leerlo.
>
> Para una entrevista, contá un cambio: qué pidieron, dónde lo pusiste y qué costó el siguiente. Las definiciones las saben todos.

### How the lengths were estimated

For a novice who can write a small function and has never written a test. Nobody has been timed yet. Rates, all assumed: 180 words a minute for chat, goals and Manual; 40 seconds for each file opened and read; 35 seconds for each new line in existing code, and 20 for each line moved or copied from an example; two failed saves of one minute in each editing mission; 45 seconds for a question; 3 minutes for a pull request.

| Act | Missions, in minutes                             | Recap and closing | Total |
| --- | ------------------------------------------------ | ----------------- | ----- |
| 1   | M1.1: 11. M1.2: 7. Challenge: 6                  | 1                 | 25    |
| 2   | M2.1: 3. M2.2: 8. M2.3: 3. M2.4: 3. Challenge: 6 | 1                 | 24    |
| 3   | M3.1: 5. M3.2: 6. M3.3: 4. M3.4: 3. Challenge: 4 | 1                 | 23    |
| 4   | M4.1: 8. M4.2: 6. Challenge: 7                   | 1                 | 22    |
| 5   | M5.1: 6. M5.2: 6. M5.3: 4. Challenge: 7          | 1                 | 24    |

Act 1 has no margin (iteration 3): M1.1 includes the first trip of a change to production, about 4 minutes, and one review with changes in each mission. If a playtest passes 25, what goes first is the comparison of the challenge. Acts 2 and 5 have one minute of margin. If a playtest passes 25, what goes first is M2.4 in Act 2 and the comparison of M5.2 in Act 5.

### Field notes

Side tips with no mission:

- A real invoice is kept as it was issued. Here each one is written again when somebody opens it: it is what makes the challenge visible, and the Manual says so (`stored-or-worked-out`).
- Import rules can be checked by a tool in the project's automatic checks: for example, that `invoices` never imports `coupons`.
- `satisfies` checks a table without losing its exact type. It appears in `type-from-the-table`.
- When a provider sends a word nobody knows, waiting is safer than rejecting (`switch-both-sides`).

### Left out

NestJS, dependency injection containers, class hierarchies, design patterns, TDD as a method and hexagonal architecture. `async` is also out, and `pass-a-function` says so.
