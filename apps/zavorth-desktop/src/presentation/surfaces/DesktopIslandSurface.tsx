import React from 'react';
import { useStore } from '@nanostores/react';
import { IslandSurface } from '@zavorth/ui';
import {
  hideFloatingSurface,
  islandModeStore,
  islandMoodStore,
  islandSurfaceStateStore,
  islandViewStore,
} from '../../core/surfaces/FloatingSurfaceBus';
import { reducedMotionStore } from '../../core/surfaces/ReducedMotionDetector';

export const DesktopIslandSurface: React.FC = () => {
  const state = useStore(islandSurfaceStateStore);
  const mode = useStore(islandModeStore);
  const view = useStore(islandViewStore);
  const mood = useStore(islandMoodStore);
  const reducedMotion = useStore(reducedMotionStore);

  if (state === 'hidden') {
    return null;
  }

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 pointer-events-auto">
      <IslandSurface
        state={state}
        mode={mode}
        view={view}
        mood={mood}
        reducedMotion={reducedMotion}
        onToggleMode={(next) => islandModeStore.set(next)}
        onDismiss={() => hideFloatingSurface('island', 'user-dismiss')}
      />
    </div>
  );
};
