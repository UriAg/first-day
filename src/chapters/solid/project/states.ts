import type { CaseInfo } from '../../../../reference/solid/checks/types.ts';
import { ADDS } from '../../../../reference/solid/checks/adds.ts';
import type { Project } from '../../../simulators/typescript/project';

/** Groups files by the first `depth` folders after `root`. */
export function filesUnder(
  files: Readonly<Record<string, string>>,
  root: string,
  depth: number,
): Record<string, Project> {
  const groups: Record<string, Record<string, string>> = {};
  for (const [path, text] of Object.entries(files)) {
    const parts = path.slice(path.indexOf(root) + root.length).split('/');
    const group = (groups[parts.slice(0, depth).join('/')] ??= {});
    group[parts.slice(depth).join('/')] = text;
  }
  return groups;
}

export interface State {
  /** Before the solution: the state it starts from, and what the story adds. */
  before: Project;
  files: Project;
  /** The project when its test was seen failing, for the solutions that need one. */
  red: Project | null;
}

/** Puts each solution on top of the one it starts from. They come in order. */
export function resolveStates(
  bases: Record<string, Project>,
  own: Record<string, Project>,
  cases: readonly CaseInfo[],
): Record<string, State> {
  const states: Record<string, State> = {};
  for (const [act, files] of Object.entries(bases)) {
    states[act] = { before: files, files, red: null };
  }
  for (const { step, name, from, deletes = [] } of cases) {
    const start = states[from]?.files;
    if (!start) throw new Error(`${step}/${name} starts from ${from}, which is not here`);
    const before = { ...start, ...(ADDS as Record<string, Project | undefined>)[step] };
    const files: Record<string, string> = { ...before };
    const seen: Record<string, string> = {};
    for (const [path, text] of Object.entries(own[`${step}/${name}`] ?? {})) {
      if (path.startsWith('red/')) seen[path.slice('red/'.length)] = text;
      else files[path] = text;
    }
    for (const path of deletes) Reflect.deleteProperty(files, path);
    const hasRed = Object.keys(seen).length > 0;
    states[`${step}/${name}`] = { before, files, red: hasRed ? { ...before, ...seen } : null };
  }
  return states;
}
