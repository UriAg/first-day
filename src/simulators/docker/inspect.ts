/**
 * `docker inspect` objects, in the field order of the Docker Engine API (v1.47).
 * They carry the fields that matter in the chapters; a real one has more (see
 * docs/architecture/simplifications.md).
 */
import { hexId, rfc3339Nano, shortId } from './format';
import { memorySwapOf } from './memory';
import { GoStringer, goMap, goNilFields } from './template';
import type { Container, DockerWorld, Image, Network } from './types';
import { configuredNetwork, endpointsOf, isPredefined } from './network-model';
import { imageOf } from './world';
import { logConfigOf } from './logs';

/** A nil Go slice: `null` in JSON, `[]` in a template (act7-net-05). */
const NIL_LIST = new GoStringer(null, '[]');
import { networkModeOf } from './daemon';

const DOCKER_ROOT = '/var/lib/docker';

function exposedPortsObject(ports: string[]): Record<string, unknown> | null {
  if (ports.length === 0) return null;
  return goMap(Object.fromEntries(ports.map((p) => [p, {}])));
}

function portBindings(container: Container) {
  const byPort: Record<string, { HostIp: string; HostPort: string }[]> = {};
  for (const b of container.config.ports) {
    const key = `${b.containerPort}/${b.protocol}`;
    (byPort[key] ??= []).push({
      HostIp: b.hostIp === '0.0.0.0' ? '' : b.hostIp,
      HostPort: String(b.hostPort),
    });
  }
  return goMap(byPort);
}

function networkPorts(container: Container) {
  if (container.state.status !== 'running') return goMap({});
  const ports: Record<string, { HostIp: string; HostPort: string }[] | null> = {};
  for (const p of container.config.exposedPorts) ports[p] = null;
  for (const b of container.config.ports) {
    const key = `${b.containerPort}/${b.protocol}`;
    const list = ports[key] ?? [];
    list.push({ HostIp: b.hostIp, HostPort: String(b.hostPort) });
    if (b.hostIp === '0.0.0.0') list.push({ HostIp: '::', HostPort: String(b.hostPort) });
    ports[key] = list;
  }
  return goMap(ports);
}

const ZERO_TIME = '0001-01-01T00:00:00Z';

/** `VOLUME` paths as the API shows them: `{"/var/lib/mysql": {}}`, or null. */
function volumesObject(paths: string[] | undefined): Record<string, unknown> | null {
  return paths?.length ? goMap(Object.fromEntries(paths.map((p) => [p, {}]))) : null;
}

