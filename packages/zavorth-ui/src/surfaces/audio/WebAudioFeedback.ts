export type SurfaceSoundCue =
  | 'wake'
  | 'listening'
  | 'thinking'
  | 'success'
  | 'dismiss'
  | 'error';

export interface SurfaceAudioOptions {
  readonly volume?: number;
  readonly muted?: boolean;
}

let cachedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) return null;

    if (!cachedAudioContext || cachedAudioContext.state === 'closed') {
      cachedAudioContext = new AudioCtx();
    }
    return cachedAudioContext;
  } catch {
    return null;
  }
}

/**
 * Procedural synthesized sound feedback for floating surfaces.
 * Purely synthesized via WebAudio API — zero external mp3/wav assets required.
 * Gracefully degrades to a silent no-op when WebAudio is unavailable or muted.
 */
export function playSurfaceFeedbackCue(
  cue: SurfaceSoundCue,
  options?: SurfaceAudioOptions,
): boolean {
  if (options?.muted) return false;

  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    const volume = Math.min(1, Math.max(0, options?.volume ?? 0.15));
    masterGain.gain.setValueAtTime(volume, now);
    masterGain.connect(ctx.destination);

    switch (cue) {
      case 'wake': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.15);

        masterGain.gain.setValueAtTime(volume, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

        osc.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.2);
        return true;
      }

      case 'listening': {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(330, now);

        masterGain.gain.setValueAtTime(volume * 0.8, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

        osc.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.12);
        return true;
      }

      case 'thinking': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.linearRampToValueAtTime(620, now + 0.1);

        masterGain.gain.setValueAtTime(volume * 0.6, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

        osc.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.15);
        return true;
      }

      case 'success': {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(523.25, now);
        osc2.frequency.setValueAtTime(659.25, now);

        masterGain.gain.setValueAtTime(volume, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

        osc1.connect(masterGain);
        osc2.connect(masterGain);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.25);
        osc2.stop(now + 0.25);
        return true;
      }

      case 'dismiss': {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(580, now);
        osc.frequency.exponentialRampToValueAtTime(290, now + 0.14);

        masterGain.gain.setValueAtTime(volume * 0.7, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

        osc.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.14);
        return true;
      }

      case 'error': {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.setValueAtTime(196, now + 0.08);

        masterGain.gain.setValueAtTime(volume * 0.9, now);
        masterGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

        osc.connect(masterGain);
        osc.start(now);
        osc.stop(now + 0.2);
        return true;
      }

      default:
        return false;
    }
  } catch {
    return false;
  }
}
