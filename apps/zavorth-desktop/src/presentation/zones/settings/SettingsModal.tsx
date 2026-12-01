import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  Icon,
  SettingsView,
  useTranslator,
  MarketplaceView,
  type SettingsExtraTab,
  type SettingsHost,
  type SettingsTabId,
  type ZavorthLocale,
} from '@zavorth/ui';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';

import { localeStore, localePreferenceStore, setLocale } from '@/core/i18n/LocaleBus';
import {
  settingsTabStore,
  settingsNoticeStore,
  systemInfoStore,
  systemInfoStatusStore,
  setSettingsTab,
  loadSystemInfo,
} from '@/core/settings/SettingsBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { ProvidersSettingsPanel } from './panels/ProvidersSettingsPanel';
import { InstructionsPanel } from './panels/InstructionsPanel';
import { AppearancePanel } from './panels/AppearancePanel';
import { KeybindingsPanel } from './panels/KeybindingsPanel';
import { UsageAndCostsView } from '@/presentation/zones/usage/UsageAndCostsView';
import '@/core/settings/TypographySettingsBus';
import '@/core/settings/DesktopPreferencesBus';

export interface SettingsModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly initialTab?: SettingsTabId;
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
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const activeTab = useStore(settingsTabStore);
  const noticeKey = useStore(settingsNoticeStore);
  const locale = useStore(localeStore);
  const localePreference = useStore(localePreferenceStore);
  const sysInfo = useStore(systemInfoStore);
  const sysInfoStatus = useStore(systemInfoStatusStore);
  const activeWorkspace = useStore(activeWorkspaceStore);

  // Set initial tab if provided when modal opens
  useEffect(() => {
    if (isOpen && initialTab) {
      setSettingsTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Clear stale search query when modal closes
  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
    }
  }, [isOpen]);

  // Read machine system information when modal opens
  useEffect(() => {
    if (isOpen) {
      void loadSystemInfo();
    }
  }, [isOpen]);

  // Wire Ctrl/Cmd+F to focus settings search and Escape to clear search before closing modal
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        event.stopPropagation();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (searchQuery.length > 0) {
          setSearchQuery('');
          return;
        }
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose, searchQuery]);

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
        id: 'customize',
        label: t('marketplace.title'),
        icon: 'chrome.puzzle',
        description: t('marketplace.hero.pluginsDesc'),
        render: () => (
          <MarketplaceView
            operations={desktopMarketplaceOperations}
            initialMode="yours"
            initialTab="connectors"
            className="p-1"
          />
        ),
      },
      {
        id: 'providers',
        label: t('settings.tab.providers'),
        icon: 'chrome.plug',
        description: t('providers.subtitle'),
        render: () => <ProvidersSettingsPanel />,
      },
      {
        id: 'shortcuts',
        label: t('settings.shortcuts.tabTitle'),
        icon: 'chrome.command',
        description: t('settings.shortcuts.description'),
        render: () => <KeybindingsPanel />,
      },
      {
        id: 'instructions',
        label: t('instructions.tabTitle'),
        icon: 'chrome.file-text',
        description: t('instructions.compiledPrompt'),
        render: () => <InstructionsPanel />,
      },
      {
        id: 'usage',
        label: t('blocoC.usage.title'),
        icon: 'chrome.activity',
        description: t('blocoC.usage.subtitle'),
        render: () => <UsageAndCostsView embedded />,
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
        className="fixed inset-0 bg-zv-scrim backdrop-blur-md transition-opacity duration-200"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Floating Dialog Container */}
      <div
        ref={dialogRef}
        className="relative z-10 flex flex-col w-full max-w-[1040px] h-[760px] max-h-[90vh] bg-zv-canvas text-zv-primary rounded-2xl shadow-zv-xl border border-zv-line overflow-hidden transition-all duration-200 ease-out font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Clean ghost close button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 flex items-center justify-center w-8 h-8 rounded-md bg-transparent hover:bg-zv-hover text-zv-muted hover:text-zv-primary transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-zv-accent"
          aria-label={t('action.close')}
          title={`${t('action.close')} (Esc)`}
          data-testid="settings-modal-close"
        >
          <Icon name="chrome.x" size={16} />
        </button>

        {/* Embedded Authentic SettingsView */}
        <div className="flex-1 min-h-0 overflow-hidden">
          <SettingsView
            host={settingsHost}
            activeTab={activeTab}
            onTabChange={setSettingsTab}
            noticeKey={noticeKey ?? undefined}
            extraTabs={extraTabs}
            appearanceExtra={<AppearancePanel />}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            searchInputRef={searchInputRef}
            className="h-full"
          />
        </div>
      </div>
    </div>
  );
};
