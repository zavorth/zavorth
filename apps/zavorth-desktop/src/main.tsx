import React from 'react';
import ReactDOM from 'react-dom/client';
import '@vscode/codicons/dist/codicon.css';
import '@zavorth/ui/styles.css';
import './styles.css';
import App from './App';
import { startNativeChromeSync } from './core/bridge/NativeChrome';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Failed to find the root element in index.html');
}

startNativeChromeSync();

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
