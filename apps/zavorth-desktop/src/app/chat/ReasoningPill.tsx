import { useStore } from '@nanostores/react'
import { useState, type FC, type FormEvent } from 'react'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import { ModelPricingDirectory } from '@/domain/tokenomics/ModelPricingDirectory'
import {
  $activeReasoningTelemetry,
  $isReasoningExpanded,
  openTokenomicsInspector,
  refreshReasoningCost,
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

  const [showRatePopover, setShowRatePopover] = useState(false)
  const [inputRateStr, setInputRateStr] = useState('')
  const [outputRateStr, setOutputRateStr] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  if (!telemetry || (telemetry.phase === 'idle' && telemetry.elapsedMs === 0 && telemetry.usage.totalTokens === 0)) {
    return null
  }

  const effectiveSessionId = sessionId || telemetry.sessionId
  const isUnmetered = ModelPricingDirectory.isUnmetered(telemetry.model)
  const isLocal = ModelPricingDirectory.isLocalModel(telemetry.model)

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

  const handleOpenPopover = (): void => {
    const existing = ModelPricingDirectory.resolveRates(telemetry.model)
    setInputRateStr(existing.inputPerMillionUsd > 0 ? String(existing.inputPerMillionUsd) : '')
    setOutputRateStr(existing.outputPerMillionUsd > 0 ? String(existing.outputPerMillionUsd) : '')
    setShowRatePopover(prev => !prev)
  }

  const handleSaveRates = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const inRate = Number.parseFloat(inputRateStr.trim())
    const outRate = Number.parseFloat(outputRateStr.trim())

    if (Number.isNaN(inRate) || inRate < 0 || Number.isNaN(outRate) || outRate < 0) {
      return
    }

    setIsSaving(true)
    try {
      const res = await ModelPricingDirectory.setModelRates(telemetry.model, {
        inputPerMillionUsd: inRate,
        outputPerMillionUsd: outRate
      })
      if (res.ok) {
        refreshReasoningCost()
        setShowRatePopover(false)
      }
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="my-2 flex flex-col gap-1.5 font-sans relative">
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

        {/* Unmetered Badge or Rate Override Trigger */}
        {!isLocal && (
          isUnmetered ? (
            <button
              type="button"
              onClick={handleOpenPopover}
              className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-500 hover:bg-amber-500/20 transition-colors"
              title={t.tokenomics?.setRates ?? 'Set Model Rates'}
            >
              <Codicon name="tag" size="0.65rem" />
              <span>{t.tokenomics?.unmetered ?? 'Unmetered'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleOpenPopover}
              className="inline-flex items-center gap-1 rounded-full border border-border/30 bg-muted/20 px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-muted/50 hover:text-foreground transition-colors"
              title={t.tokenomics?.setRates ?? 'Set Model Rates'}
            >
              <Codicon name="edit" size="0.65rem" />
            </button>
          )
        )}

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

      {/* Non-intrusive Model Rates Micro-Popover */}
      {showRatePopover && (
        <div className="absolute top-8 left-0 z-50 w-72 rounded-xl border border-border/80 bg-background/95 backdrop-blur-md p-3 shadow-xl">
          <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-border/40 pb-1.5">
            <span className="font-semibold text-foreground text-xs truncate" title={telemetry.model}>
              {telemetry.model}
            </span>
            <button
              type="button"
              onClick={() => setShowRatePopover(false)}
              className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Codicon name="close" size="0.75rem" />
            </button>
          </div>

          <form onSubmit={handleSaveRates} className="flex flex-col gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-medium text-muted-foreground">
                {t.tokenomics?.inputRatePrompt ?? 'Input ($ / 1M)'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={inputRateStr}
                onChange={e => setInputRateStr(e.target.value)}
                placeholder="0.00"
                className="w-full rounded border border-border/60 bg-muted/40 px-2 py-1 font-mono text-xs text-foreground focus:border-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-medium text-muted-foreground">
                {t.tokenomics?.outputRatePrompt ?? 'Output ($ / 1M)'}
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={outputRateStr}
                onChange={e => setOutputRateStr(e.target.value)}
                placeholder="0.00"
                className="w-full rounded border border-border/60 bg-muted/40 px-2 py-1 font-mono text-xs text-foreground focus:border-primary focus:outline-none"
              />
            </div>

            <div className="mt-1 flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowRatePopover(false)}
                className="rounded px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {t.tokenomics?.cancelRates ?? 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1 rounded bg-primary px-3 py-1 text-[11px] font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                <Codicon name="check" size="0.75rem" />
                <span>{t.tokenomics?.saveRates ?? 'Save'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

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
