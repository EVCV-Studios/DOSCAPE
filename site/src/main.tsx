import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';

// The build writes each page's HTML (site/prerender.mjs), so the page is
// usually on screen already; React then takes over and draws it afresh.
const root = document.getElementById('root')!;
if (root.hasChildNodes()) document.documentElement.classList.add('from-html');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
