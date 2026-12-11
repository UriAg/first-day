/**
 * Act 8 on Lumen's Map. Source of truth: chapters/docker/script.md, "The Map in Act 8". Each piece
 * appears when the user discovers it (layer `act8`, from the act's start), on prod-01:
 *
 * - The disk meter on the host's frame, from the first `df`: one "usado" segment and the free
 *   part. `docker system df` splits out images, containers, volumes and the build cache; what is
 *   still not explained is hatched ("sin explicar"). A measured log adds "logs" (its visible
 *   files) and the system's share. A log removed by hand while Docker writes it stays hatched:
 *   `df` counts it, nobody can see it. The free part shrinks live.
 * - Log badges on each box whose log was measured, red while it is big; after M8.2
 *   (`act8-logs`), "rota · 10m × 3" on the boxes that rotate.
 * - The envelopes of the four services Lucía edits (M8.2): what runs against what an `up -d`
 *   would start (`LOG_LEVEL`, `logging`), red until the recreation.
 * - The build-cache block on the bench, from `system df` or a `builder prune`; it shrinks.
 * - Rollback pins on the images the convention keeps, after M8.3 (`act8-pins`).
 * - The orphan cylinder, once listed, fades when it is removed.
 */
import {
  cacheRecords,
  diskStatus,
  imageUsage,
  layerBytes,
  logFilesOf,
  visibleLogBytes,
  volumeSize,
  type Container,
  type DockerWorld,
} from '../../simulators/docker';
import type {
  MapEnvelope,
  MapEnvelopeRow,
  MapFrame,
  MapGauge,
  MapGaugeSegment,
  MapNode,
} from '../../engine';
import { KEEP_SET, gb, orphanOf, rotates } from './acts/act8';
import { readFile } from './world/effects';
import type { VirtualFS } from '../../simulators/shell';
import type { LumenEvent } from './events';
import type { MapProgress } from './mapEnvelope';

const COMPOSE = '/srv/lumen/compose.yaml';
const COLUMN = 206;
const ROW = { volumes: 420 };
const SERVICES = ['api', 'worker', 'web', 'recos'];
/** Above this a log is the problem (the API's on debug: gigabytes). */
const BIG_LOG = 1e9;
const DATA_IMAGES = ['mysql:8.0', 'redis:7.2'];

export interface Act8Input {
  world: DockerWorld;
  /** This host's events (`eventsOn`). */
  events: readonly LumenEvent[];
  layers: ReadonlySet<string>;
  fs: VirtualFS;
  progress?: MapProgress;
}

const has = (events: readonly LumenEvent[], type: LumenEvent['type']) =>
  events.some((e) => e.type === type);

/** Bytes of a container's log files that `ls` and `du` can see. */
function visibleLog(c: Container): number {
  const rotated = (logFilesOf(c).rotated ?? []).reduce((n, f) => n + f.size, 0);
  return rotated + (visibleLogBytes(c) ?? 0);
}

/**
 * The disk meter, once a `df` ran on this host (undefined before, or without a disk model). The
 * size as `df -h` gives it ("20G", binary); the parts as `docker system df` and Lucía say them.
 */
export function diskGauge({
  world,
  events,
}: Pick<Act8Input, 'world' | 'events'>): MapGauge | undefined {
  const status = diskStatus(world);
  if (!status || !has(events, 'disk.df')) return undefined;
  const { disk, used, free } = status;
  const segments: MapGaugeSegment[] = [];
  const add = (label: string, value: number, extra: Partial<MapGaugeSegment> = {}) => {
    if (value > 0) segments.push({ label, value, text: gb(value), ...extra });
  };
  let explained = 0;
  if (has(events, 'disk.system-df')) {
    const images = imageUsage(world).total;
    const containers = world.containers.reduce((n, c) => n + layerBytes(c), 0);
    const volumes = world.volumes.reduce((n, v) => n + volumeSize(world, v.name), 0);
    const cache = cacheRecords(world).reduce((n, r) => n + r.layer.size, 0);
    add('imágenes', images);
    add('contenedores', containers);
    add('volúmenes', volumes);
    add('caché de build', cache);
    explained += images + containers + volumes + cache;
  }
  const measured = new Set(events.flatMap((e) => (e.type === 'disk.log-measured' ? [e.name] : [])));
  const logged = world.containers.filter((c) => measured.has(c.name));
  if (logged.length) {
    const logs = logged.reduce((n, c) => n + visibleLog(c), 0);
    add('logs', logs, { tone: logs > BIG_LOG ? 'error' : 'warn' });
    add('sistema', disk.system + disk.files, { tone: 'muted' });
    explained += logs + disk.system + disk.files;
  }
  if (segments.length === 0) {
    add('usado', used, { tone: 'muted' });
  } else {
    add('sin explicar', Math.max(0, used - explained), { hatched: true, tone: 'warn' });
  }
  return {
    label: `Disco · ${Math.round(disk.size / 2 ** 30)} GB`,
    total: disk.size,
    segments,
    free: `${gb(free)} libres`,
  };
}

