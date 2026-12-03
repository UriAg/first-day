# CLAUDE.md

**Primer Día**: web didáctica que enseña tecnologías y diseño de software mediante **escenarios de producción simulados**. Cada curso es un primer día en una **empresa ficticia** reutilizable; la primera es **Lumen**, una tienda online. Ver `docs/vision.md` ("Cursos y empresas").

## Dónde está cada cosa

- `docs/vision.md`: propósito, tipos de capítulo y alcance
- `docs/content/teaching-principles.md`: reglas que cumple todo capítulo
- `docs/content/chapter-template.md`: estructura obligatoria de investigación y guion
- `docs/process/iteration-workflow.md`: ciclo de diseño, rúbrica, playtest y log
- `docs/architecture/project-structure.md`: estructura del repo y capas de la app
- `docs/architecture/technical-design.md`: contratos entre simulador, motor, contenido e interfaz; testing
- `docs/plan/development-plan.md`: bloques y hitos del MVP. `docs/plan/log.md`: lo hecho en cada bloque
- `docs/process/development-workflow.md`: cómo se ejecuta un bloque
- `chapters/<slug>/`: diseño de cada capítulo (investigación, guion, iteraciones)
- `src/`: la aplicación. `src/companies/` tiene las empresas ficticias y `src/chapters/catalog.ts`, el catálogo de cursos

## Cómo se trabaja

- **Capítulos:** para crear o iterar un capítulo, usá la skill `iterate-chapter`, que coordina los agentes `topic-researcher`, `scriptwriter`, `teaching-reviewer` y `technical-verifier`.
- **Código:** para cada bloque del plan, usá la skill `implement-block`, que coordina `simulator-engineer` e `scenario-implementer`. El guion manda: las ambigüedades se resuelven en el guion, no en el código.
- **Roles:** Claude diseña e itera de forma autónoma; Uri aporta observaciones y aprueba el cierre de cada iteración. Las decisiones que requieren consultar a Uri están en el flujo de iteración (sección 1).
- **Commits:** commiteá cada pedido de Uri apenas queda verificado, en la rama del bloque. No hagas push ni merge a `main` de un hito sin su aprobación.

## Reglas que no se rompen

- **Todo es ficticio.** El repo es público. Nada de nombres, empresas, servidores, fechas ni datos reales. `chapters/*/private/` está fuera de git, y su contenido nunca se copia fuera de esa carpeta.
- **Honestidad técnica.** El simulador puede simplificar, pero no enseñar algo falso.
- **El guion es la fuente de verdad** del contenido. El código en `src/chapters/` se deriva de él.
- **Idioma:** todo lo técnico del repo va en inglés: código, identificadores, clases CSS, comentarios, tests, nombres de archivos y carpetas, ramas (`block/<id>-<name>`) y mensajes de commit. Lo que ve el usuario de la web (textos de la interfaz, mensajes de la terminal, guion y wiki) va en español con voseo rioplatense. Decidido por Uri el 2026-12-03.
