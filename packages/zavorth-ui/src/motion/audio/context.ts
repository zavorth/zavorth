/**
 * Sovereign WebAudio Context and Master Gain Node Management.
 *
 * Implements lazy singleton initialization in accordance with ADR-004 and ADR-034.
 * In sovereign environments, WebAudio is strictly MUTED by default and will never
 * instantiate an AudioContext until explicitly unmuted by operator preference.
 */

interface WebAudioWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

let sharedContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let audioMuted = true; // ADR-004: strictly muted by default

/**
 * Returns whether WebAudio sound effects are currently muted.
 */
export function isAudioMuted(): boolean {
  return audioMuted;
}

/**
 * Sets the global WebAudio mute policy state.
 */
export function setAudioMuted(muted: boolean): void {
  audioMuted = muted;
  if (muted && masterGain && sharedContext) {
    try {
      masterGain.gain.setValueAtTime(0, sharedContext.currentTime);
    } catch {
      // Safe no-op on teardown
    }
  } else if (!muted && masterGain && sharedContext) {
    try {
      masterGain.gain.setValueAtTime(0.55, sharedContext.currentTime);
    } catch {
      // Safe no-op on restoration
    }
  }
}

/**
 * Toggles WebAudio mute state, returning the new muted boolean.
 */
export function toggleAudioMuted(): boolean {
  setAudioMuted(!audioMuted);
  return audioMuted;
}

/**
 * Lazily retrieves the shared AudioContext singleton.
 * Returns null in SSR environments, unsupported browsers, or when muted.
 */
export function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined' || audioMuted) {
    return null;
  }

  try {
    if (!sharedContext) {
      const audioWin = window as WebAudioWindow;
      const AudioCtor = window.AudioContext || audioWin.webkitAudioContext;
      if (!AudioCtor) {
        return null;
      }

      sharedContext = new AudioCtor();
      masterGain = sharedContext.createGain();
      masterGain.gain.value = 0.55;
      masterGain.connect(sharedContext.destination);
    }

    if (sharedContext.state === 'suspended') {
      void sharedContext.resume().catch(() => undefined);
    }

    return sharedContext;
  } catch {
    return null;
  }
}

/**
 * Returns the shared master gain node if the audio context is active.
 */
export function getMasterAudioGain(): GainNode | null {
  if (audioMuted) {
    return null;
  }
  const ctx = getAudioContext();
  if (!ctx) return null;
  return masterGain;
}

export interface AudioDispatchEvent {
  readonly cue: string;
  readonly params: Record<string, unknown>;
  readonly timestamp: number;
}

export type AudioDispatchObserver = (event: AudioDispatchEvent) => void;

let audioObservers: AudioDispatchObserver[] = [];

/**
 * Registers an observer for audio cue dispatches (used by ChannelInspector / diagnostic tools).
 */
export function registerAudioObserver(observer: AudioDispatchObserver): () => void {
  audioObservers.push(observer);
  return () => {
    audioObservers = audioObservers.filter((obs) => obs !== observer);
  };
}

/**
 * Dispatches an audio notification event to all registered observers.
 */
export function notifyAudioDispatch(cue: string, params: Record<string, unknown>): void {
  const event: AudioDispatchEvent = { cue, params, timestamp: Date.now() };
  for (const observer of audioObservers) {
    try {
      observer(event);
    } catch {
      // Observer boundary protection
    }
  }
}

/**
 * For testing and cleanup purposes: closes and resets the shared AudioContext.
 */
export function resetAudioContextForTesting(): void {
  if (sharedContext) {
    try {
      void sharedContext.close().catch(() => undefined);
    } catch {
      // Ignored
    }
  }
  sharedContext = null;
  masterGain = null;
  audioMuted = true;
  audioObservers = [];
}
