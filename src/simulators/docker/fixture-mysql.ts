/**
 * A small Compose project with MySQL and Redis, the shape of Act 6's staging server
 * (reference/outputs/act6-*): `db` mounts a named volume and a read-only seed folder, `redis`
 * gets the anonymous volume its image declares. Independent of the chapter's world, so the tests
 * pin down Docker's and MySQL's rules.
 */
import { createFS, createShell, type ShellState } from '../shell';
import { advanceWorld } from './clock';
import { hexId } from './format';
import { createMachine, run, type Machine } from './machine';
import type { Behaviors, DockerWorld, Image } from './types';

export const T0 = Date.UTC(2025, 11, 12, 9, 0);

export const ROOT_PASSWORD = 'demo-root-staging';

export const COMPOSE_YAML = `services:
  db:
    image: mysql:8.0
    container_name: lumen-db
    environment:
      MYSQL_ROOT_PASSWORD: \${DB_ROOT_PASSWORD}
      MYSQL_DATABASE: lumen
      MYSQL_USER: lumen
      MYSQL_PASSWORD: \${DB_PASSWORD}
    volumes:
      - dbdata:/var/lib/mysql
      - ./seed:/docker-entrypoint-initdb.d:ro
    restart: unless-stopped

  redis:
    image: redis:7.2
    container_name: lumen-redis
    restart: unless-stopped

volumes:
  dbdata:
`;

export const SEED_SQL = `-- Catálogo de prueba
CREATE TABLE \`products\` (
  \`id\` int NOT NULL AUTO_INCREMENT,
  \`name\` varchar(120) NOT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE \`orders\` (
  \`id\` int NOT NULL AUTO_INCREMENT,
  \`total\` int NOT NULL,
  PRIMARY KEY (\`id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT INTO \`products\` VALUES (1,'Lámpara'),(2,'Mesa'),(3,'Silla');
`;

const PATH = 'PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

const mysqlImage: Image = {
  id: hexId('image/mysql:8.0'),
  tags: ['mysql:8.0'],
  created: T0 - 86_400_000 * 20,
  size: 1_100_000_000,
  architecture: 'amd64',
  os: 'linux',
  config: {
    env: [
      PATH,
      'GOSU_VERSION=1.19',
      'MYSQL_MAJOR=8.0',
      'MYSQL_VERSION=8.0.46-1.el9',
      'MYSQL_SHELL_VERSION=8.0.46-1.el9',
    ],
    cmd: ['mysqld'],
    entrypoint: ['docker-entrypoint.sh'],
    workingDir: '',
    user: '',
    exposedPorts: ['3306/tcp', '33060/tcp'],
    labels: {},
    volumes: ['/var/lib/mysql'],
  },
  rootfs: {
    shell: 'bash',
    files: {},
    dirs: ['/tmp', '/root', '/var/lib/mysql', '/docker-entrypoint-initdb.d'],
    meta: { '/tmp': { mode: '1777' } },
    binaries: ['sh', 'bash', 'ls', 'cat', 'echo', 'rm', 'wc', 'head', 'mysql', 'mysqldump'],
  },
  apps: [{ behavior: 'db' }],
};

const redisImage: Image = {
  id: hexId('image/redis:7.2'),
  tags: ['redis:7.2'],
  created: T0 - 86_400_000 * 20,
  size: 169_000_000,
  architecture: 'amd64',
  os: 'linux',
  config: {
    env: [PATH],
    cmd: ['redis-server'],
    entrypoint: ['docker-entrypoint.sh'],
    workingDir: '/data',
    user: '',
    exposedPorts: ['6379/tcp'],
    labels: {},
    volumes: ['/data'],
  },
  rootfs: { shell: 'dash', files: {}, dirs: ['/data'], binaries: ['sh', 'ls', 'redis-cli'] },
  apps: [{ behavior: 'redis' }],
};

export function stagingWorld(): DockerWorld {
  return {
    now: T0,
    images: [mysqlImage, redisImage],
    containers: [],
    networks: [],
    volumes: [],
    registry: [mysqlImage, redisImage],
  };
}

export const behaviors: Behaviors = {
  db: { datastore: 'mysql', listens: [3306] },
  redis: { datastore: 'redis', listens: [6379] },
};

export function stagingHost(): ShellState {
  const fs = createFS(
    {
      '/srv/lumen/compose.yaml': COMPOSE_YAML,
      '/srv/lumen/.env': `DB_PASSWORD=demo-db-staging\nDB_ROOT_PASSWORD=${ROOT_PASSWORD}\n`,
      '/srv/lumen/seed/01-catalogo.sql': SEED_SQL,
    },
    ['/srv/backups', '/home/dev', '/tmp'],
    {
      '/srv/lumen': { owner: 'dev', group: 'dev', mode: '775' },
      '/srv/lumen/compose.yaml': { owner: 'dev', group: 'dev', mode: '664' },
      '/srv/lumen/.env': { owner: 'dev', group: 'dev', mode: '600' },
      '/srv/lumen/seed': { owner: 'dev', group: 'dev', mode: '775' },
      '/srv/lumen/seed/01-catalogo.sql': { owner: 'dev', group: 'dev', mode: '644' },
      '/srv/backups': { owner: 'dev', group: 'dev', mode: '775' },
      '/home/dev': { owner: 'dev', group: 'dev', mode: '750' },
      '/tmp': { mode: '1777' },
    },
  );
  return {
    ...createShell({ user: 'dev', host: 'staging-01', home: '/home/dev', cwd: '/srv/lumen', fs }),
    umask: '002',
  };
}

/** The project up and MySQL ready (initialized from the seed). */
export function stagingMachine(): Machine {
  const m = createMachine(stagingHost(), stagingWorld(), behaviors);
  const up = run(m, 'docker compose up -d', {}, { tty: false });
  if (up.exitCode !== 0) throw new Error(up.output.map((c) => c.text).join(''));
  return { ...up.machine, world: advanceWorld(up.machine.world, behaviors, 20_000) };
}
