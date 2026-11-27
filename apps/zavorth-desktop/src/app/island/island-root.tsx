import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { OverlayErrorBoundary } from '@zavorth/ui';
import { IslandApp } from './IslandApp';

export function mountIsland(): void {
  const style = document.createElement('style');
  style.textContent =
    'html,body,#root{background:transparent !important;overflow:hidden;margin:0;padding:0;}';
  document.head.appendChild(style);

  const root = document.getElementById('root');
  if (!root) return;

  createRoot(root).render(
    <StrictMode>
      <OverlayErrorBoundary boundaryName="island">
        <IslandApp standalone />
      </OverlayErrorBoundary>
    </StrictMode>,
  );
}
