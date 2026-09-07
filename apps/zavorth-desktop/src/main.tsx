import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { MascotOverlayApp } from './mascot-overlay/MascotOverlayApp';
import { LocalizationProvider } from './i18n/LocalizationProvider';
import './styles.css';
import './styles/design-system.css';
import './styles/right-rail.css';
import './styles/premium-shell.css';
import './chat-sidebar-v2.css';
import './composer-v2.css';
import './composer/composer-popovers.css';
import './thread/thread-turns.css';
import './shell/shell-notice.css';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Zavorth desktop root element was not found.');
}

const isOverlay = new URLSearchParams(window.location.search).get('win') === 'overlay';

createRoot(rootElement).render(
  <React.StrictMode>
    <LocalizationProvider>
      {isOverlay ? <MascotOverlayApp /> : <App />}
    </LocalizationProvider>
  </React.StrictMode>,
);
