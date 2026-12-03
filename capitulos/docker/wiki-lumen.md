<!--
  DOCUMENTACIÓN INTERNA DE LUMEN (contenido "dentro del mundo").
  Es lo que el usuario encuentra en la Wiki de la intranet (marcador del Navegador), como en su primer día en un trabajo real.
  NO es el Manual: la Wiki es la documentación de la empresa (qué hay y cómo se trabaja acá);
  el Manual es la explicación didáctica (cómo funciona Docker y por qué).
  Notas de diseño (para el guion, no se muestran):
  - Es corta, útil y realista, con huecos típicos de una wiki real: un TODO y un dato desactualizado.
  - No responde las misiones: dice qué hay, no cómo diagnosticar.
  - Dato desactualizado a propósito: la "versión en producción" (9c1d2e0) → trampa de M1.3.
  - Hueco a propósito: la ruta del proyecto está como TODO → M1.7 se resuelve con los labels.
  - El runbook dice "si un servicio se cuelga, docker restart": es correcto para ese caso,
    y por eso es tentador aplicarlo en M2.3, que es otro caso (cambio de config).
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
