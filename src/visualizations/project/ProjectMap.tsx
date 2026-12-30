import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { layoutProject } from './layout';
import './project-map.css';

export interface ProjectMapModule {
  /** Its path. Modules of the same folder are drawn together. */
  id: string;
  /** Instead of the name of the file. */
  label?: string;
  /** Who asks for it to change: "Ventas". */
  owner?: string;
  /** `missing`: something imports it, and it does not exist. */
  state?: 'touched' | 'broken' | 'missing';
  /** The compiler tells if it is left behind. */
  watched?: boolean;
  /** Short remarks: "copia de la regla". */
  tags?: readonly string[];
}

/** Something that is not the project's code: the clock, a provider. */
export interface ProjectMapOutside {
  id: string;
  label: string;
  kind: 'clock' | 'provider';
}

export interface ProjectMapImport {
  from: string;
  to: string;
  /** Only its types are imported: hidden until asked for. */
  typeOnly?: boolean;
  state?: 'touched' | 'broken';
  /** A few words on the arrow: "lo lee sola". */
  label?: string;
}

export interface ProjectMapProps {
  modules: readonly ProjectMapModule[];
  outside?: readonly ProjectMapOutside[];
  imports: readonly ProjectMapImport[];
  /**
   * The modules that matter now. Folders with none of them are folded, and the rest is dimmed.
   * What is touched or broken always matters. Without it, everything does.
   */
  relevant?: readonly string[];
  /** The folder of the repo where the project is, for the paths that are shown. */
  inside?: string;
  onOpen?: (module: string) => void;
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

const LINE = 30;
const CHIPS = 22;
const SCALE = { min: 0.72, max: 1.25 };

/** Nothing is measured on the page: a letter of each size is about this wide. */
const LETTER = { name: 7.6, chip: 6.3, label: 6.2 };
const BOX = { min: 104, max: 190 };

function widthOf({ id, label, owner, state, watched, tags }: ProjectMapModule): number {
  const icons = (state ? 18 : 0) + (watched ? 20 : 0);
  const chips = [owner ?? '', tags?.join(' · ') ?? ''].map((text) => text.length);
  const width = Math.max(
    (label ?? nameOf(id)).length * LETTER.name + icons,
    Math.max(...chips) * LETTER.chip + 16,
  );
  return Math.min(BOX.max, Math.max(BOX.min, Math.ceil(width) + 20));
}

/** The modules of a project and who imports whom, from left to right. */
export function ProjectMap({
  modules,
  outside = [],
  imports,
  relevant,
  onOpen,
  inside = '',
}: ProjectMapProps) {
  const id = useId();
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [types, setTypes] = useState(false);
  const [near, setNear] = useState<string | null>(null);
  const [frame, size] = useSize();

  const matters = useMemo(() => {
    const all = modules.filter((m) => !relevant || relevant.includes(m.id) || m.state);
    return new Set(all.map((m) => m.id));
  }, [modules, relevant]);
  const root = useMemo(() => commonFolder(modules.map((m) => m.id)), [modules]);

  // A file outside every folder is on its own.
  const groupOf = (module: string) => {
    const folder = folderOf(module);
    return folder === root ? null : folder;
  };
  const keyOf = (module: string) => groupOf(module) ?? module;
  const hidden = new Map<string, number>();
  for (const { id: module } of modules) {
    const key = keyOf(module);
    if (modules.some((m) => keyOf(m.id) === key && matters.has(m.id))) continue;
    hidden.set(key, (hidden.get(key) ?? 0) + 1);
  }
  const folded = [...hidden.keys()].filter((key) => !unfolded.has(key));
  const shown = modules.filter((m) => !folded.includes(keyOf(m.id)));
  const known = new Set([...shown, ...outside].map((one) => one.id));
  const drawn = imports.filter(
    (one) =>
      known.has(one.from) &&
      known.has(one.to) &&
      one.from !== one.to &&
      (types || !one.typeOnly || one.state),
  );
  const layout = layoutProject(
    [
      ...shown.map((m) => ({
        id: m.id,
        folder: groupOf(m.id),
        width: widthOf(m),
        height: LINE + CHIPS * (Number(Boolean(m.owner)) + Number(Boolean(m.tags?.length))),
      })),
      ...outside.map((one) => ({ id: one.id, folder: null, width: 130, height: LINE + 14 })),
    ],
    drawn.map(({ from, to, label }) => ({
      from,
      to,
      ...(label ? { label: label.length * LETTER.label + 12 } : {}),
    })),
  );

  const owners = [...new Set(modules.flatMap((m) => m.owner ?? []))];
  const around = new Set(
    near === null
      ? []
      : drawn.flatMap(({ from, to }) => (from === near || to === near ? [from, to] : [])),
  );
  const isDim = (module: string) =>
    near === null || !known.has(near)
      ? !matters.has(module) && !outside.some((one) => one.id === module)
      : module !== near && !around.has(module);
  const labelOf = (module: string) =>
    modules.find((m) => m.id === module)?.label ??
    outside.find((one) => one.id === module)?.label ??
    nameOf(module);
  const describe = (module: ProjectMapModule) => {
    const names = (ids: string[]) => [...new Set(ids)].map(labelOf);
    const uses = [
      ...new Set(
        imports
          .filter((one) => one.from === module.id)
          .map(({ to, label }) => labelOf(to) + (label ? ` (${label})` : '')),
      ),
    ];
    const usedBy = names(imports.filter((one) => one.to === module.id).map((one) => one.from));
    return [
      labelOf(module.id),
      ...(module.state ? [STATE_TEXT[module.state]] : []),
      ...(module.owner ? [`lo pide ${module.owner}`] : []),
      ...(module.watched ? ['lo vigila el compilador'] : []),
      ...(module.tags ?? []),
      ...(uses.length > 0 ? [`importa ${uses.join(', ')}`] : []),
      ...(usedBy.length > 0 ? [`lo importan ${usedBy.join(', ')}`] : []),
    ].join('. ');
  };

  const scale = size
    ? Math.min(
        SCALE.max,
        Math.max(SCALE.min, Math.min(size.width / layout.width, size.height / layout.height)),
      )
    : 1;
  const boxStyle = (box: string) => {
    const rect = layout.boxes.get(box);
    return rect && { left: rect.x, top: rect.y, width: rect.width, height: rect.height };
  };
  const hasTypes = imports.some((one) => one.typeOnly && !one.state);

  return (
    <div className="project-map">
      <div
        className="project-map__scroll"
        ref={frame}
        tabIndex={0}
        role="region"
        aria-label="Mapa del proyecto"
      >
        <div
          className="project-map__sheet"
          style={{ width: layout.width * scale, height: layout.height * scale }}
        >
          <div
            style={{
              width: layout.width,
              height: layout.height,
              transform: `scale(${scale})`,
              transformOrigin: '0 0',
            }}
          >
            {[...layout.folders].map(([folder, rect]) => (
              <div
                key={folder}
                className="project-map__folder"
                style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
              >
                <span>{folder.slice(root ? root.length + 1 : 0)}</span>
                {hidden.has(folder) && (
                  <button
                    type="button"
                    aria-label={`Plegar ${nameOf(folder)}`}
                    title="Plegar"
                    onClick={() => setUnfolded(without(unfolded, folder))}
                  >
                    −
                  </button>
                )}
              </div>
            ))}
            <svg width={layout.width} height={layout.height} aria-hidden="true">
              <defs>
                {(['plain', 'near', 'touched', 'broken'] as const).map((tone) => (
                  <marker
                    key={tone}
                    id={`${id}-${tone}`}
                    className={`project-map__arrow project-map__arrow--${tone}`}
                    viewBox="0 0 10 10"
                    refX="9"
                    refY="5"
                    markerWidth="8"
                    markerHeight="8"
                    markerUnits="userSpaceOnUse"
                    orient="auto"
                  >
                    <path d="M0 0.5L10 5L0 9.5z" />
                  </marker>
                ))}
              </defs>
              {drawn
                .map((one, i) => ({
                  one,
                  path: layout.paths[i] ?? '',
                  ...toneOf(one, near, isDim),
                }))
                .sort((a, b) => a.order - b.order)
                .map(({ one, path, tone, dim }) => (
                  <path
                    key={`${one.from}>${one.to}${one.typeOnly ? ':types' : ''}`}
                    d={path}
                    className={`project-map__edge project-map__edge--${tone}${dim ? ' project-map__edge--dim' : ''}${one.typeOnly ? ' project-map__edge--types' : ''}${outside.some(({ id: end }) => end === one.to) ? ' project-map__edge--outside' : ''}`}
                    markerEnd={`url(#${id}-${tone})`}
                  />
                ))}
            </svg>
            {drawn.map((one, i) => {
              const at = layout.labels[i];
              return (
                at && (
                  <span
                    key={`${one.from}>${one.to}`}
                    className="project-map__label"
                    data-tone={one.state ?? 'plain'}
                    data-dim={isDim(one.from) || isDim(one.to)}
                    style={{ left: at.x, top: at.y }}
                  >
                    {one.label}
                  </span>
                )
              );
            })}
            {shown.map((module) => (
              <button
                key={module.id}
                type="button"
                className={`project-map__module project-map__module--${module.state ?? 'plain'}`}
                data-dim={isDim(module.id)}
                style={boxStyle(module.id)}
                aria-label={describe(module)}
                title={`${inside}${module.id}`}
                onPointerEnter={() => setNear(module.id)}
                onPointerLeave={() => setNear(null)}
                onFocus={() => setNear(module.id)}
                onBlur={() => setNear(null)}
                onClick={() => onOpen?.(module.id)}
              >
                <span className="project-map__name">
                  {module.state && (
                    <b className={`project-map__mark project-map__mark--${module.state}`}>
                      {STATE_MARK[module.state]}
                    </b>
                  )}
                  <span>{labelOf(module.id)}</span>
                  {module.watched && <WatchedIcon />}
                </span>
                {module.owner && (
                  <span
                    className={`project-map__owner project-map__owner--${owners.indexOf(module.owner) % 4}`}
                  >
                    {module.owner}
                  </span>
                )}
                {module.tags && module.tags.length > 0 && (
                  <span className="project-map__tag">{module.tags.join(' · ')}</span>
                )}
              </button>
            ))}
            {outside.map((one) => (
              <div
                key={one.id}
                className="project-map__outside"
                data-dim={isDim(one.id)}
                style={boxStyle(one.id)}
                onPointerEnter={() => setNear(one.id)}
                onPointerLeave={() => setNear(null)}
              >
                <OutsideIcon kind={one.kind} />
                <span>{one.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {folded.length > 0 && (
        <div className="project-map__folded">
          <span>Plegado:</span>
          {folded.map((key) => (
            <button
              key={key}
              type="button"
              aria-label={`Desplegar ${nameOf(key)}`}
              onClick={() => setUnfolded(new Set([...unfolded, key]))}
            >
              + {nameOf(key)}
              {key.includes('.') ? '' : ` (${hidden.get(key) ?? 0})`}
            </button>
          ))}
        </div>
      )}
      <Legend modules={modules} outside={outside.length > 0}>
        {hasTypes && (
          <label>
            <input type="checkbox" checked={types} onChange={(e) => setTypes(e.target.checked)} />
            Ver también los imports de tipos
          </label>
        )}
      </Legend>
    </div>
  );
}

const STATE_TEXT = {
  touched: 'lo tocaste',
  broken: 'tiene problemas',
  missing: 'no existe',
} as const;
const STATE_MARK = { touched: '✎', broken: '✗', missing: '?' } as const;

function toneOf(
  one: ProjectMapImport,
  near: string | null,
  isDim: (module: string) => boolean,
): { tone: 'plain' | 'near' | 'touched' | 'broken'; dim: boolean; order: number } {
  const isNear = near !== null && (one.from === near || one.to === near);
  const dim = near === null ? isDim(one.from) || isDim(one.to) : !isNear;
  const tone = one.state ?? (isNear ? 'near' : 'plain');
  // The strong ones are drawn last, over the others.
  return { tone, dim, order: (dim ? 0 : 4) + ['plain', 'near', 'touched', 'broken'].indexOf(tone) };
}

function Legend({
  modules,
  outside,
  children,
}: {
  modules: readonly ProjectMapModule[];
  outside: boolean;
  children: ReactNode;
}) {
  const has = (state: ProjectMapModule['state']) => modules.some((m) => m.state === state);
  return (
    <ul className="project-map__legend">
      <li>
        <span className="project-map__key" aria-hidden="true">
          a → b
        </span>
        a importa b
      </li>
      {(['touched', 'broken', 'missing'] as const).filter(has).map((state) => (
        <li key={state}>
          <b className={`project-map__mark project-map__mark--${state}`} aria-hidden="true">
            {STATE_MARK[state]}
          </b>
          {STATE_TEXT[state]}
        </li>
      ))}
      {modules.some((m) => m.watched) && (
        <li>
          <WatchedIcon /> lo vigila el compilador
        </li>
      )}
      {outside && (
        <li>
          <span className="project-map__swatch" aria-hidden="true" /> afuera del código
        </li>
      )}
      <li className="project-map__types">{children}</li>
    </ul>
  );
}

function WatchedIcon() {
  return (
    <svg
      className="project-map__watched"
      width="15"
      height="15"
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path d="M8 1.5l5.5 2v4c0 3.5-2.3 5.8-5.5 7-3.2-1.2-5.5-3.5-5.5-7v-4z" />
      <path d="M5.3 8l2 2 3.5-4" className="project-map__check" />
    </svg>
  );
}

function OutsideIcon({ kind }: { kind: ProjectMapOutside['kind'] }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      {kind === 'clock' ? (
        <path d="M9 16A7 7 0 1 0 9 2a7 7 0 0 0 0 14zM9 5v4l3 2" />
      ) : (
        <path d="M5 14h8a3 3 0 0 0 .5-6A4.5 4.5 0 0 0 5 7a3.5 3.5 0 0 0 0 7z" />
      )}
    </svg>
  );
}

function commonFolder(paths: readonly string[]): string {
  const [first = '', ...rest] = paths.map(folderOf);
  const parts = first === '' ? [] : first.split('/');
  while (
    parts.length > 0 &&
    !rest.every((folder) => `${folder}/`.startsWith(`${parts.join('/')}/`))
  ) {
    parts.pop();
  }
  return parts.join('/');
}

function without(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
  return new Set([...set].filter((one) => one !== key));
}

/** The room there is, to scale the map to it. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
