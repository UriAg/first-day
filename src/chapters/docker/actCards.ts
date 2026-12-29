/**
 * What the catalog shows of each act (script, "Act previews"). It is apart from the acts so the
 * catalog can show it without loading the course: nothing here may import the acts, the worlds
 * or the simulator.
 */
import type { ActChoice } from '../../engine';

export const ACT_CARDS = {
  act1: {
    title: 'Acto 1 — Reconocimiento',
    preview: {
      summary:
        'Tu primer día en Lumen. Entrás al servidor de producción y, sin tocar nada, armás el mapa de lo que corre: qué contenedores hay, de qué imagen sale cada uno y cómo se cuidan solos.',
      topics: [
        'Qué es un contenedor y cómo leer su estado',
        'Imagen y contenedor: no son lo mismo',
        'Healthchecks y políticas de reinicio',
        'Compose: servicios y contenedores',
      ],
      uses: ['ssh', 'docker ps', 'docker logs', 'docker inspect', 'docker exec', 'docker images'],
    },
  },
  act2: {
    title: 'Acto 2 — Error en el checkout',
    preview: {
      summary:
        'Los clientes no pueden pagar. Reproducís el error, seguís la pista en los logs y hacés que el checkout vuelva a andar.',
      topics: [
        'Buscar en los logs',
        'De dónde saca un contenedor sus variables',
        'Aplicar un cambio de configuración',
        'Verificar de punta a punta',
      ],
      uses: [
        'docker logs --since',
        'docker exec … env',
        'docker compose config',
        'docker compose up -d',
      ],
    },
    assumes:
      'Este acto asume que ya sabés usar `docker ps`, `logs`, `exec` e `inspect`, y que el proyecto de Lumen está en `/srv/lumen`.',
  },
  act3: {
    title: 'Acto 3 — Una noche movida',
    preview: {
      summary:
        'Los mails no salen y el worker se reinicia una y otra vez. Averiguás qué le pasa, cortás el loop y lo dejás andando.',
      topics: [
        'Loops de reinicio',
        'Códigos de salida',
        'Medir cuánto usa un contenedor',
        'Parche o causa de fondo',
      ],
      uses: ['docker inspect -f', 'docker stats', 'docker update', 'docker run', 'mem_limit'],
    },
    assumes:
      'Este acto asume que ya sabés usar `docker ps`, `logs`, `exec` e `inspect` (con `-f`), qué es una política de reinicio, y que un cambio de configuración se aplica recreando con `docker compose up -d` desde `/srv/lumen`.',
  },
  act4: {
    title: 'Acto 4 — La imagen de la v2',
    preview: {
      summary:
        'Sale la v2 de la API. Construís su imagen con el commit en el tag, la abrís capa por capa y revisás qué quedó adentro antes de que llegue a producción.',
      topics: [
        'Construir una imagen',
        'Tags con el commit, y por qué latest no es una versión',
        'Capas',
        'Qué entra en una imagen',
      ],
      uses: ['git pull', 'docker build -t', 'docker history', 'docker run --rm'],
    },
    assumes:
      'Este acto asume que ya sabés moverte por `prod-01` (`ssh`, `cd`, `ls -la`, `cat`), usar `docker ps`, `docker images`, `logs`, `exec`, `inspect` (con `-f`) y `docker run`, y git lo básico (`git log`, `git pull`), y que una imagen es el molde del que sale un contenedor, con un nombre y un tag.',
  },
  act5: {
    title: 'Acto 5 — Deploy con red',
    preview: {
      summary:
        'La v2 va a producción. Deployás esperando a que quede sana, aprendés a volver atrás por tag, y comparás dos imágenes que deberían ser iguales.',
      topics: [
        'Deploy que espera al healthcheck',
        'Volver atrás por tag',
        'Variables del .env en el compose',
        'La caché de build y el lockfile',
      ],
      uses: [
        'docker compose up -d --wait',
        'API_TAG=… docker compose up',
        'docker compose config --images',
        'npm ls',
      ],
    },
    assumes:
      'Este acto asume lo del Acto 4: que la imagen de la API se construye en `/srv/build/lumen/api` con `docker build -t lumen-api:<commit> .`, que el tag es el commit y `latest` no es una versión, que `docker history` muestra las capas y `docker run --rm <imagen> <comando>` deja mirar adentro, y que la imagen `c5a09f3` (el arreglo de Nico: `.dockerignore` y multi-stage) ya está construida y revisada. Y, de antes: que un cambio en el `.env` o el `compose.yaml` se escribe con `nano` y se aplica con `docker compose up -d` desde `/srv/lumen`, y qué es un healthcheck.',
  },
  act6: {
    title: 'Acto 6 — ¿Dónde están los pedidos?',
    preview: {
      summary:
        'En staging desaparecieron los pedidos de prueba. Encontrás dónde viven los datos de un contenedor, qué comando se los llevó, y armás un backup que de verdad se pueda restaurar.',
      topics: [
        'Volúmenes: dónde viven los datos',
        'Qué los borra y qué no',
        'Backups con mysqldump',
        'Probar que el backup vuelve',
      ],
      uses: ['docker volume ls', 'docker volume inspect', 'docker compose down', 'mysqldump'],
    },
    assumes:
      'Este acto asume que ya sabés moverte por `prod-01` (`ssh`, `cd`, `ls -la`, `cat`), usar `docker ps`, `logs`, `exec`, `inspect` (con `-f`) y `docker run`, que la configuración vive en el `compose.yaml` y el `.env` de `/srv/lumen` y se aplica con `docker compose up -d` (que recrea lo que cambió), y que `docker compose down` baja y borra los contenedores del proyecto. Que una imagen tiene capas que no se editan, y que la API ya corre la v2 (`d2f6b18`).',
  },
  act7: {
    title: 'Acto 7 — El deploy que tiró prod',
    preview: {
      summary:
        'La tienda está caída y Lucía no está. Primero la levantás; después averiguás por qué un deploy que terminó sin errores la dejó así, y qué más anda raro en prod.',
      topics: [
        'down y up: qué baja y qué vuelve',
        'Redes y nombres entre contenedores',
        'Proyectos de Compose',
        'Cambiar la red de un proyecto',
      ],
      uses: [
        'docker compose ps',
        'docker network inspect',
        'docker network rm',
        'docker compose ls',
        'docker inspect',
      ],
    },
    assumes:
      'Este acto asume que ya sabés moverte por `prod-01`, usar `docker ps`, `logs`, `exec`, `inspect` y `docker run`, que el `.env` y el `compose.yaml` se editan con `nano` (Ctrl+O guarda, Ctrl+X sale) y los cambios se aplican con `docker compose up -d` desde `/srv/lumen`, que la API se deploya con `API_TAG` en el `.env` y `docker compose up -d --wait api worker`, y se vuelve atrás con `API_TAG=<commit>` adelante del comando (y después en el `.env`). Que los datos de la base viven en el volumen `lumen_dbdata`, que `down` no borra volúmenes y `down -v` sí, y que cada contenedor tiene su propio `localhost`.',
  },
  act8: {
    title: 'Acto 8 — No space left on device',
    preview: {
      summary:
        'Se llenó el disco de prod-01 y el build falla. Medís qué ocupa lugar, ponés rotación a los logs y limpiás sin borrar las imágenes que necesitás para volver atrás.',
      topics: [
        'Qué ocupa el disco en Docker',
        'Rotación de logs',
        'Limpiar sin romper el rollback',
      ],
      uses: ['df -h', 'docker system df', 'docker image prune', 'docker builder prune'],
    },
    assumes:
      'Este acto asume que ya sabés moverte por `prod-01`, usar `docker ps`, `docker images`, `logs`, `inspect` (con `-f`) y `docker build -t lumen-api:<commit> .` en `/srv/build/lumen/api`; que el `compose.yaml` se edita con `nano` y el cambio se aplica con `docker compose up -d`, que recrea el contenedor; que la API se vuelve atrás con el tag de una imagen anterior, así que esas imágenes tienen que estar, y que la `c5a09f3` nunca anduvo; que desde el lockfile (`npm ci`) una build de cero da lo mismo; que hay volúmenes con nombre y anónimos, y un `volume prune` que borra solo los anónimos; y que el lunes, con el `down` de Nico, el volumen anónimo viejo de redis quedó huérfano, sin contenedor.',
  },
  act9: {
    title: 'Acto 9 — Sin techo',
    preview: {
      summary:
        'La tienda se arrastró media hora y volvió sola, sin que nadie tocara nada. Averiguás qué pasó antes de que se repita a la noche.',
      topics: [
        'Lo que Docker guarda y lo que no',
        'Mirar más abajo de Docker',
        'Medir en el tiempo',
        'Techos en caliente y en el compose',
      ],
      uses: ['free -h', 'docker stats', 'journalctl -k', 'docker update --memory', 'mem_limit'],
    },
    assumes:
      'Este acto asume que ya sabés usar `docker ps`, `logs`, `inspect` (con `-f`) y `docker stats --no-stream`; que un log que se corta sin error y un 137 suelen ser memoria, y que Docker borra `OOMKilled` cuando vuelve a arrancar un contenedor; qué cambia `docker update` y que se pierde al recrear; que el `compose.yaml` se edita con `nano` y el cambio se aplica con `docker compose up -d` desde `/srv/lumen`; que el repo de Lumen está clonado en `/srv/build/lumen` y se actualiza con `git pull`; que una imagen se construye con su commit en el tag (`docker build -t lumen-<servicio>:<commit> .`); que recos es el servicio de recomendaciones de Nico, al que la API le pregunta en cada página de producto; y que en prod-01 tenés `sudo`.',
  },
} satisfies Record<string, Omit<ActChoice, 'index'>>;

/** The acts to jump to, by their place in the chapter (0: the Prologue, which flows into Act 1). */
export const DOCKER_ACTS: ActChoice[] = [
  { index: 0, ...ACT_CARDS.act1 },
  { index: 2, ...ACT_CARDS.act2 },
  { index: 3, ...ACT_CARDS.act3 },
  { index: 4, ...ACT_CARDS.act4 },
  { index: 5, ...ACT_CARDS.act5 },
  { index: 6, ...ACT_CARDS.act6 },
  { index: 7, ...ACT_CARDS.act7 },
  { index: 8, ...ACT_CARDS.act8 },
  { index: 9, ...ACT_CARDS.act9 },
];

/** The act (its place in the chapter) that opens the Playground once done (D126). */
export const PLAYGROUND_ACT = 3;
