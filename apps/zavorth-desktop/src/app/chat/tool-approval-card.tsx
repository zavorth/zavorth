import React from 'react'

import type { ToolApprovalDecision, ToolApprovalRequest } from '@/domain/session'
import { useI18n } from '@/i18n'
import { AlertTriangle, Check, ShieldLock, Terminal, X } from '@/lib/icons'

export interface ToolApprovalCardProps {
  readonly request: ToolApprovalRequest
  readonly onDecision: (decision: ToolApprovalDecision) => void
  readonly disabled?: boolean
}

export const ToolApprovalCard: React.FC<ToolApprovalCardProps> = ({
  request,
  onDecision,
  disabled = false
}) => {
  const { t } = useI18n()

  return (
    <div
      role="alertdialog"
      aria-labelledby={`tool-approval-${request.id}-title`}
      className="my-3 overflow-hidden rounded-xl border border-amber-500/30 bg-neutral-900/80 p-4 shadow-xl backdrop-blur-md transition-all duration-200"
    >
      <div className="flex items-center justify-between border-b border-amber-500/20 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/10 text-amber-400">
            <ShieldLock className="h-4 w-4" />
          </div>
          <div>
            <h4
              id={`tool-approval-${request.id}-title`}
              className="text-xs font-semibold tracking-wide text-amber-200 uppercase"
            >
              {t.governance.toolApproval.authorizationRequired}
            </h4>
            <span className="text-[11px] text-neutral-400">{request.toolName}</span>
          </div>
        </div>

        {request.isDestructive && (
          <div className="flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-medium text-red-300">
            <AlertTriangle className="h-3 w-3" />
            <span>Destructive</span>
          </div>
        )}
      </div>

      <div className="mt-3 space-y-2.5">
        <p className="text-xs text-neutral-300">{request.description}</p>

        {request.command && (
          <div className="overflow-hidden rounded-lg border border-white/5 bg-black/40">
            <div className="flex items-center justify-between border-b border-white/5 px-3 py-1.5 text-[10px] text-neutral-400">
              <span className="flex items-center gap-1">
                <Terminal className="h-3 w-3" />
                {t.governance.toolApproval.commandPreview}
              </span>
            </div>
            <pre className="overflow-x-auto p-3 font-mono text-xs text-amber-300/90 selection:bg-amber-500/30">
              <code>{request.command}</code>
            </pre>
          </div>
        )}

        {request.diffPreview && (
          <div className="overflow-hidden rounded-lg border border-white/5 bg-black/30 p-2.5 font-mono text-[11px] text-neutral-300">
            <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap">{request.diffPreview}</pre>
          </div>
        )}

        <p className="text-[11px] text-neutral-400">
          {t.governance.toolApproval.stateModifyingWarning}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-white/5 pt-3">
        <button
          type="button"
          onClick={() => onDecision('deny')}
          disabled={disabled}
          className="flex items-center gap-1.5 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20 disabled:opacity-50"
        >
          <X className="h-3.5 w-3.5" />
          {t.governance.toolApproval.deny}
        </button>

        <button
          type="button"
          onClick={() => onDecision('once')}
          disabled={disabled}
          className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-neutral-200 transition-colors hover:bg-white/10 disabled:opacity-50"
        >
          {t.governance.toolApproval.allowOnce}
        </button>

        <button
          type="button"
          onClick={() => onDecision('session')}
          disabled={disabled}
          className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/20 disabled:opacity-50"
        >
          <Check className="h-3.5 w-3.5" />
          {t.governance.toolApproval.allowSession}
        </button>

        {request.allowPermanent && (
          <button
            type="button"
            onClick={() => onDecision('always')}
            disabled={disabled}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600/80 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-emerald-500 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            {t.governance.toolApproval.alwaysAllow}
          </button>
        )}
      </div>
    </div>
  )
}
