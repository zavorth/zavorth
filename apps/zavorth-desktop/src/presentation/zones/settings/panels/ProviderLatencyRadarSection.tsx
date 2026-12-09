import React, { useMemo, useState } from 'react';
import { IconActivity, IconBolt, IconLoader2, IconRefresh } from '@tabler/icons-react';
import { BrandIcon, useTranslator } from '@zavorth/ui';
import type { ProviderRecord } from '@/core/providers/ProviderContracts';

export type LatencyTier = 'fast' | 'moderate' | 'slow' | 'unmeasured';

export interface RankedProviderLatency {
  readonly provider: ProviderRecord;
  readonly latencyMs: number | null;
  readonly tier: LatencyTier;
  readonly barPercent: number;
}

export function classifyLatencyTier(latencyMs: number | null): LatencyTier {
  if (latencyMs === null || !Number.isFinite(latencyMs) || latencyMs < 0) return 'unmeasured';
  if (latencyMs < 350) return 'fast';
  if (latencyMs < 900) return 'moderate';
  return 'slow';
}

/**
 * Pure ranking helper sorting measured providers fastest-first, followed by
 * unmeasured providers alphabetically.
 */
export function rankProvidersByLatency(
  providers: readonly ProviderRecord[],
): readonly RankedProviderLatency[] {
  const validLatencies = providers
    .map((p) => (typeof p.latencyMs === 'number' && Number.isFinite(p.latencyMs) ? p.latencyMs : null))
    .filter((v): v is number => v !== null && v >= 0);
  const maxLatency = Math.max(1000, ...validLatencies);

  return [...providers]
    .sort((a, b) => {
      const la = typeof a.latencyMs === 'number' && Number.isFinite(a.latencyMs) ? a.latencyMs : Number.POSITIVE_INFINITY;
      const lb = typeof b.latencyMs === 'number' && Number.isFinite(b.latencyMs) ? b.latencyMs : Number.POSITIVE_INFINITY;
      if (la !== lb) return la - lb;
      return a.name.localeCompare(b.name);
    })
    .map((provider) => {
      const latencyMs =
        typeof provider.latencyMs === 'number' && Number.isFinite(provider.latencyMs)
          ? Math.round(provider.latencyMs)
          : null;
      const tier = classifyLatencyTier(latencyMs);
      const barPercent =
        latencyMs === null ? 0 : Math.min(100, Math.max(8, Math.round((latencyMs / maxLatency) * 100)));
      return { provider, latencyMs, tier, barPercent };
    });
}

export interface ProviderLatencyRadarSectionProps {
  readonly providers: readonly ProviderRecord[];
  readonly onProbeProvider: (providerId: string) => Promise<unknown>;
}

