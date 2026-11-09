import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '@/components/error-boundary';
import { ThemeProvider } from '@/themes/context';
import { CompanionApp } from './CompanionApp';

/**
 * Boots the sovereign floating companion surface.
 */
export function mountCompanion(): void {
  const style = document.createElement('style');
  style.textContent =
    'html,body,#root{background:transparent !important;overflow:hidden;margin:0;padding:0;}';
  document.head.appendChild(style);

  const root = document.getElementById('root');
  if (!root) return;

  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary label="companion">
        <ThemeProvider>
          <CompanionApp />
        </ThemeProvider>
      </ErrorBoundary>
    </StrictMode>
  );
}
