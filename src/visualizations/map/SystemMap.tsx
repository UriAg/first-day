import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  getBezierPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeHandle,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { MapEdge, MapModel, MapNode } from '../../engine';
import './map.css';

/** Size of a box, for the frames drawn around them. */
const BOX = { width: 176, height: 112 };

/**
 * Every box has a fixed size and declares its handles, so edges are drawn without measuring the
 * DOM (inside a window that opens, minimizes and animates, measuring is unreliable).
 */
const BOX_HANDLES: NodeHandle[] = [
  { id: 't', type: 'target', position: Position.Top, x: BOX.width / 2, y: 0 },
  { id: 'l', type: 'target', position: Position.Left, x: 0, y: BOX.height / 2 },
  { id: 'bt', type: 'target', position: Position.Bottom, x: BOX.width / 2, y: BOX.height },
  { id: 'b', type: 'source', position: Position.Bottom, x: BOX.width / 2, y: BOX.height },
  { id: 'r', type: 'source', position: Position.Right, x: BOX.width, y: BOX.height / 2 },
];
const FRAME_PADDING = { network: 22, project: 52 };
/** Which sides an edge leaves and enters by. */
const ROUTES = {
  down: { sourceHandle: 'b', targetHandle: 't' },
  side: { sourceHandle: 'r', targetHandle: 'l' },
  under: { sourceHandle: 'b', targetHandle: 'bt' },
} as const;
const DEFAULT_ROUTE: Record<MapEdge['kind'], keyof typeof ROUTES> = {
  image: 'down',
  volume: 'down',
  traffic: 'side',
  link: 'under',
};
/** Delay between the hops of one request, so the packet travels in order. */
const HOP_SECONDS = 0.45;

type BoxData = { node: MapNode; highlight?: boolean };
type FrameData = { label: string; kind: 'network' | 'project' };
type TrafficData = { kind: MapEdge['kind']; label?: string; hop?: number; seq?: number };

const KIND_LABEL: Record<MapNode['kind'], string> = {
  client: 'Cliente',
  port: 'Puerto del host',
  container: 'Contenedor',
  image: 'Imagen',
  network: 'Red',
  volume: 'Volumen',
};

function BoxNode({ data }: NodeProps<Node<BoxData>>) {
  const { node, highlight } = data;
  return (
    <div
      className={`map-box map-box--${node.kind} map-box--${node.tone ?? 'ok'}${highlight ? ' map-box--highlight' : ''}`}
      aria-label={`${KIND_LABEL[node.kind]} ${node.label}`}
    >
      <Handle id="t" type="target" position={Position.Top} isConnectable={false} />
      <Handle id="l" type="target" position={Position.Left} isConnectable={false} />
      <Handle id="bt" type="target" position={Position.Bottom} isConnectable={false} />
      <span className="map-box__kind">{KIND_LABEL[node.kind]}</span>
      <strong className="map-box__label">{node.label}</strong>
      {node.detail && <span className="map-box__detail">{node.detail}</span>}
      {node.badges && node.badges.length > 0 && (
        <span className="map-box__badges">
          {node.badges.map((b) => (
            <span
              key={b.label}
              className={`map-badge map-badge--${b.tone ?? 'ok'}`}
              title={b.label}
              aria-label={b.label}
            >
              {b.icon}
            </span>
          ))}
        </span>
      )}
      {node.note && <span className="map-box__note">{node.note}</span>}
      <Handle id="b" type="source" position={Position.Bottom} isConnectable={false} />
      <Handle id="r" type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}

function FrameNode({ data }: NodeProps<Node<FrameData>>) {
  return (
    <div className={`map-frame map-frame--${data.kind}`}>
      <span className="map-frame__label">{data.label}</span>
    </div>
  );
}

/** An edge; traffic edges carry a packet that travels once each time `seq` changes. */
function MapEdgeView(props: EdgeProps<Edge<TrafficData>>) {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data } = props;
  // Two bottoms on the same row: a curve that dips under the boxes, not a flat line.
  const under = sourcePosition === Position.Bottom && targetPosition === Position.Bottom;
  const dip = Math.max(sourceY, targetY) + 70;
  const [path, labelX, labelY] = under
    ? [
        `M${sourceX},${sourceY} C${sourceX},${dip} ${targetX},${dip} ${targetX},${targetY}`,
        sourceX + (targetX - sourceX) * 0.3,
        dip - 14,
      ]
    : getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const active = data?.hop !== undefined;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className={`map-edge map-edge--${data?.kind ?? 'link'}${active ? ' map-edge--active' : ''}`}
        {...(props.markerEnd ? { markerEnd: props.markerEnd } : {})}
      />
      {data?.label && (
        <text x={labelX} y={labelY - 6} className="map-edge__label" textAnchor="middle">
          {data.label}
        </text>
      )}
      {active && <Packet key={data.seq} path={path} hop={data.hop ?? 0} />}
    </>
  );
}

