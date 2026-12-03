---
name: implementar-bloque
description: Ejecuta un bloque del plan de desarrollo de Primer Día (B0…B7, R) siguiendo el flujo de desarrollo. Prepara, implementa con los agentes ingeniero-simulador e implementador-escenario, verifica (tests y navegador), revisa, registra en la bitácora y deja el commit listo. Usar cuando se pida arrancar o continuar un bloque o hito.
---

# Implementar un bloque

Seguí `docs/proceso/flujo-de-desarrollo.md`. El plan está en `docs/plan/plan-de-desarrollo.md`.

## 1. Preparar

- Identificá el bloque y leé su sección del plan: objetivo, alcance y "terminado cuando".
- Leé `docs/plan/bitacora.md` (pendientes de bloques anteriores) y las misiones del guion que el bloque habilita.
- Si estás en un repo git, creá la rama `bloque/<id>-<nombre>`.
- Si el guion es ambiguo para lo que hay que implementar, resolvelo **primero en el guion** (con la skill `iterar-capitulo` si es una decisión de diseño) y recién después seguí.

## 2. Implementar

- **Simulador** (comandos, reglas, shell): lanzá `ingeniero-simulador` con el alcance exacto.
- **Contenido** (actos, misiones, apps, Manual, tests de escenario): lanzá `implementador-escenario`.
- Si son independientes, lanzalos en paralelo. Si el contenido necesita comandos nuevos, primero va el simulador.
- **UI** (escritorio, Mapa, Navegador): la implementás vos.
- Las ambigüedades que reporten los agentes se resuelven en el guion o en el diseño técnico, no en el código.

## 3. Verificar

- `npm run typecheck && npm run lint && npm test`, todo en verde y sin tests salteados.
- Prueba en el navegador (preview) de lo visible: recorré las misiones del bloque.
- Comportamientos de Docker: contrastá con `referencia/salidas/` o lanzá `verificador-tecnico`.

## 4. Revisar

Revisá el diff buscando bugs, violaciones de los límites entre capas, simplificaciones que enseñen algo falso y datos reales.

## 5. Cerrar

1. Agregá la entrada del bloque en `docs/plan/bitacora.md`.
2. Commit en la rama del bloque.
3. **Si el bloque cierra un hito:** playtest real con los 3 perfiles (registrado en `capitulos/<slug>/iteraciones.md`) y resumen para Uri: qué se puede probar, cómo y qué quedó pendiente. **No mergees a `main` ni hagas push sin su aprobación.**
4. Si no es un hito: mergeá a `main` local y seguí con el próximo bloque solo si Uri lo pidió. Si no, presentá el resumen.
