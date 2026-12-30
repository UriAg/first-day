import { useState, type KeyboardEvent } from 'react';
import { buildTree, visibleItems, type TreeItem } from './treeItems';
import { count, folderOf } from './text';

export interface FileMark {
  change?: 'changed' | 'new';
  /** Compiler errors in it. */
  problems?: number;
}

interface FileTreeProps {
  paths: readonly string[];
  marks: ReadonlyMap<string, FileMark>;
  active: string | null;
  /** Files that are only to be read, with why. */
  locked?: (path: string) => string | undefined;
  onOpen: (path: string) => void;
  onRename: (path: string) => void;
  onDelete: (path: string) => void;
}

export function FileTree({
  paths,
  marks,
  active,
  locked,
  onOpen,
  onRename,
  onDelete,
}: FileTreeProps) {
  // What cannot be changed starts out of the way.
  const [closed, setClosed] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        buildTree(paths).flatMap((item) =>
          item.kind === 'folder' && whyLocked(item, locked) ? item.path : [],
        ),
      ),
  );
  const [cursor, setCursor] = useState<string | null>(active);
  // The file that was just opened (from a tab, a search, a hint) is where the tree is.
  const [seen, setSeen] = useState(active);
  if (active !== seen) {
    setSeen(active);
    setCursor(active);
    if (active) {
      setClosed(new Set([...closed].filter((folder) => !active.startsWith(`${folder}/`))));
    }
  }

  const tree = buildTree(paths);
  const rows = visibleItems(tree, closed);
  // One row is always reachable with Tab, even if the one that was is gone.
  const current = rows.find((row) => row.path === cursor) ?? rows[0];

  const toggle = (path: string, open: boolean) => {
    const next = new Set(closed);
    if (open) next.delete(path);
    else next.add(path);
    setClosed(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (!current || e.ctrlKey || e.metaKey || e.altKey) return;
    const index = rows.indexOf(current);
    const go = (row: TreeItem | undefined) => {
      if (!row) return;
      setCursor(row.path);
      const items = e.currentTarget.querySelectorAll<HTMLElement>('[role="treeitem"]');
      [...items].find((item) => item.dataset.path === row.path)?.focus();
    };
    const isFolder = current.kind === 'folder';
    const isOpen = isFolder && !closed.has(current.path);
    switch (e.key) {
      case 'ArrowDown':
        go(rows[index + 1]);
        break;
      case 'ArrowUp':
        go(rows[index - 1]);
        break;
      case 'Home':
        go(rows[0]);
        break;
      case 'End':
        go(rows.at(-1));
        break;
      case 'ArrowRight':
        if (isOpen) go(rows[index + 1]);
        else if (isFolder) toggle(current.path, true);
        break;
      case 'ArrowLeft':
        if (isOpen) toggle(current.path, false);
        else go(rows.find((row) => row.path === folderOf(current.path)));
        break;
      case 'Enter':
      case ' ':
        if (isFolder) toggle(current.path, !isOpen);
        else onOpen(current.path);
        break;
      case 'F2':
        if (!isFolder && !locked?.(current.path)) onRename(current.path);
        break;
      case 'Delete':
        if (!isFolder && !locked?.(current.path)) onDelete(current.path);
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const renderItem = (item: TreeItem, level: number) => {
    const isFolder = item.kind === 'folder';
    const isOpen = isFolder && !closed.has(item.path);
    const why = whyLocked(item, locked);
    const mark = isFolder ? (isOpen ? {} : marksInside(marks, item.path)) : marks.get(item.path);
    return (
      <li
        key={item.path}
        role="treeitem"
        data-path={item.path}
        aria-level={level}
        aria-label={[item.name, ...(why ? ['solo lectura'] : []), ...describeMark(mark)].join(', ')}
        aria-selected={item.path === active}
        {...(isFolder ? { 'aria-expanded': isOpen } : {})}
        tabIndex={item === current ? 0 : -1}
        onFocus={(e) => {
          e.stopPropagation();
          setCursor(item.path);
        }}
      >
        <div
          className={`file-tree__row${mark?.problems ? ' file-tree__row--broken' : ''}${mark?.change ? ` file-tree__row--${mark.change}` : ''}${why ? ' file-tree__row--locked' : ''}`}
          style={{ paddingLeft: 6 + (level - 1) * 12 }}
          title={[item.path, ...(why ? [why] : []), ...describeMark(mark)].join(' · ')}
          onClick={() => {
            if (isFolder) toggle(item.path, !isOpen);
            else onOpen(item.path);
          }}
        >
          <span className="file-tree__arrow" aria-hidden="true">
            {isFolder ? (isOpen ? '▾' : '▸') : ''}
          </span>
          <span className="file-tree__name">{item.name}</span>
          <span className="file-tree__marks" aria-hidden="true">
            {mark?.problems ? <b className="file-tree__problems">{mark.problems}</b> : null}
            {mark?.change && (
              <span className={`file-tree__change file-tree__change--${mark.change}`}>
                {mark.change === 'new' ? 'N' : 'M'}
              </span>
            )}
          </span>
        </div>
        {isOpen && (
          <ul role="group">{item.children.map((child) => renderItem(child, level + 1))}</ul>
        )}
      </li>
    );
  };

  return (
    <ul className="file-tree" role="tree" aria-label="Archivos del proyecto" onKeyDown={onKeyDown}>
      {tree.map((item) => renderItem(item, 1))}
    </ul>
  );
}

/** A folder is, when everything in it is. */
function whyLocked(item: TreeItem, locked: FileTreeProps['locked']): string | undefined {
  if (item.kind === 'file') return locked?.(item.path);
  const [first, ...rest] = item.children.map((child) => whyLocked(child, locked));
  return rest.every(Boolean) ? first : undefined;
}

/** A closed folder tells what is inside. */
function marksInside(marks: ReadonlyMap<string, FileMark>, folder: string): FileMark {
  const inside = [...marks].filter(([path]) => path.startsWith(`${folder}/`)).map(([, m]) => m);
  const problems = inside.reduce((sum, mark) => sum + (mark.problems ?? 0), 0);
  return {
    problems,
    ...(inside.some((mark) => mark.change) ? { change: 'changed' as const } : {}),
  };
}

function describeMark(mark: FileMark | undefined): string[] {
  return [
    ...(mark?.change === 'new' ? ['nuevo'] : mark?.change ? ['con cambios'] : []),
    ...(mark?.problems ? [count(mark.problems, 'problema', 'problemas')] : []),
  ];
}
