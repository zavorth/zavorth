/**
 * The HUD's control cluster: a compact status strip (live subagents, current
 * reasoning effort) above the quick-action buttons (steer / approve / pause /
 * rewind / mute) and the two persistent toggles — the transcript privacy mask
 * and the always-on-top opt-in.
 *
 * Rendered by the shell, OUTSIDE the wired chat pane, on purpose: the pane
 * tree must not re-render for HUD chrome, and these controls must stay
 * reachable even while the band behind them is a click-through ghost. Every
 * action routes to real behavior through the adapter model (quick-actions.ts)
 * — the wiring below is thin glue over the same store paths the approval
 * card, the composer Stop, and the voice menu already use.
 */

import { useStore } from '@nanostores/react'
import { useMemo, type MouseEvent, type ReactElement } from 'react'

import { markSessionRecentlyInterrupted } from '@/app/session/hooks/use-prompt-actions/utils'
import { Codicon } from '@/components/ui/codicon'
import { useI18n } from '@/i18n'
import { triggerHaptic } from '@/lib/haptics'
import { reasoningEffortLabel } from '@/lib/reasoning-effort'
import { stopVoicePlayback } from '@/lib/voice-playback'
import { $hudAlwaysOnTop, setHudAlwaysOnTop } from '@/store/hud-always-on-top'
import { $hudRedactTranscript, setHudRedactTranscript } from '@/store/hud-privacy'
import { $gateway } from '@/store/gateway'
import { notifyError } from '@/store/notifications'
import {
  $activeSessionAwaitingInput,
  $approvalRequest,
  answerApproval,
  type ApprovalRequest,
  clearApprovalRequest,
  replayPendingApproval,
  sessionApprovalRequests
} from '@/store/prompts'
import { ambientRequestFor } from '@/store/session-gone-latch'
import { $activeSessionId, $busy, $currentReasoningEffort } from '@/store/session'
import { requestForOwnedSession } from '@/store/session-states'
import { $subagentsBySession, activeSubagentCount } from '@/store/subagents'
import { $autoSpeakReplies, setAutoSpeakReplies } from '@/store/voice-prefs'

import { requestComposerFocus } from '../chat/composer/focus'
import { hudQuickActions, type HudQuickAction, type HudQuickActionLabelKey } from './quick-actions'

/** Codicon per label (mute ⇄ unmute swap icons with the state). */
const ACTION_ICONS: Record<HudQuickActionLabelKey, string> = {
  approve: 'check',
  mute: 'mute',
  pause: 'debug-pause',
  rewind: 'history',
  steer: 'compass',
  unmute: 'unmute'
}

/** Answer the pending approval once — the card's own sendApproval sequence. */
async function approvePendingApproval(request: ApprovalRequest, disconnected: string): Promise<void> {
  const gateway = $gateway.get()

  if (!gateway) {
    throw new Error(disconnected)
  }

  // Still-pending guard, mirroring the approval card: a request the card (or
  // another surface) already resolved must not be answered twice.
  if (!sessionApprovalRequests(request.sessionId).get().some(item => item.requestId === request.requestId)) {
    return
  }

  await answerApproval(gateway, request, 'once')
  triggerHaptic('submit')
  clearApprovalRequest(request.sessionId, request.requestId)
  void replayPendingApproval(gateway, request.sessionId).catch(() => undefined)
}

/** Interrupt the HUD session's live turn — the backend's pause/cancel path. */
async function interruptActiveTurn(disconnected: string): Promise<void> {
  const sessionId = $activeSessionId.get()

  if (!sessionId) {
    return
  }

  const gateway = $gateway.get()

  if (!gateway) {
    throw new Error(disconnected)
  }

  // Leave the same mark the surface's Stop path leaves: the gateway winds down
  // slower than the renderer, and an immediate edit/resend must keep
  // interrupt-first instead of racing a 4009 busy rejection.
  markSessionRecentlyInterrupted(sessionId)
  await requestForOwnedSession<unknown>(sessionId, ambientRequestFor(gateway), 'session.interrupt', {
    session_id: sessionId
  })
}

