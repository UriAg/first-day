import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './desktop/App';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Element #root not found');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
