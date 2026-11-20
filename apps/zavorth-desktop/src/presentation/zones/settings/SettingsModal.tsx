import React, { useEffect, useMemo, useRef } from 'react';
import { useStore } from '@nanostores/react';
import {
  Icon,
  SettingsView,
  useTranslator,
  type SettingsExtraTab,
  type SettingsHost,
  type SettingsTabId,
  type ZavorthLocale,
} from '@zavorth/ui';

import { localeStore, localePreferenceStore, setLocale } from '@/core/i18n/LocaleBus';
import {
  settingsTabStore,
  settingsNoticeStore,
  settingsSearchQueryStore,
  setSettingsSearchQuery,
  systemInfoStore,
  systemInfoStatusStore,
  setSettingsTab,
  loadSystemInfo,
  type DesktopSettingsTabId,
} from '@/core/settings/SettingsBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import {
  hapticsMutedStore,
  setDesktopHapticsMuted,
} from '@/core/motion/HapticsBus';
import { ProvidersSettingsPanel } from './panels/ProvidersSettingsPanel';
import { ShortcutsSettingsPanel } from './panels/ShortcutsSettingsPanel';
import { HapticsSettingsPanel } from './panels/HapticsSettingsPanel';

export interface SettingsModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly initialTab?: DesktopSettingsTabId;
}

/**
 * Modern floating modal dialog for application settings.
 * Cleanly embeds @zavorth/ui's authentic SettingsView without simulated data.
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab,
}) => {
  const t = useTranslator();
  const dialogRef = useRef<HTMLDivElement>(null);

  const activeTab = useStore(settingsTabStore);
  const noticeKey = useStore(settingsNoticeStore);
  const searchQuery = useStore(settingsSearchQueryStore);
  const locale = useStore(localeStore);
  const localePreference = useStore(localePreferenceStore);
  const sysInfo = useStore(systemInfoStore);
  const sysInfoStatus = useStore(systemInfoStatusStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const hapticsMuted = useStore(hapticsMutedStore);

  // Set initial tab if provided when modal opens
  useEffect(() => {
    if (isOpen && initialTab) {
      setSettingsTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Read machine system information when modal opens
  useEffect(() => {
    if (isOpen) {
      void loadSystemInfo();
    }
  }, [isOpen]);

  // Close on Escape key press
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Authentic SettingsHost connecting @zavorth/ui to desktop buses
  const settingsHost: SettingsHost = useMemo(
    () => ({
      locale,
      followsSystemLocale: localePreference === null,
      systemLanguageTag: typeof navigator !== 'undefined' ? navigator.language : null,
      onLocaleChange: (nextLocale: ZavorthLocale | null) => {
        void setLocale(nextLocale);
      },
      systemInfoStatus: sysInfoStatus,
      systemInfo: {
        appVersion: sysInfo?.appVersion,
        platform: sysInfo?.platform,
        architecture: sysInfo?.architecture,
        electronVersion: sysInfo?.electronVersion,
        workspacePath: activeWorkspace?.path,
      },
      onRetrySystemInfo: () => {
        void loadSystemInfo();
      },
    }),
    [locale, localePreference, sysInfo, sysInfoStatus, activeWorkspace],
  );

  const extraTabs: readonly SettingsExtraTab[] = useMemo(
    () => [
      {
        id: 'providers',
        label: t('settings.tab.providers') || 'AI Providers',
        icon: 'chrome.plug',
        keywords: [
          'providers',
          'ai',
          'model',
          'models',
          'llm',
          'api',
          'key',
          'secret',
          'endpoint',
          'openai',
          'anthropic',
          'ollama',
          'deepseek',
        ],
        render: () => <ProvidersSettingsPanel />,
      },
      {
        id: 'shortcuts',
        label: t('settings.tab.shortcuts') || 'Shortcuts',
        icon: 'chrome.keyboard',
        keywords: [
          'shortcuts',
          'keyboard',
          'keybinds',
          'hotkeys',
          'combos',
          'actions',
          'commands',
          'rebind',
        ],
        render: () => <ShortcutsSettingsPanel />,
      },
      {
        id: 'haptics',
        label: t('settings.haptics.title') || 'Haptics & Audio',
        icon: 'chrome.volume',
        keywords: [
          'haptics',
          'sound',
          'audio',
          'vibrate',
          'vibration',
          'tick',
          'volume',
          'sensory',
          'mute',
        ],
        render: () => <HapticsSettingsPanel />,
      },
    ],
    [t],
  );

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 md:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={t('settings.title')}
    >
      {/* Soft backdrop blur with click-outside-to-close */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-md transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Floating Dialog Container */}
      <div
        ref={dialogRef}
        className="relative z-10 flex flex-col w-full max-w-[1040px] h-[760px] max-h-[90vh] bg-[var(--zv-alias-surface-canvas)] text-[var(--zv-alias-text-primary)] rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.28)] border border-[var(--zv-alias-border-subtle)] overflow-hidden transition-all duration-200 ease-out font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean floating close button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 flex items-center justify-center w-8 h-8 rounded-lg bg-[var(--zv-alias-surface-raised)] hover:bg-[var(--zv-alias-surface-hover)] text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] border border-[var(--zv-alias-border-subtle)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--zv-alias-focus-ring)]"
          aria-label={t('action.close')}
          title={t('action.close')}
          data-testid="settings-modal-close"
        >
          <Icon name="chrome.x" size={16} />
        </button>

        {/* Embedded Authentic SettingsView with panel search */}
        <div className="flex-1 min-h-0 overflow-hidden">
          <SettingsView
            host={settingsHost}
            activeTab={activeTab}
            onTabChange={setSettingsTab}
            noticeKey={noticeKey ?? undefined}
            extraTabs={extraTabs}
            searchQuery={searchQuery}
            onSearchQueryChange={setSettingsSearchQuery}
            className="h-full"
          />
        </div>

        {/* Sensory Haptics Quick Toggle */}
        <div className="shrink-0 flex items-center justify-between px-5 py-2.5 border-t border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-raised)] text-xs">
          <div
            className="flex items-center gap-2 text-[var(--zv-alias-text-muted)] hover:text-[var(--zv-alias-text-primary)] cursor-pointer"
            onClick={() => setSettingsTab('haptics')}
            title="Open Haptics Settings Panel"
          >
            <Icon name="chrome.volume" size={14} />
            <span>{t('settings.haptics.title') || 'Sensory Haptics'}</span>
            <span className="font-mono text-[10px] opacity-75">
              {`(zavorth.settings.haptics.muted=${String(hapticsMuted)})`}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={!hapticsMuted}
            data-testid="settings-haptics-toggle"
            onClick={() => setDesktopHapticsMuted(!hapticsMuted)}
            className={`px-3 py-1 rounded-md font-medium border transition-colors ${
              hapticsMuted
                ? 'bg-[var(--zv-alias-surface-sunken)] text-[var(--zv-alias-text-muted)] border-[var(--zv-alias-border-default)]'
                : 'bg-[var(--zv-alias-accent-soft)] text-[var(--zv-alias-accent-solid)] border-[var(--zv-alias-accent-solid)]'
            }`}
          >
            {hapticsMuted ? t('settings.haptics.muted') || 'Muted' : t('settings.haptics.enabled') || 'Enabled'}
          </button>
        </div>
      </div>
    </div>
  );
};
