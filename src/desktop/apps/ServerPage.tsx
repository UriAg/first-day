/**
 * A page served by a container on prod-01 (M3.5's nginx, the Playground), or the Browser's own
 * error page when the connection fails. The HTML is the server's: it is shown in a sandboxed
 * frame, with no scripts, as a browser would draw it.
 */
import type { ServerPageView } from './serverPageView';

export function ServerPage({ page }: { page: ServerPageView }) {
  if (page.outcome !== 'page') {
    const [headline, detail] = (page.error ?? '').split(' · ');
    return (
      <div className="browser__offline browser__error" role="alert">
        <h2>{headline}</h2>
        {detail && <p>{detail}</p>}
      </div>
    );
  }
  const html = page.contentType?.includes('html') ?? /<html/i.test(page.body ?? '');
  if (!html) return <pre className="browser__plain">{page.body}</pre>;
  return (
    <iframe
      className="browser__frame"
      title="Página del servidor"
      sandbox=""
      // Links would leave the simulation: they open as popups, which the sandbox blocks.
      srcDoc={`<base target="_blank">${page.body ?? ''}`}
    />
  );
}
