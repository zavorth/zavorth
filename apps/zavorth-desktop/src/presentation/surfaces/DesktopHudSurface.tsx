import React from 'react';
import { useStore } from '@nanostores/react';
import { HudSurface } from '@zavorth/ui';
import {
  hideFloatingSurface,
  hudSurfaceStateStore,
  hudTranscriptStore,
  ingestHudTranscriptLine,
} from '../../core/surfaces/FloatingSurfaceBus';
import { sendConversationMessage } from '../../core/conversation/DesktopConversationService';
import { assertConversationAccepted } from '../../core/conversation/ConversationService';
import { reducedMotionStore } from '../../core/surfaces/ReducedMotionDetector';

export interface DesktopHudSurfaceProps {
  readonly standalone?: boolean;
}

export const DesktopHudSurface: React.FC<DesktopHudSurfaceProps> = ({
  standalone = false,
}) => {
  const state = useStore(hudSurfaceStateStore);
  const transcript = useStore(hudTranscriptStore);
  const reducedMotion = useStore(reducedMotionStore);

  if (state === 'hidden') {
    return null;
  }

  const wrapperClass = standalone
    ? 'min-h-screen w-full flex items-start justify-center p-2 pointer-events-auto'
    : 'fixed top-12 right-6 z-50 pointer-events-auto';

  const handleSubmitPrompt = (text: string) => {
    ingestHudTranscriptLine(`hud-${Date.now()}`, text);
    void sendConversationMessage({ message: text })
      .then(assertConversationAccepted)
      .catch((error: unknown) => {
        console.error('[DesktopHudSurface] Failed to dispatch HUD message:', error);
      });
  };

  return (
    <div className={wrapperClass}>
      <HudSurface
        state={state}
        reducedMotion={reducedMotion}
        onSubmitPrompt={handleSubmitPrompt}
        onDismiss={() => hideFloatingSurface('hud', 'user-dismiss')}
      >
        {transcript.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {transcript.map((item) => (
              <div
                key={item.id}
                style={{
                  fontSize: '12.5px',
                  lineHeight: 1.48,
                  padding: '6px 10px',
                  borderRadius: '8px',
                  background: 'var(--zv-alias-surface-sunken)',
                  border: '1px solid var(--zv-alias-border-subtle)',
                  color: 'var(--zv-alias-text-primary)',
                }}
              >
                {item.text}
              </div>
            ))}
          </div>
        ) : undefined}
      </HudSurface>
    </div>
  );
};
