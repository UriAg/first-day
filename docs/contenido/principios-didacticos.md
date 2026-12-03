# Principios didácticos

> Las reglas que cumple **todo** capítulo. La rúbrica del [flujo de iteración](../proceso/flujo-de-iteracion.md) las verifica.

## Cómo se enseña

1. **Primero la necesidad, después la herramienta.** Nunca "aprendé `docker logs`". La misión plantea un problema y el comando, patrón o técnica aparece como la solución.
2. **Uno o dos conceptos nuevos por misión.** Las misiones siguientes los reutilizan.
3. **Ningún concepto se usa antes de presentarlo,** ni en un objetivo ni en una pista.
4. **Siempre el porqué.** Cada concepto tiene su entrada en el Manual que explica qué pasa por debajo, no solo qué hace.
5. **Todo concepto se ve.** Cada concepto importante tiene su representación en el Mapa (tipo A) o en el diagrama de arquitectura (tipo B).
6. **Repaso activo.** Cada acto cierra con un desafío sin guía que obliga a recordar lo aprendido.

## Cómo se juega

7. **Se valida el resultado, no el camino.** Las validaciones son condiciones sobre el estado (o respuestas del usuario), nunca sobre el texto exacto de un comando. Se aceptan los caminos alternativos válidos.
8. **Las trampas no se fuerzan.** Una trampa didáctica es un camino intuitivo que falla. Si el usuario cae, aprende del error; si lo evita, igual recibe la explicación de por qué el otro camino falla.
9. **Los caminos peligrosos tienen feedback narrativo.** Un personaje advierte antes de una acción destructiva, como lo haría un compañero de equipo.
10. **Sin callejones sin salida.** La ayuda es escalonada (pista conceptual → pista de comando → solución explicada) y siempre se puede reiniciar el acto.
11. **Variedad.** Se combinan misiones de responder, reparar, verificar e intervenir. No todo es un cuestionario.
12. **Respuestas con opciones.** Cuando el usuario tiene que responder, elige entre opciones. Los distractores se eligen para enseñar: son los errores comunes.

## Cómo se cuenta

13. **Historia lineal y motivada.** Cada misión nace de algo de la historia (un ticket, un pedido, un evento), no de "ahora vamos a ver X".
14. **Los incidentes surgen del estado.** Lo que pasa es consecuencia de lo que hay y de lo que hizo el usuario, no un texto fijo (tipo A). En el tipo B, el código se ejecuta de verdad.
15. **Personajes con voz consistente.** El mentor puede equivocarse, pero no engaña.
16. **Todo es ficticio.** No hay empresas, personas ni datos reales. La experiencia real inspira los incidentes, pero no se transcribe.
17. **Termina en un playground** acotado para explorar libremente.
18. **Hay documentación interna, como en un trabajo real.** Cada capítulo tiene una Wiki de onboarding: corta, en la voz de la empresa, separada del Manual didáctico. Enseña también a usar la documentación con criterio, porque orienta, pero el sistema es la fuente de verdad.

## Qué se enseña

19. **Lo que se usa de verdad.** El contenido sale de una investigación de uso real en el día a día, no de un índice de documentación.
20. **Honestidad técnica.** Comandos, salidas, errores y comportamientos coinciden con la herramienta real. Si el simulador simplifica algo, el Manual lo aclara.
