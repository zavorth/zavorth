import { type MutableRefObject, useEffect, useRef } from 'react'

import { isNewChatRoute } from '@/app/routes'
import { type SessionResumeRequest, setResumeExhaustedSessionId } from '@/store/session'
import type { SessionProfileRoute } from '@/store/session-request-router'
import { markSelectionRestore } from '@/store/session-states'

interface RouteResumeOptions {
  activeSessionId: string | null
  activeSessionIdRef: MutableRefObject<string | null>
  creatingSessionRef: MutableRefObject<boolean>
  currentView: string
  freshDraftReady: boolean
  gatewayState: string | undefined
  locationPathname: string
  resumeSession: (sessionId: string, focus: boolean, ownerRoute?: SessionProfileRoute) => Promise<unknown>
  resumeFailedSessionId: string | null
  resumeExhaustedSessionId: string | null
  sessionResumeRequest: SessionResumeRequest | null
  routedSessionId: string | null
  runtimeIdByStoredSessionIdRef: MutableRefObject<Map<string, string>>
  selectedStoredSessionId: string | null
  selectedStoredSessionIdRef: MutableRefObject<string | null>
  startFreshSessionDraft: (focus: boolean) => unknown
}

const MAX_RESUME_RETRIES = 4
const RESUME_RETRY_BASE_MS = 1_000
const RESUME_RETRY_MAX_MS = 8_000

function computeResumeBackoffDelay(retryAttemptIndex: number): number {
  return Math.min(RESUME_RETRY_MAX_MS, RESUME_RETRY_BASE_MS * 2 ** retryAttemptIndex)
}

function verifyHashContainsSessionTarget(): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  const cleanFragment = window.location.hash.replace(/^#/, '')
  if (!cleanFragment || cleanFragment === '/') {
    return false
  }

  return (
    !cleanFragment.startsWith('/settings') &&
    !cleanFragment.startsWith('/skills') &&
    !cleanFragment.startsWith('/messaging') &&
    !cleanFragment.startsWith('/artifacts')
  )
}

