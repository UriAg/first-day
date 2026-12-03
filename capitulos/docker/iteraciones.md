# Capítulo 1 — Log de iteraciones

Proceso: [flujo de iteración](../../docs/proceso/flujo-de-iteracion.md)

---

## Iteración 1 — v0.1 → v0.2 (2026-12-03)

### Insumos

- [Investigación de Docker en el día a día](investigacion.md)
- Experiencia real de producción aportada por Uri (como refuerzo, sin datos identificables en el guion)
- Decisión de Uri: el MVP son los Actos 1 a 3

### Decisiones

| #   | Decisión                                                                                                   | Por qué                                                                                                                                                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | **Historia continua dividida en actos-checkpoint**, en vez de subcapítulos sueltos o una sola sesión larga | Conserva la inmersión ("mi servidor") con sesiones de 15 a 25 minutos, que se pueden retomar, testear y entregar por bloque. Una sola sesión serían 2 a 3 horas sin cortes, y un error temprano contaminaría todo. |
| D2  | Cada acto arranca de un **estado inicial determinista**, justificado en la historia ("al día siguiente…")  | Permite saltar o reiniciar actos y testearlos por separado, y evita arrastrar estados rotos.                                                                                                                       |
| D3  | **Prólogo jugable** de 2 minutos (interfaz) y entrada del Manual "¿Qué es Docker?"                         | El playtest con la Novata mostró que el Acto 1 asumía saber qué es Docker y cómo se usa la interfaz.                                                                                                               |
| D4  | **Desafío sin guía** al cierre de cada acto                                                                | Repaso activo: si no hay recuperación sin ayuda, no hay forma de saber si el concepto quedó.                                                                                                                       |
| D5  | Las respuestas del Chat son **con opciones**, no texto libre                                               | Validación robusta, y los distractores también enseñan (por ejemplo, `latest` en M1.3).                                                                                                                            |
| D6  | **Las trampas no se fuerzan:** M2.3 pasa a tener dos ramas                                                 | Antes era Lucía la que ordenaba el `restart`. Si el usuario ya sabía, se lo obligaba a equivocarse. Ahora la trampa aparece si cae en ella, y si no, se le explica igual.                                          |
| D7  | Los servicios usan `container_name` y las variables entran por `environment:` interpoladas desde `.env`    | Realismo: con un `env_file` compartido, `up -d` recrearía API y worker a la vez, y la misión enseñaría algo falso.                                                                                                 |
| D8  | `DB_HOST=db` (nombre del servicio), no `lumen-db`                                                          | Es coherente con lo que enseña el Acto 6 (DNS por nombre de servicio).                                                                                                                                             |
| D9  | Hay una imagen vieja (`9c1d2e0`) presente desde el inicio                                                  | M1.3 gana una trampa real ("lo que hay" vs "lo que corre"), y quedan sembrados el rollback (Acto 4) y la limpieza (Acto 7).                                                                                        |

### Rúbrica (solo ⚠️ y ❌)

| Criterio             | Estado  | Detalle                                                                                                                                              |
| -------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| A3 Dependencias      | ❌ → ✅ | M1.7 usaba "servicio" sin haberlo presentado y no había diferencia entre servicio y contenedor. Se agregó al Manual de M1.7.                         |
| A7 Desafío de cierre | ❌ → ✅ | No existía. Se agregaron desafíos en los tres actos.                                                                                                 |
| A8 Trampas forzadas  | ❌ → ✅ | Se corrigió M2.3 (D6).                                                                                                                               |
| C1 Realismo          | ❌ → ✅ | Recreación de servicios con `.env` compartido (D7). Se agregaron el `pull` implícito de `run` y el estado `Created` cuando falla el bind del puerto. |
| E3 Variedad          | ⚠️      | El Acto 1 sigue siendo mayormente de "responder". Se mitiga con M1.5 (Navegador en vivo) y con el Mapa que se revela. Se evalúa en el playtest real. |
| E4 Duración          | ⚠️      | El Acto 1 (7 misiones + desafío) está en el límite de 25 minutos. Se mide en el playtest real; si se pasa, M1.2 se fusiona con M1.1.                 |
| A5 Visualización     | ⚠️      | Los códigos de salida y la restart policy tienen una visualización débil (íconos). Se revisa cuando se diseñe el Mapa.                               |

### Hallazgos del playtest mental

