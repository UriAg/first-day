/**
 * Network tools inside Alpine-based containers (reference/outputs/act7-11…15): musl's
 * `getent hosts`, BusyBox's `nslookup` and BusyBox's `wget -qO-`. They see the network as the
 * container does: Docker's embedded DNS on user-defined networks, the host's resolvers on the
 * default `bridge` (see `dns.ts`). What they cannot answer for (the internet, reverse lookups,
 * options outside the scenario) gets the simulator's honest message.
 */
import { simulatorMessage } from '../shell';
import {
  isIPv4,
  lookupEvent,
  lookupName,
  nameserverOf,
  networkOfContainer,
  type Lookup,
} from './dns';
import { httpRequest } from './exec';
import type { Behaviors, Container, DockerWorld, SimEvent } from './types';

export interface ToolResult {
  world: DockerWorld;
  stdout: string;
  stderr: string;
  exitCode: number;
  events: SimEvent[];
}

interface ToolContext {
  world: DockerWorld;
  behaviors: Behaviors;
  self: Container;
}

const honest = (world: DockerWorld, text: string, exitCode = 1): ToolResult => ({
  world,
  stdout: '',
  stderr: simulatorMessage(text),
  exitCode,
  events: [],
});

/** `host` and `none` share the server's network stack or have none: not simulated. */
function unsupportedNetwork(ctx: ToolContext, tool: string): ToolResult | undefined {
  const network = networkOfContainer(ctx.self);
  if (network === 'host' || network === 'none') {
    return honest(
      ctx.world,
      `${tool} en un contenedor con --network ${network} todavía no está disponible`,
    );
  }
  return undefined;
}

// --- getent ---

/**
 * musl's `getent hosts <name…>` (act7-11/12): one line per name, `%-16s  %s` with the address
 * and the name, then its aliases (musl gives the name itself). The first name that does not
 * resolve stops it: nothing more is printed and it exits 2.
 */
export function getent(args: string[], ctx: ToolContext): ToolResult {
  const [database, ...keys] = args;
  if (database !== 'hosts') {
    return honest(
      ctx.world,
      database === undefined
        ? 'getent sin argumentos todavía no está disponible: probá con getent hosts <nombre>'
        : `getent ${database} todavía no está disponible: probá con getent hosts <nombre>`,
    );
  }
  if (keys.length === 0) {
    return honest(
      ctx.world,
      'listar todo /etc/hosts con getent todavía no está disponible: probá con getent hosts <nombre>',
    );
  }
  const unsupported = unsupportedNetwork(ctx, 'getent');
  if (unsupported) return unsupported;
  let stdout = '';
  const events: SimEvent[] = [];
  const line = (ip: string, name: string) => `${ip.padEnd(16)}  ${name}  ${name}\n`;
  for (const key of keys) {
    if (key === 'localhost') {
      // The container's /etc/hosts. TODO(reference): capture `getent hosts localhost` on Alpine.
      stdout += line('127.0.0.1', key);
      continue;
    }
    if (isIPv4(key) || key.includes(':')) {
      return {
        world: ctx.world,
        stdout,
        stderr: simulatorMessage(
          'buscar el nombre de una dirección (getent hosts <ip>) todavía no está disponible',
        ),
        exitCode: 1,
        events,
      };
    }
    const result = lookupName(ctx.world, ctx.self, key);
    if (result.kind === 'outside') {
      return {
        world: ctx.world,
        stdout,
        stderr: simulatorMessage(
          `resolver nombres de afuera (${key}) todavía no está disponible: probá con el nombre de un servicio o de un contenedor`,
        ),
        exitCode: 1,
        events,
      };
    }
    events.push(lookupEvent(ctx.self, key, result));
    if (result.kind === 'missing')
      return { world: ctx.world, stdout, stderr: '', exitCode: 2, events };
    stdout += line(result.ip, key);
  }
  return { world: ctx.world, stdout, stderr: '', exitCode: 0, events };
}

// --- nslookup ---

/**
 * BusyBox's `nslookup <name>` (act7-13/14). It asks the container's DNS server for the A and the
 * AAAA records: on a user-defined network the embedded DNS answers the A record (and an empty
 * AAAA); elsewhere, or for a name nobody has, both are `NXDOMAIN` and it exits 1.
 */
export function nslookup(args: string[], ctx: ToolContext): ToolResult {
  const options = args.filter((a) => a.startsWith('-'));
  const names = args.filter((a) => !a.startsWith('-'));
  if (options.length || names.length !== 1) {
    return honest(
      ctx.world,
      names.length === 0
        ? 'nslookup sin un nombre todavía no está disponible: probá con nslookup <nombre>'
        : `nslookup ${args.join(' ')} todavía no está disponible: probá con nslookup <nombre>`,
    );
  }
  const unsupported = unsupportedNetwork(ctx, 'nslookup');
  if (unsupported) return unsupported;
  const name = names[0] ?? '';
  if (isIPv4(name) || name.includes(':')) {
    return honest(
      ctx.world,
      'buscar el nombre de una dirección con nslookup todavía no está disponible',
    );
  }
  const result =
    name === 'localhost' ? ({ kind: 'outside' } as Lookup) : lookupName(ctx.world, ctx.self, name);
  if (result.kind === 'outside') {
    return honest(
      ctx.world,
      `resolver ${name} con nslookup todavía no está disponible: probá con el nombre de un servicio o de un contenedor`,
    );
  }
  const server = nameserverOf(ctx.world, ctx.self);
  const header = `Server:\t\t${server}\nAddress:\t${server}:53\n\n`;
  const events = [lookupEvent(ctx.self, name, result)];
  if (result.kind === 'found') {
    return {
      world: ctx.world,
      stdout: `${header}Non-authoritative answer:\n\nNon-authoritative answer:\nName:\t${name}\nAddress: ${result.ip}\n\n`,
      stderr: '',
      exitCode: 0,
      events,
    };
  }
  // On the default bridge the host's resolvers answer NXDOMAIN (act7-14). For a missing name on
  // a user-defined network the embedded DNS forwards the query to them: the same answer.
  // TODO(reference): capture `nslookup nada` on a Compose network.
  const nx = `** server can't find ${name}: NXDOMAIN\n\n`;
  return { world: ctx.world, stdout: `${header}${nx}${nx}`, stderr: '', exitCode: 1, events };
}

