import type * as http from 'http';
import { config } from '../../shared/config/index.js';
import { UnauthorizedError } from '../../contracts/public/errors.js';
import { parseSecurityContext, type SecurityContext } from '../../contracts/security/SecurityAuthorizationContracts.js';
import type { SecurityProfile } from '../../contracts/security/SecurityAuthorizationContracts.js';
import type {
  EndpointDefinition,
  PublicApiAuthContext,
  PublicApiSecurityContextProvider,
} from './PublicApiRouter.js';
import {
  LocalControlSessionService,
  LocalControlSessionServiceError,
  type ControlSessionView,
} from '../../domain/security/LocalControlSessionService.js';
import { readPresentedControlSessionSecret } from './controlSessionCredential.js';

export {
  CONTROL_SESSION_COOKIE_NAME,
  CONTROL_SESSION_HEADER_NAME,
} from './controlSessionCredential.js';
export const UNSET_POLICY_VERSION = 'unactivated';
export const CONTROL_SESSION_SCOPE = 'native-http-control';

export interface NativeHttpSecurityContextOptions {
  sessionService: LocalControlSessionService;
  policyVersionProvider?: () => string;
}

type ResolvedControlSession = {
  view: ControlSessionView;
  expiresAt: string;
};

function readPresentedSessionSecret(req: http.IncomingMessage): string {
  return readPresentedControlSessionSecret(req);
}

/**
 * Maps the host product profile onto the canonical security profile. The
 * product profile is not a security profile, so an unmapped or unknown value
 * resolves to the most restrictive profile instead of failing open.
 */
function resolveSecurityProfile(): SecurityProfile {
  switch (config.zavorthProfile) {
    case 'ops':
      return 'professional';
    case 'full':
      return 'enterprise';
    case 'core':
    default:
      return 'personal';
  }
}

function resolveTenantId(): string {
  return String(config.zavorthControlTenantId || '').trim() || 'local-operator';
}

function resolveWorkspaceId(): string {
  return String(config.zavorthControlWorkspaceId || '').trim() || 'local-workspace';
}

/**
 * Derives the server-owned security context for a native HTTP request.
 *
 * Identity is never read from a request body, header, or URL parameter: an
 * authenticated principal either presents a live control session or is given one
 * derived from the credential that authenticated it. A presented but expired,
 * unknown, or revoked session is rejected instead of silently reissued, so
 * revocation cannot be bypassed by asking again.
 */
export function createNativeHttpSecurityContextProvider(
  options: NativeHttpSecurityContextOptions,
): PublicApiSecurityContextProvider {
  const policyVersionOf = (): string => {
    const provided = String(options.policyVersionProvider?.() || '').trim();
    return provided || UNSET_POLICY_VERSION;
  };

  return (auth: PublicApiAuthContext, req: http.IncomingMessage, endpoint: EndpointDefinition): SecurityContext => {
    const session = resolveControlSession(options.sessionService, auth, req);

    return parseSecurityContext({
      provenance: 'server-derived',
      tenant: { id: session.view.tenantId },
      principal: {
        id: session.view.principalId,
        kind: session.view.principalKind,
      },
      profile: resolveSecurityProfile(),
      session: {
        id: session.view.id,
        scope: session.view.scope,
        expiresAt: session.expiresAt,
      },
      scopes: session.view.scopes.length > 0 ? session.view.scopes : [endpoint.access],
      authenticationStrength: session.view.authenticationStrength,
      resourceBinding: {
        workspaceId: session.view.workspaceId,
        ownerPrincipalId: session.view.principalId,
        resourceId: `${endpoint.method} ${endpoint.pathPattern.source}`,
      },
      policyVersion: policyVersionOf(),
      revocationVersion: session.view.revocationVersion,
    });
  };
}

function resolveControlSession(
  sessionService: LocalControlSessionService,
  auth: PublicApiAuthContext,
  req: http.IncomingMessage,
): ResolvedControlSession {
  const presentedSecret = readPresentedSessionSecret(req);
  if (!presentedSecret) {
    const view = sessionService.ensurePrincipalSession({
      tenantId: resolveTenantId(),
      principalId: auth.userId,
      workspaceId: resolveWorkspaceId(),
      scope: CONTROL_SESSION_SCOPE,
      authenticationStrength: 'legacy-scoped-token',
      scopes: [auth.source],
    });
    return { view, expiresAt: view.expiresAt };
  }

  let view: ControlSessionView;
  try {
    view = sessionService.resumeSession(presentedSecret);
  } catch (error: unknown) {
    if (error instanceof LocalControlSessionServiceError) {
      throw new UnauthorizedError('Public API session is no longer valid.');
    }
    throw error;
  }

  if (view.principalId !== auth.userId) {
    throw new UnauthorizedError('Public API session does not belong to the authenticated principal.');
  }

  const renewed = sessionService.renewSession(presentedSecret);
  return { view, expiresAt: renewed.expiresAt };
}