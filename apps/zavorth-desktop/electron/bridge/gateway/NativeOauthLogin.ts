/**
 * Driver for the RFC 8252 native-app login: loopback HTTP listener catches
 * the gateway's browser redirect, system browser opens, the one-time code
 * is redeemed for tokens. Pure logic lives in NativeOAuth.ts; dependencies
 * (openExternal, JSON POST, server factory, clock) are injected so the
 * orchestration is testable without Electron or real sockets beyond the
 * loopback listener itself.
 *
 * Security posture: binds 127.0.0.1 on an ephemeral port and shuts down on
 * callback/timeout; `state` is verified before redemption (CSRF); the
 * verifier never leaves this process until the token POST; the browser
 * sees only a minimal close-window page, never tokens.
 */

import http from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  buildNativeAuthorizeUrl,
  generatePkcePair,
  generateState,
  nativeTokenUrl,
  parseLoopbackCallback,
  parseTokenResponse,
  type NativeTokenSet,
} from './NativeOAuth.js';

// Loopback login must complete inside this window (user authenticates in
// the browser and is redirected back). Matches the server-side pending TTL.
export const DEFAULT_LOGIN_TIMEOUT_MS = 5 * 60 * 1000;

const DONE_HTML =
  '<!doctype html><meta charset="utf-8"><title>Signed in</title>' +
  '<body style="font:15px system-ui;margin:3rem;text-align:center">' +
  '<h2>&#10003; Signed in to Zavorth</h2>' +
  '<p>You can close this window and return to the app.</p>' +
  '<script>setTimeout(()=>window.close(),800)</script>';

export interface NativeLoginDeps {
  /** Open a URL in the user's system browser (shell.openExternal). */
  openExternal: (url: string) => Promise<void>;
  /** POST JSON and resolve the parsed body. */
  postJson: (url: string, body: unknown, opts?: { timeoutMs?: number }) => Promise<unknown>;
  /** http.createServer, injectable for tests. */
  createServer?: typeof http.createServer;
  timeoutMs?: number;
  /** Optional logger for boot diagnostics. */
  rememberLog?: (line: string) => void;
}

/**
 * Drive a full native login against `baseUrl` and return the token set.
 * Rejects on timeout, state mismatch, a gateway error param, or a
 * token-exchange failure. Always tears the listener down.
 */
export async function runNativeLogin(
  baseUrl: string,
  deps: NativeLoginDeps,
  opts: { provider?: string } = {},
): Promise<NativeTokenSet> {
  const createServer = deps.createServer ?? http.createServer;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_LOGIN_TIMEOUT_MS;
  const log = deps.rememberLog ?? (() => undefined);

  const { verifier, challenge } = generatePkcePair();
  const state = generateState();

  return new Promise<NativeTokenSet>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const server = createServer((req, res) => {
      const url = req.url || '/';

      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(DONE_HTML);

      if (settled) {
        return;
      }

      // Ignore non-callback noise (e.g. /favicon.ico) — wait for the ?code=.
      if (!/[?&](code|error)=/.test(url)) {
        return;
      }

      try {
        const { code } = parseLoopbackCallback(url, state);
        finishWith(async () => {
          const tokenBody = await deps.postJson(
            nativeTokenUrl(baseUrl),
            { code, code_verifier: verifier },
            { timeoutMs: 15_000 },
          );

          return parseTokenResponse(tokenBody);
        });
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    });

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer);
      }

      try {
        server.close();
      } catch {
        void 0;
      }
    };

    const fail = (error: Error) => {
      if (settled) {
        return;
      }

      settled = true;
      cleanup();
      reject(error);
    };

    const finishWith = (produce: () => Promise<NativeTokenSet>) => {
      if (settled) {
        return;
      }

      settled = true;
      produce()
        .then((tokens) => {
          cleanup();
          resolve(tokens);
        })
        .catch((error: unknown) => {
          cleanup();
          reject(error instanceof Error ? error : new Error(String(error)));
        });
    };

    server.on('error', (err: Error) => fail(err));

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo | null;

      if (!addr || typeof addr === 'string') {
        fail(new Error('Failed to bind loopback listener for native login'));
        return;
      }

      const redirectUri = `http://127.0.0.1:${addr.port}/callback`;

      const authorizeUrl = buildNativeAuthorizeUrl(baseUrl, {
        challenge,
        redirectUri,
        state,
        provider: opts.provider,
      });

      timer = setTimeout(() => {
        fail(
          new Error(
            'Native sign-in timed out. The browser window may not have completed ' +
              'sign-in; open Settings → Gateway and try again.',
          ),
        );
      }, timeoutMs);

      log(`[native-oauth] loopback listening on 127.0.0.1:${addr.port}; opening system browser`);

      deps.openExternal(authorizeUrl).catch((error: unknown) => {
        fail(
          new Error(
            `Could not open the system browser for native sign-in: ${
              error instanceof Error ? error.message : String(error)
            }`,
          ),
        );
      });
    });
  });
}
