import React from 'react';
import { useStore } from '@nanostores/react';
import { WakeIndicatorSurface } from '@zavorth/ui';
import {
  clearWakeIndicator,
  wakeIndicatorSurfaceStateStore,
  wakeIndicatorTranscriptStore,
  wakeIndicatorVoiceStatusStore,
} from '../../core/surfaces/FloatingSurfaceBus';
import { reducedMotionStore } from '../../core/surfaces/ReducedMotionDetector';

export const DesktopWakeIndicatorSurface: React.FC = () => {
  const state = useStore(wakeIndicatorSurfaceStateStore);
  const voiceStatus = useStore(wakeIndicatorVoiceStatusStore);
  const transcriptText = useStore(wakeIndicatorTranscriptStore);
  const reducedMotion = useStore(reducedMotionStore);

  if (state === 'hidden') {
    return null;
  }

  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-auto">
      <WakeIndicatorSurface
        state={state}
        voiceStatus={voiceStatus}
        transcriptText={transcriptText}
        reducedMotion={reducedMotion}
        onDismiss={() => clearWakeIndicator()}
      />
    </div>
  );
};
