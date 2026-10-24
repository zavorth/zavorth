import type { SessionOwnerRoute } from '@/store/session-request-router'

interface ModelPickerOwnerInput {
  ambientConnectionId?: string
  ambientProfile: string
  focusedStoredSessionId: null | string
  selectedStoredSessionId: null | string
  sessionTiles: readonly {
    ownerRoute?: SessionOwnerRoute
    storedSessionId: string
  }[]
}

export interface ModelPickerOwner {
  connectionId?: string
  profile: string
  route?: SessionOwnerRoute
}

export function resolveModelPickerOwner({
  ambientConnectionId,
  ambientProfile,
  focusedStoredSessionId,
  selectedStoredSessionId,
  sessionTiles
}: ModelPickerOwnerInput): ModelPickerOwner {
  const isTileFocusDivergent =
    Boolean(focusedStoredSessionId) && focusedStoredSessionId !== selectedStoredSessionId

  const matchingTileRoute = isTileFocusDivergent
    ? sessionTiles.find(tile => tile.storedSessionId === focusedStoredSessionId)?.ownerRoute
    : undefined

  const resolvedConnection = matchingTileRoute?.connectionId || ambientConnectionId
  const resolvedProfile =
    matchingTileRoute?.targetProfile || matchingTileRoute?.profile || ambientProfile

  return {
    connectionId: resolvedConnection,
    profile: resolvedProfile,
    route: matchingTileRoute
  }
}
