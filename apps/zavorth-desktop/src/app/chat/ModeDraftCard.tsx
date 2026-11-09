import { useStore } from '@nanostores/react'
import { Check, CheckCircle2, ShieldLock as ShieldCheck, Wrench, X, Loader2, Sparkles, ShieldAlert } from '@/lib/icons'
import { AnimatedIcon } from '@/components/ui/animated-icon'
import { useI18n } from '@/i18n'
import {
  $activeModeDraft,
  $isDraftActivating,
  approveAndActivateMode,
  discardModeDraft,
  type ModeDraftSpec
} from '@/store/modes'

export interface ModeDraftCardProps {
  draft?: ModeDraftSpec | null
  onApproved?: () => void
  onDiscarded?: () => void
}

export function ModeDraftCard({
  draft: propDraft,
  onApproved,
  onDiscarded
}: ModeDraftCardProps) {
  const storeDraft = useStore($activeModeDraft)
  const isActivating = useStore($isDraftActivating)
  const { t } = useI18n()

  const draft = propDraft ?? storeDraft
  if (!draft) return null

  const handleApprove = async () => {
    await approveAndActivateMode(draft)
    onApproved?.()
  }

  const handleDiscard = () => {
    discardModeDraft()
    onDiscarded?.()
  }

  const tierColor =
    draft.securityTier === 'read-only'
      ? 'border-emerald-500/30 text-emerald-400 bg-emerald-500/10'
      : draft.securityTier === 'workspace'
      ? 'border-blue-500/30 text-blue-400 bg-blue-500/10'
      : 'border-amber-500/30 text-amber-400 bg-amber-500/10'

  return (
    <div
      data-testid="mode-draft-card"
      className="relative my-3 overflow-hidden rounded-2xl border border-white/10 bg-[#0f111a]/95 p-5 shadow-2xl backdrop-blur-xl transition-all"
    >
      {/* Top ambient highlight line */}
      <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-cyan-500/40 to-transparent" />

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-500/20 bg-cyan-500/10 text-cyan-400">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white/95 text-base">{draft.name}</span>
              <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[11px] text-white/60">
                {draft.id}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-1">
              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider ${tierColor}`}>
                <ShieldCheck className="h-3 w-3" />
                {draft.securityTier}
              </span>
              <span className="text-[11px] text-white/40">
                extends {draft.extendsMode}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDiscard}
          title={t.modes?.discardDraft ?? 'Discard Draft'}
          className="rounded-lg p-1.5 text-white/40 hover:bg-white/10 hover:text-white transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Plain Language Summary */}
      <div className="mt-4 rounded-xl border border-white/5 bg-white/[0.02] p-3 text-sm text-white/80 leading-relaxed">
        {draft.plainSummary}
      </div>

      {/* Capabilities Breakdown */}
      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {/* Allowed */}
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.03] p-3">
          <div className="flex items-center gap-1.5 font-medium text-emerald-400 mb-2">
            <Check className="h-3.5 w-3.5" />
            <span>{t.modes?.allowedCapabilities ?? 'Allowed Capabilities'}</span>
          </div>
          <ul className="space-y-1 text-white/70">
            {draft.allowedCapabilities.map((cap: string) => (
              <li key={cap} className="flex items-center gap-2">
                <span className="h-1 w-1 rounded-full bg-emerald-400" />
                <span className="font-mono text-[11px]">{cap}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Prohibited */}
        <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.03] p-3">
          <div className="flex items-center gap-1.5 font-medium text-rose-400 mb-2">
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>{t.modes?.prohibitedCapabilities ?? 'Prohibited Operations'}</span>
          </div>
          <ul className="space-y-1 text-white/70">
            {draft.prohibitedCapabilities.map((cap: string) => (
              <li key={cap} className="flex items-center gap-2">
                <span className="h-1 w-1 rounded-full bg-rose-400" />
                <span className="font-mono text-[11px]">{cap}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Tools Attached */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="flex items-center gap-1 text-[11px] font-medium text-white/40 mr-1">
          <Wrench className="h-3 w-3" />
          {t.modes?.tools ?? 'Tools'}:
        </span>
        {draft.tools.map((tool: string) => (
          <span
            key={tool}
            className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[10px] text-white/70"
          >
            {tool}
          </span>
        ))}
      </div>

      {/* Action Footer */}
      <div className="mt-5 flex items-center justify-end gap-3 border-t border-white/10 pt-4">
        <button
          type="button"
          onClick={handleDiscard}
          disabled={isActivating}
          className="rounded-xl px-3 py-1.5 text-xs text-white/60 hover:bg-white/5 hover:text-white transition-colors"
        >
          {t.modes?.discardDraft ?? 'Discard Draft'}
        </button>

        <button
          type="button"
          onClick={handleApprove}
          disabled={isActivating}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 font-medium text-xs text-white shadow-lg shadow-emerald-950/50 hover:brightness-110 active:scale-95 transition-all disabled:opacity-50"
        >
          {isActivating ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{t.modes?.activating ?? 'Activating...'}</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{t.modes?.approveAndActivate ?? 'Approve & Activate'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  )
}
