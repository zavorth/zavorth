import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { useStore } from '@nanostores/react';
import { I18nProvider, ThemeProvider, ToastProvider } from '@zavorth/ui';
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

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Failed to find the root element in index.html');
}

startNativeChromeSync();

/** The overrides of a locale that has none, kept stable between renders. */
const NO_OVERRIDES: Readonly<Record<string, string>> = {};

/**
 * The root of the desktop.
 *
 * The locale is a host decision, so the provider is mounted here: the design
 * system reads the copy, and the desktop owns which language that is. The
 * runtime is asked for the entries the bundled catalogue does not cover, and
 * its answer arrives as an override — a missing translation never blocks the
 * first paint.
 *
 * The theme is the design system's own business. The desktop mounts the
 * provider and says nothing else: every surface, today and tomorrow, is
 * themed because it reads a role, not because the desktop told it to.
 */
const Root: React.FC = () => {
  const locale = useStore(localeStore);
  const overridesByLocale = useStore(localeOverridesStore);
  const overrides = overridesByLocale[locale] ?? NO_OVERRIDES;

  useEffect(() => {
    void initializeLocale().then(() => requestMissingTranslations());
  }, []);

  return (
    <I18nProvider locale={locale} overrides={overrides}>
      <ThemeProvider>
        <ToastProvider position="bottom-right" />
        <App />
      </ThemeProvider>
    </I18nProvider>
  );
};

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