- **Novata:**
  - No sabe qué es Docker → D3.
  - En M1.4, la sintaxis de templates de `-f` es críptica → la pista de comando da el template exacto y el Manual explica que es sintaxis de templates de Go (sin profundizar).
  - En M1.5, `-f` "cuelga" la terminal → se agregó el aviso de `Ctrl+C`.
- **Práctico:**
  - M2.3 con rama directa le resulta natural; la explicación posterior le da el porqué que le faltaba.
  - En M3.2, el patrón repetido en los logs es lo que ve en la realidad → se agregó.
- **Rompe-todo:**
  - `docker compose down` en el Acto 2 → Lucía lo frena antes de ejecutarlo.
  - En el desafío del Acto 2 usa `up -d` sin servicio → es válido y el estado es correcto (D7).
  - `docker rm -f lumen-db` → **pendiente** (ver abajo).

### Pendientes para la próxima iteración

- **Política de acciones destructivas:** qué pasa si el usuario borra la base o hace `prune` en medio de un acto. Propuesta: Lucía advierte antes en las acciones de alto riesgo, y si el usuario igual rompe el estado, se ofrece "reiniciar el acto" con una explicación de qué se rompió. Se define junto con el motor.
- Diseño visual del Mapa (A5).
- Textos finales del Chat y del Manual (por ahora están como intención, no como copy definitivo).
- Medir la duración real en el playtest con la app.

### Consultas a Uri

Ninguna bloqueante.

---

## Iteración 2 — v0.2 → v0.3 (2026-12-03)

### Insumos

- Observación de Uri: cada sección necesita documentación interna, como la que encontrás al entrar a un trabajo. En Docker debe ser corta y servir de introducción como trabajador.

### Decisiones

| #   | Decisión                                                                                                                   | Por qué                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| D10 | Nueva app **Wiki** con la página de onboarding de Lumen ([wiki-lumen.md](wiki-lumen.md))                                   | Simula la documentación real de un primer día. Se generaliza a todos los capítulos (plantilla + principio 18).                |
| D11 | **Wiki ≠ Manual**: la Wiki está dentro de la historia (cómo se trabaja acá) y el Manual fuera (cómo funciona y por qué)    | Si se mezclan, la Wiki se vuelve un curso y pierde realismo.                                                                  |
| D12 | La Wiki tiene **un dato desactualizado** (versión `9c1d2e0`) y **un TODO** (ruta del proyecto), los dos usados a propósito | Enseña a usar la documentación con criterio: orienta, pero el sistema es la fuente de verdad. Refuerza M1.3 y justifica M1.7. |
| D13 | El runbook dice `docker restart` para un servicio colgado                                                                  | Es correcto para ese caso, y por eso hace más creíble la trampa de M2.3 sin que la Wiki mienta.                               |
| D14 | Al cierre del MVP, el usuario **actualiza la Wiki**                                                                        | Es una recompensa narrativa: ya sabe más que la documentación.                                                                |

### Rúbrica (solo ⚠️ y ❌)

| Criterio               | Estado | Detalle                                                                                                                  |
| ---------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------ |
| A3 Dependencias        | ✅     | La Wiki no usa conceptos que no se presenten después en el Manual; solo nombra servicios y convenciones.                 |
| B3 El mentor no engaña | ✅     | La Wiki desactualizada no es un engaño de un personaje: es una situación realista, señalada como "editada hace 4 meses". |
| E4 Duración            | ⚠️     | El Prólogo pasa de 2 a 3-4 minutos. El total del Acto 1 sigue en el límite; se mide en el Hito 1.                        |

### Playtest mental

- **Novata:** la Wiki le da el mapa general antes de empezar y reduce la sensación de "no sé qué es nada". Riesgo: que la saltee. Por eso el Prólogo valida que llegó al final.
- **Práctico:** reconoce la wiki "a medias" de cualquier trabajo; el dato viejo en M1.3 le resulta creíble.
- **Rompe-todo:** responde `9c1d2e0` en M1.3 copiando la Wiki → Lucía repregunta. Es válido y enseña.

### Revisión

Cambio acotado: se validó con la rúbrica y el playtest mental en esta misma iteración, sin lanzar revisor y verificador, porque no hay comportamientos técnicos nuevos.

### Pendientes

- Diseño visual de la Wiki (estilo de wiki corporativa) en B3.
