<!--
  LUMEN INTERNAL DOCUMENTATION ("in-world" content) for the SOLID course: the API team's pages.
  It is NOT the Manual: it says what there is and how work is done here, never what SOLID is.
  The body is in Spanish because the user reads it on the website.

  Two pages, split by the "PAGE" comments below:
  1. "Equipo API: bienvenida". From the Prologue.
  2. "Proveedores de pago". From Act 4 (its link in page 1 appears then too).

  Design notes (for the script, not shown):
  - Outdated on purpose: the line on coupons does not mention the cap that Sales asked for in
    December. When M1.1 closes, that line becomes:
    "Descuentan un porcentaje, con un tope de $ 5.000. Los cambia Ventas."
  - "Lo que se cobró" in the row of `invoiceFor` is a clue for Act 1's challenge, not its answer.
  - "Cómo llega un cambio a producción" is the way of work of Act 1. It says once that the deploys
    used to be made by hand, as the Docker course tells. The page was edited two weeks ago for that.
  - The local addresses and the command are here, so the hints can point to this page without it.
  - "Fechas y horas" is where M2.1's hint 2 points. It gives the difference, not the cause.
  - "Un test va al lado" gives the name of the file for Act 2's challenge.
  - Gap on purpose: nothing says that the shipping types are repeated in several files (M3.1).
  - Coupons by category exist in the Docker course: they belong to the catalog, one line here.
  - The table of functions grows with the acts. A row appears when its act (or mission) starts:
    Act 1: viewCart, placeOrder, confirmationFor, invoiceFor. Act 2: pay, remindCart. M2.3: priceAt.
    `confirmationFor` is only of Act 1: from Act 2 on, `pay` gives the emails.
    Act 3: packingSlipFor. Act 3's challenge: deliveryTimeFor. Act 4: cancel. Act 5: retryPay.
    `pay` takes only the order until Act 4: then its row becomes `pay(order, method)`.
  - Page 2 lists what each provider answers in its own words. It never says how we should call
    each answer: that is M4.1. "No tiene devoluciones" is Act 4's challenge.
  - In M5.3 the cards' row gains `in_review`: "El banco la está revisando. Después pasa a una de las otras dos."
-->

<!-- PAGE: api-bienvenida -->

# Equipo API: bienvenida

_Wiki de Lumen · API › Onboarding · Última edición: hace 2 semanas_

¡Hola! Si estás leyendo esto, ya sos parte del equipo que calcula, cobra y escribe todo lo que tiene que ver con un pedido. Es una página corta. Cualquier duda, preguntale a **Marina** por el chat.

## Qué hacemos

Lumen es una tienda online. La web muestra; nosotros decidimos cuánto sale, cobramos y armamos los mails, las facturas y el papel que va adentro del paquete.

Somos **Marina**, la tech lead, que reparte el trabajo y revisa los cambios, **Nico**, que escribió buena parte de este código, y vos.

## Dónde está el código

Todo Lumen vive en un solo repo, `lumen/lumen`, con una carpeta por parte: `api/` es lo nuestro y `web/` es la tienda que ven los clientes, de otro equipo.

La API usa NestJS, pero los pedidos están aparte, en `api/src`, en TypeScript común: funciones que reciben datos y devuelven datos. El servidor las llama, y nosotros trabajamos ahí.

## Levantar la tienda en tu máquina

En la terminal del editor: `npm run dev`. Queda en `http://localhost:3000`, se actualiza cuando guardás y se corta con `Ctrl+C`.

- Usa una copia de la base de producción, de anoche. Tocá tranqui: nada sale de tu máquina, ni mails ni cobros.
- Los links de un ticket sirven igual: cambiá `lumen.example` por `localhost:3000`.
- Con tu usuario entrás a `/admin`, donde están los mails de compra y las facturas. Las facturas no se guardan: se arman cuando alguien las abre.

## Cómo llega un cambio a producción

1. **Una rama por ticket.** Arreglalo ahí y miralo en local.
2. **Commit y push.** El mensaje dice la parte y qué cambia: `api: guardar el descuento en el pedido`.
3. **Pull request.** El CI revisa los tipos, los tests y que se pueda construir.
4. **Revisión.** La hace Marina. Mira que ande y cómo queda para el próximo que lo toque. Si pide cambios, pusheás a la misma rama.
5. **Merge.** Desde enero, lo que entra en `main` lo construye y lo deploya el CI. Antes se hacía a mano en `prod-01`.

