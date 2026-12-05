/**
 * The notebook Lumen gives the user, and how it reaches prod-01.
 * Source of truth: chapters/docker/script.md, Prologue ("Connecting to the server", D20–D21).
 * Everything is fictional: keys are visibly fake and addresses are reserved for documentation
 * or private.
 */
import type { NodeMeta } from '../../../simulators/shell';
import type { SshServer } from '../../../simulators/ssh';

export const NOTEBOOK_HOST = 'lumen-nb';

const sshConfig = `# Configurado por Sistemas para el equipo Plataforma.
Host prod-01
    HostName prod-01.lumen.example
    User dev
    IdentityFile ~/.ssh/id_ed25519
`;

const knownHosts =
  'prod-01.lumen.example ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDemoLumenProd01HostKeyDeMentira0000000\n';

const publicKey =
  'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDemoLumenNotebookKeyDeMentira000000000 dev@lumen-nb\n';

const bashrc = `# ~/.bashrc
export EDITOR=nano
`;

/** Notebook files: absolute path → content. */
export const notebookFiles: Record<string, string> = {
  '/home/dev/.bashrc': bashrc,
  '/home/dev/.ssh/config': sshConfig,
  '/home/dev/.ssh/known_hosts': knownHosts,
  // The simulator does not invent a private key: its content says so.
  '/home/dev/.ssh/id_ed25519':
    'simulador: la clave privada existe, pero en este escenario no tiene contenido real.\n',
  '/home/dev/.ssh/id_ed25519.pub': publicKey,
  '/etc/hostname': `${NOTEBOOK_HOST}\n`,
};

export const notebookDirs: string[] = [
  '/home/dev/Escritorio',
  '/home/dev/Descargas',
  '/home/dev/Documentos',
  '/tmp',
];

const dev = (mode: string): NodeMeta => ({ owner: 'dev', group: 'dev', mode });

/** `~/.ssh` with the permissions ssh demands (700 and 600 for the private key). */
export const notebookMeta: Record<string, NodeMeta> = {
  '/home/dev': dev('750'),
  '/home/dev/.bashrc': dev('644'),
  '/home/dev/.ssh': dev('700'),
  '/home/dev/.ssh/config': dev('600'),
  '/home/dev/.ssh/known_hosts': dev('644'),
  '/home/dev/.ssh/id_ed25519': dev('600'),
  '/home/dev/.ssh/id_ed25519.pub': dev('644'),
  '/home/dev/Escritorio': dev('755'),
  '/home/dev/Descargas': dev('755'),
  '/home/dev/Documentos': dev('755'),
  '/tmp': { mode: '1777' },
};

export const PROD_01: SshServer = {
  hostname: 'prod-01.lumen.example',
  users: ['dev'],
  welcome: 'Welcome to Ubuntu 24.04.1 LTS (GNU/Linux 6.8.0-49-generic x86_64)\n\n',
};

/** The last login before the user's: Friday's deploy, from the team's VPN. */
export const LAST_LOGIN = { time: Date.UTC(2025, 11, 5, 18, 19, 40), from: '10.8.0.14' };

/** The notebook's address on the company VPN. */
export const NOTEBOOK_ADDRESS = '10.8.0.23';

/** The user's own last session on Monday, when a later act starts the next day. */
const MONDAY_LOGIN = { time: Date.UTC(2025, 11, 8, 17, 46, 12), from: NOTEBOOK_ADDRESS };

// script gap: the script does not pin the user's own sessions on Tuesday (Act 2) and Wednesday
// (Act 3). A few seconds into each act's start, from the notebook.
const TUESDAY_LOGIN = { time: Date.UTC(2025, 11, 9, 9, 20, 31), from: NOTEBOOK_ADDRESS };
const WEDNESDAY_LOGIN = { time: Date.UTC(2025, 11, 10, 9, 0, 31), from: NOTEBOOK_ADDRESS };

/** What `ssh prod-01` shows as the last login when an act (or the Playground) starts. */
export const lastLoginOf = (actId: string) => {
  if (actId === 'prologue' || actId === 'act1') return LAST_LOGIN;
  if (actId === 'act3') return TUESDAY_LOGIN;
  if (actId === 'playground') return WEDNESDAY_LOGIN;
  return MONDAY_LOGIN;
};
