import { atom } from 'nanostores'

export interface AdvisorSessionState {
  active: boolean
  lastEscalatedTurnAt?: number
  targetModel?: string
  originalModel?: string
}

export const ADVISOR_ESCALATION_DIRECTIVE =
  'ADVISOR ESCALATION DIRECTIVE: High-leverage decision escalated to Flagship Reasoning Engine. Execute deep analysis, consider extreme failure modes, verify architectural invariants, and deliver a definitive verdict with clear trade-offs.'

export const $sessionAdvisorStates = atom<Record<string, AdvisorSessionState>>({})

/**
 * Resolves the flagship advisor model based on the currently selected model or provider family.
 */
export function resolveFlagshipAdvisorModel(currentModel?: string | null): string {
  if (!currentModel) {
    return 'claude-3-7-sonnet'
  }

  const lower = currentModel.toLowerCase()

  if (lower.includes('claude') || lower.includes('anthropic')) {
    if (lower.includes('opus')) {
      return currentModel
    }
    return 'claude-3-7-sonnet'
  }

  if (lower.includes('gpt') || lower.includes('openai') || lower.includes('o1') || lower.includes('o3')) {
    if (lower.includes('o1') || lower.includes('o3')) {
      return currentModel
    }
    return 'o1'
  }

  if (lower.includes('gemini') || lower.includes('google')) {
    if (lower.includes('thinking') || lower.includes('pro')) {
      return currentModel
    }
    return 'gemini-2.0-flash-thinking'
  }

  if (lower.includes('deepseek')) {
    return 'deepseek-r1'
  }

  if (lower.includes('llama') || lower.includes('qwen') || lower.includes('ollama')) {
    return 'deepseek-r1'
  }

  return 'claude-3-7-sonnet'
}

export function isAdvisorActive(sessionId?: string | null): boolean {
  if (!sessionId) {
    return false
  }
  return Boolean($sessionAdvisorStates.get()[sessionId]?.active)
}

export function setAdvisorActive(sessionId: string, active: boolean, targetModel?: string): void {
  const current = $sessionAdvisorStates.get()[sessionId] || { active: false }
  $sessionAdvisorStates.set({
    ...$sessionAdvisorStates.get(),
    [sessionId]: {
      ...current,
      active,
      targetModel: active ? (targetModel || resolveFlagshipAdvisorModel()) : undefined
    }
  })
}

export function toggleAdvisorActive(sessionId: string, currentModel?: string | null): boolean {
  const current = isAdvisorActive(sessionId)
  const next = !current
  const targetModel = next ? resolveFlagshipAdvisorModel(currentModel) : undefined
  setAdvisorActive(sessionId, next, targetModel)
  return next
}

export function buildAdvisorEscalatedPrompt(
  prompt: string,
  sessionId?: string | null,
  currentModel?: string | null
): { prompt: string; escalated: boolean; targetModel?: string } {
  if (!sessionId || !isAdvisorActive(sessionId)) {
    return { prompt, escalated: false }
  }

  const targetModel = $sessionAdvisorStates.get()[sessionId]?.targetModel || resolveFlagshipAdvisorModel(currentModel)
  const escalatedPrompt = `${ADVISOR_ESCALATION_DIRECTIVE}\n\n${prompt}`

  return {
    prompt: escalatedPrompt,
    escalated: true,
    targetModel
  }
}
