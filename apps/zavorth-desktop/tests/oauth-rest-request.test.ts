// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  mintGatewayWsTicket,
  requestWithOauthFallback,
} from '../electron/bridge/gateway/OauthRestRequest.js';
import { NativeAuthChangedError } from '../electron/bridge/gateway/NativeAccessToken.js';

const BASE = 'https://gw.example.com';

describe('requestWithOauthFallback', () => {
  it('prefers the native bearer and never replays through cookie afterwards', async () => {
    const ensure = vi.fn(async () => 'at-1');
    const withBearer = vi.fn(async () => 'bearer-result');
    const withCookie = vi.fn(async () => 'cookie-result');
    await expect(
      requestWithOauthFallback(BASE, { ensureNativeAccessToken: ensure, requestWithBearer: withBearer, requestWithCookie: withCookie }),
    ).resolves.toBe('bearer-result');
    expect(withCookie).not.toHaveBeenCalled();
  });

  it('falls back to cookie when no native token exists', async () => {
    const ensure = vi.fn(async () => null);
    const withBearer = vi.fn(async () => 'bearer-result');
    const withCookie = vi.fn(async () => 'cookie-result');
    await expect(
      requestWithOauthFallback(BASE, { ensureNativeAccessToken: ensure, requestWithBearer: withBearer, requestWithCookie: withCookie }),
    ).resolves.toBe('cookie-result');
    expect(withBearer).not.toHaveBeenCalled();
  });

  it('ensure failure falls back to cookie, preserving the native error when cookie also auth-fails', async () => {
    const nativeError = new Error('refresh exploded');
    const ensure = vi.fn(async () => {
      throw nativeError;
    });
    const withCookie = vi.fn(async () => {
      throw Object.assign(new Error('401: no cookie'), { statusCode: 401 });
    });
    await expect(
      requestWithOauthFallback(BASE, {
        ensureNativeAccessToken: ensure,
        requestWithBearer: vi.fn(),
        requestWithCookie: withCookie,
      }),
    ).rejects.toBe(nativeError);
  });

  it('identity change mid-flight never crosses into the new cookie jar', async () => {
    const changed = new NativeAuthChangedError();
    const ensure = vi.fn(async () => {
      throw changed;
    });
    const withCookie = vi.fn(async () => 'cookie-result');
    await expect(
      requestWithOauthFallback(BASE, {
        ensureNativeAccessToken: ensure,
        requestWithBearer: vi.fn(),
        requestWithCookie: withCookie,
      }),
    ).rejects.toBe(changed);
    expect(withCookie).not.toHaveBeenCalled();
  });
});

describe('mintGatewayWsTicket rotation', () => {
  const err401 = () => Object.assign(new Error('401: unauthorized'), { statusCode: 401 });

  it('mints with the bearer on the first attempt', async () => {
    const fetchJson = vi.fn(async () => ({ ticket: 't-1' }));
    const ticket = await mintGatewayWsTicket(BASE, {
      ensureNativeAccessToken: vi.fn(async () => 'at-1'),
      fetchJson: fetchJson as never,
      fetchJsonViaOauthSession: vi.fn(async () => ({ ticket: 'cookie-ticket' })) as never,
    });
    expect(ticket).toBe('t-1');
  });

  it('rotates once on structured 401 and mints with the fresh bearer', async () => {
    const ensure = vi
      .fn()
      .mockResolvedValueOnce('at-1')
      .mockResolvedValueOnce('at-2');
    const fetchJson = vi
      .fn()
      .mockRejectedValueOnce(err401())
      .mockResolvedValueOnce({ ticket: 't-2' });
    const ticket = await mintGatewayWsTicket(BASE, {
      ensureNativeAccessToken: ensure,
      fetchJson: fetchJson as never,
      fetchJsonViaOauthSession: vi.fn(async () => ({ ticket: 'cookie-ticket' })) as never,
    });
    expect(ticket).toBe('t-2');
    expect(ensure).toHaveBeenLastCalledWith(BASE, { forceRefresh: true, rejectedAccessToken: 'at-1' });
  });

  it('403 never rotates; cookie fallback preserves the native error on auth rejection', async () => {
    const err403 = Object.assign(new Error('403: forbidden'), { statusCode: 403 });
    const ensure = vi.fn(async () => 'at-1');
    const fetchJson = vi.fn(async () => {
      throw err403;
    });
    const viaCookie = vi.fn(async () => {
      throw Object.assign(new Error('401: no cookie'), { statusCode: 401 });
    });
    await expect(
      mintGatewayWsTicket(BASE, {
        ensureNativeAccessToken: ensure,
        fetchJson: fetchJson as never,
        fetchJsonViaOauthSession: viaCookie as never,
      }),
    ).rejects.toBe(err403);
    expect(ensure).toHaveBeenCalledTimes(1);
  });

  it('missing ticket in both responses is a loud failure', async () => {
    await expect(
      mintGatewayWsTicket(BASE, {
        ensureNativeAccessToken: vi.fn(async () => 'at-1'),
        fetchJson: vi.fn(async () => ({})) as never,
        fetchJsonViaOauthSession: vi.fn(async () => ({})) as never,
      }),
    ).rejects.toThrow('did not return a WS ticket');
  });
});
