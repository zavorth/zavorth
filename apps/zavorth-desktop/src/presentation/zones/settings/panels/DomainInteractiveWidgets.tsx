import React, { useEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconAdjustmentsHorizontal,
  IconCamera,
  IconDatabase,
  IconFlask,
  IconHistory,
  IconKeyboard,
  IconMoonStars,
  IconPlus,
  IconRefresh,
  IconRestore,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useTranslator, type MarketplaceItem } from '@zavorth/ui';
import {
  gatewayEndpointsRegistryStore,
  gatewayStatusStore,
  probeGatewayEndpoint,
  profilesRegistryStore,
  switchActiveProfile,
  upsertGatewayProfile,
} from '@/core/shell/LayoutBus';
import {
  companionPresetStore,
  companionRoamingStore,
  companionScaleStore,
  createGatewayDbBackup,
  fetchComputerUseHostStatus,
  fetchGatewayCostCaps,
  fetchGatewayDbBackups,
  fetchGatewayMcpCatalog,
  fetchPoolLimits,
  fetchQuickEntryHostStatus,
  fetchScreenshotHostStatus,
  fetchTerminalBackends,
  fetchUninstallHostSummary,
  fetchUpdatesHostStatus,
  listEnvSecrets,
  probePluginRepository,
  removeEnvSecret,
  requestComputerUseGrant,
  restoreGatewayDbBackup,
  saveEnvSecret,
  savePoolLimits,
  selectHostTerminalBackend,
  setScreenshotHostEnabled,
  updateGatewayCostCaps,
  updateQuickEntryHostConfig,
  type DbBackupRecord,
} from '@/core/settings/DomainRuntimeConsumers';
import { desktopMarketplaceOperations } from '@/core/marketplace/MarketplaceBus';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import {
  readScopedSetting,
  writeScopedSetting,
} from '@/core/settings/ScopedSettingsStore';
import {
  settingsMcpServerSelectionStore,
  settingsPluginSelectionStore,
} from '@/core/settings/SettingsBus';
import type {
  ComputerUseHostStatus,
  ManagedUpdateHostStatus,
  PoolLimitsConfig,
  QuickEntryHostStatus,
  ScreenshotHostStatus,
  TerminalBackendsHostResponse,
  UninstallHostSummary,
} from '../../../../../electron/bridge/IpcContracts.js';
import type { McpServerSummary } from '@zavorth/gateway-client-core';
import { McpCrudSection } from './McpCrudSection';
import { CockpitOpsSection } from './CockpitOpsSection';
import { openSurface } from '@/core/shell/SurfaceBus';
import { artifactsFilterStore } from '@/core/artifacts/ArtifactsLibraryBus';
import {
  companionSurfaceStateStore,
  hideFloatingSurface,
  showFloatingSurface,
} from '@/core/surfaces/FloatingSurfaceBus';
import { StarmapPanel } from '../../starmap/StarmapPanel';

interface DomainWidgetProps {
  readonly domainId: string;
  readonly onComputerUseReadyChange?: (ready: boolean) => void;
}

const PET_PRESETS: readonly string[] = ['sentinel', 'spark', 'monolith', 'orbital'];

