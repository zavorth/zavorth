/**
 * Synthesized WebAudio Cue Soundbank for Zavorth UI.
 *
 * Implements procedural audio cues for intro reveals, voice activation, background thinking,
 * and turn completion without shipping binary audio asset files.
 */

import { getAudioContext, getMasterAudioGain, isAudioMuted } from './context';

export interface IntroPad {
  readonly setLevel: (level: number) => void;
  readonly stop: () => void;
}

function applyExponentialEnvelope(
  gainNode: GainNode,
  startTime: number,
  peakGain: number,
  attackSec: number,
  decaySec: number,
): void {
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.exponentialRampToValueAtTime(Math.max(peakGain, 0.0002), startTime + attackSec);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + attackSec + decaySec);
}

/**
 * Procedural lowpass chord pad used during intro and welcoming reveals.
 * Synthesizes a warm D3/A3/D4 detuned triad whose cutoff frequency brightens from 600Hz to 1500Hz.
 */
export function startPad(): IntroPad {
  const context = getAudioContext();
  const master = getMasterAudioGain();

  if (!context || !master || isAudioMuted()) {
    return { setLevel: () => undefined, stop: () => undefined };
  }

  try {
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    filter.Q.value = 0.4;

    const padGain = context.createGain();
    padGain.gain.value = 0;

    filter.connect(padGain);
    padGain.connect(master);

    const voiceDefinitions = [
      { freq: 146.83, detune: -4, amp: 0.5 },
      { freq: 220.0, detune: 3, amp: 0.35 },
      { freq: 293.66, detune: -2, amp: 0.28 },
    ] as const;

    const oscillators: OscillatorNode[] = [];

    for (const voice of voiceDefinitions) {
      const osc = context.createOscillator();
      const voiceGain = context.createGain();

      osc.type = 'triangle';
      osc.frequency.value = voice.freq;
      osc.detune.value = voice.detune;
      voiceGain.gain.value = voice.amp;

      osc.connect(voiceGain);
      voiceGain.connect(filter);
      osc.start();
      oscillators.push(osc);
    }

    return {
      setLevel: (level: number) => {
        if (isAudioMuted()) return;
        const now = context.currentTime;
        const targetCutoff = 600 + Math.max(0, Math.min(1, level)) * 900;
        filter.frequency.cancelScheduledValues(now);
        filter.frequency.setTargetAtTime(targetCutoff, now, 0.5);
        padGain.gain.setTargetAtTime(level * 0.11, now, 0.35);
      },
      stop: () => {
        const now = context.currentTime;
        padGain.gain.setTargetAtTime(0, now, 0.4);
        setTimeout(() => {
          for (const osc of oscillators) {
            try {
              osc.stop();
            } catch {
              // Ignore stopped node
            }
          }
        }, 1600);
      },
    };
  } catch {
    return { setLevel: () => undefined, stop: () => undefined };
  }
}

/**
 * Plays a short, percussive downward tick chime.
 */
export function playTick(pitchMultiplier = 1): void {
  const context = getAudioContext();
  const master = getMasterAudioGain();
  if (!context || !master || isAudioMuted()) return;

  try {
    const t0 = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(587.33 * pitchMultiplier, t0);
    osc.frequency.exponentialRampToValueAtTime(440 * pitchMultiplier, t0 + 0.12);

    applyExponentialEnvelope(gain, t0, 0.09, 0.004, 0.22);
    osc.connect(gain);
    gain.connect(master);

    osc.start(t0);
    osc.stop(t0 + 0.3);
  } catch {
    // WebAudio safety boundary
  }
}

/**
 * Plays an upward harmonic swell transition cue.
 */
export function playSwell(): void {
  const context = getAudioContext();
  const master = getMasterAudioGain();
  if (!context || !master || isAudioMuted()) return;

  try {
    const t0 = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t0);
    osc.frequency.exponentialRampToValueAtTime(220, t0 + 2.4);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.07, t0 + 1.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.2);

    osc.connect(gain);
    gain.connect(master);

    osc.start(t0);
    osc.stop(t0 + 3.4);
  } catch {
    // WebAudio safety boundary
  }
}

/**
 * Plays a two-note harmonious latch lock sound.
 */
export function playLatch(): void {
  const context = getAudioContext();
  const master = getMasterAudioGain();
  if (!context || !master || isAudioMuted()) return;

  try {
    const t0 = context.currentTime;
    const voices = [
      { freq: 293.66, gain: 0.13, delay: 0 },
      { freq: 440.0, gain: 0.09, delay: 0.03 },
    ] as const;

    for (const v of voices) {
      const osc = context.createOscillator();
      const gain = context.createGain();

      osc.type = 'sine';
      osc.frequency.value = v.freq;
      applyExponentialEnvelope(gain, t0 + v.delay, v.gain, 0.014, 0.7);

      osc.connect(gain);
      gain.connect(master);
      osc.start(t0 + v.delay);
      osc.stop(t0 + v.delay + 0.8);
    }
  } catch {
    // WebAudio safety boundary
  }
}

