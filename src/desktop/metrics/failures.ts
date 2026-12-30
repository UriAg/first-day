import { send } from './send';

/** Errors of the page, by kind and once each per visit: never their message, it may hold data. */
export function measureFailures(target: Window = window): () => void {
  const sent = new Set<string>();
  const report = (error: unknown) => {
    const kind = error instanceof Error && /^\w{1,40}$/.test(error.name) ? error.name : 'unknown';
    if (sent.has(kind)) return;
    sent.add(kind);
    send('failure', kind);
  };
  const onError = (event: ErrorEvent) => {
    report(event.error);
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    report(event.reason);
  };
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}
