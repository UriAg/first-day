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
  | 'file';

/** How a box reads at a glance. */
export type MapTone = 'ok' | 'muted' | 'warn' | 'error';

export interface MapBadge {
  /** Short symbol shown in the box. */
  icon: string;
  /** What it means, for the tooltip and screen readers. */
  label: string;
  tone?: MapTone;
}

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
}

/** A labeled frame drawn around some nodes (a Compose project). */
export interface MapFrame {
  id: string;
  label: string;
  nodes: string[];
  /** `network` frames are drawn tighter and in blue; `project` frames wrap everything. */
  kind: 'network' | 'project';
}

/** A file next to the map whose entries point at boxes (the services of a compose.yaml). */
export interface MapLegend {
  title: string;
  items: { id: string; label: string; detail?: string; nodes: string[] }[];
}

/** One row of an envelope: a value on each side; `differs` paints it red. */
export interface MapEnvelopeRow {
  name: string;
  left: string;
  right: string;
  differs: boolean;
}

/**
 * A card attached to a box that compares two sets of values side by side (in Docker: the
 * variables a container got when it was created against the file on disk now).
 */
export interface MapEnvelope {
  /** The box it belongs to. */
  node: string;
  title: string;
  columns: [string, string];
  rows: MapEnvelopeRow[];
  caption?: string;
  /** Open next to the box; otherwise folded into a button on it that opens it. */
  open: boolean;
  /** What the previous box had: drawn translucent under the card, to compare before and after. */
  ghost?: { title: string; rows: MapEnvelopeRow[] };
  /** Pulses each time it changes (a signal from outside the story points at it). */
  pulse?: number;
  /** With a new `pulse`, the course also says this outside the map ("Mirá el sobre…"). */
  notice?: string;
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
  envelopes?: MapEnvelope[];
}
