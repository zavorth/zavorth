import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  Icon,
  SettingsView,
  useTranslator,
  type SettingsExtraTab,
  type SettingsHost,
  type ZavorthLocale,
} from '@zavorth/ui';

import { localeStore, localePreferenceStore, setLocale } from '@/core/i18n/LocaleBus';
import {
  settingsTabStore,
  settingsNoticeStore,
  settingsSearchQueryStore,
  setProviderSubView,
  setSettingsSearchQuery,
  systemInfoStore,
  systemInfoStatusStore,
  setSettingsTab,
  loadSystemInfo,
  exportDesktopSettingsSnapshot,
  importDesktopSettingsSnapshot,
  resetDesktopSettings,
  type DesktopSettingsTabId,
} from '@/core/settings/SettingsBus';
import { activeWorkspaceStore } from '@/core/session/SessionBus';
import { gatewayStatusStore, refreshGatewayStatus } from '@/core/shell/LayoutBus';
import { ProvidersSettingsPanel } from './panels/ProvidersSettingsPanel';
import { ShortcutsSettingsPanel } from './panels/ShortcutsSettingsPanel';
import { HapticsSettingsPanel } from './panels/HapticsSettingsPanel';
import { VaultSettingsPanel } from './panels/VaultSettingsPanel';
import { InstructionsPanel } from './panels/InstructionsPanel';
import { AppearancePanel } from './panels/AppearancePanel';
import { ProfilesSettingsPanel } from './panels/ProfilesSettingsPanel';
import { WebhooksAndHooksPanel } from './panels/WebhooksAndHooksPanel';
import { UsageAndCostsView } from '../usage/UsageAndCostsView';
import { ArtifactsLibraryView } from '../artifacts/ArtifactsLibraryView';
import '@/core/settings/TypographySettingsBus';
import '@/core/settings/DesktopPreferencesBus';
import {
  ADVANCED_PANEL_IDS,
  AdvancedDomainPanel,
  DOMAIN_PANEL_DEFINITIONS,
  GROUPED_REDUNDANT_PANEL_IDS,
  ManagedDomainPanel,
} from './panels/ManagedDomainPanels';

export interface SettingsModalProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly initialTab?: DesktopSettingsTabId;
}

