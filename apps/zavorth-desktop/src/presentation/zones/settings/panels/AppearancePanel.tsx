import React, { useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCheck,
  IconChevronDown,
  IconPalette,
  IconSparkles,
  IconTrash,
  IconUpload,
} from '@tabler/icons-react';
import {
  AssistantAvatarPicker,
  SettingsSection,
  clearAllEmbedConsents,
  getEmbedConsentHosts,
  useTranslator,
} from '@zavorth/ui';
import { useAssistantAvatar } from '@/core/personalization/useAssistantAvatar';
import {
  typographySettingsStore,
  updateTypographySettings,
  resetTypographySettings,
  type SansFontOption,
  type MonoFontOption,
  type TerminalFontOption,
} from '@/core/settings/TypographySettingsBus';
import {
  desktopPreferencesStore,
  updateDesktopPreferences,
  type WindowMaterialOption,
} from '@/core/settings/DesktopPreferencesBus';
import {
  activeThemeModStore,
  applyThemeMod,
  clearThemeMod,
  customThemeStore,
  importedThemesStore,
  importThemeFromInput,
  removeImportedTheme,
  setCustomPreset,
  THEME_PRESETS,
  triggerThemeReaction,
} from '@/core/theme/CustomThemeBus';
import { CURATED_THEME_MOD_EXAMPLES } from '@/core/theme/ThemeModContract';
import { TipBubble } from '@/presentation/components/TipBubble';
import { ChatLookAndWallpaperSection } from './ChatLookAndWallpaperSection';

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

interface StyledSelectProps<T extends string> {
  readonly value: T;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onChange: (next: T) => void;
  readonly ariaLabel: string;
  readonly testId: string;
}

function StyledSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  testId,
}: StyledSelectProps<T>): React.ReactElement {
  return (
    <div className="relative shrink-0">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        aria-label={ariaLabel}
        data-testid={testId}
        className="appearance-none rounded-lg border border-zv-line bg-zv-raised hover:bg-zv-hover pl-3 pr-8 py-1.5 text-[12px] font-medium text-zv-primary transition-colors focus:outline-none focus:ring-1 focus:ring-zv-focus cursor-pointer"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-zv-surface text-zv-primary">
            {opt.label}
          </option>
        ))}
      </select>
      <IconChevronDown
        size={13}
        stroke={1.6}
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-zv-muted"
      />
    </div>
  );
}

interface SwitchControlProps {
  readonly checked: boolean;
  readonly onToggle: () => void;
  readonly ariaLabel: string;
  readonly testId: string;
}

