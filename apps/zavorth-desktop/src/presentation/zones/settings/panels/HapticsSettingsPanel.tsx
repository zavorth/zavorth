import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator } from '@zavorth/ui';
import { IconVolume, IconSparkles } from '@tabler/icons-react';
import {
  hapticsMutedStore,
  toggleDesktopHapticsMuted,
} from '@/core/motion/HapticsBus';
import {
  COMPLETION_SOUND_PRESETS,
  completionSoundEnabledStore,
  completionSoundPresetStore,
  previewSelectedCompletionSound,
  setCompletionSoundEnabled,
  setCompletionSoundPreset,
  setVibeHeartsEnabled,
  triggerVibeHeartsBurst,
  vibeHeartsEnabledStore,
} from '@/core/motion/CompletionSoundBus';
import {
  activeProfileIdStore,
  readScopedSetting,
  writeScopedSetting,
  settingsVersionStore,
  KNOWN_SETTINGS,
  type SettingsScope,
} from '@/core/settings/ScopedSettingsStore';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

export const HapticsSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const hapticsMuted = useStore(hapticsMutedStore);
  const completionSoundEnabled = useStore(completionSoundEnabledStore);
  const completionSoundPreset = useStore(completionSoundPresetStore);
  const vibeHeartsEnabled = useStore(vibeHeartsEnabledStore);
  const activeProfile = useStore(activeProfileIdStore);
  const settingsVersion = useStore(settingsVersionStore);

  const [scope, setScope] = useState<SettingsScope>('global');
  const [mutationFailed, setMutationFailed] = useState(false);

  const [soundEnabled, setSoundEnabled] = useState(() =>
    readScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, true, { scope }),
  );
  const [vibrationEnabled, setVibrationEnabled] = useState(() =>
    readScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, true, { scope }),
  );

  useEffect(() => {
    setSoundEnabled(readScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, true, { scope }));
    setVibrationEnabled(readScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, true, { scope }));
  }, [scope, activeProfile, settingsVersion]);

  const handleToggleMuted = () => {
    setMutationFailed(false);
    try {
      toggleDesktopHapticsMuted();
    } catch (error: unknown) {
      rendererLogger.error('[HapticsSettingsPanel] Failed to persist master haptics preference:', error);
      setMutationFailed(true);
    }
  };

  const handleToggleSound = () => {
    const previous = soundEnabled;
    const next = !previous;
    setMutationFailed(false);
    setSoundEnabled(next);
    try {
      writeScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, next, { scope, throwOnError: true });
    } catch (error: unknown) {
      rendererLogger.error('[HapticsSettingsPanel] Failed to persist sound preference:', error);
      setSoundEnabled(previous);
      setMutationFailed(true);
    }
  };

  const handleToggleVibration = () => {
    const previous = vibrationEnabled;
    const next = !previous;
    setMutationFailed(false);
    setVibrationEnabled(next);
    try {
      writeScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, next, { scope, throwOnError: true });
    } catch (error: unknown) {
      rendererLogger.error('[HapticsSettingsPanel] Failed to persist vibration preference:', error);
      setVibrationEnabled(previous);
      setMutationFailed(true);
    }
  };

  return (
    <div
      data-testid="haptics-settings-panel"
      className="flex flex-col gap-5 p-6 max-w-3xl mx-auto text-[var(--zv-alias-text-primary)] font-sans"
    >
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--zv-alias-border-subtle)]">
        <div>
          <h2 className="text-base font-semibold text-[var(--zv-alias-text-primary)]">
            {t('settings.haptics.title')}
          </h2>
          <p className="text-xs text-[var(--zv-alias-text-muted)] mt-0.5">
            {t('settings.haptics.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-0.5 bg-[var(--zv-alias-surface-sunken)] p-0.5 rounded-lg border border-[var(--zv-alias-border-subtle)] text-[11px]">
          <button
            type="button"
            data-testid="haptics-scope-global"
            onClick={() => setScope('global')}
            className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
              scope === 'global'
                ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] font-medium shadow-xs'
                : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
            }`}
          >
            {t('settings.domain.globalScope')}
          </button>
          <button
            type="button"
            data-testid="haptics-scope-profile"
            onClick={() => setScope('profile')}
            className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
              scope === 'profile'
                ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] font-medium shadow-xs'
                : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
            }`}
          >
            {t('settings.haptics.profileScope', { profile: activeProfile })}
          </button>
        </div>
      </div>

      {mutationFailed && (
        <p data-testid="haptics-mutation-error" role="alert" className="text-xs text-zv-danger">
          {t('common.error')}
        </p>
      )}

      {/* Audio & Tactile Feedback */}
      <div className="flex flex-col divide-y divide-[var(--zv-alias-border-subtle)] border border-[var(--zv-alias-border-subtle)] rounded-xl bg-[var(--zv-alias-surface-canvas)] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3.5 gap-4">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)]">
              {t('settings.haptics.master.title')}
            </span>
            <span className="text-xs text-[var(--zv-alias-text-muted)]">
              {t('settings.haptics.master.description')}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={!hapticsMuted}
            data-testid="haptics-master-toggle"
            onClick={handleToggleMuted}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              hapticsMuted
                ? 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
                : 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
            }`}
          >
            {hapticsMuted ? t('settings.haptics.muted') : t('settings.haptics.enabled')}
          </button>
        </div>

        <div className="flex items-center justify-between px-4 py-3.5 gap-4">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)]">
              {t('settings.haptics.sound.title')}
            </span>
            <span className="text-xs text-[var(--zv-alias-text-muted)]">
              {t('settings.haptics.sound.description')}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            data-testid="haptics-sound-toggle"
            onClick={handleToggleSound}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              soundEnabled
                ? 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
                : 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
            }`}
          >
            {soundEnabled ? t('settings.haptics.state.enabled') : t('settings.haptics.state.disabled')}
          </button>
        </div>

        <div className="flex items-center justify-between px-4 py-3.5 gap-4">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)]">
              {t('settings.haptics.vibration.title')}
            </span>
            <span className="text-xs text-[var(--zv-alias-text-muted)]">
              {t('settings.haptics.vibration.description')}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={vibrationEnabled}
            data-testid="haptics-vibration-toggle"
            onClick={handleToggleVibration}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              vibrationEnabled
                ? 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
                : 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
            }`}
          >
            {vibrationEnabled ? t('settings.haptics.state.enabled') : t('settings.haptics.state.disabled')}
          </button>
        </div>
      </div>

      {/* Completion Chimes & Subtle Chat Reactions */}
      <div className="flex flex-col divide-y divide-[var(--zv-alias-border-subtle)] border border-[var(--zv-alias-border-subtle)] rounded-xl bg-[var(--zv-alias-surface-canvas)] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between px-4 py-3.5 gap-4">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)]">
              {t('settings.haptics.completionSound.title')}
            </span>
            <span className="text-xs text-[var(--zv-alias-text-muted)]">
              {t('settings.haptics.completionSound.description')}
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={completionSoundEnabled}
            data-testid="haptics-completion-sound-toggle"
            onClick={() => setCompletionSoundEnabled(!completionSoundEnabled)}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              completionSoundEnabled
                ? 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
                : 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
            }`}
          >
            {completionSoundEnabled ? t('settings.haptics.state.enabled') : t('settings.haptics.state.disabled')}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between px-4 py-3 gap-3">
          <span className="text-xs font-medium text-[var(--zv-alias-text-secondary)]">
            {t('settings.haptics.completionSound.presetLabel')}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <select
              data-testid="haptics-completion-preset-select"
              value={completionSoundPreset}
              onChange={(event) => {
                const nextId = Number(event.target.value);
                setCompletionSoundPreset(nextId);
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-primary)] cursor-pointer"
            >
              {COMPLETION_SOUND_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {`${preset.id}. ${preset.name}`}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="haptics-completion-preview-btn"
              onClick={() => previewSelectedCompletionSound(completionSoundPreset)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-primary)] transition-colors cursor-pointer"
            >
              <IconVolume size={13} />
              <span>{t('settings.haptics.completionSound.preview')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between px-4 py-3.5 gap-4">
          <div className="flex items-start gap-2.5 min-w-0">
            <IconSparkles size={15} className="text-[var(--zv-alias-text-muted)] mt-0.5 shrink-0" />
            <div className="flex flex-col gap-0.5 min-w-0">
              <span className="text-[13px] font-medium text-[var(--zv-alias-text-primary)]">
                {t('settings.haptics.vibeHearts.title')}
              </span>
              <span className="text-xs text-[var(--zv-alias-text-muted)]">
                {t('settings.haptics.vibeHearts.description')}
              </span>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={vibeHeartsEnabled}
            data-testid="haptics-vibe-hearts-toggle"
            onClick={() => {
              const next = !vibeHeartsEnabled;
              setVibeHeartsEnabled(next);
              if (next) triggerVibeHeartsBurst(8);
            }}
            className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer shrink-0 ${
              vibeHeartsEnabled
                ? 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
                : 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
            }`}
          >
            {vibeHeartsEnabled ? t('settings.haptics.state.enabled') : t('settings.haptics.state.disabled')}
          </button>
        </div>
      </div>
    </div>
  );
};
