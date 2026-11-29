import type * as http from 'http';
import { config } from '../../../../src/shared/config/index.js';
import { ZavorthControlAuthService } from '../../../../src/domain/security/application/ZavorthControlAuthService.js';
import { WebAppSecurityService } from '../../../../src/domain/security/application/WebAppSecurityService.js';

describe('WebApp security service hardening', () => {
  const originalWebAuthToken = config.zavorthWebAuthToken;
  const originalPublicBaseUrl = config.zavorthPublicBaseUrl;
  const originalWebHost = config.zavorthWebHost;
  const originalWebPort = config.zavorthWebPort;

  afterEach(() => {
    config.zavorthWebAuthToken = originalWebAuthToken;
    config.zavorthPublicBaseUrl = originalPublicBaseUrl;
    config.zavorthWebHost = originalWebHost;
    config.zavorthWebPort = originalWebPort;
  });

  function createSecurityService(): WebAppSecurityService {
    return new WebAppSecurityService(new ZavorthControlAuthService());
  }

  function request(headers: http.IncomingHttpHeaders): http.IncomingMessage {
    return { headers } as http.IncomingMessage;
  }

  function response(): {
    response: http.ServerResponse;
    setHeader: jest.Mock<void, [string, string | number | readonly string[]]>;
  } {
    const setHeader = jest.fn<void, [string, string | number | readonly string[]]>();
    return {
      response: { setHeader } as unknown as http.ServerResponse,
      setHeader,
    };
  }

  it('requires header-based auth instead of accepting the token in the query string', () => {
    config.zavorthWebAuthToken = 'web-secret';
    const service = createSecurityService();

    expect(service.isAuthorized(request({}))).toBe(false);
    expect(service.isAuthorized(request({ authorization: 'Bearer web-secret' }))).toBe(true);
    expect(service.isAuthorized(request({ 'x-zavorth-token': 'web-secret' }))).toBe(true);
  });

  it('only reflects explicitly allowed origins in CORS headers', () => {
    config.zavorthWebAuthToken = 'web-secret';
    config.zavorthPublicBaseUrl = 'https://zavorth.example.com';
    config.zavorthWebHost = '127.0.0.1';
    config.zavorthWebPort = 33333;
    const service = createSecurityService();

    const allowedResponse = response();
    expect(
      service.applyCorsHeaders(
        request({ origin: 'https://zavorth.example.com' }),
        allowedResponse.response,
      ),
    ).toBe(true);
    expect(allowedResponse.setHeader).toHaveBeenCalledWith(
      'Access-Control-Allow-Origin',
      'https://zavorth.example.com',
    );
    // The reusable-token header is deliberately absent from the preflight
    // contract: the browser authenticates with a cookie it never reads.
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

    const localhostResponse = response();
    expect(
      service.applyCorsHeaders(
        request({ origin: 'http://localhost:33333' }),
        localhostResponse.response,
      ),
    ).toBe(true);
    expect(localhostResponse.setHeader).toHaveBeenCalledWith(
      'Access-Control-Allow-Origin',
      'http://localhost:33333',
    );

    const blockedResponse = response();
    expect(
      service.applyCorsHeaders(
        request({ origin: 'https://evil.example.com' }),
        blockedResponse.response,
      ),
    ).toBe(false);
    expect(
      blockedResponse.setHeader.mock.calls.filter((entry) => entry[0] === 'Access-Control-Allow-Origin'),
    ).toHaveLength(0);
  });
});
