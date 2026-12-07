/**
 * The server around the containers: requests that reach a published port (from the notebook's
 * Browser, or from the server's own shell with `curl`) and the few host commands that see
 * Docker's work (`curl`, `dmesg`).
 *
 * Port publishing as on native Linux: a port published on `0.0.0.0` is reachable from outside
 * and from the server; one published on `127.0.0.1` only from the server itself. If the
 * container's app does not listen on the target port, the connection is refused (act3-34).
 */
import { simulatorMessage, type ExternalCommand } from '../shell';
import { curl, httpRequest, type HttpResult } from './exec';
import { networkOf } from './daemon';
import { hostOf } from './memory';
import type { Behaviors, DockerWorld, HttpRequest, SimEvent } from './types';

/** Where a request to a published port comes from. */
export type Origin = 'outside' | 'server';

/** Ubuntu 24.04's curl, as the apps see it in a request from the server. */
export const HOST_CURL_AGENT = 'curl/8.5.0';

export interface PublishedRequest extends Omit<HttpRequest, 'from' | 'host'> {
  /** The Host header (`prod-01.lumen.example:8080`); default `localhost:<port>`. */
  host?: string;
}

/**
 * A request to the host's `port`. `outside` (the notebook's Browser) only reaches ports published
 * on every address; `server` (the server's own shell, through `localhost`) also reaches those
 * published on `127.0.0.1`. A null response is a refused connection.
 */
export function publishedRequest(
  world: DockerWorld,
  behaviors: Behaviors,
  port: number,
  req: PublishedRequest,
  origin: Origin = 'outside',
): HttpResult {
  const refused: HttpResult = {
    world,
    response: null,
    error: `curl: (7) Failed to connect to localhost port ${port} after 0 ms: Couldn't connect to server`,
    events: [],
  };
  for (const target of world.containers) {
    if (target.state.status !== 'running') continue;
    const binding = target.config.ports.find(
      (p) =>
        p.hostPort === port &&
        p.protocol === 'tcp' &&
        (p.hostIp === '0.0.0.0' || (origin === 'server' && p.hostIp === '127.0.0.1')),
    );
    if (!binding) continue;
    // From the server itself the packets come through Docker's proxy: the app sees the
    // network's gateway as the client.
    const client =
      req.client ??
      (origin === 'server'
        ? {
            address: networkOf(world, target.config.networks[0]?.name ?? 'bridge')?.gateway ?? '',
            agent: HOST_CURL_AGENT,
          }
        : undefined);
    const result = httpRequest(world, behaviors, target, 'localhost', binding.containerPort, {
      method: req.method,
      path: req.path,
      host: req.host ?? `localhost:${port}`,
      ...(client ? { client } : {}),
    });
    return result.response ? result : { ...refused, world: result.world };
  }
  return refused;
}

/**
 * `curl` in the server's shell: `localhost`, `127.0.0.1` and `0.0.0.0` reach every published
 * port; the server's own names, those published on every address; a running container's
 * address, its port directly. Names without a dot do not resolve (only containers on a user
 * network resolve each other); the rest of the internet is outside the simulation.
 */
export function hostCurl(
  get: () => DockerWorld,
  set: (world: DockerWorld) => void,
  behaviors: Behaviors,
  events: SimEvent[] = [],
): ExternalCommand {
  return (args, _stdin, state) => {
    const result = curl(args, (host, port, req) => {
      const world = get();
      const names = hostOf(world).names;
      const hostHeader = port === 80 ? host : `${host}:${port}`;
      if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
        return withHost(
          publishedRequest(world, behaviors, port, { ...req, host: hostHeader }, 'server'),
          host,
          port,
        );
      }
      if (names.includes(host)) {
        return withHost(
          publishedRequest(world, behaviors, port, { ...req, host: hostHeader }, 'outside'),
          host,
          port,
        );
      }
      const container = world.containers.find(
        (c) => c.state.status === 'running' && c.ipAddress === host,
      );
      if (container) {
        const gateway = networkOf(world, container.config.networks[0]?.name ?? 'bridge')?.gateway;
        return withHost(
          httpRequest(world, behaviors, container, 'localhost', port, {
            ...req,
            host: hostHeader,
            client: { address: gateway ?? '', agent: HOST_CURL_AGENT },
          }),
          host,
          port,
        );
      }
      if (!host.includes('.')) {
        return {
          world,
          response: null,
          error: `curl: (6) Could not resolve host: ${host}`,
          events: [],
        };
      }
      return {
        world,
        response: null,
        error: simulatorMessage(
          `curl a ${host} todavía no está disponible: desde este servidor, probá con localhost:<puerto>`,
        ).trimEnd(),
        events: [],
      };
    });
    if (result.world) set(result.world);
    events.push(...result.events);
    return { state, stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode };
  };
}

/** curl names the host it tried in its error. */
function withHost(result: HttpResult, host: string, port: number): HttpResult {
  if (result.response || !result.error) return result;
  return {
    ...result,
    error: `curl: (7) Failed to connect to ${host} port ${port} after 0 ms: Couldn't connect to server`,
  };
}

/** `dmesg` as a user on Ubuntu 24.04 (`kernel.dmesg_restrict=1`). */
export const dmesg: ExternalCommand = (_args, _stdin, state) => ({
  state,
  stdout: '',
  stderr: 'dmesg: read kernel buffer failed: Operation not permitted\n',
  exitCode: 1,
});
