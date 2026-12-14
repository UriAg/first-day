/**
 * Act 6 on Lumen's Map. Source of truth: chapters/docker/script.md, "The Map in Act 6". Each piece
 * appears when the user discovers it with a command, on the host the Map shows (layer `storage`,
 * from Act 6 on).
 *
 * - Two servers: the Map draws one host at a time (the Terminal's, or the switch's), with that
 *   host's discoveries only (`eventsOn`).
 * - The storage shelf: volume cylinders (named, or "anónimo · a3f9") and bind folders, joined to
 *   the boxes that mount them by dashed edges labelled with the path inside, once a `.Mounts` read
 *   showed them. A `docker volume inspect` adds the volume's age.
 * - A fresh start: the chip "arrancó de cero" on staging's `lumen-db` after M6.1's question 1.
 * - The ghost volume (staging-01, after M6.1's question 2 and Nico's line): yesterday's
 *   `lumen_dbdata`.
 * - Files on the server: `/srv/backups` and each dump written on the host, with its size and an
 *   arrow "mysqldump" from the database's box; empty or tainted dumps greyed with what is wrong.
 *   A dump inside a container is a red chip on that box; one in a volume, on its cylinder.
 * - The restore test: an arrow "restaurado" from the dump to the box it was restored into, and the
 *   orders count the Terminal showed inside a box.
 */
import { humanDuration, volumeFiles, type DockerWorld } from '../../simulators/docker';
import { nodeAt, type VirtualFS } from '../../simulators/shell';
import type { MapBadge, MapEdge, MapNode } from '../../engine';
import { M61_REPORT, M61_VOLUME } from './acts/act6';
import {
  countShown,
  dumpsOn,
  execTarget,
  isDumpText,
  layerDumps,
  lineHost,
  writtenPaths,
  type Dump,
  type HostKey,
} from './acts/servers';
import { shown } from './acts/images';
import type { LumenEvent } from './events';
import type { MapProgress } from './mapProgress';

const HOME = '/home/dev';
const BACKUPS = '/srv/backups';
const ROW = { volumes: 420, files: 560 };
const COLUMN = 206;

/** The events of the lines that ran on `key` (and what the world did meanwhile, on prod-01). */
export function eventsOn(events: readonly LumenEvent[], key: HostKey): LumenEvent[] {
  let host: HostKey = 'prod';
  const out: LumenEvent[] = [];
  for (const e of events) {
    if (e.type === 'shell.line') host = lineHost(e) ?? 'prod';
    if (host === key) out.push(e);
  }
  return out;
}

/** The hosts the user reached in the act's events, prod-01 first. */
export function hostsReached(events: readonly LumenEvent[]): HostKey[] {
  const staging = events.some(
    (e) =>
      e.type === 'shell.line' &&
      (lineHost(e) === 'staging' ||
        (e.place === 'notebook' &&
          e.exitCode === 0 &&
          /^\s*ssh\s+(\S+@)?staging-01(\s|$)/.test(e.line))),
  );
  return staging ? ['prod', 'staging'] : ['prod'];
}

export interface Act6Input {
  world: DockerWorld;
  /** The events of this host (`eventsOn`). */
  events: readonly LumenEvent[];
  host: HostKey;
  /** The host's disk. */
  fs: VirtualFS;
  progress?: MapProgress;
}

const outputs = (events: readonly LumenEvent[]) =>
  events.flatMap((e) =>
    e.type === 'terminal.output' && e.line !== null ? [{ line: e.line, text: shown(e) }] : [],
  );

const anonymousLabel = (name: string) => `anónimo · ${name.slice(0, 4)}`;

function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const k = bytes / 1024;
  if (k < 1024) return `${k.toFixed(k < 10 ? 1 : 0)}K`;
  const m = k / 1024;
  return `${m.toFixed(m < 10 ? 1 : 0)}M`;
}

