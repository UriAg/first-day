/** What the Browser shows for a prod-01 address (see ServerPage). */
export interface ServerPageView {
  outcome: 'page' | 'refused' | 'unknown-host' | 'tls';
  status?: number;
  body?: string;
  contentType?: string;
  /** With an error: "No se puede acceder a este sitio · …". */
  error?: string;
}

/** The tab's title: the page's `<title>`, or the host for an error. */
export function serverPageTitle(page: ServerPageView, host: string): string {
  if (page.outcome !== 'page') return host;
  const title = /<title>([^<]*)<\/title>/i.exec(page.body ?? '')?.[1]?.trim();
  return title || host;
}
