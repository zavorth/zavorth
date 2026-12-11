import React from 'react';
import { useStore } from '@nanostores/react';
import { HudSurface, useTranslator } from '@zavorth/ui';
import {
  hideFloatingSurface,
  hudClickThroughStore,
  hudSurfaceStateStore,
  hudTranscriptStore,
  ingestHudTranscriptLine,
  toggleHudClickThrough,
} from '../../core/surfaces/FloatingSurfaceBus';
import { sendConversationMessage } from '../../core/conversation/DesktopConversationService';
import { assertConversationAccepted } from '../../core/conversation/ConversationService';
import { reducedMotionStore } from '../../core/surfaces/ReducedMotionDetector';
import { rendererLogger } from '../../core/logging/rendererLogger.js';

export interface DesktopHudSurfaceProps {
  readonly standalone?: boolean;
}

export const DesktopHudSurface: React.FC<DesktopHudSurfaceProps> = ({
  standalone = false,
}) => {
  const t = useTranslator();
  const state = useStore(hudSurfaceStateStore);
  const transcript = useStore(hudTranscriptStore);
  const reducedMotion = useStore(reducedMotionStore);
  const clickThrough = useStore(hudClickThroughStore);

  if (state === 'hidden') {
    return null;
  }

  const wrapperClass = standalone
    ? 'min-h-screen w-full flex flex-col items-center p-2 gap-1.5'
    : 'fixed top-12 right-6 z-50 flex flex-col items-end gap-1.5';

  const handleSubmitPrompt = (text: string) => {
    ingestHudTranscriptLine(`hud-${Date.now()}`, text);
    void sendConversationMessage({ message: text })
      .then(assertConversationAccepted)
      .catch((error: unknown) => {
        rendererLogger.error('[DesktopHudSurface] Failed to dispatch HUD message:', error);
      });
  };

  return (
    <div
      className={`${wrapperClass} ${clickThrough ? 'pointer-events-none' : 'pointer-events-auto'}`}
    >
      <button
        type="button"
        data-testid="hud-click-through-toggle"
        onClick={() => toggleHudClickThrough()}
        className="pointer-events-auto rounded-full border border-zv-line/70 bg-zv-overlay/90 px-2.5 py-0.5 text-[10.5px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer shadow-sm"
      >
        {clickThrough ? t('hud.clickThroughActive') : t('hud.clickThrough')}
      </button>
      <HudSurface
        state={state}
        clickThrough={clickThrough}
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
