/** Git working copies of a simulated host. Plain TypeScript; see `git.ts`. */
export type * from './types';
export {
  formatStat,
  git,
  gitDate,
  headAt,
  lineChanges,
  pushCommit,
  repoAt,
  type GitResult,
} from './git';
