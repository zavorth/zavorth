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

export interface DesktopWakeIndicatorSurfaceProps {
  readonly standalone?: boolean;
}

export const DesktopWakeIndicatorSurface: React.FC<DesktopWakeIndicatorSurfaceProps> = ({
  standalone = false,
}) => {
  const state = useStore(wakeIndicatorSurfaceStateStore);
  const voiceStatus = useStore(wakeIndicatorVoiceStatusStore);
  const transcriptText = useStore(wakeIndicatorTranscriptStore);
  const reducedMotion = useStore(reducedMotionStore);

  if (state === 'hidden') {
    return null;
  }

  const wrapperClass = standalone
    ? 'min-h-screen w-full flex items-center justify-center p-2 pointer-events-auto'
    : 'fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-auto';

  return (
    <div className={wrapperClass}>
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