/** Flip spoken replies: muting also stops audio already mid-read. */
async function toggleSpokenReplies(): Promise<void> {
  if ($autoSpeakReplies.get()) {
    stopVoicePlayback()
    await setAutoSpeakReplies(false)

    return
  }

  await setAutoSpeakReplies(true)
}

export function HudQuickActionsCluster(): ReactElement {
  const { t } = useI18n()
  const busy = useStore($busy)
  const awaiting = useStore($activeSessionAwaitingInput)
  const approval = useStore($approvalRequest)
  const autoSpeak = useStore($autoSpeakReplies)
  const redact = useStore($hudRedactTranscript)
  const pinned = useStore($hudAlwaysOnTop)
  const subagentsBySession = useStore($subagentsBySession)
  const activeSessionId = useStore($activeSessionId)
  const effort = useStore($currentReasoningEffort)

  const disconnected = t.assistant.approval.gatewayDisconnected

  const actions = useMemo(
    () =>
      hudQuickActions({
        isTurnLive: () => busy,
        isTurnParked: () => awaiting,
        pendingApproval: () => approval,
        isMuted: () => !autoSpeak,
        focusComposer: () => requestComposerFocus('active'),
        approvePending: request => approvePendingApproval(request, disconnected),
        interruptTurn: () => interruptActiveTurn(disconnected),
        toggleMute: toggleSpokenReplies
      }),
    [approval, autoSpeak, awaiting, busy, disconnected]
  )

  const runAction = (action: HudQuickAction) => (event: MouseEvent<HTMLButtonElement>) => {
    // The shell's own pointer listeners must not read a control click as a
    // let-go of the composer (the gesture that re-arms the band hold).
    event.stopPropagation()
    void action.run().catch(error => notifyError(error, t.hud.failed))
  }

  const togglePin = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    void setHudAlwaysOnTop(!pinned).catch(error => notifyError(error, t.hud.failed))
  }

  const toggleRedact = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation()
    setHudRedactTranscript(!redact)
  }

  const subagentCount = activeSessionId ? activeSubagentCount(subagentsBySession[activeSessionId] ?? []) : 0
  const effortLabel = reasoningEffortLabel(effort)

  return (
    <div aria-label={t.hud.quickActionsLabel} data-hud-actions="">
      {(subagentCount > 0 || effortLabel) && (
        <div data-hud-status="">
          {subagentCount > 0 && (
            <span data-hud-status-subagents="">{t.hud.status.subagents(subagentCount)}</span>
          )}
          {effortLabel && <span data-hud-status-effort="">{t.hud.status.effort(effortLabel)}</span>}
        </div>
      )}
      <div data-hud-actions-row="" role="group">
        {actions.map(action => {
          const enabled = action.enabled()
          const label = t.hud.actions[action.labelKey]
          const reason = enabled ? null : action.reasonIfDisabled ? t.hud.reasons[action.reasonIfDisabled] : null
          const title = reason ? `${label} — ${reason}` : label

          return (
            <button
              aria-label={title}
              aria-pressed={action.id === 'mute' ? !autoSpeak : undefined}
              disabled={!enabled}
              key={action.id}
              onClick={runAction(action)}
              title={title}
              type="button"
            >
              <Codicon name={ACTION_ICONS[action.labelKey]} />
            </button>
          )
        })}
        <button
          aria-label={t.hud.redact}
          aria-pressed={redact}
          onClick={toggleRedact}
          title={redact ? `${t.hud.redact} — ${t.hud.redactOn}` : t.hud.redact}
          type="button"
        >
          <Codicon name={redact ? 'eye-closed' : 'eye'} />
        </button>
        <button
          aria-label={t.hud.pin}
          aria-pressed={pinned}
          onClick={togglePin}
          title={pinned ? `${t.hud.pin} — ${t.hud.pinned}` : t.hud.pin}
          type="button"
        >
          <Codicon name={pinned ? 'pinned' : 'pin'} />
        </button>
      </div>
    </div>
  )
}
