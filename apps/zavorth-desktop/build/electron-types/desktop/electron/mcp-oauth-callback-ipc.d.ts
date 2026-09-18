/**
 * mcp-oauth-callback-ipc.ts
 *
 * Client-side loopback callback listener for MCP OAuth against a REMOTE
 * backend. The gateway's own `mcp.servers.oauth.start` flow binds its
 * callback listener on the BACKEND machine's 127.0.0.1 — unreachable from
 * the user's browser when Desktop connects over SSH/Tailscale, so the
 * provider redirect dies on the user's machine and the flow times out.
 *
 * This module gives the renderer the same primitive the native gateway
 * login uses (native-oauth-login.ts): bind an ephemeral one-shot listener
 * on the USER'S loopback, hand its URL to the gateway as the OAuth
 * redirect_uri (`client_redirect_uri` on oauth.start), and resolve with the
 * redirect's `code`/`state` so the renderer can relay them via
 * `mcp.servers.oauth.callback`.
 *
 * Security posture:
 *   - binds 127.0.0.1 on an ephemeral port; closes on first callback,
 *     cancel, or timeout — no long-lived listener;
 *   - the listener only ever RECEIVES `code`/`state` query params and
 *     forwards them to the renderer; no tokens are exchanged here — the
 *     gateway verifies `state` (constant-time) before redeeming anything;
 *   - the browser sees only a minimal "return to Hermes" page.
 */
export declare function registerMcpOauthCallbackIpc(): void;
