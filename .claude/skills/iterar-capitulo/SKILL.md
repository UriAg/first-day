---
name: iterar-capitulo
description: Ejecuta una iteración completa de diseño de un capítulo (nuevo o existente) siguiendo el flujo del proyecto. Investigación si falta, guion, revisión didáctica y verificación técnica en paralelo, ajuste, log de iteraciones y resumen para Uri. Usar cuando se pida crear un capítulo, sumar actos, iterar un guion o aplicar observaciones de Uri a un capítulo.
---

# Iterar un capítulo

Seguí el ciclo de `docs/proceso/flujo-de-iteracion.md`. Los agentes están en `.claude/agents/`.

## 0. Preparar

- Identificá el `<slug>` del capítulo (por ejemplo, `docker`) y qué se pide en esta iteración: capítulo nuevo, actos nuevos u observaciones de Uri.
- Leé `capitulos/<slug>/iteraciones.md` (si existe): pendientes y decisiones previas.
- Si hay observaciones de Uri, anotalas como insumo.

## 1. Insumos

- Si no existe `capitulos/<slug>/investigacion.md`, o la iteración necesita temas que no cubre, lanzá **`investigador-tematico`**.
- Si existe `capitulos/<slug>/privado/`, avisale al guionista que puede usarlo como inspiración. Recordá la regla: nada de su contenido sale de esa carpeta.

## 2. Diseño

Lanzá **`guionista`** con: el slug, qué se pide en esta iteración, los pendientes del log y las observaciones de Uri.

## 3. Validación (en paralelo)

Lanzá en el mismo mensaje **`revisor-didactico`** y **`verificador-tecnico`** sobre el guion actualizado.

## 4. Ajuste

- Si hay ❌, lanzá **`guionista`** con los hallazgos para corregirlos.
- Si los cambios son grandes (un acto nuevo, una reestructura), repetí el paso 3 solo sobre lo afectado.
- Si los cambios son chicos, alcanza con que vos verifiques que se aplicaron.
- Máximo 3 vueltas. Si sigue habiendo ❌, registralo como consulta a Uri.

## 5. Cierre

1. Agregá la iteración a `capitulos/<slug>/iteraciones.md` con el formato de la sección 5 del flujo: versión, insumos, decisiones con su porqué, rúbrica (⚠️/❌), playtest, cambios, pendientes y consultas.
2. Actualizá la versión en el encabezado del guion.
3. Presentale a Uri un **resumen corto**: qué se decidió, qué cambió, qué quedó pendiente y las consultas (solo las que el flujo marca como "decide Uri").
4. **No hagas commit ni push** hasta que Uri apruebe el cierre de la iteración.
