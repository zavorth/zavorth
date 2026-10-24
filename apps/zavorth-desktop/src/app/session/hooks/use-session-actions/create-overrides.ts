export interface SessionCreateOverrides {
  reasoningEffort?: string
  title?: string
}

export interface SessionSeedMessage {
  content: string
  display_kind?: 'hidden'
  role: 'assistant' | 'user'
}

export interface SessionCreateOverrideParams {
  messages?: SessionSeedMessage[]
  reasoning_effort?: string
  title?: string
}

export function sessionCreateOverrideParams(
  overrides: SessionCreateOverrides | undefined,
  seedMessages?: SessionSeedMessage[]
): SessionCreateOverrideParams {
  const result: SessionCreateOverrideParams = {}

  if (overrides?.title) {
    result.title = overrides.title
  }

  if (overrides?.reasoningEffort) {
    result.reasoning_effort = overrides.reasoningEffort
  }

  if (seedMessages && seedMessages.length > 0) {
    result.messages = seedMessages
  }

  return result
}
