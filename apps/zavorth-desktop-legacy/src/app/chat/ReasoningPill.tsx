import { useStore } from '@nanostores/react'
import { useState, type FC, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Codicon } from '@/components/ui/codicon'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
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
  const getLabel = (val: unknown, fallback: string): string => (typeof val === 'string' ? val : fallback)
  const telemetry = useStore($activeReasoningTelemetry)
  const isExpanded = useStore($isReasoningExpanded)

  const [popoverOpen, setPopoverOpen] = useState(false)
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

  const handleOpenChange = (open: boolean): void => {
    setPopoverOpen(open)
    if (open) {
      const existing = ModelPricingDirectory.resolveRates(telemetry.model)
      setInputRateStr(existing.inputPerMillionUsd > 0 ? String(existing.inputPerMillionUsd) : '')
      setOutputRateStr(existing.outputPerMillionUsd > 0 ? String(existing.outputPerMillionUsd) : '')
    }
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
        setPopoverOpen(false)
      }
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="my-2 flex flex-col gap-1.5 font-sans">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {/* Main Thinking Pill */}
        <button
          type="button"
          onClick={toggleReasoningExpanded}
          className={`group inline-flex items-center gap-2 rounded-full border px-3 py-1 transition-all cursor-pointer shadow-xs active:scale-[0.98] ${
            telemetry.isThinkingActive
              ? 'border-border/80 bg-background/80 text-foreground'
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

          <Codicon
            name={isExpanded ? 'chevron-up' : 'chevron-down'}
            size="0.75rem"
            className="text-muted-foreground/60 transition-transform group-hover:text-foreground"
          />
        </button>

        {/* Pricing Trigger with Radix Glassmorphic Popover */}
        {!isLocal && (
          <Popover open={popoverOpen} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
              {isUnmetered ? (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-500 hover:bg-amber-500/20 hover:border-amber-500/40 transition-all cursor-pointer shadow-xs active:scale-95"
                  title={t.tokenomics?.setRates ?? 'Set Model Rates'}
                >
                  <Codicon name="tag" size="0.75rem" />
                  <span>{t.tokenomics?.unmetered ?? 'Unmetered'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-500 hover:bg-emerald-500/20 hover:border-emerald-500/40 transition-all cursor-pointer shadow-xs active:scale-95 group"
                  title={t.tokenomics?.setRates ?? 'Set Model Rates'}
                >
                  <span className="tabular-nums font-mono">
                    {formatCost(telemetry.estimatedCostUsd)}
                  </span>
                  <Codicon name="edit" size="0.65rem" className="opacity-60 group-hover:opacity-100 transition-opacity" />
                </button>
              )}
            </PopoverTrigger>

            <PopoverContent
              align="start"
              sideOffset={8}
              className="w-80 p-3.5 backdrop-blur-xl border border-(--ui-stroke-secondary) shadow-2xl rounded-xl animate-in fade-in zoom-in-95"
            >
              <div className="flex items-center justify-between pb-2.5 border-b border-(--ui-stroke-secondary)/60">
                <div className="flex flex-col min-w-0 pr-2">
                  <span className="text-xs font-semibold text-(--ui-text-primary) truncate tracking-tight" title={telemetry.model}>
                    {telemetry.model}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {getLabel(t.tokenomics?.ratePerMillion, 'Rate per 1M tokens')}
                  </span>
                </div>
                <Badge variant={isUnmetered ? 'warn' : 'success'} size="xs">
                  {isUnmetered ? getLabel(t.tokenomics?.unmetered, 'Unmetered') : 'Metered'}
                </Badge>
              </div>

              <form onSubmit={handleSaveRates} className="mt-3 flex flex-col gap-2.5">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-(--ui-text-secondary) flex items-center justify-between">
                    <span>{getLabel(t.tokenomics?.inputTokens, 'Input Tokens')}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">$ / 1M</span>
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-2.5 text-xs text-muted-foreground select-none">$</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={inputRateStr}
                      onChange={e => setInputRateStr(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-8 rounded-md border border-(--ui-stroke-secondary) bg-(--ui-bg-quaternary) pl-6 pr-2.5 font-mono text-xs text-(--ui-text-primary) placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40 transition-all"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-medium text-(--ui-text-secondary) flex items-center justify-between">
                    <span>{getLabel(t.tokenomics?.outputTokens, 'Output Tokens')}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">$ / 1M</span>
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-2.5 text-xs text-muted-foreground select-none">$</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      required
                      value={outputRateStr}
                      onChange={e => setOutputRateStr(e.target.value)}
                      placeholder="0.00"
                      className="w-full h-8 rounded-md border border-(--ui-stroke-secondary) bg-(--ui-bg-quaternary) pl-6 pr-2.5 font-mono text-xs text-(--ui-text-primary) placeholder:text-muted-foreground/50 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/40 transition-all"
                    />
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-end gap-2 pt-2 border-t border-(--ui-stroke-secondary)/40">
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setPopoverOpen(false)}
                  >
                    {getLabel(t.tokenomics?.cancelRates, 'Cancel')}
                  </Button>
                  <Button
                    type="submit"
                    size="xs"
                    disabled={isSaving}
                    className="gap-1 shadow-sm"
                  >
                    <Codicon name="check" size="0.75rem" />
                    <span>{getLabel(t.tokenomics?.saveRates, 'Save')}</span>
                  </Button>
                </div>
              </form>
            </PopoverContent>
          </Popover>
        )}

        {/* Inspect Tokenomics Button */}
        <button
          type="button"
          onClick={() => openTokenomicsInspector(effectiveSessionId)}
          className="inline-flex items-center gap-1.5 rounded-full border border-border/40 bg-muted/30 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-border hover:bg-muted/60 hover:text-foreground cursor-pointer shadow-xs active:scale-[0.98]"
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
