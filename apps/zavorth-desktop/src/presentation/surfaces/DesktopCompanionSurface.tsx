import React from 'react';
import { useStore } from '@nanostores/react';
import { CompanionSurface } from '@zavorth/ui';
import {
  companionMessageStore,
  companionMoodStore,
  companionSurfaceStateStore,
  hideFloatingSurface,
} from '../../core/surfaces/FloatingSurfaceBus';
import { reducedMotionStore } from '../../core/surfaces/ReducedMotionDetector';

export const DesktopCompanionSurface: React.FC = () => {
  const state = useStore(companionSurfaceStateStore);
  const mood = useStore(companionMoodStore);
  const message = useStore(companionMessageStore);
  const reducedMotion = useStore(reducedMotionStore);

  if (state === 'hidden') {
    return null;
  }

  return (
    <div className="fixed bottom-12 right-8 z-50 pointer-events-auto">
      <CompanionSurface
        state={state}
        mood={mood}
        message={message}
        reducedMotion={reducedMotion}
        onDismiss={() => hideFloatingSurface('companion', 'user-dismiss')}
        onActionClick={(action) => {
          console.log('[Companion] Action clicked:', action);
        }}
      />
    </div>
  );
};
