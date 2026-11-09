import { isReasoningEffort } from '@zavorth/shared'

import { translateNow } from '@/i18n'
import { decideReasoningEffort, type ReasoningEffortGovernedDecision, reasoningEffortLabel } from '@/lib/reasoning-effort'
import { persistentAtom } from '@/lib/persisted'
import { normalize } from '@/lib/text'

import { notify } from './notifications'

// Reasoning-effort cap: the ENGINE owns the law (runtime-side clamp + proof
// receipts). This store is the desktop's mirror of the profile preference —
// the picker edits it, the controller pushes it through config.set, and the
// shared law PREVIEWS verdicts so a capped pick explains itself with a toast.
// The desktop never enforces and never records.

const CAP_KEY = 'zavorth.reasoning.effort_cap'

/** '' mirrors "no cap"; anything else must be a real level on the shared ladder. */
export const $reasoningEffortCap = persistentAtom<string>(CAP_KEY, '', {
  decode: raw => (isReasoningEffort(normalize(raw)) ? normalize(raw) : ''),
  encode: value => value || null
})

/** Set the mirrored cap ('' or an unrecognized value clears it). */
export function setReasoningEffortCap(cap: string): void {
  const value = normalize(cap)

  $reasoningEffortCap.set(isReasoningEffort(value) ? value : '')
}

/**
 * Preview the engine's verdict for a pick using the mirrored cap — same law
 * the runtime enforces, so the toast tells the user exactly what will happen.
 */
export function previewReasoningEffortDecision(requested: string, defaultEffort?: string): ReasoningEffortGovernedDecision {
  return decideReasoningEffort(requested, { cap: $reasoningEffortCap.get(), defaultEffort })
}

/** Explain a governed verdict to the user. Silent when nothing changed. */
export function notifyReasoningEffortAdjusted(decision: ReasoningEffortGovernedDecision): void {
  if (decision.reason === 'as-requested') {
    return
  }

  notify({
    kind: 'info',
    message:
      decision.reason === 'capped'
        ? translateNow('shell.modelOptions.effortCappedTo', reasoningEffortLabel(decision.applied))
        : translateNow('shell.modelOptions.effortResetTo', reasoningEffortLabel(decision.applied)),
    title: translateNow('shell.modelOptions.effortAdjusted')
  })
}
