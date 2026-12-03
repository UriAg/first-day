# Visión del proyecto

## El problema

Estudiar una tecnología o una forma de diseñar software es difícil cuando no se puede aplicar en una situación real. La teoría se lee, pero no se aprende hasta que pasa alguna de estas dos cosas:

1. **Se usa en producción.** Sin trabajo no se puede; y con trabajo, si el sistema no lo necesita, tampoco.
2. **Se ve cómo lo usó otra persona** en un sistema real, para poder replicarlo.

## La propuesta

Una web con **escenarios de producción simulados**, donde se aprende una tecnología o un concepto **usándolo para resolver situaciones reales**, con una explicación guiada del porqué y una visualización de lo que pasa por dentro.

Es como un simulador de vuelo para devs: el error no rompe nada real, pero se siente real.

## Principios de producto

1. **Didáctico primero.** Si hay que elegir entre algo vistoso y algo que enseñe mejor, gana lo segundo. Que sirva como portfolio es una consecuencia, no el objetivo.
2. **Contexto real, no ejercicios sueltos.** Cada capítulo es una historia lineal en una empresa, con objetivos que van de la mano y terminan en un playground libre.
3. **Gráfico.** Todo concepto importante se ve: qué cambió, qué se conecta con qué, qué se rompió.
4. **El porqué siempre.** No alcanza con saber qué comando usar; hay que entender qué pasa por debajo.
5. **Honesto técnicamente.** La simulación puede simplificar, pero nunca enseñar algo falso.

Los principios aplicados al diseño de cada capítulo están en [contenido/principios-didacticos.md](contenido/principios-didacticos.md).

## Tipos de capítulo

| Tipo                      | Ejemplos                                | Entorno                                                  | Lo gráfico                                                               |
| ------------------------- | --------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------ |
| **A. Herramientas**       | Docker, Kubernetes, Git, Linux          | SO simulado con terminal, navegador y chat               | Mapa vivo del sistema que cambia con cada comando                        |
| **B. Diseño de software** | SOLID, arquitectura hexagonal, patrones | Explorador de código, editor y ejecución en el navegador | Mapa de la arquitectura, impacto de un cambio y comparativas lado a lado |

La mecánica central del tipo B es el **"cambio de requerimiento"**: el mismo sistema está implementado de dos formas, llega un requerimiento nuevo y se ve qué hay que tocar en cada una.

## Universo compartido: Lumen

Todos los capítulos ocurren en **Lumen**, una tienda online ficticia que crece con el tiempo:

- **Docker:** primer día en Lumen, operando el servidor de producción.
- **Kubernetes** _(candidato)_: Lumen creció y un servidor ya no alcanza.
- **Arquitectura hexagonal / SOLID** _(candidato)_: el backend de Lumen se volvió difícil de cambiar.

Así hay continuidad: el usuario reconoce el sistema y los personajes, y cada capítulo se apoya en el anterior sin depender de él. Cada capítulo tiene que poder jugarse solo.

## Nombre e idioma

- **La web se llama Primer Día.** Cada capítulo arranca con tu primer día en la empresa.
- **Lumen es solo la empresa ficticia** de la historia. Tiene otro nombre para no confundirla con la web.
- Todo el contenido está en **español con voseo rioplatense**.

Decidido por Uri el 2026-12-03.

## Alcance actual

- **MVP:** el capítulo Docker, Actos 1 a 3.
- **Sin backend:** todo corre en el navegador y el progreso se guarda en `localStorage`. El sitio se publica como estático.
- **Fuera de alcance por ahora:** cuentas de usuario, contribuciones externas (`CONTRIBUTING.md`) e internacionalización.
