import { useStore } from '@nanostores/react'
import { type FC, useMemo, useState } from 'react'

import { triggerHaptic } from '@/lib/haptics'
import { AlertCircle, Loader2, X, Zap } from '@/lib/icons'
import { cn } from '@/lib/utils'
import { sessionCompacting, setSessionCompacting } from '@/store/compaction'
import { notifyError } from '@/store/notifications'
import { sessionTileDelegate } from '@/store/session-states'
import { $currentContextProjections, $sessionCumulativeSummary } from '@/store/tokenomics'

export interface ContextCompactionNoticeProps {
  sessionId: string | null
  thresholdPercentage?: number
  className?: string
  onCompactDispatched?: () => void
}

function formatTokens(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1)}M`
  }
  if (count >= 1_000) {
    return `${Math.round(count / 1_000)}k`
  }
  return String(count)
}

export const ContextCompactionNotice: FC<ContextCompactionNoticeProps> = ({
  sessionId,
  thresholdPercentage = 75,
  className,
  onCompactDispatched
}) => {
  const [dismissed, setDismissed] = useState(false)
  const projections = useStore($currentContextProjections)
  const summary = useStore($sessionCumulativeSummary)
  const isCompacting = useStore(useMemo(() => sessionCompacting(sessionId), [sessionId]))

  const { usedTokens, limitTokens, usagePercentage, exhaustionRisk } = useMemo(() => {
    const limit = projections?.contextLimitTokens ?? 200_000
    const used = projections?.usedTokens ?? summary?.totalTokens ?? 0
    const rawPercentage = projections?.usagePercentage ?? (limit > 0 ? (used / limit) * 100 : 0)
    const percentage = Math.min(100, Math.max(0, Math.round(rawPercentage)))
    const risk = projections?.exhaustionRisk ?? (percentage >= 90 ? 'critical' : percentage >= 75 ? 'moderate' : 'low')

    return {
      usedTokens: used,
      limitTokens: limit,
      usagePercentage: percentage,
      exhaustionRisk: risk
    }
  }, [projections, summary])

  // Reset dismissal if exhaustion reaches critical
  const isCritical = exhaustionRisk === 'critical' || usagePercentage >= 90
  const isAboveThreshold = usagePercentage >= thresholdPercentage

  if (!sessionId) {
    return null
  }

  if (isCompacting) {
    return (
      <aside
        aria-live="polite"
        className={cn(
          'flex items-center justify-between gap-3 px-3 py-1.5 rounded-xl border border-emerald-500/20 bg-[#131418]/90 text-[0.75rem] text-emerald-300/90 shadow-sm backdrop-blur-sm transition-all',
          className
        )}
        data-slot="context-compaction-notice"
        role="status"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Loader2 aria-hidden="true" className="size-3.5 text-emerald-400 animate-spin shrink-0" />
          <span className="truncate font-medium">Summarizing and compacting thread context...</span>
        </div>
      </aside>
    )
  }

  if ((dismissed && !isCritical) || !isAboveThreshold) {
    return null
  }

  const handleCompact = async () => {
    if (!sessionId) return
    triggerHaptic('submit')
    setSessionCompacting(sessionId, true)

    try {
      const delegate = sessionTileDelegate()
      if (delegate) {
        await delegate.executeSlash('/compact', sessionId)
      }
      onCompactDispatched?.()
    } catch (error) {
      setSessionCompacting(sessionId, false)
      notifyError(error as Error, 'Failed to trigger context compaction')
    }
  }

  return (
    <aside
      aria-label="Context allocation notice"
      className={cn(
        'flex items-center justify-between gap-3 px-3 py-2 rounded-xl border shadow-sm backdrop-blur-sm transition-all',
        isCritical
          ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          : 'border-amber-500/25 bg-[#131418]/95 text-amber-200/90',
        className
      )}
      data-slot="context-compaction-notice"
      role="region"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AlertCircle
          aria-hidden="true"
          className={cn(
            'size-3.5 shrink-0',
            isCritical ? 'text-rose-400' : 'text-amber-400'
          )}
        />
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate text-[0.75rem] font-medium">
            Context allocation: {usagePercentage}% ({formatTokens(usedTokens)} / {formatTokens(limitTokens)} tokens)
          </span>
          <div
            aria-hidden="true"
            className="hidden sm:block h-1.5 w-16 rounded-full bg-white/10 overflow-hidden shrink-0"
          >
            <div
              className={cn(
                'h-full rounded-full transition-all duration-300',
                isCritical ? 'bg-rose-500' : 'bg-amber-400'
              )}
              style={{ width: `${usagePercentage}%` }}
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          className={cn(
            'flex items-center gap-1 px-2.5 py-1 rounded-md text-[0.6875rem] font-medium transition-colors border',
            isCritical
              ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 border-rose-500/30'
              : 'bg-white/10 hover:bg-white/15 text-foreground border-white/10'
          )}
          onClick={handleCompact}
          type="button"
        >
          <Zap aria-hidden="true" className="size-3 text-amber-300 shrink-0" />
          <span>Compact history</span>
        </button>

        <button
          aria-label="Dismiss notice"
          className="p-1 rounded text-muted-foreground/60 hover:text-foreground transition-colors"
          onClick={() => setDismissed(true)}
          type="button"
        >
          <X aria-hidden="true" className="size-3" />
        </button>
      </div>
    </aside>
  )
}
