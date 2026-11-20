import React from 'react';
import { useStore } from '@nanostores/react';
import { HudSurface } from '@zavorth/ui';
import {
  hideFloatingSurface,
  hudSurfaceStateStore,
} from '../../core/surfaces/FloatingSurfaceBus';
import { reducedMotionStore } from '../../core/surfaces/ReducedMotionDetector';

export const DesktopHudSurface: React.FC = () => {
  const state = useStore(hudSurfaceStateStore);
  const reducedMotion = useStore(reducedMotionStore);

  if (state === 'hidden') {
    return null;
  }

  return (
    <div className="fixed top-12 right-6 z-50 pointer-events-auto shadow-2xl">
      <HudSurface
        state={state}
        title="Zavorth Head-Up Display"
        reducedMotion={reducedMotion}
        onDismiss={() => hideFloatingSurface('hud', 'user-dismiss')}
      />
    </div>
  );
};
