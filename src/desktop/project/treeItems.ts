export type TreeItem =
  | { kind: 'folder'; path: string; name: string; children: TreeItem[] }
  | { kind: 'file'; path: string; name: string };

/** Folders first, then files, each by name. */
export function buildTree(paths: readonly string[], prefix = ''): TreeItem[] {
  const folders = new Map<string, string[]>();
  const files: TreeItem[] = [];
  for (const path of paths) {
    const rest = path.slice(prefix.length);
    const slash = rest.indexOf('/');
    if (slash < 0) files.push({ kind: 'file', path, name: rest });
    else {
      const name = rest.slice(0, slash);
      folders.set(name, [...(folders.get(name) ?? []), path]);
    }
  }
  const byName = (a: { name: string }, b: { name: string }) => (a.name < b.name ? -1 : 1);
  return [
    ...[...folders]
      .map(([name, inside]): TreeItem => {
        const path = `${prefix}${name}`;
        return { kind: 'folder', path, name, children: buildTree(inside, `${path}/`) };
      })
      .sort(byName),
    ...files.sort(byName),
  ];
}

/** The rows on screen, from top to bottom: what the arrow keys walk. */
export function visibleItems(items: readonly TreeItem[], closed: ReadonlySet<string>): TreeItem[] {
  return items.flatMap((item) =>
    item.kind === 'folder' && !closed.has(item.path)
      ? [item, ...visibleItems(item.children, closed)]
      : [item],
  );
}
