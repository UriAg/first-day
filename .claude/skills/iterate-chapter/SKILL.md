---
name: iterate-chapter
description: Ejecuta una iteración completa de diseño de un capítulo (nuevo o existente) siguiendo el flujo del proyecto. Investigación si falta, guion, revisión didáctica y verificación técnica en paralelo, ajuste, log de iteraciones y resumen para Uri. Usar cuando se pida crear un capítulo, sumar actos, iterar un guion o aplicar observaciones de Uri a un capítulo.
---

# Iterar un capítulo

Seguí el ciclo de `docs/process/iteration-workflow.md`. Los agentes están en `.claude/agents/`.

## 0. Preparar

- Identificá el `<slug>` del capítulo (por ejemplo, `docker`) y qué se pide en esta iteración: capítulo nuevo, actos nuevos u observaciones de Uri.
- Leé `chapters/<slug>/iterations.md` (si existe): pendientes y decisiones previas.
- Si hay observaciones de Uri, anotalas como insumo.

## 1. Insumos

- Si no existe `chapters/<slug>/research.md`, o la iteración necesita temas que no cubre, lanzá **`topic-researcher`**.
- Si existe `chapters/<slug>/private/`, avisale al scriptwriter que puede usarlo como inspiración. Recordá la regla: nada de su contenido sale de esa carpeta.

## 2. Diseño

Lanzá **`scriptwriter`** con: el slug, qué se pide en esta iteración, los pendientes del log y las observaciones de Uri.

## 3. Validación (en paralelo)

Lanzá en el mismo mensaje **`teaching-reviewer`** y **`technical-verifier`** sobre el guion actualizado.

## 4. Ajuste

- Si hay ❌, lanzá **`scriptwriter`** con los hallazgos para corregirlos.
- Si los cambios son grandes (un acto nuevo, una reestructura), repetí el paso 3 solo sobre lo afectado.
- Si los cambios son chicos, alcanza con que vos verifiques que se aplicaron.
- Máximo 3 vueltas. Si sigue habiendo ❌, registralo como consulta a Uri.

## 5. Cierre

1. Agregá la iteración a `chapters/<slug>/iterations.md` con el formato de la sección 5 del flujo: versión, insumos, decisiones con su porqué, rúbrica (⚠️/❌), playtest, cambios, pendientes y consultas.
2. Actualizá la versión en el encabezado del guion.
3. Presentale a Uri un **resumen corto**: qué se decidió, qué cambió, qué quedó pendiente y las consultas (solo las que el flujo marca como "decide Uri").
4. **No hagas commit ni push** hasta que Uri apruebe el cierre de la iteración.
