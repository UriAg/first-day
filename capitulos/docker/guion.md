# Capítulo 1 — Docker: "Primer día en Lumen"

> Guion del capítulo. **Versión 0.3 — iteración 2 (Wiki de onboarding)** (ver [log de iteraciones](iteraciones.md)).
> Sigue la [plantilla de capítulo](../../docs/contenido/plantilla-capitulo.md) y los [principios didácticos](../../docs/contenido/principios-didacticos.md).
> MVP = Actos 1 a 3. Los actos 4 a 7 quedan esbozados para las entregas siguientes.
> Base: [investigación](investigacion.md) + experiencia real de producción como refuerzo.

---

## 0. Premisa

**Ficha del curso:** empresa **Lumen** (tienda online) · rol **dev del equipo Plataforma** · momento **primer día** · tema **Contenedores y orquestación**.

Entrás como dev a **Lumen**, una tienda online ficticia. Tu tech lead, **Lucía**, te da acceso al servidor de producción `prod-01`. Nadie te va a pedir que construyas nada el primer día: primero tenés que **entender qué hay**, y después **apagar los incendios** que aparezcan.

El capítulo enseña Docker **en el orden en que lo vive un dev que llega a un sistema que ya existe**:

> operar → diagnosticar → intervenir → _(después)_ construir y desplegar → cuidar los datos → ordenar → mantener

### Estructura: una historia, actos como checkpoints

**Decisión:** la sección Docker es **una sola historia continua** (la misma empresa, el mismo servidor y los mismos personajes) dividida en **actos jugables por separado**. No son subcapítulos independientes ni una única sesión larga.

| Opción                                      | A favor                                                                              | En contra                                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Una sola sesión con todos los problemas     | Máxima inmersión; el estado se arrastra                                              | 2 a 3 horas sin cortes, imposible de retomar, un error temprano contamina todo, difícil de testear |
| Subcapítulos independientes                 | Cortos, se retoman fácil                                                             | Se pierde la historia y la sensación de "mi servidor"                                              |
| **Historia continua + actos-checkpoint** ✅ | Inmersión, sesiones de 15 a 25 minutos, retomable, testeable y entregable por bloque | Cada acto necesita un estado inicial propio                                                        |

Cómo funciona:

- **Cada acto arranca de un estado inicial definido** (un snapshot), aunque el usuario haya dejado el servidor distinto en el acto anterior. El salto se justifica en la historia: _"Al día siguiente…"_, _"Esa noche…"_.
- **Dentro de un acto**, el estado es continuo: lo que hace el usuario tiene consecuencias.
- **Los actos se desbloquean en orden**, pero quien ya sabe puede **saltar a un acto** (con un aviso de qué conceptos asume).
- **Se puede reiniciar el acto** en cualquier momento.
- Arranca con un **Prólogo** de 2 minutos para aprender a usar la interfaz y termina con el **Playground**.
- Cada acto cierra con un **desafío sin guía** (repaso activo).

### El sistema de Lumen (estado inicial)

Levantado con Docker Compose desde `/srv/lumen` (proyecto `lumen`). Los servicios tienen `container_name` explícito, una práctica común en servidores reales que además simplifica los nombres:

| Servicio     | Contenedor         | Imagen              | Qué hace                                             | Puertos        | Notas                                            |
| ------------ | ------------------ | ------------------- | ---------------------------------------------------- | -------------- | ------------------------------------------------ |
| `web`        | `lumen-web`        | `lumen-web:4f2a91c` | nginx que sirve el front (Vue) y hace proxy a la API | `80:80`        |                                                  |
| `api`        | `lumen-api`        | `lumen-api:4f2a91c` | Backend (NestJS)                                     | interno `3000` | healthcheck `/health`, `restart: unless-stopped` |
| `worker`     | `lumen-worker`     | `lumen-api:4f2a91c` | Procesa colas: mails y facturas                      | —              | `mem_limit: 256m`                                |
| `redis`      | `lumen-redis`      | `redis:7.2`         | Colas                                                | —              |                                                  |
| `db`         | `lumen-db`         | `mysql:8.0`         | Base de datos                                        | —              | volumen `lumen_dbdata`                           |
| `migrations` | `lumen-migrations` | `lumen-api:4f2a91c` | Corre migraciones y termina                          | —              | `Exited (0)`: normal                             |

