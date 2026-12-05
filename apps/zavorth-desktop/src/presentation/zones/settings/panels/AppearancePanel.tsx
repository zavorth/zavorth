import React from 'react';
import { useStore } from '@nanostores/react';
import { IconChevronDown } from '@tabler/icons-react';
import {
  AssistantAvatarPicker,
  SettingsSection,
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

  const materialOptions: readonly { readonly value: WindowMaterialOption; readonly label: string }[] = [
    { value: 'none', label: t('settings.appearance.windowMaterialOff') },
    { value: 'mica', label: t('settings.appearance.windowMaterialMica') },
    { value: 'acrylic', label: t('settings.appearance.windowMaterialAcrylic') },
  ];

  return (
    <div className="flex flex-col gap-6" data-testid="desktop-appearance-typography-panel">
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
            imageOptions={assistantAvatar.imageOptions}
            onUploadImageFile={(file) => {
              void assistantAvatar.uploadImageFile(file);
            }}
            imageUploadBusy={assistantAvatar.imageUploadBusy}
            imageUploadError={assistantAvatar.imageUploadError}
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
        </div>
      </SettingsSection>
    </div>
  );
};
