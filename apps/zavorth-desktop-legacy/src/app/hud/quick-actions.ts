/**
 * HUD quick actions — the model behind the one-tap controls.
 *
 * Pure and adapter-driven on purpose: the HUD shell owns real wiring (stores,
 * gateway, focus bus) and hands it in as adapters, so the enable/disable logic
 * and the run() delegation are provable without Electron, a gateway, or React
 * (see quick-actions.test.ts).
 *
 * Honesty rules the row. A control that cannot do the thing it says is
 * disabled with a reason, never hidden and never a dead click:
 *
 * - steer    focuses the composer, which IS the steer surface while a turn
 *            runs (its busy submit routes Enter through session.redirect /
 *            session.steer — see use-composer-submit). Parking the caret
 *            there is the whole affordance; the HUD has no separate steer
 *            input of its own.
 * - approve  answers the active session's pending approval once, through the
 *            same store path the approval card uses (answerApproval →
 *            clearApprovalRequest → replayPendingApproval).
 * - pause    interrupts the live turn (session.interrupt) — the real
 *            pause/cancel primitive this backend exposes. The transcript and
 *            queue survive; the turn stops.
 * - rewind   stays DISABLED with a reason: the only real rewind is
 *            per-message (a bubble's restore/regenerate plans a truncate), and
 *            a targetless one-tap would have to invent — and destructively
 *            guess — which message to cut back to. No backend is invented for
 *            it (see section 12.7 of the state document).
 * - mute     flips spoken replies: stop the live read-aloud and the
 *            persisted auto-speak preference (voice-prefs), the same toggle
 *            the composer's voice menu exposes.
 */

import type { ApprovalRequest } from '@/store/prompts'

export type HudQuickActionId = 'approve' | 'mute' | 'pause' | 'rewind' | 'steer'

/** Keys into the `hud.actions` i18n section — button labels. */
export type HudQuickActionLabelKey = HudQuickActionId | 'unmute'

/** Keys into the `hud.reasons` i18n section — the honest "why not" tooltip. */
export type HudQuickActionReasonKey = 'idleTurn' | 'nothingToApprove' | 'rewindUnavailable' | 'turnParked'

export interface HudQuickAction {
  id: HudQuickActionId
  labelKey: HudQuickActionLabelKey
  /** Whether the control is actionable right now. */
  enabled: () => boolean
  /** i18n key (hud.reasons.*) shown while disabled; null when always enabled. */
  reasonIfDisabled: HudQuickActionReasonKey | null
  run: () => Promise<void>
}

export interface HudQuickActionAdapters {
  /** A live turn is streaming/working in the HUD's session. */
  isTurnLive: () => boolean
  /** The turn is parked on a prompt typing cannot answer (approval/sudo/secret). */
  isTurnParked: () => boolean
  /** The active session's pending approval, or null. */
  pendingApproval: () => ApprovalRequest | null
  /** Whether spoken replies are currently muted. */
  isMuted: () => boolean
  /** Put the caret in the composer — the steer entry point. */
  focusComposer: () => void
  /** Answer the given pending approval once and clear it. */
  approvePending: (request: ApprovalRequest) => Promise<void>
  /** Interrupt the live turn. */
  interruptTurn: () => Promise<void>
  /** Flip the spoken-replies mute. */
  toggleMute: () => Promise<void>
}

/**
 * Build the row's actions from the current state. Cheap and pure — the row
 * rebuilds it on each relevant store change so labels (mute ⇄ unmute) and
 * enabled states can never go stale.
 */
export function hudQuickActions(adapters: HudQuickActionAdapters): HudQuickAction[] {
  const live = adapters.isTurnLive()
  const parked = adapters.isTurnParked()
  const approval = adapters.pendingApproval()

  return [
    {
      id: 'steer',
      labelKey: 'steer',
      // Parked prompts (approval/sudo/secret) own the turn: text queues, it
      // cannot reach the model, so pointing at the composer would lie.
      enabled: () => live && !parked,
      reasonIfDisabled: parked ? 'turnParked' : 'idleTurn',
      run: async () => {
        adapters.focusComposer()
      }
    },
    {
      id: 'approve',
      labelKey: 'approve',
      enabled: () => approval !== null,
      reasonIfDisabled: 'nothingToApprove',
      run: async () => {
        // The adapter re-guards "still pending" itself; a null approval here
        // means the turn changed between build and click and is a no-op.
        if (approval) {
          await adapters.approvePending(approval)
        }
      }
    },
    {
      id: 'pause',
      labelKey: 'pause',
      enabled: () => live,
      reasonIfDisabled: 'idleTurn',
      run: () => adapters.interruptTurn()
    },
    {
      id: 'rewind',
      labelKey: 'rewind',
      // There is no targetless rewind to wire: the real one names a message
      // (planRestore/planReload on a transcript bubble), and a quick action
      // has no message to name. Disabled-with-reason beats a destructive
      // guess; the tooltip points at the real affordance.
      enabled: () => false,
      reasonIfDisabled: 'rewindUnavailable',
      run: async () => {
        // Unreachable while enabled() is constant false — kept a guarded
        // no-op so the model stays uniform for every row consumer.
      }
    },
    {
      id: 'mute',
      labelKey: adapters.isMuted() ? 'unmute' : 'mute',
      enabled: () => true,
      reasonIfDisabled: null,
      run: () => adapters.toggleMute()
    }
  ]
}
