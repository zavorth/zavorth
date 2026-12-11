import React, { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { IconAlertTriangle } from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { saveRealMcpServer, type McpTransportType } from '@/core/marketplace/EcosystemIntakeClient';
import {
  $mcpInstallState,
  clearMcpInstallState,
  MCP_DEEPLINK_NAME_RE,
  type McpInstallRequest,
} from '@/core/marketplace/mcpDeepLink';
import { fetchGatewayMcpCatalog } from '@/core/settings/DomainRuntimeConsumers';
import { openSettings, settingsMcpServerSelectionStore } from '@/core/settings/SettingsBus';

function readEnvRecord(config: Record<string, unknown>): Record<string, string> {
  const env: Record<string, string> = {};
  if (config.env && typeof config.env === 'object' && !Array.isArray(config.env)) {
    for (const [k, v] of Object.entries(config.env as Record<string, unknown>)) {
      if (typeof v === 'string' && k.trim()) env[k.trim()] = v;
    }
  }
  return env;
}

/** Exactly what will be persisted, with secret values shown as vault templates. */
function effectiveConfig(request: McpInstallRequest): Record<string, unknown> {
  const transport: McpTransportType = request.transport === 'http' ? 'streamable-http' : 'stdio';
  const effective: Record<string, unknown> = { transport };
  if (typeof request.config.command === 'string') effective.command = request.config.command;
  if (Array.isArray(request.config.args)) {
    effective.args = request.config.args.filter((a): a is string => typeof a === 'string');
  }
  if (typeof request.config.url === 'string') effective.url = request.config.url;
  const env = readEnvRecord(request.config);
  const envKeys = Object.keys(env);
  if (envKeys.length > 0) {
    const display: Record<string, string> = {};
    for (const [k, v] of Object.entries(env)) {
      display[k] = v.startsWith('${env:') || v.startsWith('${credential:') ? v : `\${env:${k}}`;
    }
    effective.env = display;
  }
  return effective;
}

async function loadExistingNames(): Promise<string[]> {
  try {
    const catalog = await fetchGatewayMcpCatalog();
    if (!catalog) return [];
    return catalog.servers.map((s) => s.name || s.id).filter(Boolean);
  } catch {
    return [];
  }
}

export const McpInstallDeepLinkDialog: React.FC = () => {
  const t = useTranslator();
  const state = useStore($mcpInstallState);
  const [name, setName] = useState('');
  const [existingNames, setExistingNames] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const request = state?.kind === 'request' ? state.request : null;

  useEffect(() => {
    if (!request) return;
    setName(request.name);
    setExistingNames(null);
    setSaving(false);
    setError(null);
    let cancelled = false;
    void loadExistingNames().then((names) => {
      if (!cancelled) setExistingNames(names);
    });
    return () => {
      cancelled = true;
    };
  }, [request]);

  if (!state) return null;

  if (state.kind === 'error') {
    return (
      <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4" data-testid="mcp-install-error-dialog">
        <div className="w-full max-w-md rounded-2xl border border-zv-line bg-zv-surface p-5 text-zv-primary shadow-zv-xl">
          <div className="text-sm font-semibold">{t('settings.mcp.deepLinkErrorTitle')}</div>
          <p className="mt-2 text-xs leading-relaxed text-zv-muted">{t(state.errorKey)}</p>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={clearMcpInstallState}
              className="rounded-lg border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium hover:bg-zv-hover"
            >
              {t('action.close')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!request) return null;

  const trimmedName = name.trim();
  const nameValid = MCP_DEEPLINK_NAME_RE.test(trimmedName);
  const nameConflict = existingNames?.includes(trimmedName) ?? false;
  const checkingConflicts = existingNames === null;
  const transport: McpTransportType = request.transport === 'http' ? 'streamable-http' : 'stdio';

  const confirm = async () => {
    if (saving || !nameValid || nameConflict || checkingConflicts) return;
    setSaving(true);
    setError(null);
    try {
      // Re-check conflicts against the freshest catalog before saving.
      const freshNames = await loadExistingNames();
      setExistingNames(freshNames);
      if (freshNames.includes(trimmedName)) {
        setError(t('settings.mcp.deepLinkNameConflict', { name: trimmedName }));
        return;
      }
      const args = Array.isArray(request.config.args)
        ? request.config.args.filter((a): a is string => typeof a === 'string')
        : undefined;
      const result = await saveRealMcpServer({
        id: trimmedName,
        transport,
        ...(typeof request.config.command === 'string' ? { command: request.config.command } : {}),
        ...(args && args.length > 0 ? { args } : {}),
        ...(typeof request.config.url === 'string' ? { url: request.config.url } : {}),
        env: readEnvRecord(request.config),
        confirmRisk: request.transport === 'stdio',
      });
      if (!result.ok) {
        setError(result.error || t('settings.mcp.deepLinkErrorConfig'));
        return;
      }
      clearMcpInstallState();
      settingsMcpServerSelectionStore.set(trimmedName);
      openSettings('toolset');
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.mcp.deepLinkErrorConfig'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4" data-testid="mcp-install-deeplink-dialog">
      <div className="w-full max-w-lg rounded-2xl border border-zv-line bg-zv-surface p-5 text-zv-primary shadow-zv-xl">
        <div className="text-sm font-semibold">{t('settings.mcp.deepLinkTitle')}</div>
        <p className="mt-1.5 text-xs leading-relaxed text-zv-muted">{t('settings.mcp.deepLinkDescription')}</p>

        <div className="mt-4 space-y-3">
          {request.transport === 'stdio' && (
            <div className="flex items-start gap-2 rounded-md border border-zv-danger bg-zv-surface px-3 py-2 text-xs text-zv-danger">
              <IconAlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{t('settings.mcp.deepLinkStdioWarning')}</span>
            </div>
          )}

          <label className="block space-y-1 text-xs text-zv-muted">
            <span>{t('settings.mcp.deepLinkNameLabel')}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-zv-line bg-zv-canvas px-2.5 py-1.5 text-xs text-zv-primary"
            />
          </label>

          {!nameValid && <p className="text-xs text-zv-danger">{t('settings.mcp.deepLinkNameInvalid')}</p>}
          {nameValid && nameConflict && (
            <p className="text-xs text-zv-danger">{t('settings.mcp.deepLinkNameConflict', { name: trimmedName })}</p>
          )}

          <div className="space-y-1">
            <div className="text-xs text-zv-muted">{t('settings.mcp.deepLinkServerJson')}</div>
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-zv-line bg-zv-canvas p-2.5 font-mono text-[11px] leading-relaxed text-zv-primary">
              {JSON.stringify(effectiveConfig(request), null, 2)}
            </pre>
          </div>

          {error && <p className="text-xs text-zv-danger" role="alert">{error}</p>}
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={clearMcpInstallState}
            className="rounded-lg border border-zv-line bg-zv-canvas px-3 py-1.5 text-xs font-medium text-zv-muted hover:bg-zv-hover disabled:opacity-50"
          >
            {t('action.cancel')}
          </button>
          <button
            type="button"
            disabled={saving || !nameValid || nameConflict || checkingConflicts}
            onClick={() => void confirm()}
            style={request.transport === 'stdio' ? { backgroundColor: '#dc2626', color: '#fff' } : undefined}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
              request.transport === 'stdio' ? 'hover:opacity-90' : 'bg-zv-accent-solid text-zv-accent-contrast hover:opacity-90'
            }`}
          >
            {saving ? t('settings.mcp.deepLinkSaving') : t('settings.mcp.deepLinkConfirm')}
          </button>
        </div>
      </div>
    </div>
  );
};