/** The block of a service in a compose file (its indented lines). */
function serviceBlock(content: string, service: string): string {
  const lines = content.split('\n');
  const start = lines.findIndex((l) => l === `  ${service}:`);
  if (start < 0) return '';
  const end = lines.findIndex((l, i) => i > start && /^ {0,2}\S/.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n');
}

const rotationText = (size?: string, files?: string) =>
  size ? `${size} × ${files ?? '1'}` : 'sin límite';

function envelopeRows(c: Container, block: string, withLevel: boolean): MapEnvelopeRow[] {
  const rows: MapEnvelopeRow[] = [];
  if (withLevel) {
    const running = c.config.env.find((e) => e.startsWith('LOG_LEVEL='))?.slice(10) ?? '—';
    const file = /^ {6}LOG_LEVEL:\s*["']?([^"'\s]+)/m.exec(block)?.[1] ?? '—';
    rows.push({ name: 'LOG_LEVEL', left: running, right: file, differs: running !== file });
  }
  const options = c.config.logConfig?.config ?? {};
  const running = rotationText(options['max-size'], options['max-file']);
  const size = /max-size:\s*["']?(\w+)/.exec(block)?.[1];
  const files = /max-file:\s*["']?(\d+)/.exec(block)?.[1];
  const file = rotationText(size, files);
  rows.push({ name: 'logging', left: running, right: file, differs: running !== file });
  return rows;
}

export function act8Pieces(
  { world, events, layers, fs, progress }: Act8Input,
  nodes: MapNode[],
  frames: MapFrame[],
): MapEnvelope[] {
  const byName = (name: string) => world.containers.find((c) => c.name === name);

  // --- Log badges: the measured logs, and rotation after M8.2 ---
  const measured = new Set(events.flatMap((e) => (e.type === 'disk.log-measured' ? [e.id] : [])));
  for (const c of world.containers) {
    const node = nodes.find((n) => n.id === c.name);
    if (!node) continue;
    const badges = node.badges ?? [];
    if (measured.has(c.id)) {
      const visible = visibleLogBytes(c);
      if (visible === undefined) {
        badges.push({
          icon: 'log borrado · Docker lo sigue escribiendo',
          label: 'el archivo se borró, pero el daemon lo tiene abierto: el espacio no vuelve',
          tone: 'error',
        });
      } else {
        const bytes = visibleLog(c);
        badges.push({
          icon: `log · ${gb(bytes)}`,
          label: 'tamaño del log del contenedor',
          tone: bytes > BIG_LOG ? 'error' : 'muted',
        });
      }
    }
    if (layers.has('act8-logs') && rotates(c)) {
      const options = c.config.logConfig?.config ?? {};
      const text = `rota · ${rotationText(options['max-size'], options['max-file'])}`;
      badges.push({ icon: text, label: 'el log rota: no crece sin límite', tone: 'ok' });
    }
    if (badges.length) node.badges = badges;
  }

  // --- The envelopes of Lucía's edit (M8.2) ---
  const envelopes: MapEnvelope[] = [];
  const compose = readFile(fs, COMPOSE);
  if (compose !== undefined && /max-size:/.test(compose)) {
    for (const service of SERVICES) {
      const c = byName(`lumen-${service}`);
      if (!c || !nodes.some((n) => n.id === c.name)) continue;
      const rows = envelopeRows(c, serviceBlock(compose, service), service === 'api');
      const differs = rows.some((r) => r.differs);
      envelopes.push({
        node: c.name,
        title: `Configuración de \`${c.name}\``,
        columns: ['Lo que corre', 'Lo que levantaría un `up -d`'],
        rows,
        ...(differs
          ? { caption: 'El `compose.yaml` cambió; el contenedor, no: hasta que se recree.' }
          : {}),
        open: differs,
      });
    }
  }

  // --- The build cache on the bench ---
  const cacheSeen = events.some(
    (e) => e.type === 'disk.system-df' || e.type === 'build-cache.pruned',
  );
  if (cacheSeen) {
    const size = (w: DockerWorld) => cacheRecords(w).reduce((n, r) => n + r.layer.size, 0);
    const bytes = size(world);
    const max = Math.max(bytes, progress ? size(progress.initial) : 0);
    const bench = frames.find((f) => f.id === 'bench');
    const anchor = nodes.find((n) => bench?.nodes.includes(n.id));
    const right = Math.max(
      anchor?.x ?? 0,
      ...nodes.filter((n) => bench?.nodes.includes(n.id)).map((n) => n.x),
    );
    nodes.push({
      id: 'bench:build-cache',
      kind: 'file',
      label: 'caché de build',
      detail: gb(bytes),
      tone: bytes > 0 ? 'ok' : 'muted',
      meter: { label: `caché de build · ${gb(bytes)}`, value: bytes, max, tone: 'warn' },
      x: anchor ? right + COLUMN : 0,
      y: anchor?.y ?? -360,
    });
    if (bench) bench.nodes.push('bench:build-cache');
  }

  // --- Rollback pins: never before M8.3 closes ---
  if (layers.has('act8-pins')) {
    for (const image of world.images) {
      const kept = image.tags.some((t) => KEEP_SET.includes(t) && !DATA_IMAGES.includes(t));
      const node = nodes.find((n) => n.id === `image:${image.id}`);
      if (!kept || !node) continue;
      node.badges = [
        ...(node.badges ?? []),
        { icon: '📌 para volver', label: 'la guardamos para volver atrás', tone: 'ok' },
      ];
    }
  }

  // --- The orphan cylinder fades once removed ---
  const orphan = progress ? orphanOf(progress.initial) : undefined;
  const listed = events.some(
    (e) => e.type === 'shell.line' && /\bdocker\s+volume\s+ls\b/.test(e.line),
  );
  if (orphan && listed && !world.volumes.some((v) => v.name === orphan)) {
    const shelf = nodes.filter((n) => n.y === ROW.volumes).map((n) => n.x);
    nodes.push({
      id: `gone:${orphan}`,
      kind: 'volume',
      label: 'anónimo · sin contenedor',
      detail: orphan.slice(0, 12),
      note: 'borrado',
      struck: true,
      tone: 'muted',
      x: (shelf.length ? Math.max(...shelf) : 0) + COLUMN,
      y: ROW.volumes,
    });
  }

  return envelopes;
}
