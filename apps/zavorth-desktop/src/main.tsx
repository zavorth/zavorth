import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { useStore } from '@nanostores/react';
import { I18nProvider, RootErrorBoundary, ThemeProvider, ToastProvider } from '@zavorth/ui';
import '@vscode/codicons/dist/codicon.css';
import '@zavorth/ui/styles.css';
import './styles.css';
import App from './App';
import { startNativeChromeSync } from './core/bridge/NativeChrome';
import { initializeRuntimeBrowserAuth } from './core/auth/RuntimeBrowserSession';
import { DeepLinkBridge } from './core/shell/DeepLinkBridge';
import { McpInstallDeepLinkDialog } from './presentation/zones/marketplace/McpInstallDeepLinkDialog';
import {
  initializeLocale,
  localeOverridesStore,
  localeStore,
  requestMissingTranslations,
} from './core/i18n/LocaleBus';
import { initializeGateway, shutdownGateway } from './core/gateway';
import { initializeCustomTheme, syncThemeWithUi } from './core/theme/CustomThemeBus';
import { rendererLogger } from './core/logging/rendererLogger.js';
import { initializeInputModality } from './core/input/InputModality';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Failed to find the root element in index.html');
}

startNativeChromeSync();
initializeRuntimeBrowserAuth();
initializeCustomTheme();
initializeInputModality();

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

  useEffect(() => {
    const surfaceParam =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('surface')
        : null;
    if (surfaceParam === 'companion') {
      return;
    }

    const initGateway = async () => {
      try {
        await initializeGateway({
          onConnectionChange: (state) => {
            rendererLogger.info('[Root] Gateway connection state:', state);
          },
        });
      } catch (error) {
        rendererLogger.warn(
          '[Root] Gateway initialization failed; continuing with offline surfaces:',
          error instanceof Error ? error.message : String(error),
        );
      }
    };

    void initGateway();

    return () => {
      void shutdownGateway();
    };
  }, []);

  return (
    <I18nProvider locale={locale} overrides={overrides}>
      <ThemeProvider onThemeChange={syncThemeWithUi}>
        <RootErrorBoundary>
          <ToastProvider position="bottom-right" />
          <DeepLinkBridge />
          <McpInstallDeepLinkDialog />
          <App />
        </RootErrorBoundary>
      </ThemeProvider>
    </I18nProvider>
  );
};

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>
);
