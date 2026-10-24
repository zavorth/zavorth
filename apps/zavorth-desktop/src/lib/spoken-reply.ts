export interface SpokenReplyAnchor {
  id: string
  ordinal: number
}

export interface SpokenReplyMessage {
  hidden?: boolean
  id: string
  role: string
}

const UNBOUND_SESSION_KEY = '\0'

const spokenReplyRegistry = new Map<string, SpokenReplyAnchor>()

export function isLiveTailReplyId(id: string): boolean {
  return id.startsWith('assistant-stream-') || id.startsWith('inflight-assistant-')
}

function resolveSessionMapKey(sessionId: string | null | undefined): string {
  return sessionId ?? UNBOUND_SESSION_KEY
}

export function assistantReplyOrdinal(messages: readonly SpokenReplyMessage[], id: string): number {
  let counter = -1

  for (const msg of messages) {
    if (msg.role !== 'assistant' || msg.hidden) {
      continue
    }

    counter += 1

    if (msg.id === id) {
      return counter
    }
  }

  return -1
}

function findTrailingAssistantMessage(messages: readonly SpokenReplyMessage[]): SpokenReplyMessage | undefined {
  return messages.findLast(m => m.role === 'assistant' && !m.hidden)
}

export function absorbSpokenReplyRewrite(
  spoken: SpokenReplyAnchor | null,
  messages: readonly SpokenReplyMessage[]
): SpokenReplyAnchor | null {
  if (!spoken) {
    return null
  }

  if (assistantReplyOrdinal(messages, spoken.id) >= 0) {
    return spoken
  }

  if (!isLiveTailReplyId(spoken.id)) {
    return spoken
  }

  const trailing = findTrailingAssistantMessage(messages)
  if (!trailing) {
    return spoken
  }

  const calculatedOrdinal = assistantReplyOrdinal(messages, trailing.id)
  if (calculatedOrdinal !== spoken.ordinal) {
    return spoken
  }

  return { id: trailing.id, ordinal: calculatedOrdinal }
}

export function spokenReplyOf(sessionId: string | null | undefined): SpokenReplyAnchor | null {
  return spokenReplyRegistry.get(resolveSessionMapKey(sessionId)) ?? null
}

function recordSpokenAnchor(sessionId: string | null | undefined, anchor: SpokenReplyAnchor): void {
  spokenReplyRegistry.set(resolveSessionMapKey(sessionId), anchor)
}

export function markAssistantIdSpoken(
  sessionId: string | null | undefined,
  messages: readonly SpokenReplyMessage[],
  id: string
): void {
  const ordinal = assistantReplyOrdinal(messages, id)

  if (ordinal < 0) {
    return
  }

  recordSpokenAnchor(sessionId, { id, ordinal })
}

export function adoptSpokenReplySession(
  fromSessionId: string | null | undefined,
  toSessionId: string | null | undefined
): void {
  const fromKey = resolveSessionMapKey(fromSessionId)
  const toKey = resolveSessionMapKey(toSessionId)

  if (fromKey !== UNBOUND_SESSION_KEY || toKey === UNBOUND_SESSION_KEY) {
    return
  }

  const currentAnchor = spokenReplyRegistry.get(fromKey)
  if (!currentAnchor) {
    return
  }

  spokenReplyRegistry.delete(fromKey)

  if (!spokenReplyRegistry.has(toKey)) {
    spokenReplyRegistry.set(toKey, currentAnchor)
  }
}

export function resolveSpokenReply(
  sessionId: string | null | undefined,
  messages: readonly SpokenReplyMessage[]
): SpokenReplyAnchor | null {
  const current = spokenReplyOf(sessionId)
  const updated = absorbSpokenReplyRewrite(current, messages)

  if (updated && updated.id !== current?.id) {
    recordSpokenAnchor(sessionId, updated)
  }

  return updated
}

export function clearSpokenRepliesForTests(): void {
  spokenReplyRegistry.clear()
}
