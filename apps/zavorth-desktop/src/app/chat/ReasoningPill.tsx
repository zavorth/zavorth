import { useStore } from '@nanostores/react'
import type { FC } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import {
  $activeReasoningTelemetry,
  $isReasoningExpanded,
  openTokenomicsInspector,
  toggleReasoningExpanded
} from '@/store/tokenomics'

function formatTokens(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`
  return `${count}`
}

function formatCost(costUsd: number): string {
  if (costUsd < 0.0001 && costUsd > 0) return '<$0.0001'
  return `$${costUsd.toFixed(4)}`
}

export const ReasoningPill: FC<{ sessionId?: string }> = ({ sessionId }) => {
  const { t } = useI18n()
  const telemetry = useStore($activeReasoningTelemetry)
  const isExpanded = useStore($isReasoningExpanded)

  if (!telemetry || (telemetry.phase === 'idle' && telemetry.elapsedMs === 0 && telemetry.usage.totalTokens === 0)) {
    return null
  }

  const effectiveSessionId = sessionId || telemetry.sessionId

  const phaseLabel = (() => {
    switch (telemetry.phase) {
      case 'analyzing':
        return t.tokenomics?.phaseAnalyzing ?? 'Analyzing context'
      case 'planning':
        return t.tokenomics?.phasePlanning ?? 'Planning actions'
      case 'executing':
        return t.tokenomics?.phaseExecuting ?? 'Executing tools'
      case 'reflecting':
        return t.tokenomics?.phaseReflecting ?? 'Reflecting'
      case 'synthesizing':
        return t.tokenomics?.phaseSynthesizing ?? 'Synthesizing response'
      default:
        return telemetry.isThinkingActive
          ? t.tokenomics?.thinkingActive ?? 'Reasoning'
          : t.tokenomics?.thinkingComplete ?? 'Reasoned'
    }
  })()

  const seconds = (telemetry.elapsedMs / 1000).toFixed(1)

  return (
    <div className="my-2 flex flex-col gap-1.5 font-sans">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {/* Main Pill */}
        <button
          type="button"
          onClick={toggleReasoningExpanded}
          className={`group inline-flex items-center gap-2 rounded-full border px-3 py-1 transition-colors ${
            telemetry.isThinkingActive
              ? 'border-border/80 bg-background/80 text-foreground shadow-xs'
              : 'border-border/50 bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground'
          }`}
          title={isExpanded ? t.tokenomics?.collapseReasoning ?? 'Collapse' : t.tokenomics?.expandReasoning ?? 'Expand'}
        >
          <Codicon
            name="lightbulb"
            size="0.875rem"
            className={telemetry.isThinkingActive ? 'text-amber-500 animate-pulse' : 'text-muted-foreground'}
          />

          <span className="font-medium">{phaseLabel}</span>

          <span className="text-muted-foreground/80">•</span>
          <span className="tabular-nums font-mono text-[11px] text-muted-foreground">{seconds}s</span>

          {telemetry.usage.totalTokens > 0 && (
            <>
              <span className="text-muted-foreground/80">•</span>
              <span className="tabular-nums font-mono text-[11px] text-muted-foreground">
                {formatTokens(telemetry.usage.totalTokens)} tok
              </span>
            </>
          )}

          {telemetry.estimatedCostUsd > 0 && (
            <>
              <span className="text-muted-foreground/80">•</span>
              <span className="tabular-nums font-mono text-[11px] text-emerald-500/90 font-medium">
                {formatCost(telemetry.estimatedCostUsd)}
              </span>
            </>
          )}

          <Codicon
            name={isExpanded ? 'chevron-up' : 'chevron-down'}
            size="0.75rem"
            className="text-muted-foreground/60 transition-transform group-hover:text-foreground"
          />
        </button>

        {/* Inspect Tokenomics Button */}
        <button
          type="button"
          onClick={() => openTokenomicsInspector(effectiveSessionId)}
          className="inline-flex items-center gap-1 rounded-full border border-border/40 bg-muted/30 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-border hover:bg-muted/60 hover:text-foreground"
          title={t.tokenomics?.inspectDetails ?? 'Inspect Tokenomics in Right Rail'}
        >
          <Codicon name="graph" size="0.75rem" />
          <span>{t.tokenomics?.title ?? 'Tokenomics'}</span>
        </button>
      </div>

      {/* Expanded Thought Accordion */}
      {isExpanded && telemetry.thinkingContent && (
        <div className="mt-1 rounded-lg border border-border/50 bg-muted/20 p-3 font-mono text-xs leading-relaxed text-muted-foreground">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
            {t.tokenomics?.reasoning ?? 'Internal Reasoning Trace'}
          </div>
          <div className="whitespace-pre-wrap">{telemetry.thinkingContent}</div>
        </div>
      )}
    </div>
  )
}
