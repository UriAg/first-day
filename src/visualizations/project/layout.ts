/**
 * Where everything goes on the map of a project: folders in columns, so imports run from left to
 * right. An import that crosses columns gets a lane between the boxes, shared by all the imports
 * of the same module. Pure and deterministic: nothing is measured on the page.
 */

export interface LayoutBox {
  id: string;
  /** What it is drawn inside of; alone if it has none. */
  folder: string | null;
  height: number;
  /** How wide it would like to be. A column takes the width of its widest one. */
  width?: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
  /** The room its label needs between the columns, if it has one. */
  label?: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Layout {
  width: number;
  height: number;
  boxes: Map<string, Rect>;
  folders: Map<string, Rect>;
  /** One SVG path per edge, in the same order. */
  paths: string[];
  /** The middle of the label of each edge, in the same order. Null for the ones with none. */
  labels: ({ x: number; y: number } | null)[];
}

const BOX_WIDTH = 176;
const PAD = 10;
const TITLE = 24;
const GAP = 6;
const COLUMN_GAP = 44;
const ROW_GAP = 16;
const LANE = 12;
const MARGIN = 12;
/** Between a label and the columns at its sides. */
const LABEL_ROOM = 14;

interface Item {
  key: string;
  rank: number;
  height: number;
  y: number;
  boxes: LayoutBox[];
  folder: string | null;
}

export function layoutProject(boxes: readonly LayoutBox[], edges: readonly LayoutEdge[]): Layout {
  const groups = new Map<string, Item>();
  const groupOf = new Map<string, Item>();
  for (const box of boxes) {
    const key = box.folder === null ? `box:${box.id}` : `folder:${box.folder}`;
    const group = groups.get(key) ?? {
      key,
      rank: 0,
      height: box.folder === null ? 0 : TITLE + PAD,
      y: 0,
      boxes: [],
      folder: box.folder,
    };
    group.height += box.height + (group.boxes.length > 0 ? GAP : 0);
    group.boxes.push(box);
    groups.set(key, group);
    groupOf.set(box.id, group);
  }

  const links = edges.flatMap(({ from, to }) => {
    const source = groupOf.get(from);
    const target = groupOf.get(to);
    return source && target && source !== target ? [{ source, target, to }] : [];
  });
  rankGroups([...groups.values()], links);

  // Lanes: an imported module has one in each column its imports cross.
  const columns: Item[][] = [];
  const put = (item: Item) => (columns[item.rank] ??= []).push(item);
  for (const group of groups.values()) put(group);
  const lanes = new Map<string, Item>();
  const neighbors = new Map<Item, Item[]>();
  const join = (a: Item, b: Item) => {
    neighbors.set(a, [...(neighbors.get(a) ?? []), b]);
    neighbors.set(b, [...(neighbors.get(b) ?? []), a]);
  };
  const laneAt = (to: string, rank: number) => {
    const key = `lane:${to}:${rank}`;
    let lane = lanes.get(key);
    if (!lane) {
      lane = { key, rank, height: LANE, y: 0, boxes: [], folder: null };
      lanes.set(key, lane);
      put(lane);
    }
    return lane;
  };
  for (const { source, target, to } of links) {
    const step = Math.sign(target.rank - source.rank);
    let last = source;
    for (let rank = source.rank + step; step !== 0 && rank !== target.rank; rank += step) {
      const lane = laneAt(to, rank);
      join(last, lane);
      last = lane;
    }
    join(last, target);
  }

  placeRows(columns, neighbors);

  // How wide each column is, and the room after it: more where a label has to fit.
  const widths = columns.map((column) =>
    Math.max(0, ...column.flatMap(({ boxes: own }) => own.map(({ width = BOX_WIDTH }) => width))),
  );
  const gaps = columns.map(() => COLUMN_GAP);
  for (const { from, to, label = 0 } of edges) {
    const [source, target] = [groupOf.get(from), groupOf.get(to)];
    if (!source || !target || source.rank === target.rank) continue;
    const at = target.rank > source.rank ? source.rank : source.rank - 1;
    gaps[at] = Math.max(gaps[at] ?? 0, label + LABEL_ROOM);
  }
  const boxWidth = (rank: number) => widths[rank] ?? 0;
  const columnX = (rank: number) =>
    widths
      .slice(0, rank)
      .reduce((x, width, i) => x + width + PAD * 2 + (gaps[i] ?? COLUMN_GAP), MARGIN);

  const top = Math.min(0, ...columns.flat().map((item) => item.y));
  const result: Layout = {
    width: columnX(columns.length) - (gaps.at(-1) ?? 0) + MARGIN,
    height: 0,
    boxes: new Map(),
    folders: new Map(),
    paths: [],
    labels: [],
  };
  for (const item of columns.flat()) {
    item.y += MARGIN - top;
    result.height = Math.max(result.height, item.y + item.height + MARGIN);
  }
  for (const group of groups.values()) {
    const x = columnX(group.rank);
    const { y, height } = group;
    if (group.folder !== null) {
      result.folders.set(group.folder, {
        x,
        y,
        width: boxWidth(group.rank) + PAD * 2,
        height,
      });
    }
    let boxY = group.folder === null ? y : y + TITLE;
    for (const box of group.boxes) {
      result.boxes.set(box.id, {
        x: x + PAD,
        y: boxY,
        width: boxWidth(group.rank),
        height: box.height,
      });
      boxY += box.height + GAP;
    }
  }

  result.paths = edges.map(({ from, to, label }, i) => {
    result.labels[i] = null;
    const a = result.boxes.get(from);
    const b = result.boxes.get(to);
    const source = groupOf.get(from);
    const target = groupOf.get(to);
    if (!a || !b || !source || !target) return '';
    const middle = (rect: Rect) => rect.y + rect.height / 2;
    if (source === target) {
      const x = a.x + a.width;
      const out = x + 22 + Math.min(16, Math.abs(middle(a) - middle(b)) / 8);
      // Off the middle, where the imports of other folders leave: one arrow must not look like two.
      const shift = Math.sign(middle(b) - middle(a)) * 7;
      const start = middle(a) + shift;
      const end = middle(b) - shift;
      if (label) result.labels[i] = { x: out, y: (start + end) / 2 };
      return `M${x},${start} C${out},${start} ${out},${end} ${x},${end}`;
    }
    const step = Math.sign(target.rank - source.rank);
    const ahead = step > 0;
    let path = `M${ahead ? a.x + a.width : a.x},${middle(a)}`;
    let x = ahead ? a.x + a.width : a.x;
    let y = middle(a);
    const curveTo = (nextX: number, nextY: number) => {
      const half = (x + nextX) / 2;
      // Next to where it leaves: there is where the room for it is.
      if (label) result.labels[i] ??= { x: half, y: (y + nextY) / 2 };
      path += ` C${half},${y} ${half},${nextY} ${nextX},${nextY}`;
      x = nextX;
      y = nextY;
    };
    for (let rank = source.rank + step; rank !== target.rank; rank += step) {
      const lane = laneAt(to, rank);
      const left = columnX(rank);
      const right = left + boxWidth(rank) + PAD * 2;
      curveTo(ahead ? left : right, lane.y + LANE / 2);
      x = ahead ? right : left;
      path += ` H${x}`;
    }
    curveTo(ahead ? b.x : b.x + b.width, middle(b));
    return path;
  });
  return result;
}

interface Link {
  source: Item;
  target: Item;
}

/** Each group goes after every group that imports it. An import that closes a circle is ignored. */
function rankGroups(groups: Item[], links: readonly Link[]) {
  const targets = (group: Item) =>
    new Set(links.filter((link) => link.source === group).map((link) => link.target));
  const state = new Map<Item, 'open' | 'done'>();
  const order: Item[] = [];
  const forward: Link[] = [];
  const visit = (group: Item) => {
    state.set(group, 'open');
    for (const target of targets(group)) {
      if (state.get(target) === 'open') continue;
      forward.push({ source: group, target });
      if (!state.has(target)) visit(target);
    }
    state.set(group, 'done');
    order.unshift(group);
  };
  // From the ones nobody imports: that is where a reader starts.
  const imported = new Set(links.map((link) => link.target));
  for (const group of [...groups].sort((a, b) => Number(imported.has(a)) - Number(imported.has(b))))
    if (!state.has(group)) visit(group);

  for (const group of order) {
    for (const { source, target } of forward) {
      if (source === group) target.rank = Math.max(target.rank, group.rank + 1);
    }
  }
  // Nothing before it: closer to what it imports.
  for (const group of groups) {
    if (forward.some((link) => link.target === group)) continue;
    const next = forward.filter((link) => link.source === group).map((link) => link.target.rank);
    if (next.length > 0) group.rank = Math.min(...next) - 1;
  }
  const first = Math.min(...groups.map((group) => group.rank));
  for (const group of groups) group.rank -= first;
}

const center = (item: Item) => item.y + item.height / 2;

/** Orders each column by where its neighbors are, and brings each item close to them. */
function placeRows(columns: Item[][], neighbors: ReadonlyMap<Item, Item[]>) {
  for (const column of columns) {
    let y = 0;
    for (const item of column) {
      item.y = y;
      y += item.height + ROW_GAP;
    }
    for (const item of column) item.y -= y / 2;
  }
  const wanted = (item: Item) => {
    const near = neighbors.get(item) ?? [];
    if (near.length === 0) return center(item);
    return near.reduce((sum, other) => sum + center(other), 0) / near.length;
  };
  for (let round = 0; round < 24; round++) {
    const sweep = round % 2 === 0 ? columns : [...columns].reverse();
    for (const column of sweep) {
      const goals = new Map(column.map((item) => [item, wanted(item)]));
      const goal = (item: Item) => goals.get(item) ?? 0;
      // The order settles first; then only the heights move.
      if (round < 14) column.sort((a, b) => goal(a) - goal(b));
      for (const item of column) item.y = goal(item) - item.height / 2;
      separate(column);
    }
  }
}

/** Pushes overlapping items apart, half up and half down. */
function separate(column: Item[]) {
  for (let pass = 0; pass < 30; pass++) {
    let moved = false;
    for (let i = 1; i < column.length; i++) {
      const above = column[i - 1];
      const below = column[i];
      if (!above || !below) continue;
      const overlap = above.y + above.height + gapBetween(above, below) - below.y;
      if (overlap <= 0.5) continue;
      above.y -= overlap / 2;
      below.y += overlap / 2;
      moved = true;
    }
    if (!moved) return;
  }
  // What is left, only downwards: nothing may stay on top of something else.
  for (let i = 1; i < column.length; i++) {
    const above = column[i - 1];
    const below = column[i];
    if (above && below) {
      below.y = Math.max(below.y, above.y + above.height + gapBetween(above, below));
    }
  }
}

const isLane = (item: Item) => item.boxes.length === 0;
const gapBetween = (a: Item, b: Item) =>
  isLane(a) && isLane(b) ? 0 : isLane(a) || isLane(b) ? 6 : ROW_GAP;
