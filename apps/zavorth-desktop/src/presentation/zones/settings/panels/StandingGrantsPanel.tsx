import React, { useCallback, useEffect, useState } from 'react';
import {
  IconPlus,
  IconRefresh,
  IconShieldCheck,
  IconShieldLock,
  IconTrash,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../../../../core/logging/rendererLogger.js';

export type StandingGrantScope = 'workspace' | 'global';

export interface StandingGrantRule {
  readonly id: string;
  readonly toolPattern: string;
  readonly scope: StandingGrantScope;
  readonly createdAt: string;
}

interface PendingGatewayApprovalCard {
  readonly id: string;
  readonly title?: string;
  readonly toolName?: string;
  readonly reason?: string;
}

const STANDING_GRANTS_STORAGE_KEY = 'zavorth.standingGrants.v1';

export function loadStandingGrants(): readonly StandingGrantRule[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STANDING_GRANTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StandingGrantRule =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as StandingGrantRule).id === 'string' &&
        typeof (item as StandingGrantRule).toolPattern === 'string',
    );
  } catch {
    return [];
  }
}

export function saveStandingGrants(rules: readonly StandingGrantRule[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STANDING_GRANTS_STORAGE_KEY, JSON.stringify(rules));
  } catch (error) { rendererLogger.debug('Ignore storage write errors in restricted environments.', error); }
}

