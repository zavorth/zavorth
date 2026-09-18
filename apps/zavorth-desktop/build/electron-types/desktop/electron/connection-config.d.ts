/**
 * connection-config.ts
 *
 * Pure, electron-free helpers for the desktop's remote-gateway connection
 * config: URL normalization, WS-URL construction (token vs OAuth ticket),
 * auth-mode classification, and the auth-mode coercion rules.
 *
 * Kept standalone (no `import 'electron'`) so it can be unit-tested with
 * `node --test` — same pattern as backend-probes.ts / bootstrap-platform.ts.
 * main.ts requires these and wires them into the electron-coupled IPC layer.
 *
 * Background on the two auth models a remote gateway can use:
 *   - 'token': legacy static dashboard session token. REST uses an
 *     `X-Hermes-Session-Token` header; WS uses `?token=`.
 *   - 'oauth': hosted gateways gate behind an OAuth provider. REST is authed
 *     by an HttpOnly session cookie; WS upgrades require a single-use
 *     `?ticket=` minted at POST /api/auth/ws-ticket. The gateway advertises
 *     this via the public `/api/status` field `auth_required: true`.
 */
declare const AT_COOKIE_VARIANTS: string[];
declare const RT_COOKIE_VARIANTS: string[];
declare const PRIVY_SESSION_COOKIE_VARIANTS: string[];
declare const PRIVY_ACCESS_COOKIE_VARIANTS: string[];
declare function normalizeRemoteBaseUrl(rawUrl: any): any;
declare function buildGatewayWsUrl(baseUrl: any, token: any): string;
declare function buildGatewayWsUrlWithTicket(baseUrl: any, ticket: any): string;
/** True only when a gateway explicitly rejected the current OAuth session. */
declare function isGatewayAuthRejection(error: any): boolean;
declare function gatewayTicketFailure(error: any, authMessage: any, transportMessage: any): Error;
/**
 * Retry a one-shot mint/fetch that can flap on brief network blips.
 * Auth rejections (401/403 / needsOauthLogin) fail immediately — retrying those
 * just hammers a dead session. Transport/server failures retry with short delays.
 */
declare function withTransientRetries(run: any, options?: any): Promise<any>;
/** Serialize a fresh-WS-URL attempt across Electron's IPC boundary. */
declare function gatewayWsUrlIpcResult(resolveWsUrl: () => Promise<string>): Promise<{
    ok: true;
    wsUrl: string;
} | {
    ok: false;
    needsOauthLogin?: true;
    error: string;
    wsUrl?: undefined;
}>;
/**
 * Build the WS URL the renderer would connect with, so the connection test can
 * exercise the same transport the app actually uses.
 *
 * The OAuth ticket-minter is injected (`mintTicket(baseUrl) -> Promise<ticket>`)
 * so this stays electron-free and unit-testable; main.ts passes the real
 * `mintGatewayWsTicket`.
 *
 * Return semantics:
 *   - token mode + token   → ws(s)://…/api/ws?token=…
 *   - token mode, no token → null  (genuine skip; nothing to authenticate with)
 *   - oauth, mint ok       → ws(s)://…/api/ws?ticket=…
 *   - oauth, mint fails    → THROWS  (NOT a skip)
 *
 * The oauth-mint-failure throw is the important case: swallowing it here would
 * re-introduce the exact false-positive this test exists to catch. An explicit
 * 401/403 asks for sign-in; transport and server failures remain connectivity
 * errors so a temporary outage is not mislabeled as an expired session.
 *
 * @param {string} baseUrl
 * @param {'token'|'oauth'} authMode
 * @param {string|null} token
 * @param {{ mintTicket: (baseUrl: string) => Promise<string> }} deps
 * @returns {Promise<string|null>}
 */
declare function resolveTestWsUrl(baseUrl: any, authMode: any, token: any, deps?: any): Promise<string>;
declare function connectionScopeKey(profile: any): string;
/** Which Hermes profile the remote SSH dashboard should actually run as.
 *  Registry pool keys (`conn:mac-mini::default`) are desktop routing labels —
 *  they must never be sent to the remote as a profile name. `default` and
 *  empty mean the remote root home. */
declare function resolveRemoteSshDashboardProfile(configuredRemoteProfile: any, poolOrProfileKey: any): string;
declare function normAuthMode(mode: any): "oauth" | "token";
declare function normalizeRemoteHeaders(raw: any): {};
declare function remoteRequestMatchesBaseUrl(requestUrl: any, baseUrl: any): boolean;
declare function modeIsRemoteLike(mode: any): boolean;
declare function normalizeSshConfig(entry: any): any;
declare function profileSshOverride(config: any, profile: any): any;
declare function savedProfileSsh(config: any, profile: any): any;
declare function profileHasRemoteConnection(config: any, profile: any): boolean;
declare function localProfileEntry(existing: any): {
    mode: string;
    savedSsh: any;
};
declare function hostLabelFromBaseUrl(baseUrl: any): string;
/**
 * Select a profile's explicit remote override from a connection config, or null
 * when it has none (so the caller falls back to env → global remote → local).
 *
 * The config may carry a `profiles` map keyed by name; an entry counts as an
 * override only with a remote-like `mode` (remote or cloud) and a non-empty
 * `url`. Pure: `token` and `headers` are raw stored secrets; main.ts decrypts
 * them. Returns `{ url, authMode, token, headers } | null`.
 */
