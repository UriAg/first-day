<!--
  LUMEN INTERNAL DOCUMENTATION ("in-world" content).
  It is what the user finds in the intranet Wiki (a Browser bookmark), as on their first day at a real job.
  It is NOT the Manual: the Wiki is the company's documentation (what there is and how work is done here);
  the Manual is the teaching explanation (how Docker works and why).
  The body is in Spanish because the user reads it on the website.
  Design notes (for the script, not shown):
  - It is short, useful and realistic, with the typical gaps of a real wiki: a TODO and an outdated fact.
  - It does not answer the missions: it says what there is, not how to diagnose.
  - Outdated on purpose: the "version in production" (9c1d2e0) → M1.3 trap.
  - Gap on purpose: the project path is a TODO → M1.7 is solved with the labels.
  - The runbook says "if a service hangs, docker restart": it is correct for that case,
    which is why it is tempting to apply it in M2.3, which is a different case (config change).
  - "Configuración y secretos: viven en el .env del servidor" points the user to the file in M2.2.
  - Act 3: "Lo que todavía no tenemos" (no alerts) is why the worker looped all night unnoticed
    and customers reported it; "Algo raro con los mails → worker" points to the container in M3.1;
    golden rule 1 backs the evidence guard (M3.1–M3.2) and golden rule 4 closes M3.5.
  - This file is the page as the user finds it (Prologue to Act 3). The MVP close edits it in-story
    (script, section 4, "MVP close — the Wiki update"): Lucía fixes the version (4f2a91c, plus how
    to check it) and the path (/srv/lumen) herself; the user writes two runbook rows (.env/compose.yaml → docker compose up -d; Restarting →
    logs + inspect, then docker update --restart=no) and "Última edición". "Lo que todavía no
    tenemos" stays as it is.
-->

# 👋 Bienvenida al equipo de Plataforma

_Wiki de Lumen · Plataforma › Onboarding · Última edición: hace 4 meses_

¡Hola! Si estás leyendo esto, ya sos parte del equipo que mantiene Lumen andando. Esta página es corta a propósito: lo que necesitás para tu primera semana. Cualquier duda, preguntale a **Lucía** (tech lead) por el chat.

## Qué es Lumen

Una tienda online: catálogo, carrito, checkout y mails de confirmación. Los clientes entran por la web; todo lo demás pasa en nuestro servidor de producción.

## Cómo está armado

```
 cliente ──► web (nginx) ──► api ──► db (MySQL)
                               │
                               └──► redis ◄── worker  (mails y facturas)
```

| Servicio     | Qué hace                                                   | Tecnología                     |
| ------------ | ---------------------------------------------------------- | ------------------------------ |
| `web`        | Sirve el front y le pasa los pedidos a la API              | nginx + Vue                    |
| `api`        | Lógica de la tienda: catálogo, carrito, pagos              | Node (NestJS)                  |
| `worker`     | Procesa tareas en segundo plano: mails de compra, facturas | Node (misma imagen que la API) |
| `redis`      | Colas de tareas entre la API y el worker                   | Redis                          |
| `db`         | Base de datos de productos, clientes y pedidos             | MySQL                          |
| `migrations` | Actualiza el esquema de la base en cada deploy y termina   | Node (misma imagen que la API) |

## Dónde corre

- Todo corre en **`prod-01`**, con **Docker Compose**. Cada servicio es un contenedor `lumen-<servicio>`: `lumen-api`, `lumen-db`, etc.
- Ya tenés usuario en `prod-01` y permisos para usar Docker.
- **Cómo entrar:** desde la Terminal de tu notebook, `ssh prod-01`. Sistemas ya te dejó la clave y la config en `~/.ssh`, no te va a pedir contraseña. Para salir: `exit`.
- Ruta del proyecto en el servidor: _TODO: completar_ 🙃

## Convenciones

- **Imágenes:** `lumen-<servicio>:<sha>`, donde `<sha>` es el commit corto con el que se construyó. `latest` apunta a la última build.
- **Versión en producción:** `9c1d2e0`
- **Configuración y secretos:** viven en el `.env` del servidor. **Nunca** se suben al repo ni se pegan en el chat.

## Reglas de oro en producción

1. **Mirá antes de tocar.** Entender qué está pasando siempre va primero.
2. **Avisá en el chat** antes de cualquier cambio en prod.
3. **Nunca `docker compose down` en prod** sin coordinarlo: baja _todo_, incluida la base.
4. **No dejes basura:** si levantás algo de prueba, borralo al terminar.

## Runbook (lo básico)

| Situación                           | Qué hacer                                                        |
| ----------------------------------- | ---------------------------------------------------------------- |
| Un cliente reporta un error         | Reproducilo en la web y revisá los logs del servicio involucrado |
| Un servicio se cuelga y no responde | `docker restart <contenedor>` y avisá en el chat                 |
| Algo raro con los mails             | El que los manda es el `worker`: empezá por ahí                  |

## Lo que todavía no tenemos

- **Alertas automáticas.** Hoy nos enteramos de los problemas por Soporte o por los clientes. Está en la lista. 😅
- **Más documentación.** Si aprendés algo que no está acá, sumalo a esta página.
