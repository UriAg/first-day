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
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { boxHeight, boxWidth } from '../../engine/mapModel';
import type {
  MapEdge,
  MapEnvelope,
  MapEnvelopeRow,
  MapGauge,
  MapModel,
  MapNode,
} from '../../engine';
import './map.css';

/** Size of a box, for the frames drawn around them. */
const BOX = { width: 176, height: 112 };

/**
 * Every box has a fixed size and declares its handles, so edges are drawn without measuring the
 * DOM (inside a window that opens, minimizes and animates, measuring is unreliable).
 */
const handlesFor = (height: number, width: number = BOX.width): NodeHandle[] => [
  { id: 't', type: 'target', position: Position.Top, x: width / 2, y: 0 },
  { id: 'l', type: 'target', position: Position.Left, x: 0, y: height / 2 },
  { id: 'bt', type: 'target', position: Position.Bottom, x: width / 2, y: height },
  { id: 'b', type: 'source', position: Position.Bottom, x: width / 2, y: height },
  { id: 'r', type: 'source', position: Position.Right, x: width, y: height / 2 },
  { id: 'ts', type: 'source', position: Position.Top, x: width / 2, y: 0 },
];
const BOX_HANDLES = handlesFor(BOX.height);
const FRAME_PADDING = { network: 22, project: 52, host: 80 };
/** Room a frame's gauge takes under its label. */
const GAUGE_ROOM = 64;
/** Which sides an edge leaves and enters by. */
const ROUTES = {
  down: { sourceHandle: 'b', targetHandle: 't' },
  side: { sourceHandle: 'r', targetHandle: 'l' },
  under: { sourceHandle: 'b', targetHandle: 'bt' },
  /** From a box below to the one above it (the `.env` under the API). */
  up: { sourceHandle: 'ts', targetHandle: 'bt' },
} as const;
const DEFAULT_ROUTE: Record<MapEdge['kind'], keyof typeof ROUTES> = {
  image: 'down',
  volume: 'down',
  traffic: 'side',
  link: 'under',
  config: 'up',
};
/** Delay between the hops of one request, so the packet travels in order. */
const HOP_SECONDS = 0.45;

type BoxData = { node: MapNode; highlight?: boolean };
type EnvelopeData = { envelope: MapEnvelope; open: boolean; toggle: (node: string) => void };

/** Where an envelope sits: to the right of its box, a little higher. */
const ENVELOPE = { dx: BOX.width + 14, dy: -18, width: 310 };
type FrameData = { label: string; kind: 'network' | 'project' | 'host'; gauge?: MapGauge };
type TrafficData = {
  kind: MapEdge['kind'];
  label?: string;
  hop?: number;
  seq?: number;
  /** The outcome of the request on this hop ("500" in red), shown as the packet arrives. */
  flash?: { label: string; tone: string };
  tone?: string;
  dashed?: boolean;
  /** Messages through a queue: a few dots travel each time it changes. */
  flow?: number;
};

const KIND_LABEL: Record<MapNode['kind'], string> = {
  client: 'Cliente',
  port: 'Puerto del host',
  container: 'Contenedor',
  image: 'Imagen',
  network: 'Red',
  volume: 'Volumen',
  file: 'Archivo',
  external: 'Servicio externo',
  layers: 'Capas',
};

function BoxNode({ data }: NodeProps<Node<BoxData>>) {
  const { node, highlight } = data;
  return (
    <div
      className={`map-box map-box--${node.kind} map-box--${node.tone ?? 'ok'}${highlight ? ' map-box--highlight' : ''}${node.blink ? ' map-box--blink' : ''}${node.meter ? ' map-box--metered' : ''}${node.countdown ? ' map-box--counting' : ''}${node.struck ? ' map-box--struck' : ''}`}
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
              {b.flash && (
                <span key={b.flash.seq} className="map-badge__flash" aria-hidden="true">
                  {b.flash.label}
                </span>
              )}
            </span>
          ))}
        </span>
      )}
      {node.note && <span className="map-box__note">{node.note}</span>}
      {node.stack && <Stack bars={node.stack} />}
      {node.meter && <Meter meter={node.meter} />}
      {node.countdown && (
        <span className="map-box__countdown" role="timer">
          {node.countdown}
        </span>
      )}
      {node.burst && (
        <span key={node.burst.seq} className="map-box__burst" role="status">
          {node.burst.label}
        </span>
      )}
      {node.pulse && (
        <span key={node.pulse.seq} className="map-box__pulse" role="status">
          {node.pulse.label}
        </span>
      )}
      <Handle id="b" type="source" position={Position.Bottom} isConnectable={false} />
      <Handle id="r" type="source" position={Position.Right} isConnectable={false} />
      <Handle id="ts" type="source" position={Position.Top} isConnectable={false} />
    </div>
  );
}

