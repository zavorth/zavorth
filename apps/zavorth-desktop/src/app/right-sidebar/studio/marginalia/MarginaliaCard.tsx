import { Check, X, Users as User, Sparkles, CheckCheck } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useI18n } from '@/i18n'
import type { MarginaliaNote } from '@/domain/studio/marginalia'
import {
  applyMarginaliaProposal,
  rejectMarginaliaProposal,
  resolveMarginaliaNote
} from '@/store/studio-marginalia'

export interface MarginaliaCardProps {
  note: MarginaliaNote
  isActive?: boolean
  onSelect?: () => void
}

export function MarginaliaCard({
  note,
  isActive = false,
  onSelect
}: MarginaliaCardProps) {
  const { t } = useI18n()

  const handleApply = (e: React.MouseEvent) => {
    e.stopPropagation()
    applyMarginaliaProposal(note.id)
  }

  const handleReject = (e: React.MouseEvent) => {
    e.stopPropagation()
    rejectMarginaliaProposal(note.id)
  }

  const handleResolve = (e: React.MouseEvent) => {
    e.stopPropagation()
    resolveMarginaliaNote(note.id)
  }

  const isZavorth = note.author === 'zavorth'
  const isApplied = note.status === 'applied'
  const isRejected = note.status === 'rejected'
  const isResolved = note.status === 'resolved'

  return (
    <div
      onClick={onSelect}
      data-testid={`marginalia-card-${note.id}`}
      className={`group relative rounded-xl border transition-all cursor-pointer p-3 text-xs ${
        isActive
          ? 'border-cyan-500/50 bg-[#161a29]/95 shadow-lg shadow-cyan-950/30'
          : 'border-white/10 bg-[#10121d]/90 hover:border-white/20'
      }`}
    >
      {/* Header: Author, Target Element, Status */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <div
            className={`flex h-5 w-5 items-center justify-center rounded-md ${
              isZavorth
                ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                : 'bg-white/10 text-white/70'
            }`}
          >
            {isZavorth ? <Sparkles className="h-3 w-3" /> : <User className="h-3 w-3" />}
          </div>
          <span className="font-medium text-white/90">
            {isZavorth ? 'Zavorth' : 'You'}
          </span>
          <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-white/50">
            {note.anchor.elementTag}
          </span>
        </div>

        {/* Status chip */}
        <span
          className={`rounded-full px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider ${
            isApplied
              ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
              : isRejected
              ? 'border border-rose-500/30 bg-rose-500/10 text-rose-400'
              : isResolved
              ? 'border border-white/20 bg-white/5 text-white/50'
              : 'border border-cyan-500/30 bg-cyan-500/10 text-cyan-400'
          }`}
        >
          {isApplied
            ? t.studio?.marginaliaStatusApplied ?? 'Applied'
            : isRejected
            ? 'Rejected'
            : isResolved
            ? t.studio?.marginaliaStatusResolved ?? 'Resolved'
            : t.studio?.marginaliaStatusProposed ?? 'Proposed'}
        </span>
      </div>

      {/* Note Content / Instructions */}
      <p className="mt-2 text-white/80 leading-relaxed">{note.content}</p>

      {/* Coauthoring Proposal Before / After Diff */}
      {note.proposal && (
        <div className="mt-2.5 space-y-1.5 rounded-lg border border-white/5 bg-black/30 p-2 font-mono text-[10px]">
          <div className="text-[9px] text-white/40 uppercase tracking-wider">
            {note.proposal.summary}
          </div>
          <div className="rounded border border-rose-500/20 bg-rose-500/[0.05] p-1.5 text-rose-300">
            <span className="font-bold mr-1 text-rose-400">-</span>
            {note.proposal.beforeHtml}
          </div>
          <div className="rounded border border-emerald-500/20 bg-emerald-500/[0.05] p-1.5 text-emerald-300">
            <span className="font-bold mr-1 text-emerald-400">+</span>
            {note.proposal.afterHtml}
          </div>
        </div>
      )}

      {/* Action Controls */}
      <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-white/5 pt-2">
        {note.proposal && note.status === 'open' && (
          <>
            <button
              type="button"
              onClick={handleReject}
              title={t.studio?.marginaliaReject ?? 'Reject'}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/60 hover:bg-rose-500/10 hover:text-rose-400 transition-colors"
            >
              <X className="h-3 w-3" />
              <span>{t.studio?.marginaliaReject ?? 'Reject'}</span>
            </button>
            <button
              type="button"
              onClick={handleApply}
              title={t.studio?.marginaliaAccept ?? 'Accept Proposal'}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white shadow hover:bg-emerald-500 transition-colors"
            >
              <Check className="h-3 w-3" />
              <span>{t.studio?.marginaliaAccept ?? 'Accept'}</span>
            </button>
          </>
        )}

        {(!note.proposal || isApplied) && !isResolved && (
          <button
            type="button"
            onClick={handleResolve}
            title={t.studio?.marginaliaResolve ?? 'Resolve Note'}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/60 hover:bg-white/10 hover:text-white transition-colors"
          >
            <CheckCheck className="h-3 w-3" />
            <span>{t.studio?.marginaliaResolve ?? 'Resolve'}</span>
          </button>
        )}
      </div>
    </div>
  )
}
