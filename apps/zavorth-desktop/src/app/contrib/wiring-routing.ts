import type { SessionOwnerRoute } from '@/store/session-request-router'

import { SETTINGS_ROUTE } from '../routes'

export const POOL_LIMITS_SETTINGS_ROUTE = `${SETTINGS_ROUTE}?tab=config:advanced` as const

export function findStoredIdForRuntimeId(bindings: Map<string, string>, runtimeId: string): string | undefined {
  for (const [storedId, mapped] of bindings) {
    if (mapped === runtimeId) {
      return storedId
    }
  }

  return undefined
}

export interface RoutingSessionIdArgs {
  readonly paramSessionId: string | undefined
  readonly storedIdForRuntime: (runtimeId: string) => string | undefined
  readonly focusedStoredSessionId: null | string
  readonly selectedStoredSessionId: null | string
}

export function resolveRoutingSessionId(args: RoutingSessionIdArgs): null | string {
  const { focusedStoredSessionId, paramSessionId, selectedStoredSessionId, storedIdForRuntime } = args

  if (paramSessionId) {
    return storedIdForRuntime(paramSessionId) ?? paramSessionId
  }

  return focusedStoredSessionId ?? selectedStoredSessionId
}

export type SessionRpcOwnerRoute = SessionOwnerRoute

export interface SessionRpcOwnerArgs {
  readonly routingSessionId: null | string
  readonly tileOwnerRoute: (storedSessionId: string) => SessionRpcOwnerRoute | undefined
  readonly sessionOwnerHint: (storedSessionId: string) => SessionRpcOwnerRoute | undefined
  readonly sessionRowOwner: (storedSessionId: string) => null | SessionRpcOwnerRoute | string | undefined
}

export function resolveSessionRpcOwner(args: SessionRpcOwnerArgs): SessionRpcOwnerRoute | string | undefined {
  const { routingSessionId, sessionOwnerHint, sessionRowOwner, tileOwnerRoute } = args

  if (!routingSessionId) {
    return undefined
  }

  const fromRow = sessionRowOwner(routingSessionId)

  return (
    tileOwnerRoute(routingSessionId) ??
    sessionOwnerHint(routingSessionId) ??
    (typeof fromRow === 'string' ? fromRow.trim() || undefined : (fromRow ?? undefined))
  )
}