- Red: `lumen_default`, creada implícitamente por Compose. Queda sembrada para el incidente del Acto 6.
- Archivos: `/srv/lumen/compose.yaml` y `/srv/lumen/.env`.
- Imágenes locales: `lumen-api` y `lumen-web` con los tags `4f2a91c` (actual) y `latest` (mismo ID), y además `9c1d2e0` (la versión anterior, que no está en uso). Queda sembrado para el rollback del Acto 4 y la limpieza del Acto 7.
- Variables de la API: `DB_HOST=db` (el nombre del **servicio**), `REDIS_HOST=redis`.
- **Cómo llegan las variables:** cada servicio declara en `environment:` solo las que usa, interpoladas desde el `.env` (`PAYMENT_API_KEY: ${PAYMENT_API_KEY}` en `api`, `SMTP_PASSWORD: ${SMTP_PASSWORD}` en `worker`). Por eso, cuando cambia una variable en `.env`, `docker compose up -d` recrea **solo** los servicios que la usan. Este comportamiento es real y es la base de los Actos 2 y 4. Si los servicios compartieran un `env_file`, se recrearían todos; eso queda como nota en el Manual.

### Prólogo — "Tu escritorio" _(3 a 4 minutos)_

- **Inicio de sesión:** el usuario elige Docker en el catálogo de Primer Día (fuera de la historia) y se prende la pantalla de bloqueo de la notebook de Lumen, con la hora, la fecha y el usuario `dev`. No pide contraseña. Todo lo que pasa solo (los mensajes de Lucía) arranca recién al entrar. "Cerrar sesión" vuelve al catálogo.
- **Llegada tranquila:** el escritorio arranca sin ventanas abiertas, como una notebook recién prendida. El usuario puede mirar el escritorio y abrir lo que quiera.
- A los pocos segundos llega el primer mensaje de Lucía por Charla, el chat de la empresa, con una **notificación** en pantalla y un **aviso de mensaje nuevo** en el ícono de Charla del panel:
  - _"¡Hola! Soy Lucía, la tech lead del equipo. ¡Bienvenida/o a Lumen!"_
- Cuando el usuario abre Charla, Lucía aparece **escribiendo…** y manda dos mensajes más:
  - _"Ya tenés acceso a prod-01, nuestro servidor de producción. La Terminal del escritorio está conectada ahí."_
  - _"Antes de tocar nada, leé la página de onboarding de nuestra Wiki. Es cortita: https://wiki.lumen.example/plataforma/onboarding"_
- **El link abre la Wiki en el Navegador**, como en un chat real. Además, la Wiki está en los marcadores del Navegador, así que el usuario sabe dónde encontrarla después.
- **Wiki de onboarding** ([contenido](wiki-lumen.md)): la documentación interna que encontrarías en tu primer día. Explica qué es Lumen, cómo está armado, dónde corre, las convenciones, las reglas de oro y un runbook básico.
- Después, recorrido guiado y breve por el escritorio: Terminal (`help`), Navegador (la tienda y la Wiki en los marcadores) y la app Primer Día (el Mapa vacío, con niebla, y el Manual).
- El Manual ofrece la entrada **"¿Qué es Docker y para qué sirve?"**, opcional para quien ya lo sabe.
- **Validación:** leyó la Wiki (llegó al final de la página), abrió cada app y ejecutó `help`.

#### La Wiki dentro del capítulo

- **Wiki vs Manual:** la Wiki es la documentación **de la empresa**, dentro de la historia: qué hay y cómo se trabaja acá. El Manual es la explicación **didáctica**, fuera de la historia: cómo funciona Docker y por qué. No se mezclan.
- **Realista, con los huecos de una wiki de verdad:** está editada "hace 4 meses", tiene un **dato desactualizado** (la versión en producción dice `9c1d2e0`) y un **TODO** (la ruta del proyecto).
- **No resuelve las misiones:** dice qué hay, no cómo diagnosticar.
- **Se usa en el guion:**
  - **M1.3:** la Wiki dice `9c1d2e0`, pero `ps` muestra `4f2a91c`. Lección: la documentación orienta, **el sistema es la fuente de verdad**.
  - **M1.7:** la ruta está como TODO, así que hay que descubrirla con los labels.
  - **M2.3:** el runbook dice `docker restart` para un servicio colgado. Es correcto para ese caso, y por eso tienta usarlo para un cambio de configuración.
  - **Acto 3:** la sección "Lo que todavía no tenemos" (sin alertas) explica por qué el problema lo reportan los clientes.
- **Cierre del MVP:** Lucía pide actualizar la Wiki. El usuario elige con opciones qué corregir (la versión y la ruta) y la página queda actualizada. Es una pequeña recompensa narrativa: ya sabés más que la documentación.

### Personajes y "apps" del SO simulado

