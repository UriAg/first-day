export interface ImportEdge {
  from: string;
  /** The file it resolves to, or null: a package, or a file that does not exist. */
  to: string | null;
  specifier: string;
  line: number;
  kind: 'import' | 'export' | 'dynamic';
  /** Written as a type import (`import type`), so nothing is loaded when it runs. */
  typeOnly: boolean;
}

export interface ImportGraph {
  modules: string[];
  edges: ImportEdge[];
}

/** The modules an entry needs, itself included, in the order they are found. */
export function reachableModules(
  graph: ImportGraph,
  entry: string,
  options: { includeTypes?: boolean } = {},
): string[] {
  if (!graph.modules.includes(entry)) return [];
  const found = new Set([entry]);
  for (const module of found) {
    for (const edge of graph.edges) {
      if (edge.from !== module || edge.to === null) continue;
      if (edge.typeOnly && options.includeTypes === false) continue;
      found.add(edge.to);
    }
  }
  return [...found];
}
