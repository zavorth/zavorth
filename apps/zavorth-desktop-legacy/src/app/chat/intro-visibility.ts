export interface ChatIntroVisibilityContext {
  activeSessionId: string | null
  auxiliaryWindow: boolean
  enabled: boolean
  freshDraftReady: boolean
  messagesEmpty: boolean
  primary: boolean
  routedSessionView: boolean
  selectedSessionId: string | null
}

export class ChatIntroVisibilityAuthority {
  public static evaluatePresentationState(context: ChatIntroVisibilityContext): boolean {
    if (!context.enabled) {
      return false
    }

    if (!context.primary || context.auxiliaryWindow) {
      return false
    }

    if (!context.freshDraftReady || context.routedSessionView) {
      return false
    }

    const hasStoredSelection = Boolean(context.selectedSessionId)
    const hasLiveRuntime = Boolean(context.activeSessionId)
    const hasExistingMessages = !context.messagesEmpty

    if (hasStoredSelection || hasLiveRuntime || hasExistingMessages) {
      return false
    }

    return true
  }
}

export const shouldShowIntro = (input: ChatIntroVisibilityContext): boolean =>
  ChatIntroVisibilityAuthority.evaluatePresentationState(input)
