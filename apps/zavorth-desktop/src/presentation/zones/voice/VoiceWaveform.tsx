import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslator } from '@zavorth/ui';

/**
 * How much of the level each bar carries.
 *
 * The shape is fixed so the island reads the same way every time: a voice
 * that rises draws a taller middle, not a taller random bar.
 */
const BAR_WEIGHTS = [0.5, 0.8, 1, 0.7, 0.4] as const;

/** The height of a bar that hears nothing, in percent. */
const IDLE_HEIGHT = 18;

/** The height a bar grows to when the voice is at its loudest, in percent. */
const LOUD_HEIGHT = 78;

export interface VoiceWaveformProps {
  /** The level of the voice being heard, 0..1; null when nothing is heard. */
  readonly level: number | null;
}

/**
 * The waveform of the voice being heard.
 *
 * The level belongs to the runtime: the island draws the number the machine
 * measured, it never measures the microphone itself.
 */
export const VoiceWaveform: React.FC<VoiceWaveformProps> = ({ level }) => {
  const t = useTranslator();
  const reduceMotion = useReducedMotion() === true;

  return (
    <div
      className="flex h-6 items-end gap-[3px]"
      role="meter"
      aria-label={t('voice.waveform.label')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={level === null ? undefined : Math.round(level * 100)}
    >
      {BAR_WEIGHTS.map((weight, index) => {
        const height =
          level === null
            ? IDLE_HEIGHT
            : IDLE_HEIGHT + Math.round((LOUD_HEIGHT - IDLE_HEIGHT) * level * weight);

        return (
          <motion.div
            key={index}
            className="w-[3px] rounded-full bg-zv-accent-solid"
            initial={false}
            animate={{ height: `${height}%` }}
            transition={
              reduceMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 260, damping: 26, mass: 0.6 }
            }
          />
        );
      })}
    </div>
  );
};
