import { atom } from 'nanostores';
import {
  getAudioContext,
  playTick,
  registerHapticChannel,
  setHapticsMuted,
  type HapticPattern,
  type HapticPulse,
} from '@zavorth/ui';
import {
  readScopedSetting,
  writeScopedSetting,
  KNOWN_SETTINGS,
} from '../settings/ScopedSettingsStore';

export const HAPTICS_MUTED_STORAGE_KEY = 'zavorth.presentation.haptics_muted';

function readStoredMuted(): boolean {
  return readScopedSetting(KNOWN_SETTINGS.HAPTICS_MUTED, true, {
    legacyKey: HAPTICS_MUTED_STORAGE_KEY,
  });
}

function persistMuted(muted: boolean, previous: boolean): void {
  const options = {
    legacyKey: HAPTICS_MUTED_STORAGE_KEY,
    syncLegacyKey: true,
    throwOnError: true,
  } as const;
  try {
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_MUTED, muted, options);
  } catch (error: unknown) {
    try {
      writeScopedSetting(KNOWN_SETTINGS.HAPTICS_MUTED, previous, options);
    } catch (rollbackError: unknown) {
      throw new AggregateError(
        [error, rollbackError],
        'Failed to save the haptics preference and restore its previous persisted value.',
      );
    }
    throw error;
  }
}

export const hapticsMutedStore = atom<boolean>(readStoredMuted());

let initialized = false;
let warmupAttached = false;

function readChannelPreference(key: string): boolean {
  const globalValue = readScopedSetting(key, true);
  return readScopedSetting(key, globalValue, { scope: 'profile' }) === true;
}

function dispatchPulse(pulse: HapticPulse): void {
  if (hapticsMutedStore.get()) return;

  if (readChannelPreference(KNOWN_SETTINGS.HAPTICS_SOUND)) {
    const pitch = 0.85 + (pulse.intensity ?? 0.5) * 0.4;
    playTick(pitch);
  }

  if (
    readChannelPreference(KNOWN_SETTINGS.HAPTICS_VIBRATION)
    && typeof navigator !== 'undefined'
    && typeof navigator.vibrate === 'function'
  ) {
    navigator.vibrate(pulse.duration);
  }
}

/**
 * Physical haptic channel backed by WebAudio micro-ticks and navigator.vibrate.
 */
export function physicalHapticChannel(pattern: HapticPattern): void {
  if (hapticsMutedStore.get()) return;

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
  const previous = hapticsMutedStore.get();
  persistMuted(muted, previous);
  hapticsMutedStore.set(muted);
  setHapticsMuted(muted);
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