export const StandingGrantsPanel: React.FC = () => {
  const t = useTranslator();
  const [grants, setGrants] = useState<readonly StandingGrantRule[]>(loadStandingGrants);
  const [toolDraft, setToolDraft] = useState('');
  const [scopeDraft, setScopeDraft] = useState<StandingGrantScope>('workspace');
  const [pendingGateway, setPendingGateway] = useState<readonly PendingGatewayApprovalCard[]>([]);
  const [loadingPending, setLoadingPending] = useState(false);

  const loadPendingApprovals = useCallback(async () => {
    setLoadingPending(true);
    try {
      const res = await fetchGatewayHttpJson<{ readonly cards?: readonly PendingGatewayApprovalCard[]; readonly approvals?: readonly PendingGatewayApprovalCard[] }>(
        '/api/approval-action-cards',
      );
      if (res.ok && res.data) {
        const list = res.data.cards ?? res.data.approvals ?? [];
        setPendingGateway(Array.isArray(list) ? list : []);
      } else {
        setPendingGateway([]);
      }
    } finally {
      setLoadingPending(false);
    }
  }, []);

  useEffect(() => {
    void loadPendingApprovals();
    if (typeof fetch === 'function') {
      void fetch('/api/governance/standing-grants')
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { grants?: StandingGrantRule[] } | null) => {
          if (data && Array.isArray(data.grants) && data.grants.length > 0) {
            setGrants(data.grants);
            saveStandingGrants(data.grants);
          }
        })
        .catch(() => {});
    }
  }, [loadPendingApprovals]);

  const syncGrantsToBackend = (updated: StandingGrantRule[]) => {
    if (typeof fetch !== 'function') return;
    void fetch('/api/governance/standing-grants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grants: updated }),
    }).catch(() => {});
  };

  const handleAddGrant = () => {
    const clean = toolDraft.trim();
    if (!clean) return;
    if (grants.some((g) => g.toolPattern.toLowerCase() === clean.toLowerCase() && g.scope === scopeDraft)) {
      setToolDraft('');
      return;
    }
    const next: StandingGrantRule = {
      id: `grant-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      toolPattern: clean,
      scope: scopeDraft,
      createdAt: new Date().toISOString(),
    };
    const updated = [next, ...grants];
    setGrants(updated);
    saveStandingGrants(updated);
    syncGrantsToBackend(updated);
    setToolDraft('');
  };

  const handleRevokeGrant = (id: string) => {
    const updated = grants.filter((item) => item.id !== id);
    setGrants(updated);
    saveStandingGrants(updated);
    syncGrantsToBackend(updated);
  };

  return (
    <div data-testid="standing-grants-panel" className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="m-0 text-[15px] font-semibold tracking-tight text-zv-primary">
            {t('settings.grants.title')}
          </h3>
          <p className="m-0 mt-0.5 text-xs text-zv-muted leading-relaxed">
            {t('settings.grants.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPendingApprovals()}
          disabled={loadingPending}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-zv-line bg-zv-canvas px-3 text-xs font-medium text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer disabled:opacity-50"
        >
          <IconRefresh size={13} className={loadingPending ? 'animate-spin' : ''} />
          <span>{t('settings.host.backup.refresh')}</span>
        </button>
      </div>

      {/* Add Grant Card */}
      <section className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 p-4 space-y-3">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-zv-primary">
          <IconShieldCheck size={16} stroke={1.7} className="text-zv-accent" />
          <span>{t('settings.grants.addTitle')}</span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            data-testid="standing-grant-input"
            value={toolDraft}
            onChange={(e) => setToolDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddGrant();
              }
            }}
            placeholder={t('settings.grants.toolPlaceholder')}
            className="h-9 flex-1 rounded-xl border border-zv-line bg-zv-canvas px-3 font-mono text-xs text-zv-primary placeholder:text-zv-muted outline-none focus:border-zv-accent transition-colors"
          />
          <select
            data-testid="standing-grant-scope"
            value={scopeDraft}
            onChange={(e) => setScopeDraft(e.target.value as StandingGrantScope)}
            className="h-9 rounded-xl border border-zv-line bg-zv-canvas px-3 text-xs text-zv-primary outline-none focus:border-zv-accent"
          >
            <option value="workspace">{t('settings.grants.scopeWorkspace')}</option>
            <option value="global">{t('settings.grants.scopeGlobal')}</option>
          </select>
          <button
            type="button"
            data-testid="standing-grant-add-btn"
            disabled={!toolDraft.trim()}
            onClick={handleAddGrant}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-zv-primary px-4 text-xs font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer"
          >
            <IconPlus size={14} stroke={2} />
            <span>{t('settings.grants.addAction')}</span>
          </button>
        </div>
      </section>

      {/* Active Grants List */}
      <section className="space-y-2">
        {grants.length === 0 ? (
          <div
            data-testid="standing-grants-empty"
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-zv-line/80 bg-zv-surface/30 px-5 py-8 text-center"
          >
            <IconShieldLock size={22} stroke={1.5} className="text-zv-muted opacity-65" />
            <p className="m-0 max-w-sm text-xs text-zv-muted leading-relaxed">
              {t('settings.grants.empty')}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {grants.map((grant) => (
              <div
                key={grant.id}
                data-testid={`standing-grant-row-${grant.id}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-zv-line/80 bg-zv-surface/55 px-4 py-2.5 transition-colors hover:border-zv-line"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <IconShieldCheck size={15} stroke={1.7} className="shrink-0 text-zv-success" />
                  <span className="truncate font-mono text-xs font-medium text-zv-primary">
                    {grant.toolPattern}
                  </span>
                  <span className="rounded-full border border-zv-line bg-zv-canvas px-2 py-0.5 text-[10.5px] text-zv-muted shrink-0">
                    {grant.scope === 'global'
                      ? t('settings.grants.scopeGlobal')
                      : t('settings.grants.scopeWorkspace')}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid={`standing-grant-revoke-${grant.id}`}
                  onClick={() => handleRevokeGrant(grant.id)}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-zv-line bg-zv-canvas px-2.5 text-[11px] font-medium text-zv-danger hover:bg-zv-danger-soft transition-colors cursor-pointer"
                >
                  <IconTrash size={12.5} stroke={1.7} />
                  <span>{t('settings.grants.revoke')}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Live Pending Approvals from Gateway (if any) */}
      {pendingGateway.length > 0 && (
        <section className="rounded-2xl border border-zv-line/80 bg-zv-surface/55 p-4 space-y-2.5">
          <div className="text-xs font-semibold text-zv-primary">
            {t('settings.grants.pendingGateway')} ({pendingGateway.length})
          </div>
          <div className="space-y-1.5">
            {pendingGateway.map((card) => (
              <div
                key={card.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zv-line/70 bg-zv-canvas px-3 py-2 text-xs"
              >
                <span className="font-mono text-zv-primary truncate">
                  {card.toolName || card.title || card.id}
                </span>
                {card.reason && (
                  <span className="text-[11px] text-zv-muted truncate">{card.reason}</span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
