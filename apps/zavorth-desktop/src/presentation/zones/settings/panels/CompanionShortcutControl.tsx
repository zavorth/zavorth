import React, { useEffect, useState } from 'react';
import { comboTokens } from '@zavorth/core';
import { KbdGroup, useToast, useTranslator } from '@zavorth/ui';
import { IconRotateClockwise } from '@tabler/icons-react';
import { getSurfaceDesktopApi } from '@/app/surface-bridge';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

export const DEFAULT_COMPANION_ACCELERATOR = 'Alt+Space';
const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS']);

function acceleratorFromKeyboardEvent(e: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('CommandOrControl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (parts.length === 0) return null;

  const rawKey = e.code === 'Space' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  parts.push(rawKey);
  return parts.join('+');
}

export interface CompanionShortcutControlProps {
  readonly onErrorNotice?: (message: string | null) => void;
}

export const CompanionShortcutControl: React.FC<CompanionShortcutControlProps> = ({
  onErrorNotice,
}) => {
  const t = useTranslator();
  const toast = useToast();
  const [shortcut, setShortcut] = useState<string>(DEFAULT_COMPANION_ACCELERATOR);
  const [enabled, setEnabled] = useState<boolean>(true);
  const [recording, setRecording] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await getSurfaceDesktopApi()?.companion?.getSettings?.();
        if (!active || !res) return;
        setEnabled(res.enabled);
        setShortcut(res.shortcut || DEFAULT_COMPANION_ACCELERATOR);
      } catch (error) { rendererLogger.debug('Fallback to default when running outside Electron', error); }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const applyUpdate = async (patch: { enabled?: boolean; shortcut?: string }) => {
    const nextEnabled = patch.enabled ?? enabled;
    const nextShortcut = patch.shortcut ?? shortcut;
    setEnabled(nextEnabled);
    setShortcut(nextShortcut);

    try {
      const result = await getSurfaceDesktopApi()?.companion?.updateSettings?.(patch);
      if (result) {
        setEnabled(result.settings.enabled);
        setShortcut(result.settings.shortcut);
        if (nextEnabled && result.registered === false) {
          const msg = t('settings.shortcuts.companionRegisterError');
          onErrorNotice?.(msg);
          toast.warning?.(msg);
          return;
        }
      }
      onErrorNotice?.(null);
    } catch {
      const msg = t('settings.shortcuts.companionRegisterError');
      onErrorNotice?.(msg);
      toast.warning?.(msg);
    }
  };

  useEffect(() => {
    if (!recording) return;

    const handleRecord = (e: KeyboardEvent): void => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setRecording(false);
        return;
      }

      const accelerator = acceleratorFromKeyboardEvent(e);
      if (!accelerator) return;

      setRecording(false);
      void applyUpdate({ shortcut: accelerator, enabled: true });
    };

    window.addEventListener('keydown', handleRecord, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleRecord, { capture: true });
    };
  }, [recording]);

  return (
    <div data-testid="companion-shortcut-section" className="zv-settings__row">
      <div className="zv-settings__row-info">
        <div className="zv-settings__row-title">
          {t('settings.shortcuts.companionTitle')}
        </div>
        <div className="zv-settings__row-desc">
          {t('settings.shortcuts.companionDescription')}
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          data-testid="companion-shortcut-rebind"
          disabled={!enabled}
          onClick={() => setRecording((prev) => !prev)}
          className={`zv-settings__keybind disabled:opacity-40 disabled:cursor-not-allowed ${
            recording ? 'is-recording' : ''
          }`}
          title={t('settings.shortcuts.clickToRecord')}
        >
          {recording ? (
            <span className="font-mono text-[11px]">{t('settings.shortcuts.pressKeys')}</span>
          ) : (
            <KbdGroup
              keys={comboTokens(shortcut.toLowerCase().replace('commandorcontrol', 'mod'))}
            />
          )}
        </button>

        {shortcut !== DEFAULT_COMPANION_ACCELERATOR && (
          <button
            type="button"
            data-testid="companion-shortcut-reset"
            onClick={() =>
              void applyUpdate({
                shortcut: DEFAULT_COMPANION_ACCELERATOR,
                enabled: true,
              })
            }
            className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] hover:bg-[var(--zv-alias-surface-hover)] transition-colors cursor-pointer"
            title={t('settings.shortcuts.resetTooltip')}
            aria-label={t('action.reset')}
          >
            <IconRotateClockwise size={13} />
          </button>
        )}

        <label
          className="zv-settings__switch"
          title={t('settings.shortcuts.companionEnable')}
        >
          <input
            type="checkbox"
            data-testid="companion-shortcut-toggle"
            checked={enabled}
            onChange={(e) => void applyUpdate({ enabled: e.target.checked })}
            aria-label={t('settings.shortcuts.companionEnable')}
            className="zv-settings__switch-input"
          />
          <span className="zv-settings__switch-slider" />
        </label>
      </div>
    </div>
  );
};
