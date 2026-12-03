# Plantilla de capítulo

> Estructura obligatoria de un capítulo. Ejemplo de referencia: [capítulo Docker](../../capitulos/docker/guion.md).

## Archivos de un capítulo

```
capitulos/<slug>/
├── investigacion.md   Qué se usa de verdad (ver "Investigación")
├── guion.md           El diseño completo (ver "Guion")
├── wiki-lumen.md      Documentación interna de la empresa (ver "Wiki")
├── iteraciones.md     Log de iteraciones (formato en el flujo de iteración)
└── privado/           Contexto personal o de trabajo: NO se commitea
```

---

## Investigación (`investigacion.md`)

1. **Fuentes y nivel de confianza:** documentación oficial, libros de referencia y uso real (encuestas, foros, post-mortems). Se aclara qué es consenso y qué es dudoso.
2. **Progresión en la que coinciden las fuentes,** y en qué difiere nuestro enfoque.
3. **Mapa de uso por niveles:** núcleo diario / frecuente / ocasional / fuera de alcance. Para cada necesidad: herramientas o comandos y conceptos.
4. **Modelo mental:** los conceptos que hay que _entender_. Son la verdadera meta didáctica.
5. **Problemas típicos de producción:** síntoma → causa → diagnóstico → concepto que enseña. Es la materia prima de los incidentes.
6. **Implicancias para el simulador:** qué entidades modelar y qué acciones soportar.
7. **Preguntas para contrastar** con la experiencia real.
8. **Fuentes** con links.

---

## Wiki (`wiki-lumen.md`)

La documentación interna que encontrarías al entrar a trabajar en el área del capítulo. Se lee en la app **Wiki**, dentro de la historia. Ejemplo: [wiki del capítulo Docker](../../capitulos/docker/wiki-lumen.md).

- **Corta:** una página de onboarding. Lo que necesitás para tu primera semana, no un tratado.
- **Contenido típico:** qué es el sistema, cómo está armado (diagrama), dónde corre, convenciones, reglas de oro, un runbook básico y lo que todavía falta.
- **Voz de la empresa, no del curso.** No explica la tecnología (eso es del Manual), explica _cómo se trabaja acá_.
- **Realista:** puede tener un dato desactualizado o un TODO, **siempre usados a propósito en el guion** (por ejemplo, "la documentación orienta, el sistema es la fuente de verdad").
- **No resuelve las misiones:** dice qué hay, no cómo diagnosticar.
- Al principio del archivo, un comentario HTML con las notas de diseño: qué huecos son intencionales y en qué misión se usan.

---

## Guion (`guion.md`)

### 0. Premisa

- **Ficha del curso** (se refleja en el catálogo, `src/capitulos/catalogo.ts`):
  - `empresa`: en qué empresa ficticia pasa (ver "Cursos y empresas" en la [visión](../vision.md)). Si ninguna existente encaja de forma creíble, se propone una nueva.
  - `rol`: qué puesto tiene el usuario.
  - `momento`: en qué punto de la historia de la empresa ocurre ("primer día", "seis meses después"…). El curso se juega solo: lo que pasó antes se cuenta, no se exige.
  - `tema`: el grupo del catálogo (contenedores, arquitectura…).
- **Situación:** por qué el usuario está ahí y qué le toca resolver.
- **Orden de aprendizaje** que sigue el capítulo, y por qué.
- **Estructura:** prólogo → actos → playground.
- **El sistema:** qué hay al inicio (tipo A: servidores, servicios y archivos; tipo B: el código y su arquitectura).
- **Personajes** y **apps** del entorno.
- **Prólogo jugable** (3 a 4 minutos): lectura de la Wiki de onboarding, recorrido por la interfaz y entrada del Manual "¿Qué es X?".

### 1. Principios

Un link a los [principios didácticos](principios-didacticos.md), más cualquier excepción o nota propia del capítulo.

### 2…N. Actos

Cada acto define:

| Campo                     | Descripción                                                 |
| ------------------------- | ----------------------------------------------------------- |
| `objetivo`                | Qué aprende el usuario en este acto                         |
| `al_terminar_sabe`        | Lista concreta de habilidades                               |
| `estado_inicial`          | Snapshot determinista con el que arranca el acto            |
| `transicion_narrativa`    | Cómo justifica la historia ese estado ("al día siguiente…") |
| `misiones`                | Lista de misiones (ficha abajo)                             |
| `desafio_cierre`          | Desafío sin guía, solo con pista conceptual                 |
| `conceptos_desbloqueados` | Entradas del Manual que quedan disponibles                  |
| `duracion_estimada`       | Entre 15 y 25 minutos                                       |

### Ficha de misión

| Campo                  | Descripción                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `id`                   | `M<acto>.<n>`                                                                       |
| `titulo`               | Frase corta, en la voz de la historia                                               |
| `tipo`                 | `responder` · `reparar` · `verificar` · `intervenir` · `desafio`                    |
| `disparador`           | Mensaje, ticket o evento que plantea la necesidad                                   |
| `objetivo`             | Qué tiene que lograr el usuario, como resultado                                     |
| `conceptos_nuevos`     | Uno o dos como máximo                                                               |
| `camino_esperado`      | El recorrido típico                                                                 |
| `caminos_alternativos` | Otros caminos válidos, y los peligrosos con su feedback                             |
| `trampa`               | _(opcional)_ Camino intuitivo que falla. Debe tener explicación para quien la evita |
| `validacion`           | Condición sobre el **estado** y/o respuesta con opciones                            |
| `ayudas`               | Tres niveles: conceptual → acción/comando → solución explicada                      |
| `mapa`                 | Qué se revela o anima en la visualización                                           |
| `manual`               | Entradas del Manual que se desbloquean (el porqué)                                  |

**Campos adicionales para el tipo B (diseño de software):**

| Campo              | Descripción                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `codigo_base`      | Qué parte del proyecto se explora o modifica                                                                                    |
| `cambio_requerido` | El requerimiento nuevo que dispara la misión                                                                                    |
| `comparativa`      | Las dos implementaciones (por ejemplo, acoplada vs hexagonal) y qué se compara: archivos tocados, dependencias, tests afectados |
| `ejecucion`        | Qué se ejecuta para ver el resultado (tests, request, salida)                                                                   |

### Esquema de actos futuros

Actos fuera de la entrega actual, con los incidentes previstos.

### Notas de campo

Tips laterales que no merecen una misión.

### Acciones soportadas

- **Tipo A:** la lista exacta de comandos, flags y comportamientos implícitos que el simulador tiene que soportar para esta entrega.
- **Tipo B:** las acciones de edición y ejecución necesarias.
