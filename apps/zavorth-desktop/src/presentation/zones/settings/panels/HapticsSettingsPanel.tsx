import React, { useState } from 'react';
import { useStore } from '@nanostores/react';
import { useTranslator, Icon, Button } from '@zavorth/ui';
import {
  hapticsMutedStore,
  setDesktopHapticsMuted,
  physicalHapticChannel,
  toggleDesktopHapticsMuted,
} from '@/core/motion/HapticsBus';
import {
  activeProfileIdStore,
  buildSettingsStorageKey,
  readScopedSetting,
  writeScopedSetting,
  KNOWN_SETTINGS,
  type SettingsScope,
} from '@/core/settings/ScopedSettingsStore';

export const HapticsSettingsPanel: React.FC = () => {
  const t = useTranslator();
  const hapticsMuted = useStore(hapticsMutedStore);
  const activeProfile = useStore(activeProfileIdStore);

  const [scope, setScope] = useState<SettingsScope>('global');

  // Additional fine-grained sensory preferences
  const [soundEnabled, setSoundEnabled] = useState(() =>
    readScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, true, { scope }),
  );
  const [vibrationEnabled, setVibrationEnabled] = useState(() =>
    readScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, true, { scope }),
  );

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_SOUND, next, { scope });
  };

  const handleToggleVibration = () => {
    const next = !vibrationEnabled;
    setVibrationEnabled(next);
    writeScopedSetting(KNOWN_SETTINGS.HAPTICS_VIBRATION, next, { scope });
  };

  const triggerTestPulse = (intensity: number) => {
    physicalHapticChannel([
      { duration: 25, intensity, delay: 0 },
    ]);
  };

  const triggerDoublePulse = () => {
    physicalHapticChannel([
      { duration: 20, intensity: 0.6, delay: 0 },
      { duration: 30, intensity: 0.8, delay: 60 },
    ]);
  };

  const currentStorageKey = buildSettingsStorageKey(
    KNOWN_SETTINGS.HAPTICS_MUTED,
    scope,
    activeProfile,
  );

  return (
    <div
      data-testid="haptics-settings-panel"
      className="flex flex-col gap-6 p-6 max-w-4xl mx-auto text-[var(--zv-alias-text-primary)] font-sans"
    >
      {/* Header */}
      <div className="flex items-center justify-between pb-4 border-b border-[var(--zv-alias-border-subtle)]">
        <div>
          <h2 className="text-base font-semibold text-[var(--zv-alias-text-primary)]">
            {t('settings.haptics.title') || 'Haptics & Sensory Feedback'}
          </h2>
          <p className="text-xs text-[var(--zv-alias-text-muted)] mt-0.5">
            Configure physical tactile ticks, sound effects, and device vibration responses.
          </p>
        </div>

        {/* Scope selector */}
        <div className="flex items-center gap-1 bg-[var(--zv-alias-surface-sunken)] p-1 rounded-lg border border-[var(--zv-alias-border-subtle)] text-xs">
          <button
            type="button"
            data-testid="haptics-scope-global"
            onClick={() => setScope('global')}
            className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
              scope === 'global'
                ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] font-medium shadow-xs border border-[var(--zv-alias-border-subtle)]'
                : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
            }`}
          >
            Global
          </button>
          <button
            type="button"
            data-testid="haptics-scope-profile"
            onClick={() => setScope('profile')}
            className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
              scope === 'profile'
                ? 'bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] font-medium shadow-xs border border-[var(--zv-alias-border-subtle)]'
                : 'text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)]'
            }`}
          >
            Profile ({activeProfile})
          </button>
        </div>
      </div>

      {/* Storage key transparency indicator */}
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] text-[11px] text-[var(--zv-alias-text-muted)] font-mono">
        <Icon name="chrome.info-circle" size={14} className="shrink-0" />
        <span className="truncate">Storage Key: {currentStorageKey}</span>
      </div>

      {/* Main Settings Rows */}
      <div className="flex flex-col divide-y divide-[var(--zv-alias-border-subtle)] border border-[var(--zv-alias-border-subtle)] rounded-xl bg-[var(--zv-alias-surface-canvas)] overflow-hidden">
        {/* Row 1: Master Haptics Switch */}
        <div className="flex items-center justify-between p-4 gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-[var(--zv-alias-text-primary)]">
              Master Sensory Haptics
            </span>
            <span className="text-xs text-[var(--zv-alias-text-muted)]">
              Enable or mute all physical tactile pulses and audio feedback across the desktop.
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={!hapticsMuted}
            data-testid="haptics-master-toggle"
            onClick={toggleDesktopHapticsMuted}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              hapticsMuted
                ? 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
                : 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
            }`}
          >
            {hapticsMuted ? t('settings.haptics.muted') || 'Muted' : t('settings.haptics.enabled') || 'Enabled'}
          </button>
        </div>

        {/* Row 2: Audio Ticks */}
        <div className="flex items-center justify-between p-4 gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-[var(--zv-alias-text-primary)]">
              Audio Micro-Ticks
            </span>
            <span className="text-xs text-[var(--zv-alias-text-muted)]">
              Play ultra-subtle mechanical frequency clicks on button triggers and mode changes.
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={soundEnabled}
            data-testid="haptics-sound-toggle"
            onClick={handleToggleSound}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
                : 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
            }`}
          >
            {soundEnabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {/* Row 3: Physical Vibration */}
        <div className="flex items-center justify-between p-4 gap-4">
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium text-[var(--zv-alias-text-primary)]">
              Device Vibration
            </span>
            <span className="text-xs text-[var(--zv-alias-text-muted)]">
              Transmit hardware haptic pulses through navigator.vibrate when available.
            </span>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={vibrationEnabled}
            data-testid="haptics-vibration-toggle"
            onClick={handleToggleVibration}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              vibrationEnabled
                ? 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
                : 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
            }`}
          >
            {vibrationEnabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>
      </div>

      {/* Interactive Calibration / Pulse Testing Section */}
      <div className="flex flex-col gap-3 p-4 border border-[var(--zv-alias-border-subtle)] rounded-xl bg-[var(--zv-alias-surface-canvas)]">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--zv-alias-text-muted)]">
          Haptic Pulse Calibration
        </h3>
        <p className="text-xs text-[var(--zv-alias-text-muted)]">
          Trigger live synthesized waveforms to verify audio and tactile resonance.
        </p>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            data-testid="haptics-test-light"
            onClick={() => triggerTestPulse(0.3)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-primary)] transition-colors cursor-pointer"
          >
            Light Tick (30%)
          </button>

          <button
            type="button"
            data-testid="haptics-test-medium"
            onClick={() => triggerTestPulse(0.7)}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-primary)] transition-colors cursor-pointer"
          >
            Medium Tick (70%)
          </button>

          <button
            type="button"
            data-testid="haptics-test-double"
            onClick={triggerDoublePulse}
            className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--zv-alias-surface-sunken)] border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-primary)] transition-colors cursor-pointer"
          >
            Double Pulse
          </button>
        </div>
      </div>
    </div>
  );
};
