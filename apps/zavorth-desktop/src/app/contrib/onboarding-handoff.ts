import { useStore } from '@nanostores/react'
import { useEffect } from 'react'

import { PROMPT_SUBMIT_REQUEST_TIMEOUT_MS } from '@/api/client'
import type { useSessionActions } from '@/app/session/hooks/use-session-actions'
import { $setupCheckIn, watchFirstBuild } from '@/components/onboarding-chat/first-build'
import {
  $handoffError,
  $setupHandoff,
  $setupSession,
  buildFirstTaskSeedMessages,
  buildHandoffCompleteNote,
  firstTaskTitle,
  guideSourceConnectionId,
  readGuideHandoffReceipt,
  retrySetupHandoff,
  SETUP_PROFILE
} from '@/components/onboarding-chat/setup-profile'
import { showHandoffTour } from '@/components/onboarding-chat/signpost'
import { findGroupOfPane } from '@/components/pane-shell/tree/model'
import { $layoutTree, activateTreePane } from '@/components/pane-shell/tree/store'
import { toChatMessages } from '@/lib/chat-messages'
import { connectorTitle } from '@/lib/connector-tools'
import { isOnboardingEnabled } from '@/lib/onboarding-enabled'
import { requestGatewayForAgent } from '@/store/gateway'
import { dismissNotification, notify } from '@/store/notifications'
import { $onboardingAnswers } from '@/store/onboarding-answers'
import { beginOnboardingHandoff, completeOnboardingFlow } from '@/store/onboarding-gate'
import { $activeGatewayProfile, $newChatProfile, $newChatRoute, ensureGatewayAgent } from '@/store/profile'
import {
  $activeSessionId,
  $selectedStoredSessionId,
  forgetSessionOwnerHintsForSession,
  setActiveSessionId,
  setAwaitingResponse,
  setBusy,
  setSessionOwnerHint
} from '@/store/session'
import { patchSessionTile } from '@/store/session-states'

import { BUILD_PROFILE, type HandoffDeps, type HandoffReceipt, paintHandoffBrief, startHandoff } from './handoff-leg'
import { saveHandoffReceipt } from './handoff-receipt'
import type { AmbientGatewayRequest } from './session-rpc-dispatcher'

export interface OnboardingHandoffOptions extends Pick<
  Parameters<typeof useSessionActions>[0],
  'activeSessionIdRef' | 'ensureSessionState' | 'updateSessionState'
> {
  readonly createBackendSessionForSend: ReturnType<typeof useSessionActions>['createBackendSessionForSend']
  readonly requestGateway: AmbientGatewayRequest
  readonly runCreatePinnedTo: <T>(profile: string, create: () => Promise<T>) => Promise<T>
}

