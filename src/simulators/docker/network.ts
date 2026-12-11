/**
 * `docker network ls`, `inspect` and `rm` (Engine 29, reference/outputs/act7-08…10). The model
 * (predefined networks, endpoints) is in `network-model.ts`.
 */
import { groupHelp } from './help';
import { simulatorMessage } from '../shell';
import { flagBool, flagValue, type CommandSpec } from './args';
import { argsError, inspectCommand, parseOrFail, renderFormat } from './commands';
import { shortId } from './format';
import {
  activeEndpointsError,
  allNetworks,
  endpointsOf,
  findNetwork,
  isPredefined,
} from './network-model';
import type { CommandEnv, DockerCommand, Out } from './output';

// --- docker network ls ---

const LS_SPEC: CommandSpec = {
  path: 'docker network ls',
  flags: [{ long: 'quiet', short: 'q' }, { long: 'no-trunc' }, { long: 'format', value: true }],
  unsupported: ['filter'],
};

const LS_HEADERS = { ID: 'NETWORK ID', Name: 'NAME', Driver: 'DRIVER', Scope: 'SCOPE' };
const LS_DEFAULT = 'table {{.ID}}\t{{.Name}}\t{{.Driver}}\t{{.Scope}}';

/** `docker network ls [-q] [--no-trunc] [--format]`: every network, sorted by name (act7-08). */
const ls: DockerCommand = (args, env, out) => {
  const flags = parseOrFail(args, LS_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length) {
    return argsError(out, 'docker network ls', 'no arguments', 'docker network ls [OPTIONS]');
  }
  const networks = allNetworks(env.world).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  const noTrunc = flagBool(flags, 'no-trunc');
  for (const n of networks) out.discovered('network', n.name);
  if (flagBool(flags, 'quiet')) {
    out.out(networks.map((n) => `${noTrunc ? n.id : shortId(n.id)}\n`).join(''));
    return 0;
  }
  const rows = networks.map((n) => ({
    ID: noTrunc ? n.id : shortId(n.id),
    Name: n.name,
    Driver: n.driver,
    Scope: 'local',
    Labels: Object.entries(n.labels)
      .map(([k, v]) => `${k}=${v}`)
      .join(','),
  }));
  return renderFormat(flagValue(flags, 'format') ?? LS_DEFAULT, rows, LS_HEADERS, out) ? 0 : 1;
};

// --- docker network rm ---

const RM_SPEC: CommandSpec = {
  path: 'docker network rm',
  flags: [{ long: 'force', short: 'f' }],
};

/**
 * `docker network rm <net…>`: prints each name removed. Any failure goes to stderr as the
 * daemon's error, and the command ends with `exit status 1` (act7-10).
 */
const rm: DockerCommand = (args, _env, out) => {
  const flags = parseOrFail(args, RM_SPEC, out);
  if (typeof flags === 'number') return flags;
  if (flags.operands.length === 0) {
    return argsError(
      out,
      'docker network rm',
      'at least 1 argument',
      'docker network rm NETWORK [NETWORK...]',
    );
  }
  let failed = false;
  for (const ref of flags.operands) {
    const network = findNetwork(out.world, ref);
    if (!network) {
      if (flagBool(flags, 'force')) continue;
      // TODO(reference): capture `docker network rm` of a missing network on Engine 29.
      out.err(`Error response from daemon: network ${ref} not found\n`);
      failed = true;
      continue;
    }
    if (isPredefined(network.name)) {
      // TODO(reference): capture `docker network rm bridge` on Engine 29.
      out.err(
        `Error response from daemon: ${network.name} is a pre-defined network and cannot be removed\n`,
      );
      failed = true;
      continue;
    }
    out.discovered('network', network.name);
    const inUse = activeEndpointsError(out.world, network);
    if (inUse) {
      for (const c of endpointsOf(out.world, network.name)) out.discovered('container', c.name);
      out.err(`Error response from daemon: ${inUse}\n`);
      failed = true;
      continue;
    }
    out.world = { ...out.world, networks: out.world.networks.filter((n) => n.id !== network.id) };
    out.events.push({ type: 'network.removed', name: network.name });
    out.out(`${ref}\n`);
  }
  if (failed) {
    out.err('exit status 1\n');
    return 1;
  }
  return 0;
};

const notYet = (what: string) => (_args: string[], _env: CommandEnv, out: Out) => {
  out.err(simulatorMessage(`docker network ${what} todavía no está disponible.`));
  return 1;
};

export const NETWORK_COMMANDS: Record<string, DockerCommand> = {
  ls,
  list: ls,
  inspect: inspectCommand('network'),
  rm,
  remove: rm,
  create: notYet('create'),
  connect: notYet('connect'),
  disconnect: notYet('disconnect'),
  prune: notYet('prune'),
};

/** `docker network …`. */
export const network: DockerCommand = (args, env, out) => {
  const [action, ...rest] = args;
  if (action === undefined || action === '--help' || action === '-h') {
    out.out(
      groupHelp(
        'docker network COMMAND',
        'Manage networks',
        [
          ['inspect', 'Display detailed information on one or more networks'],
          ['ls', 'List networks'],
          ['rm', 'Remove one or more networks'],
        ],
        'docker network',
      ),
    );
    return 0;
  }
  const command = NETWORK_COMMANDS[action];
  if (command) return command(rest, env, out);
  out.err(
    simulatorMessage(`'docker network ${action}' todavía no está disponible en este escenario`),
  );
  return 1;
};
