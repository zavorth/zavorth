/**
 * native-oauth.ts
 *
 * Pure, electron-free helpers for the desktop's RFC 8252 (OAuth 2.0 for Native
 * Apps) login to a gated Hermes gateway: system-browser + loopback redirect +
 * PKCE, with tokens returned to the app (never browser session cookies).
 *
 * Kept standalone (no `import 'electron'`) so it unit-tests with `node --test`
 * — same pattern as connection-config.ts. main.ts owns the electron-coupled
 * parts (the actual http.Server loopback listener, shell.openExternal, and
 * safeStorage keychain writes) and calls these helpers for the pure logic.
 *
 * Why the gateway brokers the flow (not a direct desktop→IDP client): the
 * upstream IDP (Nous Portal) issues a per-gateway-instance client_id and only
 * accepts a redirect_uri on the gateway's own origin, so a desktop loopback
 * redirect can't be a direct Portal client. Instead the gateway exposes
 * /auth/native/{authorize,token,refresh}: it is the authorization server to
 * the desktop and an OAuth client to Portal. The desktop still gets the full
 * RFC 8252 experience — its own PKCE pair, its own loopback redirect, tokens
 * it stores itself.
 *
 * Capability detection: the gateway advertises supported flows on the public
 * /api/status `auth_flows` array. `native_pkce` present ⇒ use this flow;
 * absent (older gateway) ⇒ the caller falls back to the embedded-webview
 * cookie flow. This is the "observable ladder / compatibility fallback tied to
 * an identified older runtime" the desktop guide requires.
 */
import { type AdvertisedAuthProvider } from './native-auth-decisions';
declare const NATIVE_FLOW_ID = "native_pkce";
export interface NativePkcePair {
    verifier: string;
    challenge: string;
    method: 'S256';
}
export interface NativeTokenSet {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    provider: string;
    userId: string;
}
/**
 * Generate a PKCE verifier/challenge pair (S256). The verifier is 32 random
 * bytes base64url-encoded (43 chars, within RFC 7636's 43–128 range).
 */
export declare function generatePkcePair(randomImpl?: (n: number) => Buffer): NativePkcePair;
/** A high-entropy CSRF `state` value for the loopback round trip. */
export declare function generateState(randomImpl?: (n: number) => Buffer): string;
/**
 * True if a gateway `/api/status` body advertises the native PKCE flow.
 * Tolerant of the field being absent (older gateway) or malformed.
 */
export declare function statusSupportsNativeFlow(statusBody: any): boolean;
/**
 * Decide the login strategy for a gated gateway from its status body and
 * advertised provider capabilities.
 *
 * Returns 'native' when the gateway advertises native_pkce AND at least one
 * non-password provider is available; 'embedded' when all providers are
 * password-only, the gateway lacks native_pkce, or forceEmbedded is set.
 *
 * Provider metadata is discovered from /api/auth/providers (separate from
 * /api/status). When absent (older gateway), the decision falls through to
 * the auth_flows check — existing compatibility is preserved.
 *
 * `forceEmbedded` lets a user/setting or an env override pin the legacy flow
 * (e.g. a corporate proxy that blocks loopback). Precedence written down here,
 * in one place, as a pure function — per the desktop "observable ladder" rule.
 */
export declare function resolveLoginStrategy(statusBody: any, opts?: {
    forceEmbedded?: boolean;
    providers?: AdvertisedAuthProvider[];
}): 'native' | 'embedded';
/**
 * Build the gateway `/auth/native/authorize` URL the system browser opens.
 * `redirectUri` is the desktop's loopback callback (127.0.0.1:<port>/...).
 * `provider` is optional — omitted lets the gateway pick when it has exactly
 * one session provider (the common hosted case).
 */
export declare function buildNativeAuthorizeUrl(baseUrl: string, params: {
    challenge: string;
    redirectUri: string;
    state: string;
    provider?: string;
}): string;
/** The `/auth/native/token` endpoint URL for a gateway base URL. */
export declare function nativeTokenUrl(baseUrl: string): string;
/** The `/auth/native/refresh` endpoint URL for a gateway base URL. */
export declare function nativeRefreshUrl(baseUrl: string): string;
/**
 * Parse the loopback redirect the gateway sends the browser to. Returns the
 * `code` + `state`, or throws with the gateway's `error` if the flow failed.
 * `expectedState` MUST match (CSRF defense — RFC 6749 §10.12); a mismatch
 * throws rather than proceeding.
 */
export declare function parseLoopbackCallback(requestUrl: string, expectedState: string): {
    code: string;
};
/**
 * Normalize a `/auth/native/token` (or refresh) JSON response into a
 * NativeTokenSet, validating the shape. Throws on a missing/short access
 * token so a malformed response fails loudly rather than storing junk.
 */
export declare function parseTokenResponse(body: any): NativeTokenSet;
/**
 * Validate a token set loaded from the encrypted local store.
 *
 * The stored representation is already normalized as NativeTokenSet and
 * therefore uses camelCase. Gateway token responses use snake_case and
 * remain handled separately by parseTokenResponse().
 */
export declare function parseStoredTokenSet(body: any): NativeTokenSet;
/**
 * True when a stored token set is at/near expiry and should be refreshed
 * before use. `skewSeconds` refreshes slightly early to avoid a race where
 * the token expires in flight (mirrors the server's 60s cookie floor).
 */
export declare function tokenNeedsRefresh(tokens: Pick<NativeTokenSet, 'expiresAt'>, nowSeconds: number, skewSeconds?: number): boolean;
export { NATIVE_FLOW_ID };