export const ProviderLatencyRadarSection: React.FC<ProviderLatencyRadarSectionProps> = ({
  providers,
  onProbeProvider,
}) => {
  const t = useTranslator();
  const [probingIds, setProbingIds] = useState<ReadonlySet<string>>(new Set());
  const [probingAll, setProbingAll] = useState(false);

  const activeProviders = useMemo(
    () => providers.filter((p) => p.enabled || p.status === 'connected' || Boolean(p.apiKey)),
    [providers],
  );
  const targetList = activeProviders.length > 0 ? activeProviders : providers.slice(0, 12);
  const ranked = useMemo(() => rankProvidersByLatency(targetList), [targetList]);

  const measured = ranked.filter((item) => item.latencyMs !== null);
  const fastest = measured[0] ?? null;
  const averageMs =
    measured.length > 0
      ? Math.round(measured.reduce((acc, item) => acc + (item.latencyMs ?? 0), 0) / measured.length)
      : null;

  const probeSingle = async (providerId: string): Promise<void> => {
    setProbingIds((prev) => new Set(prev).add(providerId));
    try {
      await onProbeProvider(providerId);
    } finally {
      setProbingIds((prev) => {
        const next = new Set(prev);
        next.delete(providerId);
        return next;
      });
    }
  };

  const probeAll = async (): Promise<void> => {
    if (probingAll || targetList.length === 0) return;
    setProbingAll(true);
    try {
      await Promise.allSettled(targetList.map((p) => probeSingle(p.id)));
    } finally {
      setProbingAll(false);
    }
  };

  const tierLabel = (tier: LatencyTier): string => {
    switch (tier) {
      case 'fast':
        return t('providers.radar.tierFast');
      case 'moderate':
        return t('providers.radar.tierModerate');
      case 'slow':
        return t('providers.radar.tierSlow');
      default:
        return t('providers.radar.unmeasured');
    }
  };

  const tierBarClass = (tier: LatencyTier): string => {
    switch (tier) {
      case 'fast':
        return 'bg-zv-success-solid';
      case 'moderate':
        return 'bg-zv-warning';
      case 'slow':
        return 'bg-zv-danger';
      default:
        return 'bg-zv-line';
    }
  };

  return (
    <div className="space-y-5 pt-2" data-testid="provider-latency-radar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="m-0 text-[14px] font-semibold text-zv-primary">
            {t('providers.radar.title')}
          </h3>
          <p className="m-0 text-[12px] text-zv-muted mt-0.5">
            {t('providers.radar.subtitle')}
          </p>
        </div>
        <button
          type="button"
          disabled={probingAll || targetList.length === 0}
          data-testid="provider-radar-measure-all"
          onClick={() => void probeAll()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 px-3.5 text-[12px] font-medium disabled:opacity-50 transition-opacity cursor-pointer shrink-0"
        >
          {probingAll ? (
            <IconLoader2 size={14} className="animate-spin" />
          ) : (
            <IconRefresh size={14} stroke={1.8} />
          )}
          <span>{probingAll ? t('providers.radar.measuring') : t('providers.radar.measureAll')}</span>
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-3 border-y border-zv-line/45 py-3">
        <div>
          <div className="text-[11px] text-zv-muted">{t('providers.radar.fastest')}</div>
          <div className="text-[13px] font-semibold text-zv-primary mt-0.5 truncate">
            {fastest ? `${fastest.provider.name} (${fastest.latencyMs}ms)` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-zv-muted">{t('providers.radar.average')}</div>
          <div className="text-[13px] font-semibold text-zv-primary mt-0.5">
            {averageMs !== null ? `${averageMs}ms` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-zv-muted">{t('providers.radar.measuredCount')}</div>
          <div className="text-[13px] font-semibold text-zv-primary mt-0.5">
            {measured.length} / {ranked.length}
          </div>
        </div>
      </div>

      {ranked.length === 0 ? (
        <div className="py-8 text-center text-[12.5px] text-zv-muted">
          {t('providers.radar.empty')}
        </div>
      ) : (
        <div className="divide-y divide-zv-line/35">
          {ranked.map(({ provider, latencyMs, tier, barPercent }) => {
            const busy = probingIds.has(provider.id);
            const widthClass =
              barPercent >= 85
                ? 'w-full'
                : barPercent >= 65
                  ? 'w-3/4'
                  : barPercent >= 40
                    ? 'w-1/2'
                    : barPercent > 0
                      ? 'w-1/4'
                      : 'w-0';
            return (
              <div
                key={provider.id}
                data-testid={`radar-row-${provider.id}`}
                className="flex items-center justify-between gap-4 py-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <BrandIcon name={provider.id} size={28} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium text-zv-primary truncate">
                        {provider.name}
                      </span>
                      <span className="text-[11.5px] font-mono text-zv-secondary shrink-0">
                        {latencyMs !== null ? `${latencyMs}ms · ${tierLabel(tier)}` : tierLabel(tier)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full rounded-full bg-zv-sunken overflow-hidden">
                      <div className={`h-full rounded-full transition-all duration-300 ${tierBarClass(tier)} ${widthClass}`} />
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  data-testid={`radar-probe-${provider.id}`}
                  onClick={() => void probeSingle(provider.id)}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-zv-line/60 bg-zv-canvas hover:bg-zv-hover px-2.5 text-[11.5px] font-medium text-zv-primary disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                >
                  {busy ? (
                    <IconLoader2 size={12} className="animate-spin" />
                  ) : tier === 'fast' ? (
                    <IconBolt size={12} stroke={1.8} />
                  ) : (
                    <IconActivity size={12} stroke={1.8} />
                  )}
                  <span>{t('providers.radar.probeOne')}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
