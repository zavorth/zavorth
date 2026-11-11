import React, { useEffect } from 'react';
import { Button, useTranslator } from '@zavorth/ui';

/** How long the toast stays before it goes away, in milliseconds. */
const DISMISS_AFTER_MS = 3000;

/** How the toast speaks about the dictation that ended. */
export type VoiceToastTone = 'success' | 'info' | 'warning' | 'danger';

export interface VoiceStatusToastProps {
  /** How the toast speaks about the dictation that ended. */
  readonly tone: VoiceToastTone;
  /** What the toast says. */
  readonly message: string;
  /** Called when the toast goes away. */
  readonly onDismiss: () => void;
}

const TONE_CLASSES: Record<VoiceToastTone, string> = {
  success: 'border-zv-line-success',
  info: 'border-zv-line-accent',
  warning: 'border-zv-line-warning',
  danger: 'border-zv-line-danger',
};

/**
 * What the dictation did, said once and briefly.
 *
 * The toast goes away on its own, because a result that waits for a click is
 * a result the operator has to dismiss before they can work.
 */
export const VoiceStatusToast: React.FC<VoiceStatusToastProps> = ({ tone, message, onDismiss }) => {
  const t = useTranslator();

  useEffect(() => {
    const timer = window.setTimeout(onDismiss, DISMISS_AFTER_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [message, onDismiss]);

  return (
    <div
      className={`pointer-events-auto flex items-center gap-3 rounded-lg border bg-zv-overlay px-3 py-2 shadow-zv-sm ${TONE_CLASSES[tone]}`}
      role={tone === 'danger' ? 'alert' : 'status'}
    >
      <span className="text-xs text-zv-primary">{message}</span>
      <Button variant="ghost" size="sm" onClick={onDismiss}>
        {t('voice.island.dismiss')}
      </Button>
    </div>
  );
};
