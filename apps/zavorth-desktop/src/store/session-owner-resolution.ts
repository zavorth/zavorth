import { hasRegistryTopology } from './connection-registry-state'
import { $profiles } from './profile'
import { isSessionOwnerRoute, type SessionOwnerScope } from './session-request-router'

export class SessionOwnerResolutionError extends Error {
  constructor(
    public readonly sessionId: string,
    public readonly method: string
  ) {
    super(
      `Session owner could not be resolved for "${sessionId}" (${method}): ` +
        'no owner route, hint, connection-tagged row or profile probe named the backend that holds this session, ' +
        'and routing it to the active gateway would be a guess.'
    )
    this.name = 'SessionOwnerResolutionError'
  }
}

export class SessionOwnerResolutionAuthority {
  public static isResolutionError(candidate: unknown): candidate is SessionOwnerResolutionError {
    return (
      candidate instanceof SessionOwnerResolutionError ||
      (typeof candidate === 'object' && candidate !== null && (candidate as { name?: unknown }).name === 'SessionOwnerResolutionError')
    )
  }

  public static isSingleBackendLegacyTopology(): boolean {
    return !hasRegistryTopology() && $profiles.get().length <= 1
  }

  public static isTargetOwnerExplicitlyKnown(ownerScope: SessionOwnerScope): boolean {
    if (isSessionOwnerRoute(ownerScope)) {
      return ownerScope.connectionId.trim().length > 0
    }
    return ownerScope != null && String(ownerScope).trim().length > 0
  }

  public static verifyOwnershipPrecondition(
    ownerScope: SessionOwnerScope,
    context: { method: string; sessionId: null | string | undefined }
  ): void {
    if (!context.sessionId) {
      return
    }

    if (this.isTargetOwnerExplicitlyKnown(ownerScope)) {
      return
    }

    if (this.isSingleBackendLegacyTopology()) {
      return
    }

    throw new SessionOwnerResolutionError(context.sessionId, context.method)
  }
}

export function isSessionOwnerResolutionError(error: unknown): error is SessionOwnerResolutionError {
  return SessionOwnerResolutionAuthority.isResolutionError(error)
}

export function ambientGatewayOwnsEverySession(): boolean {
  return SessionOwnerResolutionAuthority.isSingleBackendLegacyTopology()
}

export function sessionOwnerIsKnown(owner: SessionOwnerScope): boolean {
  return SessionOwnerResolutionAuthority.isTargetOwnerExplicitlyKnown(owner)
}

export function assertSessionOwnerResolved(
  owner: SessionOwnerScope,
  context: { method: string; sessionId: null | string | undefined }
): void {
  SessionOwnerResolutionAuthority.verifyOwnershipPrecondition(owner, context)
}
