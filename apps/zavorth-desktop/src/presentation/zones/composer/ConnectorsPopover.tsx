import React, { useEffect, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import type { McpServerSummary } from '@zavorth/gateway-client-core';
import { IconPlug, IconSettings, IconPlus } from '@tabler/icons-react';
import { ZAVORTH_BUILTIN_PLUGINS } from '../../../core/marketplace/ZavorthBuiltinCatalog';
import {
  fetchGatewayMcpCatalog,
  runGatewayMcpOAuthFlow,
  toggleGatewayMcpServer,
} from '../../../core/settings/DomainRuntimeConsumers';
import { openSettings } from '../../../core/settings/SettingsBus';

export interface ConnectorItem {
  readonly id: string;
  readonly name: string;
  readonly status: 'connected' | 'needs-auth' | 'connecting' | 'failed' | 'disabled';
  readonly toolsCount?: number;
  readonly detail?: string;
  readonly enabledInSession: boolean;
}

export interface ConnectorsPopoverProps {
  readonly onClose: () => void;
  readonly onOpenSettings?: () => void;
}

function buildCatalogConnectors(): readonly ConnectorItem[] {
  return ZAVORTH_BUILTIN_PLUGINS.slice(0, 8).map((plugin) => ({
    id: plugin.id,
    name: plugin.name,
    status: plugin.installed ? 'connected' : 'disabled',
    toolsCount: plugin.capabilities ? plugin.capabilities.length * 2 : 6,
    detail: plugin.description,
    enabledInSession: Boolean(plugin.installed),
  }));
}

function toConnectorItem(server: McpServerSummary): ConnectorItem {
  const enabled = server.enabled !== false;
  const needsAuth = Boolean(server.oauthConfigured && !server.oauthAuthorized);
  let status: ConnectorItem['status'] = 'failed';
  if (!enabled) {
    status = 'disabled';
  } else if (needsAuth) {
    status = 'needs-auth';
  } else if (server.status === 'connected') {
    status = 'connected';
  } else if (server.status === 'connecting') {
    status = 'connecting';
  }
  return {
    id: server.id,
    name: server.name,
    status,
    toolsCount: server.tools.length,
    detail: server.lastError ?? undefined,
    enabledInSession: enabled,
  };
}

function mergeConnectorSources(servers: readonly McpServerSummary[]): {
  readonly connectors: readonly ConnectorItem[];
  readonly gatewayIds: ReadonlySet<string>;
} {
  const gatewayConnectors = servers.map(toConnectorItem);
  const gatewayIds = new Set(gatewayConnectors.map((connector) => connector.id));
  return {
    connectors: [
      ...buildCatalogConnectors().filter((connector) => !gatewayIds.has(connector.id)),
      ...gatewayConnectors,
    ],
    gatewayIds,
  };
}

export const ConnectorsPopover: React.FC<ConnectorsPopoverProps> = ({ onClose, onOpenSettings }) => {
  const t = useTranslator();
  const [connectors, setConnectors] = useState<readonly ConnectorItem[]>(() => buildCatalogConnectors());
  const [gatewayConnectorIds, setGatewayConnectorIds] = useState<ReadonlySet<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchGatewayMcpCatalog()
      .then((catalog) => {
        if (!active) return;
        const merged = mergeConnectorSources(catalog?.servers ?? []);
        setConnectors(merged.connectors);
        setGatewayConnectorIds(merged.gatewayIds);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleConnector = async (connector: ConnectorItem) => {
    if (busyId === connector.id) return;
    const nextEnabled = !connector.enabledInSession;
    setConnectors((prev) =>
      prev.map((c) => (c.id === connector.id ? { ...c, enabledInSession: nextEnabled } : c)),
    );
    if (!gatewayConnectorIds.has(connector.id)) return;

    setBusyId(connector.id);
    const ok = await toggleGatewayMcpServer(connector.id, nextEnabled);
    if (!ok) {
      setConnectors((prev) =>
        prev.map((c) =>
          c.id === connector.id ? { ...c, enabledInSession: connector.enabledInSession } : c,
        ),
      );
    }
    setBusyId(null);
  };

  const handleOAuthConnect = async (connectorId: string) => {
    setBusyId(connectorId);
    const result = await runGatewayMcpOAuthFlow(connectorId);
    if (result.ok) {
      const catalog = await fetchGatewayMcpCatalog();
      const merged = mergeConnectorSources(catalog?.servers ?? []);
      setConnectors(merged.connectors);
      setGatewayConnectorIds(merged.gatewayIds);
    }
    setBusyId(null);
  };

  const getStatusPresentation = (c: ConnectorItem) => {
    if (!c.enabledInSession) {
      return {
        dotClass: 'bg-zv-overlay',
        text: t('common.disabled'),
      };
    }
    if (c.status === 'connected') {
      return {
        dotClass: 'bg-zv-success-solid shadow-[0_0_6px_var(--zv-alias-glow-success-strong)]',
        text: `${t('statusbar.state.connected')} · ${t('common.tools', { count: c.toolsCount ?? 0 })}`,
      };
    }
    if (c.status === 'needs-auth') {
      return {
        dotClass: 'bg-zv-warning-solid shadow-[0_0_6px_var(--zv-alias-glow-warning)]',
        text: c.detail ?? t('error.auth.oauth.title'),
      };
    }
    if (c.status === 'connecting') {
      return {
        dotClass: 'bg-zv-accent-solid',
        text: t('status.loading'),
      };
    }
    return {
      dotClass: 'bg-zv-danger-solid',
      text: c.detail ?? t('statusbar.state.unavailable'),
    };
  };

  const openToolsetSettings = () => {
    onClose();
    if (onOpenSettings) {
      onOpenSettings();
    } else {
      openSettings('toolset');
    }
  };

  const activeCount = connectors.filter((c) => c.enabledInSession).length;

  return (
    <div
      role="dialog"
      aria-label={t('composer.connectors.title')}
      className="absolute bottom-full left-0 mb-2 w-[310px] bg-zv-canvas border border-zv-line rounded-xl shadow-zv-xl p-1.5 z-50 flex flex-col gap-1 text-[12px] select-none animate-in fade-in zoom-in-95 duration-100"
    >
      <div className="flex items-center justify-between px-2.5 pt-1.5 pb-1 border-b border-zv-line">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zv-muted uppercase tracking-wider">
          <IconPlug size={12} className="text-zv-secondary" />
          <span>{t('composer.commandMenu.connectors')}</span>
        </div>
        <span className="text-[10px] text-zv-muted font-mono">
          {activeCount}/{connectors.length} {t('common.active')}
        </span>
      </div>

      <div className="flex flex-col gap-0.5 pt-1 max-h-[260px] overflow-y-auto custom-scrollbar">
        {loading && (
          <div className="px-2.5 py-2 text-[11px] text-zv-muted">{t('status.loading')}</div>
        )}
        {!loading && connectors.length === 0 && (
          <div className="px-2.5 py-2 text-[11px] text-zv-muted">{t('common.empty')}</div>
        )}
        {connectors.map((c) => {
          const status = getStatusPresentation(c);

          return (
            <div
              key={c.id}
              data-testid={`connector-row-${c.id}`}
              className="flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-zv-hover transition-colors"
            >
              <div className="flex flex-col min-w-0 pr-2">
                <span className="font-medium text-[12.5px] text-zv-primary tracking-tight truncate">
                  {c.name}
                </span>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dotClass}`} />
                  <span className="text-[10.5px] text-zv-muted truncate font-normal">
                    {status.text}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {c.status === 'needs-auth' && (
                  <button
                    type="button"
                    disabled={busyId === c.id}
                    onClick={() => void handleOAuthConnect(c.id)}
                    className="px-1.5 py-0.5 rounded border border-zv-line text-[10px] text-zv-primary hover:bg-zv-raised cursor-pointer"
                  >
                    OAuth
                  </button>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={c.enabledInSession}
                  disabled={busyId === c.id}
                  onClick={() => void toggleConnector(c)}
                  className={`w-8 h-4.5 rounded-full transition-colors duration-150 relative cursor-pointer shrink-0 border ${
                    c.enabledInSession
                      ? 'bg-zv-accent-solid border-zv-line-accent'
                      : 'bg-zv-raised border-zv-line-strong'
                  }`}
                  title={c.name}
                >
                  <div
                    className={`w-3.5 h-3.5 rounded-full bg-zv-inverse-surface shadow-zv-sm transition-transform duration-150 absolute top-[1px] ${
                      c.enabledInSession ? 'translate-x-[15px]' : 'translate-x-[1px]'
                    }`}
                  />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t border-zv-line pt-1.5 px-2 pb-0.5 mt-0.5 flex items-center justify-between text-[11px] text-zv-muted">
        <button
          type="button"
          onClick={openToolsetSettings}
          className="flex items-center gap-1 text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
        >
          <IconSettings size={11} />
          <span>{t('composer.connectors.manage')}</span>
        </button>

        <button
          type="button"
          onClick={openToolsetSettings}
          className="flex items-center gap-0.5 text-zv-accent hover:text-zv-accent transition-colors cursor-pointer font-medium"
        >
          <IconPlus size={11} />
          <span>{t('composer.connectors.addMcp')}</span>
        </button>
      </div>
    </div>
  );
};
