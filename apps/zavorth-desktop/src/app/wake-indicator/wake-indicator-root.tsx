import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { OverlayErrorBoundary } from '@zavorth/ui';
import { WakeIndicatorApp } from './wake-indicator-app';

export function mountWakeIndicator(): void {
  const transparentStyle = document.createElement('style');
  transparentStyle.textContent = 'html,body,#root{background:transparent !important;overflow:hidden;}';
  document.head.appendChild(transparentStyle);

  const containerRoot = document.getElementById('root');
  if (!containerRoot) return;

  createRoot(containerRoot).render(
    <StrictMode>
      <OverlayErrorBoundary boundaryName="wake-indicator">
        <WakeIndicatorApp />
      </OverlayErrorBoundary>
    </StrictMode>,
  );
}
