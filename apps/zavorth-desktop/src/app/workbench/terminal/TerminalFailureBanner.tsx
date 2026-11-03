import { AlertTriangle, X, Zap, FileCode as FileCode2 } from '@/lib/icons'
import { IconSparkles } from '@tabler/icons-react'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useCallback } from 'react'
import { useStore } from '@nanostores/react'

import { Button } from '@/components/ui/button'
import { useI18n } from '@/i18n'
import { cn } from '@/lib/utils'
import type { TerminalFailure } from '@/domain/workbench/terminal/TerminalFailureTypes'
import { $activeTerminalFailure, $isAutoHealing, dismissTerminalFailure, triggerAutoHeal } from '@/store/terminal-auto-heal'

interface TerminalFailureBannerProps {
  failure?: TerminalFailure | null
  onFixError?: (failure: TerminalFailure) => void
  onDismiss?: () => void
  className?: string
}

export function TerminalFailureBanner({
  className,
  failure: propFailure,
  onDismiss,
  onFixError
}: TerminalFailureBannerProps) {
  const { t } = useI18n()
  const w = t.workbench ?? {
    terminalFailureIntercepted: 'Erro interceptado no terminal',
    autoHealing: 'Auto-recuperando...',
    fixErrorWithZavorth: 'Corrigir com Zavorth',
    dismissFailure: 'Dispensar'
  }

  const storeFailure = useStore($activeTerminalFailure)
  const isAutoHealing = useStore($isAutoHealing)

  const activeFailure = propFailure !== undefined ? propFailure : storeFailure

  const handleFix = useCallback(() => {
    if (!activeFailure) return

    if (onFixError) {
      onFixError(activeFailure)
    } else {
      void triggerAutoHeal(activeFailure)
    }
  }, [activeFailure, onFixError])

  const handleDismiss = useCallback(() => {
    if (onDismiss) {
      onDismiss()
    } else {
      dismissTerminalFailure()
    }
  }, [onDismiss])

  if (!activeFailure) {
    return null
  }

  const primaryFile = activeFailure.relevantFiles?.[0]

  return (
    <div
      className={cn(
        'relative flex w-full items-center justify-between gap-3 border-y border-amber-500/30 bg-amber-950/60 px-3.5 py-1.5 shadow-[0_4px_24px_rgba(245,158,11,0.12)] backdrop-blur-xl transition-all select-none',
        className
      )}
      role="alert"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
        <div className="flex size-5 shrink-0 items-center justify-center rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/30">
          <AnimatedIcon name="AlertTriangle" animated className="size-3" />
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-2 truncate text-xs">
          <span className="font-semibold text-amber-200 shrink-0">
            {w.terminalFailureIntercepted ?? 'Erro detectado'}:
          </span>
          <span className="truncate text-slate-200 font-mono text-[0.6875rem]">
            {activeFailure.errorSummary}
          </span>

          {primaryFile && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-sm bg-white/[0.05] px-1.5 py-0.5 font-mono text-[0.625rem] text-amber-300/90 border border-white/[0.08]">
              <FileCode2 className="size-2.5" />
              <span className="truncate max-w-40">{primaryFile}</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          className="h-6 gap-1.5 border border-amber-500/40 bg-amber-500/20 px-2.5 text-[0.6875rem] font-semibold text-amber-200 hover:bg-amber-500/30 shadow-xs cursor-pointer"
          disabled={isAutoHealing}
          onClick={handleFix}
          size="sm"
        >
          {isAutoHealing ? (
            <IconSparkles className="size-3 animate-spin text-amber-300" />
          ) : (
            <Zap className="size-3 text-amber-400 fill-amber-400" />
          )}
          <span>{isAutoHealing ? (w.autoHealing ?? 'Auto-healing...') : (w.fixErrorWithZavorth ?? 'Fix with Zavorth')}</span>
        </Button>

        <Button
          aria-label={w.dismissFailure ?? 'Dismiss'}
          className="size-5 p-0 text-slate-400 hover:text-slate-100 cursor-pointer"
          onClick={handleDismiss}
          size="sm"
          variant="ghost"
        >
          <X className="size-3" />
        </Button>
      </div>
    </div>
  )
}