declare function profileRemoteOverride(config: any, profile: any): {
    headers?: {};
    url: string;
    authMode: string;
    token: any;
};
export interface ProfileRouteOptions {
    /** Profile name on a separately-scoped backend when it differs from the
     * desktop's local routing label (managed SSH `remoteProfile`). */
    backendProfile?: null | string;
    globalRemote?: boolean;
    primaryProfile?: null | string;
    profileRemoteOverride?: boolean;
    /** The primary profile's own backend resolves to a remote host. */
    primaryRemoteActive?: boolean;
    /** A stored per-profile entry exists for this profile (local or remote). */
    ownEntry?: boolean;
    requestMethod?: null | string;
    requestPath?: null | string;
}
export interface ProfileBackendRoute {
    /** Which backend serves this profile: the window backend, or a pooled one. */
    backend: 'pool' | 'primary';
    /**
     * Profile to tag on the returned descriptor when the backend is shared and
     * therefore not itself scoped to that profile. Null when the backend already
     * belongs to the profile.
     */
    descriptorProfile: null | string;
    /** Whether REST paths on this route must carry `?profile=` to be scoped. */
    scopePath: boolean;
}
/**
 * The one place that answers "which backend serves profile P, and does its
 * REST path need a profile scope?". Six routes, in precedence order:
 *
 *  1. The primary profile owns a local/window backend outright; on a global
 *     remote its label is still carried per request because launch home can
 *     differ from the selected profile.
 *  2. A profile with its own remote override gets a pooled descriptor for that
 *     host, which is already scoped to it.
 *  3. A profile inheriting the app-global remote shares the primary backend —
 *     one host serves every profile — so it is scoped per request instead.
 *  4. An unknown profile under a remote primary shares that remote backend.
 *     A stored local profile remains isolated in its own backend.
 *  5. A local profile REST request that the primary backend can safely scope
 *     reuses that backend, with `?profile=` when the handler accepts it.
 *  6. Any other local profile gets its own pooled backend, spawned with
 *     `--profile`, so its `HERMES_HOME` scopes it.
 *
 * Routing used to be spread across three overlapping predicates that each
 * re-derived part of this table, which is how case 3 ended up registering
 * reapable pool entries for backends it never owned.
 */
declare function resolveProfileBackendRoute(profile: any, opts?: ProfileRouteOptions): ProfileBackendRoute;
/**
 * Reconcile the renderer's desktop-facing profile label with the backend's
 * profile namespace, then add `request.profile` when a shared backend needs it.
 *
 * A managed SSH override can deliberately map local `mara` to remote `default`.
 * Endpoint-level filters (cron list / blueprint instantiate) arrive as an
 * explicit `?profile=mara`; translate only that self-scope. Cross-profile
 * selectors such as `all` or another concrete profile retain their meaning.
 */
declare function pathWithGlobalRemoteProfile(path: any, profile: any, opts?: ProfileRouteOptions): any;
/**
 * Translate an explicit self-profile query from a Desktop routing alias to the
 * backend's own profile namespace (a managed SSH `remoteProfile` can map local
 * `mara` to remote `default`). Only endpoint-declared profile-valued params
 * equal to the alias itself are rewritten; cross-profile selectors (`all`,
 * another concrete profile) and unfiltered paths pass through untouched. Used
 * by the v1 profile route above and by the registry SSH branch of the
 * `hermes:api` handler — both routes reach a backend whose namespace is the
 * remote profile, not the alias.
 */
declare function translateSelfProfileQuery(path: any, profile: any, backendProfile: any): any;
/**
 * Unconditionally scope a REST path to a profile via `?profile=`. Used by the
 * global-remote route above and by registry `sharedRemote` connections (one
 * gateway host serving every profile, scoped per request). An explicit
 * `?profile=` already on the path wins; an empty profile is a no-op.
 */
declare function pathWithProfileScope(path: any, profile: any): any;
export interface RegistryBackendRequestScope {
    remoteProfile?: null | string;
    sharedRemote?: boolean;
}
/**
 * Scope a REST path for a resolved registry backend. Shared remotes serve
 * multiple profiles from one process and need an explicit profile query;
 * isolated SSH backends already own one profile but may translate a Desktop
 * alias in an existing self-profile filter.
 */
declare function pathForRegistryBackendRequest(path: any, profile: any, backend: RegistryBackendRequestScope): any;
/**
 * Registry connection a REST request is explicitly pinned to, or null for the
 * legacy profile-routed path. An explicit `local` id must stay registry-scoped:
 * when the v1 route is remote, only the registry resolver can force the request
 * back to this device. Single-source users omit the id and keep the
 * byte-identical v1 route.
 */
