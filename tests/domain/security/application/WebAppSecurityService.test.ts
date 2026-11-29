import { config } from '../../../../src/shared/config/index.js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ZavorthControlAuthService } from '../../../../src/domain/security/application/ZavorthControlAuthService.js';
import { WebAppSecurityService } from '../../../../src/domain/security/application/WebAppSecurityService.js';
import { CONTROL_SESSION_COOKIE_NAME } from '../../../../src/api/public/controlSessionCredential.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('WebAppSecurityService', () => {
  const originalWebAuthToken = config.zavorthWebAuthToken;
  const originalPublicBaseUrl = config.zavorthPublicBaseUrl;
  const originalWebHost = config.zavorthWebHost;
  const originalWebPort = config.zavorthWebPort;
  const originalAllowQueryToken = process.env.ZAVORTH_ALLOW_QUERY_AUTH_TOKEN;

  afterEach(() => {
    config.zavorthWebAuthToken = originalWebAuthToken;
    config.zavorthPublicBaseUrl = originalPublicBaseUrl;
    config.zavorthWebHost = originalWebHost;
    config.zavorthWebPort = originalWebPort;
    if (originalAllowQueryToken === undefined) {
      delete process.env.ZAVORTH_ALLOW_QUERY_AUTH_TOKEN;
    } else {
      process.env.ZAVORTH_ALLOW_QUERY_AUTH_TOKEN = originalAllowQueryToken;
    }
  });

  it('authorizes only header-based credentials', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    const service = new WebAppSecurityService(new ZavorthControlAuthService());

    expect(service.isAuthorized(asPartial({ headers: {} }))).toBe(false);
    expect(service.isAuthorized(asPartial({
      headers: {
        authorization: 'Bearer web-secret-token-for-tests-32chars!!',
      },
    }))).toBe(true);
    expect(service.isAuthorized(asPartial({
      headers: {
        'x-zavorth-token': 'web-secret-token-for-tests-32chars!!',
      },
    }))).toBe(true);
  });

  it('rejects query tokens for websocket upgrades unless legacy query auth is explicitly enabled', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    config.zavorthWebPort = 33333;
    const service = new WebAppSecurityService(new ZavorthControlAuthService());
    const url = new URL('http://127.0.0.1:33333/api/web/gateway/ws');
    url.searchParams.set('token', config.zavorthWebAuthToken);

    expect(service.isAuthorizedUpgrade(asPartial({
      headers: {
        origin: 'http://127.0.0.1:33333',
      },
    }), url)).toBe(false);
    expect(service.isAuthorizedUpgrade(asPartial({
      headers: {
        origin: 'http://127.0.0.1:33333',
        authorization: 'Bearer web-secret-token-for-tests-32chars!!',
      },
    }), url)).toBe(true);
    process.env.ZAVORTH_ALLOW_QUERY_AUTH_TOKEN = 'true';
    expect(service.isAuthorizedUpgrade(asPartial({
      headers: {
        origin: 'http://127.0.0.1:33333',
      },
    }), url)).toBe(true);
    expect(service.isAuthorizedUpgrade(asPartial({
      headers: {
        origin: 'https://evil.example.com',
      },
    }), url)).toBe(false);
  });

  it('uses one-time short-lived tickets for browser websocket upgrades', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    config.zavorthWebPort = 33333;
    const service = new WebAppSecurityService(new ZavorthControlAuthService());
    const issued = service.issueUpgradeTicket(asPartial({
      headers: {
        authorization: 'Bearer web-secret-token-for-tests-32chars!!',
      },
    }));

    expect(issued.ok).toBe(true);
    if (!issued.ok) {
      throw new Error('ticket issue failed');
    }

    const url = new URL('http://127.0.0.1:33333/api/web/gateway/ws');
    url.searchParams.set('ticket', issued.ticket);
    const request = asPartial({
      headers: {
        origin: 'http://127.0.0.1:33333',
      },
    });

    expect(service.isAuthorizedUpgrade(request, url)).toBe(true);
    expect(service.isAuthorizedUpgrade(request, url)).toBe(false);
  });

  it('authorizes a request that presents only a live control session', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    const service = new WebAppSecurityService(new ZavorthControlAuthService(), {
      resolvePresentedPrincipal: () => ({ principalId: 'local-operator' }),
    });

    expect(service.isAuthorized(asPartial<IncomingMessage>({
      headers: { cookie: `${CONTROL_SESSION_COOKIE_NAME}=opaque-session-secret` },
    }))).toBe(true);
  });

  it('denies an expired, revoked, or unknown session instead of issuing another', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    const service = new WebAppSecurityService(new ZavorthControlAuthService(), {
      resolvePresentedPrincipal: () => {
        throw new Error('session-expired');
      },
    });

    expect(service.isAuthorized(asPartial<IncomingMessage>({
      headers: { cookie: `${CONTROL_SESSION_COOKIE_NAME}=stale-session-secret` },
    }))).toBe(false);
  });

  it('never lets a presented but invalid token fall back to the control session', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    const service = new WebAppSecurityService(new ZavorthControlAuthService(), {
      resolvePresentedPrincipal: () => ({ principalId: 'local-operator' }),
    });

    expect(service.isAuthorized(asPartial<IncomingMessage>({
      headers: {
        authorization: 'Bearer forged-token',
        cookie: `${CONTROL_SESSION_COOKIE_NAME}=live-session-secret`,
      },
    }))).toBe(false);
  });

  it('exchanges a validated token for an HttpOnly control-session cookie', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    const issued: string[] = [];
    const service = new WebAppSecurityService(new ZavorthControlAuthService(), undefined, {
      issueSessionForValidatedToken: (res) => {
        issued.push('issued');
        res.setHeader(
          'Set-Cookie',
          `${CONTROL_SESSION_COOKIE_NAME}=fresh-secret; Path=/; HttpOnly; SameSite=Strict`,
        );
        return true;
      },
    });
    const cookies: string[] = [];
    const res = asPartial<ServerResponse>({
      setHeader: (name: string, value: string) => {
        if (name.toLowerCase() === 'set-cookie') {
          cookies.push(value);
        }
      },
    });

    expect(service.issueControlSessionForValidatedToken(config.zavorthWebAuthToken, res)).toBe(true);
    expect(issued).toEqual(['issued']);
    expect(cookies[0]).toContain(CONTROL_SESSION_COOKIE_NAME);
    expect(cookies[0]).toContain('HttpOnly');
  });

  it('refuses to exchange an invalid or empty token', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    const issued: string[] = [];
    const service = new WebAppSecurityService(new ZavorthControlAuthService(), undefined, {
      issueSessionForValidatedToken: () => {
        issued.push('issued');
        return true;
      },
    });
    const cookies: string[] = [];
    const res = asPartial<ServerResponse>({
      setHeader: (name: string, value: string) => {
        if (name.toLowerCase() === 'set-cookie') {
          cookies.push(value);
        }
      },
    });

    expect(service.issueControlSessionForValidatedToken('not-the-token', res)).toBe(false);
    expect(service.issueControlSessionForValidatedToken('   ', res)).toBe(false);
    expect(issued).toEqual([]);
    expect(cookies).toEqual([]);
  });

  it('declines the exchange when this runtime offers no session bootstrap', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    const service = new WebAppSecurityService(new ZavorthControlAuthService());
    const cookies: string[] = [];
    const res = asPartial<ServerResponse>({
      setHeader: (name: string, value: string) => {
        if (name.toLowerCase() === 'set-cookie') {
          cookies.push(value);
        }
      },
    });

    expect(service.issueControlSessionForValidatedToken(config.zavorthWebAuthToken, res)).toBe(false);
    expect(cookies).toEqual([]);
  });

  it('reports no issuance when the port throws instead of failing the request', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    const service = new WebAppSecurityService(new ZavorthControlAuthService(), undefined, {
      issueSessionForValidatedToken: () => {
        throw new Error('session-store-unavailable');
      },
    });
    const cookies: string[] = [];
    const res = asPartial<ServerResponse>({
      setHeader: (name: string, value: string) => {
        if (name.toLowerCase() === 'set-cookie') {
          cookies.push(value);
        }
      },
    });

    // The exchange is best-effort: a runtime that cannot issue a session still
    // authenticates the token, so the operator is never locked out by it.
    expect(service.issueControlSessionForValidatedToken(config.zavorthWebAuthToken, res)).toBe(false);
    expect(cookies).toEqual([]);
  });

  it('reflects only allowed origins and advertises explicit auth headers', () => {
    config.zavorthWebAuthToken = 'web-secret-token-for-tests-32chars!!';
    config.zavorthPublicBaseUrl = 'https://zavorth.example.com';
    config.zavorthWebHost = '127.0.0.1';
    config.zavorthWebPort = 33333;
    const service = new WebAppSecurityService(new ZavorthControlAuthService());

    const allowedResponse = {
      setHeader: jest.fn(),
    };
    expect(
      service.applyCorsHeaders(
        asPartial({ headers: { origin: 'https://zavorth.example.com' } }),
        asPartial(allowedResponse),
      ),
    ).toBe(true);
    expect(allowedResponse.setHeader).toHaveBeenCalledWith(
      'Access-Control-Allow-Origin',
      'https://zavorth.example.com',
    );
    // The reusable-token header is deliberately absent: the browser authenticates
    // with the control-session cookie it never reads, so the preflight contract
    // advertises no credential channel a renderer could carry.
    expect(allowedResponse.setHeader).toHaveBeenCalledWith(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Zavorth-Identity-Jwt, X-Zavorth-User-Id, X-Zavorth-Profile-Id, bypass-tunnel-reminder',
    );
    expect(allowedResponse.setHeader).not.toHaveBeenCalledWith(
      'Access-Control-Allow-Headers',
      expect.stringContaining('X-Zavorth-Token'),
    );
    expect(allowedResponse.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(allowedResponse.setHeader).toHaveBeenCalledWith('Referrer-Policy', 'no-referrer');
    expect(allowedResponse.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');

    const blockedResponse = {
      setHeader: jest.fn(),
    };
    expect(
      service.applyCorsHeaders(
        asPartial({ headers: { origin: 'https://evil.example.com' } }),
        asPartial(blockedResponse),
      ),
    ).toBe(false);
  });
});
