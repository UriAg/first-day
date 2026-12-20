import { Analytics } from '@vercel/analytics/react';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './desktop/App';
import { ScreenGate } from './desktop/ScreenGate';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Element #root not found');

createRoot(root).render(
  <StrictMode>
    <ScreenGate>
      <App />
    </ScreenGate>
    {/* Vercel Web Analytics (anonymous page views, no cookies), only in a Vercel build: elsewhere
        its script does not exist. Vercel exposes VITE_VERCEL_ENV to Vite builds. */}
    {import.meta.env.VITE_VERCEL_ENV ? <Analytics /> : null}
  </StrictMode>,
);
