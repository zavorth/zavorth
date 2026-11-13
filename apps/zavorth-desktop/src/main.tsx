import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { useStore } from '@nanostores/react';
import { I18nProvider, ToastProvider } from '@zavorth/ui';
import '@vscode/codicons/dist/codicon.css';
import '@zavorth/ui/styles.css';
import './styles.css';
import App from './App';
import { startNativeChromeSync } from './core/bridge/NativeChrome';
import {
  initializeLocale,
  localeOverridesStore,
  localeStore,
  requestMissingTranslations,
} from './core/i18n/LocaleBus';
import { initializeTheme } from './core/theme/ThemeBus';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Failed to find the root element in index.html');
}

startNativeChromeSync();
initializeTheme();

/**
 * The root of the desktop.
 *
 * The locale is a host decision, so the provider is mounted here: the design
 * system reads the copy, and the desktop owns which language that is. The
 * runtime is asked for the entries the bundled catalogue does not cover, and
 * its answer arrives as an override — a missing translation never blocks the
 * first paint.
 */
const Root: React.FC = () => {
  const locale = useStore(localeStore);
  const overrides = useStore(localeOverridesStore);

  useEffect(() => {
    void initializeLocale().then(() => requestMissingTranslations());
  }, []);

  return (
    <I18nProvider locale={locale} overrides={overrides}>
      <ToastProvider position="bottom-right" />
      <App />
    </I18nProvider>
  );
};

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
