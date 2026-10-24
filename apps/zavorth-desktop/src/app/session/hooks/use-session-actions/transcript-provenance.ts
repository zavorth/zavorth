import type { ClientSessionState, PersistedDisplayTranscriptProvenance } from '../../../types'

export type TranscriptProvenanceScope =
  | string
  | null
  | undefined
  | { connectionId?: string | null; profile?: string | null }

export function createPersistedDisplayTranscriptProvenance({
  lineageRootId,
  scope,
  storedSessionId
}: {
  storedSessionId: string
  lineageRootId: string | null
  scope: TranscriptProvenanceScope
}): PersistedDisplayTranscriptProvenance {
  const activeConnectionId =
    typeof scope === 'object' && scope ? (scope.connectionId ?? '').trim() : ''
  const resolvedProfileName = typeof scope === 'string' ? scope : scope?.profile

  return {
    connectionId: activeConnectionId,
    coverage: 'latest-page',
    lineageRootId,
    profile: resolvedProfileName?.trim() || 'default',
    source: 'persisted-display',
    storedSessionId
  }
}

export function hasPersistedDisplayTranscriptProvenance(
  currentState: Pick<ClientSessionState, 'transcriptProvenance'>,
  targetProvenance: PersistedDisplayTranscriptProvenance
): boolean {
  const activeProvenance = currentState.transcriptProvenance

  return Boolean(
    activeProvenance &&
      activeProvenance.source === targetProvenance.source &&
      activeProvenance.connectionId === targetProvenance.connectionId &&
      activeProvenance.profile === targetProvenance.profile &&
      activeProvenance.storedSessionId === targetProvenance.storedSessionId &&
      activeProvenance.lineageRootId === targetProvenance.lineageRootId &&
      activeProvenance.coverage === targetProvenance.coverage
  )
}

export function withoutTranscriptProvenance(currentState: ClientSessionState): ClientSessionState {
  if (!currentState.transcriptProvenance) {
    return currentState
  }

  const { transcriptProvenance: _strippedProvenance, ...sanitizedState } = currentState
  return sanitizedState
}

export function invalidatePersistedDisplayTranscriptAuthority(
  currentState: ClientSessionState
): ClientSessionState {
  return {
    ...currentState,
    transcriptAuthorityEpoch: (currentState.transcriptAuthorityEpoch ?? 0) + 1,
    transcriptProvenance: undefined
  }
}

export function suppressTranscriptForView(
  currentState: ClientSessionState,
  shouldSuppress: boolean
): ClientSessionState {
  if (!shouldSuppress || currentState.messages.length === 0) {
    return currentState
  }

  return {
    ...currentState,
    messages: []
  }
}