export function act6Pieces(
  { world, events, host, fs, progress }: Act6Input,
  nodes: MapNode[],
  edges: MapEdge[],
): void {
  const seen = outputs(events);
  const boxes = new Set(nodes.filter((n) => n.kind === 'container').map((n) => n.id));

  // --- The shelf: volume labels, ages, and the mounts a `.Mounts` read showed ---
  // A `.Mounts` read, or (staging's `lumen-db` only) the `volumes:` lines of its `compose.yaml`.
  const mountsRead = (name: string) =>
    seen.some((o) => o.text.includes('"Destination"') && o.line.includes(name)) ||
    (host === 'staging' &&
      name === 'lumen-db' &&
      seen.some((o) => o.text.includes('./seed:/docker-entrypoint-initdb.d:ro')));
  for (const node of nodes) {
    if (node.kind !== 'volume') continue;
    const volume = world.volumes.find((v) => `volume:${v.name}` === node.id);
    if (!volume) continue;
    if (volume.labels['com.docker.volume.anonymous'] !== undefined) {
      node.label = anonymousLabel(volume.name);
    }
    const inspected = seen.some(
      (o) => o.text.includes(`"Name": "${volume.name}"`) && o.text.includes('"CreatedAt"'),
    );
    // A dump written under `/var/lib/mysql` goes with the volume (D206).
    if (volumeFiles(world, volume.name).some(({ file }) => isDumpText(file.content))) {
      const chip = 'backup · se va con el volumen';
      node.badges = [...(node.badges ?? []), { icon: chip, label: chip, tone: 'error' }];
    }
    if (inspected) {
      node.badges = [
        ...(node.badges ?? []),
        {
          icon: `creado hace ${humanDuration(world.now - volume.created)}`,
          label: 'edad del volumen',
          tone: 'muted',
        },
      ];
    }
  }
  for (const c of world.containers) {
    if (!boxes.has(c.name) || !mountsRead(c.name)) continue;
    for (const m of c.config.mounts) {
      if (m.type === 'volume') {
        const target = `volume:${m.name}`;
        if (!nodes.some((n) => n.id === target)) {
          const owner = nodes.find((n) => n.id === c.name);
          nodes.push({
            id: target,
            kind: 'volume',
            label: m.name.length === 64 ? anonymousLabel(m.name) : m.name,
            x: owner?.x ?? 0,
            y: ROW.volumes,
          });
        }
        const id = `volume:${c.name}`;
        const existing = edges.find((e) => e.id === id && e.to === target);
        if (existing) {
          existing.label = m.destination;
          existing.dashed = true;
        } else {
          edges.push({
            id: `mount:${c.name}:${m.destination}`,
            from: c.name,
            to: target,
            kind: 'volume',
            label: m.destination,
            dashed: true,
          });
        }
      } else if (m.type === 'bind') {
        const folder = `bind:${m.name}`;
        if (!nodes.some((n) => n.id === folder)) {
          const owner = nodes.find((n) => n.id === c.name);
          nodes.push({
            id: folder,
            kind: 'file',
            label: m.name,
            detail: 'carpeta del server',
            x: (owner?.x ?? 0) + COLUMN,
            y: ROW.volumes,
          });
        }
        edges.push({
          id: `mount:${c.name}:${m.destination}`,
          from: c.name,
          to: folder,
          kind: 'volume',
          label: m.readOnly ? `${m.destination} · solo lectura` : m.destination,
          dashed: true,
        });
      }
    }
  }

  // --- A fresh start: what the user reported from the logs (M6.1's question 1, D198) ---
  const db = nodes.find((n) => n.id === 'lumen-db');
  if (host === 'staging' && db && progress?.answers[M61_REPORT] !== undefined) {
    const chip = 'arrancó de cero · hoy temprano';
    db.badges = [...(db.badges ?? []), { icon: chip, label: chip, tone: 'muted' }];
  }

  // --- The ghost volume: yesterday's database on staging, gone with `down -v` (Nico's line) ---
  if (host === 'staging' && progress?.answers[M61_VOLUME] !== undefined) {
    // Right of everything on the shelf (the bind folders included), so nothing overlaps it.
    const shelf = nodes.filter((n) => n.y === ROW.volumes).map((n) => n.x);
    const current = nodes.find((n) => n.id === 'volume:lumen_dbdata');
    nodes.push({
      id: 'ghost:lumen_dbdata',
      kind: 'volume',
      label: 'lumen_dbdata de ayer',
      detail: 'borrado por down -v',
      struck: true,
      tone: 'muted',
      badges: [{ icon: '30 pedidos', label: 'los pedidos de Caro', tone: 'muted' }],
      x: Math.max(current?.x ?? 5 * COLUMN, ...shelf) + COLUMN,
      y: ROW.volumes,
    });
  }

  // --- Files on the server: /srv/backups and the dumps written there ---
  const dumpLines = events.filter(
    (e): e is Extract<LumenEvent, { type: 'shell.line' }> =>
      e.type === 'shell.line' && e.line.includes('mysqldump'),
  );
  const written = new Set(
    dumpLines.flatMap((e) => writtenPaths(e.line, e.place === 'notebook' ? HOME : e.cwd)),
  );
  const dumps: Dump[] = dumpsOn(fs)
    .filter((d) => written.has(d.path))
    .sort((a, b) => a.mtime - b.mtime);
  const empty = [...written].filter((p) => {
    const n = nodeAt(fs, p);
    return n?.kind === 'file' && n.content === '' && (n.size ?? 0) === 0;
  });
  const listedBackups = events.some(
    (e) => e.type === 'shell.line' && /\bls\b/.test(e.line) && e.line.includes(BACKUPS),
  );
  if (listedBackups || dumps.length > 0 || empty.length > 0) {
    nodes.push({
      id: `file:${BACKUPS}`,
      kind: 'file',
      label: BACKUPS,
      detail: 'Archivos del servidor',
      x: 0,
      y: ROW.files,
    });
  }
  const database = world.containers.find(
    (c) => c.config.labels['com.docker.compose.service'] === 'db',
  );
  let column = 1;
  const fileNode = (path: string) => `dump:${path}`;
  for (const d of dumps) {
    const tainted = d.info.validity === 'tainted';
    nodes.push({
      id: fileNode(d.path),
      kind: 'file',
      label: d.path.split('/').pop() ?? d.path,
      detail: `${sizeText(d.size)} · ${d.path.slice(0, d.path.lastIndexOf('/')) || '/'}`,
      tone: d.info.validity === 'valid' ? 'ok' : 'muted',
      ...(tainted ? { note: 'tiene un warning en la línea 1' } : {}),
      x: column++ * COLUMN,
      y: ROW.files,
    });
    // One arrow, to the newest dump: the older ones came the same way.
    if (database && boxes.has(database.name) && d === dumps.at(-1)) {
      edges.push({
        id: `mysqldump:${d.path}`,
        from: database.name,
        to: fileNode(d.path),
        kind: 'link',
        label: 'mysqldump',
      });
    }
  }
  for (const path of empty) {
    nodes.push({
      id: fileNode(path),
      kind: 'file',
      label: path.split('/').pop() ?? path,
      detail: `0 B · ${path.slice(0, path.lastIndexOf('/')) || '/'}`,
      tone: 'muted',
      note: 'vacío',
      x: column++ * COLUMN,
      y: ROW.files,
    });
  }

  // --- A dump inside a container: it goes with the container ---
  for (const c of world.containers) {
    const node = nodes.find((n) => n.id === c.name);
    if (!node || layerDumps(c).length === 0) continue;
    const chip: MapBadge = { icon: 'backup · se va con el contenedor', label: '', tone: 'error' };
    chip.label = chip.icon;
    node.badges = [...(node.badges ?? []), chip];
  }

  // --- The restore test: the arrow from the dump, and the counts seen inside each box ---
  const valid = dumps.filter((d) => d.info.validity === 'valid');
  const source = valid.at(-1);
  for (const e of events) {
    if (e.type !== 'mysql.restored' || !e.ok || !source || !boxes.has(e.container)) continue;
    const id = `restored:${e.container}`;
    if (edges.some((x) => x.id === id)) continue;
    edges.push({
      id,
      from: fileNode(source.path),
      to: e.container,
      kind: 'link',
      label: 'restaurado',
      tone: 'ok',
    });
  }
  const counts = new Map<string, number>();
  for (const o of seen) {
    const value = countShown(o.text);
    const target = value === undefined ? undefined : execTarget(o.line, world);
    if (value !== undefined && target) counts.set(target.name, value);
  }
  for (const [name, value] of counts) {
    const node = nodes.find((n) => n.id === name);
    if (!node) continue;
    node.badges = [
      ...(node.badges ?? []),
      { icon: `pedidos: ${value}`, label: 'pedidos contados', tone: 'ok' },
    ];
  }
}