export const DomainInteractiveWidgets: React.FC<DomainWidgetProps> = ({
  domainId,
  onComputerUseReadyChange,
}) => {
  const t = useTranslator();
  const gatewayStatus = useStore(gatewayStatusStore);
  const endpoints = useStore(gatewayEndpointsRegistryStore);
  const profiles = useStore(profilesRegistryStore);
  const companionPreset = useStore(companionPresetStore);
  const companionScale = useStore(companionScaleStore);
  const companionRoaming = useStore(companionRoamingStore);
  const companionState = useStore(companionSurfaceStateStore);
  const selectedMcpServerId = useStore(settingsMcpServerSelectionStore);
  const selectedPluginId = useStore(settingsPluginSelectionStore);

  // Connections registry state
  const [connId, setConnId] = useState('');
  const [connLabel, setConnLabel] = useState('');
  const [connUrl, setConnUrl] = useState('ws://127.0.0.1:18789');
  const [connKind, setConnKind] = useState<'local' | 'remote' | 'cloud' | 'ssh'>('remote');
  const [connStatusMsg, setConnStatusMsg] = useState<string | null>(null);

  // Toolset / MCP / EnvVar state
  const [mcpServers, setMcpServers] = useState<readonly McpServerSummary[]>([]);
  const [mcpCatalogResolved, setMcpCatalogResolved] = useState(false);
  const selectedMcpRowRef = useRef<HTMLDivElement | null>(null);
  const [envKeys, setEnvKeys] = useState<readonly string[]>([]);
  const [envName, setEnvName] = useState('');
  const [envValue, setEnvValue] = useState('');

  // Plugins state
  const [pluginRepo, setPluginRepo] = useState('');
  const [pluginsList, setPluginsList] = useState<readonly MarketplaceItem[]>([]);
  const [pluginsResolved, setPluginsResolved] = useState(false);
  const [pluginStatusMsg, setPluginStatusMsg] = useState<string | null>(null);
  const selectedPluginRowRef = useRef<HTMLDivElement | null>(null);

  // Computer use state
  const [cuStatus, setCuStatus] = useState<ComputerUseHostStatus | null>(null);

  // Terminal & pool limits state
  const [termReport, setTermReport] = useState<TerminalBackendsHostResponse | null>(null);
  const [poolLimits, setPoolLimits] = useState<PoolLimitsConfig>({ maxBackends: 4, idleMs: 600_000 });

  // Usage / cost caps state
  const [dailyCap, setDailyCap] = useState<string>('50');
  const [monthlyCap, setMonthlyCap] = useState<string>('200');
  const [capsNotice, setCapsNotice] = useState<string | null>(null);

  // Host capabilities (execution / screenshots / quick entry / updates / uninstall)
  const [screenshotStatus, setScreenshotStatus] = useState<ScreenshotHostStatus | null>(null);
  const [quickEntryShortcut, setQuickEntryShortcut] = useState('CommandOrControl+Shift+Space');
  const [quickEntryStatus, setQuickEntryStatus] = useState<QuickEntryHostStatus | null>(null);
  const [quickEntryPending, setQuickEntryPending] = useState(false);
  const [quickEntryError, setQuickEntryError] = useState(false);
  const [updatesStatus, setUpdatesStatus] = useState<ManagedUpdateHostStatus | null>(null);
  const [uninstallSummary, setUninstallSummary] = useState<UninstallHostSummary | null>(null);
  const [dbBackups, setDbBackups] = useState<readonly DbBackupRecord[]>([]);
  const [dbBackupsError, setDbBackupsError] = useState<string | null>(null);
  const [dbBackupBusy, setDbBackupBusy] = useState(false);
  const [dbBackupNotice, setDbBackupNotice] = useState<string | null>(null);

  // Labs flags (persisted in ScopedSettingsStore)
  const [labPrismWidgets, setLabPrismWidgets] = useState<boolean>(() =>
    readScopedSetting('labs.prism_widgets', true, { scope: 'global' }),
  );
  const [labMoaRouting, setLabMoaRouting] = useState<boolean>(() =>
    readScopedSetting('labs.moa_routing', false, { scope: 'global' }),
  );
  const [labAmbientContext, setLabAmbientContext] = useState<boolean>(() =>
    readScopedSetting('labs.ambient_context', true, { scope: 'global' }),
  );

  // Memory Dreams consolidation state
  const [dreamsItems, setDreamsItems] = useState<readonly { readonly id: string; readonly title: string; readonly status?: string; readonly createdAt?: string }[]>([]);
  const [dreamsError, setDreamsError] = useState<string | null>(null);
  const [dreamsBusy, setDreamsBusy] = useState(false);

  const quickEntryOperationRef = useRef(0);
  const quickEntryPendingRef = useRef(false);

  useEffect(() => {
    quickEntryPendingRef.current = false;
    setQuickEntryPending(false);
    return () => {
      quickEntryOperationRef.current += 1;
      quickEntryPendingRef.current = false;
    };
  }, [domainId]);

  useEffect(() => {
    let active = true;
    if (domainId === 'computer-use') {
      void fetchComputerUseHostStatus().then((status) => {
        if (!active) return;
        setCuStatus(status);
        onComputerUseReadyChange?.(Boolean(status?.ready));
      });
    } else if (domainId === 'terminal-backend') {
      void fetchTerminalBackends().then((res) => active && res && setTermReport(res));
      void fetchPoolLimits().then((res) => active && res && setPoolLimits(res));
    } else if (domainId === 'toolset') {
      setMcpCatalogResolved(false);
      void fetchGatewayMcpCatalog().then((cat) => {
        if (active && cat?.servers) setMcpServers(cat.servers);
      }).finally(() => {
        if (active) setMcpCatalogResolved(true);
      });
      void listEnvSecrets().then((keys) => {
        if (active) setEnvKeys(keys);
      });
    } else if (domainId === 'plugins') {
      setPluginsResolved(false);
      void desktopMarketplaceOperations.listPlugins().then((list) => {
        if (active) setPluginsList(list);
      }).finally(() => {
        if (active) setPluginsResolved(true);
      });
    } else if (domainId === 'usage') {
      void fetchGatewayCostCaps().then((caps) => {
        if (!active || !caps) return;
        if (typeof caps.maxToolCallsPerSession === 'number') setDailyCap(String(caps.maxToolCallsPerSession));
        if (typeof caps.maxEstimatedCostUsdPerSession === 'number') {
          setMonthlyCap(String(caps.maxEstimatedCostUsdPerSession));
        }
      });
    } else if (domainId === 'execution') {
      void fetchScreenshotHostStatus().then((s) => active && s && setScreenshotStatus(s));
      const quickEntryOperation = ++quickEntryOperationRef.current;
      void fetchQuickEntryHostStatus().then((s) => {
        if (!active || !s || quickEntryOperation !== quickEntryOperationRef.current) return;
        setQuickEntryStatus(s);
        setQuickEntryShortcut(s.shortcut);
        setQuickEntryError(Boolean(s.errorCode) || (s.enabled && !s.registered));
      });
      void fetchUpdatesHostStatus().then((u) => active && u && setUpdatesStatus(u));
      void fetchGatewayDbBackups().then((outcome) => {
        if (!active) return;
        if (outcome.ok) {
          setDbBackups(outcome.backups);
          setDbBackupsError(null);
        } else {
          setDbBackups([]);
          setDbBackupsError(outcome.error);
        }
      });
      void fetchUninstallHostSummary().then((u) => active && u && setUninstallSummary(u));
    } else if (domainId === 'memory') {
      void fetchGatewayHttpJson<{ readonly dreams?: readonly { readonly id?: string; readonly title?: string; readonly summary?: string; readonly status?: string; readonly createdAt?: string }[]; readonly items?: readonly { readonly id?: string; readonly title?: string; readonly summary?: string; readonly status?: string; readonly createdAt?: string }[] }>(
        '/api/web/learning-dreams',
      ).then((res) => {
        if (!active) return;
        if (!res.ok) {
          setDreamsItems([]);
          setDreamsError(res.error ?? 'offline');
          return;
        }
        const rawList = res.data?.dreams ?? res.data?.items ?? [];
        setDreamsItems(
          Array.isArray(rawList)
            ? rawList.map((entry, idx) => ({
                id: String(entry.id ?? `dream-${idx}`),
                title: String(entry.title ?? entry.summary ?? `Cycle #${idx + 1}`),
                status: entry.status,
                createdAt: entry.createdAt,
              }))
            : [],
        );
        setDreamsError(null);
      });
    }
    return () => {
      active = false;
    };
  }, [domainId, onComputerUseReadyChange]);

  useEffect(() => {
    if (domainId !== 'toolset' || !selectedMcpServerId) return;
    const row = selectedMcpRowRef.current;
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'nearest' });
  }, [domainId, mcpServers, selectedMcpServerId]);

  useEffect(() => {
    if (domainId !== 'plugins' || !selectedPluginId) return;
    const row = selectedPluginRowRef.current;
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'nearest' });
  }, [domainId, pluginsList, selectedPluginId]);

  if (domainId === 'connections') {
    const handleProbe = async (url: string) => {
      const probe = await probeGatewayEndpoint(url);
      setConnStatusMsg(
        probe.ok
          ? t('settings.connections.reachable', { latency: probe.latencyMs ?? 1 })
          : t('settings.connections.unreachable'),
      );
    };

    const handleSaveProfile = async () => {
      const id = (connId || connLabel || 'custom')
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-|-$/g, '');
      const res = await upsertGatewayProfile({
        id: id || 'custom',
        label: connLabel.trim() || connUrl.trim(),
        url: connUrl.trim(),
        kind: connKind,
      });
      setConnStatusMsg(
        res.ok ? t('providers.saved') : t('settings.connections.unreachable'),
      );
      if (res.ok) {
        setConnId('');
        setConnLabel('');
      }
    };

    return (
      <div data-testid="widget-connections-registry" className="space-y-3 pt-3 border-t border-[var(--zv-alias-border-subtle)] text-xs">
        <div className="rounded-2xl border border-zv-line/60 bg-zv-raised/35 p-4 space-y-3">
          <h4 className="text-[13px] font-medium text-zv-primary">{t('settings.connections.addTitle')}</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              data-testid="connections-input-id"
              value={connId}
              onChange={(e) => setConnId(e.target.value)}
              placeholder="work-node"
              className="px-3 py-1.5 rounded-xl border border-zv-line/70 bg-zv-sunken/70 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong outline-none transition-colors"
            />
            <input
              type="text"
              data-testid="connections-input-label"
              value={connLabel}
              onChange={(e) => setConnLabel(e.target.value)}
              placeholder={t('providers.customNamePlaceholder')}
              className="px-3 py-1.5 rounded-xl border border-zv-line/70 bg-zv-sunken/70 text-[12.5px] text-zv-primary placeholder:text-zv-muted focus:border-zv-line-strong outline-none transition-colors"
            />
            <input
              type="text"
              data-testid="connections-input-url"
              value={connUrl}
              onChange={(e) => setConnUrl(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-zv-line/70 bg-zv-sunken/70 text-[12.5px] text-zv-primary font-mono focus:border-zv-line-strong outline-none transition-colors"
            />
            <div className="flex items-center gap-2">
              <select
                data-testid="connections-input-kind"
                value={connKind}
                onChange={(e) => setConnKind(e.target.value as typeof connKind)}
                className="flex-1 px-3 py-1.5 rounded-xl border border-zv-line/70 bg-zv-sunken/70 text-[12.5px] text-zv-primary outline-none cursor-pointer"
              >
                <option value="local">local</option>
                <option value="remote">remote</option>
                <option value="cloud">cloud</option>
                <option value="ssh">ssh</option>
              </select>
              <button
                type="button"
                data-testid="connections-save-btn"
                onClick={() => void handleSaveProfile()}
                className="rounded-full px-4 py-1.5 text-[12px] font-medium bg-zv-primary text-zv-canvas hover:opacity-90 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                {t('action.save')}
              </button>
            </div>
          </div>
          {connStatusMsg && (
            <div data-testid="connections-probe-status" className="text-[12px] text-zv-muted">
              {connStatusMsg}
            </div>
          )}
          <div className="space-y-1.5 pt-1">
            {profiles.map((profile) => {
              const matchedEndpoint = endpoints.find((e) => e.id === `profile-${profile.id}`);
              const url = profile.url ?? matchedEndpoint?.url ?? gatewayStatus.url;
              return (
                <div
                  key={profile.id}
                  data-testid={`connections-row-${profile.id}`}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-zv-line/50 bg-zv-sunken/60"
                >
                  <div className="min-w-0 truncate flex items-center gap-2">
                    <span className="text-[12.5px] font-medium text-zv-primary">{profile.label}</span>
                    {url && <span className="font-mono text-[11px] text-zv-muted truncate">{url}</span>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {url && (
                      <button
                        type="button"
                        data-testid={`connections-probe-${profile.id}`}
                        onClick={() => void handleProbe(url)}
                        className="rounded-full border border-zv-line/70 bg-zv-surface/80 hover:bg-zv-hover px-2.5 py-0.5 text-[11px] text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                      >
                        {t('settings.connections.probe')}
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`connections-switch-${profile.id}`}
                      onClick={() => void switchActiveProfile(profile.id)}
                      className="rounded-full border border-zv-line/70 bg-zv-surface/80 hover:bg-zv-hover px-2.5 py-0.5 text-[11px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
                    >
                      {t('settings.connections.connect')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {/* Gateway ops are rendered once by the gateway domain to avoid duplicating Paired Devices / Updates */}
        {domainId !== 'connections' && <CockpitOpsSection domainId={domainId} />}
      </div>
    );
  }

  if (domainId === 'toolset') {
    const handleSaveEnv = async () => {
      if (!envName.trim() || !envValue) return;
      const ok = await saveEnvSecret(envName, envValue);
      if (ok) {
        setEnvName('');
        setEnvValue('');
        setEnvKeys(await listEnvSecrets());
      }
    };

    const handleRemoveEnv = async (fullKey: string) => {
      const ok = await removeEnvSecret(fullKey);
      if (ok) setEnvKeys(await listEnvSecrets());
    };

    return (
      <div data-testid="widget-toolset-actions" className="space-y-3 pt-3 border-t border-[var(--zv-alias-border-subtle)] text-xs">
        <McpCrudSection
          servers={mcpServers}
          selectedServerId={selectedMcpServerId}
          selectedRowRef={selectedMcpRowRef}
          resolved={mcpCatalogResolved}
          onRefresh={async () => {
            const cat = await fetchGatewayMcpCatalog();
            if (cat?.servers) setMcpServers(cat.servers);
            setMcpCatalogResolved(true);
          }}
        />

        <div className="space-y-2">
          <div className="font-medium">{t('providers.envVarLabel')}</div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              data-testid="envvar-name-input"
              value={envName}
              onChange={(e) => setEnvName(e.target.value)}
              placeholder={t('settings.env.namePlaceholder')}
              className="w-40 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] font-mono"
            />
            <input
              type="password"
              data-testid="envvar-value-input"
              value={envValue}
              onChange={(e) => setEnvValue(e.target.value)}
              placeholder={t('settings.env.valuePlaceholder')}
              className="flex-1 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] font-mono"
            />
            <button
              type="button"
              data-testid="envvar-save-btn"
              onClick={() => void handleSaveEnv()}
              className="px-2.5 py-1 rounded bg-[var(--zv-alias-accent-solid)] text-[var(--zv-alias-accent-contrast)] cursor-pointer"
            >
              {t('settings.env.saveVar')}
            </button>
          </div>
          {envKeys.map((k) => (
            <div key={k} className="flex items-center justify-between px-2 py-1 rounded bg-[var(--zv-alias-surface-sunken)]">
              <span className="font-mono text-[11px]">{k.replace(/^env:/, '')}</span>
              <button
                type="button"
                data-testid={`envvar-delete-${k}`}
                onClick={() => void handleRemoveEnv(k)}
                className="text-[11px] text-[var(--zv-alias-text-danger)] cursor-pointer"
              >
                {t('action.dismiss')}
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (domainId === 'pet') {
    return (
      <div data-testid="widget-pet-gallery" className="space-y-2.5 pt-3 border-t border-[var(--zv-alias-border-subtle)] text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {PET_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              data-testid={`pet-preset-${preset}`}
              onClick={() => companionPresetStore.set(preset)}
              className={`px-2.5 py-1 rounded border cursor-pointer ${
                companionPreset === preset
                  ? 'border-[var(--zv-alias-accent-solid)] bg-[var(--zv-alias-accent-soft)] font-medium'
                  : 'border-[var(--zv-alias-border-subtle)]'
              }`}
            >
              {preset}
            </button>
          ))}
          <button
            type="button"
            data-testid="pet-toggle-surface"
            onClick={() =>
              companionState === 'visible'
                ? hideFloatingSurface('companion', 'settings')
                : showFloatingSurface('companion')
            }
            className="ml-auto px-2.5 py-1 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer"
          >
            {companionState === 'visible' ? t('action.hide') : t('action.show')}
          </button>
        </div>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2">
            <span>{`${companionScale.toFixed(1)}×`}</span>
            <input
              type="range"
              min="0.6"
              max="1.6"
              step="0.1"
              value={companionScale}
              onChange={(e) => companionScaleStore.set(Number(e.target.value))}
            />
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={companionRoaming}
              onChange={(e) => companionRoamingStore.set(e.target.checked)}
            />
            <span>{t('companion.title')}</span>
          </label>
        </div>
      </div>
    );
  }

  if (domainId === 'plugins') {
    const handleProbeAndAdd = async () => {
      const target = pluginRepo.trim();
      if (!target) return;
      const probe = await probePluginRepository(target);
      if (!probe.ok) {
        setPluginStatusMsg(t('settings.plugins.probeFailed'));
        return;
      }
      await desktopMarketplaceOperations.addCustomItem?.({
        name: probe.identifier,
        description: t('settings.plugins.manifestVerified'),
        type: 'plugin',
      });
      setPluginRepo('');
      setPluginStatusMsg(t('settings.plugins.manifestVerified'));
      setPluginsList(await desktopMarketplaceOperations.listPlugins());
    };

    return (
      <div data-testid="widget-plugins-install" className="space-y-2.5 pt-3 border-t border-[var(--zv-alias-border-subtle)] text-xs">
        <div className="flex items-center gap-2">
          <input
            type="text"
            data-testid="plugins-repo-input"
            value={pluginRepo}
            onChange={(e) => setPluginRepo(e.target.value)}
            placeholder="owner/repo"
            className="flex-1 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] font-mono"
          />
          <button
            type="button"
            data-testid="plugins-install-btn"
            onClick={() => void handleProbeAndAdd()}
            className="px-2.5 py-1 rounded bg-[var(--zv-alias-accent-solid)] text-[var(--zv-alias-accent-contrast)] cursor-pointer"
          >
            {t('settings.plugins.probeInstall')}
          </button>
        </div>
        {pluginStatusMsg && (
          <div data-testid="plugins-install-status" className="text-[11px] text-[var(--zv-alias-text-muted)]">
            {pluginStatusMsg}
          </div>
        )}
        <div className="space-y-1">
          {pluginsList.map((item) => {
            const selected = item.id === selectedPluginId;
            return (
              <div
                key={item.id}
                ref={selected ? selectedPluginRowRef : undefined}
                tabIndex={selected ? -1 : undefined}
                aria-current={selected ? 'true' : undefined}
                data-selected={selected ? 'true' : undefined}
                data-testid={`plugin-row-${item.id}`}
                className={`flex items-center justify-between px-2 py-1 rounded border bg-[var(--zv-alias-surface-sunken)] ${
                  selected
                    ? 'border-[var(--zv-alias-accent-solid)] outline-1 outline-[var(--zv-alias-accent-solid)]'
                    : 'border-transparent'
                }`}
              >
                <span>{item.name}</span>
                <input
                  type="checkbox"
                  checked={item.installed}
                  onChange={() =>
                    void desktopMarketplaceOperations
                      .togglePluginInstall(item, !item.installed)
                      .then(() => desktopMarketplaceOperations.listPlugins())
                      .then((next) => setPluginsList(next))
                  }
                />
              </div>
            );
          })}
        </div>
        {selectedPluginId && pluginsResolved && !pluginsList.some((item) => item.id === selectedPluginId) && (
          <div role="status" data-testid="plugin-selection-unavailable" className="text-[11px] text-[var(--zv-alias-text-muted)]">
            {t('statusbar.state.unavailable')}: {selectedPluginId}
          </div>
        )}
      </div>
    );
  }

  if (domainId === 'computer-use') {
    const handleGrant = async () => {
      const updated = await requestComputerUseGrant();
      if (updated) {
        setCuStatus(updated);
        onComputerUseReadyChange?.(updated.ready);
      }
    };

    return (
      <div data-testid="widget-computer-use-host" className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--zv-alias-border-subtle)] text-xs">
        <span data-testid="computer-use-status-text" className="text-[var(--zv-alias-text-muted)]">
          {cuStatus?.ready
            ? `${t('settings.computerUse.ready')} (${cuStatus.platform})`
            : cuStatus
              ? `${t('settings.computerUse.permissionRequired')} (${cuStatus.platform})`
              : t('statusbar.state.unavailable')}
        </span>
        <button
          type="button"
          data-testid="computer-use-grant-btn"
          disabled={!cuStatus}
          onClick={() => void handleGrant()}
          className="px-2.5 py-1 rounded border border-[var(--zv-alias-border-subtle)] hover:bg-[var(--zv-alias-surface-hover)] disabled:opacity-50 cursor-pointer"
        >
          {t('settings.computerUse.grant')}
        </button>
      </div>
    );
  }

  if (domainId === 'terminal-backend') {
    const handleSelect = async (name: string) => {
      const updated = await selectHostTerminalBackend(name);
      if (updated) setTermReport(updated);
    };

    const handleSavePool = async () => {
      const updated = await savePoolLimits(poolLimits);
      if (updated) setPoolLimits(updated);
    };

    return (
      <div data-testid="widget-terminal-backends" className="space-y-3 pt-3 border-t border-[var(--zv-alias-border-subtle)] text-xs">
        {termReport && (
          <div className="space-y-1">
            {termReport.backends.map((backend) => (
              <div
                key={backend.name}
                data-testid={`terminal-backend-row-${backend.name}`}
                className="flex items-center justify-between px-2.5 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
              >
                <div className="min-w-0 truncate">
                  <span className="font-medium">{backend.label}</span>
                  {backend.executable && <span className="ml-2 font-mono text-[10px] opacity-75">{backend.executable}</span>}
                </div>
                <button
                  type="button"
                  disabled={backend.status !== 'ready'}
                  onClick={() => void handleSelect(backend.name)}
                  className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer disabled:opacity-40 ${
                    backend.active ? 'border-[var(--zv-alias-accent-solid)] font-medium' : 'border-[var(--zv-alias-border-subtle)]'
                  }`}
                >
                  {backend.active ? t('settings.terminal.activeShell') : t('settings.terminal.select')}
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-1.5">
          <div className="font-medium">{t('settings.terminal.poolTitle')}</div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              data-testid="pool-max-backends-input"
              min={1}
              max={32}
              value={poolLimits.maxBackends}
              onChange={(e) => setPoolLimits((p) => ({ ...p, maxBackends: Number(e.target.value) || 1 }))}
              className="w-20 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
            />
            <input
              type="number"
              data-testid="pool-idle-ms-input"
              min={10000}
              step={10000}
              value={poolLimits.idleMs}
              onChange={(e) => setPoolLimits((p) => ({ ...p, idleMs: Number(e.target.value) || 60000 }))}
              className="w-28 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
            />
            <button
              type="button"
              data-testid="pool-limits-save-btn"
              onClick={() => void handleSavePool()}
              className="px-2.5 py-1 rounded bg-[var(--zv-alias-accent-solid)] text-[var(--zv-alias-accent-contrast)] cursor-pointer"
            >
              {t('action.save')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (domainId === 'usage') {
    const handleApplyCaps = async () => {
      try {
        await updateGatewayCostCaps({
          maxToolCallsPerSession: Number(dailyCap) || 0,
          maxEstimatedCostUsdPerSession: Number(monthlyCap) || 0,
        });
        setCapsNotice(t('settings.usage.capsApplied'));
      } catch {
        setCapsNotice(t('settings.usage.capsFailed'));
      }
    };

    return (
      <div data-testid="widget-usage-caps" className="space-y-2 pt-3 border-t border-[var(--zv-alias-border-subtle)] text-xs">
        <div className="flex items-center gap-2">
          <input
            type="number"
            data-testid="usage-daily-cap-input"
            value={dailyCap}
            onChange={(e) => setDailyCap(e.target.value)}
            className="w-24 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
          />
          <input
            type="number"
            data-testid="usage-monthly-cap-input"
            value={monthlyCap}
            onChange={(e) => setMonthlyCap(e.target.value)}
            className="w-24 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
          />
          <button
            type="button"
            data-testid="usage-apply-caps-btn"
            onClick={() => void handleApplyCaps()}
            className="px-2.5 py-1 rounded bg-[var(--zv-alias-accent-solid)] text-[var(--zv-alias-accent-contrast)] cursor-pointer"
          >
            {t('settings.usage.applyCaps')}
          </button>
        </div>
        {capsNotice && <div className="text-[11px] text-[var(--zv-alias-text-muted)]">{capsNotice}</div>}
      </div>
    );
  }

  if (domainId === 'execution') {
    const handleApplyQuickEntry = async () => {
      if (quickEntryPendingRef.current) return;
      const quickEntryOperation = ++quickEntryOperationRef.current;
      const requestedShortcut = quickEntryShortcut;
      const previousShortcut = quickEntryStatus?.shortcut ?? quickEntryShortcut;
      quickEntryPendingRef.current = true;
      setQuickEntryPending(true);
      setQuickEntryError(false);
      try {
        const status = await updateQuickEntryHostConfig(true, requestedShortcut);
        if (quickEntryOperation !== quickEntryOperationRef.current) return;
        if (!status || status.errorCode || !status.enabled || !status.registered) {
          if (status) setQuickEntryStatus(status);
          setQuickEntryShortcut(status?.shortcut ?? previousShortcut);
          setQuickEntryError(true);
          return;
        }
        setQuickEntryStatus(status);
        setQuickEntryShortcut(status.shortcut);
      } catch {
        if (quickEntryOperation !== quickEntryOperationRef.current) return;
        setQuickEntryShortcut(previousShortcut);
        setQuickEntryError(true);
      } finally {
        if (quickEntryOperation === quickEntryOperationRef.current) {
          quickEntryPendingRef.current = false;
          setQuickEntryPending(false);
        }
      }
    };

    return (
      <div
        data-testid="widget-host-execution"
        className="space-y-4 pt-4 border-t border-zv-line/60"
      >
        {/* Card 1: System & Host Controls */}
        <section className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 border-b border-zv-line/60">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zv-line/70 bg-zv-canvas text-zv-primary">
                <IconAdjustmentsHorizontal size={17} stroke={1.6} />
              </div>
              <div className="min-w-0">
                <h3 className="m-0 text-[13.5px] font-semibold text-zv-primary">
                  {t('settings.host.systemTitle')}
                </h3>
                <p className="m-0 mt-0.5 text-xs text-zv-muted leading-relaxed">
                  {t('settings.host.systemDesc')}
                </p>
              </div>
            </div>
            {((updatesStatus?.channel && updatesStatus?.currentVersion) || uninstallSummary?.agentInstalled) && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {updatesStatus?.channel && updatesStatus?.currentVersion && (
                  <span className="inline-flex items-center rounded-full border border-zv-line bg-zv-canvas px-2.5 py-0.5 font-mono text-[11px] text-zv-secondary">
                    {t('settings.host.updatesChannel', { channel: updatesStatus.channel })} · {updatesStatus.currentVersion}
                  </span>
                )}
                {uninstallSummary?.agentInstalled && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-zv-line bg-zv-canvas px-2.5 py-0.5 text-[11px] text-zv-muted">
                    <IconShieldCheck size={12} stroke={1.7} />
                    <span>{t('settings.host.uninstallReady')}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="divide-y divide-zv-line/50">
            {screenshotStatus && (
              <label className="flex items-center justify-between gap-4 px-5 py-3.5 cursor-pointer hover:bg-zv-hover/40 transition-colors">
                <div className="flex items-start gap-3 min-w-0">
                  <IconCamera size={16} stroke={1.6} className="mt-0.5 shrink-0 text-zv-muted" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-zv-primary">
                      {t('settings.host.screenshots')}
                    </div>
                    <p className="m-0 mt-0.5 text-xs text-zv-muted">
                      {t('settings.host.screenshotsDesc')}
                    </p>
                  </div>
                </div>
                <span className="relative inline-flex shrink-0 items-center">
                  <input
                    type="checkbox"
                    data-testid="host-screenshots-toggle"
                    checked={screenshotStatus.enabled}
                    onChange={(e) =>
                      void setScreenshotHostEnabled(e.target.checked).then((s) => s && setScreenshotStatus(s))
                    }
                    className="peer sr-only"
                  />
                  <span className="h-5 w-9 rounded-full border border-zv-line bg-zv-sunken transition-colors peer-checked:border-transparent peer-checked:bg-zv-primary" />
                  <span className="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-zv-canvas shadow-xs transition-transform peer-checked:translate-x-4" />
                </span>
              </label>
            )}

            <div className="px-5 py-4 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-3 min-w-0">
                  <IconKeyboard size={16} stroke={1.6} className="mt-0.5 shrink-0 text-zv-muted" />
                  <div className="min-w-0">
                    <label
                      htmlFor="zv-host-quick-entry-shortcut"
                      className="block text-[13px] font-medium text-zv-primary"
                    >
                      {t('settings.host.quickEntryShortcut')}
                    </label>
                    <p className="m-0 mt-0.5 text-xs text-zv-muted">
                      {t('settings.host.quickEntryDesc')}
                    </p>
                  </div>
                </div>
                {quickEntryStatus?.shortcut && (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1 text-[11px] text-zv-muted">
                    <span>{t('settings.host.quickEntryActive')}:</span>
                    <kbd className="font-mono font-medium text-zv-primary">
                      {quickEntryStatus.shortcut}
                    </kbd>
                  </span>
                )}
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pl-7">
                <input
                  id="zv-host-quick-entry-shortcut"
                  type="text"
                  data-testid="host-quick-entry-shortcut"
                  value={quickEntryShortcut}
                  disabled={quickEntryPending}
                  onChange={(e) => {
                    quickEntryOperationRef.current += 1;
                    setQuickEntryShortcut(e.target.value);
                    setQuickEntryError(false);
                  }}
                  placeholder={t('settings.host.quickEntryShortcut')}
                  className="h-9 flex-1 rounded-xl border border-zv-line bg-zv-canvas px-3 font-mono text-xs text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent transition-colors disabled:opacity-60"
                />
                <button
                  type="button"
                  data-testid="host-quick-entry-apply"
                  disabled={quickEntryPending}
                  onClick={() => void handleApplyQuickEntry()}
                  className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-zv-primary px-4 text-xs font-semibold text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
                >
                  {t('action.save')}
                </button>
              </div>

              {quickEntryError && (
                <div
                  role="alert"
                  data-testid="host-quick-entry-error"
                  className="ml-7 rounded-xl border border-zv-danger/30 bg-zv-danger-soft px-3 py-2 text-xs text-zv-danger"
                >
                  {t('error.layer.generic.title')}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Card 2: Database & Runtime Backups */}
        <section
          data-testid="host-db-backups"
          className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 overflow-hidden"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 border-b border-zv-line/60">
            <div className="flex items-start gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zv-line/70 bg-zv-canvas text-zv-primary">
                <IconDatabase size={17} stroke={1.6} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="m-0 text-[13.5px] font-semibold text-zv-primary">
                    {t('settings.host.backup.title')}
                  </h3>
                  {!dbBackupsError && (
                    <span className="rounded-full bg-zv-sunken px-2 py-0.5 font-mono text-[10.5px] text-zv-muted">
                      {t('settings.host.backup.count', { count: dbBackups.length })}
                    </span>
                  )}
                </div>
                <p className="m-0 mt-0.5 text-xs text-zv-muted leading-relaxed">
                  {t('settings.host.backup.description')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="host-db-backup-refresh"
                disabled={dbBackupBusy}
                onClick={() => {
                  setDbBackupBusy(true);
                  void fetchGatewayDbBackups()
                    .then((outcome) => {
                      if (outcome.ok) {
                        setDbBackups(outcome.backups);
                        setDbBackupsError(null);
                      } else {
                        setDbBackups([]);
                        setDbBackupsError(outcome.error);
                      }
                    })
                    .finally(() => setDbBackupBusy(false));
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-zv-line bg-zv-canvas px-3 text-xs font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
              >
                <IconRefresh size={13} stroke={1.7} />
                <span>{t('settings.host.backup.refresh')}</span>
              </button>
              <button
                type="button"
                data-testid="host-db-backup-create"
                disabled={dbBackupBusy}
                onClick={() => {
                  setDbBackupBusy(true);
                  setDbBackupNotice(null);
                  void createGatewayDbBackup()
                    .then(async (res) => {
                      if (!res.ok) {
                        setDbBackupNotice(res.error);
                        return;
                      }
                      setDbBackupNotice(t('settings.host.backup.createdOk', { name: res.filename }));
                      const refreshed = await fetchGatewayDbBackups();
                      if (refreshed.ok) {
                        setDbBackups(refreshed.backups);
                        setDbBackupsError(null);
                      }
                    })
                    .finally(() => setDbBackupBusy(false));
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-semibold text-zv-canvas hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
              >
                <IconPlus size={13} stroke={2} />
                <span>{dbBackupBusy ? t('settings.host.backup.creating') : t('settings.host.backup.create')}</span>
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3">
            {dbBackupNotice && (
              <div
                data-testid="host-db-backup-status"
                className="rounded-xl border border-zv-line bg-zv-canvas px-3.5 py-2 text-xs text-zv-secondary"
              >
                {dbBackupNotice}
              </div>
            )}

            {dbBackupsError ? (
              <div
                data-testid="host-db-backup-error"
                className="rounded-xl border border-dashed border-zv-line bg-zv-canvas/60 px-4 py-5 text-center text-xs text-zv-muted"
              >
                {t('settings.host.backup.unavailable', { reason: dbBackupsError })}
              </div>
            ) : dbBackups.length === 0 ? (
              <div
                data-testid="host-db-backup-empty"
                className="rounded-xl border border-dashed border-zv-line bg-zv-canvas/60 px-4 py-5 text-center text-xs text-zv-muted"
              >
                {t('settings.host.backup.empty')}
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto scrollbar-thin">
                {dbBackups.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    data-testid={`host-db-backup-row-${item.id}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-zv-line/75 bg-zv-canvas px-3.5 py-2.5 transition-colors hover:border-zv-line"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <IconHistory size={15} stroke={1.6} className="shrink-0 text-zv-muted" />
                      <div className="min-w-0">
                        <div className="truncate font-mono text-xs font-medium text-zv-primary">
                          {item.filename}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zv-muted">
                          <span className="rounded bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px]">
                            {item.reason}
                          </span>
                          <span>
                            {item.size < 1024
                              ? `${item.size} B`
                              : `${(item.size / 1024).toFixed(1)} KB`}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`host-db-backup-restore-${item.id}`}
                      disabled={dbBackupBusy}
                      onClick={() => {
                        setDbBackupBusy(true);
                        setDbBackupNotice(null);
                        void restoreGatewayDbBackup(item.id)
                          .then((res) => {
                            setDbBackupNotice(
                              res.ok
                                ? t('settings.host.backup.restoredOk', {
                                    connections: res.connectionCount,
                                    combos: res.comboCount,
                                  })
                                : res.error,
                            );
                          })
                          .finally(() => setDbBackupBusy(false));
                      }}
                      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-zv-line bg-zv-surface px-3 text-xs font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <IconRestore size={13} stroke={1.7} />
                      <span>{t('settings.host.backup.restore')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Card 3: Labs & Experimental Capabilities */}
        <section
          data-testid="host-labs-card"
          className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 overflow-hidden"
        >
          <div className="flex items-start gap-3 px-5 py-4 border-b border-zv-line/60">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zv-line/70 bg-zv-canvas text-zv-accent">
              <IconFlask size={17} stroke={1.6} />
            </div>
            <div className="min-w-0">
              <h3 className="m-0 text-[13.5px] font-semibold text-zv-primary">
                {t('settings.labs.title')}
              </h3>
              <p className="m-0 mt-0.5 text-xs text-zv-muted leading-relaxed">
                {t('settings.labs.description')}
              </p>
            </div>
          </div>

          <div className="divide-y divide-zv-line/50">
            {(
              [
                {
                  id: 'prism-widgets',
                  settingKey: 'labs.prism_widgets',
                  checked: labPrismWidgets,
                  setter: setLabPrismWidgets,
                  title: t('settings.labs.prismWidgets'),
                  desc: t('settings.labs.prismWidgetsDesc'),
                },
                {
                  id: 'moa-routing',
                  settingKey: 'labs.moa_routing',
                  checked: labMoaRouting,
                  setter: setLabMoaRouting,
                  title: t('settings.labs.moaRouting'),
                  desc: t('settings.labs.moaRoutingDesc'),
                },
                {
                  id: 'ambient-context',
                  settingKey: 'labs.ambient_context',
                  checked: labAmbientContext,
                  setter: setLabAmbientContext,
                  title: t('settings.labs.ambientContext'),
                  desc: t('settings.labs.ambientContextDesc'),
                },
              ] as const
            ).map((flag) => (
              <label
                key={flag.id}
                className="flex items-center justify-between gap-4 px-5 py-3.5 cursor-pointer hover:bg-zv-hover/40 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-zv-primary">{flag.title}</div>
                  <p className="m-0 mt-0.5 text-xs text-zv-muted">{flag.desc}</p>
                </div>
                <span className="relative inline-flex shrink-0 items-center">
                  <input
                    type="checkbox"
                    data-testid={`labs-toggle-${flag.id}`}
                    checked={flag.checked}
                    onChange={(e) => {
                      const nextVal = e.target.checked;
                      flag.setter(nextVal);
                      writeScopedSetting(flag.settingKey, nextVal, { scope: 'global' });
                    }}
                    className="peer sr-only"
                  />
                  <span className="h-5 w-9 rounded-full border border-zv-line bg-zv-sunken transition-colors peer-checked:border-transparent peer-checked:bg-zv-primary" />
                  <span className="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-zv-canvas shadow-xs transition-transform peer-checked:translate-x-4" />
                </span>
              </label>
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (domainId === 'memory') {
    const handleTriggerDreams = async () => {
      setDreamsBusy(true);
      try {
        await fetchGatewayHttpJson('/api/web/learning-dreams/action', {
          method: 'POST',
          body: JSON.stringify({ action: 'consolidate' }),
        });
        const refreshed = await fetchGatewayHttpJson<{ readonly dreams?: readonly { readonly id?: string; readonly title?: string; readonly summary?: string; readonly status?: string; readonly createdAt?: string }[]; readonly items?: readonly { readonly id?: string; readonly title?: string; readonly summary?: string; readonly status?: string; readonly createdAt?: string }[] }>(
          '/api/web/learning-dreams',
        );
        if (refreshed.ok) {
          const rawList = refreshed.data?.dreams ?? refreshed.data?.items ?? [];
          setDreamsItems(
            Array.isArray(rawList)
              ? rawList.map((entry, idx) => ({
                  id: String(entry.id ?? `dream-${idx}`),
                  title: String(entry.title ?? entry.summary ?? `Cycle #${idx + 1}`),
                  status: entry.status,
                  createdAt: entry.createdAt,
                }))
              : [],
          );
          setDreamsError(null);
        } else {
          setDreamsError(refreshed.error ?? 'offline');
        }
      } finally {
        setDreamsBusy(false);
      }
    };

    return (
      <div className="mt-4 space-y-4">
        <section
          data-testid="memory-dreams-panel"
          className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 overflow-hidden"
        >
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 border-b border-zv-line/60">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zv-line/70 bg-zv-canvas text-zv-accent">
              <IconMoonStars size={17} stroke={1.6} />
            </div>
            <div className="min-w-0">
              <h3 className="m-0 text-[13.5px] font-semibold text-zv-primary">
                {t('settings.memory.dreamsTitle')}
              </h3>
              <p className="m-0 mt-0.5 text-xs text-zv-muted leading-relaxed">
                {t('settings.memory.dreamsDesc')}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="memory-dreams-run-btn"
            disabled={dreamsBusy}
            onClick={() => void handleTriggerDreams()}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-zv-primary px-3.5 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            <IconRefresh size={13} className={dreamsBusy ? 'animate-spin' : ''} />
            <span>{dreamsBusy ? t('settings.memory.dreamsRunning') : t('settings.memory.dreamsRun')}</span>
          </button>
        </div>

        <div className="p-4">
          {dreamsError ? (
            <div className="rounded-xl border border-dashed border-zv-line bg-zv-canvas/60 px-4 py-4 text-center text-xs text-zv-muted">
              {t('settings.memory.dreamsUnavailable', { reason: dreamsError })}
            </div>
          ) : dreamsItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zv-line bg-zv-canvas/60 px-4 py-4 text-center text-xs text-zv-muted">
              {t('settings.memory.dreamsEmpty')}
            </div>
          ) : (
            <div className="space-y-2">
              {dreamsItems.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  data-testid={`memory-dream-row-${item.id}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/75 bg-zv-canvas px-3.5 py-2.5 text-xs"
                >
                  <span className="truncate font-medium text-zv-primary">{item.title}</span>
                  {item.status && (
                    <span className="rounded-full bg-zv-sunken px-2 py-0.5 font-mono text-[10px] text-zv-muted shrink-0">
                      {item.status}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <StarmapPanel
        embedded
        onOpenConstellation={() => {
          artifactsFilterStore.set('graph');
          openSurface('artifacts');
        }}
      />
      </div>
    );
  }

  if (domainId === 'chat' || domainId === 'gateway') {
    return <CockpitOpsSection domainId={domainId} />;
  }

  return null;
};
