import { isReasoningEffort } from '@zavorth/shared'

import { translateNow } from '@/i18n'
import {
  decideReasoningEffort,
  type ReasoningEffortDecision,
  reasoningEffortLabel
} from '@/lib/reasoning-effort'
import { persistentAtom } from '@/lib/persisted'
import { normalize } from '@/lib/text'

import { notify } from './notifications'

// Reasoning-effort governance: every pick (menu edit or preset restore) goes
// through `governReasoningEffort`, which clamps to the user's cap, explains
// the verdict, and leaves a durable receipt. Renderer storage is the durable
// layer; no backend RPC invented.

const CAP_KEY = 'zavorth.reasoning.effort_cap'
const RECEIPT_KEY = 'zavorth.reasoning.effort_receipt'
const LOG_KEY = 'zavorth.reasoning.effort_decision_log'
const LOG_CAP = 200

/** '' means no cap; anything else must be a real level on the shared scale. */
export const $reasoningEffortCap = persistentAtom<string>(CAP_KEY, '', {
  decode: raw => (isReasoningEffort(normalize(raw)) ? normalize(raw) : ''),
  encode: value => value || null
})

/** Set the global effort cap ('' or an unrecognized value clears it). */
export function setReasoningEffortCap(cap: string): void {
  const value = normalize(cap)

  $reasoningEffortCap.set(isReasoningEffort(value) ? value : '')
}

/** Bounded, copyable snapshot of the latest governed decision. */
export interface ReasoningEffortDecisionReceipt {
  version: 'reasoning-effort/v1'
  decidedAt: string
  requested: string
  applied: string
  reason: ReasoningEffortDecision['reason']
  cap: string
}

function persistJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* Non-fatal: an audited receipt must never break the pick itself. */
  }
}

export function readReasoningEffortReceipt(): null | ReasoningEffortDecisionReceipt {
  try {
    const raw = localStorage.getItem(RECEIPT_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null

    return typeof parsed === 'object' && parsed !== null ? (parsed as ReasoningEffortDecisionReceipt) : null
  } catch {
    return null
  }
}

export function readReasoningEffortDecisionLog(): ReasoningEffortDecisionReceipt[] {
  try {
    const raw = localStorage.getItem(LOG_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : null

    return Array.isArray(parsed)
      ? (parsed as ReasoningEffortDecisionReceipt[]).filter(entry => typeof entry === 'object' && entry !== null)
      : []
  } catch {
    return []
  }
}

/** Decide + record in one call so a receipt can never disagree with the
 *  value the session actually received. */
export function governReasoningEffort(requested: string, defaultEffort?: string): ReasoningEffortDecision {
  const decision = decideReasoningEffort(requested, { cap: $reasoningEffortCap.get(), defaultEffort })

  const receipt: ReasoningEffortDecisionReceipt = {
    version: 'reasoning-effort/v1',
    decidedAt: new Date().toISOString(),
    requested: decision.requested,
    applied: decision.applied,
    reason: decision.reason,
    cap: decision.cap
  }

  persistJson(RECEIPT_KEY, receipt)
  persistJson(LOG_KEY, [...readReasoningEffortDecisionLog(), receipt].slice(-LOG_CAP))

  return decision
}

/** Explain a governed verdict to the user. Silent when nothing changed. */
export function notifyReasoningEffortAdjusted(decision: ReasoningEffortDecision): void {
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
