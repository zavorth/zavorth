import { beforeEach, describe, expect, it } from 'vitest'

import {
  $sessionAdvisorStates,
  buildAdvisorEscalatedPrompt,
  isAdvisorActive,
  resolveFlagshipAdvisorModel,
  setAdvisorActive,
  toggleAdvisorActive
} from './advisor-escalation'

describe('advisor-escalation store', () => {
  beforeEach(() => {
    $sessionAdvisorStates.set({})
  })

  it('resolves flagship models based on provider and model families', () => {
    expect(resolveFlagshipAdvisorModel('claude-3-5-haiku')).toBe('claude-3-7-sonnet')
    expect(resolveFlagshipAdvisorModel('claude-3-opus-20240229')).toBe('claude-3-opus-20240229')
    expect(resolveFlagshipAdvisorModel('gpt-4o-mini')).toBe('o1')
    expect(resolveFlagshipAdvisorModel('o1-preview')).toBe('o1-preview')
    expect(resolveFlagshipAdvisorModel('gemini-1.5-flash')).toBe('gemini-2.0-flash-thinking')
    expect(resolveFlagshipAdvisorModel('deepseek-chat')).toBe('deepseek-r1')
    expect(resolveFlagshipAdvisorModel('ollama/llama3.2')).toBe('deepseek-r1')
    expect(resolveFlagshipAdvisorModel(null)).toBe('claude-3-7-sonnet')
  })

  it('manages advisor activation status per session', () => {
    expect(isAdvisorActive('sess-1')).toBe(false)

    setAdvisorActive('sess-1', true)
    expect(isAdvisorActive('sess-1')).toBe(true)

    setAdvisorActive('sess-1', false)
    expect(isAdvisorActive('sess-1')).toBe(false)
  })

  it('toggles advisor activation state cleanly', () => {
    expect(toggleAdvisorActive('sess-1', 'gpt-4o-mini')).toBe(true)
    expect(isAdvisorActive('sess-1')).toBe(true)
    expect($sessionAdvisorStates.get()['sess-1']?.targetModel).toBe('o1')

    expect(toggleAdvisorActive('sess-1')).toBe(false)
    expect(isAdvisorActive('sess-1')).toBe(false)
  })

  it('builds escalated prompt when advisor is active', () => {
    const unescalated = buildAdvisorEscalatedPrompt('Refactor database index', 'sess-1')
    expect(unescalated.escalated).toBe(false)
    expect(unescalated.prompt).toBe('Refactor database index')

    setAdvisorActive('sess-1', true, 'o1')
    const escalated = buildAdvisorEscalatedPrompt('Refactor database index', 'sess-1')
    expect(escalated.escalated).toBe(true)
    expect(escalated.targetModel).toBe('o1')
    expect(escalated.prompt).toContain('ADVISOR ESCALATION DIRECTIVE:')
    expect(escalated.prompt).toContain('Refactor database index')
  })
})
