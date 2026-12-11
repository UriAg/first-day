/**
 * The Map's contract. What the Map draws: plain data, built by each chapter from its world and its progress. The
 * component only lays it out and animates it; it knows nothing about Docker or Lumen.
 */

export type MapNodeKind =
  | 'client'
  | 'port'
  | 'container'
  | 'image'
  | 'network'
  | 'volume'
  /** A file of the host that configures boxes (a Compose project's `.env`). */
  | 'file'
  /** Something outside the machine that boxes talk to (a mail server): drawn at the edge. */
  | 'external'
  /** An image's layers, one bar each (its `stack`), drawn over the image it belongs to. */
  | 'layers';

/** How a box reads at a glance. */
export type MapTone = 'ok' | 'muted' | 'warn' | 'error';

export interface MapBadge {
  /** Short symbol shown in the box. */
  icon: string;
  /** What it means, for the tooltip and screen readers. */
  label: string;
  tone?: MapTone;
  /** A short flash on the badge with a label ("reset"), replayed each time `seq` changes. */
  flash?: { label: string; seq: number };
}

/** A bar inside a box (memory used): `value` of `max`; without `max`, a bar with no limit mark. */
export interface MapMeter {
  label: string;
  value: number;
  max?: number;
  tone?: MapTone;
  /** A thin tick at an earlier measurement of the same run (two snapshots), on the same scale. */
  ghost?: number;
  /** A chip with the change between the two snapshots ("+22 MiB en 1 min"). */
  chip?: string;
  /**
   * The scale when there is no limit mark (`max`): the bar is drawn against it with no end mark,
   * so a box without a ceiling still shows how much of the machine it takes.
   */
  scale?: number;
}

/** One bar of a layer stack: a layer, labelled with the instruction that made it. */
export interface MapStackBar {
  label: string;
  /** Short note at its end ("caché · hace 3 semanas", "nueva"). */
  note?: string;
  /** `muted`: reused from the cache; `ok`: new; `error`: holds something it should not. */
  tone?: MapTone;
  /** A chip pinned to the bar (".env · contraseñas"). */
  chip?: string;
}

/** Width of a box: a stack is wider, for its instructions; every other box is the same size. */
export const boxWidth = (node: Pick<MapNode, 'stack'>): number => (node.stack ? 280 : 176);

/** Height of a box: a stack grows with its bars; every other box is the same size. */
export const boxHeight = (node: Pick<MapNode, 'stack'>): number =>
  node.stack ? Math.max(112, 58 + 19 * node.stack.length) : 112;

export interface MapNode {
  id: string;
  kind: MapNodeKind;
  label: string;
  /** Second line: state, ports, tags. */
  detail?: string;
  /** A short note under the box ("tarea de una sola vez"). */
  note?: string;
  tone?: MapTone;
  badges?: MapBadge[];
  /** A one-off pulse with a short label ("Reiniciado: mismo ID"), replayed each time `seq` changes. */
  pulse?: { label: string; seq: number };
  /** A bar inside the box (memory used against its limit). */
  meter?: MapMeter;
  /**
   * A one-off explosion: a red flash with a label ("OOM · SIGKILL (137)") that empties the meter,
   * replayed each time `seq` changes.
   */
  burst?: { label: string; seq: number };
  /** The box blinks (red and yellow) while this holds: a container that keeps coming back. */
  blink?: boolean;
  /** A live countdown under the box ("próximo intento en 41 s"), recomputed on each tick. */
  countdown?: string;
  /** The label crossed out: the thing is there but does not count ("no entra: .dockerignore"). */
  struck?: boolean;
  /** Bars inside the box, oldest at the bottom (a `layers` box). */
  stack?: MapStackBar[];
  x: number;
  y: number;
}

export interface MapEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  /**
   * `image`: the image a container was created from; `link`: one talks to the other; `config`: a
   * file gives a box part of its configuration (drawn dashed).
   */
  kind: 'image' | 'link' | 'volume' | 'traffic' | 'config';
  /** Which sides it leaves and enters by; each kind has its own default. */
  route?: 'down' | 'side' | 'under' | 'up';
  /** Colors the edge (a red wire to a port that could not be taken). */
  tone?: MapTone;
  /** Drawn dashed (besides `config` edges, which always are). */
  dashed?: boolean;
  /** Dots travel along the edge each time this count changes (messages through a queue). */
  flow?: number;
}

/** A labeled frame drawn around some nodes (a Compose project). */
export interface MapFrame {
  id: string;
  label: string;
  nodes: string[];
  /**
   * `network` frames are drawn tighter and in blue; `project` frames wrap a project; a `host`
   * frame is the machine: it wraps everything on it, with its published ports (`port` nodes) as
   * sockets on its edge, and leaves `client` and `external` nodes outside.
   */
  kind: 'network' | 'project' | 'host';
  /** Bars under the frame's label (a host's memory, its disk), split by what takes them. */
  gauges?: MapGauge[];
}

/** One part of a gauge; `hatched` marks a part nobody has explained yet. */
export interface MapGaugeSegment {
  label: string;
  value: number;
  /** The value as the bar says it ("8.4 GB"). */
  text: string;
  tone?: MapTone;
  hatched?: boolean;
  /** Taken, but given back when something needs it (a disk cache): drawn light. */
  reclaimable?: boolean;
}

/** A horizontal bar of `total`, its segments left to right; what they leave is free. */
export interface MapGauge {
  label: string;
  total: number;
  segments: MapGaugeSegment[];
  /** What is left, as the bar says it ("312 MB libres"). */
  free: string;
  /** A thin line across the bar at `value` with its label ("techos: 3.1 GB"). */
  marker?: { value: number; label: string };
  /**
   * A past moment the bar can replay, dimmed (the 14:52 kill): its segments are shown for a few
   * seconds each time `seq` changes, and a chip with `label` replays it on demand.
   */
  replay?: { seq: number; label: string; segments: MapGaugeSegment[]; free: string };
}

/** A file next to the map whose entries point at boxes (the services of a compose.yaml). */
export interface MapLegend {
  title: string;
  items: { id: string; label: string; detail?: string; nodes: string[] }[];
}

export interface MapModel {
  nodes: MapNode[];
  edges: MapEdge[];
  frames: MapFrame[];
  /** Picking one of its items highlights its boxes. */
  legend?: MapLegend;
  /**
   * Edges of the last request, animated once per `seq`. `flash` marks one hop with the outcome
   * (a red "500" on the hop that failed, a green "201" on a purchase that went through).
   */
  traffic?: {
    seq: number;
    edges: string[];
    flash?: { edge: string; label: string; tone: MapTone };
  };
}
