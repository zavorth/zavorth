import React, { useCallback } from 'react';
import { useStore } from '@nanostores/react';
import { motion, useReducedMotion } from 'motion/react';
import { Button, useTranslator } from '@zavorth/ui';
import { IconMicrophone } from '@tabler/icons-react';

import {
  resolveVoiceCopy,
  voiceActivityCopy,
  voiceOutcomeCopy,
} from '@/core/voice/VoiceDictationCopy';
import {
  clearVoiceOutcome,
  resetVoiceIsland,
  voiceIslandStore,
} from '@/core/voice/VoiceIslandStore';
import { endVoiceCapture, grantVoiceConsent } from '@/core/voice/VoiceDictationController';
import type { VoiceDictationOutcomeStatus } from '@/core/bridge/DesktopBridge';

import { VoiceConsentRow } from './VoiceConsentRow';
import { VoiceStatusToast } from './VoiceStatusToast';
import type { VoiceToastTone } from './VoiceStatusToast';
import { VoiceTranscript } from './VoiceTranscript';
import { VoiceWaveform } from './VoiceWaveform';

/**
 * How the toast speaks about the dictation that ended.
 *
 * The tone is a decision of the surface: the runtime says what happened, the
 * island says how it looks.
 */
const toneOfOutcome = (outcome: VoiceDictationOutcomeStatus): VoiceToastTone => {
  if (outcome === 'completed') {
    return 'success';
  }
  if (outcome === 'copied') {
    return 'info';
  }
  if (outcome === 'empty-transcript') {
    return 'warning';
  }
  return 'danger';
};

/**
 * The voice island — the surface of the dictation.
 *
 * The island composes and nothing else: it reads what the session published,
 * it draws it, and it asks the session to do the two things an operator can
 * ask for — stop the capture, allow a capability.
 */
export const VoiceIsland: React.FC = () => {
  const t = useTranslator();
  const reduceMotion = useReducedMotion() === true;
  const state = useStore(voiceIslandStore);

  const activity = voiceActivityCopy(state);
  const outcome = voiceOutcomeCopy(state);

  const onGrant = useCallback((scope: string) => {
    void grantVoiceConsent(scope);
  }, []);

  const onDismissIsland = useCallback(() => {
    resetVoiceIsland();
  }, []);

  const onDismissToast = useCallback(() => {
    clearVoiceOutcome();
  }, []);

  const isActive = state.status === 'listening' || state.status === 'transcribing';
  const hasConsent = state.pendingConsent.length > 0 || state.grantedConsent.length > 0;
  const showIsland = isActive || state.transcript !== null || hasConsent || activity !== null;

  if (!showIsland && outcome === null) {
    return null;
  }

  return (
    <>
      {showIsland ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-6">
          <motion.section
            className="pointer-events-auto flex w-full max-w-xl flex-col gap-3 rounded-xl border border-zv-line bg-zv-raised px-4 py-3 shadow-zv-sm"
            aria-label={t('voice.island.label')}
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.18, ease: 'easeOut' }}
          >
            <div className="flex items-center gap-3">
              <IconMicrophone size={16} className="shrink-0 text-zv-accent" aria-hidden="true" />
              <VoiceWaveform level={state.level} />
              <p className="flex-1 text-sm text-zv-secondary" aria-live="polite">
                {activity ? resolveVoiceCopy(activity, t) : ''}
              </p>
              {state.status === 'listening' ? (
                <Button variant="ghost" size="sm" onClick={endVoiceCapture}>
                  {t('voice.island.stop')}
                </Button>
              ) : null}
              {!isActive ? (
                <Button variant="ghost" size="sm" onClick={onDismissIsland}>
                  {t('voice.island.dismiss')}
                </Button>
              ) : null}
            </div>

            {state.transcript !== null ? <VoiceTranscript text={state.transcript} /> : null}

            {hasConsent ? (
              <VoiceConsentRow
                scopes={state.pendingConsent}
                granted={state.grantedConsent}
                onGrant={onGrant}
              />
            ) : null}
          </motion.section>
        </div>
      ) : null}

      {outcome !== null && state.outcome !== null ? (
        <div className="pointer-events-none fixed bottom-6 right-6 z-40">
          <VoiceStatusToast
            tone={toneOfOutcome(state.outcome)}
            message={resolveVoiceCopy(outcome, t)}
            onDismiss={onDismissToast}
          />
        </div>
      ) : null}
    </>
  );
};