export function inspectContainer(
  world: DockerWorld,
  container: Container,
): Record<string, unknown> {
  const { config, state } = container;
  const [path = '', ...args] = [...config.entrypoint, ...config.cmd];
  const running = state.status === 'running';
  const dir = `${DOCKER_ROOT}/containers/${container.id}`;
  const networks = Object.fromEntries(
    config.networks.map((n) => {
      const network = configuredNetwork(world, n);
      return [
        n.name,
        {
          IPAMConfig: null,
          Links: null,
          // No aliases (`docker run --network`, Compose 5.8.1's reconnection): Go's nil slice,
          // which a template prints `[]` (act7-net-05, -25). TODO(reference): C7-19, the JSON.
          Aliases: n.aliases.length ? n.aliases : NIL_LIST,
          MacAddress: running ? macAddress(container.ipAddress) : '',
          DriverOpts: null,
          NetworkID: n.id ?? network?.id ?? '',
          EndpointID: running ? hexId(`${container.id}/endpoint`) : '',
          Gateway: running ? (network?.gateway ?? '') : '',
          IPAddress: running ? container.ipAddress : new GoStringer('', 'invalid IP'),
          IPPrefixLen: running ? 16 : 0,
          IPv6Gateway: '',
          GlobalIPv6Address: '',
          GlobalIPv6PrefixLen: 0,
          // The default bridge has no embedded DNS: no names. TODO(reference): a bridge capture.
          DNSNames:
            running && !isPredefined(n.name) && n.dnsNames?.length !== 0
              ? (n.dnsNames ?? [
                  container.name,
                  ...n.aliases.filter((a) => a !== container.name),
                  shortId(container.id),
                ])
              : NIL_LIST,
        },
      ];
    }),
  );

  const result: Record<string, unknown> = {
    Id: container.id,
    Created: rfc3339Nano(container.created, 1),
    Path: path,
    Args: args,
    State: goNilFields(
      {
        Status: state.status,
        Running: running || state.status === 'restarting',
        Paused: state.status === 'paused',
        Restarting: state.status === 'restarting',
        OOMKilled: state.oomKilled,
        Dead: state.status === 'dead',
        Pid: running ? state.pid : 0,
        ExitCode: state.exitCode,
        Error: '',
        StartedAt: state.startedAt ? rfc3339Nano(state.startedAt, 2) : ZERO_TIME,
        FinishedAt: state.finishedAt ? rfc3339Nano(state.finishedAt, 3) : ZERO_TIME,
        ...(state.health
          ? {
              Health: {
                Status: state.health,
                FailingStreak: state.failingStreak ?? 0,
                Log: (state.healthLog ?? []).map((p, n) => ({
                  Start: rfc3339Nano(p.start, 10 + n),
                  End: rfc3339Nano(p.end, 20 + n),
                  ExitCode: p.exitCode,
                  Output: p.output,
                })),
              },
            }
          : {}),
      },
      state.health ? [] : ['Health'],
    ),
    Image: `sha256:${container.imageId}`,
    ResolvConfPath: `${dir}/resolv.conf`,
    HostnamePath: `${dir}/hostname`,
    HostsPath: `${dir}/hosts`,
    LogPath: `${dir}/${container.id}-json.log`,
    Name: `/${container.name}`,
    RestartCount: state.restartCount,
    Driver: 'overlay2',
    Platform: 'linux',
    MountLabel: '',
    ProcessLabel: '',
    AppArmorProfile: 'docker-default',
    ExecIDs: null,
    HostConfig: {
      Binds: config.mounts
        .filter((m) => m.type === 'bind')
        .map((m) => `${m.name}:${m.destination}`),
      ContainerIDFile: '',
      LogConfig: {
        Type: logConfigOf(container).type,
        Config: goMap(logConfigOf(container).config),
      },
      NetworkMode: networkModeOf(config),
      PortBindings: portBindings(container),
      RestartPolicy: {
        Name: config.restartPolicy.name,
        MaximumRetryCount: config.restartPolicy.maximumRetryCount,
      },
      AutoRemove: config.autoRemove ?? false,
      VolumeDriver: '',
      VolumesFrom: null,
      Privileged: false,
      PublishAllPorts: false,
      ReadonlyRootfs: false,
      ShmSize: 67108864,
      Runtime: 'runc',
      Memory: config.memoryLimit,
      MemorySwap: memorySwapOf(container),
      NanoCpus: 0,
      CpuShares: 0,
    },
    // The daemon keeps mounts in a map: sorted by destination here, so the order is stable
    // (act6-06 shows the bind at /docker-entrypoint-initdb.d before /var/lib/mysql).
    Mounts: [...config.mounts]
      .sort((a, b) => (a.destination < b.destination ? -1 : a.destination > b.destination ? 1 : 0))
      .map((m) =>
        m.type === 'volume'
          ? {
              Type: 'volume',
              Name: m.name,
              Source: `${DOCKER_ROOT}/volumes/${m.name}/_data`,
              Destination: m.destination,
              Driver: 'local',
              Mode: m.mode ?? '',
              RW: !m.readOnly,
              Propagation: '',
            }
          : {
              Type: 'bind',
              Source: m.name,
              Destination: m.destination,
              Mode: m.mode ?? (m.readOnly ? 'ro' : 'rw'),
              RW: !m.readOnly,
              Propagation: 'rprivate',
            },
      ),
    Config: {
      Hostname: shortId(container.id),
      Domainname: '',
      User: config.user,
      AttachStdin: false,
      AttachStdout: true,
      AttachStderr: true,
      ExposedPorts: exposedPortsObject(config.exposedPorts),
      Tty: false,
      OpenStdin: false,
      StdinOnce: false,
      Env: config.env,
      Cmd: config.cmd.length ? config.cmd : null,
      ...(config.healthcheck
        ? {
            Healthcheck: {
              Test: config.healthcheck.test,
              Interval: config.healthcheck.interval,
              Timeout: config.healthcheck.timeout,
              Retries: config.healthcheck.retries,
            },
          }
        : {}),
      Image: container.image,
      Volumes: volumesObject(imageOf(world, container)?.config.volumes),
      WorkingDir: config.workingDir,
      Entrypoint: config.entrypoint.length ? config.entrypoint : null,
      OnBuild: null,
      Labels: goMap(config.labels),
    },
    NetworkSettings: {
      Bridge: '',
      SandboxID: running ? hexId(`${container.id}/sandbox`) : '',
      SandboxKey: running
        ? `/var/run/docker/netns/${hexId(`${container.id}/netns`).slice(0, 12)}`
        : '',
      Ports: networkPorts(container),
      HairpinMode: false,
      LinkLocalIPv6Address: '',
      LinkLocalIPv6PrefixLen: 0,
      SecondaryIPAddresses: null,
      SecondaryIPv6Addresses: null,
      EndpointID: '',
      Gateway: '',
      GlobalIPv6Address: '',
      GlobalIPv6PrefixLen: 0,
      IPAddress: '',
      IPPrefixLen: 0,
      IPv6Gateway: '',
      MacAddress: '',
      Networks: goMap(networks),
    },
  };
  return result;
}

