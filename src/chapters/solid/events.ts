/** What the missions of the course can observe. The interface emits them; it never decides one. */
import type { SavedSummary } from './world';
import type { SolutionId, StepId } from './project';

export type AppId = 'proyecto' | 'pedidos' | 'navegador' | 'charla' | 'primer-dia';

export type LumenProjectEvent =
  // The project window
  | { type: 'project.opened'; path: string }
  | { type: 'project.searched'; text: string }
  /** «Guardar y probar» gave its answer. `applyJudged` builds it. */
  | ({ type: 'project.saved' } & SavedSummary)
  /** The project went back, or on, without the player writing it. */
  | { type: 'project.restored'; to: 'last-good' | 'mission' | 'undone' }
  | { type: 'project.restored'; to: 'solution'; solution: SolutionId }
  // A pull request
  | { type: 'pr.opened'; id: StepId }
  | { type: 'pr.decided'; id: StepId; decision: 'merged' | 'closed' }
  | { type: 'pr.compared'; id: StepId }
  // The desktop
  | { type: 'app.opened'; app: AppId }
  | { type: 'wiki.opened'; url: string }
  /** The reader reached the end of a Wiki page. */
  | { type: 'wiki.read'; url: string }
  /** Charla is in front and every message so far has arrived. */
  | { type: 'chat.caughtUp' }
  | { type: 'guide.tab'; tab: 'mission' | 'map' | 'manual' };
