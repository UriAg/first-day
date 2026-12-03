# Docker en el día a día — Investigación para el Capítulo 1

> Objetivo: definir **qué usa realmente un dev con Docker en producción y en su día a día**, qué conceptos necesita entender y qué problemas típicos enfrenta. Es la base para escribir el guion del capítulo. La experiencia personal de Uri se usa después, como refuerzo y contraste.

---

## 1. Fuentes y nivel de confianza

| Tipo      | Fuentes                                                                                                                                                                               | Para qué sirvió                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Oficial   | Docker Docs: _Get Started workshop_, _Building best practices_, guías de Compose                                                                                                      | Secuencia didáctica canónica y buenas prácticas                                           |
| Libros    | _Docker Deep Dive_ (Poulton), _Docker: Up & Running_ 3ª ed. (Kane & Matthias, 2023), _Docker in Action_ 2ª ed. (Nickoloff & Kuenzli), _Learn Docker in a Month of Lunches_ (Stoneman) | Estructura de temas y progresión. Se pudieron ver índices parciales, no el texto completo |
| Seguridad | OWASP Docker Security Cheat Sheet, CIS / Aqua                                                                                                                                         | Qué prácticas de seguridad entran en el día a día                                         |
| Uso real  | Encuesta Stack Overflow 2025, artículos de troubleshooting y post-mortems, foros de Docker                                                                                            | Problemas frecuentes y comandos más usados                                                |

**Contexto de adopción:** en la encuesta de Stack Overflow 2025, Docker llegó a ~71% de uso (≈74% entre profesionales), el mayor salto interanual de cualquier tecnología relevada. Saber Docker ya es una expectativa básica, no un plus.

**Advertencia:** varias fuentes de "uso real" son blogs. Lo que aparece abajo como consenso es lo que se repite entre fuentes oficiales, libros y práctica; lo dudoso está marcado.

---

## 2. La progresión en la que coinciden todas las fuentes

El workshop oficial y los libros siguen prácticamente el mismo orden:

1. Qué es un contenedor y qué es una imagen
2. Correr contenedores (`run`, puertos, ciclo de vida)
3. Construir imágenes propias (Dockerfile)
4. Actualizar la app (rebuild + reemplazar el contenedor)
5. Compartir imágenes (registry, tags)
6. Persistir datos (volúmenes)
7. Bind mounts (desarrollo)
8. Apps multi-contenedor (redes)
9. Docker Compose
10. Buenas prácticas de imágenes (capas, cache, multi-stage, seguridad)
11. _(Después)_ Orquestación: Swarm / Kubernetes

**Detalle didáctico a copiar:** el workshop oficial introduce cada tema **desde un problema**. Por ejemplo, "Persist the DB" arranca con _"la lista de tareas está vacía cada vez que levantás el contenedor"_. Es exactamente el enfoque "primero la necesidad, después el comando" que queremos.

**Diferencia con nuestro enfoque:** las fuentes enseñan desde el lado de quien _construye_ (Dockerfile primero). En un trabajo real, lo primero que hace un dev nuevo suele ser **operar algo que ya existe**: mirar qué corre, leer logs, diagnosticar. Por eso nuestra historia puede invertir el orden: **operar → diagnosticar → construir/desplegar**.

---

## 3. Mapa de uso por niveles

### Nivel 1 — Núcleo diario (imprescindible)

| Necesidad                  | Comandos                                             | Conceptos                                                               |
| -------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| Ver qué está corriendo     | `docker ps`, `docker ps -a`                          | Estados de un contenedor (running, exited, restarting)                  |
| Leer logs                  | `docker logs`, `-f`, `--tail`, `--since`             | stdout/stderr como logs del contenedor                                  |
| Entrar a un contenedor     | `docker exec -it <c> sh`                             | El contenedor es un proceso aislado con su propio filesystem            |
| Inspeccionar configuración | `docker inspect` (con `--format`)                    | Env vars, puertos, mounts, restart policy y estado viven en la metadata |
| Correr un contenedor       | `docker run -d --name -p -e -v --restart`            | Puertos `host:contenedor`, variables de entorno                         |
| Ciclo de vida              | `start`, `stop`, `restart`, `rm`                     | Un contenedor **no se edita**: se recrea con otra configuración         |
| Imágenes                   | `docker images`, `pull`, `rmi`                       | Imagen vs contenedor, tags                                              |
| Compose                    | `docker compose up -d`, `down`, `ps`, `logs`, `exec` | El sistema completo declarado en un archivo                             |

