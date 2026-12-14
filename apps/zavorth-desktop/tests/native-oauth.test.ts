// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildNativeAuthorizeUrl,
  generatePkcePair,
  generateState,
  nativeRefreshUrl,
  nativeTokenUrl,
  parseLoopbackCallback,
  parseStoredTokenSet,
  parseTokenResponse,
  resolveLoginStrategy,
  statusSupportsNativeFlow,
  tokenNeedsRefresh,
} from '../electron/bridge/gateway/NativeOAuth.js';

describe('PKCE + state generation', () => {
  it('produces a 43-char verifier whose S256 challenge matches', async () => {
    const { createHash } = await import('node:crypto');
    const pair = generatePkcePair(() => Buffer.alloc(32, 7));
    expect(pair.verifier).toHaveLength(43);
    expect(pair.method).toBe('S256');
    const expectedChallenge = createHash('sha256')
      .update(pair.verifier, 'ascii')
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(pair.challenge).toBe(expectedChallenge);
  });

  it('state is high-entropy base64url', () => {
    expect(generateState(() => Buffer.alloc(24, 3))).toHaveLength(32);
  });
});

describe('login strategy ladder', () => {
  it('native only when advertised and a non-password provider exists', () => {
    const status = { auth_flows: ['native_pkce'] };
    expect(statusSupportsNativeFlow(status)).toBe(true);
    expect(statusSupportsNativeFlow({})).toBe(false);
    expect(resolveLoginStrategy(status, { providers: [{ name: 'portal', supportsPassword: false }] })).toBe('native');
    expect(resolveLoginStrategy(status, { providers: [{ name: 'basic', supportsPassword: true }] })).toBe('embedded');
    expect(resolveLoginStrategy(status, { forceEmbedded: true })).toBe('embedded');
    expect(resolveLoginStrategy({}, {})).toBe('embedded');
  });
});

describe('authorize/token/refresh URLs', () => {
  it('builds gateway urls preserving any path prefix', () => {
    expect(nativeTokenUrl('https://gw.example.com/prefix/')).toBe('https://gw.example.com/prefix/auth/native/token');
    expect(nativeRefreshUrl('https://gw.example.com')).toBe('https://gw.example.com/auth/native/refresh');
    const authorize = buildNativeAuthorizeUrl('https://gw.example.com/prefix', {
      challenge: 'ch',
      redirectUri: 'http://127.0.0.1:9999/callback',
      state: 'st',
      provider: 'portal',
    });
    expect(authorize).toContain('https://gw.example.com/prefix/auth/native/authorize?');
    expect(authorize).toContain('code_challenge=ch');
    expect(authorize).toContain('provider=portal');
  });
});

describe('loopback callback parsing', () => {
  it('returns the code only on exact state match', () => {
    expect(parseLoopbackCallback('/callback?code=abc&state=s1', 's1')).toEqual({ code: 'abc' });
    expect(() => parseLoopbackCallback('/callback?code=abc&state=wrong', 's1')).toThrow('state mismatch');
    expect(() => parseLoopbackCallback('/callback?error=access_denied&error_description=nope', 's1')).toThrow(
      'access_denied',
    );
    expect(() => parseLoopbackCallback('/callback?state=s1', 's1')).toThrow('missing authorization code');
  });
});

describe('token response parsing boundaries', () => {
  it('gateway snake_case responses normalize and validate', () => {
    expect(
      parseTokenResponse({ access_token: 'at', refresh_token: 'rt', expires_at: 123, provider: 'portal', user_id: 'u1' }),
    ).toEqual({ accessToken: 'at', refreshToken: 'rt', expiresAt: 123, provider: 'portal', userId: 'u1' });
    expect(() => parseTokenResponse({ refresh_token: 'rt' })).toThrow('missing access_token');
  });

  it('stored camelCase sets parse through the reload boundary only', () => {
    expect(parseStoredTokenSet({ accessToken: 'at', refreshToken: 'rt', expiresAt: 5 })).toMatchObject({
      accessToken: 'at',
      expiresAt: 5,
    });
    expect(() => parseStoredTokenSet({ access_token: 'snake-only' })).toThrow('missing accessToken');
  });
});

describe('tokenNeedsRefresh', () => {
  it('refreshes early by skew and treats unknown expiry as stale', () => {
    expect(tokenNeedsRefresh({ expiresAt: 1000 }, 950)).toBe(true);
    expect(tokenNeedsRefresh({ expiresAt: 1000 }, 900, 30)).toBe(false);
    expect(tokenNeedsRefresh({ expiresAt: 0 }, 10)).toBe(true);
  });
});
