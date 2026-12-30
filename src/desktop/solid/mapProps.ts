/** The project's map, with what the story has revealed so far (`MapLayer`). */
import { projectMap, type SolidWorld } from '../../chapters/solid';
import type { ProjectMapProps } from '../../visualizations/project/ProjectMap';
import type { WorkspaceState } from './workspace';

export type MapProps = Pick<ProjectMapProps, 'modules' | 'outside' | 'imports'>;

const HIDDEN = 'todavía no lo viste';

/** Null until the compiler has read the project once. */
export function mapProps(
  { world, view }: Pick<WorkspaceState, 'world' | 'view'>,
  layers: ReadonlySet<string>,
  /** The files that the player opened: those have a name from then on. */
  opened: ReadonlySet<string> = new Set(),
): MapProps | null {
  if (!view) return null;
  const seen: SolidWorld = {
    ...world,
    judged: { save: world.save, status: 'done', ...view.judgement },
  };
  const map = projectMap(seen);
  if (!map) return null;
  const named = (path: string) =>
    layers.has('names') ||
    opened.has(path) ||
    path
      .replace(/\.ts$/, '')
      .split('/')
      .some((part) => layers.has(`names:${part}`));
  const outside = map.outside.filter(
    ({ id }) => layers.has('outside') || layers.has(`outside:${id}`),
  );
  const rule = new Set(map.modules.filter(({ tags }) => tags.length > 0).map(({ id }) => id));
  const ownerOf = (path: string) => map.modules.find(({ id }) => id === path)?.owner;
  const isShown = (owner = '') => layers.has('owners') || layers.has(`owners:${owner}`);
  /** Whoever imports the rule and changes when somebody else asks. That arrow names both. */
  const crosses = ({ to, otherOwner }: { to: string; otherOwner: boolean }) =>
    otherOwner && rule.has(to) && isShown(ownerOf(to));
  const crossing = new Set(map.imports.filter(crosses).map(({ from }) => from));
  const drawn = new Set([...map.modules, ...outside].map(({ id }) => id));
  return {
    modules: map.modules.map(({ id, owner, touched, broken, missing, watched, tags }) => {
      const state = missing ? 'missing' : broken ? 'broken' : touched ? 'touched' : undefined;
      return {
        id,
        ...(named(id) || state ? {} : { label: HIDDEN }),
        ...(owner && (isShown(owner) || crossing.has(id)) ? { owner } : {}),
        ...(state ? { state } : {}),
        ...(watched && layers.has('watched') ? { watched } : {}),
        ...(tags.length > 0 && layers.has('rule') ? { tags } : {}),
      };
    }),
    outside,
    imports: map.imports
      .filter(({ to, change }) => change !== 'removed' && drawn.has(to))
      .map((one) => {
        const { from, to, typeOnly, change } = one;
        const label = crosses(one) ? 'lo pide otra gente' : one.label;
        return {
          from,
          to,
          typeOnly,
          ...(change ? { state: 'touched' as const } : {}),
          ...(label ? { label } : {}),
        };
      }),
  };
}