// --- wget ---

interface WgetOptions {
  quiet: boolean;
  output?: string;
  url?: string;
}

/** BusyBox's options: `-q`, `-O FILE` (`-` for stdout), grouped as `-qO-`. */
function parseWget(args: string[]): WgetOptions | { unsupported: string } {
  const o: WgetOptions = { quiet: false };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? '';
    if (arg === '--quiet') {
      o.quiet = true;
      continue;
    }
    if (arg.startsWith('--output-document')) {
      const inline = arg.indexOf('=') === -1 ? undefined : arg.slice(arg.indexOf('=') + 1);
      o.output = inline ?? args[++i] ?? '';
      continue;
    }
    if (arg.startsWith('--')) return { unsupported: arg.split('=')[0] ?? arg };
    if (!arg.startsWith('-') || arg === '-') {
      o.url = arg;
      continue;
    }
    for (let j = 1; j < arg.length; j++) {
      const letter = arg[j] ?? '';
      if (letter === 'q') {
        o.quiet = true;
        continue;
      }
      if (letter === 'O') {
        const rest = arg.slice(j + 1);
        o.output = rest !== '' ? rest : (args[++i] ?? '');
        break;
      }
      return { unsupported: `-${letter}` };
    }
  }
  return o;
}

const REASONS: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
};

/**
 * BusyBox's `wget -qO- <url>`: the body on stdout. A refused connection is
 * `wget: can't connect to remote host: Connection refused`, exit 1 (act7-15). Without a scheme
 * the URL is `http://`. Saving to a file and the progress output are outside the scenario.
 */
export function wget(args: string[], ctx: ToolContext): ToolResult {
  const parsed = parseWget(args);
  if ('unsupported' in parsed) {
    return honest(
      ctx.world,
      `wget ${parsed.unsupported} todavía no está disponible: probá con wget -qO- <url>`,
    );
  }
  if (parsed.url === undefined) {
    return honest(
      ctx.world,
      'wget sin una URL todavía no está disponible: probá con wget -qO- <url>',
    );
  }
  if (!parsed.quiet || parsed.output !== '-') {
    return honest(
      ctx.world,
      'wget sin -qO- (guardar a un archivo, ver el progreso) todavía no está disponible: probá con wget -qO- <url>',
    );
  }
  const unsupported = unsupportedNetwork(ctx, 'wget');
  if (unsupported) return unsupported;
  const match = /^(?:([a-z]+):\/\/)?([^/:]+)(?::(\d+))?(\/.*)?$/.exec(parsed.url);
  if (!match) {
    return honest(ctx.world, `wget a ${parsed.url} todavía no está disponible`);
  }
  const [, scheme = 'http', host = '', portText, path = '/'] = match;
  if (scheme !== 'http') {
    return honest(
      ctx.world,
      `wget con ${scheme}:// todavía no está disponible en este escenario; usá http`,
    );
  }
  const port = portText ? Number(portText) : 80;
  const events: SimEvent[] = [];
  if (host !== 'localhost' && !isIPv4(host)) {
    const result = lookupName(ctx.world, ctx.self, host);
    if (result.kind === 'outside') {
      return honest(
        ctx.world,
        `wget a ${host} todavía no está disponible: probá con el nombre de un servicio o de un contenedor`,
      );
    }
    events.push(lookupEvent(ctx.self, host, result));
    if (result.kind === 'missing') {
      // TODO(reference): capture BusyBox's `wget` of a name that does not resolve.
      return {
        world: ctx.world,
        stdout: '',
        stderr: `wget: bad address '${portText ? `${host}:${portText}` : host}'\n`,
        exitCode: 1,
        events,
      };
    }
  }
  const result = httpRequest(ctx.world, ctx.behaviors, ctx.self, host, port, {
    method: 'GET',
    path,
  });
  events.push(...result.events);
  if (!result.response) {
    if (result.failure === 'unreachable') {
      return {
        world: result.world,
        stdout: '',
        stderr: `${result.error ?? ''}\n`,
        exitCode: 1,
        events,
      };
    }
    return {
      world: result.world,
      stdout: '',
      stderr: "wget: can't connect to remote host: Connection refused\n",
      exitCode: 1,
      events,
    };
  }
  const { status, body } = result.response;
  if (status >= 400) {
    // TODO(reference): capture BusyBox's `wget` of a URL that answers an error.
    return {
      world: result.world,
      stdout: '',
      stderr: `wget: server returned error: HTTP/1.1 ${status} ${REASONS[status] ?? ''}\n`,
      exitCode: 1,
      events,
    };
  }
  return { world: result.world, stdout: body, stderr: '', exitCode: 0, events };
}
