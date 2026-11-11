import React from 'react';
import { Button, useTranslator } from '@zavorth/ui';

import { voiceConsentAbilityCopy } from '@/core/voice/VoiceDictationCopy';

export interface VoiceConsentRowProps {
  /** The capabilities the operator still has to grant. */
  readonly scopes: readonly string[];
  /** The capabilities the operator already granted during this dictation. */
  readonly granted: readonly string[];
  /** Called when the operator allows one capability. */
  readonly onGrant: (scope: string) => void;
}

/**
 * The permission the dictation asks for.
 *
 * The island says what each capability unlocks and nothing more: the
 * runtime owns the list of capabilities, so the island never invents a
 * permission the machine did not ask for.
 */
export const VoiceConsentRow: React.FC<VoiceConsentRowProps> = ({ scopes, granted, onGrant }) => {
  const t = useTranslator();

  if (scopes.length === 0 && granted.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-2 border-t border-zv-line-subtle pt-2">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-sm font-medium text-zv-primary">{t('voice.consent.title')}</h2>
        <p className="text-xs text-zv-secondary">{t('voice.consent.description')}</p>
      </div>

      <ul className="flex flex-col gap-1.5">
        {scopes.map((scope) => (
          <li key={scope} className="flex items-center justify-between gap-3">
            <span className="text-xs text-zv-secondary">{t(voiceConsentAbilityCopy(scope))}</span>
            <Button variant="primary" size="sm" onClick={() => onGrant(scope)}>
              {t('voice.action.allow')}
            </Button>
          </li>
        ))}

        {granted.map((scope) => (
          <li key={scope} className="flex items-center justify-between gap-3">
            <span className="text-xs text-zv-secondary">{t(voiceConsentAbilityCopy(scope))}</span>
            <span className="text-xs text-zv-success">{t('voice.consent.granted')}</span>
          </li>
        ))}
      </ul>
    </section>
  );
};
