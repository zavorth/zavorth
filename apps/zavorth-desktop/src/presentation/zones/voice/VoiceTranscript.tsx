import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslator } from '@zavorth/ui';

/** The delay each character waits for the one before it, in seconds. */
const CHARACTER_DELAY = 0.012;

/** The longest a transcript waits before its last character shows up. */
const MAX_DELAY_STEPS = 40;

export interface VoiceTranscriptProps {
  /** What was heard. */
  readonly text: string;
}

/**
 * The transcript of the dictation.
 *
 * The words arrive one by one, because a dictation that appears all at once
 * hides the fact that it is being written. An operator who asked for reduced
 * motion gets the whole sentence at once.
 */
export const VoiceTranscript: React.FC<VoiceTranscriptProps> = ({ text }) => {
  const t = useTranslator();
  const reduceMotion = useReducedMotion() === true;
  const characters = Array.from(text);

  return (
    <p
      className="max-h-24 overflow-y-auto text-sm leading-relaxed text-zv-primary"
      aria-label={t('voice.transcript.label')}
    >
      {characters.map((character, index) => (
        <motion.span
          key={`${index}-${character}`}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{
            duration: reduceMotion ? 0 : 0.12,
            delay: reduceMotion ? 0 : Math.min(index, MAX_DELAY_STEPS) * CHARACTER_DELAY,
          }}
        >
          {character}
        </motion.span>
      ))}
    </p>
  );
};
