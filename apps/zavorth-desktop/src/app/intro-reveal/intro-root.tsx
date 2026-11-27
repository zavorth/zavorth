import { createRoot } from 'react-dom/client';
import { I18nProvider, OverlayErrorBoundary } from '@zavorth/ui';
import { getSurfaceDesktopApi } from '../surface-bridge';
import { IntroRevealSurface } from './intro-reveal-surface';
import { isOnboardingEnabled } from './intro-state';

export function mountIntroReveal(): void {
  if (!isOnboardingEnabled()) {
    return;
  }

  document.title = 'Zavorth';
  document.documentElement.style.fontSize = '150%';
  const root = document.getElementById('root');
  if (!root) return;

  createRoot(root).render(
    <OverlayErrorBoundary boundaryName="intro-reveal">
      <I18nProvider locale="en">
        <IntroRevealSurface />
      </I18nProvider>
    </OverlayErrorBoundary>,
  );

  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      getSurfaceDesktopApi()?.introReveal?.ready?.();
    }),
  );
}
