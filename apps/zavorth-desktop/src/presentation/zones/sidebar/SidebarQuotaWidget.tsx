import React, { useEffect, useState } from 'react';
import { IconGauge, IconRefresh } from '@tabler/icons-react';
import { useLocale } from '@zavorth/ui';
import { fetchGatewayHttpJson } from '@/core/gateway/gatewayHttpClient';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface SidebarQuotaEntry {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly percentRemaining: number;
  readonly resetAt: string | null;
}

const POLL_INTERVAL_MS = 60_000;

function parseQuotaEntries(payload: unknown): readonly SidebarQuotaEntry[] {
  if (!payload || typeof payload !== 'object') return [];
  const rawProviders = (payload as { readonly providers?: unknown }).providers;
  if (!Array.isArray(rawProviders)) return [];

  const entries: SidebarQuotaEntry[] = [];
  for (const item of rawProviders) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const provider = typeof record.provider === 'string' ? record.provider.trim() : '';
    const name =
      typeof record.name === 'string' && record.name.trim().length > 0
        ? record.name.trim()
        : provider;
    const connectionId =
      typeof record.connectionId === 'string' && record.connectionId.trim().length > 0
        ? record.connectionId.trim()
        : name;
    const pct =
      typeof record.percentRemaining === 'number' && Number.isFinite(record.percentRemaining)
        ? Math.min(100, Math.max(0, Math.round(record.percentRemaining)))
        : null;
    if (!name || pct === null) continue;
    const resetAt =
      typeof record.resetAt === 'string' && record.resetAt.trim().length > 0
        ? record.resetAt.trim()
        : null;
    entries.push({
      id: `${provider || 'provider'}:${connectionId}`,
      name,
      provider: provider || name,
      percentRemaining: pct,
      resetAt,
    });
  }
  return entries;
}

function formatResetShort(resetAt: string | null, isPt: boolean): string | null {
  if (!resetAt) return null;
  const parsed = Date.parse(resetAt);
  if (!Number.isFinite(parsed)) return null;
  const diffMin = Math.max(0, Math.round((parsed - Date.now()) / 60_000));
  if (diffMin < 60) {
    return isPt ? `renova em ${diffMin}m` : `resets in ${diffMin}m`;
  }
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) {
    return isPt ? `renova em ${hours}h` : `resets in ${hours}h`;
  }
  const days = Math.floor(hours / 24);
  return isPt ? `renova em ${days}d` : `resets in ${days}d`;
}

function barToneClass(percentRemaining: number): string {
  if (percentRemaining <= 15) return 'bg-zv-danger-solid';
  if (percentRemaining <= 35) return 'bg-zv-warning-solid';
  return 'bg-zv-success-solid';
}

export interface SidebarQuotaWidgetProps {
  /** Optional pre-loaded entries for deterministic rendering / tests. */
  readonly initialEntries?: readonly SidebarQuotaEntry[];
  readonly onOpenUsage?: () => void;
}

export const SidebarQuotaWidget: React.FC<SidebarQuotaWidgetProps> = ({
  initialEntries,
  onOpenUsage,
}) => {
  const locale = useLocale();
  const isPt = locale.toLowerCase().startsWith('pt');
  const [entries, setEntries] = useState<readonly SidebarQuotaEntry[]>(initialEntries ?? []);
  const [refreshing, setRefreshing] = useState(false);

  const loadQuota = async (signal?: AbortSignal): Promise<void> => {
    setRefreshing(true);
    try {
      const payload = await fetchGatewayHttpJson<unknown>('/api/usage/quota', {
        signal,
        timeoutMs: 4000,
      });
      if (!signal?.aborted) {
        setEntries(parseQuotaEntries(payload));
      }
    } catch (error) { rendererLogger.debug('Graceful degradation when host is offline or quota endpoint is unavailable.', error); } finally {
      if (!signal?.aborted) {
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    if (initialEntries !== undefined) return;
    const controller = new AbortController();
    void loadQuota(controller.signal);
    const timer = window.setInterval(() => {
      void loadQuota(controller.signal);
    }, POLL_INTERVAL_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [initialEntries]);

  if (entries.length === 0) return null;

  return (
    <section
      data-testid="sidebar-quota-widget"
      aria-label={isPt ? 'Cota de uso' : 'Usage quota'}
      className="mx-2 mb-2 rounded-xl border border-zv-line/80 bg-zv-surface/75 px-2.5 py-2"
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenUsage}
          className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer"
        >
          <IconGauge size={13} stroke={1.8} className="shrink-0 text-zv-muted" aria-hidden="true" />
          <span className="truncate">{isPt ? 'Cota dos provedores' : 'Provider quota'}</span>
        </button>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadQuota()}
          aria-label={isPt ? 'Atualizar cota' : 'Refresh quota'}
          className="inline-flex h-5 w-5 items-center justify-center rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary disabled:opacity-40 cursor-pointer"
        >
          <IconRefresh
            size={11.5}
            stroke={1.8}
            className={refreshing ? 'animate-spin' : undefined}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="flex flex-col gap-1.5">
        {entries.slice(0, 3).map((entry) => {
          const resetLabel = formatResetShort(entry.resetAt, isPt);
          return (
            <div key={entry.id} className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="truncate font-medium text-zv-primary">{entry.name}</span>
                <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-zv-secondary">
                  {entry.percentRemaining}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-zv-sunken">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barToneClass(entry.percentRemaining)}`}
                  style={{ width: `${entry.percentRemaining}%` }}
                />
              </div>
              {resetLabel ? (
                <span className="text-[10px] text-zv-muted">{resetLabel}</span>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};
