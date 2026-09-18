/**
 * native-oauth-login.ts
 *
 * Electron-coupled driver for the RFC 8252 native-app login: it runs the
 * loopback HTTP listener that catches the gateway's browser redirect, opens
 * the system browser, redeems the one-time code for tokens, and hands them
 * back. The PURE logic (PKCE, URL building, callback parsing, token-response
 * normalization) lives in native-oauth.ts and is unit-tested separately; this
 * module is the thin I/O shell around it.
 *
 * Dependencies are INJECTED (openExternal, a JSON-POST fn, an http-server
 * factory, a clock) so the orchestration is testable without booting Electron
 * or opening real sockets — mirroring how connection-config.ts injects
 * `mintTicket`. main.ts supplies the real electron shell.openExternal,
 * electron.net POST, and node:http server.
 *
 * Security posture (see native-oauth.ts for the flow-level rationale):
 *   - the loopback server binds 127.0.0.1 on an EPHEMERAL port and shuts down
 *     the instant it receives the callback (or times out) — no long-lived
 *     local listener;
 *   - the `state` is verified before the code is redeemed (CSRF);
 *   - the PKCE verifier never leaves this process until the token POST, and
 *     the gateway enforces SHA256(verifier)==challenge server-side;
 *   - the browser sees only a minimal "you can close this window" HTML page,
 *     never the tokens.
 */
import http from 'node:http';
import { type NativeTokenSet } from './native-oauth';
declare const DEFAULT_LOGIN_TIMEOUT_MS: number;
export interface NativeLoginDeps {
    /** Open a URL in the user's system browser (shell.openExternal). */
    openExternal: (url: string) => Promise<void>;
    /** POST JSON and resolve the parsed body (electron.net-backed in prod). */
    postJson: (url: string, body: unknown, opts?: {
        timeoutMs?: number;
    }) => Promise<any>;
    /** http.createServer, injectable for tests. */
    createServer?: typeof http.createServer;
    /** Clock + timeout, injectable for tests. */
    now?: () => number;
    timeoutMs?: number;
    /** Optional logger for boot diagnostics. */
    rememberLog?: (line: string) => void;
}
/**
 * Drive a full native login against `baseUrl` and return the token set.
 *
 * Steps: bind a loopback listener → open the system browser at the gateway's
 * /auth/native/authorize with our PKCE challenge + loopback redirect_uri →
 * await the ?code= redirect → verify state → POST /auth/native/token with the
 * verifier → return tokens. Rejects on timeout, state mismatch, a gateway
 * error param, or a token-exchange failure. Always tears the listener down.
 */
export declare function runNativeLogin(baseUrl: string, deps: NativeLoginDeps, opts?: {
    provider?: string;
}): Promise<NativeTokenSet>;
export { DEFAULT_LOGIN_TIMEOUT_MS };
