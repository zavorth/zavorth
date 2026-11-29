import { EventEmitter } from 'events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PublicApiRouter } from '../../src/api/public/PublicApiRouter';
import type { PublicApiAuthorizationContract } from '../../src/api/public/PublicApiRouter';
import { config } from '../../src/shared/config/index';
import { generateZavorthControlToken } from '../../src/application/services/ZavorthControlTokenService';
import { parseSecurityContext, type SecurityProfile } from '../../src/contracts/security/SecurityAuthorizationContracts';
import { LocalControlSessionService } from '../../src/domain/security/LocalControlSessionService';
import { SecurityRevocationAuthorityService } from '../../src/domain/security/SecurityRevocationAuthorityService';
import {
  createNativeHttpSecurityAuthority,
  setNativeHttpSecurityAuthorityForTests,
} from '../../src/api/public/NativeHttpSecurityAuthority';
import {
  CONTROL_SESSION_COOKIE_NAME,
} from '../../src/api/public/controlSessionCredential';
import { ChannelPolicyManager } from '../../src/domain/channels/application/policies/ChannelPolicyManager';
import { parseTelegramUserRoles } from '../../src/shared/config/configHelpers';
import {
  isTrustedLoopbackRequest,
  isLoopbackOnlyWebBinding,
} from '../../src/ai-gateway/shared/utils/loopbackRequest';
import {
  MANAGEMENT_OPERATOR_PRINCIPAL_ID,
  crossOriginMutationDenial,
  resolveDeclaredActorId,
  resolveRequestPrincipal,
  type RequestPrincipal,
} from '../../src/ai-gateway/shared/utils/requestAuthority';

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

/**
 * Deterministic cross-boundary negative matrix for Phase 4.
 *
 * Each row is one way a protected effect could be reached without a valid
 * authority. Every row runs against the real composition rather than a
 * stand-in for it, so a regression in the shared authority cannot hide behind a
 * test double. The suite performs no network IO: requests are exercised through
 * the router's own dispatch and the boundary helpers' pure decisions.
 */