/** One hop of a request: a dot that runs along the edge after the previous hops. */
function Packet({ path, hop }: { path: string; hop: number }) {
  const track = useRef<SVGPathElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  useEffect(() => {
    const line = track.current;
    const circle = dot.current;
    if (!line || !circle) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const length = line.getTotalLength();
    const start = performance.now() + hop * HOP_SECONDS * 1000;
    const duration = HOP_SECONDS * 1000;
    let frame = 0;
    const step = (now: number) => {
      const t = (now - start) / duration;
      if (t >= 1) {
        circle.setAttribute('opacity', '0');
        return;
      }
      if (t >= 0) {
        const p = line.getPointAtLength(Math.max(0, t) * length);
        circle.setAttribute('cx', String(p.x));
        circle.setAttribute('cy', String(p.y));
        circle.setAttribute('opacity', '1');
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [hop, path]);
  return (
    <>
      <path ref={track} d={path} fill="none" stroke="none" />
      <circle ref={dot} r={5} className="map-packet" opacity={0} />
    </>
  );
}

/**
 * Keeps the previous object of each item whose content did not change. React Flow forgets a
 * node's measured size when it gets a new object for it, and without sizes it draws no edges.
 */
function reuse<T extends { id: string }>(previous: Map<string, [string, T]>, items: T[]): T[] {
  const next = new Map<string, [string, T]>();
  const out = items.map((item) => {
    const key = JSON.stringify(item);
    const kept = previous.get(item.id);
    const value = kept && kept[0] === key ? kept[1] : item;
    next.set(item.id, [key, value]);
    return value;
  });
  previous.clear();
  for (const [id, entry] of next) previous.set(id, entry);
  return out;
}

const nodeTypes = { box: BoxNode, frame: FrameNode };
const edgeTypes = { map: MapEdgeView };

function frameNodes(model: MapModel): Node<FrameData>[] {
  return model.frames.flatMap((frame) => {
    const members = model.nodes.filter((n) => frame.nodes.includes(n.id));
    if (members.length === 0) return [];
    const pad = FRAME_PADDING[frame.kind];
    const minX = Math.min(...members.map((n) => n.x)) - pad;
    const minY = Math.min(...members.map((n) => n.y)) - pad - 14;
    const maxX = Math.max(...members.map((n) => n.x)) + BOX.width + pad;
    const maxY = Math.max(...members.map((n) => n.y)) + BOX.height + pad;
    return [
      {
        id: `frame:${frame.id}`,
        type: 'frame',
        position: { x: minX, y: minY },
        data: { label: frame.label, kind: frame.kind },
        width: maxX - minX,
        height: maxY - minY,
        measured: { width: maxX - minX, height: maxY - minY },
        zIndex: frame.kind === 'project' ? -2 : -1,
        selectable: false,
        draggable: false,
      },
    ];
  });
}

/** Fits the view again when something new appears or the window changes size. */
function FitView({ count }: { count: number }) {
  const { fitView } = useReactFlow();
  const [size, setSize] = useState('');
  useEffect(() => {
    const pane = document.querySelector('.system-map__canvas');
    if (!pane) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setSize(`${Math.round(entry.contentRect.width)}x${Math.round(entry.contentRect.height)}`);
    });
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (count > 0) void fitView({ padding: 0.12 });
  }, [count, size, fitView]);
  return null;
}

interface SystemMapProps {
  model: MapModel;
  /** Shown over the fog while nothing has been discovered. */
  emptyText: string;
}

/** The live diagram of the system: what has not been discovered yet stays in the fog. */
export function SystemMap({ model, emptyText }: SystemMapProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const highlighted = new Set(model.legend?.items.find((i) => i.id === picked)?.nodes ?? []);
  const highlightKey = [...highlighted].join(',');
  // Requests made before the map was open are not replayed.
  const [openedAt] = useState(() => model.traffic?.seq ?? 0);
  const [nodeCache] = useState(() => new Map<string, [string, Node]>());
  const [edgeCache] = useState(() => new Map<string, [string, Edge<TrafficData>]>());
  const nodes = useMemo<Node[]>(
    () =>
      reuse(nodeCache, [
        ...frameNodes(model),
        ...model.nodes.map((n): Node<BoxData> => ({
          id: n.id,
          type: 'box',
          position: { x: n.x, y: n.y },
          data: highlightKey.split(',').includes(n.id) ? { node: n, highlight: true } : { node: n },
          width: BOX.width,
          height: BOX.height,
          measured: { ...BOX },
          handles: BOX_HANDLES,
          draggable: false,
          selectable: false,
        })),
      ]),
    [model, nodeCache, highlightKey],
  );
  const edges = useMemo<Edge<TrafficData>[]>(() => {
    const hops = model.traffic?.edges ?? [];
    return reuse(
      edgeCache,
      model.edges.map((e) => {
        const hop = hops.indexOf(e.id);
        const data: TrafficData = { kind: e.kind };
        if (e.label) data.label = e.label;
        if (hop >= 0 && model.traffic && model.traffic.seq > openedAt) {
          data.hop = hop;
          data.seq = model.traffic.seq;
        }
        return {
          id: e.id,
          source: e.from,
          target: e.to,
          type: 'map',
          ...ROUTES[e.route ?? DEFAULT_ROUTE[e.kind]],
          data,
          selectable: false,
          ...(e.kind === 'volume'
            ? {}
            : { markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 } }),
        };
      }),
    );
  }, [model, edgeCache, openedAt]);

  return (
    <div className="system-map" role="img" aria-label="Mapa del sistema">
      {model.legend && (
        <div className="system-map__legend" role="group" aria-label={model.legend.title}>
          <strong>{model.legend.title}</strong>
          <span className="system-map__legend-key">services:</span>
          {model.legend.items.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={picked === item.id}
              title={item.detail}
              onClick={() => setPicked(picked === item.id ? null : item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      <div className="system-map__canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesConnectable={false}
          nodesDraggable={false}
          elementsSelectable={false}
          fitView
          minZoom={0.3}
          maxZoom={1.5}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1} />
          <Controls showInteractive={false} />
          <FitView count={model.nodes.length} />
        </ReactFlow>
        <div
          className={`system-map__fog${model.nodes.length > 0 ? ' system-map__fog--thin' : ''}`}
        />
        {model.nodes.length === 0 && <p className="system-map__empty">{emptyText}</p>}
      </div>
    </div>
  );
}
