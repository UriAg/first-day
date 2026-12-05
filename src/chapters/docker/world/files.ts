/**
 * Files of Lumen's prod-01 server (base state of the Docker chapter).
 * Source of truth: chapters/docker/script.md, section 0 ("El sistema de Lumen").
 * Everything is fictional: the secrets are demo values that do not look like real keys.
 */
import type { NodeMeta } from '../../../simulators/shell';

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

// No aliases: the simulated shell does not support them and we do not promise what does not work.
const bashrc = `# ~/.bashrc
export EDITOR=nano
`;

/** Host files: absolute path → content. */
export const baseFiles: Record<string, string> = {
  '/srv/lumen/compose.yaml': composeYaml,
  '/srv/lumen/.env': envFile,
  '/home/dev/.bashrc': bashrc,
  '/etc/hostname': 'prod-01\n',
};

/** Empty host directories. */
export const baseDirs: string[] = ['/tmp', '/var/log'];

/**
 * Owners and permissions. `dev` is the team account on prod-01 and owns the project.
 * `.env` has mode 600, the right one for secrets, and `dev` can read it because it owns it.
 * Anything not listed here is root 644 / 755.
 */
export const baseMeta: Record<string, NodeMeta> = {
  '/home/dev': { owner: 'dev', group: 'dev', mode: '755' },
  '/home/dev/.bashrc': { owner: 'dev', group: 'dev', mode: '644' },
  '/srv/lumen': { owner: 'dev', group: 'dev', mode: '755' },
  '/srv/lumen/compose.yaml': { owner: 'dev', group: 'dev', mode: '644' },
  '/srv/lumen/.env': { owner: 'dev', group: 'dev', mode: '600' },
  '/tmp': { mode: '1777' },
};

// --- Act 2 ---

/**
 * `/srv/lumen/.env` on Tuesday morning: Monday's key rotation left `PAYMENT_API_KEY` empty
 * (script: "World details for Act 2").
 */
export const act2EnvFile = envFile.replace(/^PAYMENT_API_KEY=.*$/m, 'PAYMENT_API_KEY=');

/** Monday 18:46:31: the rotation's edit of `.env`. */
export const ACT2_ENV_MTIME = Date.UTC(2025, 11, 8, 18, 46, 31);

/** The server's files at the start of Act 2. */
export const act2Files: Record<string, string> = { ...baseFiles, '/srv/lumen/.env': act2EnvFile };

export const act2Meta: Record<string, NodeMeta> = {
  ...baseMeta,
  '/srv/lumen/.env': { owner: 'dev', group: 'dev', mode: '600', mtime: ACT2_ENV_MTIME },
};

/** The server's files each act starts with, by act id. */
export const ACT_FILES: Record<
  string,
  { files: Record<string, string>; dirs: string[]; meta: Record<string, NodeMeta> }
> = {
  act2: { files: act2Files, dirs: baseDirs, meta: act2Meta },
};

/** The server's files for an act (the Prologue and Act 1 share the base). */
export const serverFiles = (actId: string) =>
  ACT_FILES[actId] ?? { files: baseFiles, dirs: baseDirs, meta: baseMeta };