describe('Phase 4 negative matrix', () => {
  const originalWebAuthToken = config.zavorthWebAuthToken;
  let root: string;
  let sessionService: LocalControlSessionService;

  /**
   * Every authority this suite builds resolves the process-wide canonical
   * composition, so revoking a principal here would otherwise advance a shared
   * revocation counter that later suites read as a stale context. Seeding an
   * isolated authority keeps each revocation inside this suite's own state.
   */
  function isolatedAuthority() {
    return createNativeHttpSecurityAuthority({
      revocationAuthority: new SecurityRevocationAuthorityService({ rootDir: root }),
    });
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-phase4-matrix-'));
    sessionService = new LocalControlSessionService({
      revocationAuthority: new SecurityRevocationAuthorityService({ rootDir: root }),
    });
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    config.zavorthWebAuthToken = originalWebAuthToken;
    setNativeHttpSecurityAuthorityForTests(null);
  });

  describe('native HTTP boundary', () => {
    async function dispatch(
      router: PublicApiRouter,
      headers: Record<string, string>,
    ): Promise<{ res: MockResponse; handler: jest.Mock }> {
      const handler = jest.fn(async (_req: unknown, res: unknown) => {
        PublicApiRouter.sendJson(res as never, 200, { ok: true });
      });
      router.register('GET', /^\/secure$/, handler as never, {
        access: 'authenticated',
        authorization: READ_PROTECTION,
      });
      const res = new MockResponse();
      await router.route(asPartial({ method: 'GET', url: '/secure', headers }), asPartial(res));
      return { res, handler };
    }

    it('denies a protected read presented with no credential', async () => {
      const authority = isolatedAuthority();
      const router = new PublicApiRouter({
        authToken: generateZavorthControlToken(),
        authorizationPort: authority.authorizationPort,
        securityContextProvider: authority.securityContextProvider,
      });
      const { res, handler } = await dispatch(router, {});

      expect(handler).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
    });

    it('denies a weak placeholder token presented as a bearer credential', async () => {
      const authority = isolatedAuthority();
      const router = new PublicApiRouter({
        authToken: 'dev-token',
        authorizationPort: authority.authorizationPort,
        securityContextProvider: authority.securityContextProvider,
      });
      const { res, handler } = await dispatch(router, { authorization: 'Bearer dev-token' });

      expect(handler).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
    });

    it('authorizes a strong operator token, which is itself a valid credential', async () => {
      const token = generateZavorthControlToken();
      config.zavorthWebAuthToken = token;
      const authority = isolatedAuthority();
      const router = new PublicApiRouter({
        authToken: token,
        authorizationPort: authority.authorizationPort,
        securityContextProvider: authority.securityContextProvider,
      });
      const { res, handler } = await dispatch(router, { authorization: `Bearer ${token}` });

      // The token path mints a principal session, so the effect runs — but the
      // decision is still recorded on the request rather than assumed.
      expect(handler).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBe(200);
    });

    it('denies a control session that has been closed', async () => {
      const authority = isolatedAuthority();
      const issued = authority.sessionService.openSession(AUTHORIZED_SESSION);
      authority.sessionService.closeSession(issued.secret);
      const router = new PublicApiRouter({
        authToken: generateZavorthControlToken(),
        authorizationPort: authority.authorizationPort,
        securityContextProvider: authority.securityContextProvider,
      });
      const { res, handler } = await dispatch(router, {
        cookie: `${CONTROL_SESSION_COOKIE_NAME}=${issued.secret}`,
      });

      expect(handler).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
    });

    it('denies a control session secret the authority never issued', async () => {
      const authority = isolatedAuthority();
      const router = new PublicApiRouter({
        authToken: generateZavorthControlToken(),
        authorizationPort: authority.authorizationPort,
        securityContextProvider: authority.securityContextProvider,
      });
      const { res, handler } = await dispatch(router, {
        cookie: `${CONTROL_SESSION_COOKIE_NAME}=forged-secret-value`,
      });

      expect(handler).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
    });

    it('denies a session whose principal has been revoked', async () => {
      const authority = isolatedAuthority();
      const issued = authority.sessionService.openSession(AUTHORIZED_SESSION);
      authority.sessionService.revokePrincipal(AUTHORIZED_SESSION.principalId, 'matrix');
      const router = new PublicApiRouter({
        authToken: generateZavorthControlToken(),
        authorizationPort: authority.authorizationPort,
        securityContextProvider: authority.securityContextProvider,
      });

      const { res, handler } = await dispatch(router, {
        cookie: `${CONTROL_SESSION_COOKIE_NAME}=${issued.secret}`,
      });

      expect(handler).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(401);
    });

    it('denies a session whose context is bound to another principal', async () => {
      const authority = isolatedAuthority();
      const issued = authority.sessionService.openSession(AUTHORIZED_SESSION);
      const provider = (): ReturnType<typeof parseSecurityContext> =>
        parseSecurityContext({
          provenance: 'server-derived',
          tenant: { id: issued.session.tenantId },
          principal: { id: issued.session.principalId, kind: 'user' },
          profile: 'personal' as SecurityProfile,
          session: { id: issued.session.id, scope: issued.session.scope, expiresAt: issued.session.expiresAt },
          scopes: issued.session.scopes,
          authenticationStrength: issued.session.authenticationStrength,
          resourceBinding: {
            workspaceId: issued.session.workspaceId,
            ownerPrincipalId: 'a-different-principal',
            resourceId: 'GET /secure',
          },
          policyVersion: 'test-policy',
          revocationVersion: issued.session.revocationVersion,
        });
      const router = new PublicApiRouter({
        authToken: generateZavorthControlToken(),
        authorizationPort: authority.authorizationPort,
        securityContextProvider: provider as never,
        controlSessionPort: authority.controlSessionPort,
      });
      const { res, handler } = await dispatch(router, {
        cookie: `${CONTROL_SESSION_COOKIE_NAME}=${issued.secret}`,
      });

      expect(handler).not.toHaveBeenCalled();
      expect(res.statusCode).toBe(403);
    });

    it('reaches no handler when the composed authority itself fails', async () => {
      // A valid credential, so the failure under test is the authority's, not
      // authentication's: an unavailable authority must deny the effect, not
      // quietly retry it as an anonymous request.
      const token = generateZavorthControlToken();
      const issued = isolatedAuthority().sessionService.openSession(AUTHORIZED_SESSION);
      const router = new PublicApiRouter({
        authToken: token,
        authorizationPort: {
          authorize: () => {
            throw new Error('broker authority unavailable');
          },
        },
        securityContextProvider: (() =>
          parseSecurityContext({
            provenance: 'server-derived',
            tenant: { id: issued.session.tenantId },
            principal: { id: issued.session.principalId, kind: 'user' },
            profile: 'personal' as SecurityProfile,
            session: { id: issued.session.id, scope: issued.session.scope, expiresAt: issued.session.expiresAt },
            scopes: issued.session.scopes,
            authenticationStrength: issued.session.authenticationStrength,
            resourceBinding: {
              workspaceId: issued.session.workspaceId,
              ownerPrincipalId: 'web-user',
              resourceId: 'GET /secure',
            },
            policyVersion: 'test-policy',
            revocationVersion: issued.session.revocationVersion,
          })) as never,
      });
      const { res, handler } = await dispatch(router, {
        authorization: `Bearer ${token}`,
      });

      expect(handler).not.toHaveBeenCalled();
      expect(res.statusCode).toBeGreaterThanOrEqual(500);
    });

    it('refuses to represent a protected surface with no canonical port', () => {
      const token = generateZavorthControlToken();
      const router = new PublicApiRouter({ authToken: token });

      expect(() => router.register('GET', /^\/secure$/, async () => {}, {
        access: 'authenticated',
        authorization: READ_PROTECTION,
      })).toThrow(/canonical authorization port/i);

      expect(() => router.assertPublicSurfaceIntegrity()).not.toThrow();
    });
  });

  describe('loopback trust on the AI proxy', () => {
    it('does not trust a non-loopback server-observed peer on a loopback binding', () => {
      const env = { ZAVORTH_WEB_HOST: '127.0.0.1' } as NodeJS.ProcessEnv;
      const spoofed = new Request('http://127.0.0.1/v1/chat/completions', {
        headers: { host: 'localhost', 'x-forwarded-host': 'localhost' },
      });

      expect(isLoopbackOnlyWebBinding(env)).toBe(true);
      expect(isTrustedLoopbackRequest(spoofed, env, '203.0.113.9')).toBe(false);
      expect(isTrustedLoopbackRequest(spoofed, env, '::ffff:203.0.113.9')).toBe(false);
    });

    it('does not trust a Host header when the runtime is not loopback-bound', () => {
      const env = { ZAVORTH_WEB_HOST: '0.0.0.0' } as NodeJS.ProcessEnv;
      const spoofed = new Request('http://localhost/v1/chat/completions', { headers: { host: 'localhost' } });

      expect(isTrustedLoopbackRequest(spoofed, env, '127.0.0.1')).toBe(false);
    });

    it('does not trust a forwarded non-loopback client', () => {
      const env = { ZAVORTH_WEB_HOST: '127.0.0.1' } as NodeJS.ProcessEnv;
      const proxied = new Request('http://localhost/v1/chat/completions', {
        headers: { 'x-forwarded-for': '127.0.0.1, 198.51.100.4' },
      });

      expect(isTrustedLoopbackRequest(proxied, env, '127.0.0.1')).toBe(false);
    });

    it('honours an explicit fail-closed switch', () => {
      const env = {
        ZAVORTH_WEB_HOST: '127.0.0.1',
        ZAVORTH_TRUST_LOCAL_REQUESTS: 'false',
      } as NodeJS.ProcessEnv;

      expect(isTrustedLoopbackRequest(new Request('http://127.0.0.1/api/settings'), env)).toBe(false);
    });

    it('keeps first-run local use setup-free for a loopback peer', () => {
      const env = { ZAVORTH_WEB_HOST: 'localhost' } as NodeJS.ProcessEnv;

      expect(isTrustedLoopbackRequest(new Request('http://localhost/api/settings'), env, '127.0.0.1')).toBe(true);
    });
  });

  describe('Experience and Next.js identity', () => {
    const cookiePrincipal: RequestPrincipal = {
      principalId: MANAGEMENT_OPERATOR_PRINCIPAL_ID,
      kind: 'session-cookie',
      presentation: 'cookie',
    };

    it('refuses a body that claims another actor', () => {
      for (const body of [
        { requestedBy: 'another-operator' },
        { userId: 'another-operator' },
        { approvedBy: 'another-operator' },
        { actorId: 'another-operator' },
      ]) {
        expect(resolveDeclaredActorId(body, cookiePrincipal)).toBeNull();
      }
    });

    it('accepts a body that names the authenticated principal', () => {
      expect(resolveDeclaredActorId({ requestedBy: MANAGEMENT_OPERATOR_PRINCIPAL_ID }, cookiePrincipal))
        .toBe(MANAGEMENT_OPERATOR_PRINCIPAL_ID);
    });

    it('refuses a cross-site state change carrying the session cookie', () => {
      const denial = crossOriginMutationDenial(
        new Request('http://127.0.0.1:3000/api/experience/ask', {
          method: 'POST',
          headers: {
            cookie: 'auth_token=anything',
            host: '127.0.0.1:3000',
            origin: 'https://attacker.example',
          },
        }),
        cookiePrincipal,
      );

      expect(denial?.status).toBe(403);
    });

    it('refuses a cookie state change that declares no origin', () => {
      const denial = crossOriginMutationDenial(
        new Request('http://127.0.0.1:3000/api/experience/ask', {
          method: 'POST',
          headers: { cookie: 'auth_token=anything', host: '127.0.0.1:3000' },
        }),
        cookiePrincipal,
      );

      expect(denial?.status).toBe(403);
    });

    it('denies an Experience command with no verifiable credential', async () => {
      const resolved = await resolveRequestPrincipal(
        new Request('http://127.0.0.1:3000/api/experience/ask', { method: 'POST' }),
        { validateApiKey: async () => false },
      );

      expect(resolved.ok).toBe(false);
      if (resolved.ok) return;
      expect(resolved.denial.status).toBe(401);
    });

    it('denies a session token the server cannot verify', async () => {
      process.env.JWT_SECRET = 'matrix-secret';
      const resolved = await resolveRequestPrincipal(
        new Request('http://127.0.0.1:3000/api/experience/ask', {
          method: 'POST',
          headers: { cookie: 'auth_token=not-a-valid-token' },
        }),
      );
      delete process.env.JWT_SECRET;

      expect(resolved.ok).toBe(false);
    });
  });

  describe('channel authority', () => {
    it('never grants an allowlisted actor administrative authority by omission', () => {
      const roles = parseTelegramUserRoles('', ['42', '43']);
      const manager = new ChannelPolicyManager({ resolveUserRoles: () => roles });

      expect(manager.getUserRoles('42')).toEqual([ChannelPolicyManager.MINIMUM_CHANNEL_ROLE]);
      expect(manager.isAdminUser('42')).toBe(false);
    });

    it('never grants an unknown actor administrative authority by omission', () => {
      const manager = new ChannelPolicyManager();

      expect(manager.isAdminUser('999')).toBe(false);
    });

    it('keeps an explicitly granted administrative role', () => {
      const roles = parseTelegramUserRoles('42:admin', ['42']);
      const manager = new ChannelPolicyManager({ resolveUserRoles: () => roles });

      expect(manager.isAdminUser('42')).toBe(true);
    });
  });
});