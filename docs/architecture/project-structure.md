# Estructura del proyecto

> Esta es la estructura de alto nivel. El detalle técnico (modelo de datos, contratos entre capas) está en el [diseño técnico](technical-design.md).

## Repositorio

```
/
├── CLAUDE.md                     Instrucciones para Claude Code en este repo
├── README.md
├── .claude/
│   ├── agents/                   Agentes especializados (ver "Agentes")
│   └── skills/
│       ├── iterate-chapter/      Orquesta el diseño de un capítulo
│       └── implement-block/      Orquesta la implementación de un bloque del plan
├── docs/
│   ├── vision.md                 Qué es el proyecto y por qué
│   ├── process/                  Flujos de iteración (diseño) y de desarrollo (código)
│   ├── content/                  Principios didácticos y plantilla de capítulo
│   ├── architecture/             Estructura, diseño técnico y simplificaciones
│   └── plan/                     Plan de desarrollo y bitácora (log.md)
├── chapters/                     Diseño de cada capítulo (documentos, no código)
│   └── docker/
│       ├── research.md
│       ├── script.md             El guion: fuente de verdad del contenido
│       ├── lumen-wiki.md
│       ├── iterations.md
│       └── private/              Contexto personal, fuera de git (.gitignore)
└── src/                          La aplicación
    ├── catalog/                  Catálogo de cursos de Primer Día (UI, fuera de la historia)
    ├── companies/                Empresas ficticias reutilizables: Lumen, …
    ├── desktop/                  El "SO" simulado (UI): escritorio, ventanas, apps
    ├── engine/                   Motor genérico de misiones
    ├── simulators/
    │   ├── shell/                Shell genérico: tokenizer, filesystem virtual y builtins
    │   └── docker/               Modelo de estado y comandos de Docker
    ├── visualizations/           Mapa y diagramas
    └── chapters/
        ├── catalog.ts            Catálogo de cursos
        └── docker/               El guion traducido a datos para el motor
```

**Separación clave:** `chapters/` contiene **el diseño** (lo que se discute y se itera) y `src/chapters/` contiene **el contenido ejecutable** (lo que corre). El guion es la fuente de verdad, y los datos se derivan de él.

## Capas de la aplicación

```
 ┌───────────────────────────────────────────────┐
 │ desktop      Escritorio Linux: ventanas,      │  React (UI)
 │              Terminal, Charla, Navegador, …   │
 └──────────────┬────────────────────────────────┘
                │ eventos / estado
 ┌──────────────▼──────────────┐  ┌──────────────┐
 │ engine                       │◄─┤ chapters     │  datos (TS)
 │ actos, misiones, validación, │  │ (contenido)  │
 │ pistas, progreso             │  └──────────────┘
 └──────────────┬──────────────┘
                │ consulta el estado
 ┌──────────────▼──────────────┐
 │ simulators/<tool>            │  TS puro, sin UI
 │ estado + comandos + salidas  │
 └─────────────────────────────┘
```

Reglas de dependencia:

- **`simulators/`** es TypeScript puro: no conoce la UI ni el motor. Recibe un comando y un estado, y devuelve un estado nuevo y una salida. Se puede testear completo sin navegador.
- **`engine/`** no sabe qué es Docker. Evalúa condiciones sobre el estado de un simulador, gestiona misiones, pistas y progreso.
- **`companies/`** son datos de cada empresa ficticia (nombre, notebook, personajes, sitios). No conocen los capítulos, el motor, los simuladores ni la UI, para poder reutilizarse en varios cursos.
- **`chapters/`** son datos: actos, misiones, mensajes, validaciones y estados iniciales. Agregar un capítulo no debería requerir tocar el motor.
- **`desktop/`** y **`visualizations/`** solo presentan y envían acciones.

## Stack (confirmado; detalle en el [diseño técnico](technical-design.md))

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

Viven en `.claude/agents/` y siguen el [flujo de iteración](../process/iteration-workflow.md):

| Agente               | Rol                                                                                                   | Escribe                       |
| -------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------- |
| `topic-researcher`   | Investiga qué se usa de verdad en el día a día de una tecnología o concepto                           | `chapters/<slug>/research.md` |
| `scriptwriter`       | Diseña y ajusta el guion siguiendo la plantilla y los principios                                      | `chapters/<slug>/script.md`   |
| `teaching-reviewer`  | Aplica la rúbrica (didáctica, narrativa, jugabilidad, alcance) y el playtest con tres perfiles        | Solo devuelve hallazgos       |
| `technical-verifier` | Verifica realismo y factibilidad: comandos, salidas y comportamientos contra la documentación oficial | Solo devuelve hallazgos       |

| `simulator-engineer` | Implementa comandos y reglas de Docker, el shell y el filesystem virtual, con fidelidad y tests | `src/simulators/` |
| `scenario-implementer` | Traduce el guion a contenido ejecutable y escribe los tests de escenario | `src/chapters/<slug>/` |

Dos skills los coordinan:

- **`iterate-chapter`** (diseño): investigación → guion → revisión y verificación en paralelo → ajuste → log → resumen para Uri.
- **`implement-block`** (código): preparar → implementar → verificar → revisar → bitácora → commit. Ver el [flujo de desarrollo](../process/development-workflow.md).

El detalle técnico está en el [diseño técnico](technical-design.md) y el orden de trabajo, en el [plan de desarrollo](../plan/development-plan.md).
