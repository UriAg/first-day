/**
 * The Map's contract. What the Map draws: plain data, built by each chapter from its world and its progress. The
 * component only lays it out and animates it; it knows nothing about Docker or Lumen.
 */

export type MapNodeKind = 'client' | 'port' | 'container' | 'image' | 'network' | 'volume';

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
  x: number;
  y: number;
}

export interface MapEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  /** `image`: the image a container was created from; `link`: one talks to the other. */
  kind: 'image' | 'link' | 'volume' | 'traffic';
  /** Which sides it leaves and enters by; each kind has its own default. */
  route?: 'down' | 'side' | 'under';
}

/** A labeled frame drawn around some nodes (a Compose project). */
export interface MapFrame {
  id: string;
  label: string;
  nodes: string[];
  /** `network` frames are drawn tighter and in blue; `project` frames wrap everything. */
  kind: 'network' | 'project';
}

export interface MapModel {
  nodes: MapNode[];
  edges: MapEdge[];
  frames: MapFrame[];
  /** Edges of the last request, animated once per `seq`. */
  traffic?: { seq: number; edges: string[] };
}
