/** What the missions of the course can observe. The interface emits them; it never decides one. */
import type { WorkflowEvent } from '../../simulators/workflow';
import type { SavedSummary } from './world';
import type { SolutionId, StepId } from './project';

export type AppId = 'proyecto' | 'navegador' | 'charla' | 'primer-dia';

export type LumenProjectEvent =
  // The project window
  | { type: 'project.opened'; path: string }
  | { type: 'project.searched'; text: string }
  /** Saving ran the project's tests in the notebook. `applyJudged` builds it. */
  | ({ type: 'project.saved' } & SavedSummary)
  /** The project went back, or on, without the player writing it. */
  | { type: 'project.restored'; to: 'last-good' | 'mission' | 'undone' }
  | { type: 'project.restored'; to: 'solution'; solution: SolutionId }
  // From the notebook to production: `commit.pushed`, `pr.opened`, `ci.finished`, `deployed`…
  | WorkflowEvent
  /** A page of the store came into view, with what the code gives. */
  | { type: 'page.opened'; env: 'production' | 'local'; path: string }
  // A pull request of the story, to be read and decided (Acts 2, 3 and 5)
  | { type: 'story.prOpened'; id: StepId }
  | { type: 'pr.decided'; id: StepId; decision: 'merged' | 'closed' }
  | { type: 'pr.compared'; id: StepId }
  // The desktop
  | { type: 'app.opened'; app: AppId }
  | { type: 'wiki.opened'; url: string }
  /** The reader reached the end of a Wiki page. */
  | { type: 'wiki.read'; url: string }
  /** Charla is in front and every message so far has arrived. */
  | { type: 'chat.caughtUp' }
  /** The conversation in front, with every message so far in it. */
  | { type: 'chat.read'; with: string }
  | { type: 'guide.tab'; tab: 'mission' | 'map' | 'manual' };
