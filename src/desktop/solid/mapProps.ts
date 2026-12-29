/** The project's map, with what the story has revealed so far (`MapLayer`). */
import { projectMap, type SolidWorld } from '../../chapters/solid';
import type { ProjectMapProps } from '../../visualizations/project/ProjectMap';
import type { WorkspaceState } from './workspace';

export type MapProps = Pick<ProjectMapProps, 'modules' | 'outside' | 'imports'>;

const HIDDEN = '· · ·';

/** Null until the compiler has read the project once. */
export function mapProps(
  { world, view }: Pick<WorkspaceState, 'world' | 'view'>,
  layers: ReadonlySet<string>,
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
    path
      .replace(/\.ts$/, '')
      .split('/')
      .some((part) => layers.has(`names:${part}`));
  const outside = map.outside.filter(
    ({ id }) => layers.has('outside') || layers.has(`outside:${id}`),
  );
  const drawn = new Set([...map.modules, ...outside].map(({ id }) => id));
  return {
    modules: map.modules.map(({ id, owner, touched, broken, missing, watched, tags }) => {
      const state = missing ? 'missing' : broken ? 'broken' : touched ? 'touched' : undefined;
      return {
        id,
        ...(named(id) || state ? {} : { label: HIDDEN }),
        ...(owner && (layers.has('owners') || layers.has(`owners:${owner}`)) ? { owner } : {}),
        ...(state ? { state } : {}),
        ...(watched && layers.has('watched') ? { watched } : {}),
        ...(tags.length > 0 && layers.has('rule') ? { tags } : {}),
      };
    }),
    outside,
    imports: map.imports
      .filter(({ to, change }) => change !== 'removed' && drawn.has(to))
      .map(({ from, to, typeOnly, change }) => ({
        from,
        to,
        typeOnly,
        ...(change ? { state: 'touched' as const } : {}),
      })),
  };
}