### Nivel 2 — Frecuente (semanal o en cada deploy)

| Necesidad            | Comandos                                                                                       | Conceptos                                               |
| -------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Construir imágenes   | `docker build -t app:1.4.2 .`                                                                  | Dockerfile, capas, cache de build                       |
| Versionar y publicar | `docker tag`, `push`, `login`                                                                  | Registry, tags inmutables vs `latest`                   |
| Persistir datos      | `docker volume ls/create/inspect`, `-v`                                                        | Volumen vs bind mount vs capa escribible del contenedor |
| Conectar servicios   | `docker network ls/create/inspect`, `--network`                                                | Red definida por el usuario, DNS por nombre de servicio |
| Recursos             | `docker stats`, `--memory`, `--cpus`                                                           | Límites de recursos, OOM                                |
| Limpieza             | `docker system df`, `image prune`, `system prune`                                              | Imágenes huérfanas (dangling), volúmenes sin uso, logs  |
| Copiar archivos      | `docker cp`                                                                                    | Funciona aunque el contenedor esté detenido             |
| Compose avanzado     | `healthcheck`, `depends_on: condition: service_healthy`, `restart: unless-stopped`, `env_file` | Orden de arranque vs "estar listo"                      |

### Nivel 3 — Ocasional / intermedio

- Builds multi-stage y `.dockerignore` (imágenes chicas y builds rápidos)
- Rotación de logs (`json-file` con `max-size` y `max-file`)
- `docker events` (quién mató a un contenedor y cuándo)
- Usuario no-root (`USER`), no meter secretos en la imagen, no exponer `docker.sock`
- Fijar versiones de las imágenes base y despliegue por digest
- Arquitecturas distintas (`--platform`, amd64 vs arm64: "en mi Mac anda")

### Fuera de alcance del Capítulo 1

Swarm, Kubernetes (capítulo propio), internals profundos (namespaces y cgroups en detalle, overlay networking), Docker rootless, firma de imágenes, BuildKit avanzado, drivers de almacenamiento.

---

## 4. Modelo mental: lo que hay que _entender_, no solo tipear

Estos conceptos son la verdadera meta didáctica; los comandos son el vehículo. Cada uno debería tener una **visualización** en el simulador.

1. **Imagen vs contenedor:** la imagen es la plantilla (de solo lectura), el contenedor es una instancia en ejecución. Una imagen, muchos contenedores.
2. **Capas y cache:** cada instrucción del Dockerfile es una capa. Si una cambia, se invalidan las siguientes, así que el orden importa.
3. **Ciclo de vida y códigos de salida:** `0` terminó bien; `1` error de la app; `137` muerto por SIGKILL (OOM o kill); `143` SIGTERM.
4. **Los contenedores son descartables:** la configuración no se cambia "en caliente"; se recrea el contenedor. Lo que importa persistir va afuera, en volúmenes.
5. **Puertos `host:contenedor`:** publicar un puerto solo hace falta para acceder _desde el host_, no entre contenedores.
6. **`localhost` dentro de un contenedor es el propio contenedor.** Es la confusión más repetida en foros.
7. **Redes definidas por el usuario y DNS:** en una red propia, los contenedores se encuentran por nombre. En la red `bridge` por defecto **no hay DNS**.
8. **Tres tipos de almacenamiento:** capa escribible (se pierde al borrar el contenedor), volumen (lo gestiona Docker) y bind mount (una carpeta del host).
9. **Un tag es un puntero, no una versión:** `latest` se mueve y rompe los rollbacks. Usar versión semántica o el SHA del commit.
10. **Proceso principal y señales:** el contenedor vive mientras vive su proceso principal. Con `CMD` en forma shell, la app puede no recibir SIGTERM.

---

## 5. Problemas típicos de producción (materia prima para los incidentes)

