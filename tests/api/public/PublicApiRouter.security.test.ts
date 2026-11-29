import { EventEmitter } from 'events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PublicApiRouter } from '../../../src/api/public/PublicApiRouter.js';
import type { PublicApiAuthorizationContract } from '../../../src/api/public/PublicApiRouter.js';
import { config } from '../../../src/shared/config/index.js';
import { generateZavorthControlToken } from '../../../src/application/services/ZavorthControlTokenService.js';
import { parseSecurityContext, type SecurityProfile } from '../../../src/contracts/security/SecurityAuthorizationContracts.js';
import { LocalControlSessionService } from '../../../src/domain/security/LocalControlSessionService.js';
import { SecurityRevocationAuthorityService } from '../../../src/domain/security/SecurityRevocationAuthorityService.js';
import { CONTROL_SESSION_COOKIE_NAME } from '../../../src/api/public/controlSessionCredential.js';
import {
  createNativeHttpSecurityAuthority,
  setNativeHttpSecurityAuthorityForTests,
} from '../../../src/api/public/NativeHttpSecurityAuthority.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

const READ_PROTECTION: PublicApiAuthorizationContract = {
  action: 'runtime.providers.read',
  effect: 'read',
  resource: { kind: 'runtime-provider', owner: 'tenant' },
};

const AUTHORIZED_SESSION = {
  tenantId: 'tenant-a',
  principalId: 'web-user',
  workspaceId: 'workspace-a',
  scope: 'native-http-control',
  authenticationStrength: 'legacy-scoped-token' as const,
  scopes: ['bearer'],
};

class MockResponse extends EventEmitter {
  public statusCode = 200;
  public headers: Record<string, string> = {};
  public body = '';
  public headersSent = false;

  public setHeader(name: string, value: string): void {
    this.headers[name.toLowerCase()] = value;
  }

  public writeHead(statusCode: number, headers: Record<string, unknown> = {}): void {
    this.statusCode = statusCode;
    for (const [key, value] of Object.entries(headers)) {
      this.setHeader(key, String(value));
    }
    this.headersSent = true;
  }

  public end(body = ''): void {
    this.body += String(body || '');
    this.emit('finish');
  }
}

function buildRequest(headers: Record<string, string> = {}) {
  return {
    method: 'GET',
    url: '/secure',
    headers,
  };
}

function sendJson(res: Parameters<typeof PublicApiRouter.sendJson>[0]): void {
  PublicApiRouter.sendJson(res, 200, { ok: true });
}

/**
 * Builds a request-scoped context from a live control session. Mirrors the
 * production server-derived provider so the router sees the same contract.
 */
function contextFromSession(
  sessionService: LocalControlSessionService,
  secret: string,
  ownerPrincipalId: string,
) {
  return (): ReturnType<typeof parseSecurityContext> => {
    const session = sessionService.resumeSession(secret);
    return parseSecurityContext({
      provenance: 'server-derived',
      tenant: { id: session.tenantId },
      principal: { id: session.principalId, kind: 'user' },
      profile: 'personal' as SecurityProfile,
      session: { id: session.id, scope: session.scope, expiresAt: session.expiresAt },
      scopes: session.scopes,
      authenticationStrength: session.authenticationStrength,
      resourceBinding: {
        workspaceId: session.workspaceId,
        ownerPrincipalId,
        resourceId: 'GET /secure',
      },
      policyVersion: 'test-policy',
      revocationVersion: session.revocationVersion,
    });
  };
}

