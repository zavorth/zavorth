import { atom } from 'nanostores';
import {
  getAudioContext,
  playTick,
  registerHapticChannel,
  setHapticsMuted,
  type HapticPattern,
  type HapticPulse,
} from '@zavorth/ui';

export const HAPTICS_MUTED_STORAGE_KEY = 'zavorth.presentation.haptics_muted';

function readStoredMuted(): boolean {
  if (typeof localStorage === 'undefined') {
    return true;
  }
  const raw = localStorage.getItem(HAPTICS_MUTED_STORAGE_KEY);
  if (raw === 'false') return false;
  if (raw === 'true') return true;
  return true; // Default muted per ADR-004
}

function persistMuted(muted: boolean): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(HAPTICS_MUTED_STORAGE_KEY, String(muted));
  }
}

export const hapticsMutedStore = atom<boolean>(readStoredMuted());

let initialized = false;
let warmupAttached = false;

function dispatchPulse(pulse: HapticPulse): void {
  const pitch = 0.85 + (pulse.intensity ?? 0.5) * 0.4;
  playTick(pitch);

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(pulse.duration);
  }
}

/**
 * Physical haptic channel backed by WebAudio micro-ticks and navigator.vibrate.
 */
export function physicalHapticChannel(pattern: HapticPattern): void {
  let accumulatedDelay = 0;
  for (const pulse of pattern) {
    accumulatedDelay += pulse.delay ?? 0;
    if (accumulatedDelay === 0) {
      dispatchPulse(pulse);
    } else {
      setTimeout(() => {
        dispatchPulse(pulse);
      }, accumulatedDelay);
    }
  }
}

/**
 * Updates haptics mute state and persists to zavorth.presentation.haptics_muted.
 */
export function setDesktopHapticsMuted(muted: boolean): void {
  hapticsMutedStore.set(muted);
  setHapticsMuted(muted);
  persistMuted(muted);
}

export function toggleDesktopHapticsMuted(): boolean {
  const next = !hapticsMutedStore.get();
  setDesktopHapticsMuted(next);
  return next;
}

/**
 * Initializes the physical haptic channel, syncs persisted mute state,
 * and attaches a one-time AudioContext warmup listener on first user gesture.
 */
export function initDesktopHaptics(): void {
  const muted = readStoredMuted();
  hapticsMutedStore.set(muted);
  setHapticsMuted(muted);
  registerHapticChannel(physicalHapticChannel);

  if (!initialized) {
    initialized = true;
  }

  if (!warmupAttached && typeof window !== 'undefined') {
    warmupAttached = true;
    const warmup = (): void => {
      window.removeEventListener('pointerdown', warmup);
      window.removeEventListener('keydown', warmup);
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().then(undefined, (err: unknown) => {
          console.debug('[HapticsBus] AudioContext warmup skipped:', err);
        });
      }
    };
    window.addEventListener('pointerdown', warmup, { once: true, passive: true });
    window.addEventListener('keydown', warmup, { once: true, passive: true });
  }
}
