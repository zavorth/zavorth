import React from 'react';
import { useStore } from '@nanostores/react';
import { SettingsSection, useTranslator } from '@zavorth/ui';
import {
  typographySettingsStore,
  updateTypographySettings,
  resetTypographySettings,
  type SansFontOption,
  type MonoFontOption,
  type TerminalFontOption,
} from '@/core/settings/TypographySettingsBus';

const SANS_OPTIONS: readonly { readonly value: SansFontOption; readonly label: string }[] = [
  { value: 'system', label: 'System UI' },
  { value: 'inter', label: 'Inter' },
  { value: 'geist', label: 'Geist' },
  { value: 'ibm-plex-sans', label: 'IBM Plex Sans' },
];

const MONO_OPTIONS: readonly { readonly value: MonoFontOption; readonly label: string }[] = [
  { value: 'jetbrains-mono', label: 'JetBrains Mono' },
  { value: 'fira-code', label: 'Fira Code' },
  { value: 'ibm-plex-mono', label: 'IBM Plex Mono' },
  { value: 'cascadia-mono', label: 'Cascadia Mono' },
  { value: 'system', label: 'System Mono' },
];

const TERMINAL_OPTIONS: readonly { readonly value: TerminalFontOption; readonly label: string }[] = [
  { value: 'jetbrains-mono', label: 'JetBrains Mono' },
  { value: 'fira-code', label: 'Fira Code' },
  { value: 'cascadia-mono', label: 'Cascadia Mono' },
  { value: 'system', label: 'System Mono' },
];

export const AppearancePanel: React.FC = () => {
  const t = useTranslator();
  const settings = useStore(typographySettingsStore);

  return (
    <div className="flex flex-col gap-5" data-testid="desktop-appearance-typography-panel">
      <SettingsSection
        title={t('settings.appearance.typographyTitle')}
        description={t('settings.appearance.typographyDescription')}
      >
        <div className="flex flex-col gap-4">
          {/* Sans / UI Text Font */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.sansFontLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted mt-0.5">
                {t('settings.appearance.sansFontDescription')}
              </div>
            </div>
            <select
              value={settings.sansFont}
              onChange={(e) =>
                updateTypographySettings({ sansFont: e.target.value as SansFontOption })
              }
              aria-label={t('settings.appearance.sansFontLabel')}
              data-testid="appearance-sans-font-select"
              className="shrink-0 rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1.5 text-[12px] text-zv-primary focus:outline-none focus:ring-1 focus:ring-zv-focus cursor-pointer"
            >
              {SANS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Code / Monospace Font */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.monoFontLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted mt-0.5">
                {t('settings.appearance.monoFontDescription')}
              </div>
            </div>
            <select
              value={settings.monoFont}
              onChange={(e) =>
                updateTypographySettings({ monoFont: e.target.value as MonoFontOption })
              }
              aria-label={t('settings.appearance.monoFontLabel')}
              data-testid="appearance-mono-font-select"
              className="shrink-0 rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1.5 text-[12px] text-zv-primary focus:outline-none focus:ring-1 focus:ring-zv-focus cursor-pointer"
            >
              {MONO_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Terminal Font */}
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.terminalFontLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted mt-0.5">
                {t('settings.appearance.terminalFontDescription')}
              </div>
            </div>
            <select
              value={settings.terminalFont}
              onChange={(e) =>
                updateTypographySettings({ terminalFont: e.target.value as TerminalFontOption })
              }
              aria-label={t('settings.appearance.terminalFontLabel')}
              data-testid="appearance-terminal-font-select"
              className="shrink-0 rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1.5 text-[12px] text-zv-primary focus:outline-none focus:ring-1 focus:ring-zv-focus cursor-pointer"
            >
              {TERMINAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Quiet Bars Toggle */}
          <div className="flex items-center justify-between gap-4 pt-2 border-t border-zv-line-subtle">
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.quietBarsLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted mt-0.5">
                {t('settings.appearance.quietBarsDescription')}
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.quietBars}
              aria-label={t('settings.appearance.quietBarsLabel')}
              data-testid="appearance-quiet-bars-toggle"
              onClick={() => updateTypographySettings({ quietBars: !settings.quietBars })}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                settings.quietBars
                  ? 'bg-zv-accent-solid border-zv-accent-solid'
                  : 'bg-zv-sunken border-zv-line'
              }`}
            >
              <span
                className={`inline-block size-3.5 rounded-full bg-zv-surface shadow-xs transition-transform ${
                  settings.quietBars ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => resetTypographySettings()}
              data-testid="appearance-typography-reset"
              className="rounded-lg border border-zv-line bg-transparent px-3 py-1 text-[11.5px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
            >
              {t('action.reset')}
            </button>
          </div>
        </div>
      </SettingsSection>
    </div>
  );
};
