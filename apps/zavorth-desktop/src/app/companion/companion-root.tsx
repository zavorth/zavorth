import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider, OverlayErrorBoundary, ThemeProvider } from '@zavorth/ui';
import { CompanionApp } from './CompanionApp';

export function mountCompanion(): void {
  const style = document.createElement('style');
  style.textContent =
    'html,body,#root{background:transparent !important;overflow:hidden;margin:0;padding:0;}';
  document.head.appendChild(style);

  const root = document.getElementById('root');
  if (!root) return;

  createRoot(root).render(
    <StrictMode>
      <OverlayErrorBoundary boundaryName="companion">
        <ThemeProvider>
          <I18nProvider locale="en">
            <CompanionApp />
          </I18nProvider>
        </ThemeProvider>
      </OverlayErrorBoundary>
    </StrictMode>,
  );
}