export function useRouteResume({
  activeSessionId,
  activeSessionIdRef,
  creatingSessionRef,
  currentView,
  freshDraftReady,
  gatewayState,
  locationPathname,
  resumeSession,
  resumeFailedSessionId,
  resumeExhaustedSessionId,
  sessionResumeRequest,
  routedSessionId,
  runtimeIdByStoredSessionIdRef,
  selectedStoredSessionId,
  selectedStoredSessionIdRef,
  startFreshSessionDraft
}: RouteResumeOptions): void {
  const previousPathnameRef = useRef<string | null>(null)
  const isGatewayObservedRef = useRef(false)
  const wasGatewayOpenRef = useRef(false)
  const isColdStartBootstrapRef = useRef(true)
  const activeRetryTargetSessionRef = useRef<string | null>(null)
  const retryAttemptCountRef = useRef(0)
  const priorExhaustedSessionRef = useRef<string | null>(null)
  const handledResumeRequestSequenceRef = useRef(0)

  // eslint-disable-next-line no-restricted-syntax -- non-atom ref tracking across render cycles
  useEffect(() => {
    const isSocketOpen = gatewayState === 'open'
    const hasPathChanged = previousPathnameRef.current !== locationPathname
    const hasSocketJustOpened = isGatewayObservedRef.current && !wasGatewayOpenRef.current && isSocketOpen

    previousPathnameRef.current = locationPathname
    isGatewayObservedRef.current = true
    wasGatewayOpenRef.current = isSocketOpen

    if (currentView !== 'chat' || !isSocketOpen) {
      return
    }

    if (routedSessionId) {
      const cachedRuntimeId = runtimeIdByStoredSessionIdRef.current.get(routedSessionId)

      const isAlreadyActiveTarget =
        routedSessionId === selectedStoredSessionIdRef.current &&
        Boolean(cachedRuntimeId) &&
        cachedRuntimeId === activeSessionIdRef.current

      const isDirectlyRequested =
        sessionResumeRequest?.sessionId === routedSessionId &&
        sessionResumeRequest.sequence > handledResumeRequestSequenceRef.current

      const isOrphanedRouteSession =
        routedSessionId !== selectedStoredSessionIdRef.current && !freshDraftReady

      const shouldExecuteResume =
        hasPathChanged ||
        (hasSocketJustOpened && !freshDraftReady) ||
        isOrphanedRouteSession ||
        isDirectlyRequested

      if (
        (hasSocketJustOpened || isDirectlyRequested || !isAlreadyActiveTarget) &&
        shouldExecuteResume &&
        !creatingSessionRef.current
      ) {
        if (isDirectlyRequested) {
          handledResumeRequestSequenceRef.current = sessionResumeRequest.sequence
        }

        if (isColdStartBootstrapRef.current) {
          markSelectionRestore()
        }
        isColdStartBootstrapRef.current = false

        const targetOwnerRoute =
          sessionResumeRequest?.sessionId === routedSessionId ? sessionResumeRequest.ownerRoute : undefined

        if (targetOwnerRoute) {
          void resumeSession(routedSessionId, true, targetOwnerRoute)
        } else {
          void resumeSession(routedSessionId, true)
        }
      }

      return
    }

    if (
      isNewChatRoute(locationPathname) &&
      !creatingSessionRef.current &&
      (selectedStoredSessionId || activeSessionId || !freshDraftReady) &&
      !verifyHashContainsSessionTarget()
    ) {
      isColdStartBootstrapRef.current = false
      startFreshSessionDraft(true)
    }
  }, [
    activeSessionId,
    activeSessionIdRef,
    creatingSessionRef,
    currentView,
    freshDraftReady,
    gatewayState,
    locationPathname,
    resumeSession,
    sessionResumeRequest,
    routedSessionId,
    runtimeIdByStoredSessionIdRef,
    selectedStoredSessionId,
    selectedStoredSessionIdRef,
    startFreshSessionDraft
  ])

  // eslint-disable-next-line no-restricted-syntax -- non-atom ref tracking across retry intervals
  useEffect(() => {
    const priorExhaustedTarget = priorExhaustedSessionRef.current
    priorExhaustedSessionRef.current = resumeExhaustedSessionId

    if (
      priorExhaustedTarget &&
      priorExhaustedTarget === routedSessionId &&
      resumeExhaustedSessionId !== priorExhaustedTarget
    ) {
      activeRetryTargetSessionRef.current = routedSessionId
      retryAttemptCountRef.current = 0
    }

    if (currentView !== 'chat' || gatewayState !== 'open') {
      return
    }

    const isCurrentSessionStranded =
      Boolean(routedSessionId) &&
      resumeFailedSessionId === routedSessionId &&
      !creatingSessionRef.current

    if (!isCurrentSessionStranded) {
      if (activeRetryTargetSessionRef.current !== routedSessionId) {
        activeRetryTargetSessionRef.current = null
        retryAttemptCountRef.current = 0
        setResumeExhaustedSessionId(activeId => (activeId && activeId !== routedSessionId ? null : activeId))
      }
      return
    }

    if (activeRetryTargetSessionRef.current !== routedSessionId) {
      activeRetryTargetSessionRef.current = routedSessionId
      retryAttemptCountRef.current = 0
    }

    if (retryAttemptCountRef.current >= MAX_RESUME_RETRIES) {
      setResumeExhaustedSessionId(routedSessionId)
      return
    }

    const currentAttemptNumber = retryAttemptCountRef.current
    const activeSessionTarget = routedSessionId as string

    const retryTimer = setTimeout(() => {
      if (
        creatingSessionRef.current ||
        selectedStoredSessionIdRef.current !== activeSessionTarget ||
        activeSessionIdRef.current !== null
      ) {
        return
      }

      retryAttemptCountRef.current += 1
      void resumeSession(activeSessionTarget, true)
    }, computeResumeBackoffDelay(currentAttemptNumber))

    return () => clearTimeout(retryTimer)
  }, [
    activeSessionIdRef,
    creatingSessionRef,
    currentView,
    gatewayState,
    resumeSession,
    resumeFailedSessionId,
    resumeExhaustedSessionId,
    routedSessionId,
    selectedStoredSessionIdRef
  ])
}
