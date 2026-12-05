import React, { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/presentation/shell/WorkspaceShell';
import { FeatureFlagsPanel } from '@/core/gateway';
import type { FloatingSurfaceType } from '@zavorth/ui';
import { bootstrapDedicatedSurfaceWindow } from '@/core/surfaces/FloatingSurfaceBus';
import {
  DesktopHudSurface,
  DesktopIslandSurface,
  DesktopWakeIndicatorSurface,
} from '@/presentation/surfaces';
import { CompanionApp } from '@/app/companion/CompanionApp';
import { OverlayErrorBoundary } from '@zavorth/ui';
import { PetOverlayApp } from '@/app/pet-overlay/pet-overlay-app';
import { IntroRevealSurface } from '@/app/intro-reveal/intro-reveal-surface';
import { ArtifactAppSurface } from '@/presentation/surfaces/ArtifactAppSurface';
import { UpdateNoticeHost } from '@/presentation/shell/UpdateNoticeHost';
import { getSurfaceDesktopApi } from '@/app/surface-bridge';

const DEDICATED_SURFACE_TYPES: readonly FloatingSurfaceType[] = [
  'island',
  'hud',
  'companion',
  'wake-indicator',
];

type StandaloneWindowSurface = FloatingSurfaceType | 'pet-overlay' | 'intro' | 'artifact-app';

function resolveDedicatedSurfaceTarget(): {
  readonly kind: StandaloneWindowSurface | null;
  readonly busType: FloatingSurfaceType | null;
  readonly id?: string;
} {
  if (typeof window === 'undefined') return { kind: null, busType: null };
  const params = new URLSearchParams(window.location.search);
  const rawType = params.get('surface');
  const surfaceId = params.get('surfaceId') ?? undefined;
  if (rawType && DEDICATED_SURFACE_TYPES.includes(rawType as FloatingSurfaceType)) {
    return {
      kind: rawType as FloatingSurfaceType,
      busType: rawType as FloatingSurfaceType,
      id: surfaceId,
    };
  }
  if (rawType === 'pet-overlay') {
    return { kind: 'pet-overlay', busType: null, id: surfaceId };
  }
  if (rawType === 'intro' || rawType === 'intro-reveal') {
    return { kind: 'intro', busType: null, id: surfaceId };
  }
  if (rawType === 'artifact-app') {
    return { kind: 'artifact-app', busType: null, id: surfaceId };
  }
  return { kind: null, busType: null };
}

const DedicatedIntroRevealSurface: React.FC = () => {
  useEffect(() => {
    document.title = 'Zavorth';
    const prevFontSize = document.documentElement.style.fontSize;
    document.documentElement.style.fontSize = '150%';
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        getSurfaceDesktopApi()?.introReveal?.ready?.();
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      document.documentElement.style.fontSize = prevFontSize;
    };
  }, []);

  return <IntroRevealSurface />;
};

export const App: React.FC = () => {
  const [showFeatureFlags, setShowFeatureFlags] = useState(false);
  const dedicatedTarget = resolveDedicatedSurfaceTarget();
  const dedicatedSurface = dedicatedTarget.kind;

  useEffect(() => {
    if (!dedicatedTarget.kind) return;
    if (typeof document !== 'undefined') {
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
    }
    if (!dedicatedTarget.busType) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    void bootstrapDedicatedSurfaceWindow(dedicatedTarget.busType, dedicatedTarget.id).then((unsub) => {
      if (disposed) {
        unsub();
      } else {
        cleanup = unsub;
      }
    });
    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [dedicatedTarget.kind, dedicatedTarget.busType, dedicatedTarget.id]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key === 'F') {
        event.preventDefault();
        setShowFeatureFlags((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (dedicatedSurface === 'island') return <DesktopIslandSurface standalone />;
  if (dedicatedSurface === 'hud') return <DesktopHudSurface standalone />;
  if (dedicatedSurface === 'companion') {
    return (
      <OverlayErrorBoundary boundaryName="companion">
        <CompanionApp />
      </OverlayErrorBoundary>
    );
  }
  if (dedicatedSurface === 'wake-indicator') return <DesktopWakeIndicatorSurface standalone />;
  if (dedicatedSurface === 'pet-overlay') return <PetOverlayApp />;
  if (dedicatedSurface === 'intro') return <DedicatedIntroRevealSurface />;
  if (dedicatedSurface === 'artifact-app') {
    return <ArtifactAppSurface surfaceId={dedicatedTarget.id} />;
  }

  return (
    <>
      <WorkspaceShell />
      <FeatureFlagsPanel isOpen={showFeatureFlags} onClose={() => setShowFeatureFlags(false)} />
      <UpdateNoticeHost />
    </>
  );
};

export default App;
