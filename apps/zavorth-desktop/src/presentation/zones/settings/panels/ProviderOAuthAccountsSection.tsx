import React, { useCallback, useEffect, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import type { GatewayOAuthProviderSummary } from '@zavorth/gateway-client-core';
import { refreshProvidersFromRuntime } from '@/core/providers/ProvidersBus';
import {
  disconnectGatewayOAuthProvider,
  fetchGatewayOAuthProviders,
  runGatewayProviderOAuthLogin,
} from '@/core/settings/DomainRuntimeConsumers';

export const ProviderOAuthAccountsSection: React.FC = () => {
  const t = useTranslator();
  const [providers, setProviders] = useState<readonly GatewayOAuthProviderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [devicePrompt, setDevicePrompt] = useState<{
    readonly providerId: string;
    readonly userCode: string;
    readonly verificationUri: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchGatewayOAuthProviders();
      setProviders(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('common.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleConnect = async (providerId: string) => {
    setBusyId(providerId);
    setErrorMsg(null);
    setDevicePrompt(null);
    const result = await runGatewayProviderOAuthLogin(providerId, (info) => {
      setDevicePrompt({ providerId, ...info });
    });
    setDevicePrompt(null);
    if (!result.ok) {
      setErrorMsg(result.error || t('common.error'));
    }
    await load();
    void refreshProvidersFromRuntime();
    setBusyId(null);
  };

  const handleDisconnect = async (providerId: string) => {
    setBusyId(providerId);
    setErrorMsg(null);
    const ok = await disconnectGatewayOAuthProvider(providerId);
    if (!ok) {
      setErrorMsg(t('common.error'));
    }
    await load();
    void refreshProvidersFromRuntime();
    setBusyId(null);
  };

  return (
    <div
      data-testid="providers-oauth-accounts-section"
      className="rounded-xl border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-canvas)] p-3.5 space-y-2.5 text-xs"
    >
      <div className="flex items-center justify-between">
        <span className="font-semibold text-[var(--zv-alias-text-primary)]">
          {t('providers.pview.accounts')}
        </span>
        <button
          type="button"
          onClick={() => void load()}
          className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer text-[11px]"
        >
          {t('action.reload')}
        </button>
      </div>

      {errorMsg && (
        <div role="alert" data-testid="oauth-account-error" className="text-[11px] text-[var(--zv-alias-text-danger)]">
          {errorMsg}
        </div>
      )}

      {devicePrompt && (
        <div
          role="status"
          data-testid="oauth-device-prompt"
          className="p-2.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)] font-mono text-[11px]"
        >
          {devicePrompt.providerId}: {devicePrompt.userCode} ({devicePrompt.verificationUri})
        </div>
      )}

      {loading && (
        <div className="text-[11px] text-[var(--zv-alias-text-muted)]">{t('status.loading')}</div>
      )}

      {!loading && providers.length === 0 && (
        <div className="text-[11px] text-[var(--zv-alias-text-muted)]">{t('statusbar.state.unavailable')}</div>
      )}

      {!loading && providers.length > 0 && (
        <div className="space-y-1.5">
          {providers.map((prov) => (
            <div
              key={prov.id}
              data-testid={`oauth-provider-${prov.id}`}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-[var(--zv-alias-border-subtle)] bg-[var(--zv-alias-surface-sunken)]"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-medium text-[var(--zv-alias-text-primary)] truncate">
                  {prov.id}
                </span>
                <span className="text-[10px] text-[var(--zv-alias-text-muted)] font-mono">
                  {prov.flowType}
                </span>
                {prov.email && (
                  <span className="text-[10px] text-[var(--zv-alias-text-secondary)] truncate">
                    {prov.email}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {!prov.clientConfigured && !prov.connected && (
                  <span className="text-[10px] text-[var(--zv-alias-text-muted)]">
                    {t('statusbar.state.unavailable')}
                  </span>
                )}
                {prov.connected ? (
                  <button
                    type="button"
                    disabled={busyId === prov.id}
                    data-testid={`oauth-disconnect-${prov.id}`}
                    onClick={() => void handleDisconnect(prov.id)}
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] cursor-pointer text-[11px]"
                  >
                    {t('providers.configured')}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === prov.id || !prov.clientConfigured}
                    data-testid={`oauth-connect-${prov.id}`}
                    onClick={() => void handleConnect(prov.id)}
                    className="px-2 py-0.5 rounded border border-[var(--zv-alias-border-subtle)] disabled:opacity-40 cursor-pointer text-[11px]"
                  >
                    {t('action.start')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
