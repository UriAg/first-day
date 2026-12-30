/**
 * The only door to the analytics service: to change the service, change this file.
 *
 * Vercel's free plan has no custom events, so a step of a course is sent as a visit to a page
 * that does not exist (`/docker/act4/m4.2/done`). The list is in docs/architecture/analytics.md.
 * Outside a Vercel build `window.va` is missing and nothing is sent.
 */
import { pageview } from '@vercel/analytics';

export function send(...path: string[]): void {
  try {
    const url = `/${path.map((part) => encodeURIComponent(part.toLowerCase())).join('/')}`;
    pageview({ route: url, path: url });
  } catch {
    // Measuring never breaks the game.
  }
}