El usuario trabaja en **la notebook que le dio Lumen**: un escritorio Linux con ventanas, panel y menú. Ver el [diseño técnico](../../docs/arquitectura/diseno-tecnico.md#4-interfaz-srcescritorio-srcvisualizaciones).

| App                                     | Función                                                                                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Charla**                              | El chat de la empresa. Lucía y el equipo te asignan misiones y responden. Es el hilo narrativo.                                       |
| **Terminal**                            | Una sesión SSH ya abierta en `prod-01`: `docker`, `docker compose` y un shell mínimo (`cd`, `ls`, `cat`, `grep`, `clear`).            |
| **Navegador**                           | La tienda de Lumen, para reproducir errores y verificar arreglos, y la **Wiki** interna (el onboarding del equipo) en los marcadores. |
| **Primer Día** _(fuera de la historia)_ | El **Mapa** (el diagrama vivo del sistema) y el **Manual** (el _por qué_ de cada concepto, que se desbloquea a medida que aparece).   |

Direcciones del Navegador: la tienda está en `https://lumen.example` y la Wiki en `https://wiki.lumen.example/plataforma/onboarding`. Son dominios `.example`, reservados para ejemplos, así que no apuntan a nada real.

---

## 1. Principios

Aplican todos los [principios didácticos](../../docs/contenido/principios-didacticos.md). Notas propias de este capítulo:

1. _(general)_ **Primero la necesidad, después el comando.**
2. _(general)_ **Uno o dos conceptos nuevos por misión.**
3. **El mapa se revela.** Arranca vacío, con niebla, y cada cosa aparece cuando el usuario la _descubre_ con un comando. Explorar se vuelve tangible.
4. **Los incidentes surgen del estado.** Si el usuario hace algo distinto a lo esperado, la simulación responde con coherencia. No hay respuestas "de guion" fijas.
5. **Se valida por estado, no por comando exacto.** Se acepta cualquier camino válido: `docker restart` o `docker compose restart`, flags en cualquier orden, etc.
6. **Las trampas son parte de la lección.** Algunas misiones están diseñadas para que el camino intuitivo falle (por ejemplo, `restart` no toma la variable nueva). El error explicado es el aprendizaje.
7. **Siempre el por qué.** Cada concepto tiene su explicación en el Manual: qué pasa por debajo, no solo qué hace el comando.
8. **Ayuda escalonada.** Si el usuario se traba: pista conceptual → pista de comando → solución explicada. Nunca se bloquea.
9. **Las respuestas en el Chat son con opciones**, no texto libre. Así se evita que falle una validación por cómo escribió la respuesta, y los distractores también enseñan.
10. **Las trampas no se fuerzan.** Si el usuario evita el error, igual recibe la explicación de por qué el otro camino falla.
11. **Variedad de misiones:** responder, reparar, verificar en el Navegador, intervenir. No todo es un cuestionario.

---

## 2. ACTO 1 — Reconocimiento _(MVP)_

> **Objetivo del acto:** armar el mapa mental del sistema con las herramientas de inspección, que son las que más se usan en el día a día.
> **Al terminar, el usuario sabe:** diferenciar imagen y contenedor, leer estados y códigos de salida, y usar `ps`, `images`, `inspect`, `logs`, `exec` y `compose ps`.

### M1.1 — "¿Qué hay corriendo?"

- **Chat (Lucía):** _"¡Bienvenida/o! Ya tenés acceso a prod-01. Antes de tocar nada, contame: ¿qué servicios están corriendo?"_
- **Objetivo:** listar los contenedores en ejecución.
- **Conceptos nuevos:** contenedor, estado, puertos publicados.
- **Camino esperado:** `docker ps` (también vale `docker compose ps`, pero el usuario todavía no sabe dónde está el proyecto).
- **Validación:** el usuario ejecutó un listado **y** responde en el Chat cuántos servicios hay corriendo (5).
- **Mapa:** aparecen los 5 contenedores como cajas, con su estado y sus puertos.
- **Manual:** _¿Qué es un contenedor?_ Un proceso aislado, no una VM. Cómo leer cada columna de `docker ps`.

### M1.2 — "¿Hay algo que no esté corriendo?"

- **Chat:** _"Bien. ¿Y hay algo detenido? A veces lo que no está corriendo dice más."_
- **Objetivo:** ver también los contenedores detenidos.
- **Conceptos nuevos:** ciclo de vida, códigos de salida.
- **Camino esperado:** `docker ps -a`, que muestra `lumen-migrations — Exited (0)`.
- **Validación:** el usuario responde si `lumen-migrations` está roto o no. Respuesta: no, salió con `0` porque es un job que corre una vez y termina.
- **Trampa didáctica:** "Exited" no significa error. Lo que importa es el código.
- **Mapa:** aparece `lumen-migrations` en gris, con una etiqueta de "job de una sola vez".
- **Manual:** _Ciclo de vida de un contenedor_ (created → running → exited) y _códigos de salida_: 0, 1, 137, 143.

### M1.3 — "¿De qué está hecho cada uno?"

- **Chat:** _"¿Qué versión de la API tenemos en prod?"_
- **Objetivo:** relacionar contenedores con imágenes y tags.
- **Conceptos nuevos:** imagen vs contenedor, tag.
- **Camino esperado:** `docker images` y/o la columna IMAGE de `docker ps`, o `docker inspect -f '{{.Config.Image}}' lumen-api`.
- **Validación:** el usuario responde `4f2a91c`. Las opciones incluyen `9c1d2e0` y `latest` como distractores.
- **Trampa didáctica:** `docker images` muestra tres tags de `lumen-api` (`4f2a91c`, `latest` y `9c1d2e0`). Con eso solo no se puede saber cuál corre: `images` muestra **lo que hay** y `ps`, **lo que corre**. Además, la Wiki dice `9c1d2e0`, que está desactualizado: si el usuario responde eso, Lucía contesta _"Eso dice la wiki… ¿y el servidor qué dice?"_. Manual: _la documentación orienta; el sistema es la fuente de verdad._
- **Detalle didáctico:** `lumen-api`, `lumen-worker` y `lumen-migrations` usan **la misma imagen**. Una imagen, muchos contenedores.
- **Mapa:** aparece la capa de imágenes. Hay flechas imagen → contenedores, y `latest` y `4f2a91c` apuntan al mismo ID de imagen.
- **Manual:** _Imagen vs contenedor_ (molde y pieza). _¿De dónde sale un tag?_ Es una etiqueta que alguien puso al hacer el build: acá, el SHA del commit. Se profundiza en el Acto 4.

### M1.4 — "La ficha técnica"

- **Chat:** _"Si la API se cae, ¿se levanta sola? ¿Está sana ahora?"_
- **Objetivo:** usar `inspect` como fuente de verdad.
- **Conceptos nuevos:** metadata del contenedor, restart policy, healthcheck, `--format`.
- **Camino esperado:** `docker inspect lumen-api` (JSON completo) → filtrar con `-f '{{.HostConfig.RestartPolicy.Name}}'` y `-f '{{.State.Health.Status}}'`.
- **Validación:** el usuario responde la política (`unless-stopped`) y el estado de salud (`healthy`).
- **Ayuda progresiva:** si se pierde en el JSON, la pista sugiere `-f`. Usar `inspect` con un dato puntual es un hábito central del día a día.
- **Mapa:** cada caja muestra un ícono de salud y otro de restart policy.
- **Manual:** _Qué guarda `inspect`_ (configuración + estado). _Healthchecks_: qué son y quién los ejecuta. _Restart policies._

### M1.5 — "Escuchá a la app"

- **Chat:** _"Abrí la tienda en el navegador y mirá qué registra la API mientras navegás."_
- **Objetivo:** leer logs, primero históricos y después en vivo.
- **Conceptos nuevos:** los logs son el stdout/stderr del proceso.
- **Camino esperado:** `docker logs lumen-api --tail 20` → `docker logs -f lumen-api` mientras se navega la tienda.
- **Validación:** el usuario sigue los logs en vivo (`-f`) y genera al menos un request desde el Navegador.
- **Detalle de interfaz:** `-f` deja la terminal "tomada"; se sale con `Ctrl+C`. La primera vez, la terminal lo indica. La Terminal y el Navegador tienen que poder verse a la vez.
- **Mapa:** se anima el flujo navegador → web → api a cada request.
- **Manual:** _De dónde salen los logs._ Por qué una app en Docker loguea a stdout y no a un archivo. `--tail`, `--since` y `-f`.

### M1.6 — "Adentro del contenedor"

- **Chat:** _"¿Con qué base de datos habla la API? Fijate desde adentro."_
- **Objetivo:** ejecutar comandos dentro de un contenedor.
- **Conceptos nuevos:** `exec`, filesystem aislado, `localhost` _dentro_ del contenedor.
- **Camino esperado:** `docker exec lumen-api printenv` (o `exec -it lumen-api sh` → `printenv | grep DB`) → `DB_HOST=db`. Bonus: `docker exec lumen-api curl -s localhost:3000/health`.
- **Validación:** el usuario responde el host de la base: `db`.
- **Detalle didáctico:** se pregunta en el Chat por qué es `db` y no `localhost`. Opciones: "porque `localhost` sería el propio contenedor de la API" ✅ / "porque la base está en otro servidor" / "es lo mismo". Esto siembra el Acto 6.
- **Mapa:** se dibuja la conexión api → db con el nombre de host.
- **Manual:** _`exec` corre un proceso nuevo dentro de un contenedor que ya existe._ _Cada contenedor tiene su propio `localhost`._

### M1.7 — "¿Quién levantó todo esto?"

- **Chat:** _"Última del día: ¿cómo se levanta este sistema? Si mañana se reinicia el server, ¿qué lo vuelve a poner en pie?"_
- **Objetivo:** descubrir que el sistema está declarado con Compose.
- **Conceptos nuevos:** Docker Compose, proyecto, labels.
- **Contexto:** la Wiki tiene la ruta del proyecto como _TODO_, así que hay que encontrarla en el sistema.
- **Camino esperado:** `docker inspect -f '{{json .Config.Labels}}' lumen-api` → `com.docker.compose.project.working_dir=/srv/lumen` → `cd /srv/lumen && cat compose.yaml` → `docker compose ps`.
- **Validación:** el usuario ejecutó `docker compose ps` desde `/srv/lumen`.
- **Mapa:** se revela un marco alrededor de todo: "proyecto `lumen` — compose.yaml". Al tocar un servicio del YAML, se resalta su caja.
- **Manual:** _¿Qué es Compose?_ Un sistema completo en un archivo. Cómo cada bloque del YAML se traduce en un contenedor. _Servicio vs contenedor:_ `api` es el servicio y `lumen-api` el contenedor (por `container_name`); en la red, ambos nombres resuelven. Por eso `DB_HOST=db` funciona.

### Desafío del Acto 1 — "El reporte para Lucía" _(sin guía)_

- **Chat:** _"Antes de irte, armame un mini reporte."_ Son tres preguntas con opciones y sin pistas de comando (solo la pista conceptual):
  1. ¿Qué versión corre el **worker** y cuál es su restart policy? (`ps`/`inspect`)
  2. ¿Qué contenedor está publicado al host, y en qué puerto? (`ps`)
  3. ¿Hay alguna versión de la API descargada que **no** esté en uso? → `9c1d2e0` (`images` contra `ps`)
- **Validación:** las tres respuestas son correctas. Si hay un error, Lucía repregunta y aparece la pista conceptual.
- **Siembra:** la pregunta 3 deja planteado el tema del rollback (Acto 4) y la limpieza (Acto 7).

**Cierre del acto:** el mapa queda completo. Lucía: _"Mañana arrancás en serio."_ Se muestra un resumen de los conceptos desbloqueados.
**Duración estimada:** 20 a 25 minutos.

---

## 3. ACTO 2 — "Error en el checkout" _(MVP)_

> **Objetivo del acto:** diagnosticar un incidente real de punta a punta y aprender la trampa más común con las variables de entorno.
> **Al terminar, el usuario sabe:** buscar en logs, verificar variables de entorno y distinguir **reiniciar** de **recrear**.

### M2.1 — "Reproducilo"

- **Chat (Soporte):** _"Ticket #1042: un cliente no puede pagar. Al confirmar la compra le sale un error."_
- **Objetivo:** reproducir el error y encontrarlo en los logs.
- **Camino esperado:** en el Navegador, comprar → "Error 500". Después, `docker logs lumen-api --since 10m` (o `--tail 50 | grep -i error`) → `Error: PAYMENT_API_KEY is not defined at PaymentService.charge`.
- **Validación:** el usuario reprodujo el error **y** responde en el Chat cuál es el error.
- **Mapa:** la flecha web → api se pone en rojo al hacer el checkout.
- **Manual:** _Buscar en logs:_ `--since`, combinar con `grep`.

### M2.2 — "Confirmá la hipótesis"

- **Chat (Lucía):** _"¿La variable está o no está en el contenedor?"_
- **Objetivo:** verificar qué variables tiene realmente el contenedor.
- **Camino esperado:** `docker exec lumen-api printenv | grep PAYMENT` (vacío) o `docker inspect -f '{{.Config.Env}}' lumen-api`.
- **Validación:** el usuario confirmó que la variable no está.
- **Manual:** _Las variables de entorno se fijan cuando se crea el contenedor._

### M2.3 — "Hacé que la tome" _(misión con bifurcación)_

- **Chat (Lucía):** _"Uh, rotamos la key ayer. Ya la agregué al `.env`. Hacé que la API la tome."_
- **Objetivo:** que el contenedor de la API tenga la variable nueva.
- **Conceptos nuevos:** restart vs recrear, reconciliación de Compose.
- **Rama A, el camino intuitivo (la trampa):** `docker restart lumen-api` (o `docker compose restart api`), que además es lo que sugiere el runbook de la Wiki para un servicio colgado → los logs y `printenv` **siguen sin la variable**.
  - Si el usuario no verifica y va directo a probar el checkout, el Navegador sigue mostrando el error 500.
  - Al revisar, `cat /srv/lumen/.env` muestra que la variable _sí está_ en el archivo. Entonces, ¿por qué no la toma?
  - **Mapa (momento clave):** al lado de la caja de `lumen-api` aparece un "sobre" con la configuración congelada del contenedor, que se compara con el `.env` del disco. La diferencia se resalta en rojo.
  - Pista conceptual: _"¿Cuándo recibe un contenedor sus variables?"_ (vuelve a lo visto en M2.2).
  - Después, el usuario sigue por la rama B.
- **Rama B, el camino correcto:** `cd /srv/lumen && docker compose up -d` → Compose detecta el cambio y **recrea solo `lumen-api`**. El resto queda `up-to-date`.
  - Si llegó directo a esta rama, Lucía comenta: _"¡Bien! Mucha gente prueba primero con `restart`… ¿sabés por qué no hubiera funcionado?"_, con opciones. El Mapa reproduce la animación del "sobre congelado" para que también vea la trampa.
- **Otros caminos válidos:** `docker compose up -d api` o `docker compose up -d --force-recreate api`.
- **Camino peligroso (feedback):** si el usuario intenta `docker compose down`, Lucía lo frena antes de ejecutarlo: _"¡Pará! `down` baja TODO, incluida la base. Con `up -d` alcanza."_ Esto siembra el Acto 6.
- **Validación (estado):** el contenedor `lumen-api` tiene un ID distinto al original, tiene `PAYMENT_API_KEY` y está healthy.
- **Mapa:** se ve la caja vieja que se va y la nueva que entra, con otro ID. Los demás contenedores no se mueven.
- **Manual:** _Restart vs recrear._ `restart` detiene y vuelve a arrancar **el mismo contenedor**, con la configuración con la que fue creado. _Qué hace `up -d` por debajo:_ compara lo declarado (`compose.yaml` + `.env`) con lo que corre y recrea solo lo que cambió. Por qué el ID es distinto.

### M2.4 — "Cerrá el ticket"

- **Chat (Soporte):** _"¿Podés confirmar que el cliente ya puede pagar?"_
- **Objetivo:** verificar el arreglo desde el punto de vista del usuario final, no solo desde la terminal.
- **Camino esperado:** hacer una compra en el Navegador → "Compra confirmada" → `docker logs lumen-api --tail 5` muestra el pago procesado → responder en el Chat.
- **Validación:** hay una compra exitosa en el Navegador después del arreglo.
- **Manual:** _Verificar de punta a punta:_ "el contenedor está healthy" no es lo mismo que "la funcionalidad anda".

### Desafío del Acto 2 — "La otra key" _(sin guía)_

- **Chat (Lucía):** _"Ya que estás: también rotamos la contraseña del mail (`SMTP_PASSWORD`) en el `.env`. La usa el **worker**. Aplicala."_
- **Objetivo:** repetir el aprendizaje con otro servicio, sin ayuda de comando.
- **Validación (estado):** `lumen-worker` fue recreado con el `SMTP_PASSWORD` nuevo. Vale tanto `up -d` como `up -d worker`: en los dos casos Compose recrea solo el worker, porque `api` no usa esa variable.
- **Si usa `restart`:** Lucía responde _"¿seguro que la tomó?"_, sin dar la solución. Es la prueba de que el concepto quedó.

**Cierre del acto:** Soporte cierra el ticket #1042. Lucía: _"Esa trampa nos pasó a todos."_
**Duración estimada:** 15 minutos.

---

## 4. ACTO 3 — "Una noche movida" _(MVP)_

> **Objetivo del acto:** diagnosticar un contenedor que se reinicia en loop, entender el OOM e intervenir sin pelear contra la restart policy. Además, chocar con puertos ocupados.
> **Al terminar, el usuario sabe:** interpretar `Restarting` y el código 137, usar `stats`, `update --restart` y `run -p`, y entender `host:contenedor`.

### M3.1 — "Algo está mal"

- **Chat (Lucía, 9:02):** _"Los clientes dicen que no les llegan los mails de compra desde anoche. Fijate."_
- **Objetivo:** detectar el contenedor con problemas.
- **Camino esperado:** `docker ps` → `lumen-worker — Restarting (137) 4 seconds ago`.
- **Validación:** el usuario identifica el contenedor y el código de salida.
- **Mapa:** `lumen-worker` titila entre rojo y amarillo; aparece un contador de reinicios (`inspect -f '{{.RestartCount}}'`).
- **Manual:** _¿Qué significa `Restarting`?_ La restart policy lo levanta cada vez que muere.

### M3.2 — "¿Quién lo mata?"

- **Objetivo:** descubrir la causa: el contenedor se queda sin memoria.
- **Camino esperado:** `docker logs lumen-worker --tail 30` → se ve **un patrón que se repite**: `Worker started` → `Processing invoice batch (5000 items)...` → (corte) → `Worker started` → …. Los logs juntan todas las ejecuciones del mismo contenedor, y cada una se corta de golpe, sin error. El usuario sospecha y corre `docker inspect -f '{{.State.OOMKilled}}' lumen-worker` → `true`. Después, `docker stats --no-stream` muestra el uso de memoria contra el límite de 256 MB.
- **Validación:** el usuario responde la causa: falta de memoria (OOM).
- **Trampa didáctica:** _"No hay error en los logs"_ es la pista. A un proceso que el kernel mata no le da tiempo de loguear.
- **Mapa:** una barra de memoria dentro de la caja del worker se llena hasta el límite y la caja "explota".
- **Manual:** _Código 137 = 128 + 9 (SIGKILL)._ _Límites de memoria y OOM killer._ Por qué, cuando el kernel mata un proceso, no queda nada en los logs.

### M3.3 — "Pará el loop"

- **Chat (Lucía):** _"Antes de tocar nada, cortá el loop. Cada reinicio agarra un batch y lo deja a medias."_
- **Objetivo:** frenar la restart policy para poder intervenir.
- **Camino esperado:** `docker update --restart=no lumen-worker` → el contenedor queda en `Exited (137)`.
- **Camino alternativo:** `docker stop lumen-worker` también vale, y el Manual explica la diferencia.
- **Validación:** el worker no se reinicia más.
- **Manual:** _`docker update`_ cambia parte de la configuración de un contenedor sin recrearlo: recursos y restart policy, **no** variables ni puertos. Se conecta con la trampa del Acto 2.

### M3.4 — "Arreglalo de verdad"

- **Chat (Lucía):** _"Ya subí el límite a 512 MB en el `compose.yaml` del server. Aplicalo. El batch de 5000 facturas en memoria es el problema de fondo; le abro un ticket al equipo, pero hoy necesitamos que salgan los mails."_
- **Objetivo:** aplicar la configuración nueva y recuperar el servicio.
- **Camino esperado:** `cat compose.yaml` (ver `mem_limit: 512m`) → `docker compose up -d lumen-worker`. Al recrearse, el contenedor recupera la restart policy original del YAML.
- **Validación:** el worker está corriendo, no se reinicia más, su memoria está debajo del límite y la cola baja: `docker exec lumen-redis redis-cli llen queue:emails` devuelve un número que decrece.
- **Mapa:** la barra de memoria queda estable y aparece una cola de mails en Redis que se vacía.
- **Manual:** _Por qué recrear también "deshizo" el `update --restart=no`:_ la fuente de verdad es el `compose.yaml`. _Parche vs causa raíz:_ subir la memoria compra tiempo, pero no arregla un consumo que crece con el tamaño del batch.

### M3.5 — "Página de mantenimiento"

- **Chat (Lucía):** _"Para la próxima, quiero tener a mano una página de estado. Levantá un nginx de prueba con `docker run` y publicalo en el 80."_
- **Objetivo:** correr un contenedor suelto y entender la publicación de puertos.
- **Camino intuitivo:** `docker run -d --name status -p 80:80 nginx` → primero `Unable to find image 'nginx:latest' locally` y la descarga (un `pull` implícito), y después **`Bind for 0.0.0.0:80 failed: port is already allocated`**.
- **Lo que tiene que descubrir:** `docker ps` muestra que `lumen-web` ya usa el puerto 80 del host. La solución es usar otro puerto del host: `-p 8080:80`.
- **Detalle:** el contenedor `status` quedó _creado_ aunque falló. El usuario tiene que borrarlo (`docker rm status`) o usar otro nombre.
- **Validación:** `status` corre con `8080:80` y el Navegador muestra la página en `prod-01:8080`.
- **Cierre:** Lucía pide que lo borre (`docker rm -f status`). Es buena práctica no dejar basura en prod.
- **Mapa:** se dibuja el host con sus "enchufes" (puertos), y se ve que el 80 está ocupado y el 8080 libre.
- **Manual:** _`-p host:contenedor`:_ el puerto de la izquierda es del servidor y el de la derecha, del contenedor. Por qué dos contenedores pueden escuchar en su puerto 80 pero no compartir el 80 del host.

### Desafío del Acto 3 — "Chequeo de salud" _(sin guía)_

- **Chat (Lucía):** _"Antes de cerrar, confirmame que todo quedó sano."_ Son tres preguntas con opciones:
  1. ¿Hay algún contenedor reiniciándose o unhealthy? (`ps`)
  2. ¿Qué contenedor usa más memoria ahora? (`stats --no-stream`)
  3. ¿Cuántas veces se reinició el worker desde que lo recreaste? → 0 (`inspect -f '{{.RestartCount}}'`; el contador volvió a cero porque es un contenedor nuevo)
- **Validación:** las tres respuestas son correctas.

**Duración estimada:** 20 a 25 minutos.

**Cierre del acto y del MVP:** Lucía: _"Primera semana superada."_ Se desbloquea un **playground acotado**: el mismo `prod-01`, sin misiones, con el Mapa y el Manual disponibles.

---

## 5. Esquema de los actos siguientes _(post-MVP, una entrega por bloque)_

### Acto 4 — "Deploy de la v2"

- Build con tag = SHA del commit, y por qué `latest` sirve para el rollback solo si nadie lo pisa.
- Capas y cache: el build que "andaba" hasta que se buildeó de cero (dependencia nueva incompatible). Lockfile y `npm ci`.
- **Secreto filtrado:** un `COPY . .` metió el `.env` en la imagen. Se descubre con `docker history` o explorando las capas. Solución: `.dockerignore` y multi-stage.
- Deploy con `up -d --wait`: la v2 queda `unhealthy` → rollback con `TAG=<sha anterior> docker compose up -d`.
- `env_file` (variables de la app) contra `--env-file` (variables para interpolar el YAML, `${TAG:-latest}`).

### Acto 5 — "¿Dónde están los pedidos?"

- Alguien corrió `docker compose down -v` en staging y se perdieron los datos.
- Capa escribible vs volumen vs bind mount.
- Backup y restore: `docker exec lumen-db mysqldump`.

### Acto 6 — "El deploy que tiró prod"

- Un servicio nuevo configurado con `localhost` en vez del nombre del servicio. Redes de usuario y DNS.
- **Nombre del proyecto y de la red según la carpeta:** otro proyecto en una carpeta con el mismo nombre comparte la red implícita. `down` falla con `network has active endpoints`, el script de deploy aborta a la mitad y prod queda abajo.
- Arreglo: red explícita, deploy sin `down` y rollback por tag.

### Acto 7 — "No space left on device"

- `docker system df`: imágenes, caché de build, volúmenes huérfanos y logs.
- Limpiar **sin borrar las imágenes de rollback**.
- Rotación de logs.

### Notas de campo (tips laterales, no misiones)

- `docker-compose` (v1, con guion) contra `docker compose` (v2, plugin): cómo saber qué soporta el server.
- `permission denied ... docker.sock`: el usuario no pertenece al grupo `docker`.
- `docker exec -u 0` para entrar como root.
- `pull access denied` / `manifest unknown`: tag mal escrito o falta `docker login`.

---

## 6. Ficha de misión

Este capítulo usa la ficha de misión y la estructura de acto de la [plantilla de capítulo](../../docs/contenido/plantilla-capitulo.md).

---

## 7. Comandos que tiene que soportar el MVP (Actos 1 a 3)

- **docker:** `ps` (`-a`, `--format`, `--filter`), `images`, `inspect` (`-f`/`--format`, `json`), `logs` (`--tail`, `--since`, `-f`), `exec` (`-it`, `-u`; dentro: `sh`, `printenv`, `env`, `curl`, `ls`, `cat`, `redis-cli llen`), `restart`, `stop`, `start`, `rm` (`-f`), `run` (`-d`, `--name`, `-p`), `stats --no-stream`, `update --restart`
- **docker compose:** `ps`, `up -d [servicio]` (`--force-recreate`), `logs`, `config`, `down` (con la advertencia del guion)
- **Shell:** `cd`, `ls`, `cat`, `grep` (con pipe), `clear`, `help`, `history`
- **Terminal:** `Ctrl+C` para cortar `logs -f`; historial con flechas; autocompletado básico (deseable, no obligatorio)
- **Comportamientos implícitos:** `run` hace `pull` si la imagen no existe; un `run` que falla al publicar el puerto deja el contenedor en estado `Created`
