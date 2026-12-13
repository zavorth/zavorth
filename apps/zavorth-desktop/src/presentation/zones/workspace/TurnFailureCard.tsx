import React from 'react';
import { FailureCard, triggerHaptic, useTranslator, type FailureCardActionType } from '@zavorth/ui';
import { openSettings } from '@/core/settings/SettingsBus';
import { createNewSession } from '@/core/session/SessionBus';
import { inferErrorSurface } from '@/core/failure/errorSurfaceInference';
import { desktopBridge } from '@/core/bridge/DesktopBridge';

export interface TurnFailureCardProps {
  readonly errorText?: string | null;
  readonly rawSurface?: unknown;
  readonly provider?: string | null;
  readonly model?: string | null;
  readonly onRetry?: () => void;
  readonly onCompress?: () => void;
  readonly onEditLastPrompt?: () => void;
}

export const TurnFailureCard: React.FC<TurnFailureCardProps> = ({
  errorText,
  rawSurface,
  provider,
  model,
  onRetry,
  onCompress,
  onEditLastPrompt,
}) => {
  const t = useTranslator();
  const surface = inferErrorSurface({
    errorText,
    rawSurface,
    provider,
    model,
  });

  const handleAction = (action: FailureCardActionType) => {
    triggerHaptic('selection');
    switch (action) {
      case 'retry':
        onRetry?.();
        return;
      case 'chooseModel':
      case 'switchProvider':
        openSettings('models');
        return;
      case 'updateApiKey':
      case 'signInAgain':
      case 'signInFreeTier':
        openSettings('providers');
        return;
      case 'compress':
        onCompress?.();
        return;
      case 'startNewSession':
        void createNewSession();
        return;
      case 'editMessage':
        onEditLastPrompt?.();
        return;
      case 'openZavorthFolder':
        if (desktopBridge.isElectron) {
          void desktopBridge.openFileExternal('');
        } else {
          openSettings('general');
        }
        return;
    }
  };

  return (
    <div data-testid="assistant-turn-failure-card" className="pt-1">
      <FailureCard
        body={surface?.code === 'unknown' ? t('error.layer.runtime.body') : undefined}
        variant="inline"
        surface={surface}
        errorText={errorText ?? undefined}
        onAction={handleAction}
      />
    </div>
  );
};
