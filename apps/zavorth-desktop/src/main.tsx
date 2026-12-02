import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { useStore } from '@nanostores/react';
import { I18nProvider, ThemeProvider, ToastProvider, useTranslator } from '@zavorth/ui';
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
import { initializeGateway, shutdownGateway } from './core/gateway';
import { initializeCustomTheme, syncThemeWithUi } from './core/theme/CustomThemeBus';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Failed to find the root element in index.html');
}

startNativeChromeSync();
initializeCustomTheme();

/** The overrides of a locale that has none, kept stable between renders. */
const NO_OVERRIDES: Readonly<Record<string, string>> = {};

const GatewayErrorView: React.FC<{ error: Error }> = ({ error }) => {
  const t = useTranslator();
  return (
    <div className="flex h-full items-center justify-center bg-zv-canvas text-zv-danger p-8">
      <div className="text-center">
        <h2 className="text-lg font-semibold mb-2">{t('gateway.error.title')}</h2>
        <p className="text-zv-muted mb-4">{t('gateway.error.hint')}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-lg bg-zv-accent text-zv-accent-contrast hover:bg-zv-accent-hover"
        >
          {t('action.retry')}
        </button>
      </div>
    </div>
  );
};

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
  const [gatewayError, setGatewayError] = useState<Error | null>(null);

  useEffect(() => {
    void initializeLocale().then(() => requestMissingTranslations());
  }, []);

  useEffect(() => {
    let mounted = true;

    const initGateway = async () => {
      try {
        await initializeGateway({
          onConnectionChange: (state) => {
            console.log('[Root] Gateway connection state:', state);
          },
          onError: (error) => {
            if (mounted) {
              setGatewayError(error);
            }
          },
        });
      } catch (error) {
        if (mounted) {
          setGatewayError(error instanceof Error ? error : new Error(String(error)));
        }
      }
    };

    void initGateway();

    return () => {
      mounted = false;
      void shutdownGateway();
    };
  }, []);

  // In Electron, a failed gateway connection shows the diagnostic screen.
  // In a browser dev preview without the IPC bridge, gateway initialization
  // fails; render the shell so UI work remains possible while gateway-backed
  // surfaces stay offline.
  if (gatewayError && typeof window !== 'undefined' && (window as any).zavorthDesktop) {
    return (
      <I18nProvider locale={locale} overrides={overrides}>
        <ThemeProvider onThemeChange={syncThemeWithUi}>
          <ToastProvider position="bottom-right" />
          <GatewayErrorView error={gatewayError} />
        </ThemeProvider>
      </I18nProvider>
    );
  }

  return (
    <I18nProvider locale={locale} overrides={overrides}>
      <ThemeProvider onThemeChange={syncThemeWithUi}>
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
