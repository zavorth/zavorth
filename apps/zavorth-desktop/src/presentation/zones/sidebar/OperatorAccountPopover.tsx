import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconCheck,
  IconCoins,
  IconCompass,
  IconDeviceDesktop,
  IconFolders,
  IconMoon,
  IconPlus,
  IconServer,
  IconSettings,
  IconSparkles,
  IconSun,
} from '@tabler/icons-react';
import {
  ZAVORTH_MODE_ATTRIBUTE,
  persistMode,
  readStoredMode,
  readSystemMode,
  resolveThemeMode,
  useTranslator,
  type ThemeMode,
} from '@zavorth/ui';
import {
  profilesRegistryStore,
  registerProfile,
  switchActiveProfile,
  upsertGatewayProfile,
} from '@/core/shell/LayoutBus';
import { openSurface } from '@/core/shell/SurfaceBus';
import { openSettings, systemInfoStore } from '@/core/settings/SettingsBus';
import {
  applyAudienceProfile,
  desktopPreferencesStore,
  updateDesktopPreferences,
  WORKSPACE_AUDIENCE_PROFILES,
} from '@/core/settings/DesktopPreferencesBus';
import { startGuidedTour } from '@/core/shell/guidedTourStore';

export interface OperatorAccountPopoverProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly onOpenPetDex: () => void;
  readonly displayName: string;
  readonly handle: string;
}

function nextThemeMode(current: ThemeMode): ThemeMode {
  if (current === 'system') return 'light';
  if (current === 'light') return 'dark';
  return 'system';
}

