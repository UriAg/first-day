# CLAUDE.md

**Primer Día**: web didáctica que enseña tecnologías y diseño de software mediante **escenarios de producción simulados**. Cada curso es un primer día en una **empresa ficticia** reutilizable; la primera es **Lumen**, una tienda online. Ver `docs/vision.md` ("Cursos y empresas").

## Dónde está cada cosa

- `docs/vision.md`: propósito, tipos de capítulo y alcance
- `docs/contenido/principios-didacticos.md`: reglas que cumple todo capítulo
- `docs/contenido/plantilla-capitulo.md`: estructura obligatoria de investigación y guion
- `docs/proceso/flujo-de-iteracion.md`: ciclo de diseño, rúbrica, playtest y log
- `docs/arquitectura/estructura-del-proyecto.md`: estructura del repo y capas de la app
- `docs/arquitectura/diseno-tecnico.md`: contratos entre simulador, motor, contenido e interfaz; testing
- `docs/plan/plan-de-desarrollo.md`: bloques y hitos del MVP. `docs/plan/bitacora.md`: lo hecho en cada bloque
- `docs/proceso/flujo-de-desarrollo.md`: cómo se ejecuta un bloque
- `capitulos/<slug>/`: diseño de cada capítulo (investigación, guion, iteraciones)
- `src/`: la aplicación. `src/empresas/` tiene las empresas ficticias y `src/capitulos/catalogo.ts`, el catálogo de cursos

## Cómo se trabaja

- **Capítulos:** para crear o iterar un capítulo, usá la skill `iterar-capitulo`, que coordina los agentes `investigador-tematico`, `guionista`, `revisor-didactico` y `verificador-tecnico`.
- **Código:** para cada bloque del plan, usá la skill `implementar-bloque`, que coordina `ingeniero-simulador` e `implementador-escenario`. El guion manda: las ambigüedades se resuelven en el guion, no en el código.
- **Roles:** Claude diseña e itera de forma autónoma; Uri aporta observaciones y aprueba el cierre de cada iteración. Las decisiones que requieren consultar a Uri están en el flujo de iteración (sección 1).
- **Commits:** no hagas commit ni push sin la aprobación de Uri al cierre de una iteración.

## Reglas que no se rompen

- **Todo es ficticio.** El repo es público. Nada de nombres, empresas, servidores, fechas ni datos reales. `capitulos/*/privado/` está fuera de git, y su contenido nunca se copia fuera de esa carpeta.
- **Honestidad técnica.** El simulador puede simplificar, pero no enseñar algo falso.
- **El guion es la fuente de verdad** del contenido. El código en `src/capitulos/` se deriva de él.
- **Idioma:** español con voseo rioplatense en docs y contenido. Código e identificadores en inglés, salvo los campos del modelo de contenido definidos en la plantilla.