| #   | Síntoma que ve el dev                                     | Causa real                                                      | Cómo se diagnostica                           | Concepto que enseña                                      |
| --- | --------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------- | -------------------------------------------------------- |
| 1   | "Un endpoint devuelve 500"                                | Error de la app                                                 | `logs --tail`, `logs -f`                      | Los logs son stdout del contenedor                       |
| 2   | La app no arranca: "missing env var"                      | Variable de entorno faltante o mal escrita                      | `logs`, `inspect`                             | Recrear con `-e` / `env_file`; el contenedor no se edita |
| 3   | El contenedor se reinicia en loop                         | Crash al arrancar + restart policy                              | `ps` (Restarting), `logs`, `inspect`          | Restart policies, códigos de salida                      |
| 4   | Se muere sin errores en el log, exit 137                  | Falta de memoria (OOMKilled)                                    | `inspect` → `OOMKilled: true`, `stats`        | Límites de memoria                                       |
| 5   | "port is already allocated"                               | Otro contenedor o proceso usa el puerto del host                | `ps`, revisar puertos publicados              | Puertos `host:contenedor`                                |
| 6   | La app no conecta a la DB ("ECONNREFUSED localhost:5432") | Usar `localhost` o la red por defecto                           | `exec` + `getent hosts db`, `network inspect` | Redes de usuario, DNS por nombre                         |
| 7   | Se perdieron los datos después de recrear la DB           | Datos en la capa escribible, sin volumen                        | `inspect` (mounts), `volume ls`               | Volúmenes                                                |
| 8   | Deploy roto y el rollback "no vuelve atrás"               | Se desplegó `latest`, que ya apunta a la imagen rota            | `images`, historial de tags                   | Tags inmutables                                          |
| 9   | Disco del servidor lleno                                  | Imágenes viejas, logs sin rotar, volúmenes huérfanos            | `system df`, `df -h`                          | Limpieza, rotación de logs                               |
| 10  | La API arranca antes que la DB y falla                    | `depends_on` sin healthcheck                                    | `compose ps`, `logs`                          | Healthchecks; "arrancado" ≠ "listo"                      |
| 11  | "En mi máquina anda" pero en el servidor no               | Arquitectura distinta (arm vs amd64) o versiones base sin fijar | `inspect` (Architecture), `--platform`        | Reproducibilidad                                         |
| 12  | El build tarda 10 minutos por cada cambio                 | Mal orden de capas en el Dockerfile                             | Salida de `build` (CACHED vs no)              | Cache de capas                                           |
| 13  | Una credencial quedó dentro de la imagen                  | `ENV`/`COPY` de secretos en el Dockerfile                       | `history`, `inspect`                          | Secretos fuera de la imagen                              |

Los incidentes 1 a 10 son los más repetidos entre las fuentes. Los 11 a 13 son más intermedios: candidatos para el final del capítulo o para un capítulo 2.

---

## 6. Implicancias para el simulador

### Entidades que tiene que modelar el motor (MVP)

- **Imágenes:** nombre, tag, digest, capas, tamaño, arquitectura
- **Contenedores:** id, nombre, imagen, estado, código de salida, puertos, env, mounts, red, restart policy, límite de memoria, logs (generados por la "app" simulada)
- **Volúmenes**, **redes** (con DNS en las redes de usuario), **registry** simulado
- **Host:** puertos ocupados, disco usado
- **Apps simuladas** que _reaccionan_ al estado: la API falla si no encuentra la DB, la DB pierde datos sin volumen, el navegador del SO simulado muestra la web si el puerto está publicado

> Clave: los incidentes no se "guionan" como texto, **emergen del estado**. Si el usuario no monta un volumen, los datos se pierden de verdad en la simulación.

### Comandos mínimos para el MVP

`ps`, `logs`, `exec` (con un shell acotado), `inspect`, `run` (flags principales), `start`/`stop`/`restart`/`rm`, `images`, `pull`, `build` (con Dockerfile simulado), `tag`, `volume`, `network`, `stats`, `system df`/`prune`, `compose up/down/ps/logs`.

### Columna vertebral posible de la historia (borrador, NO es el guion)

