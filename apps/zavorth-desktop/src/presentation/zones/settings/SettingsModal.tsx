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
import { checkForUpdates } from '@/core/settings/updaterClient';
import { desktopBridge } from '@/core/bridge/DesktopBridge';
import { ProvidersSettingsPanel } from './panels/ProvidersSettingsPanel';
import { ShortcutsSettingsPanel } from './panels/ShortcutsSettingsPanel';
import { CompanionShortcutControl } from './panels/CompanionShortcutControl';
import { HapticsSettingsPanel } from './panels/HapticsSettingsPanel';
import { VaultSettingsPanel } from './panels/VaultSettingsPanel';
import { StandingGrantsPanel } from './panels/StandingGrantsPanel';
import { ValueHubSettingsPanel } from './panels/ValueHubSettingsPanel';
import { RemoteMachinesPanel } from './panels/RemoteMachinesPanel';
import { InstructionsPanel } from './panels/InstructionsPanel';
import { AppearancePanel } from './panels/AppearancePanel';
import { SystemDoctorSection } from './panels/SystemDoctorSection';
import { UsageAndCostsView } from '../usage/UsageAndCostsView';
import { ArtifactsLibraryView } from '../artifacts/ArtifactsLibraryView';
import '@/core/settings/TypographySettingsBus';
import {
  applyAudienceProfile,
  desktopPreferencesStore,
  updateDesktopPreferences,
  WORKSPACE_AUDIENCE_PROFILES,
} from '@/core/settings/DesktopPreferencesBus';
import {
  ADVANCED_PANEL_IDS,
  AdvancedDomainPanel,
  DOMAIN_PANEL_DEFINITIONS,
  GROUPED_REDUNDANT_PANEL_IDS,
  ManagedDomainPanel,
} from './panels/ManagedDomainPanels';
import { SettingsGroupPanel } from './SettingsGroupPanel';
import {
  SETTINGS_GROUPS,
  settingsGroupForTab,
  type SettingsGroupId,
} from './settingsGroups';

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
  const [loginItemEnabled, setLoginItemEnabled] = useState(false);
  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState(false);

  const activeTab = useStore(settingsTabStore);
  const noticeKey = useStore(settingsNoticeStore);
  const searchQuery = useStore(settingsSearchQueryStore);
  const locale = useStore(localeStore);
  const localePreference = useStore(localePreferenceStore);
  const sysInfo = useStore(systemInfoStore);
  const sysInfoStatus = useStore(systemInfoStatusStore);
  const activeWorkspace = useStore(activeWorkspaceStore);
  const gatewayStatus = useStore(gatewayStatusStore);
  const desktopPrefs = useStore(desktopPreferencesStore);
  const interfaceMode = desktopPrefs.interfaceMode;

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

  const displayTab: string = useMemo(
    () => settingsGroupForTab(activeTab) ?? activeTab,
    [activeTab],
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleTypeToSearch = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length !== 1) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      event.preventDefault();
      setSettingsSearchQuery(`${settingsSearchQueryStore.get()}${event.key}`);
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleTypeToSearch);
    return () => window.removeEventListener('keydown', handleTypeToSearch);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      void loadSystemInfo();
      void refreshGatewayStatus();
      if (desktopBridge.isElectron) {
        void desktopBridge.getLoginItem().then((res) => setLoginItemEnabled(res.openAtLogin));
        void desktopBridge.getKeepAwake().then((res) => setKeepAwakeEnabled(res.active));
      }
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
      connections: 'chrome.plug',
      usage: 'chrome.activity',
      execution: 'chrome.terminal',
      'terminal-backend': 'chrome.terminal',
      plugins: 'chrome.settings',
      pet: 'chrome.sparkles',
    };

    const makeDomainTab = (id: string): SettingsExtraTab | null => {
      const def = DOMAIN_PANEL_DEFINITIONS.find((item) => item.id === id);
      if (!def) return null;
      const localizedTitle = t(def.titleKey);
      return {
        id: def.id,
        label: localizedTitle,
        icon: DOMAIN_ICONS[def.id] ?? 'chrome.settings',
        hidden: true,
        keywords: [
          def.id,
          localizedTitle.toLowerCase(),
          ...def.fields.map((field) => t(field.labelKey).toLowerCase()),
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

    const domainTabs = (ids: readonly string[]): SettingsExtraTab[] =>
      ids
        .map((id) => makeDomainTab(id))
        .filter((tab): tab is SettingsExtraTab => tab !== null);

    const providersTab: SettingsExtraTab = {
      id: 'providers',
      label: t('settings.tab.providers'),
      icon: 'chrome.plug',
      hidden: true,
      keywords: ['providers', 'ai', 'model', 'models', 'llm', 'api', 'key', 'secret', 'endpoint'],
      render: () => <ProvidersSettingsPanel />,
    };

    const grantsTab: SettingsExtraTab = {
      id: 'grants',
      label: t('settings.grants.tabTitle'),
      icon: 'chrome.shield-check',
      hidden: true,
      keywords: ['grants', 'approvals', 'standing', 'permissions', 'allowances', 'aprovacoes'],
      render: () => <StandingGrantsPanel />,
    };

    const valueHubTab: SettingsExtraTab = {
      id: 'value-hub',
      label: t('settings.valueHub.tabTitle'),
      icon: 'chrome.shield-check',
      hidden: true,
      keywords: ['value-hub', 'pix', 'card', 'virtual', 'limits', 'spending', 'payments'],
      render: () => <ValueHubSettingsPanel />,
    };

    const machinesTab: SettingsExtraTab = {
      id: 'machines',
      label: t('settings.machines.tabTitle'),
      icon: 'chrome.world',
      hidden: true,
      keywords: ['machines', 'vps', 'ssh', 'nodes', 'cloud', 'workers', 'remote', 'maquinas'],
      render: () => <RemoteMachinesPanel />,
    };

    const vaultTab: SettingsExtraTab = {
      id: 'vault',
      label: t('vault.tabTitle'),
      icon: 'chrome.shield',
      hidden: true,
      keywords: ['vault', 'secrets', 'credentials', 'keys', 'safestorage'],
      render: () => <VaultSettingsPanel />,
    };

    const artifactsTab: SettingsExtraTab = {
      id: 'artifacts',
      label: t('blocoC.artifacts.title'),
      icon: 'chrome.folder',
      hidden: true,
      keywords: ['artifacts', 'artefatos', 'files', 'images', 'links', 'library'],
      render: () => <ArtifactsLibraryView embedded />,
    };

    const instructionsTab: SettingsExtraTab = {
      id: 'instructions',
      label: t('instructions.tabTitle'),
      icon: 'chrome.file-text',
      hidden: true,
      keywords: ['instructions', 'prompt', 'system', 'rules'],
      render: () => <InstructionsPanel />,
    };

    const shortcutsTab: SettingsExtraTab = {
      id: 'shortcuts',
      label: t('settings.tab.shortcuts'),
      icon: 'chrome.keyboard',
      hidden: true,
      keywords: ['shortcuts', 'keyboard', 'keybinds', 'hotkeys', 'combos', 'actions', 'commands', 'rebind'],
      render: () => <ShortcutsSettingsPanel />,
    };

    const hapticsTab: SettingsExtraTab = {
      id: 'haptics',
      label: t('settings.haptics.title'),
      icon: 'chrome.volume',
      hidden: true,
      keywords: ['haptics', 'sound', 'audio', 'vibrate', 'vibration', 'tick', 'volume', 'sensory', 'mute'],
      render: () => <HapticsSettingsPanel />,
    };

    const advancedTab: SettingsExtraTab = {
      id: 'advanced',
      label: t('settings.panel.advanced.title'),
      icon: 'chrome.terminal',
      hidden: true,
      keywords: [
        'advanced',
        t('settings.panel.advanced.title').toLowerCase(),
        ...DOMAIN_PANEL_DEFINITIONS.filter((def) => ADVANCED_PANEL_IDS.includes(def.id)).flatMap(
          (def) => [
            def.id,
            t(def.titleKey).toLowerCase(),
            ...def.fields.map((field) => t(field.labelKey).toLowerCase()),
          ],
        ),
      ],
      render: () => (
        <AdvancedDomainPanel
          initialSection={activeTab}
          onSelectSection={(id) => setSettingsTab(id as DesktopSettingsTabId)}
        />
      ),
    };

    const memberTabs: readonly SettingsExtraTab[] = [
      providersTab,
      ...domainTabs(['model', 'usage']),
      ...domainTabs(['gateway', 'connections', 'voice', 'browser', 'notifications']),
      machinesTab,
      ...domainTabs(['safety', 'memory', 'sessions']),
      grantsTab,
      valueHubTab,
      vaultTab,
      ...domainTabs(['chat', 'workspace']),
      artifactsTab,
      instructionsTab,
      shortcutsTab,
      hapticsTab,
      advancedTab,
    ];

    const providerAliasTabs: readonly SettingsExtraTab[] = [
      {
        id: 'endpoints',
        label: t('settings.panel.endpoints.title'),
        icon: 'chrome.world',
        hidden: true,
        keywords: ['endpoints', 'base url', 'proxy'],
        render: () => <ProvidersSettingsPanel />,
      },
      {
        id: 'local-models',
        label: t('settings.panel.local-models.title'),
        icon: 'chrome.database',
        hidden: true,
        keywords: ['local', 'ollama', 'llama'],
        render: () => <ProvidersSettingsPanel />,
      },
    ];

    const advancedAliasTabs: readonly SettingsExtraTab[] = ADVANCED_PANEL_IDS.map<SettingsExtraTab>(
      (id) => {
        const def = DOMAIN_PANEL_DEFINITIONS.find((item) => item.id === id);
        const label = def ? t(def.titleKey) : id;
        return {
          id,
          label,
          icon: DOMAIN_ICONS[id] ?? 'chrome.terminal',
          hidden: true,
          keywords: def
            ? [id, label.toLowerCase(), ...def.fields.map((field) => t(field.labelKey).toLowerCase())]
            : [id],
          render: () => (
            <AdvancedDomainPanel
              initialSection={id}
              onSelectSection={(sectionId) => setSettingsTab(sectionId as DesktopSettingsTabId)}
            />
          ),
        };
      },
    );

    const groupMeta: Readonly<
      Record<SettingsGroupId, { readonly label: string; readonly icon: SettingsExtraTab['icon'] }>
    > = {
      models: { label: t('settings.group.models'), icon: 'chrome.plug' },
      'connections-group': { label: t('settings.group.connections'), icon: 'chrome.antenna' },
      privacy: { label: t('settings.group.privacy'), icon: 'chrome.shield-check' },
      advanced: { label: t('settings.group.advanced'), icon: 'chrome.terminal' },
    };

    const groupTabs: readonly SettingsExtraTab[] = SETTINGS_GROUPS.map<SettingsExtraTab>((group) => {
      const meta = groupMeta[group.id];
      const memberKeywords = memberTabs
        .filter((tab) => group.memberIds.includes(tab.id as DesktopSettingsTabId))
        .flatMap((tab) => [tab.label.toLowerCase(), ...(tab.keywords ?? [])]);
      return {
        id: group.id,
        label: meta.label,
        icon: meta.icon,
        hidden: interfaceMode === 'simple' && group.id === 'advanced',
        keywords: [group.id, meta.label.toLowerCase(), ...memberKeywords],
        render: () => (
          <SettingsGroupPanel
            group={group}
            label={meta.label}
            activeSection={activeTab}
            tabs={memberTabs}
            onSelectSection={(id) => setSettingsTab(id as DesktopSettingsTabId)}
          />
        ),
      };
    });

    return [...groupTabs, ...memberTabs, ...providerAliasTabs, ...advancedAliasTabs];
  }, [activeTab, interfaceMode, t]);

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
              setSettingsTab(nextTab as DesktopSettingsTabId);
            }}
            noticeKey={noticeKey ?? undefined}
            extraTabs={extraTabs}
            appearanceExtra={<AppearancePanel />}
            generalExtra={
              <div className="flex flex-col gap-5 pt-2">
                <div className="zv-settings__row">
                  <div className="zv-settings__row-info">
                    <div className="zv-settings__row-title">
                      {t('settings.general.interfaceMode')}
                    </div>
                    <div className="zv-settings__row-desc">
                      {t('settings.general.interfaceModeDesc')}
                    </div>
                  </div>
                  <div className="inline-flex items-center rounded-xl border border-zv-line bg-zv-surface p-1 gap-1 shrink-0">
                    <button
                      type="button"
                      data-testid="settings-interface-mode-simple"
                      onClick={() => updateDesktopPreferences({ interfaceMode: 'simple' })}
                      className={`px-3.5 py-1.5 rounded-lg text-[12px] font-medium transition-colors cursor-pointer ${
                        interfaceMode === 'simple'
                          ? 'bg-zv-canvas text-zv-primary shadow-xs'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {t('settings.general.interfaceMode.simple')}
                    </button>
                    <button
                      type="button"
                      data-testid="settings-interface-mode-advanced"
                      onClick={() => updateDesktopPreferences({ interfaceMode: 'advanced' })}
                      className={`px-3.5 py-1.5 rounded-lg text-[12px] font-medium transition-colors cursor-pointer ${
                        interfaceMode === 'advanced'
                          ? 'bg-zv-canvas text-zv-primary shadow-xs'
                          : 'text-zv-muted hover:text-zv-primary'
                      }`}
                    >
                      {t('settings.general.interfaceMode.advanced')}
                    </button>
                  </div>
                </div>

                <div className="space-y-3 border-t border-zv-line/60 pt-4">
                  <div>
                    <div className="text-[13px] font-medium text-zv-primary">
                      {t('settings.appearance.experienceProfile')}
                    </div>
                    <div className="text-[11.5px] text-zv-muted mt-0.5 leading-relaxed">
                      {t('settings.appearance.experienceProfileDesc')}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {WORKSPACE_AUDIENCE_PROFILES.map((profile) => {
                      const active = desktopPrefs.audienceProfile === profile.id;
                      return (
                        <button
                          key={profile.id}
                          type="button"
                          data-testid={`settings-audience-profile-${profile.id}`}
                          onClick={() => void applyAudienceProfile(profile.id, true)}
                          className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer ${
                            active
                              ? 'border-zv-accent bg-zv-accent/10 text-zv-primary'
                              : 'border-zv-line/70 bg-zv-surface/40 text-zv-secondary hover:border-zv-line-strong hover:text-zv-primary'
                          }`}
                        >
                          <div className="text-[12.5px] font-semibold text-zv-primary">
                            {profile.label}
                          </div>
                          <div className="text-[11.5px] text-zv-muted mt-0.5 leading-snug">
                            {profile.summary}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2">
                  <CompanionShortcutControl />
                </div>

                {desktopBridge.isElectron && (
                  <>
                    <div className="zv-settings__row">
                      <div className="zv-settings__row-info">
                        <div className="zv-settings__row-title">{t('settings.general.launchAtLogin')}</div>
                        <div className="zv-settings__row-desc">{t('settings.general.launchAtLoginDesc')}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={loginItemEnabled}
                        data-testid="settings-launch-at-login-toggle"
                        onClick={() => {
                          const next = !loginItemEnabled;
                          setLoginItemEnabled(next);
                          void desktopBridge.setLoginItem(next).then((res) => {
                            setLoginItemEnabled(res.openAtLogin);
                          });
                        }}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          loginItemEnabled ? 'bg-zv-accent-solid' : 'bg-zv-sunken border border-zv-line'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-zv-canvas shadow-xs transition-transform ${
                            loginItemEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="zv-settings__row">
                      <div className="zv-settings__row-info">
                        <div className="zv-settings__row-title">{t('settings.general.keepAwake')}</div>
                        <div className="zv-settings__row-desc">{t('settings.general.keepAwakeDesc')}</div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={keepAwakeEnabled}
                        data-testid="settings-keep-awake-toggle"
                        onClick={() => {
                          const next = !keepAwakeEnabled;
                          setKeepAwakeEnabled(next);
                          void desktopBridge.setKeepAwake(next).then((res) => {
                            setKeepAwakeEnabled(res.active);
                          });
                        }}
                        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                          keepAwakeEnabled ? 'bg-zv-accent-solid' : 'bg-zv-sunken border border-zv-line'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-zv-canvas shadow-xs transition-transform ${
                            keepAwakeEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                          }`}
                        />
                      </button>
                    </div>
                  </>
                )}
                {displayTab === 'advanced' && <SystemDoctorSection />}
              </div>
            }
            onCheckUpdates={checkForUpdates}
            searchQuery={searchQuery}
            onSearchQueryChange={setSettingsSearchQuery}
            searchInputRef={searchInputRef}
            className="h-full"
          />
        </div>

        {(displayTab === 'general' || displayTab === 'advanced') && (
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-t border-zv-line-subtle bg-zv-canvas text-xs">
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
                className="px-3 py-1.5 rounded-lg border border-zv-line hover:bg-zv-hover transition-colors cursor-pointer"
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
                className="px-3 py-1.5 rounded-lg border border-zv-line hover:bg-zv-hover transition-colors cursor-pointer"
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
                className="px-3 py-1.5 rounded-lg border border-zv-line text-zv-danger hover:bg-zv-danger-soft transition-colors cursor-pointer"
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
        )}
      </div>
    </div>
  );
};
