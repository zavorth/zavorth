import { useStore } from '@nanostores/react'
import type { FC } from 'react'
import { useEffect } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import {
  $filteredRadarMetrics,
  $isProbingRadar,
  $providerLatencyMetrics,
  $radarAverageLatencyMs,
  $radarFilter,
  $radarOptimalCount,
  loadRadarSnapshots,
  probeAllProviders,
  probeProvider,
  type ProviderHealthStatus
} from '@/store/provider-radar'

export const ProviderLatencyRadarView: FC = () => {
  const { t } = useI18n()
  const metrics = useStore($filteredRadarMetrics)
  const allMetrics = useStore($providerLatencyMetrics)
  const isProbing = useStore($isProbingRadar)
  const filter = useStore($radarFilter)
  const optimalCount = useStore($radarOptimalCount)
  const avgLatency = useStore($radarAverageLatencyMs)

  useEffect(() => {
    void loadRadarSnapshots()
    if (allMetrics.length === 0) {
      void probeAllProviders()
    }
  }, [allMetrics.length])

  const getStatusBadge = (status: ProviderHealthStatus) => {
    switch (status) {
      case 'optimal':
        return (
          <Badge variant="success" size="xs" className="gap-1">
            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Optimal</span>
          </Badge>
        )
      case 'moderate':
        return (
          <Badge variant="warn" size="xs" className="gap-1">
            <span className="size-1.5 rounded-full bg-amber-500" />
            <span>Moderate</span>
          </Badge>
        )
      case 'slow':
        return (
          <Badge variant="destructive" size="xs" className="gap-1">
            <span className="size-1.5 rounded-full bg-rose-500" />
            <span>Slow</span>
          </Badge>
        )
      case 'offline':
      default:
        return (
          <Badge variant="muted" size="xs" className="gap-1">
            <span className="size-1.5 rounded-full bg-muted-foreground" />
            <span>Offline</span>
          </Badge>
        )
    }
  }

  return (
    <div className="flex flex-col gap-5 p-6 font-sans">
      {/* Header and Probe Trigger */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-(--ui-stroke-secondary)">
        <div>
          <h2 className="text-base font-semibold text-(--ui-text-primary) flex items-center gap-2">
            <Codicon name="radio-tower" size="1.1rem" className="text-primary" />
            <span>{t.radar?.title ?? 'Provider Latency & Health Radar'}</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t.radar?.description ?? 'Real-time network ping, TTFT (Time to First Token) estimation and endpoint health across AI providers.'}
          </p>
        </div>

        <Button
          onClick={() => void probeAllProviders()}
          disabled={isProbing}
          size="sm"
          className="gap-1.5 shrink-0 shadow-sm"
        >
          <Codicon name="sync" size="0.875rem" className={isProbing ? 'animate-spin' : ''} />
          <span>{isProbing ? (t.radar?.probing ?? 'Probing...') : (t.radar?.probeAll ?? 'Probe All Endpoints')}</span>
        </Button>
      </div>

      {/* Metrics Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-3.5 flex flex-col gap-1 shadow-xs">
          <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            {t.radar?.activeEndpoints ?? 'Monitored Providers'}
          </span>
          <span className="font-mono text-xl font-semibold text-(--ui-text-primary) tabular-nums">
            {allMetrics.length}
          </span>
        </div>

        <div className="rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-3.5 flex flex-col gap-1 shadow-xs">
          <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            {t.radar?.averageLatency ?? 'Average Round-Trip'}
          </span>
          <span className="font-mono text-xl font-semibold text-emerald-400 tabular-nums">
            {avgLatency > 0 ? `${avgLatency} ms` : '—'}
          </span>
        </div>

        <div className="rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) p-3.5 flex flex-col gap-1 shadow-xs">
          <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            {t.radar?.optimalHealth ?? 'Optimal Endpoints (<250ms)'}
          </span>
          <span className="font-mono text-xl font-semibold text-primary tabular-nums">
            {optimalCount} / {allMetrics.length}
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {(['all', 'optimal', 'moderate', 'slow', 'offline'] as const).map(f => (
          <button
            key={f}
            type="button"
            onClick={() => $radarFilter.set(f)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              filter === f
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground'
            }`}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {/* Providers Table / Cards */}
      <div className="rounded-xl border border-(--ui-stroke-secondary) bg-(--ui-bg-elevated) overflow-hidden shadow-sm">
        <div className="divide-y divide-(--ui-stroke-secondary)/60">
          {metrics.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              {t.radar?.noResults ?? 'No provider metrics matching selected filter.'}
            </div>
          ) : (
            metrics.map(metric => (
              <div
                key={metric.providerId}
                className="flex items-center justify-between p-4 hover:bg-muted/20 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-8 rounded-lg border border-(--ui-stroke-secondary) bg-muted/30 flex items-center justify-center shrink-0">
                    <Codicon name="server" size="1rem" className="text-muted-foreground" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-xs text-(--ui-text-primary) truncate">
                        {metric.providerName}
                      </span>
                      {getStatusBadge(metric.status)}
                    </div>
                    <span className="font-mono text-[10px] text-muted-foreground truncate max-w-xs sm:max-w-md">
                      {metric.endpointUrl}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0 pl-3">
                  <div className="flex flex-col items-end">
                    <span className="font-mono text-xs font-medium text-(--ui-text-primary) tabular-nums">
                      {metric.latencyMs > 0 ? `${metric.latencyMs} ms` : 'Offline'}
                    </span>
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {metric.estimatedTtftMs > 0 ? `TTFT ~${metric.estimatedTtftMs} ms` : 'Unreachable'}
                    </span>
                  </div>

                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => void probeProvider(metric.providerId)}
                    title={t.radar?.probeSingle ?? 'Re-test this provider'}
                  >
                    <Codicon name="refresh" size="0.75rem" />
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
