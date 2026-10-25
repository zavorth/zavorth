import { useStore } from '@nanostores/react'
import type { FC } from 'react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Activity, AlertTriangle, Check, Layers3, RefreshCw, Zap } from '@/lib/icons'
import { cn } from '@/lib/utils'
import {
  $doctorReportModalState,
  autoOptimizeContext,
  closeDoctorReport,
  type ContextDoctorIssue
} from '@/store/context-doctor'

export const DoctorReportModal: FC = () => {
  const modalState = useStore($doctorReportModalState)
  const [optimizing, setOptimizing] = useState(false)

  if (!modalState.isOpen || !modalState.report) {
    return null
  }

  const { report, isSkillDoctorOnly } = modalState
  const isHealthy = report.healthScore >= 90
  const isModerate = report.healthScore >= 70 && report.healthScore < 90

  const handleOptimize = () => {
    setOptimizing(true)
    try {
      autoOptimizeContext(report.sessionId)
    } finally {
      setOptimizing(false)
    }
  }

  return (
    <Dialog onOpenChange={open => !open && closeDoctorReport()} open={modalState.isOpen}>
      <DialogContent className="max-w-xl p-0 overflow-hidden bg-[#12141a] border-white/10 text-foreground">
        <DialogHeader className="p-5 pb-4 border-b border-white/5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Activity className="size-4" />
            </div>
            <div>
              <DialogTitle className="text-sm font-semibold tracking-tight text-foreground">
                {isSkillDoctorOnly ? 'Skill Library Diagnostic' : 'Context & Rules Health Doctor'}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Session {report.sessionId.slice(0, 12)} | Automated analysis of token drain, rules, and skill overhead
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-5 flex flex-col gap-4 max-h-[60vh] overflow-y-auto">
          {/* Health Score Overview */}
          <div className="p-4 rounded-xl bg-white/[0.03] border border-white/5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-muted-foreground">Context Health Score</span>
              <span
                className={cn(
                  'font-semibold tabular-nums text-sm',
                  isHealthy ? 'text-emerald-400' : isModerate ? 'text-amber-400' : 'text-rose-400'
                )}
              >
                {report.healthScore}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-300',
                  isHealthy ? 'bg-emerald-400' : isModerate ? 'bg-amber-400' : 'bg-rose-400'
                )}
                style={{ width: `${Math.max(5, report.healthScore)}%` }}
              />
            </div>
          </div>

          {/* Metrics Grid */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
                <Layers3 className="size-3" />
                <span>Static Drain</span>
              </div>
              <span className="text-xs font-semibold text-foreground tabular-nums">
                {report.staticInstructionTokens.toLocaleString()} tokens
              </span>
              <span className="text-[0.625rem] text-muted-foreground">
                {report.tokenDrainPercentage}% per turn
              </span>
            </div>

            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
                <AlertTriangle className="size-3" />
                <span>Unused Skills</span>
              </div>
              <span className="text-xs font-semibold text-foreground tabular-nums">
                {report.unusedSkillsCount} of {report.activeSkillsCount}
              </span>
              <span className="text-[0.625rem] text-muted-foreground">
                Idle capabilities
              </span>
            </div>

            <div className="p-3 rounded-lg bg-white/[0.02] border border-white/5 flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-[0.6875rem] text-emerald-400">
                <Zap className="size-3" />
                <span>Potential Gain</span>
              </div>
              <span className="text-xs font-semibold text-emerald-300 tabular-nums">
                +{report.optimizationSavings.toLocaleString()} tokens
              </span>
              <span className="text-[0.625rem] text-emerald-400/80">
                via Auto-Prune
              </span>
            </div>
          </div>

          {/* Issues List */}
          <div className="flex flex-col gap-2">
            <span className="text-[0.6875rem] uppercase tracking-wider font-semibold text-muted-foreground">
              Detected Diagnostic Items ({report.issues.length})
            </span>
            <div className="flex flex-col gap-2">
              {report.issues.map((issue: ContextDoctorIssue) => (
                <div
                  className="p-3 rounded-lg bg-white/[0.02] border border-white/5 flex items-start justify-between gap-3"
                  key={issue.id}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'px-1.5 py-0.5 rounded text-[0.625rem] font-medium tracking-wide uppercase',
                          issue.severity === 'high'
                            ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                            : issue.severity === 'medium'
                              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                              : 'bg-white/10 text-muted-foreground border border-white/10'
                        )}
                      >
                        {issue.severity}
                      </span>
                      <span className="text-xs font-medium text-foreground">{issue.title}</span>
                    </div>
                    <p className="text-[0.6875rem] text-muted-foreground leading-relaxed">
                      {issue.description}
                    </p>
                  </div>
                  <span className="shrink-0 text-[0.6875rem] font-medium text-rose-300 tabular-nums bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/20">
                    -{issue.tokenImpact} tokens
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter className="p-4 px-5 border-t border-white/5 bg-white/[0.01] flex items-center justify-between gap-3">
          <Button
            className="text-xs h-8"
            onClick={closeDoctorReport}
            variant="ghost"
          >
            Dismiss
          </Button>
          <Button
            className={cn(
              'text-xs h-8 gap-1.5 transition-all',
              report.applied
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs'
            )}
            disabled={report.applied || optimizing}
            onClick={handleOptimize}
          >
            {report.applied ? (
              <>
                <Check className="size-3.5" />
                <span>Context Optimized</span>
              </>
            ) : optimizing ? (
              <>
                <RefreshCw className="size-3.5 animate-spin" />
                <span>Pruning Overhead...</span>
              </>
            ) : (
              <>
                <Zap className="size-3.5" />
                <span>Optimize Automatically</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
