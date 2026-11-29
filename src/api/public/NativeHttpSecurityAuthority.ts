import { config } from '../../shared/config/index.js';
import { ForbiddenError, UnauthorizedError } from '../../contracts/public/errors.js';
import type { SecurityAuthorizationPort } from '../../contracts/security/SecurityAuthorizationContracts.js';
import { SecurityPolicySnapshotStore } from '../../domain/security/SecurityPolicySnapshotStore.js';
import {
  getCanonicalSecurityAuthority,
  setCanonicalSecurityAuthorityForTests,
  type CanonicalSecurityAuthority,
} from '../../domain/security/CanonicalSecurityAuthorityFactory.js';
import {
  LocalControlSessionService,
  LocalControlSessionServiceError,
  type ControlSessionView,
} from '../../domain/security/LocalControlSessionService.js';
import { PublicApiRouter } from './PublicApiRouter.js';
import type {
  PublicApiControlSessionPort,
  PublicApiSecurityContextProvider,
} from './PublicApiRouter.js';
import {
  CONTROL_SESSION_COOKIE_NAME,
  createNativeHttpSecurityContextProvider,
} from './NativeHttpSecurityContextService.js';
import { readPresentedControlSessionSecret, CONTROL_SESSION_COOKIE_ATTRIBUTES } from './controlSessionCredential.js';

export { CONTROL_SESSION_COOKIE_ATTRIBUTES } from './controlSessionCredential.js';

export type NativeHttpSecurityAuthorityOptions = {
  allowLocalSessionBootstrap?: boolean;
  localPrincipalIdProvider?: () => string | null | undefined;
  /**
   * Seeds the revocation authority the canonical composition is built with.
   *
   * The revocation authority keeps a state file, and a process-wide default
   * would make every composition share one mutable file. A caller that owns its
   * state — a test, or a runtime with its own state root — passes its own
   * authority here so revoking a principal in one composition can never deny an
   * unrelated session in another.
   */
  revocationAuthority?: CanonicalSecurityAuthority['revocationAuthority'];
};

export type NativeHttpSecurityAuthority = {
  authorizationPort: SecurityAuthorizationPort;
  securityContextProvider: PublicApiSecurityContextProvider;
  controlSessionPort: PublicApiControlSessionPort;
  sessionService: LocalControlSessionService;
  revocationAuthority: CanonicalSecurityAuthority['revocationAuthority'];
  allowLocalSessionBootstrap: boolean;
  localPrincipalIdProvider?: () => string | null | undefined;
};

const OPERATOR_TENANT_ID = 'local-operator';
const OPERATOR_WORKSPACE_ID = 'local-workspace';

function isLoopbackHost(host: string): boolean {
  const normalized = String(host || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!normalized) {
    return false;
  }
  if (normalized === 'localhost' || normalized.endsWith('.localhost') || normalized === '::1') {
    return true;
  }

  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(normalized);
  return ipv4 ? Number(ipv4[1]) === 127 : false;
}

/**
 * Reports whether the configured bind address is an exclusive loopback address.
 *
 * The decision comes from the configuration the runtime was started with, never
 * from a request header, so a remote client cannot claim to be local.
 */
export function isLoopbackBindHost(host: string | undefined = config.zavorthWebHost): boolean {
  return isLoopbackHost(host);
}

function readActivePolicyVersion(): string {
  try {
    return new SecurityPolicySnapshotStore().readActiveSnapshot()?.manifest.policyVersion || '';
  } catch {
    return '';
  }
}

/**
 * Composes the canonical authority for the native HTTP boundary: one shared
 * policy-backed authorization adapter, one revocation authority, and the local
 * control-session authority that supplies server-derived security contexts.
 */
export function createNativeHttpSecurityAuthority(
  options: NativeHttpSecurityAuthorityOptions = {},
): NativeHttpSecurityAuthority {
  const canonical = getCanonicalSecurityAuthority(
    options.revocationAuthority ? { revocationAuthority: options.revocationAuthority } : {},
  );
  const sessionService = new LocalControlSessionService({
    revocationAuthority: canonical.revocationAuthority,
    idleTtlMs: config.zavorthControlSessionIdleTtlMs,
    absoluteTtlMs: config.zavorthControlSessionAbsoluteTtlMs,
  });

  return {
    authorizationPort: canonical.authorizationPort,
    securityContextProvider: createNativeHttpSecurityContextProvider({
      sessionService,
      policyVersionProvider: readActivePolicyVersion,
    }),
    controlSessionPort: {
      /**
       * Verifies a presented control-session credential and reports only the
       * principal it belongs to. An unusable credential throws and the router
       * treats it as unauthenticated, so a closed, expired, or revoked session
       * can never authenticate a request.
       */
      resumePresentedSession: (secret: string) => ({
        principalId: sessionService.resumeSession(secret).principalId,
      }),
    },
    sessionService,
    revocationAuthority: canonical.revocationAuthority,
    allowLocalSessionBootstrap: options.allowLocalSessionBootstrap === true,
    localPrincipalIdProvider: options.localPrincipalIdProvider,
  };
}

