import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './app/App';
import './ui/base.css';
import { applyTheme } from './ui/theme';
import { reloadForNewVersion } from './app/recovery';
import { trackActivity } from './ui/motion/activity';

applyTheme();
// Endless decorative loops pause while nobody is using the page (see activity.ts).
trackActivity();

// A file of the app failed to load (a new version was published since this tab opened).
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
