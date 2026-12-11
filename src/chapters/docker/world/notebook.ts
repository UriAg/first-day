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
  // The office network (DHCP and the VPN) completes short names: `prod-01` → `prod-01.lumen.example`.
  '/etc/resolv.conf': '# Generado por NetworkManager\nsearch lumen.example\nnameserver 10.8.0.1\n',
};

/**
 * The notebook in Act 6: the `staging-01` alias in `~/.ssh/config` (section 9, D129) and its host
 * key. script gap: the script says the alias exists "since Act 4's day", but staging-01 is only a
 * server of the world from Act 6 on, so earlier acts keep the file without it.
 */
export const notebookFilesWithStaging: Record<string, string> = {
  ...notebookFiles,
  '/home/dev/.ssh/config': `${sshConfig}
Host staging-01
    HostName staging-01.lumen.example
    User dev
    IdentityFile ~/.ssh/id_ed25519
`,
  '/home/dev/.ssh/known_hosts': `${knownHosts}staging-01.lumen.example ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDemoLumenStaging01HostKeyDeMentira000
`,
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

// script gap: nor the sessions of Thursday (Act 4 at 09:30, Act 5 at 14:00) or Lucía's at night
// (the rotation, from the team's VPN, before Act 6).
const THURSDAY_LOGIN = { time: Date.UTC(2025, 11, 11, 9, 30, 31), from: NOTEBOOK_ADDRESS };
const THURSDAY_AFTERNOON_LOGIN = {
  time: Date.UTC(2025, 11, 11, 14, 0, 31),
  from: NOTEBOOK_ADDRESS,
};
const THURSDAY_NIGHT_LOGIN = { time: Date.UTC(2025, 11, 11, 22, 39, 48), from: '10.8.0.14' };

// script gap: Monday's last login before the user's is not given: Nico's, for his 09:36 deploy,
// from his address on the VPN (Act 6's staging gap uses the same one).
const MONDAY_DEPLOY_LOGIN = { time: Date.UTC(2025, 11, 15, 9, 35, 41), from: '10.8.0.31' };

// script gap: Act 8's last logins are not given. Nico's, to pull and build the v2.2 (09:11),
// from his address on the VPN; for the Playground after Act 8, the user's own session of the act.
const WEDNESDAY_BUILD_LOGIN = { time: Date.UTC(2025, 11, 17, 9, 10, 22), from: '10.8.0.31' };
const WEDNESDAY_CLEANUP_LOGIN = { time: Date.UTC(2025, 11, 17, 9, 30, 41), from: NOTEBOOK_ADDRESS };

// script gap: Act 9's last login is not given. Nico's, for Thursday's 10:00 deploy (as Monday's),
// from his address on the VPN.
const THURSDAY_DEPLOY_LOGIN = { time: Date.UTC(2025, 11, 18, 9, 59, 41), from: '10.8.0.31' };

/** What `ssh prod-01` shows as the last login when an act (or the Playground) starts. */
export const lastLoginOf = (actId: string) => {
  if (actId === 'prologue' || actId === 'act1') return LAST_LOGIN;
  if (actId === 'act2') return MONDAY_LOGIN;
  if (actId === 'act3') return TUESDAY_LOGIN;
  if (actId === 'playground' || actId === 'act4') return WEDNESDAY_LOGIN;
  if (actId === 'act5') return THURSDAY_LOGIN;
  if (actId === 'playground-act5') return THURSDAY_AFTERNOON_LOGIN;
  if (actId === 'act6') return THURSDAY_NIGHT_LOGIN;
  if (actId === 'act7') return MONDAY_DEPLOY_LOGIN;
  if (actId === 'act8') return WEDNESDAY_BUILD_LOGIN;
  if (actId === 'playground-act8') return WEDNESDAY_CLEANUP_LOGIN;
  if (actId === 'act9') return THURSDAY_DEPLOY_LOGIN;
  return MONDAY_LOGIN;
};
