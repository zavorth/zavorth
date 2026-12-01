import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nProvider, OverlayErrorBoundary, ThemeProvider } from '@zavorth/ui';
import { PetOverlayApp } from './pet-overlay-app';

export function mountPetOverlay(): void {
  const customStyleElement = document.createElement('style');
  customStyleElement.textContent = 'html,body,#root{background:transparent !important;}';
  document.head.appendChild(customStyleElement);

  const mountContainer = document.getElementById('root');
  if (!mountContainer) return;

  createRoot(mountContainer).render(
    <StrictMode>
      <OverlayErrorBoundary boundaryName="pet-overlay">
        <ThemeProvider>
          <I18nProvider locale="en">
            <PetOverlayApp />
          </I18nProvider>
        </ThemeProvider>
      </OverlayErrorBoundary>
    </StrictMode>,
  );
}
