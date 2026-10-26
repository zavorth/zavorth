import { config } from '../../../../src/shared/config/index.js';
import { ZavorthControlAuthService } from '../../../../src/domain/security/application/ZavorthControlAuthService.js';
import { WebAppSecurityService } from '../../../../src/domain/security/application/WebAppSecurityService.js';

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
    expect(allowedResponse.setHeader).toHaveBeenCalledWith(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, X-Zavorth-Token, X-Zavorth-Identity-Jwt, X-Zavorth-User-Id, X-Zavorth-Profile-Id, bypass-tunnel-reminder',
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
