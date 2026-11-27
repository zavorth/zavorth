import React, { useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import type { McpServerSummary } from '@zavorth/gateway-client-core';
import {
  addGatewayMcpServer,
  removeGatewayMcpServer,
  runGatewayMcpOAuthFlow,
  testGatewayMcpServer,
  toggleGatewayMcpServer,
} from '@/core/settings/DomainRuntimeConsumers';

interface McpCrudSectionProps {
  readonly servers: readonly McpServerSummary[];
  readonly selectedServerId: string | null;
  readonly selectedRowRef: React.RefObject<HTMLDivElement | null>;
  readonly resolved: boolean;
  readonly onRefresh: () => Promise<void>;
}

export const McpCrudSection: React.FC<McpCrudSectionProps> = ({
  servers,
  selectedServerId,
  selectedRowRef,
  resolved,
  onRefresh,
}) => {
  const t = useTranslator();
  const [tested, setTested] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [serverName, setServerName] = useState('');
  const [transport, setTransport] = useState<'stdio' | 'streamable-http' | 'sse'>('stdio');
  const [commandOrUrl, setCommandOrUrl] = useState('');
  const [argsText, setArgsText] = useState('');

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = serverName.trim();
    const target = commandOrUrl.trim();
    if (!trimmedName || !target) return;
    setBusyId('__add__');
    setStatusError(null);
    const args = argsText.trim() ? argsText.trim().split(/\s+/) : [];
    const ok = await addGatewayMcpServer(
      transport === 'stdio'
        ? { id: trimmedName, name: trimmedName, transport, command: target, args }
        : { id: trimmedName, name: trimmedName, transport, url: target },
    );
    if (ok) {
      setServerName('');
      setCommandOrUrl('');
      setArgsText('');
      setShowAddForm(false);
      await onRefresh();
    } else {
      setStatusError(t('common.error'));
    }
    setBusyId(null);
  };

  const handleToggle = async (srv: McpServerSummary) => {
    setBusyId(srv.id);
    setStatusError(null);
    const nextEnabled = srv.enabled === false;
    const ok = await toggleGatewayMcpServer(srv.id, nextEnabled);
    if (ok) {
      await onRefresh();
    } else {
      setStatusError(t('common.error'));
    }
    setBusyId(null);
  };

  const handleRemove = async (serverId: string) => {
    setBusyId(serverId);
    setStatusError(null);
    const ok = await removeGatewayMcpServer(serverId);
    if (ok) {
      await onRefresh();
    } else {
      setStatusError(t('common.error'));
    }
    setBusyId(null);
  };

  const handleOAuth = async (serverId: string) => {
    setBusyId(serverId);
    setStatusError(null);
    const res = await runGatewayMcpOAuthFlow(serverId);
    if (res.ok) {
      await onRefresh();
    } else {
      setStatusError(res.error || t('common.error'));
    }
    setBusyId(null);
  };

  return (
    <div className="space-y-2" data-testid="toolset-mcp-crud">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-[var(--zv-alias-text-secondary)]">
          {t('marketplace.section.infrastructure')}
        </span>
        <button
          type="button"
          data-testid="toolset-mcp-add-toggle"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer text-[11px]"
        >
          {showAddForm ? t('action.cancel') : t('composer.connectors.addMcp')}
        </button>
      </div>

      {statusError && (
        <div role="alert" className="text-[11px] text-[var(--zv-alias-text-danger)]">
          {statusError}
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={(e) => void handleAddServer(e)}
          data-testid="toolset-mcp-add-form"
          className="space-y-2 p-2.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              data-testid="toolset-mcp-name-input"
              value={serverName}
              onChange={(e) => setServerName(e.target.value)}
              placeholder="server-id"
              className="flex-1 px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] font-mono text-[11px]"
            />
            <select
              data-testid="toolset-mcp-transport-select"
              value={transport}
              onChange={(e) => setTransport(e.target.value as 'stdio' | 'streamable-http' | 'sse')}
              className="px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] text-[11px]"
            >
              <option value="stdio">stdio</option>
              <option value="streamable-http">http</option>
              <option value="sse">sse</option>
            </select>
          </div>
          <input
            type="text"
            data-testid="toolset-mcp-target-input"
            value={commandOrUrl}
            onChange={(e) => setCommandOrUrl(e.target.value)}
            placeholder={transport === 'stdio' ? 'npx' : 'https://mcp.example.com/sse'}
            className="w-full px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] font-mono text-[11px]"
          />
          {transport === 'stdio' && (
            <input
              type="text"
              data-testid="toolset-mcp-args-input"
              value={argsText}
              onChange={(e) => setArgsText(e.target.value)}
              placeholder="-y @modelcontextprotocol/server-filesystem ."
              className="w-full px-2 py-1 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] font-mono text-[11px]"
            />
          )}
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              data-testid="toolset-mcp-add-submit"
              disabled={busyId === '__add__'}
              className="px-2.5 py-1 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer text-[11px]"
            >
              {t('action.save')}
            </button>
          </div>
        </form>
      )}

      {servers.length > 0 && (
        <div className="space-y-1">
          {servers.map((srv) => {
            const selected = srv.id === selectedServerId;
            const enabled = srv.enabled !== false;
            return (
              <div
                key={srv.id}
                ref={selected ? selectedRowRef : undefined}
                tabIndex={selected ? -1 : undefined}
                aria-current={selected ? 'true' : undefined}
                data-selected={selected ? 'true' : undefined}
                data-testid={`toolset-mcp-${srv.id}`}
                className={`flex items-center justify-between gap-2 px-2.5 py-1 rounded border bg-[var(--zv-alias-surface-sunken)] ${
                  selected
                    ? 'border-[var(--zv-alias-accent-solid)] outline-1 outline-[var(--zv-alias-accent-solid)]'
                    : 'border-[var(--zv-alias-border-subtle)]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono truncate">{srv.name || srv.id}</span>
                  <span className="text-[10px] text-[var(--zv-alias-text-muted)] font-mono">
                    {srv.rawTransport ?? srv.transport}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {srv.oauthConfigured && (
                    <button
                      type="button"
                      disabled={busyId === srv.id}
                      data-testid={`toolset-mcp-oauth-${srv.id}`}
                      onClick={() => void handleOAuth(srv.id)}
                      className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer text-[11px]"
                    >
                      {srv.oauthAuthorized ? t('providers.configured') : 'OAuth'}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === srv.id}
                    data-testid={`toolset-mcp-toggle-${srv.id}`}
                    onClick={() => void handleToggle(srv)}
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer text-[11px]"
                  >
                    {enabled ? t('common.enabled') : t('common.disabled')}
                  </button>
                  <button
                    type="button"
                    data-testid={`toolset-mcp-probe-${srv.id}`}
                    onClick={() =>
                      void testGatewayMcpServer(srv.id).then((ok) =>
                        setTested((prev) => ({ ...prev, [srv.id]: ok })),
                      )
                    }
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer text-[11px]"
                  >
                    {tested[srv.id] ? t('providers.configured') : t('settings.connections.probe')}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === srv.id}
                    data-testid={`toolset-mcp-remove-${srv.id}`}
                    onClick={() => void handleRemove(srv.id)}
                    className="px-1.5 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer text-[11px]"
                    aria-label={t('action.close')}
                  >
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M2 2L8 8M8 2L2 8" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedServerId && resolved && !servers.some((srv) => srv.id === selectedServerId) && (
        <div role="status" data-testid="toolset-mcp-selection-unavailable" className="text-[11px] text-[var(--zv-alias-text-muted)]">
          {t('statusbar.state.unavailable')}: {selectedServerId}
        </div>
      )}
    </div>
  );
};
