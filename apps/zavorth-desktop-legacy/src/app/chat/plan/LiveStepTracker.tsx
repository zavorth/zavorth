import { type FC, useId, useMemo, useState } from 'react'

import { AlertCircle, Check, CheckCircle2, ChevronDown, CircleIcon, Loader2 } from '@/lib/icons'
import { cn } from '@/lib/utils'

export type StepStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'

export interface PlanStep {
  id: string
  label: string
  status: StepStatus
  detail?: string
  durationMs?: number
}

export interface LiveStepTrackerProps {
  title?: string
  steps: PlanStep[]
  initiallyExpanded?: boolean
  className?: string
  compact?: boolean
  onToggleExpand?: (expanded: boolean) => void
}

function renderStatusIcon(status: StepStatus) {
  switch (status) {
    case 'completed':
      return <Check aria-hidden="true" className="size-3 text-emerald-400 shrink-0 mt-0.5" />
    case 'running':
      return <Loader2 aria-hidden="true" className="size-3 text-emerald-400 animate-spin shrink-0 mt-0.5" />
    case 'failed':
      return <AlertCircle aria-hidden="true" className="size-3 text-rose-400 shrink-0 mt-0.5" />
    case 'cancelled':
      return <CircleIcon aria-hidden="true" className="size-3 text-muted-foreground/30 line-through shrink-0 mt-0.5" />
    case 'pending':
    default:
      return <CircleIcon aria-hidden="true" className="size-3 text-muted-foreground/35 shrink-0 mt-0.5" />
  }
}

export const LiveStepTracker: FC<LiveStepTrackerProps> = ({
  title = 'Execution Plan',
  steps,
  initiallyExpanded = true,
  className,
  compact = false,
  onToggleExpand
}) => {
  const [expanded, setExpanded] = useState(initiallyExpanded)
  const headerId = useId()
  const contentId = useId()

  const { total, completed, running, percent, isAllDone, isActive } = useMemo(() => {
    const totalCount = steps.length
    const completedCount = steps.filter(s => s.status === 'completed').length
    const runningCount = steps.filter(s => s.status === 'running').length
    const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0
    return {
      total: totalCount,
      completed: completedCount,
      running: runningCount,
      percent: progressPercent,
      isAllDone: totalCount > 0 && completedCount === totalCount,
      isActive: runningCount > 0
    }
  }, [steps])

  if (steps.length === 0) {
    return null
  }

  const handleToggle = () => {
    const next = !expanded
    setExpanded(next)
    onToggleExpand?.(next)
  }

  return (
    <section
      aria-labelledby={headerId}
      className={cn(
        'w-full max-w-full rounded-xl border border-white/5 bg-[#131418]/90 overflow-hidden shadow-sm backdrop-blur-sm transition-all',
        className
      )}
      data-slot="live-step-tracker"
    >
      <button
        aria-controls={contentId}
        aria-expanded={expanded}
        className={cn(
          'flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left transition-colors hover:bg-white/[0.02]',
          compact ? 'py-1.5' : 'py-2'
        )}
        id={headerId}
        onClick={handleToggle}
        type="button"
      >
        <div className="flex min-w-0 items-center gap-2">
          {isActive ? (
            <Loader2 aria-hidden="true" className="size-3.5 text-emerald-400 animate-spin shrink-0" />
          ) : isAllDone ? (
            <CheckCircle2 aria-hidden="true" className="size-3.5 text-emerald-500 shrink-0" />
          ) : (
            <CircleIcon aria-hidden="true" className="size-3.5 text-muted-foreground/45 shrink-0" />
          )}
          <span className="truncate text-[0.8125rem] font-medium text-foreground/90">{title}</span>
          <span className="shrink-0 font-mono text-[0.6875rem] text-muted-foreground/60">
            {completed}/{total} ({percent}%)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'size-3.5 text-muted-foreground/50 transition-transform duration-200',
              !expanded && '-rotate-90'
            )}
          />
        </div>
      </button>

      <div
        aria-hidden="true"
        className="h-[2px] w-full bg-white/5 overflow-hidden"
      >
        <div
          className={cn(
            'h-full transition-all duration-300',
            isAllDone ? 'bg-emerald-500' : 'bg-emerald-400'
          )}
          style={{ width: `${percent}%` }}
        />
      </div>

      {expanded && (
        <ul
          aria-labelledby={headerId}
          className="flex flex-col gap-1 px-3 py-2 border-t border-white/5"
          id={contentId}
          role="list"
        >
          {steps.map(step => (
            <li
              className="flex items-start gap-2 min-w-0 py-0.5 text-left"
              data-status={step.status}
              key={step.id}
            >
              {renderStatusIcon(step.status)}
              <div className="flex min-w-0 flex-1 flex-col">
                <span
                  className={cn(
                    'truncate text-[0.75rem] leading-snug',
                    step.status === 'completed' && 'text-muted-foreground/75 line-through decoration-white/20',
                    step.status === 'running' && 'font-medium text-foreground',
                    step.status === 'pending' && 'text-muted-foreground/55',
                    step.status === 'failed' && 'text-rose-300/90 font-medium',
                    step.status === 'cancelled' && 'text-muted-foreground/35 line-through'
                  )}
                >
                  {step.label}
                </span>
                {step.detail && (
                  <span className="truncate font-mono text-[0.6875rem] text-muted-foreground/40 mt-0.5">
                    {step.detail}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
