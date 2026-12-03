# Estructura del proyecto

> Esta es la estructura de alto nivel. El detalle técnico (modelo de datos, contratos entre capas) está en el [diseño técnico](diseno-tecnico.md).

## Repositorio

```
/
├── CLAUDE.md                     Instrucciones para Claude Code en este repo
├── README.md
├── .claude/
│   ├── agents/                   Agentes especializados (ver "Agentes")
│   └── skills/
│       └── iterar-capitulo/      Orquesta el flujo de diseño de un capítulo
├── docs/
│   ├── vision.md                 Qué es el proyecto y por qué
│   ├── proceso/
│   │   └── flujo-de-iteracion.md Ciclo, rúbrica, playtest y log
│   ├── contenido/
│   │   ├── principios-didacticos.md
│   │   └── plantilla-capitulo.md Estructura obligatoria de un capítulo
│   └── arquitectura/
│       └── estructura-del-proyecto.md   (este archivo)
├── capitulos/                    Diseño de cada capítulo (documentos, no código)
│   └── docker/
│       ├── investigacion.md
│       ├── guion.md
│       ├── iteraciones.md
│       └── privado/              Contexto personal, fuera de git (.gitignore)
└── src/                          La aplicación (se crea en el paso 4)
    ├── catalogo/                 Catálogo de cursos de Primer Día (UI, fuera de la historia)
    ├── empresas/                 Empresas ficticias reutilizables: Lumen, …
    ├── escritorio/               El "SO" simulado (UI): escritorio, ventanas, apps
    ├── motor/                    Motor genérico de misiones
    ├── simuladores/
    │   └── docker/               Modelo de estado y comandos de Docker
    ├── visualizaciones/          Mapa y diagramas
    └── capitulos/
        └── docker/               El guion traducido a datos para el motor
```

**Separación clave:** `capitulos/` contiene **el diseño** (lo que se discute y se itera) y `src/capitulos/` contiene **el contenido ejecutable** (lo que corre). El guion es la fuente de verdad, y los datos se derivan de él.

## Capas de la aplicación

```
 ┌───────────────────────────────────────────────┐
 │ escritorio   Escritorio Linux: ventanas,      │  React (UI)
 │              Terminal, Charla, Navegador, …   │
 └──────────────┬────────────────────────────────┘
                │ eventos / estado
 ┌──────────────▼──────────────┐  ┌──────────────┐
 │ motor                        │◄─┤ capitulos    │  datos (TS)
 │ actos, misiones, validación, │  │ (contenido)  │
 │ pistas, progreso             │  └──────────────┘
 └──────────────┬──────────────┘
                │ consulta el estado
 ┌──────────────▼──────────────┐
 │ simuladores/<herramienta>    │  TS puro, sin UI
 │ estado + comandos + salidas  │
 └─────────────────────────────┘
```

Reglas de dependencia:

- **`simuladores/`** es TypeScript puro: no conoce la UI ni el motor. Recibe un comando y un estado, y devuelve un estado nuevo y una salida. Se puede testear completo sin navegador.
- **`motor/`** no sabe qué es Docker. Evalúa condiciones sobre el estado de un simulador, gestiona misiones, pistas y progreso.
- **`empresas/`** son datos de cada empresa ficticia (nombre, notebook, personajes, sitios). No conocen los capítulos, el motor, los simuladores ni la UI, para poder reutilizarse en varios cursos.
- **`capitulos/`** son datos: actos, misiones, mensajes, validaciones y estados iniciales. Agregar un capítulo no debería requerir tocar el motor.
- **`escritorio/`** y **`visualizaciones/`** solo presentan y envían acciones.

## Stack (confirmado; detalle en el [diseño técnico](diseno-tecnico.md))

| Necesidad                 | Elección                  | Por qué                                                           |
| ------------------------- | ------------------------- | ----------------------------------------------------------------- |
| UI                        | React + TypeScript + Vite | Ecosistema maduro y tipado para un dominio complejo               |
| Terminal                  | xterm.js                  | Es el estándar (lo usa VS Code)                                   |
| Mapa                      | React Flow o SVG propio   | Diagramas interactivos y animables                                |
| Editor de código (tipo B) | Monaco                    | Mismo editor que VS Code                                          |
| Tests                     | Vitest                    | Rápido, nativo de Vite; el simulador y el motor se testean sin UI |
| Progreso                  | `localStorage`            | No requiere backend                                               |
| Hosting                   | Vercel o Netlify          | Sitio estático, deploy en cada push                               |

## Agentes

Viven en `.claude/agents/` y siguen el [flujo de iteración](../proceso/flujo-de-iteracion.md):

| Agente                  | Rol                                                                                                   | Escribe                             |
| ----------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------- |
| `investigador-tematico` | Investiga qué se usa de verdad en el día a día de una tecnología o concepto                           | `capitulos/<slug>/investigacion.md` |
| `guionista`             | Diseña y ajusta el guion siguiendo la plantilla y los principios                                      | `capitulos/<slug>/guion.md`         |
| `revisor-didactico`     | Aplica la rúbrica (didáctica, narrativa, jugabilidad, alcance) y el playtest con tres perfiles        | Solo devuelve hallazgos             |
| `verificador-tecnico`   | Verifica realismo y factibilidad: comandos, salidas y comportamientos contra la documentación oficial | Solo devuelve hallazgos             |

| `ingeniero-simulador` | Implementa comandos y reglas de Docker, el shell y el filesystem virtual, con fidelidad y tests | `src/simuladores/` |
| `implementador-escenario` | Traduce el guion a contenido ejecutable y escribe los tests de escenario | `src/capitulos/<slug>/` |

Dos skills los coordinan:

- **`iterar-capitulo`** (diseño): investigación → guion → revisión y verificación en paralelo → ajuste → log → resumen para Uri.
- **`implementar-bloque`** (código): preparar → implementar → verificar → revisar → bitácora → commit. Ver el [flujo de desarrollo](../proceso/flujo-de-desarrollo.md).

El detalle técnico está en el [diseño técnico](diseno-tecnico.md) y el orden de trabajo, en el [plan de desarrollo](../plan/plan-de-desarrollo.md).
