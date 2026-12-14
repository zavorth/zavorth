import { atom } from 'nanostores';
import {
  COMPLETION_SOUND_PRESETS,
  getAudioContext,
  playCompletionSound,
  playWakeSound,
  setAudioMuted,
  startThinkingSound,
  stopThinkingSound,
  triggerHaptic,
} from '@zavorth/ui';
import { readScopedSetting, writeScopedSetting } from '@/core/settings/ScopedSettingsStore';
import { hapticsMutedStore } from './HapticsBus';

const COMPLETION_ENABLED_KEY = 'sensory.completion_sound_enabled';
const COMPLETION_PRESET_KEY = 'sensory.completion_sound_preset';
const VIBE_HEARTS_ENABLED_KEY = 'sensory.vibe_hearts_enabled';

export const completionSoundEnabledStore = atom<boolean>(
  readScopedSetting(COMPLETION_ENABLED_KEY, true, { scope: 'global' }),
);

export const completionSoundPresetStore = atom<number>(
  readScopedSetting(COMPLETION_PRESET_KEY, 1, { scope: 'global' }),
);

export const vibeHeartsEnabledStore = atom<boolean>(
  readScopedSetting(VIBE_HEARTS_ENABLED_KEY, true, { scope: 'global' }),
);

export interface VibeBurstSignal {
  readonly id: number;
  readonly count: number;
}

export const vibeBurstSignalStore = atom<VibeBurstSignal>({ id: 0, count: 0 });

const HEART_GLYPH_MARKERS: readonly string[] = [
  String.fromCodePoint(0x2764, 0xFE0F),
  String.fromCodePoint(0x2764),
  '\uD83D\uDC96',
  '\uD83D\uDC9C',
  '\uD83D\uDC99',
  '\uD83E\uDEF6',
  '\uD83D\uDC95',
  '\uD83D\uDC93',
  '<3',
];

export function setCompletionSoundEnabled(enabled: boolean): void {
  completionSoundEnabledStore.set(enabled);
  writeScopedSetting(COMPLETION_ENABLED_KEY, enabled, { scope: 'global' });
}

export function setCompletionSoundPreset(presetId: number): void {
  const valid = COMPLETION_SOUND_PRESETS.some((p) => p.id === presetId) ? presetId : 1;
  completionSoundPresetStore.set(valid);
  writeScopedSetting(COMPLETION_PRESET_KEY, valid, { scope: 'global' });
}

export function setVibeHeartsEnabled(enabled: boolean): void {
  vibeHeartsEnabledStore.set(enabled);
  writeScopedSetting(VIBE_HEARTS_ENABLED_KEY, enabled, { scope: 'global' });
}

function resumeAudioIfSuspended(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Browser autoplay restriction ignored until user gesture.
    });
  }
}

export function previewSelectedCompletionSound(presetId?: number): void {
  setAudioMuted(false);
  resumeAudioIfSuspended();
  const id = presetId ?? completionSoundPresetStore.get();
  playCompletionSound(id);
}

export function playTurnCompletionCue(): void {
  triggerHaptic('streamDone');
  if (!completionSoundEnabledStore.get() || hapticsMutedStore.get()) {
    return;
  }
  setAudioMuted(false);
  resumeAudioIfSuspended();
  playCompletionSound(completionSoundPresetStore.get());
}

export function playTurnErrorCue(): void {
  triggerHaptic('error');
}

/** Looping thinking bed while a turn streams (same gate as the other cues). */
export function startThinkingCue(): void {
  if (!completionSoundEnabledStore.get() || hapticsMutedStore.get()) {
    return;
  }
  setAudioMuted(false);
  resumeAudioIfSuspended();
  startThinkingSound();
}

export function stopThinkingCue(): void {
  stopThinkingSound();
}

export function playVoiceWakeCue(): void {
  triggerHaptic('selection');
  if (!completionSoundEnabledStore.get() || hapticsMutedStore.get()) {
    return;
  }
  setAudioMuted(false);
  resumeAudioIfSuspended();
  playWakeSound();
}

export function shouldTriggerVibeHearts(text: string): boolean {
  if (!text) return false;
  for (const marker of HEART_GLYPH_MARKERS) {
    if (text.includes(marker)) {
      return true;
    }
  }
  return false;
}

export function triggerVibeHeartsBurst(count = 10): void {
  if (!vibeHeartsEnabledStore.get()) return;
  const clamped = Math.max(4, Math.min(14, count));
  const current = vibeBurstSignalStore.get();
  vibeBurstSignalStore.set({
    id: current.id + 1,
    count: clamped,
  });
}

export { COMPLETION_SOUND_PRESETS };