export const OperatorAccountPopover: React.FC<OperatorAccountPopoverProps> = ({
  isOpen,
  onClose,
  onOpenPetDex,
  displayName,
  handle,
}) => {
  const t = useTranslator();
  const profiles = useStore(profilesRegistryStore);
  const sysInfo = useStore(systemInfoStore);
  const desktopPrefs = useStore(desktopPreferencesStore);
  const [activeProfileId, setActiveProfileId] = useState<string>(
    () => profiles.find((p) => p.isDefault)?.id ?? profiles[0]?.id ?? 'default',
  );
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => readStoredMode());
  const [addingAccount, setAddingAccount] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newUrl, setNewUrl] = useState('ws://127.0.0.1:18789');
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setAddingAccount(false);
      return;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSelectProfile = async (profileId: string) => {
    setActiveProfileId(profileId);
    await switchActiveProfile(profileId);
  };

  const handleAddProfile = async () => {
    const label = newLabel.trim();
    if (!label) return;
    const id =
      label
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-|-$/g, '') || `profile-${Date.now()}`;
    const cleanUrl = newUrl.trim() || 'ws://127.0.0.1:18789';
    registerProfile({ id, label, url: cleanUrl, kind: 'remote' });
    await upsertGatewayProfile({ id, label, url: cleanUrl, kind: 'remote' });
    setActiveProfileId(id);
    setNewLabel('');
    setAddingAccount(false);
  };

  const handleCycleThemeMode = () => {
    const next = nextThemeMode(themeMode);
    setThemeMode(next);
    persistMode(next);
    if (typeof document !== 'undefined') {
      const resolved = resolveThemeMode(next, readSystemMode());
      document.documentElement.setAttribute(ZAVORTH_MODE_ATTRIBUTE, resolved);
    }
  };

  const initial = (displayName.trim().slice(0, 1) || 'Z').toUpperCase();
  const appVersion = sysInfo?.appVersion || '2.0.0';

  const rowClass =
    'flex w-[calc(100%-8px)] mx-1 h-8 items-center justify-between gap-2 rounded-lg px-2 text-left text-[12.5px] text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer';

  return (
    <div
      ref={popoverRef}
      data-testid="operator-account-popover"
      role="menu"
      aria-label={`${displayName} (${handle})`}
      className="absolute bottom-[58px] left-2 right-2 z-50 max-h-[calc(100vh-88px)] overflow-y-auto rounded-xl border border-zv-line bg-zv-canvas shadow-zv-xl py-1.5 text-[12.5px] select-none zv-animate-menu"
    >
      {/* Cockpit-style Clickable Identity Header -> Opens Profile */}
      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-profile"
        onClick={() => {
          onClose();
          openSurface('profile');
        }}
        className="flex w-[calc(100%-8px)] mx-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-zv-hover transition-colors cursor-pointer"
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zv-primary text-[11px] font-semibold text-zv-canvas">
          {initial}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[12.5px] font-medium text-zv-primary leading-tight">
            {displayName}
          </span>
          <span className="block truncate text-[11px] text-zv-muted leading-tight">
            {handle}
          </span>
        </span>
      </button>

      <div className="my-1 border-t border-zv-line/65" role="separator" />

      {/* Gateway / Accounts Section (Cockpit aligned list) */}
      <div className="px-3 py-1 text-[10.5px] font-medium text-zv-muted">
        {t('operator.menu.accounts')}
      </div>

      <div className="max-h-28 overflow-y-auto scrollbar-thin">
        {profiles.map((profile) => {
          const selected = profile.id === activeProfileId;
          return (
            <button
              key={profile.id}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              data-testid={`operator-profile-item-${profile.id}`}
              onClick={() => void handleSelectProfile(profile.id)}
              title={profile.url || profile.label}
              className={rowClass}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="flex w-4 items-center justify-center shrink-0">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      selected ? 'bg-zv-success-solid' : 'bg-zv-line-strong'
                    }`}
                  />
                </span>
                <span className="truncate">{profile.label}</span>
              </span>
              {selected && <IconCheck size={13} stroke={2} className="shrink-0 text-zv-muted" />}
            </button>
          );
        })}
      </div>

      {addingAccount ? (
        <div className="mx-2 my-1 p-2 rounded-lg border border-zv-line bg-zv-surface/60 space-y-1.5">
          <input
            type="text"
            data-testid="operator-add-account-name"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder={t('operator.menu.accountNamePlaceholder')}
            className="w-full h-7 rounded-md border border-zv-line bg-zv-canvas px-2 text-[11.5px] text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent"
          />
          <input
            type="text"
            data-testid="operator-add-account-url"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder={t('operator.menu.accountUrlPlaceholder')}
            className="w-full h-7 rounded-md border border-zv-line bg-zv-canvas px-2 font-mono text-[11px] text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent"
          />
          <div className="flex items-center justify-end gap-1 pt-0.5">
            <button
              type="button"
              onClick={() => setAddingAccount(false)}
              className="h-6 px-2 rounded-md text-[11px] text-zv-muted hover:text-zv-primary cursor-pointer"
            >
              {t('action.cancel')}
            </button>
            <button
              type="button"
              data-testid="operator-add-account-save"
              disabled={!newLabel.trim()}
              onClick={() => void handleAddProfile()}
              className="h-6 px-2.5 rounded-md bg-zv-primary text-zv-canvas text-[11px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              {t('action.add')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          role="menuitem"
          data-testid="operator-add-account-btn"
          onClick={() => setAddingAccount(true)}
          className="flex w-[calc(100%-8px)] mx-1 h-8 items-center gap-2.5 rounded-lg px-2 text-left text-[12px] text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
        >
          <span className="flex w-4 items-center justify-center shrink-0">
            <IconPlus size={14} stroke={1.7} />
          </span>
          <span className="truncate">{t('operator.menu.addAccount')}</span>
        </button>
      )}

      <div className="my-1 border-t border-zv-line/65" role="separator" />

      {/* Core Cockpit Command Rows */}
      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-settings"
        onClick={() => {
          onClose();
          openSettings();
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconSettings size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.settings')}</span>
        </span>
        <span className="font-mono text-[10.5px] text-zv-muted shrink-0">Ctrl+,</span>
      </button>

      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-usage"
        onClick={() => {
          onClose();
          openSurface('usage');
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconCoins size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.usage')}</span>
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-artifacts"
        onClick={() => {
          onClose();
          openSurface('artifacts');
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconFolders size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.artifacts')}</span>
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-machines"
        onClick={() => {
          onClose();
          openSettings('machines');
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconServer size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.machines')}</span>
        </span>
      </button>

      <div className="my-1 border-t border-zv-line/65" role="separator" />

      {/* Workspace Role & Interface Density */}
      <div className="px-3 py-1 flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-medium text-zv-muted">
          {t('settings.general.interfaceMode')}
        </span>
        <div className="inline-flex items-center rounded-md border border-zv-line bg-zv-surface p-0.5 text-[10.5px]">
          <button
            type="button"
            data-testid="operator-mode-simple"
            onClick={() => updateDesktopPreferences({ interfaceMode: 'simple' })}
            className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
              desktopPrefs.interfaceMode === 'simple'
                ? 'bg-zv-canvas text-zv-primary font-medium'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            {t('settings.general.interfaceMode.simple')}
          </button>
          <button
            type="button"
            data-testid="operator-mode-advanced"
            onClick={() => updateDesktopPreferences({ interfaceMode: 'advanced' })}
            className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
              desktopPrefs.interfaceMode === 'advanced'
                ? 'bg-zv-canvas text-zv-primary font-medium'
                : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            {t('settings.general.interfaceMode.advanced')}
          </button>
        </div>
      </div>

      <div className="px-2.5 pb-1.5 flex flex-wrap gap-1">
        {WORKSPACE_AUDIENCE_PROFILES.map((audience) => {
          const active = desktopPrefs.audienceProfile === audience.id;
          return (
            <button
              key={audience.id}
              type="button"
              data-testid={`operator-audience-${audience.id}`}
              onClick={() => void applyAudienceProfile(audience.id, true)}
              title={audience.summary}
              className={`px-2 py-0.5 rounded-full text-[10px] border transition-colors cursor-pointer ${
                active
                  ? 'border-zv-accent bg-zv-accent/15 text-zv-primary font-medium'
                  : 'border-zv-line/70 text-zv-muted hover:text-zv-primary'
              }`}
            >
              {audience.label}
            </button>
          );
        })}
      </div>

      {/* Companion & Tour */}
      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-pet-dex"
        onClick={() => {
          onClose();
          onOpenPetDex();
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconSparkles size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.petDex')}</span>
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        data-testid="operator-menu-tour"
        onClick={() => {
          onClose();
          startGuidedTour();
        }}
        className={rowClass}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <IconCompass size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
          <span className="truncate">{t('operator.menu.tour')}</span>
        </span>
      </button>

      <div className="my-1 border-t border-zv-line/65" role="separator" />

      {/* Cockpit Signature Footer: Build Chip + Theme Mode Switch */}
      <div className="flex items-center justify-between px-2.5 pt-0.5">
        <button
          type="button"
          data-testid="operator-build-chip"
          onClick={() => {
            onClose();
            openSettings('about');
          }}
          className="rounded-md px-1.5 py-1 font-mono text-[11px] text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
        >
          {`v${appVersion}`}
        </button>

        <button
          type="button"
          data-testid="operator-theme-toggle"
          onClick={handleCycleThemeMode}
          title={themeMode}
          aria-label={themeMode}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
        >
          {themeMode === 'system' ? (
            <IconDeviceDesktop size={14} stroke={1.7} />
          ) : themeMode === 'light' ? (
            <IconSun size={14} stroke={1.7} />
          ) : (
            <IconMoon size={14} stroke={1.7} />
          )}
        </button>
      </div>
    </div>
  );
};
