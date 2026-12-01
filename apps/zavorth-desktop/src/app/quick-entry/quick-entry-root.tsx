import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider, OverlayErrorBoundary, ThemeProvider } from '@zavorth/ui';
import { QuickEntryApp } from './quick-entry-app';

export function mountQuickEntry(): void {
  const style = document.createElement('style');
  style.textContent = 'html,body,#root{background:transparent !important;}';
  document.head.appendChild(style);

  const root = document.getElementById('root');
  if (!root) return;

  createRoot(root).render(
    <StrictMode>
      <OverlayErrorBoundary boundaryName="quick-entry">
        <ThemeProvider>
          <I18nProvider locale="en">
            <QuickEntryApp standalone />
          </I18nProvider>
        </ThemeProvider>
      </OverlayErrorBoundary>
    </StrictMode>,
  );
}