/** An image's layers, newest on top (as `docker history` lists them). */
function Stack({ bars }: { bars: NonNullable<MapNode['stack']> }) {
  return (
    <ol className="map-stack" reversed>
      {[...bars].reverse().map((bar, i) => (
        <li
          key={`${bars.length - i}-${bar.label}`}
          className={`map-stack__bar map-stack__bar--${bar.tone ?? 'ok'}`}
          title={[bar.label, bar.note, bar.chip].filter(Boolean).join(' · ')}
        >
          <span className="map-stack__label">{bar.label}</span>
          {bar.chip ? (
            <span className="map-stack__chip">{bar.chip}</span>
          ) : (
            bar.note && <span className="map-stack__note">{bar.note}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** A bar inside a box: memory used against its limit (no limit: no end mark). */
function Meter({ meter }: { meter: NonNullable<MapNode['meter']> }) {
  const share = meter.max ? Math.min(1, meter.value / meter.max) : 0;
  return (
    <span className={`map-meter map-meter--${meter.tone ?? 'ok'}`} title={meter.label}>
      <span className="map-meter__label">{meter.label}</span>
      {meter.max !== undefined && (
        <span className="map-meter__track" aria-hidden="true">
          <span className="map-meter__fill" style={{ width: `${share * 100}%` }} />
        </span>
      )}
    </span>
  );
}

function EnvelopeRows({ rows, columns }: { rows: MapEnvelopeRow[]; columns?: [string, string] }) {
  return (
    <table className="map-envelope__table">
      {columns && (
        <thead>
          <tr>
            <th scope="col">Variable</th>
            <th scope="col">{withCode(columns[0])}</th>
            <th scope="col">{withCode(columns[1])}</th>
          </tr>
        </thead>
      )}
      <tbody>
        {rows.map((r) => (
          <tr key={r.name} className={r.differs ? 'map-envelope__row--differs' : undefined}>
            <th scope="row">{r.name}</th>
            <td>{r.left}</td>
            <td>
              {r.right}
              {!r.differs && <span aria-label="coincide"> ✓</span>}
              {r.stamp && <span className="map-envelope__stamp">{withCode(r.stamp)}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Map texts mark commands and names with backticks, as the rest of the course. */
const withCode = (text: string): ReactNode[] =>
  text.split('`').map((part, i) => (i % 2 === 1 ? <code key={i}>{part}</code> : part));
const plain = (text: string) => text.replaceAll('`', '');

/**
 * A comparison card: open, next to its box; folded, a button on it that opens it. It says what it
 * compares in plain words (title, columns) and whether both sides match, before the details.
 */
function EnvelopeNode({ data }: NodeProps<Node<EnvelopeData>>) {
  const { envelope, open, toggle } = data;
  const differs = envelope.rows.some((r) => r.differs);
  if (!open) {
    return (
      <button
        type="button"
        key={envelope.pulse}
        className={`map-envelope__badge nopan nodrag${differs ? ' map-envelope__badge--differs' : ''}`}
        aria-label={`Abrir: ${plain(envelope.title)}`}
        title={plain(envelope.title)}
        onClick={() => toggle(envelope.node)}
      >
        {differs ? '≠' : '='}
      </button>
    );
  }
  return (
    <section
      key={envelope.pulse}
      className="map-envelope nopan nodrag nowheel"
      aria-label={plain(envelope.title)}
      style={{ width: ENVELOPE.width }}
    >
      <header>
        <div>
          <strong>{withCode(envelope.title)}</strong>
          {envelope.subtitle && <span className="map-envelope__subtitle">{envelope.subtitle}</span>}
        </div>
        <button type="button" aria-label="Cerrar" onClick={() => toggle(envelope.node)}>
          ×
        </button>
      </header>
      <p className={`map-envelope__status map-envelope__status--${differs ? 'differs' : 'same'}`}>
        {differs ? '≠ No coinciden' : '= Coinciden'}
      </p>
      <EnvelopeRows rows={envelope.rows} columns={envelope.columns} />
      {envelope.caption && <p className="map-envelope__caption">{withCode(envelope.caption)}</p>}
      {envelope.ghost && (
        <div className="map-envelope__ghost" aria-label={plain(envelope.ghost.title)}>
          <span>{withCode(envelope.ghost.title)}</span>
          <EnvelopeRows rows={envelope.ghost.rows} />
        </div>
      )}
    </section>
  );
}

function FrameNode({ data }: NodeProps<Node<FrameData>>) {
  return (
    <div className={`map-frame map-frame--${data.kind}`}>
      <span className="map-frame__label">{data.label}</span>
      {data.gauge && <Gauge gauge={data.gauge} />}
    </div>
  );
}

/** A frame's bar (a host's disk): its segments left to right, then the free part. */
function Gauge({ gauge }: { gauge: MapGauge }) {
  const share = (v: number) => `${Math.max(0, Math.min(100, (v / gauge.total) * 100))}%`;
  const parts = gauge.segments.map((s, i) => ({
    ...s,
    className: `map-gauge__seg map-gauge__seg--${i % 6}${s.tone ? ` map-gauge__seg--${s.tone}` : ''}${s.hatched ? ' map-gauge__seg--hatched' : ''}`,
  }));
  const summary = [...gauge.segments.map((s) => `${s.label} ${s.text}`), gauge.free].join(', ');
  return (
    <div className="map-gauge" role="img" aria-label={`${gauge.label}: ${summary}`}>
      <span className="map-gauge__label">{gauge.label}</span>
      <span className="map-gauge__track">
        {parts.map((p) => (
          <span
            key={p.label}
            className={p.className}
            style={{ width: share(p.value) }}
            title={`${p.label} · ${p.text}`}
          />
        ))}
      </span>
      <span className="map-gauge__legend">
        {parts.map((p) => (
          <span key={p.label} className="map-gauge__item">
            <i className={p.className} />
            {p.label} {p.text}
          </span>
        ))}
        <span className="map-gauge__item map-gauge__item--free">{gauge.free}</span>
      </span>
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
        className={`map-edge map-edge--${data?.kind ?? 'link'}${active ? ' map-edge--active' : ''}${data?.tone ? ` map-edge--${data.tone}` : ''}${data?.dashed ? ' map-edge--dashed' : ''}`}
        {...(props.markerEnd ? { markerEnd: props.markerEnd } : {})}
      />
      {data?.label && (
        <text x={labelX} y={labelY - 6} className="map-edge__label" textAnchor="middle">
          {data.label}
        </text>
      )}
      {active && <Packet key={data.seq} path={path} hop={data.hop ?? 0} />}
      {data?.flow !== undefined &&
        data.flow > 0 &&
        [0, 1, 2].map((i) => <Packet key={`flow-${data.flow}-${i}`} path={path} hop={i * 0.6} />)}
      {active && data.flash && (
        <text
          key={`flash-${data.seq}`}
          x={labelX}
          y={labelY + 16}
          textAnchor="middle"
          className={`map-edge__flash map-edge__flash--${data.flash.tone}`}
          style={{ animationDelay: `${((data.hop ?? 0) + 1) * HOP_SECONDS}s` }}
        >
          {data.flash.label}
        </text>
      )}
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

const nodeTypes = { box: BoxNode, frame: FrameNode, envelope: EnvelopeNode };

function envelopeNodes(
  model: MapModel,
  isOpen: (e: MapEnvelope) => boolean,
  toggle: (node: string) => void,
): Node<EnvelopeData>[] {
  return (model.envelopes ?? []).flatMap((envelope) => {
    const box = model.nodes.find((n) => n.id === envelope.node);
    if (!box) return [];
    const open = isOpen(envelope);
    return [
      {
        id: `envelope:${envelope.node}`,
        type: 'envelope',
        position: open
          ? { x: box.x + ENVELOPE.dx, y: box.y + ENVELOPE.dy }
          : { x: box.x + BOX.width - 18, y: box.y - 12 },
        data: { envelope, open, toggle },
        // An estimate, so it shows before React Flow measures it (it never connects edges).
        measured: open
          ? { width: ENVELOPE.width, height: 90 + 22 * envelope.rows.length }
          : { width: 26, height: 22 },
        zIndex: 10,
        draggable: false,
        selectable: false,
      },
    ];
  });
}
const edgeTypes = { map: MapEdgeView };

function frameNodes(model: MapModel): Node<FrameData>[] {
  return model.frames.flatMap((frame) => {
    const members = model.nodes.filter((n) => frame.nodes.includes(n.id));
    if (members.length === 0) return [];
    const pad = FRAME_PADDING[frame.kind];
    const minX = Math.min(...members.map((n) => n.x)) - pad;
    // A gauge goes under the label: the frame grows upwards to make room for it.
    const minY = Math.min(...members.map((n) => n.y)) - pad - 14 - (frame.gauge ? GAUGE_ROOM : 0);
    const maxX = Math.max(...members.map((n) => n.x + boxWidth(n))) + pad;
    const maxY = Math.max(...members.map((n) => n.y + boxHeight(n))) + pad;
    return [
      {
        id: `frame:${frame.id}`,
        type: 'frame',
        position: { x: minX, y: minY },
        data: {
          label: frame.label,
          kind: frame.kind,
          ...(frame.gauge ? { gauge: frame.gauge } : {}),
        },
        width: maxX - minX,
        height: maxY - minY,
        measured: { width: maxX - minX, height: maxY - minY },
        zIndex: frame.kind === 'host' ? -3 : frame.kind === 'project' ? -2 : -1,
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
  /** More than one server (Act 6 on): which one the Map draws, and how to pick another. */
  hosts?: { options: { id: string; label: string }[]; value: string; onPick: (id: string) => void };
}

/** The live diagram of the system: what has not been discovered yet stays in the fog. */
export function SystemMap({ model, emptyText, hosts }: SystemMapProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const highlighted = new Set(model.legend?.items.find((i) => i.id === picked)?.nodes ?? []);
  const highlightKey = [...highlighted].join(',');
  // Requests made before the map was open are not replayed.
  const [openedAt] = useState(() => model.traffic?.seq ?? 0);
  const [nodeCache] = useState(() => new Map<string, [string, Node]>());
  // What the user opened or folded by hand, until the model changes that envelope again.
  const [handOpen, setHandOpen] = useState<Record<string, { open: boolean; key: string }>>({});
  const envelopeKey = (e: MapEnvelope) => `${e.open}:${e.pulse ?? 0}`;
  const isOpen = (e: MapEnvelope) => {
    const hand = handOpen[e.node];
    return hand && hand.key === envelopeKey(e) ? hand.open : e.open;
  };
  const toggle = (node: string) => {
    const envelope = model.envelopes?.find((e) => e.node === node);
    if (envelope) {
      setHandOpen((h) => ({
        ...h,
        [node]: { open: !isOpen(envelope), key: envelopeKey(envelope) },
      }));
    }
  };
  const envelopes = envelopeNodes(model, isOpen, toggle);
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
          width: boxWidth(n),
          height: boxHeight(n),
          measured: { width: boxWidth(n), height: boxHeight(n) },
          handles: n.stack ? handlesFor(boxHeight(n), boxWidth(n)) : BOX_HANDLES,
          draggable: false,
          selectable: false,
        })),
      ]).concat(envelopes),
    // `envelopes` is rebuilt every render; its content is what `model` and `handOpen` say.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, nodeCache, highlightKey, handOpen],
  );
  const edges = useMemo<Edge<TrafficData>[]>(() => {
    const hops = model.traffic?.edges ?? [];
    return reuse(
      edgeCache,
      model.edges.map((e) => {
        const hop = hops.indexOf(e.id);
        const data: TrafficData = { kind: e.kind };
        if (e.label) data.label = e.label;
        if (e.tone) data.tone = e.tone;
        if (e.dashed) data.dashed = true;
        if (e.flow !== undefined) data.flow = e.flow;
        if (hop >= 0 && model.traffic && model.traffic.seq > openedAt) {
          data.hop = hop;
          data.seq = model.traffic.seq;
          const flash = model.traffic.flash;
          if (flash?.edge === e.id) data.flash = { label: flash.label, tone: flash.tone };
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
      {hosts && hosts.options.length > 1 && (
        <div className="system-map__legend" role="group" aria-label="Servidor">
          <span className="system-map__legend-key">servidor:</span>
          {hosts.options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={hosts.value === o.id}
              onClick={() => hosts.onPick(o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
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
