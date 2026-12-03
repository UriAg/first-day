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

## Cursos y empresas

La web va a enseñar muchas tecnologías, arquitecturas y prácticas, y no todas entran en la historia de una sola empresa. Por eso el contenido se organiza en tres piezas:

- **Curso** (en el repo, _capítulo_): un primer día de trabajo que se juega solo. Tiene su historia, sus misiones y su estado inicial, y no depende de haber hecho otro curso.
- **Empresa:** una empresa ficticia que se reutiliza entre cursos. Tiene su negocio, su stack, sus personajes, su Wiki, sus sitios internos y la notebook que le da al usuario. **Lumen**, una tienda online, es la primera.
- **Simulador:** la herramienta simulada (shell, Docker…). No pertenece a ninguna empresa: el mismo simulador sirve en cualquiera.

Cada curso declara en qué empresa pasa, qué rol tiene el usuario y en qué momento de la historia de esa empresa ocurre:

- **Si la tecnología encaja en una empresa existente,** el curso sigue ahí. La continuidad es un guiño para quien hizo otro curso, nunca un requisito.
- **Si no encaja,** se crea una empresa nueva, con el negocio en el que ese problema es creíble. Una empresa no se deforma para que entre una tecnología.
- **El rol puede cambiar** de un curso a otro: backend, operaciones, datos…

Cursos actuales y candidatos:

| Curso                                            | Empresa   | Momento                                                                                                                 |
| ------------------------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Docker**                                       | Lumen     | Primer día, operando el servidor de producción                                                                          |
| **Kubernetes** _(candidato)_                     | Lumen     | Lumen creció y un servidor ya no alcanza                                                                                |
| **Arquitectura hexagonal / SOLID** _(candidato)_ | A definir | Un backend que se volvió difícil de cambiar. Puede pasar en Lumen o en una empresa nueva: se decide al diseñar el curso |

**Dónde se elige:** al entrar a la web se ve el **catálogo de Primer Día**, fuera de la historia: cursos agrupados por tema, cada uno con su empresa y su rol. Al elegir uno se prende la notebook de esa empresa. "Cerrar sesión" vuelve al catálogo.

Decidido por Uri el 2026-12-03.

## Nombre e idioma

- **La web se llama Primer Día.** Cada curso es tu primer día en una empresa.
- **Las empresas son ficticias** y tienen nombre propio, para no confundirlas con la web. Lumen es la primera.
- Todo el contenido está en **español con voseo rioplatense**.

Decidido por Uri el 2026-12-03.

## Alcance actual

- **MVP:** el capítulo Docker, Actos 1 a 3.
- **Sin backend:** todo corre en el navegador y el progreso se guarda en `localStorage`. El sitio se publica como estático.
- **Fuera de alcance por ahora:** cuentas de usuario, contribuciones externas (`CONTRIBUTING.md`) e internacionalización.