/**
 * Registers the transparent local session routes: open, renew, and close.
 *
 * They are registered only by a runtime that binds an exclusive loopback
 * interface. A runtime bound to a non-loopback interface has no such route, so
 * a remote caller cannot obtain a control session by asking.
 */
export function registerNativeHttpSessionRoutes(
  router: PublicApiRouter,
  authority: NativeHttpSecurityAuthority,
): void {
  if (!authority.allowLocalSessionBootstrap) {
    return;
  }

  router.register('POST', /^\/api\/session$/, async (_req, res) => {
    const issued = authority.sessionService.openSession({
      tenantId: String(config.zavorthControlTenantId || '').trim() || OPERATOR_TENANT_ID,
      principalId: resolveLocalPrincipalId(authority),
      workspaceId: String(config.zavorthControlWorkspaceId || '').trim() || OPERATOR_WORKSPACE_ID,
      scope: 'native-http-control',
      authenticationStrength: 'local-trusted-device',
      scopes: ['local-operator-surface'],
    });
    res.setHeader('Set-Cookie', `${CONTROL_SESSION_COOKIE_NAME}=${issued.secret}; ${CONTROL_SESSION_COOKIE_ATTRIBUTES}`);
    PublicApiRouter.sendJson(res, 201, {
      ok: true,
      data: { sessionId: issued.session.id, expiresAt: issued.session.expiresAt },
    });
  }, {
    access: 'public',
    capability: 'desktop.session.open',
    authorization: {
      action: 'session.open',
      effect: 'execute',
      resource: { kind: 'control-session', owner: 'public-bootstrap' },
    },
  });

  router.register('POST', /^\/api\/session\/renew$/, async (req, res) => {
    const secret = readPresentedSession(req);
    let session: ControlSessionView;
    try {
      session = authority.sessionService.renewSession(secret);
    } catch (error: unknown) {
      if (error instanceof LocalControlSessionServiceError) {
        throw new UnauthorizedError('Public API session is no longer valid.');
      }
      throw error;
    }
    res.setHeader('Set-Cookie', `${CONTROL_SESSION_COOKIE_NAME}=${secret}; ${CONTROL_SESSION_COOKIE_ATTRIBUTES}`);
    PublicApiRouter.sendJson(res, 200, { ok: true, data: { sessionId: session.id, expiresAt: session.expiresAt } });
  }, {
    access: 'public',
    capability: 'desktop.session.renew',
    authorization: {
      action: 'session.renew',
      effect: 'execute',
      resource: { kind: 'control-session', owner: 'public-bootstrap' },
    },
  });

  router.register('DELETE', /^\/api\/session$/, async (req, res) => {
    authority.sessionService.closeSession(readPresentedSession(req));
    res.setHeader('Set-Cookie', `${CONTROL_SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`);
    PublicApiRouter.sendJson(res, 200, { ok: true, data: { closed: true } });
  }, {
    access: 'public',
    capability: 'desktop.session.close',
    authorization: {
      action: 'session.close',
      effect: 'execute',
      resource: { kind: 'control-session', owner: 'public-bootstrap' },
    },
  });
}

let nativeHttpSecurityAuthority: NativeHttpSecurityAuthority | null = null;

/**
 * Returns the process-wide native HTTP security authority so the HTTP boundary,
 * GatewayHost, and Experience compositions share one authorization decision
 * path and one control-session authority.
 */
export function getNativeHttpSecurityAuthority(
  options: NativeHttpSecurityAuthorityOptions = {},
): NativeHttpSecurityAuthority {
  if (!nativeHttpSecurityAuthority) {
    nativeHttpSecurityAuthority = createNativeHttpSecurityAuthority(options);
  }
  return nativeHttpSecurityAuthority;
}

export function setNativeHttpSecurityAuthorityForTests(authority: NativeHttpSecurityAuthority | null): void {
  nativeHttpSecurityAuthority = authority;
  setCanonicalSecurityAuthorityForTests(null);
}

export function resolveLocalPrincipalId(authority: NativeHttpSecurityAuthority): string {
  const provided = String(authority.localPrincipalIdProvider?.() || '').trim();
  return provided || OPERATOR_TENANT_ID;
}

function readPresentedSession(req: {
  headers: Record<string, string | string[] | undefined>;
}): string {
  const secret = readPresentedControlSessionSecret(req);
  if (!secret) {
    throw new ForbiddenError('A control session credential is required.');
  }
  return secret;
}