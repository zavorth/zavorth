import React from 'react';
import { useStore } from '@nanostores/react';
import { QuickEntrySurface } from '@zavorth/ui';
import {
  hideFloatingSurface,
  quickEntrySurfaceStateStore,
  quickEntryTargetStore,
  submitQuickEntryPrompt,
} from '../../core/surfaces/FloatingSurfaceBus';
import { reducedMotionStore } from '../../core/surfaces/ReducedMotionDetector';

export const DesktopQuickEntrySurface: React.FC = () => {
  const state = useStore(quickEntrySurfaceStateStore);
  const target = useStore(quickEntryTargetStore);
  const reducedMotion = useStore(reducedMotionStore);

  if (state === 'hidden') {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-24 bg-black/40 backdrop-blur-xs pointer-events-auto">
      <QuickEntrySurface
        state={state}
        defaultTarget={target}
        reducedMotion={reducedMotion}
        onSubmit={({ text, target: nextTarget }) => {
          submitQuickEntryPrompt(text, nextTarget);
        }}
        onDismiss={() => hideFloatingSurface('quick-entry', 'user-dismiss')}
      />
    </div>
  );
};
