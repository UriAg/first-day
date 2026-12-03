/**
 * Archivos del servidor prod-01 de Lumen (estado base del capítulo Docker).
 * Fuente de verdad: capitulos/docker/guion.md, sección 0 ("El sistema de Lumen").
 * Todo es ficticio: los secretos son valores de demo que no se parecen a claves reales.
 */
import type { NodeMeta } from '../../../simuladores/shell';

export const composeYaml = `services:
  web:
    image: lumen-web:4f2a91c
    container_name: lumen-web
    ports:
      - "80:80"
    depends_on:
      - api
    restart: unless-stopped

  api:
    image: lumen-api:4f2a91c
    container_name: lumen-api
    environment:
      DB_HOST: db
      DB_USER: lumen
      DB_PASSWORD: \${DB_PASSWORD}
      REDIS_HOST: redis
      PAYMENT_API_KEY: \${PAYMENT_API_KEY}
    depends_on:
      - db
      - redis
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/health"]
      interval: 30s
      timeout: 5s
      retries: 3

  worker:
    image: lumen-api:4f2a91c
    container_name: lumen-worker
    command: ["node", "dist/worker.js"]
    environment:
      DB_HOST: db
      DB_USER: lumen
      DB_PASSWORD: \${DB_PASSWORD}
      REDIS_HOST: redis
      SMTP_HOST: smtp.lumen.example
      SMTP_PASSWORD: \${SMTP_PASSWORD}
    mem_limit: 256m
    depends_on:
      - redis
    restart: unless-stopped

  migrations:
    image: lumen-api:4f2a91c
    container_name: lumen-migrations
    command: ["node", "dist/migrate.js"]
    environment:
      DB_HOST: db
      DB_USER: lumen
      DB_PASSWORD: \${DB_PASSWORD}
    depends_on:
      - db
    restart: "no"

  redis:
    image: redis:7.2
    container_name: lumen-redis
    restart: unless-stopped

  db:
    image: mysql:8.0
    container_name: lumen-db
    environment:
      MYSQL_DATABASE: lumen
      MYSQL_USER: lumen
      MYSQL_PASSWORD: \${DB_PASSWORD}
      MYSQL_ROOT_PASSWORD: \${DB_ROOT_PASSWORD}
    volumes:
      - dbdata:/var/lib/mysql
    restart: unless-stopped

volumes:
  dbdata:
`;

export const envFile = `# Configuración de producción de Lumen.
# NO subir al repo ni pegar en el chat.
DB_PASSWORD=demo-db-lumen-2024
DB_ROOT_PASSWORD=demo-root-lumen-2024
PAYMENT_API_KEY=demo-pay-0a1b2c3d
SMTP_PASSWORD=demo-smtp-9f8e7d
`;

// Sin alias: el shell simulado no los soporta y no queremos prometer algo que no anda.
const bashrc = `# ~/.bashrc
export EDITOR=nano
`;

/** Archivos del host: ruta absoluta → contenido. */
export const baseFiles: Record<string, string> = {
  '/srv/lumen/compose.yaml': composeYaml,
  '/srv/lumen/.env': envFile,
  '/home/dev/.bashrc': bashrc,
  '/etc/hostname': 'prod-01\n',
};

/** Directorios vacíos del host. */
export const baseDirs: string[] = ['/tmp', '/var/log'];

/**
 * Dueños y permisos. `dev` es la cuenta del equipo en prod-01 y es dueña del proyecto.
 * El `.env` tiene permisos 600, lo correcto para secretos, y `dev` lo puede leer porque es su dueño.
 * Lo que no figura acá queda como root 644 / 755.
 */
export const baseMeta: Record<string, NodeMeta> = {
  '/home/dev': { owner: 'dev', group: 'dev', mode: '755' },
  '/home/dev/.bashrc': { owner: 'dev', group: 'dev', mode: '644' },
  '/srv/lumen': { owner: 'dev', group: 'dev', mode: '755' },
  '/srv/lumen/compose.yaml': { owner: 'dev', group: 'dev', mode: '644' },
  '/srv/lumen/.env': { owner: 'dev', group: 'dev', mode: '600' },
  '/tmp': { mode: '1777' },
};
