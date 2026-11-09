import { describe, expect, it } from 'vitest'

import { type ChatIntroVisibilityContext, ChatIntroVisibilityAuthority, shouldShowIntro } from './intro-visibility'

const BASELINE_PRIMARY_CONTEXT: ChatIntroVisibilityContext = {
  activeSessionId: null,
  auxiliaryWindow: false,
  enabled: true,
  freshDraftReady: true,
  messagesEmpty: true,
  primary: true,
  routedSessionView: false,
  selectedSessionId: null
}

describe('ChatIntroVisibilityAuthority', () => {
  it('permits display of introductory surface on clean draft inside primary window', () => {
    expect(shouldShowIntro(BASELINE_PRIMARY_CONTEXT)).toBe(true)
    expect(ChatIntroVisibilityAuthority.evaluatePresentationState(BASELINE_PRIMARY_CONTEXT)).toBe(true)
  })

  it('suppresses introduction when user appearance setting is disabled', () => {
    expect(shouldShowIntro({ ...BASELINE_PRIMARY_CONTEXT, enabled: false })).toBe(false)
  })

  it('guarantees appearance toggle maintains absolute priority over other states', () => {
    const disabledConfigurations: ChatIntroVisibilityContext[] = [
      { ...BASELINE_PRIMARY_CONTEXT, auxiliaryWindow: true, enabled: false },
      { ...BASELINE_PRIMARY_CONTEXT, enabled: false, freshDraftReady: false },
      { ...BASELINE_PRIMARY_CONTEXT, enabled: false, primary: false },
      { ...BASELINE_PRIMARY_CONTEXT, enabled: false, messagesEmpty: false }
    ]

    for (const config of disabledConfigurations) {
      expect(shouldShowIntro(config)).toBe(false)
    }
  })

  it('suppresses introduction when operating in non-primary or populated environments', () => {
    expect(shouldShowIntro({ ...BASELINE_PRIMARY_CONTEXT, primary: false })).toBe(false)
    expect(shouldShowIntro({ ...BASELINE_PRIMARY_CONTEXT, auxiliaryWindow: true })).toBe(false)
    expect(shouldShowIntro({ ...BASELINE_PRIMARY_CONTEXT, freshDraftReady: false })).toBe(false)
    expect(shouldShowIntro({ ...BASELINE_PRIMARY_CONTEXT, routedSessionView: true })).toBe(false)
    expect(shouldShowIntro({ ...BASELINE_PRIMARY_CONTEXT, selectedSessionId: 'session-stored-1' })).toBe(false)
    expect(shouldShowIntro({ ...BASELINE_PRIMARY_CONTEXT, activeSessionId: 'runtime-session-1' })).toBe(false)
    expect(shouldShowIntro({ ...BASELINE_PRIMARY_CONTEXT, messagesEmpty: false })).toBe(false)
  })
})
