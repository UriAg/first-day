/**
 * The apps of a course about a TypeScript project. They only show and tell: no engine, no course,
 * no company. Import them from the course's desktop, never from the catalog: they bring CodeMirror.
 */
export { ProjectApp } from './ProjectApp';
export type { OpenTabs, PanelRequest, ProjectAppProps } from './ProjectApp';
export { PullRequestView } from './PullRequestView';
export type {
  PullRequest,
  PullRequestDecision,
  PullRequestResult,
  PullRequestTests,
  PullRequestViewProps,
  TestCount,
} from './PullRequestView';
export type { OpenRequest, Problem, RequestedCheck, SaveStatus, TypeEscapeNote } from './types';
