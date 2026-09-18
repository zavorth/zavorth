export declare const DEFAULT_BACKEND_READY_TIMEOUT_MS = 45000;
export declare const DEFAULT_BACKEND_READY_POLL_MS = 500;
export declare const DEFAULT_HEALTH_PROBE_TIMEOUT_MS = 5000;
type FetchPublicJson = (url: string, options?: {
    timeoutMs?: number;
}) => Promise<unknown>;
type FetchJson = (url: string, token?: string | null, options?: {
    timeoutMs?: number;
}) => Promise<unknown>;
export interface HermesReadyOptions {
    fetchPublicJson: FetchPublicJson;
    fetchJson: FetchJson;
    token?: string | null;
    signal?: AbortSignal;
    timeoutMs?: number;
    pollMs?: number;
    healthProbeTimeoutMs?: number;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
    /**
     * Credentialed health probe. When supplied, readiness is probed with the
     * connection's own credentials instead of anonymously — which is what lets
     * a gated backend answer 404 for a genuinely missing /api/health, and what
     * makes a 401 from this probe mean "session rejected" rather than "route
     * behind a gate". Defaults to the credential-free `fetchPublicJson`.
     */
    probeHealth?: (url: string, options?: {
        timeoutMs?: number;
    }) => Promise<unknown>;
    /**
     * Whether `probeHealth` actually presents credentials. Distinguishes the
     * two very different meanings of a 401 (see `waitForHermesReady`).
     */
    probeIsCredentialed?: boolean;
}
export declare const REMOTE_SESSION_EXPIRED_MESSAGE = "Your remote gateway session has expired. Open Settings \u2192 Gateway and click \"Sign in\" again.";
export declare const REMOTE_UNSIGNED_OAUTH_MESSAGE: string;
/**
 * True for HTTP 502/503/504 from the backend — a server-side fault, not a
 * connectivity or auth issue. These keep polling in the readiness loop but,
 * when they exhaust the budget, the user needs to know it is the remote
 * server that is down, not their local config.
 */
export declare function isServerSideHttpError(error: unknown): {
    statusCode: number;
    detail: string;
} | null;
/**
 * The one factory for the actionable Nous Cloud agent-is-down error, shared by
 * both startup boundaries that can observe a server-side HTTP fault:
 *
 *  - OAuth WS-ticket mint (buildRemoteConnection → mintGatewayWsTicket), which
 *    runs BEFORE the readiness loop; and
 *  - readiness-probe exhaustion in waitForHermesReady().
 *
 * Returns null unless the backend is a *.agents.nousresearch.com host AND the
 * error classifies as 502/503/504. When it matches, returns an error carrying:
 * isCloudBackendDown, statusCode, detail, and the original cause. The renderer
 * overlay keys on isCloudBackendDown/statusCode; main owns the classification.
 */
export declare function makeNousCloudBackendDownError(baseUrl: string, error: unknown): Error | null;
/**
 * True when the backend URL points at a Nous-managed Hermes Cloud instance
 * (e.g. ares-3009.agents.nousresearch.com). These are Fly.io-hosted machines
 * the user cannot restart themselves — a 503 from one means the server is down
 * and the recovery path is Portal/Discord/wait.
 */
export declare function isNousCloudAgentUrl(baseUrl: string): boolean;
export declare function isMissingHealthEndpointError(error: unknown): boolean;
/**
 * True for a hard auth rejection (401/403) as opposed to a transient failure.
 * Deliberately shape-based: 429 is a throttle and 5xx is a server fault, and
 * both must keep polling.
 */
export declare function isAuthRejectionError(error: unknown): boolean;
/**
 * True for an auth rejection carrying the dashboard gate's "no session at all"
 * shape. On a backend that predates `/api/health`, the gate runs ahead of the
 * SPA catch-all, so an unknown `/api/*` path is rejected as unauthenticated
 * instead of 404 — this is the signal that an ANONYMOUS probe cannot reach the
 * route, and the reason a credential-free 401 must fall back to `/api/status`
 * rather than be reported as a boot failure.
 */
export declare function isGatedMissingHealthError(error: unknown): boolean;
/** Tag a terminal reauth failure the main process latches and the overlay keys on. */
export declare function makeReauthRequiredError(detail?: string): Error;
/**
 * No native token and no live cookie: boot cannot self-heal. Must carry
 * `isReauthRequired` so startHermes latches; `needsOauthLogin` alone only
 * drives Sign in copy and would retry after #88070, hiding the overlay.
 */
export declare function makeUnsignedOauthError(): Error;
export declare function isReauthRequiredError(error: unknown): boolean;
export declare function waitForHermesReady(baseUrl: string, options: HermesReadyOptions): Promise<void>;
export {};