describe('PublicApiRouter security', () => {
  const originalWebAuthToken = config.zavorthWebAuthToken;

  /**
   * Builds an authority whose revocation state lives in this test's own
   * directory. The canonical revocation authority persists a state file, so a
   * revocation performed here would otherwise advance a shared counter that
   * other suites then read as a stale context.
   */
  function isolatedAuthority() {
    return createNativeHttpSecurityAuthority({
      revocationAuthority: new SecurityRevocationAuthorityService({ rootDir: root }),
    });
  }
  let root: string;
  let sessionService: LocalControlSessionService;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-http-security-'));
    sessionService = new LocalControlSessionService({
      revocationAuthority: new SecurityRevocationAuthorityService({ rootDir: root }),
    });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    config.zavorthWebAuthToken = originalWebAuthToken;
    setNativeHttpSecurityAuthorityForTests(null);
  });

  it('rejects weak dashboard placeholder tokens for public API auth', async () => {
    const strongToken = generateZavorthControlToken();
    const authority = isolatedAuthority();
    const issued = sessionService.openSession(AUTHORIZED_SESSION);
    const router = new PublicApiRouter({
      authToken: 'dev-token',
      authorizationPort: authority.authorizationPort,
      securityContextProvider: authority.securityContextProvider,
    });
    router.register('GET', /^\/secure$/, async (_req, res) => sendJson(res), {
      access: 'authenticated',
      authorization: READ_PROTECTION,
    });
    const res = new MockResponse();

    await router.route(asPartial(buildRequest({ authorization: 'Bearer dev-token' })), asPartial(res));

    expect(res.statusCode).toBe(401);
    expect(JSON.parse(res.body).error.code).toBe('UNAUTHORIZED');
    expect(issued.session.id).not.toBe('');
  });

  it('applies no-store and browser hardening headers to public API responses', async () => {
    const strongToken = generateZavorthControlToken();
    config.zavorthWebAuthToken = strongToken;
    const authority = isolatedAuthority();
    const issued = sessionService.openSession(AUTHORIZED_SESSION);
    const router = new PublicApiRouter({
      authToken: strongToken,
      authorizationPort: authority.authorizationPort,
      securityContextProvider: contextFromSession(sessionService, issued.secret, 'web-user') as never,
    });
    router.register('GET', /^\/secure$/, async (_req, res) => sendJson(res), {
      access: 'authenticated',
      authorization: READ_PROTECTION,
    });
    const res = new MockResponse();

    await router.route(asPartial(buildRequest({
      authorization: `Bearer ${strongToken}`,
      'x-zavorth-session': issued.secret,
    })), asPartial(res));

    expect(res.statusCode).toBe(200);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['permissions-policy']).toContain('camera=()');
  });

  it('refuses to register a protected route without an authorization contract', () => {
    const authority = isolatedAuthority();
    const router = new PublicApiRouter({ authorizationPort: authority.authorizationPort });

    expect(() => router.register('GET', /^\/unclassified$/, async () => {}, { access: 'authenticated' } as never))
      .toThrow(/action, effect, and typed resource owner/i);
    expect(() => router.register('GET', /^\/unclassified$/, async () => {}, {
      access: 'authenticated',
      authorization: { action: 'x', effect: 'read', resource: { kind: 'y', owner: 'tenant' } },
    })).toThrow(/server-derived security context provider/i);
    expect(() => router.register('GET', /^\/public-only$/, async () => {}, {
      access: 'public',
      capability: 'invalid-capability',
    } as never)).toThrow(/explicit public capability/i);
    expect(() => router.register('GET', /^\/public-only$/, async () => {}, {
      access: 'public',
      capability: 'phase4.public.read',
    } as never)).toThrow(/action, effect, and typed resource owner/i);
  });

  it('refuses to compose a protected surface without a canonical authorization port', async () => {
    const strongToken = generateZavorthControlToken();
    const router = new PublicApiRouter({ authToken: strongToken });
    const handler = jest.fn(async (_req: unknown, res: unknown) => sendJson(res as never));

    expect(() => router.register('GET', /^\/secure$/, handler as never, {
      access: 'authenticated',
      authorization: READ_PROTECTION,
    })).toThrow(/canonical authorization port/i);

    expect(() => router.assertPublicSurfaceIntegrity()).not.toThrow();
    expect(handler).not.toHaveBeenCalled();
  });

  it('keeps the handler unreachable when the composed authority fails', async () => {
    const strongToken = generateZavorthControlToken();
    const issued = sessionService.openSession(AUTHORIZED_SESSION);
    const router = new PublicApiRouter({
      authToken: strongToken,
      authorizationPort: {
        authorize: () => {
          throw new Error('broker authority unavailable');
        },
      },
      securityContextProvider: contextFromSession(sessionService, issued.secret, 'web-user') as never,
    });
    const handler = jest.fn(async (_req: unknown, res: unknown) => sendJson(res as never));
    router.register('GET', /^\/secure$/, handler as never, {
      access: 'authenticated',
      authorization: READ_PROTECTION,
    });
    const res = new MockResponse();

    await router.route(asPartial(buildRequest({
      authorization: `Bearer ${strongToken}`,
      'x-zavorth-session': issued.secret,
    })), asPartial(res));

    expect(handler).not.toHaveBeenCalled();
    expect(res.statusCode).toBeGreaterThanOrEqual(500);
    expect(res.body).not.toContain('broker authority unavailable');
  });

  it('denies a request whose resource owner is not the authenticated principal', async () => {
    const strongToken = generateZavorthControlToken();
    const authority = isolatedAuthority();
    const issued = sessionService.openSession(AUTHORIZED_SESSION);
    const router = new PublicApiRouter({
      authToken: strongToken,
      authorizationPort: authority.authorizationPort,
      securityContextProvider: contextFromSession(sessionService, issued.secret, 'another-owner') as never,
    });
    const handler = jest.fn(async (_req: unknown, res: unknown) => sendJson(res as never));
    router.register('GET', /^\/secure$/, handler as never, {
      access: 'authenticated',
      authorization: READ_PROTECTION,
    });
    const res = new MockResponse();

    await router.route(asPartial(buildRequest({
      authorization: `Bearer ${strongToken}`,
      'x-zavorth-session': issued.secret,
    })), asPartial(res));

    expect(res.statusCode).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it('denies a closed, unknown, or absent control session', async () => {
    const strongToken = generateZavorthControlToken();
    const authority = isolatedAuthority();
    const issued = sessionService.openSession(AUTHORIZED_SESSION);
    sessionService.closeSession(issued.secret);
    const router = new PublicApiRouter({
      authToken: strongToken,
      authorizationPort: authority.authorizationPort,
      securityContextProvider: contextFromSession(sessionService, issued.secret, 'web-user') as never,
    });
    router.register('GET', /^\/secure$/, async (_req, res) => sendJson(res), {
      access: 'authenticated',
      authorization: READ_PROTECTION,
    });

    const closed = new MockResponse();
    await router.route(asPartial(buildRequest({
      authorization: `Bearer ${strongToken}`,
      'x-zavorth-session': issued.secret,
    })), asPartial(closed));
    expect(closed.statusCode).toBe(401);

    const unknown = new MockResponse();
    await router.route(asPartial(buildRequest({
      authorization: `Bearer ${strongToken}`,
      'x-zavorth-session': 'not-a-session',
    })), asPartial(unknown));
    expect(unknown.statusCode).toBe(401);

    const withoutSession = new MockResponse();
    await router.route(asPartial(buildRequest({ authorization: `Bearer ${strongToken}` })), asPartial(withoutSession));
    expect(withoutSession.statusCode).toBe(401);
  });

  it('denies a control session borrowed by another principal', async () => {
    const strongToken = generateZavorthControlToken();
    const authority = isolatedAuthority();
    const issued = sessionService.openSession(AUTHORIZED_SESSION);
    const borrowed = sessionService.openSession({ ...AUTHORIZED_SESSION, principalId: 'operator-b' });
    const router = new PublicApiRouter({
      authToken: strongToken,
      authorizationPort: authority.authorizationPort,
      securityContextProvider: (_auth, req) => (
        contextFromSession(sessionService, String(req.headers['x-zavorth-session'] || ''), 'web-user')()
      ),
    });
    const handler = jest.fn(async (_req: unknown, res: unknown) => sendJson(res as never));
    router.register('GET', /^\/secure$/, handler as never, {
      access: 'authenticated',
      authorization: READ_PROTECTION,
    });

    const own = new MockResponse();
    await router.route(asPartial(buildRequest({
      authorization: `Bearer ${strongToken}`,
      'x-zavorth-session': issued.secret,
    })), asPartial(own));
    expect(own.statusCode).toBe(200);

    const borrowedRequest = new MockResponse();
    await router.route(asPartial(buildRequest({
      authorization: `Bearer ${strongToken}`,
      'x-zavorth-session': borrowed.secret,
    })), asPartial(borrowedRequest));
    expect(borrowedRequest.statusCode).toBe(403);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('authenticates a control session presented as an HttpOnly cookie', async () => {
    const strongToken = generateZavorthControlToken();
    const authority = isolatedAuthority();
    // The session must be opened through the same authority the router verifies
    // against: one session authority per boundary, never a parallel one.
    const issued = authority.sessionService.openSession(AUTHORIZED_SESSION);
    const router = new PublicApiRouter({
      authToken: strongToken,
      authorizationPort: authority.authorizationPort,
      securityContextProvider: authority.securityContextProvider,
      controlSessionPort: authority.controlSessionPort,
    });
    const handler = jest.fn(async (_req: unknown, res: unknown) => sendJson(res as never));
    router.register('GET', /^\/secure$/, handler as never, {
      access: 'authenticated',
      authorization: READ_PROTECTION,
    });

    // No bearer token at all: the cookie is the only presented credential, so a
    // browser that never receives a reusable token can still reach a protected
    // route once the loopback runtime has issued it a control session.
    const cookieOnly = new MockResponse();
    await router.route(asPartial(buildRequest({
      cookie: `${CONTROL_SESSION_COOKIE_NAME}=${issued.secret}`,
    })), asPartial(cookieOnly));

    expect(cookieOnly.statusCode).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);

    const stale = new MockResponse();
    await router.route(asPartial(buildRequest({ cookie: `${CONTROL_SESSION_COOKIE_NAME}=revoked-secret` })), asPartial(stale));
    expect(stale.statusCode).toBe(401);

    const noCredential = new MockResponse();
    await router.route(asPartial(buildRequest()), asPartial(noCredential));
    expect(noCredential.statusCode).toBe(401);
  });

  it('never publishes a reusable credential in the operator bootstrap page', async () => {
    const strongToken = generateZavorthControlToken();
    config.zavorthWebAuthToken = strongToken;
    const authority = isolatedAuthority();
    const issued = sessionService.openSession(AUTHORIZED_SESSION);
    const router = new PublicApiRouter({
      authToken: strongToken,
      authorizationPort: authority.authorizationPort,
      securityContextProvider: authority.securityContextProvider,
      controlSessionPort: authority.controlSessionPort,
    });
    router.register('GET', /^\/$/, async (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<html><body>operator surface</body></html>');
    }, {
      access: 'public',
      capability: 'desktop.bootstrap',
      authorization: { action: 'desktop.bootstrap', effect: 'read', resource: { kind: 'desktop-bootstrap', owner: 'public-bootstrap' } },
    });
    const res = new MockResponse();

    await router.route(asPartial({ method: 'GET', url: '/', headers: {} }), asPartial(res));

    expect(res.statusCode).toBe(200);
    expect(res.body).not.toContain(strongToken);
    expect(res.body).not.toContain(issued.secret);
    expect(res.body).not.toContain('__ZAVORTH_SESSION_TOKEN__');
    expect(res.body).not.toContain(issued.session.id);
  });
});