declare function apiRequestRegistryConnectionId(request: any): null | string;
export interface ProfileApiRequestRoute {
    /** Profile passed to ensureBackend; null selects the primary backend. */
    backendProfile: null | string;
    requestPath: string;
}
/**
 * Resolve the two decisions made by the `hermes:api` IPC handler from the same
 * routing table: which backend serves the request, and whether its URL needs a
 * profile query scope.
 */
declare function resolveProfileApiRequest(profile: any, path: any, opts?: ProfileRouteOptions): ProfileApiRequestRoute;
declare function tokenPreview(value: any): string;
/**
 * Classify a gateway's auth mode from its public /api/status body.
 * `auth_required: true` → OAuth gate engaged; otherwise legacy token auth.
 * Returns 'oauth' | 'token'.
 */
declare function authModeFromStatus(statusBody: any): "oauth" | "token";
/**
 * Resolve the effective auth mode for a coerce/save operation.
 * Explicit input wins; otherwise inherit the saved value; default 'token'.
 * Returns 'oauth' | 'token'.
 */
declare function resolveAuthMode(inputAuthMode: any, existingAuthMode: any): "oauth" | "token";
/**
 * True if any cookie in `cookies` is a hermes session ACCESS-token cookie
 * with a non-empty value. `cookies` is an array of {name, value} (the shape
 * Electron's session.cookies.get returns).
 *
 * Note: this is AT-only. A session whose AT cookie has lapsed but whose RT
 * cookie is still alive is STILL connectable (the gateway refreshes the AT on
 * the next request) — use `cookiesHaveLiveSession` for a connectivity/display
 * check. `cookiesHaveSession` remains exported for callers that specifically
 * need to know whether an unexpired access token is present right now.
 */
declare function cookiesHaveSession(cookies: any): boolean;
/**
 * True if the cookie jar holds a credential that can yield an authenticated
 * request — EITHER a live access-token cookie OR a refresh-token cookie. The
 * RT cookie outlives the AT cookie (24h vs ~15min), and the gateway middleware
 * transparently rotates a fresh AT from the RT on the next authenticated
 * request. Gating connectivity on the AT alone would force a full IDP
 * re-login every ~15 min even though a valid 24h RT is sitting in the jar.
 *
 * This answers "should we even attempt to connect / show as signed in?", not
 * "is the access token unexpired?". The authoritative liveness check is still
 * the actual ws-ticket mint at connect time (which surfaces a true 401 when
 * the RT is also dead/revoked).
 */
declare function cookiesHaveLiveSession(cookies: any): boolean;
/**
 * True if the cookie jar holds a live Nous PORTAL (Privy) session — a non-empty
 * `privy-token` (access-token) cookie, or a variant. This is the portal
 * analogue of `cookiesHaveLiveSession`: the portal authenticates via Privy, not
 * the Hermes gateway session cookies, so cloud sign-in / discovery liveness
 * must check THIS, not the gateway helpers. (NAS `auth()` and the `/api/agents`
 * cookie path both key off `privy-token`.)
 */
declare function cookiesHavePrivySession(cookies: any): boolean;
/**
 * True only when the short-lived Privy ACCESS token (`privy-token`) is present
 * — the exact cookie `/api/agents` validates. A jar can satisfy
 * `cookiesHavePrivySession` (renewable session: `privy-session` /
 * `privy-refresh-token`) while failing this check; that gap is the cold-start
 * "Signed in" + "No agents found" contradiction, and the signal that a silent
 * renewal (not an interactive re-login) is the right recovery (#73495).
 */
declare function cookiesHavePrivyAccessToken(cookies: any): boolean;
export { apiRequestRegistryConnectionId, AT_COOKIE_VARIANTS, authModeFromStatus, buildGatewayWsUrl, buildGatewayWsUrlWithTicket, connectionScopeKey, cookiesHaveLiveSession, cookiesHavePrivyAccessToken, cookiesHavePrivySession, cookiesHaveSession, gatewayTicketFailure, gatewayWsUrlIpcResult, hostLabelFromBaseUrl, isGatewayAuthRejection, localProfileEntry, modeIsRemoteLike, normalizeRemoteBaseUrl, normalizeRemoteHeaders, normalizeSshConfig, normAuthMode, pathForRegistryBackendRequest, pathWithGlobalRemoteProfile, pathWithProfileScope, PRIVY_ACCESS_COOKIE_VARIANTS, PRIVY_SESSION_COOKIE_VARIANTS, profileHasRemoteConnection, profileRemoteOverride, profileSshOverride, remoteRequestMatchesBaseUrl, resolveAuthMode, resolveProfileApiRequest, resolveProfileBackendRoute, resolveRemoteSshDashboardProfile, resolveTestWsUrl, RT_COOKIE_VARIANTS, savedProfileSsh, tokenPreview, translateSelfProfileQuery, withTransientRetries };