/**
 * Unified floating settings modal combining all domain settings panels,
 * P1 instructions/appearance panels, and Bloco C real Usage & Costs view.
 */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab,
}) => {
  const t = useTranslator();
  const dialogRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [footerNotice, setFooterNotice] = useState<string | null>(null);

  const activeTab = useStore(settingsTabStore);
  const noticeKey = useStore(settingsNoticeStore);
  const searchQuery = useStore(settingsSearchQueryStore);
  const locale = useStore(localeStore);
  const localePreference = useStore(localePreferenceStore);
  const sysInfo = useStore(systemInfoStore);
  const sysInfoStatus = useStore(systemInfoStatusStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const gatewayStatus = useStore(gatewayStatusStore);

  useEffect(() => {
    if (isOpen && initialTab) {
      setSettingsTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (activeTab === 'endpoints') {
      setProviderSubView('custom-endpoints');
    } else if (activeTab === 'local-models') {
      setProviderSubView('local');
    }
  }, [activeTab]);

  const displayTab: string = useMemo(() => {
    if (activeTab === 'endpoints' || activeTab === 'local-models') return 'providers';
    if (activeTab === 'connections') return 'gateway';
    if (ADVANCED_PANEL_IDS.includes(activeTab)) return 'advanced';
    return activeTab;
  }, [activeTab]);

  useEffect(() => {
    if (isOpen) {
      void loadSystemInfo();
      void refreshGatewayStatus();
    }
  }, [isOpen]);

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
          setSettingsSearchQuery('');
          return;
        }
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose, searchQuery]);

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
      gateway: {
        connected: gatewayStatus.connected,
        url: gatewayStatus.url,
      },
    }),
    [locale, localePreference, sysInfo, sysInfoStatus, activeWorkspace, gatewayStatus],
  );

  const extraTabs: readonly SettingsExtraTab[] = useMemo(() => {
    const DOMAIN_ICONS: Readonly<Record<string, SettingsExtraTab['icon']>> = {
      model: 'chrome.sparkles',
      chat: 'chrome.message-circle',
      workspace: 'chrome.folder',
      safety: 'chrome.shield-check',
      browser: 'chrome.world',
      memory: 'chrome.database',
      voice: 'chrome.microphone',
      notifications: 'chrome.bell',
      sessions: 'chrome.history',
      gateway: 'chrome.antenna',
      usage: 'chrome.activity',
    };

    const makeDomainTab = (id: string): SettingsExtraTab | null => {
      const def = DOMAIN_PANEL_DEFINITIONS.find(
        (item) => item.id === id && !GROUPED_REDUNDANT_PANEL_IDS.includes(item.id),
      );
      if (!def) return null;
      const localizedTitle = t(def.titleKey);
      const companionDefs =
        def.id === 'gateway'
          ? DOMAIN_PANEL_DEFINITIONS.filter((item) => item.id === 'connections')
          : [];
      return {
        id: def.id,
        label: localizedTitle,
        icon: DOMAIN_ICONS[def.id] ?? 'chrome.settings',
        keywords: [
          def.id,
          localizedTitle.toLowerCase(),
          ...def.fields.map((f) => t(f.labelKey).toLowerCase()),
          ...companionDefs.flatMap((c) => [
            c.id,
            t(c.titleKey).toLowerCase(),
            ...c.fields.map((f) => t(f.labelKey).toLowerCase()),
          ]),
        ],
        render: () =>
          def.id === 'usage' ? (
            <div className="flex flex-col gap-6">
              <UsageAndCostsView embedded />
              <ManagedDomainPanel definition={def} />
            </div>
          ) : (
            <ManagedDomainPanel definition={def} />
          ),
      };
    };

    const primaryDomains = ['model', 'chat', 'workspace', 'safety', 'browser']
      .map(makeDomainTab)
      .filter((tab): tab is SettingsExtraTab => tab !== null);
    const secondaryDomains = ['memory', 'voice', 'notifications', 'usage']
      .map(makeDomainTab)
      .filter((tab): tab is SettingsExtraTab => tab !== null);
    const gatewayTab = makeDomainTab('gateway');
    const sessionsTab = makeDomainTab('sessions');

    return [
      ...primaryDomains,
      {
        id: 'vault',
        label: t('vault.tabTitle'),
        icon: 'chrome.shield',
        keywords: ['vault', 'secrets', 'credentials', 'keys', 'safestorage'],
        render: () => <VaultSettingsPanel />,
      },
      ...secondaryDomains,
      {
        id: 'artifacts',
        label: t('blocoC.artifacts.title'),
        icon: 'chrome.folder',
        keywords: ['artifacts', 'artefatos', 'files', 'images', 'links', 'library'],
        render: () => <ArtifactsLibraryView embedded />,
      },
      {
        id: 'providers',
        label: t('settings.tab.providers'),
        icon: 'chrome.plug',
        gapBefore: true,
        keywords: ['providers', 'ai', 'model', 'models', 'llm', 'api', 'key', 'secret', 'endpoint'],
        render: () => <ProvidersSettingsPanel />,
      },
      ...(gatewayTab ? [gatewayTab] : []),
      {
        id: 'instructions',
        label: t('instructions.tabTitle'),
        icon: 'chrome.file-text',
        keywords: ['instructions', 'prompt', 'system', 'rules'],
        render: () => <InstructionsPanel />,
      },
      {
        id: 'shortcuts',
        label: t('settings.tab.shortcuts'),
        icon: 'chrome.keyboard',
        keywords: ['shortcuts', 'keyboard', 'keybinds', 'hotkeys', 'combos', 'actions', 'commands', 'rebind'],
        render: () => <ShortcutsSettingsPanel />,
      },
      {
        id: 'haptics',
        label: t('settings.haptics.title'),
        icon: 'chrome.volume',
        keywords: ['haptics', 'sound', 'audio', 'vibrate', 'vibration', 'tick', 'volume', 'sensory', 'mute'],
        render: () => <HapticsSettingsPanel />,
      },
      {
        id: 'profiles',
        label: t('settings.profiles.title'),
        icon: 'chrome.shield',
        keywords: ['profiles', 'perfis', 'workspace', 'switch', 'account'],
        render: () => <ProfilesSettingsPanel />,
      },
      {
        id: 'integrations',
        label: t('settings.integrations.title'),
        icon: 'chrome.terminal',
        keywords: ['webhooks', 'hooks', 'integrations', 'automation', 'events', 'triggers'],
        render: () => <WebhooksAndHooksPanel />,
      },
      ...(sessionsTab ? [sessionsTab] : []),
      {
        id: 'advanced',
        label: t('settings.panel.advanced.title'),
        icon: 'chrome.terminal',
        gapBefore: true,
        keywords: [
          'advanced',
          t('settings.panel.advanced.title').toLowerCase(),
          ...DOMAIN_PANEL_DEFINITIONS.filter((def) => ADVANCED_PANEL_IDS.includes(def.id)).flatMap(
            (def) => [
              def.id,
              t(def.titleKey).toLowerCase(),
              ...def.fields.map((f) => t(f.labelKey).toLowerCase()),
            ],
          ),
        ],
        render: () => (
          <AdvancedDomainPanel
            initialSection={activeTab}
            onSelectSection={(id) => setSettingsTab(id as DesktopSettingsTabId)}
          />
        ),
      },
    ];
  }, [activeTab, t]);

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
      <div
        className="fixed inset-0 bg-zv-scrim backdrop-blur-md transition-opacity duration-200 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        className="relative z-10 flex flex-col w-full max-w-[1040px] h-[760px] max-h-[90vh] bg-zv-canvas text-zv-primary rounded-2xl shadow-zv-xl border border-zv-line overflow-hidden transition-all duration-200 ease-out font-sans motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150"
        onClick={(e) => e.stopPropagation()}
      >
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

        <div className="flex-1 min-h-0 overflow-hidden">
          <SettingsView
            host={settingsHost}
            activeTab={displayTab}
            onTabChange={(nextTab: string) => {
              if (nextTab === 'advanced') {
                setSettingsTab(
                  (ADVANCED_PANEL_IDS.includes(activeTab) ? activeTab : 'execution') as DesktopSettingsTabId,
                );
              } else {
                setSettingsTab(nextTab as DesktopSettingsTabId);
              }
            }}
            noticeKey={noticeKey ?? undefined}
            extraTabs={extraTabs}
            appearanceExtra={<AppearancePanel />}
            searchQuery={searchQuery}
            onSearchQueryChange={setSettingsSearchQuery}
            searchInputRef={searchInputRef}
            className="h-full"
          />
        </div>

        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-2 border-t border-zv-line bg-zv-raised text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="settings-export-btn"
              onClick={() => {
                const payload = exportDesktopSettingsSnapshot();
                if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(payload);
                }
                setFooterNotice(t('settings.footer.exported'));
              }}
              className="px-2.5 py-1 rounded border border-zv-line hover:bg-zv-hover cursor-pointer"
            >
              {t('settings.footer.export')}
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json"
              data-testid="settings-import-input"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                void file.text().then((raw) => {
                  const res = importDesktopSettingsSnapshot(raw);
                  setFooterNotice(res.ok ? t('settings.footer.imported') : t('settings.footer.importInvalid'));
                });
              }}
            />
            <button
              type="button"
              data-testid="settings-import-btn"
              onClick={() => importInputRef.current?.click()}
              className="px-2.5 py-1 rounded border border-zv-line hover:bg-zv-hover cursor-pointer"
            >
              {t('settings.footer.import')}
            </button>
            <button
              type="button"
              data-testid="settings-reset-btn"
              onClick={() => {
                resetDesktopSettings();
                setFooterNotice(t('settings.footer.resetDone'));
              }}
              className="px-2.5 py-1 rounded border border-zv-line text-zv-danger hover:bg-zv-danger-soft cursor-pointer"
            >
              {t('settings.footer.reset')}
            </button>
            {footerNotice && (
              <span data-testid="settings-footer-notice" className="text-[11px] text-zv-muted">
                {footerNotice}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
