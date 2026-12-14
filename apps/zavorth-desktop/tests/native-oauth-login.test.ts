// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as http from 'node:http';
import { runNativeLogin } from '../electron/bridge/gateway/NativeOauthLogin.js';

let capturedAuthorizeUrl = '';
let capturedCode: string | null = null;
let capturedVerifier = '';

const deps = {
  openExternal: vi.fn(async (url: string) => {
    capturedAuthorizeUrl = url;
    const parsed = new URL(url);
    const redirectUri = parsed.searchParams.get('redirect_uri') ?? '';
    const state = parsed.searchParams.get('state') ?? '';
    // Drive the real loopback listener the way the gateway browser would.
    setTimeout(() => {
      void fetch(`${redirectUri}?code=test-code&state=${encodeURIComponent(state)}`).catch(() => undefined);
    }, 20);
  }),
  postJson: vi.fn(async (url: string, body: { code: string; code_verifier: string }) => {
    capturedCode = body.code;
    capturedVerifier = body.code_verifier;
    expect(url).toBe('https://gw.example.com/auth/native/token');
    return {
      access_token: 'at-login',
      refresh_token: 'rt-login',
      expires_at: 4102444800,
      provider: 'portal',
      user_id: 'u-9',
    };
  }),
  timeoutMs: 5_000,
};

afterEach(() => {
  capturedAuthorizeUrl = '';
  capturedCode = null;
  capturedVerifier = '';
});

describe('runNativeLogin', () => {
  it('completes the loopback PKCE round trip against the real listener', async () => {
    const tokens = await runNativeLogin('https://gw.example.com', deps);
    expect(tokens.accessToken).toBe('at-login');
    expect(tokens.refreshToken).toBe('rt-login');
    expect(capturedCode).toBe('test-code');
    expect(capturedVerifier).toHaveLength(43);
    expect(capturedAuthorizeUrl).toContain('code_challenge=');
    expect(capturedAuthorizeUrl).not.toContain(capturedVerifier);
  });

  it('rejects on state mismatch without redeeming the code', async () => {
    const wrongStateDeps = {
      ...deps,
      openExternal: vi.fn(async (url: string) => {
        const parsed = new URL(url);
        const redirectUri = parsed.searchParams.get('redirect_uri') ?? '';
        setTimeout(() => {
          void fetch(`${redirectUri}?code=test-code&state=forged`).catch(() => undefined);
        }, 20);
      }),
      postJson: vi.fn(async () => ({})),
    };
    await expect(runNativeLogin('https://gw.example.com', wrongStateDeps)).rejects.toThrow('state mismatch');
    expect(wrongStateDeps.postJson).not.toHaveBeenCalled();
  });

  it('rejects on gateway error param', async () => {
    const failingDeps = {
      ...deps,
      openExternal: vi.fn(async (url: string) => {
        const parsed = new URL(url);
        const redirectUri = parsed.searchParams.get('redirect_uri') ?? '';
        const state = parsed.searchParams.get('state') ?? '';
        setTimeout(() => {
          void fetch(`${redirectUri}?error=access_denied&error_description=nope&state=${encodeURIComponent(state)}`).catch(
            () => undefined,
          );
        }, 20);
      }),
    };
    await expect(runNativeLogin('https://gw.example.com', failingDeps)).rejects.toThrow('access_denied');
  });

  it('times out when the browser never returns', async () => {
    const silentDeps = {
      ...deps,
      openExternal: vi.fn(async () => undefined),
      timeoutMs: 150,
    };
    await expect(runNativeLogin('https://gw.example.com', silentDeps)).rejects.toThrow('timed out');
  });

  it('binds only loopback on an ephemeral port', async () => {
    let serverSeen: http.Server | null = null;
    const recordingDeps = {
      ...deps,
      createServer: ((handler: http.RequestListener) => {
        serverSeen = http.createServer(handler);
        return serverSeen;
      }) as typeof http.createServer,
    };
    await runNativeLogin('https://gw.example.com', recordingDeps);
    const address = (serverSeen as http.Server | null)?.address();
    // Server is closed after settlement; the captured authorize URL proves loopback binding.
    expect(capturedAuthorizeUrl).toContain('redirect_uri=http%3A%2F%2F127.0.0.1%3A');
    expect(address).toBeNull();
  });
});