| Acto                    | Situación                                                           | Problemas que entran                      |
| ----------------------- | ------------------------------------------------------------------- | ----------------------------------------- |
| Prólogo                 | Primer día en una empresa ficticia (por ejemplo, una tienda online) | —                                         |
| 1. Reconocimiento       | "Averiguá qué está corriendo en el servidor"                        | `ps`, `images`, `inspect`, `logs`, `exec` |
| 2. Primer incidente     | "Un usuario reporta un error en `/checkout`"                        | 1, 2, 3                                   |
| 3. El servidor se queja | Caídas raras y deploy bloqueado                                     | 4, 5                                      |
| 4. Nueva versión        | Construir y desplegar la v2; algo sale mal y hay que volver atrás   | Build, tags, 8, 12                        |
| 5. Los datos            | La DB "olvidó" los pedidos                                          | 7                                         |
| 6. Ordenar la casa      | Pasar todo a Compose con redes y healthchecks                       | 6, 10                                     |
| 7. Mantenimiento        | Disco lleno                                                         | 9                                         |
| Playground              | El entorno queda libre y acotado                                    | —                                         |

Es probable que sea demasiado para un MVP. Una opción es hacer los actos 1 a 3 como primera entrega jugable y sumar el resto por bloques.

---

## 7. Preguntas para contrastar con el documento de Uri

1. ¿Qué de tu día a día **no aparece** acá? Eso es lo más valioso: lo que los libros no cuentan.
2. ¿Qué incidentes de la tabla viviste de verdad? Los que te pasaron suelen ser los mejores para el guion porque sabés cómo se _sienten_.
3. ¿Usás Compose en producción, o algo distinto (ECS, un PaaS, scripts)? Define qué tan central es Compose en el capítulo.
4. ¿Hay algo de la tabla que nunca usaste? Puede indicar que es menos "diario" de lo que dicen los blogs.

---

## Fuentes

- [Docker Docs — Get Started workshop](https://docs.docker.com/get-started/workshop/)
- [Docker Docs — Persist the DB](https://docs.docker.com/get-started/workshop/05_persisting_data.md)
- [Docker Docs — Bind mounts](https://docs.docker.com/get-started/workshop/06_bind_mounts/)
- [Docker Docs — Using Compose](https://docs.docker.com/get-started/workshop/08_using_compose/)
- [Docker Docs — Image-building best practices](https://docs.docker.com/get-started/workshop/09_image_best/)
- [Docker Docs — Building best practices](https://docs.docker.com/build/building/best-practices.md)
- [Docker Deep Dive (Leanpub)](https://leanpub.com/dockerdeepdive)
- [Docker: Up & Running, 3rd ed. (O'Reilly)](https://oreilly.com/library/view/docker-up/9781098131814)
- [Docker in Action, 2nd ed. (Manning)](https://livebook.manning.com/book/docker-in-action-second-edition/table-of-contents)
- [Learn Docker in a Month of Lunches (Manning)](https://manning.com/books/learn-docker-in-a-month-of-lunches)
- [OWASP Docker Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html)
- [Aqua — Docker security best practices](https://www.aquasec.com/blog/docker-security-best-practices/)
- [Docker blog — 2025 State of Application Development](https://www.docker.com/blog/2025-docker-state-of-app-dev/)
- [Byteiota — Docker 71% adoption (SO Survey 2025)](https://byteiota.com/docker-hits-71-adoption-largest-tech-surge-in-2025-survey/)
- [Atatus — Fix Docker container issues](https://app.atatus.com/guides/fix-docker-container-issues)
- [DEV — Container troubleshooting playbook: OOMs, CPU, IO](https://dev.to/sajjasudhakararao/the-container-troubleshooting-playbook-ooms-cpu-and-io-19g4)
- [SadServers — Docker troubleshooting labs](https://sadservers.com/labs/docker/troubleshooting)
- [DEV — Docker networking: how containers find each other](https://dev.to/yasasbanuka/docker-networking-how-containers-actually-find-each-other-1im5)
- [OneUptime — Compose services not finding each other](https://oneuptime.com/blog/post/2026-02-08-how-to-fix-docker-compose-services-not-finding-each-other-by-name/view)
- [DEV — Docker Compose for production (lessons)](https://dev.to/polliog/docker-compose-for-production-lessons-from-deploying-a-log-management-platform-37eo)
- [Microsoft Learn — Tagging and versioning container images](https://learn.microsoft.com/en-us/azure/container-registry/container-registry-image-tag-version)
- [Codefresh — Docker tagging strategies for production](https://codefresh.io/blog/docker-tagging-strategies-deploying-production)