const SwitchControl: React.FC<SwitchControlProps> = ({
  checked,
  onToggle,
  ariaLabel,
  testId,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    data-testid={testId}
    onClick={onToggle}
    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
      checked
        ? 'bg-zv-accent-solid border-zv-accent-solid'
        : 'bg-zv-sunken border-zv-line'
    }`}
  >
    <span
      className={`inline-block size-3.5 rounded-full bg-zv-surface shadow-xs transition-transform ${
        checked ? 'translate-x-4' : 'translate-x-0.5'
      }`}
    />
  </button>
);

export const AppearancePanel: React.FC = () => {
  const t = useTranslator();
  const typography = useStore(typographySettingsStore);
  const desktopPrefs = useStore(desktopPreferencesStore);
  const assistantAvatar = useAssistantAvatar();
  const [trustedEmbedHosts, setTrustedEmbedHosts] = useState<readonly string[]>(() =>
    getEmbedConsentHosts(),
  );

  const materialOptions: readonly { readonly value: WindowMaterialOption; readonly label: string }[] = [
    { value: 'none', label: t('settings.appearance.windowMaterialOff') },
    { value: 'mica', label: t('settings.appearance.windowMaterialMica') },
    { value: 'acrylic', label: t('settings.appearance.windowMaterialAcrylic') },
  ];

  return (
    <div className="flex flex-col gap-6" data-testid="desktop-appearance-typography-panel">
      <TipBubble
        id="appearance-material-peek"
        message={t('settings.appearance.windowMaterialDescription')}
      />
      <SettingsSection
        title={t('avatar.picker.title')}
        description={t('avatar.picker.description')}
      >
        <div className="flex flex-col gap-3" data-testid="appearance-assistant-avatar">
          <AssistantAvatarPicker
            value={assistantAvatar.value}
            name={assistantAvatar.name}
            onChange={(next) => void assistantAvatar.setAvatar(next)}
            onReset={() => void assistantAvatar.reset()}
            resolveImage={assistantAvatar.resolveImage}
            showHeader={false}
          />
          {assistantAvatar.status === 'saving' ? (
            <p className="text-[11.5px] text-zv-muted" role="status">
              {t('avatar.picker.saving')}
            </p>
          ) : null}
          {assistantAvatar.error ? (
            <p
              className="text-[11.5px] text-zv-danger"
              role="alert"
              title={assistantAvatar.error}
            >
              {t('common.error')}
            </p>
          ) : null}
        </div>
      </SettingsSection>

      <SettingsSection
        title={t('settings.appearance.typographyTitle')}
        description={t('settings.appearance.typographyDescription')}
      >
        <div className="divide-y divide-zv-line-subtle">
          {/* Sans / UI Text Font */}
          <div className="flex items-center justify-between gap-4 py-3.5 first:pt-1">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.sansFontLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted leading-relaxed">
                {t('settings.appearance.sansFontDescription')}
              </div>
            </div>
            <StyledSelect
              value={typography.sansFont}
              options={SANS_OPTIONS}
              onChange={(sansFont) => updateTypographySettings({ sansFont })}
              ariaLabel={t('settings.appearance.sansFontLabel')}
              testId="appearance-sans-font-select"
            />
          </div>

          {/* Code / Monospace Font */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.monoFontLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted leading-relaxed">
                {t('settings.appearance.monoFontDescription')}
              </div>
            </div>
            <StyledSelect
              value={typography.monoFont}
              options={MONO_OPTIONS}
              onChange={(monoFont) => updateTypographySettings({ monoFont })}
              ariaLabel={t('settings.appearance.monoFontLabel')}
              testId="appearance-mono-font-select"
            />
          </div>

          {/* Terminal Font */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.terminalFontLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted leading-relaxed">
                {t('settings.appearance.terminalFontDescription')}
              </div>
            </div>
            <StyledSelect
              value={typography.terminalFont}
              options={TERMINAL_OPTIONS}
              onChange={(terminalFont) => updateTypographySettings({ terminalFont })}
              ariaLabel={t('settings.appearance.terminalFontLabel')}
              testId="appearance-terminal-font-select"
            />
          </div>

          {/* Quiet Bars Toggle */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.quietBarsLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted leading-relaxed">
                {t('settings.appearance.quietBarsDescription')}
              </div>
            </div>
            <SwitchControl
              checked={typography.quietBars}
              onToggle={() => updateTypographySettings({ quietBars: !typography.quietBars })}
              ariaLabel={t('settings.appearance.quietBarsLabel')}
              testId="appearance-quiet-bars-toggle"
            />
          </div>
        </div>

        <div className="flex justify-end pt-3">
          <button
            type="button"
            onClick={() => resetTypographySettings()}
            data-testid="appearance-typography-reset"
            className="rounded-lg border border-zv-line bg-transparent px-3 py-1.5 text-[11.5px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            {t('action.reset')}
          </button>
        </div>
      </SettingsSection>

      {/* Native Desktop Finish */}
      <SettingsSection
        title={t('settings.appearance.desktopFinishTitle')}
        description={t('settings.appearance.desktopFinishDescription')}
      >
        <div className="divide-y divide-zv-line-subtle">
          {/* Translucent Window Material */}
          <div className="flex items-center justify-between gap-4 py-3.5 first:pt-1">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.windowMaterialLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted leading-relaxed">
                {t('settings.appearance.windowMaterialDescription')}
              </div>
            </div>
            <div
              role="radiogroup"
              aria-label={t('settings.appearance.windowMaterialLabel')}
              data-testid="appearance-window-material-group"
              onMouseEnter={() => {
                if (typeof document !== 'undefined') {
                  document.documentElement.dataset.translucencyPeek = 'true';
                }
              }}
              onMouseLeave={() => {
                if (typeof document !== 'undefined') {
                  delete document.documentElement.dataset.translucencyPeek;
                }
              }}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-zv-sunken p-0.5 border border-zv-line-subtle"
            >
              {materialOptions.map((opt) => {
                const isActive = desktopPrefs.windowMaterial === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    data-testid={`appearance-window-material-${opt.value}`}
                    onClick={() => updateDesktopPreferences({ windowMaterial: opt.value })}
                    className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-all cursor-pointer ${
                      isActive
                        ? 'bg-zv-raised text-zv-primary shadow-zv-sm border border-zv-line'
                        : 'text-zv-muted hover:text-zv-primary border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Background Completion Notifications */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.backgroundNotificationsLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted leading-relaxed">
                {t('settings.appearance.backgroundNotificationsDescription')}
              </div>
            </div>
            <SwitchControl
              checked={desktopPrefs.backgroundNotifications}
              onToggle={() =>
                updateDesktopPreferences({
                  backgroundNotifications: !desktopPrefs.backgroundNotifications,
                })
              }
              ariaLabel={t('settings.appearance.backgroundNotificationsLabel')}
              testId="appearance-background-notifications-toggle"
            />
          </div>

          {/* Confirm Close When Tasks Active */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[13px] font-medium text-zv-primary">
                {t('settings.appearance.confirmCloseLabel')}
              </div>
              <div className="text-[11.5px] text-zv-muted leading-relaxed">
                {t('settings.appearance.confirmCloseDescription')}
              </div>
            </div>
            <SwitchControl
              checked={desktopPrefs.confirmCloseWithActiveTasks}
              onToggle={() =>
                updateDesktopPreferences({
                  confirmCloseWithActiveTasks: !desktopPrefs.confirmCloseWithActiveTasks,
                })
              }
              ariaLabel={t('settings.appearance.confirmCloseLabel')}
              testId="appearance-confirm-close-toggle"
            />
          </div>

          {/* Trusted Rich Embed Hosts */}
          <div className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0 space-y-1.5">
              <div className="text-[13px] font-medium text-zv-primary">
                Trusted media embed hosts
              </div>
              <div className="text-[11.5px] text-zv-muted leading-relaxed">
                {trustedEmbedHosts.length > 0
                  ? `${trustedEmbedHosts.length} host(s) allowed for auto-loading (${trustedEmbedHosts.join(', ')})`
                  : 'No auto-load embed hosts saved yet.'}
              </div>
            </div>
            <button
              type="button"
              disabled={trustedEmbedHosts.length === 0}
              onClick={() => {
                clearAllEmbedConsents();
                setTrustedEmbedHosts([]);
              }}
              data-testid="appearance-clear-embed-consent-btn"
              className="rounded-lg border border-zv-line bg-transparent px-3 py-1.5 text-[11.5px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary disabled:opacity-45 transition-colors cursor-pointer shrink-0"
            >
              {t('action.reset')}
            </button>
          </div>
        </div>
      </SettingsSection>

      {/* Live Theme Mods & 23+ Skins */}
      <LiveThemeModsSection />
    </div>
  );
};

const FLAGSHIP_PRESET_IDS: readonly string[] = [
  'zavorth',
  'obsidian',
  'tokyo-night',
  'catppuccin-mocha',
  'nord-frost',
  'default-light',
];

const LiveThemeModsSection: React.FC = () => {
  const t = useTranslator();
  const activeMod = useStore(activeThemeModStore);
  const customTheme = useStore(customThemeStore);
  const importedThemes = useStore(importedThemesStore);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showAllSkins, setShowAllSkins] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importDraft, setImportDraft] = useState('');
  const [importStatus, setImportStatus] = useState<'idle' | 'applied' | 'invalid'>('idle');
  const [flashNonce, setFlashNonce] = useState(0);

  const { flagshipPresets, extraPresets } = useMemo(() => {
    const flagshipSet = new Set(FLAGSHIP_PRESET_IDS);
    const orderedFlagships = FLAGSHIP_PRESET_IDS.map((id) =>
      THEME_PRESETS.find((p) => p.id === id),
    ).filter((p): p is (typeof THEME_PRESETS)[number] => Boolean(p));
    const extras = THEME_PRESETS.filter((p) => !flagshipSet.has(p.id));
    return { flagshipPresets: orderedFlagships, extraPresets: extras };
  }, []);

  const visiblePresets = showAllSkins ? [...flagshipPresets, ...extraPresets] : flagshipPresets;

  const localizedModCopy = (
    mod: (typeof CURATED_THEME_MOD_EXAMPLES)[number],
  ): { readonly description: string; readonly effectLabel: string } => {
    switch (mod.id) {
      case 'espresso-cream':
        return {
          description: t('settings.appearance.mod.espresso.desc'),
          effectLabel: t('settings.appearance.modEffect.particles'),
        };
      case 'aurora-glass':
        return {
          description: t('settings.appearance.mod.aurora.desc'),
          effectLabel: t('settings.appearance.modEffect.aurora'),
        };
      case 'cyberpunk-pulse':
        return {
          description: t('settings.appearance.mod.cyberpunk.desc'),
          effectLabel: t('settings.appearance.modEffect.particles'),
        };
      case 'zen-minimal':
        return {
          description: t('settings.appearance.mod.zen.desc'),
          effectLabel: t('settings.appearance.modEffect.minimal'),
        };
      default:
        return {
          description: mod.description,
          effectLabel: mod.backdrop.kind,
        };
    }
  };

  const handleApplyImportedTheme = (rawPayload?: string): void => {
    clearThemeMod();
    const imported = importThemeFromInput(rawPayload ?? importDraft);
    if (!imported) {
      setImportStatus('invalid');
      return;
    }
    setImportStatus('applied');
    setFlashNonce((n) => n + 1);
  };

  const handleImportFileSelected = (event: React.ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setImportDraft(content);
      handleApplyImportedTheme(content);
    };
    reader.readAsText(file);
  };

  return (
    <SettingsSection
      title={t('settings.appearance.themeModsTitle')}
      description={t('settings.appearance.themeModsDescription')}
    >
      <div className="space-y-5">
        {/* Sleek Visual Theme Gallery */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" data-testid="appearance-23-skins-grid">
            {visiblePresets.map((preset) => {
              const isSelected = !activeMod && customTheme.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    clearThemeMod();
                    setCustomPreset(preset.id);
                  }}
                  data-testid={`appearance-skin-${preset.id}`}
                  className={`group flex items-center gap-2.5 rounded-xl border p-2 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-zv-line-accent bg-zv-accent-soft/50 text-zv-primary ring-1 ring-zv-accent/30'
                      : 'border-zv-line/70 bg-zv-surface/55 text-zv-secondary hover:border-zv-line hover:bg-zv-hover/70 hover:text-zv-primary'
                  }`}
                >
                  <span
                    className="flex h-7 w-9 shrink-0 flex-col justify-between rounded-lg border border-black/15 p-1 shadow-2xs"
                    style={{ backgroundColor: preset.background }}
                    aria-hidden="true"
                  >
                    <span
                      className="h-1 w-4 rounded-full opacity-80"
                      style={{ backgroundColor: preset.foreground }}
                    />
                    <span
                      className="h-1.5 w-1.5 self-end rounded-full"
                      style={{ backgroundColor: preset.accent }}
                    />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium">
                    {preset.name}
                  </span>
                  {isSelected && <IconCheck size={13} stroke={2.2} className="shrink-0 text-zv-accent" />}
                </button>
              );
            })}
          </div>

          {extraPresets.length > 0 && (
            <button
              type="button"
              data-testid="appearance-toggle-all-skins"
              onClick={() => setShowAllSkins((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-zv-muted hover:text-zv-primary hover:bg-zv-hover/70 transition-colors cursor-pointer"
            >
              <span>
                {showAllSkins
                  ? t('settings.appearance.skinsCollapse')
                  : t('settings.appearance.skinsShowMore', { count: extraPresets.length })}
              </span>
              <IconChevronDown
                size={12}
                className={`transition-transform duration-150 ${showAllSkins ? 'rotate-180' : ''}`}
              />
            </button>
          )}

          {importedThemes.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-zv-line-subtle" data-testid="appearance-imported-themes-list">
              <div className="text-[11px] font-medium text-zv-muted">
                {t('settings.appearance.importThemeTitle')} ({importedThemes.length})
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {importedThemes.map((preset) => {
                  const isSelected = !activeMod && customTheme.preset === preset.id;
                  return (
                    <div
                      key={preset.id}
                      className={`group flex items-center gap-1.5 rounded-xl border p-1.5 transition-all ${
                        isSelected
                          ? 'border-zv-line-accent bg-zv-accent-soft/50 text-zv-primary ring-1 ring-zv-accent/30'
                          : 'border-zv-line/70 bg-zv-surface/55 text-zv-secondary hover:border-zv-line hover:bg-zv-hover/70 hover:text-zv-primary'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          clearThemeMod();
                          setCustomPreset(preset.id);
                        }}
                        data-testid={`appearance-imported-skin-${preset.id}`}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                      >
                        <span
                          className="flex h-6 w-8 shrink-0 flex-col justify-between rounded-md border border-black/15 p-1"
                          style={{ backgroundColor: preset.background }}
                          aria-hidden="true"
                        >
                          <span
                            className="h-0.5 w-3.5 rounded-full opacity-80"
                            style={{ backgroundColor: preset.foreground }}
                          />
                          <span
                            className="h-1.5 w-1.5 self-end rounded-full"
                            style={{ backgroundColor: preset.accent }}
                          />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium">
                          {preset.name}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeImportedTheme(preset.id)}
                        aria-label={t('marketplace.action.delete')}
                        data-testid={`appearance-imported-skin-remove-${preset.id}`}
                        className="rounded-md p-1 text-zv-muted hover:bg-zv-hover hover:text-zv-danger transition-colors cursor-pointer shrink-0"
                      >
                        <IconTrash size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Clean Ambient Atmosphere Presets */}
        <div className="space-y-2.5 pt-3 border-t border-zv-line-subtle">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-zv-primary">
              <IconSparkles size={13} className="text-zv-accent" />
              <span>{t('settings.appearance.themeModsExamplesLabel')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              {activeMod && (
                <>
                  <button
                    type="button"
                    onClick={() => triggerThemeReaction('onMerge')}
                    data-testid="appearance-theme-mod-test-reaction"
                    className="rounded-lg bg-zv-hover/70 px-2.5 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors"
                  >
                    {t('settings.appearance.themeModsTestReaction')}
                  </button>
                  <button
                    type="button"
                    onClick={() => clearThemeMod()}
                    data-testid="appearance-theme-mod-clear"
                    className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer transition-colors"
                  >
                    {t('settings.appearance.themeModsClear')}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" data-testid="appearance-theme-mods-grid">
            {CURATED_THEME_MOD_EXAMPLES.map((mod) => {
              const isSelected = activeMod?.id === mod.id;
              const copy = localizedModCopy(mod);
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => applyThemeMod(mod)}
                  data-testid={`appearance-theme-mod-${mod.id}`}
                  className={`flex flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                    isSelected
                      ? 'border-zv-line-accent bg-zv-accent-soft/50 text-zv-primary ring-1 ring-zv-accent/25'
                      : 'border-zv-line/70 bg-zv-surface/50 hover:border-zv-line hover:bg-zv-hover/60 text-zv-primary'
                  }`}
                >
                  <div className="flex items-center gap-2 w-full">
                    <span
                      className="size-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: mod.backdrop.primaryColor ?? mod.palette.dark?.accent ?? mod.palette.light?.accent }}
                    />
                    <span className="text-[12.5px] font-semibold truncate">{mod.name}</span>
                    <span className="ml-auto rounded-full bg-zv-sunken/80 px-2 py-0.5 text-[10px] font-medium text-zv-muted shrink-0">
                      {copy.effectLabel}
                    </span>
                  </div>
                  <span className="text-[11px] text-zv-muted leading-relaxed line-clamp-2">
                    {copy.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sleek Unified Theme Importer */}
        <div className="rounded-2xl border border-zv-line/75 bg-zv-surface/50 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <IconPalette size={14} className="text-zv-muted shrink-0" />
              <span className="text-[12.5px] font-medium text-zv-primary truncate">
                {t('settings.appearance.importThemeTitle')}
              </span>
              <span className="hidden sm:inline rounded-full bg-zv-sunken px-2 py-0.5 text-[10px] text-zv-muted">
                TweakCN · VS Code
              </span>
            </div>
            <button
              type="button"
              data-testid="appearance-import-theme-toggle"
              onClick={() => {
                setImportOpen((prev) => !prev);
                setImportStatus('idle');
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-zv-hover/70 hover:bg-zv-hover px-2.5 py-1 text-[11px] font-medium text-zv-primary cursor-pointer transition-colors shrink-0"
            >
              <span>
                {importOpen
                  ? t('action.close')
                  : t('settings.appearance.importThemeButton')}
              </span>
              <IconChevronDown
                size={12}
                className={`transition-transform duration-150 ${importOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          {importOpen && (
            <div
              key={flashNonce}
              data-testid="appearance-import-theme-panel"
              className={`border-t border-zv-line/60 bg-zv-sunken/40 p-3 space-y-2.5 ${
                flashNonce > 0 ? 'zv-anim-setting-flash' : ''
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.jsonc,.css"
                onChange={handleImportFileSelected}
                className="hidden"
                data-testid="appearance-import-theme-file-input"
              />
              <textarea
                rows={3}
                data-testid="appearance-import-theme-input"
                value={importDraft}
                onChange={(e) => {
                  setImportDraft(e.target.value);
                  if (importStatus !== 'idle') setImportStatus('idle');
                }}
                placeholder={t('settings.appearance.importThemePlaceholder')}
                className="w-full rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-2 font-mono text-[11px] text-zv-primary placeholder:text-zv-muted/75 outline-none focus:border-zv-accent resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-[11px] ${
                    importStatus === 'applied'
                      ? 'text-zv-success font-medium'
                      : importStatus === 'invalid'
                        ? 'text-zv-danger'
                        : 'text-zv-muted'
                  }`}
                >
                  {importStatus === 'applied'
                    ? t('settings.appearance.importThemeApplied')
                    : importStatus === 'invalid'
                      ? t('settings.appearance.importThemeInvalid')
                      : t('settings.appearance.importThemeHint')}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid="appearance-import-theme-upload"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-zv-line bg-zv-raised px-2.5 py-1 text-[11px] font-medium text-zv-primary hover:bg-zv-hover cursor-pointer transition-colors"
                  >
                    <IconUpload size={12} />
                    <span>.json / .css</span>
                  </button>
                  <button
                    type="button"
                    data-testid="appearance-import-theme-reset"
                    onClick={() => {
                      clearThemeMod();
                      setCustomPreset('default-dark');
                      setImportDraft('');
                      setImportStatus('idle');
                    }}
                    className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-zv-muted hover:bg-zv-hover hover:text-zv-primary cursor-pointer transition-colors"
                  >
                    {t('action.reset')}
                  </button>
                  <button
                    type="button"
                    data-testid="appearance-import-theme-apply"
                    disabled={!importDraft.trim()}
                    onClick={() => handleApplyImportedTheme()}
                    className="rounded-lg bg-zv-accent-solid px-3 py-1 text-[11.5px] font-medium text-zv-accent-contrast hover:opacity-90 disabled:opacity-40 cursor-pointer transition-opacity"
                  >
                    {t('settings.appearance.importThemeApply')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <ChatLookAndWallpaperSection />
    </SettingsSection>
  );
};
