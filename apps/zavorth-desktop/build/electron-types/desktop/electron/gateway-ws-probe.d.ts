/**
 * Live WebSocket validation for the remote-gateway "Test remote" button.
 *
 * Background: the desktop boot does two independent things to a remote gateway:
 *
 *   1. The MAIN process hits ``GET /api/status`` over HTTP (token in a header)
 *      to confirm the backend is up. This is what "Test remote" historically
 *      checked, and what the boot logs print as "Remote Hermes backend is
 *      ready".
 *   2. The RENDERER then opens a live WebSocket to ``/api/ws`` (credential in a
 *      query param) via ``gateway.connect()``. The chat surface only works once
 *      THIS succeeds.
 *
 * Those two paths use different processes, transports, and credentials, and the
 * server applies extra guards to the WS upgrade that the HTTP status route never
 * sees (Host/Origin checks, ws-ticket/token auth, peer-IP checks). So a gateway
 * can pass the HTTP status check yet reject the WebSocket — which surfaces to
 * the user as a green "Test remote" followed by an opaque "Could not connect to
 * Hermes gateway" on the boot overlay.
 *
 * This module performs the second half of the check: it actually opens the WS
 * URL and confirms the upgrade is accepted (and isn't immediately torn down by
 * a post-upgrade auth rejection). The ``WebSocketImpl`` is injectable so the
 * unit tests can drive the handshake without a real socket; in production the
 * caller passes the Node/Electron global ``WebSocket``.
 */
declare const DEFAULT_CONNECT_TIMEOUT_MS = 10000;
declare const DEFAULT_READY_GRACE_MS = 750;
/**
 * Attempt a live WebSocket connection and classify the outcome.
 *
 * @param {string} wsUrl - Fully-formed ws(s):// URL including the credential.
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
declare function probeGatewayWebSocket<T>(wsUrl: string, options?: {
    WebSocketImpl?: any;
    connectTimeoutMs?: number;
    readyGraceMs?: number;
    /** Extra upgrade-request headers (access-proxy credentials such as
     * Cloudflare Access service tokens). Passed as the non-standard second
     * constructor argument `{ headers }` that Node's (undici) WebSocket —
     * the impl the Electron main process supplies — understands. Without
     * this the probe would dial the bare upgrade and fail against a gateway
     * the renderer (whose upgrade gets headers injected via
     * webRequest.onBeforeSendHeaders) can actually reach — the exact
     * false-negative the probe exists to prevent. */
    headers?: Record<string, string>;
}): Promise<any>;
export { DEFAULT_CONNECT_TIMEOUT_MS, DEFAULT_READY_GRACE_MS, probeGatewayWebSocket };