export function useOnboardingHandoff({
  activeSessionIdRef,
  ensureSessionState,
  updateSessionState,
  createBackendSessionForSend,
  requestGateway,
  runCreatePinnedTo
}: OnboardingHandoffOptions) {
  const setupHandoff = useStore($setupHandoff)
  const selectedStoredId = useStore($selectedStoredSessionId)

  useEffect(() => {
    if (
      !isOnboardingEnabled() ||
      $setupHandoff.get() ||
      !selectedStoredId ||
      $activeGatewayProfile.get() !== SETUP_PROFILE
    ) {
      return
    }

    const connectionId = guideSourceConnectionId(selectedStoredId)

    try {
      const { receipt: savedReceipt } = readGuideHandoffReceipt(selectedStoredId)

      if (!savedReceipt) {
        return
      }

      if (savedReceipt.status === 'accepted') {
        completeOnboardingFlow()
        $setupHandoff.set({
          task: savedReceipt.task,
          brief: savedReceipt.brief,
          plan: savedReceipt.plan,
          phase: 'done',
          sessionTitle: firstTaskTitle(savedReceipt.task)
        })
        return
      }

      $setupSession.set({
        connectionId,
        profile: SETUP_PROFILE,
        runtimeId: $activeSessionId.get() ?? '',
        storedId: selectedStoredId
      })
      $setupHandoff.set({
        task: savedReceipt.task,
        brief: savedReceipt.brief,
        plan: savedReceipt.plan,
        phase: 'pending'
      })
    } catch (error) {
      notify({
        kind: 'error',
        title: 'First build needs attention',
        message: error instanceof Error ? error.message : 'The first-build receipt could not be read.'
      })
    }
  }, [selectedStoredId])

  // eslint-disable-next-line no-restricted-syntax -- deliberate lifecycle trigger on handoff readiness
  useEffect(() => {
    if (!isOnboardingEnabled() || setupHandoff?.phase !== 'pending' || $setupHandoff.get() !== setupHandoff) {
      return
    }

    beginOnboardingHandoff()
    $setupHandoff.set({ ...setupHandoff, phase: 'opening' })

    void (async () => {
      const targetSession = setupHandoff.guide ?? $setupSession.get()
      const connectionId = targetSession?.connectionId ?? null

      const previousProfile = $newChatProfile.get()
      const previousRoute = $newChatRoute.get()
      let handoffReceipt: HandoffReceipt | null = null

      const rpcInvoker: HandoffDeps['request'] = (owner, method, params) =>
        requestGatewayForAgent(
          owner.connectionId,
          owner.profile,
          method,
          params,
          PROMPT_SUBMIT_REQUEST_TIMEOUT_MS
        )

      try {
        if (!targetSession?.storedId) {
          throw new Error('The welcome chat owner is not available yet. Reopen it and retry the first build.')
        }

        $setupSession.set(targetSession)
        const { key: receiptLookupKey, receipt: persistentReceipt } = readGuideHandoffReceipt(targetSession.storedId)
        handoffReceipt = persistentReceipt
        const ownerRoute: HandoffReceipt['owner'] = handoffReceipt?.owner ?? { connectionId, profile: BUILD_PROFILE }

        handoffReceipt = await startHandoff(
          {
            read: () => handoffReceipt,
            save: updatedReceipt => {
              handoffReceipt = updatedReceipt
              saveHandoffReceipt(receiptLookupKey, updatedReceipt)
            },
            personalize: async () => {
              const userAnswers = $onboardingAnswers.get()

              const res = await rpcInvoker<{ saved?: boolean; profile?: string; target?: string }>(
                ownerRoute,
                'profiles.remember_onboarding',
                { answers: { ...userAnswers, connectors: userAnswers.connectors.map(connectorTitle) } }
              )

              if (!res.saved || res.profile !== BUILD_PROFILE || res.target !== 'user') {
                throw new Error('Could not save your onboarding preferences. Retry before starting the first build.')
              }
            },
            create: async () => {
              await ensureGatewayAgent(ownerRoute.connectionId, ownerRoute.profile)
              $newChatProfile.set(BUILD_PROFILE)
              $newChatRoute.set(
                ownerRoute.connectionId ? { connectionId: ownerRoute.connectionId, profile: ownerRoute.profile } : null
              )

              const seedMessages = await buildFirstTaskSeedMessages(
                setupHandoff.task,
                $onboardingAnswers.get(),
                setupHandoff.plan,
                ownerRoute
              )

              const createdRuntimeId = await runCreatePinnedTo(BUILD_PROFILE, () =>
                createBackendSessionForSend(setupHandoff.brief, seedMessages)
              )

              if (!createdRuntimeId) {
                throw new Error('Could not open the first-build session.')
              }

              const resolvedStoredId =
                ensureSessionState(createdRuntimeId).storedSessionId ??
                ($activeSessionId.get() === createdRuntimeId ? $selectedStoredSessionId.get() : null)

              if (!resolvedStoredId || resolvedStoredId === targetSession.storedId) {
                throw new Error(
                  'The first-build session did not return a durable identity. Check your sessions before retrying.'
                )
              }

              return { runtimeId: createdRuntimeId, storedId: resolvedStoredId, owner: ownerRoute }
            },
            request: rpcInvoker,
            bind: (value, isRunning, snapshotState) => {
              if (value.owner.connectionId) {
                const routeBinding = { connectionId: value.owner.connectionId, profile: value.owner.profile }
                setSessionOwnerHint(value.storedId, routeBinding)
                patchSessionTile(value.storedId, { runtimeId: value.runtimeId, ownerRoute: routeBinding })
              } else {
                forgetSessionOwnerHintsForSession(value.storedId)
                patchSessionTile(value.storedId, { runtimeId: value.runtimeId, ownerRoute: undefined })
              }

              ensureSessionState(value.runtimeId, value.storedId)
              updateSessionState(
                value.runtimeId,
                sessionCurrent =>
                  snapshotState
                    ? {
                        ...sessionCurrent,
                        messages: toChatMessages(snapshotState.messages ?? []),
                        busy: isRunning,
                        awaitingResponse: isRunning
                      }
                    : paintHandoffBrief(sessionCurrent, value.brief, value.storedId),
                value.storedId
              )

              if ($selectedStoredSessionId.get() === value.storedId) {
                activeSessionIdRef.current = value.runtimeId
                setActiveSessionId(value.runtimeId)
                setAwaitingResponse(isRunning)
                setBusy(isRunning)
              }
            }
          },
          setupHandoff
        )

        const finalTaskTitle = firstTaskTitle(handoffReceipt.task)
        await rpcInvoker(handoffReceipt.owner, 'session.title', {
          session_id: handoffReceipt.runtimeId,
          title: finalTaskTitle
        }).catch(err => console.warn('[handoff] title could not be saved', err))

        completeOnboardingFlow()
        $handoffError.set(null)
        dismissNotification('onboarding-handoff')
        $setupHandoff.set({
          brief: handoffReceipt.brief,
          phase: 'done',
          plan: handoffReceipt.plan,
          sessionTitle: finalTaskTitle,
          task: handoffReceipt.task
        })
        watchFirstBuild(handoffReceipt.runtimeId, handoffReceipt.owner.profile)

        const treeState = $layoutTree.get()
        const targetGroup = treeState ? findGroupOfPane(treeState, 'sessions') : null

        if (targetGroup && targetGroup.active !== 'sessions') {
          activateTreePane(targetGroup.id, 'sessions')
        }

        void requestGatewayForAgent(
          connectionId,
          targetSession.profile ?? BUILD_PROFILE,
          'prompt.submit',
          {
            display_kind: 'hidden',
            session_id: targetSession.runtimeId,
            text: buildHandoffCompleteNote(handoffReceipt.task)
          },
          PROMPT_SUBMIT_REQUEST_TIMEOUT_MS
        ).catch(err => console.warn('[handoff] guide note was not delivered', err))

        if ($selectedStoredSessionId.get() === handoffReceipt.storedId) {
          void showHandoffTour()
        }
      } catch (err) {
        console.error('[handoff] first build needs recovery', err)

        if (handoffReceipt) {
          const ephemeralBriefId = `user-handoff-brief-${handoffReceipt.storedId}`
          updateSessionState(
            handoffReceipt.runtimeId,
            sessionCurrent => ({
              ...sessionCurrent,
              busy: false,
              awaitingResponse: false,
              turnStartedAt: null,
              messages: sessionCurrent.messages.filter(msg => msg.id !== ephemeralBriefId)
            }),
            handoffReceipt.storedId
          )

          if ($selectedStoredSessionId.get() === handoffReceipt.storedId) {
            setAwaitingResponse(false)
            setBusy(false)
          }
        }

        $newChatProfile.set(previousProfile)
        $newChatRoute.set(previousRoute)
        const errorDescription = err instanceof Error ? err.message : 'The first build could not be started.'
        $handoffError.set(errorDescription)
        $setupHandoff.set({ ...setupHandoff, phase: 'error' })
        notify({
          id: 'onboarding-handoff',
          kind: 'error',
          title: 'First build needs attention',
          message: errorDescription,
          action: { label: 'Retry first build', onClick: retrySetupHandoff }
        })
      }
    })()
  }, [
    activeSessionIdRef,
    createBackendSessionForSend,
    ensureSessionState,
    runCreatePinnedTo,
    setupHandoff,
    updateSessionState
  ])

  const periodicCheckIn = useStore($setupCheckIn)

  useEffect(() => {
    if (!isOnboardingEnabled() || !periodicCheckIn) {
      return
    }

    void requestGateway(
      'prompt.submit',
      { display_kind: 'hidden', session_id: periodicCheckIn.sessionId, text: periodicCheckIn.note },
      PROMPT_SUBMIT_REQUEST_TIMEOUT_MS
    ).catch(() => undefined)
  }, [periodicCheckIn, requestGateway])
}