/**
 * Plays an affirmative 4-tone resolve flourish.
 */
export function playResolve(): void {
  const context = getAudioContext();
  const master = getMasterAudioGain();
  if (!context || !master || isAudioMuted()) return;

  try {
    const t0 = context.currentTime;
    const partials = [
      { freq: 587.33, amp: 0.08, delay: 0 },
      { freq: 739.99, amp: 0.07, delay: 0.1 },
      { freq: 880.0, amp: 0.06, delay: 0.2 },
      { freq: 1174.66, amp: 0.05, delay: 0.32 },
    ] as const;

    for (const partial of partials) {
      const osc = context.createOscillator();
      const gain = context.createGain();

      osc.type = 'triangle';
      osc.frequency.value = partial.freq;
      applyExponentialEnvelope(gain, t0 + partial.delay, partial.amp, 0.02, 1.1);

      osc.connect(gain);
      gain.connect(master);
      osc.start(t0 + partial.delay);
      osc.stop(t0 + partial.delay + 1.2);
    }
  } catch {
    // WebAudio safety boundary
  }
}

/**
 * Plays a rising two-tone wake word acknowledgement chime (G5 -> C6).
 */
export function playWakeSound(): void {
  const context = getAudioContext();
  const master = getMasterAudioGain();
  if (!context || !master || isAudioMuted()) return;

  try {
    const t0 = context.currentTime + 0.01;
    const chimeTones = [
      { freq: 783.99, dur: 0.12, gain: 0.06, delay: 0 },
      { freq: 1046.5, dur: 0.28, gain: 0.07, delay: 0.1 },
    ] as const;

    for (const tone of chimeTones) {
      const osc = context.createOscillator();
      const gain = context.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(tone.freq, t0 + tone.delay);
      applyExponentialEnvelope(gain, t0 + tone.delay, tone.gain, 0.008, tone.dur);

      osc.connect(gain);
      gain.connect(master);
      osc.start(t0 + tone.delay);
      osc.stop(t0 + tone.delay + tone.dur + 0.02);
    }
  } catch {
    // WebAudio safety boundary
  }
}

let thinkingTimer: ReturnType<typeof setTimeout> | null = null;
let thinkingStepCount = 0;

/**
 * Returns whether the background thinking sound generator is running.
 */
export function isThinkingSoundActive(): boolean {
  return thinkingTimer !== null;
}

/**
 * Starts a calm, intermittent ambient thinking tone generator.
 */
export function startThinkingSound(): void {
  if (thinkingTimer !== null || isAudioMuted()) {
    return;
  }

  const triggerStep = (): void => {
    if (!isAudioMuted()) {
      const context = getAudioContext();
      const master = getMasterAudioGain();
      if (context && master) {
        try {
          const pitch = thinkingStepCount % 2 === 0 ? 392 : 329.6;
          const t0 = context.currentTime + 0.01;
          const osc = context.createOscillator();
          const gain = context.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(pitch, t0);
          osc.frequency.exponentialRampToValueAtTime(pitch * 0.72, t0 + 0.16);

          applyExponentialEnvelope(gain, t0, 0.08, 0.02, 0.16);
          osc.connect(gain);
          gain.connect(master);
          osc.start(t0);
          osc.stop(t0 + 0.18);
        } catch {
          // Ignored
        }
      }
    }

    thinkingStepCount += 1;
    const nextInterval = 900;
    thinkingTimer = setTimeout(triggerStep, nextInterval);
  };

  thinkingTimer = setTimeout(triggerStep, 400);
}

/**
 * Stops the active thinking tone loop.
 */
export function stopThinkingSound(): void {
  if (thinkingTimer !== null) {
    clearTimeout(thinkingTimer);
    thinkingTimer = null;
  }
}

/**
 * Plays a resolving three-tone completion chime (C5 -> E5 -> G5).
 */
export function playCompletionSound(variantId = 1): void {
  const context = getAudioContext();
  const master = getMasterAudioGain();
  if (!context || !master || isAudioMuted()) return;

  try {
    const t0 = context.currentTime + 0.01;
    const baseFreq = variantId === 2 ? 440 : 523.25;
    const chord = [
      { freq: baseFreq, gain: 0.07, delay: 0, dur: 0.25 },
      { freq: baseFreq * 1.25, gain: 0.065, delay: 0.08, dur: 0.35 },
      { freq: baseFreq * 1.5, gain: 0.06, delay: 0.18, dur: 0.5 },
    ] as const;

    for (const note of chord) {
      const osc = context.createOscillator();
      const gain = context.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, t0 + note.delay);
      applyExponentialEnvelope(gain, t0 + note.delay, note.gain, 0.01, note.dur);

      osc.connect(gain);
      gain.connect(master);
      osc.start(t0 + note.delay);
      osc.stop(t0 + note.delay + note.dur + 0.02);
    }
  } catch {
    // WebAudio safety boundary
  }
}