/** Docker derives the MAC of a container from its IPv4 address: 02:42:ac:12:00:03. */
function macAddress(ip: string): string {
  const bytes = ip.split('.').map((n) => Number(n).toString(16).padStart(2, '0'));
  return ['02', '42', ...bytes].join(':');
}

export function inspectImage(image: Image): Record<string, unknown> {
  const { config } = image;
  return {
    Id: `sha256:${image.id}`,
    RepoTags: image.tags,
    RepoDigests: [],
    Parent: '',
    Comment: 'buildkit.dockerfile.v0',
    Created: rfc3339Nano(image.created, 4),
    DockerVersion: '',
    Author: '',
    Config: {
      Hostname: '',
      Domainname: '',
      User: config.user,
      AttachStdin: false,
      AttachStdout: false,
      AttachStderr: false,
      ExposedPorts: exposedPortsObject(config.exposedPorts),
      Tty: false,
      OpenStdin: false,
      StdinOnce: false,
      Env: config.env,
      Cmd: config.cmd,
      Image: '',
      Volumes: volumesObject(config.volumes),
      WorkingDir: config.workingDir,
      Entrypoint: config.entrypoint.length ? config.entrypoint : null,
      OnBuild: null,
      Labels: Object.keys(config.labels).length ? goMap(config.labels) : null,
    },
    Architecture: image.architecture,
    Os: image.os,
    Size: image.size,
    GraphDriver: {
      Data: {
        MergedDir: `${DOCKER_ROOT}/overlay2/${hexId(`${image.id}/layer`)}/merged`,
        UpperDir: `${DOCKER_ROOT}/overlay2/${hexId(`${image.id}/layer`)}/diff`,
        WorkDir: `${DOCKER_ROOT}/overlay2/${hexId(`${image.id}/layer`)}/work`,
      },
      Name: 'overlay2',
    },
    RootFS: {
      Type: 'layers',
      Layers: [0, 1, 2, 3].map((i) => `sha256:${hexId(`${image.id}/rootfs/${i}`)}`),
    },
    Metadata: { LastTagTime: ZERO_TIME },
  };
}

export function inspectNetwork(world: DockerWorld, network: Network): Record<string, unknown> {
  const containers = endpointsOf(world, network.name);
  const bits = network.subnet.split('/')[1] ?? '16';
  return {
    Name: network.name,
    Id: network.id,
    Created: rfc3339Nano(network.created, 5),
    Scope: 'local',
    Driver: network.driver,
    EnableIPv6: false,
    IPAM: {
      Driver: 'default',
      Options: null,
      Config: network.subnet ? [{ Subnet: network.subnet, Gateway: network.gateway }] : [],
    },
    Internal: false,
    Attachable: false,
    Ingress: false,
    ConfigFrom: { Network: '' },
    ConfigOnly: false,
    Containers: goMap(
      Object.fromEntries(
        containers.map((c) => [
          c.id,
          {
            Name: c.name,
            EndpointID: hexId(`${c.id}/endpoint`),
            MacAddress: macAddress(c.ipAddress),
            IPv4Address: `${c.ipAddress}/${bits}`,
            IPv6Address: '',
          },
        ]),
      ),
    ),
    Options: goMap({}),
    Labels: goMap(network.labels),
  };
}
