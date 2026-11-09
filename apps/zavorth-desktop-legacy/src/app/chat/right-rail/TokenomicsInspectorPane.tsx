import { useStore } from '@nanostores/react'
import { type FC, useEffect } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import {
  $activeReasoningTelemetry,
  $currentContextProjections,
  $sessionCumulativeSummary,
  $sessionTokenomicsHistory,
  loadSessionSummary
} from '@/store/tokenomics'

export interface TokenomicsInspectorPaneProps {
  sessionId?: string
}

function formatNumber(num: number): string {
  return num.toLocaleString()
}

function formatUsd(amount: number): string {
  if (amount < 0.0001 && amount > 0) return '<$0.0001'
  return `$${amount.toFixed(4)}`
}

export const TokenomicsInspectorPane: FC<TokenomicsInspectorPaneProps> = ({ sessionId = '' }) => {
  const { t } = useI18n()
  const activeTelemetry = useStore($activeReasoningTelemetry)
  const history = useStore($sessionTokenomicsHistory)
  const summary = useStore($sessionCumulativeSummary)
  const projections = useStore($currentContextProjections)

  useEffect(() => {
    if (sessionId) {
      void loadSessionSummary(sessionId)
    }
  }, [sessionId])

  // Context gauge metrics
  const contextLimit = projections?.contextLimitTokens ?? 200_000
  const usedTokens = projections?.usedTokens ?? summary?.totalTokens ?? 0
  const usagePercentage = Math.min(100, (usedTokens / contextLimit) * 100)
  const exhaustionRisk = projections?.exhaustionRisk ?? (usagePercentage > 85 ? 'critical' : usagePercentage > 65 ? 'moderate' : 'low')

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-background p-4 text-xs">
      {/* Header */}
      <div className="mb-4 flex items-center justify-between border-b border-border/50 pb-3">
        <div className="flex items-center gap-2">
          <Codicon name="graph" size="1.125rem" className="text-foreground" />
          <h2 className="text-sm font-semibold text-foreground">
            {t.tokenomics?.title ?? 'Tokenomics & Thinking Inspector'}
          </h2>
        </div>
        <span className="rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
          {history.length} {t.tokenomics?.turnHistory ?? 'Turns'}
        </span>
      </div>

      {/* Bento Metric Cards */}
      <div className="grid grid-cols-2 gap-2.5 mb-4">
        {/* Total Tokens */}
        <div className="flex flex-col justify-between rounded-lg border border-border/60 bg-muted/20 p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-medium">{t.tokenomics?.tokens ?? 'Total Tokens'}</span>
            <Codicon name="pulse" size="0.875rem" />
          </div>
          <div className="my-1 text-lg font-bold tabular-nums text-foreground">
            {formatNumber(summary?.totalTokens ?? usedTokens)}
          </div>
          <div className="flex justify-between text-[11px] text-muted-foreground/80 font-mono">
            <span>In: {formatNumber(summary?.totalInputTokens ?? activeTelemetry?.usage.inputTokens ?? 0)}</span>
            <span>Out: {formatNumber(summary?.totalOutputTokens ?? activeTelemetry?.usage.outputTokens ?? 0)}</span>
          </div>
        </div>

        {/* Estimated Cost */}
        <div className="flex flex-col justify-between rounded-lg border border-border/60 bg-muted/20 p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-medium">{t.tokenomics?.estimatedCost ?? 'Estimated Cost'}</span>
            <Codicon name="credit-card" size="0.875rem" />
          </div>
          <div className="my-1 text-lg font-bold tabular-nums text-emerald-500">
            {formatUsd(summary?.totalCostUsd ?? activeTelemetry?.estimatedCostUsd ?? 0)}
          </div>
          <div className="text-[11px] text-muted-foreground/80 font-mono">
            Cache read: {formatNumber(summary?.totalCacheReadTokens ?? activeTelemetry?.usage.cacheReadTokens ?? 0)}
          </div>
        </div>

        {/* Compression & Cache Savings */}
        <div className="flex flex-col justify-between rounded-lg border border-border/60 bg-muted/20 p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-medium">{t.tokenomics?.savingsCompaction ?? 'Tokens Saved'}</span>
            <Codicon name="archive" size="0.875rem" />
          </div>
          <div className="my-1 text-lg font-bold tabular-nums text-indigo-400">
            {formatNumber(summary?.totalSavedTokens ?? activeTelemetry?.savings.savedTokens ?? 0)}
          </div>
          <div className="text-[11px] text-muted-foreground/80 font-mono">
            Compacted: {activeTelemetry?.savings.savingsPercentage ?? 0}%
          </div>
        </div>

        {/* Burn Rate / TPS */}
        <div className="flex flex-col justify-between rounded-lg border border-border/60 bg-muted/20 p-3">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="font-medium">{t.tokenomics?.tokensPerSecond ?? 'Speed (TPS)'}</span>
            <Codicon name="dashboard" size="0.875rem" />
          </div>
          <div className="my-1 text-lg font-bold tabular-nums text-foreground">
            {activeTelemetry?.tokensPerSecond ? `${activeTelemetry.tokensPerSecond} t/s` : '—'}
          </div>
          <div className="text-[11px] text-muted-foreground/80 font-mono">
            Latency: {activeTelemetry?.elapsedMs ? `${(activeTelemetry.elapsedMs / 1000).toFixed(1)}s` : '—'}
          </div>
        </div>
      </div>

      {/* Context Window Gauge */}
      <div className="mb-4 rounded-lg border border-border/60 bg-muted/20 p-3">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-medium text-foreground">
            <Codicon name="server" size="0.875rem" />
            <span>{t.tokenomics?.contextWindow ?? 'Context Window Allocation'}</span>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
              exhaustionRisk === 'critical'
                ? 'bg-destructive/20 text-destructive'
                : exhaustionRisk === 'moderate'
                ? 'bg-amber-500/20 text-amber-500'
                : 'bg-emerald-500/20 text-emerald-500'
            }`}
          >
            {exhaustionRisk === 'critical'
              ? t.tokenomics?.riskCritical ?? 'Critical'
              : exhaustionRisk === 'moderate'
              ? t.tokenomics?.riskModerate ?? 'Moderate'
              : t.tokenomics?.riskLow ?? 'Optimal'}
          </span>
        </div>

        {/* Progress Bar */}
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full transition-all duration-300 ${
              exhaustionRisk === 'critical'
                ? 'bg-destructive'
                : exhaustionRisk === 'moderate'
                ? 'bg-amber-500'
                : 'bg-emerald-500'
            }`}
            style={{ width: `${Math.max(2, usagePercentage)}%` }}
          />
        </div>

        <div className="mt-2 flex justify-between font-mono text-[11px] text-muted-foreground">
          <span>{formatNumber(usedTokens)} used ({usagePercentage.toFixed(1)}%)</span>
          <span>{formatNumber(Math.max(0, contextLimit - usedTokens))} remaining</span>
        </div>
      </div>

      {/* Turn Breakdown History */}
      <div className="flex flex-1 flex-col">
        <div className="mb-2 font-medium text-foreground">
          {t.tokenomics?.turnHistory ?? 'Turn Telemetry History'}
        </div>

        {history.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/60 p-6 text-center text-muted-foreground">
            No telemetry recorded for this session yet.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {history.map((turn, index) => (
              <div
                key={turn.turnId}
                className="flex items-center justify-between rounded border border-border/40 bg-muted/10 p-2.5 font-mono text-[11px]"
              >
                <div>
                  <div className="font-semibold text-foreground">Turn #{index + 1}</div>
                  <div className="text-muted-foreground/70">{turn.model}</div>
                </div>

                <div className="text-right">
                  <div className="font-semibold text-foreground">{formatNumber(turn.usage.totalTokens)} tok</div>
                  <div className="text-emerald-500/90">{formatUsd(turn.costUsd)} • {(turn.durationMs / 1000).toFixed(1)}s</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
