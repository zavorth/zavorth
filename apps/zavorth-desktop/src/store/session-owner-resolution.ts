import { hasRegistryTopology } from './connection-registry-state'
import { $profiles } from './profile'
import { isSessionOwnerRoute, type SessionOwnerScope } from './session-request-router'

export class SessionOwnerResolutionError extends Error {
  constructor(
    readonly sessionId: string,
    readonly method: string
  ) {
    super(
      `Session owner could not be resolved for "${sessionId}" (${method}): ` +
        'no owner route, hint, connection-tagged row or profile probe named the backend that holds this session, ' +
        'and routing it to the active gateway would be a guess.'
    )
    this.name = 'SessionOwnerResolutionError'
  }
}

export function isSessionOwnerResolutionError(candidate: unknown): candidate is SessionOwnerResolutionError {
  return (
    candidate instanceof SessionOwnerResolutionError ||
    (candidate as { name?: unknown })?.name === 'SessionOwnerResolutionError'
  )
}

export function ambientGatewayOwnsEverySession(): boolean {
  return !hasRegistryTopology() && $profiles.get().length <= 1
}

export function sessionOwnerIsKnown(targetOwner: SessionOwnerScope): boolean {
  if (isSessionOwnerRoute(targetOwner)) {
    return Boolean(targetOwner.connectionId.trim())
  }

  return targetOwner != null && Boolean(String(targetOwner).trim())
}

export function assertSessionOwnerResolved(
  targetOwner: SessionOwnerScope,
  invocationContext: { method: string; sessionId: null | string | undefined }
): void {
  if (
    !invocationContext.sessionId ||
    sessionOwnerIsKnown(targetOwner) ||
    ambientGatewayOwnsEverySession()
  ) {
    return
  }

  throw new SessionOwnerResolutionError(invocationContext.sessionId, invocationContext.method)
}
