# Flujo de diseño e iteración de capítulos

> Cómo se diseña, valida y cierra cada iteración de un capítulo.
> Claude itera de forma autónoma siguiendo este flujo. Uri aporta observaciones y responde consultas, y la iteración se cierra con una revisión conjunta.
> Este documento es la base de los agentes del paso 2.

---

## 1. Roles

| Quién      | Qué hace                                                                                             |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| **Claude** | Investiga, diseña, decide, valida con la rúbrica y el playtest, documenta cada decisión y su porqué. |
| **Uri**    | Aporta observaciones y experiencia real, responde consultas puntuales y aprueba al cierre.           |

### Qué decide Claude y qué decide Uri

- **Decide Claude, sin consultar:** estructura de actos y misiones, orden de conceptos, trampas didácticas, visualizaciones, textos, qué entra en el MVP de cada bloque (dentro del alcance acordado).
- **Consulta a Uri:** cambios de alcance (agregar o quitar actos de una entrega), algo que contradiga su experiencia real, decisiones de producto (público objetivo, tono general, nombre del sitio) y cualquier cosa irreversible (publicar, subir al repo).

---

## 2. Ciclo de una iteración

```
1. Insumos       →  2. Diseño   →  3. Validación    →  4. Ajuste  →  5. Cierre
investigación,      guion /        rúbrica +           corregir      resumen,
experiencia Uri,    cambios        playtest mental     hallazgos     revisión con Uri,
observaciones                      (3 perfiles)        (vuelve a 3   prueba, commit
                                                       si hace falta)
```

1. **Insumos.** Se reúne lo que alimenta la iteración: la investigación del tema, la experiencia de Uri (como refuerzo, no como base), las observaciones de la iteración anterior y el log de pendientes.
2. **Diseño.** Se escribe o modifica el guion siguiendo la [plantilla de capítulo](../contenido/plantilla-capitulo.md) y los [principios didácticos](../contenido/principios-didacticos.md).
3. **Validación.** Se pasa la **rúbrica** (sección 3) y el **playtest mental** con tres perfiles (sección 4). Cada hallazgo queda anotado.
4. **Ajuste.** Se corrigen los hallazgos. Si un cambio es grande, se vuelve a validar la parte afectada.
5. **Cierre.** Se registra la iteración en el log del capítulo (sección 5), se presenta un resumen a Uri, se ajusta con sus observaciones y, cuando hay código, se prueba y se sube al repo.

Cuando exista el simulador, se suma un paso entre 4 y 5: **playtest real**, recorriendo el capítulo en la app con cada perfil.

---

## 3. Rúbrica de validación

Cada criterio se marca ✅, ⚠️ (cumple con reparos) o ❌. Para cerrar una iteración no puede haber ❌.

### A. Didáctica

- A1. Cada misión plantea **la necesidad antes que el comando**.
- A2. Máximo **dos conceptos nuevos** por misión.
- A3. **Ningún concepto se usa antes de presentarlo**, ya sea como objetivo o como pista (chequeo de dependencias).
- A4. Cada concepto tiene su entrada en el **Manual con el porqué**: qué pasa por debajo.
- A5. Cada concepto tiene una **visualización** en el Mapa.
- A6. Los conceptos se **reutilizan** en misiones posteriores, no aparecen una vez y se olvidan.
- A7. Cada acto cierra con un **desafío sin guía** que obliga a recordar lo aprendido.
- A8. Las trampas **no se fuerzan**: si el usuario evita el error, igual recibe la explicación de por qué el otro camino falla.

### B. Narrativa

- B1. Cada misión está **motivada** por la historia (un ticket, un pedido, un evento).
- B2. Hay **continuidad**: el estado y los hechos de una misión son coherentes con los de las anteriores.
- B3. Los personajes tienen una voz consistente. El mentor puede equivocarse, pero no engaña.
- B4. **Nada de datos reales** de empresas o personas: todo es ficticio.

### C. Realismo técnico

- C1. Comandos, flags, mensajes de error y salidas **coinciden con Docker real**. Si hay duda, se verifica contra la documentación oficial.
- C2. Las causas de los incidentes son **plausibles en producción**.
- C3. Las simplificaciones del simulador **no enseñan algo falso**. Si algo se simplifica, el Manual lo aclara.

### D. Factibilidad

- D1. Todo comando y flag que requiere el guion está en la **lista de comandos soportados** del bloque.
- D2. Cada validación se puede expresar como una **condición sobre el estado** o una respuesta del usuario.
- D3. Cada acto tiene un **estado inicial determinista**, para poder entrar directo al acto.

### E. Jugabilidad

- E1. **No hay callejones sin salida**: siempre hay ayuda escalonada y la forma de reiniciar el acto.
- E2. Los **caminos alternativos válidos** se aceptan, y los peligrosos tienen feedback narrativo.
- E3. Hay **variedad** de tipos de misión: no todo puede ser "respondé en el chat".
- E4. La duración estimada de cada acto es de **15 a 25 minutos**.

### F. Alcance

- F1. El bloque entra en la **entrega acordada** (por ejemplo, el MVP = actos 1 a 3).
- F2. Lo que se deja afuera queda **anotado como pendiente**, no se pierde.

---

## 4. Playtest mental: tres perfiles

Se recorre cada misión "en la piel" de cada perfil y se anota dónde se traba, se aburre o aprende algo mal.

| Perfil         | Quién es                                                                                                      | Qué detecta                                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Novata**     | Sabe programar y usar la terminal, pero nunca usó Docker.                                                     | Saltos conceptuales, jerga sin explicar, pasos que asumen conocimiento previo.             |
| **Práctico**   | Usa Docker en el trabajo "de memoria", sin entender bien el porqué (como Uri al empezar).                     | Si la misión aporta el porqué o es solo repetición; si las trampas son reales.             |
| **Rompe-todo** | Experto o curioso: toma atajos, usa flags alternativos e intenta cosas peligrosas (`down`, `rm -f`, `prune`). | Validaciones demasiado rígidas, estados incoherentes, falta de feedback ante lo peligroso. |

---

## 5. Log de iteraciones

Cada capítulo tiene un archivo `capitulos/<slug>/iteraciones.md`. Por cada iteración se registra:

- **Versión** y fecha
- **Insumos** usados
- **Decisiones** tomadas, con su porqué
- **Resultado de la rúbrica** (solo ⚠️ y ❌, con su detalle)
- **Hallazgos del playtest** por perfil
- **Cambios** aplicados
- **Pendientes** para la próxima iteración
- **Consultas a Uri** (si hay)