## Lo que no se puede renombrar

El resto de Lumen llama a estas funciones de `api/src/orders-api.ts` con estos nombres y estos datos. Adentro, cambiá lo que haga falta.

| Función                          | Qué devuelve                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| `viewCart(cart)`                 | Lo que ve el cliente en el carrito: subtotal, descuento y total                            |
| `placeOrder(id, cart, placedAt)` | El pedido, con el descuento y el total que se cobran                                       |
| `confirmationFor(order)`         | El mail de compra                                                                          |
| `remindCart(cart)`               | El mail para quien dejó el carrito a medias. Dice el precio de los productos, sin el envío |
| `invoiceFor(order)`              | Las líneas de la factura de un pedido: lo que se cobró                                     |
| `pay(order, method)`             | Cómo salió el pago, cómo queda el pedido y qué mails salen                                 |
| `retryPay(order, method)`        | Lo mismo, cuando el cliente prueba de nuevo desde su pedido                                |
| `cancel(order, method)`          | Cómo queda, cuánto se devolvió y qué tiene que devolver Administración                     |
| `packingSlipFor(order)`          | Las líneas del papel que va en el paquete                                                  |
| `deliveryTimeFor(kind)`          | Cuánto tarda un envío                                                                      |

El panel de Ventas usa una más, `priceAt(cart, moment)`, en `api/src/sales/price-at.ts`: cuánto cuestan los productos de un carrito en un momento.

Los datos están en `api/src/orders/types.ts`. Un pedido guarda lo del día en que se hizo: productos, `discount` y `total`.

## Convenciones

- **El código, en inglés.** Lo que lee un cliente, en castellano.
- **Precios:** en pesos, enteros y con el IVA incluido. Se escriben con `formatPesos`.
- **Cupones:** descuentan un porcentaje. Los cambia Ventas. Los cupones por categoría son otra cosa: los maneja el catálogo y no pasan por acá.
- **Tests:** un test va al lado del archivo que prueba, terminado en `.test.ts`. En los tests no hay red.
- **Antes de subir algo:** que compile y que pasen los tests. Si algo te hace dudar, preguntá.

## Fechas y horas

- Los servidores trabajan en UTC.
- Los clientes están tres horas atrás: UTC-3, todo el año.
- Las facturas llevan la fecha del cliente.

## Quién pide qué

| Quién                    | Por qué te va a escribir                            |
| ------------------------ | --------------------------------------------------- |
| **Caro**, Soporte        | Lo que les pasa a los clientes, por «Tickets»       |
| **Vera**, Administración | Facturas, recibos y devoluciones                    |
| **Lucía**, Plataforma    | Servidores y las cuentas de los proveedores de pago |

## Lo que todavía falta

- **Más tests.** Los precios y las facturas casi no tienen.
- _TODO: explicar cómo se agrega un tipo de envío._

<!-- PAGE: proveedores-de-pago -->

# Proveedores de pago

_Wiki de Lumen · API › Pagos · Última edición: la semana pasada_

Resumen de lo que dice la documentación de cada uno. Las cuentas las maneja Plataforma. En el código, la llamada se hace con `httpPost(dirección, datos)`.

## Tarjetas

**Cobrar:** `https://cards.example/charges`, con `account`, `order` y `amount`. Contesta en `status`:

| `status`   | Qué dice el proveedor |
| ---------- | --------------------- |
| `approved` | El banco pagó.        |
| `declined` | El banco dijo que no. |

**Devolver:** `https://cards.example/refunds`, con `order` y `amount`. La plata vuelve a la tarjeta.

## QR

**Cobrar:** `https://qr.example/payments`, con `account`, `reference` y `amount`. Contesta en `state`:

| `state`    | Qué dice el proveedor                                                            |
| ---------- | -------------------------------------------------------------------------------- |
| `CREDITED` | El cliente pagó y la plata está en la cuenta.                                    |
| `PENDING`  | El QR está abierto. El cliente todavía no pagó, y puede hacerlo hasta que venza. |
| `EXPIRED`  | El QR venció sin que nadie pagara. Ya no se puede pagar.                         |

**Devolver:** no tiene devoluciones. Administración las hace por transferencia.
