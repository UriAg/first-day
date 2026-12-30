import { Analytics } from '@vercel/analytics/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './desktop/App';
import { ScreenGate } from './desktop/ScreenGate';
import { measureFailures } from './desktop/metrics/failures';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Element #root not found');

measureFailures();

createRoot(root).render(
  <StrictMode>
    {/* Vercel Web Analytics (anonymous, no cookies), only in a Vercel build: elsewhere its script
        does not exist. Vercel exposes VITE_VERCEL_ENV to Vite builds. It goes first and sends the
        site's own visit by hand: the courses' steps are visits too (desktop/metrics/send.ts), and
        an automatic one could take the address of the last step. */}
    {import.meta.env.VITE_VERCEL_ENV ? <Analytics route="/" path="/" /> : null}
    <ScreenGate>
      <App />
    </ScreenGate>
  </StrictMode>,
);
