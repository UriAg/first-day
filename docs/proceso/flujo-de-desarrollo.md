# Flujo de desarrollo por bloque

> Cómo se ejecuta cada bloque del [plan de desarrollo](../plan/plan-de-desarrollo.md).
> Es el equivalente, para el código, del [flujo de iteración](flujo-de-iteracion.md) de los guiones.

## Roles

- **Claude** implementa, testea y revisa de forma autónoma, y registra las decisiones técnicas.
- **Uri** prueba en los hitos y aprueba commits a `main` y publicaciones.

**Consultas a Uri:** cambios en el plan (mover algo de bloque, agregar o quitar), decisiones que cambian el producto (algo que el usuario ve distinto a lo que dice el guion), dependencias pagas o con licencias raras, y cualquier push o publicación.

## Ciclo de un bloque

```
1. Preparar → 2. Implementar → 3. Verificar → 4. Revisar → 5. Cerrar
```

1. **Preparar.** Releer el bloque del plan, las misiones del guion que habilita y el diseño técnico. Si el guion es ambiguo para implementar algo, se resuelve **en el guion primero**, con `iterar-capitulo` si el cambio es de diseño. Nunca se inventa contenido en el código.
2. **Implementar.** Con los agentes:
   - `ingeniero-simulador`: comandos, reglas de Docker, shell.
   - `implementador-escenario`: actos, misiones, apps de Lumen, Manual y tests de escenario.
   - La UI (escritorio, Mapa, Navegador) la implementa Claude directamente: depende mucho del contexto visual.
3. **Verificar.**
   - `typecheck`, `lint` y `test` en verde. No se cierra un bloque con tests en rojo ni tests salteados.
   - Tests de escenario de las misiones del bloque.
   - **Prueba real en el navegador** (preview) de lo que el bloque hace visible.
   - Si el bloque toca comportamientos de Docker: contraste con el stack de referencia (`referencia/`) o con el `verificador-tecnico`.
4. **Revisar.** Revisión del diff (`/code-review`, o una revisión propia con el mismo criterio): bugs, límites entre capas y simplificaciones que enseñen algo falso.
5. **Cerrar.**
   - Registrar en `docs/plan/bitacora.md`: bloque, qué se hizo, decisiones técnicas con su porqué, desvíos del plan y pendientes.
   - **Commit** en la rama del bloque, con un mensaje descriptivo.
   - **En los hitos:** playtest real con los 3 perfiles (registrado en `capitulos/docker/iteraciones.md`), resumen a Uri, prueba conjunta y, con su aprobación, merge a `main`.

## Ramas y commits

- Una rama por bloque: `bloque/b2-simulador-lectura`.
- Se mergea a `main` al cerrar el bloque. En los hitos, se mergea después de la aprobación de Uri.
- El repo se sube a GitHub en B7, con la aprobación de Uri, salvo que él decida subirlo antes.

## Definición de terminado (todo bloque)

- [ ] Cumple el "terminado cuando" del plan
- [ ] `typecheck`, `lint` y `test` en verde; CI en verde si ya hay remoto
- [ ] Probado en el navegador lo que es visible
- [ ] Ninguna salida o comportamiento simulado contradice a Docker real; las simplificaciones están anotadas
- [ ] Bitácora actualizada
- [ ] Sin datos reales (nombres, servidores, empresas)
