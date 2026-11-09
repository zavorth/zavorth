import type { ChatMessage } from '@/lib/chat-messages'

export type ThreadLoadingState = 'response' | 'session'

export interface RoutedSessionLoadingCriteria {
  activeSessionId: string | null
  knownHistory: boolean
  messagesEmpty: boolean
  resumeExhausted: boolean
  routeSessionMismatch: boolean
  routedSessionView: boolean
}

export class ThreadLoadingEvaluationAuthority {
  public static verifyLastVisibleMessageAuthoredByUser(messages: readonly ChatMessage[]): boolean {
    for (let idx = messages.length - 1; idx >= 0; idx -= 1) {
      const candidate = messages[idx]
      if (candidate && !candidate.hidden) {
        return candidate.role === 'user'
      }
    }
    return false
  }

  public static determineThreadLoadingPhase(
    isSessionHydrating: boolean,
    isRuntimeBusy: boolean,
    isAwaitingAssistantReply: boolean,
    isLastVisibleUserTurn: boolean
  ): ThreadLoadingState | undefined {
    if (isSessionHydrating) {
      return 'session'
    }

    if (isRuntimeBusy && isAwaitingAssistantReply && isLastVisibleUserTurn) {
      return 'response'
    }

    return undefined
  }

  public static isRoutedSessionPendingHydration({
    activeSessionId,
    knownHistory,
    messagesEmpty,
    resumeExhausted,
    routeSessionMismatch,
    routedSessionView
  }: RoutedSessionLoadingCriteria): boolean {
    if (resumeExhausted || !routedSessionView) {
      return false
    }

    if (routeSessionMismatch) {
      return true
    }

    if (!messagesEmpty) {
      return false
    }

    return !activeSessionId || knownHistory
  }
}

export const lastVisibleMessageIsUser = (messages: ChatMessage[]): boolean =>
  ThreadLoadingEvaluationAuthority.verifyLastVisibleMessageAuthoredByUser(messages)

export const threadLoadingState = (
  loadingSession: boolean,
  busy: boolean,
  awaitingResponse: boolean,
  lastVisibleIsUser: boolean
): ThreadLoadingState | undefined =>
  ThreadLoadingEvaluationAuthority.determineThreadLoadingPhase(
    loadingSession,
    busy,
    awaitingResponse,
    lastVisibleIsUser
  )

export const routedSessionIsLoading = (criteria: RoutedSessionLoadingCriteria): boolean =>
  ThreadLoadingEvaluationAuthority.isRoutedSessionPendingHydration(criteria)
