/**
 * Pure RFC 8252 (OAuth 2.0 for Native Apps) helpers for login to a gated
 * gateway: system-browser + loopback redirect + PKCE, with tokens returned
 * to the app (never browser session cookies).
 *
 * The gateway brokers the flow: it is the authorization server to the
 * desktop and an OAuth client to the upstream portal, which only accepts a
 * redirect_uri on the gateway's own origin. The desktop still gets its own
 * PKCE pair, its own loopback redirect, and tokens it stores itself.
 *
 * Capability detection: the gateway advertises supported flows on the
 * public /api/status `auth_flows` array. `native_pkce` present uses this
 * flow; absent (older gateway) the caller falls back to the embedded
 * cookie flow — a compatibility fallback tied to an identified older
 * runtime, with precedence written down in resolveLoginStrategy.
 */

import { createHash, randomBytes } from 'node:crypto';

import { oauthGuardMayHardFail, type AdvertisedAuthProvider } from './NativeAuthDecisions.js';

/** The gateway status field that lists supported auth flows. */
export const NATIVE_FLOW_ID = 'native_pkce';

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

/** base64url without `=` padding (RFC 7636). */
function b64url(raw: Buffer): string {
  return raw.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** PKCE verifier/challenge pair (S256); verifier is 32 random bytes (43 chars). */
export function generatePkcePair(randomImpl: (n: number) => Buffer = randomBytes): NativePkcePair {
  const verifier = b64url(randomImpl(32));
  const challenge = b64url(createHash('sha256').update(verifier, 'ascii').digest());

  return { verifier, challenge, method: 'S256' };
}

/** A high-entropy CSRF `state` value for the loopback round trip. */
export function generateState(randomImpl: (n: number) => Buffer = randomBytes): string {
  return b64url(randomImpl(24));
}

/** True when a gateway `/api/status` body advertises the native PKCE flow. */
export function statusSupportsNativeFlow(statusBody: unknown): boolean {
  const flows =
    statusBody && typeof statusBody === 'object' ? (statusBody as { auth_flows?: unknown }).auth_flows : undefined;

  return Array.isArray(flows) && flows.includes(NATIVE_FLOW_ID);
}

/**
 * Decide the login strategy for a gated gateway: 'native' when the gateway
 * advertises native_pkce AND at least one non-password provider exists;
 * 'embedded' when all providers are password-only, the gateway lacks
 * native_pkce, or forceEmbedded is set.
 */
export function resolveLoginStrategy(
  statusBody: unknown,
  opts: { forceEmbedded?: boolean; providers?: AdvertisedAuthProvider[] } = {},
): 'native' | 'embedded' {
  if (opts.forceEmbedded) {
    return 'embedded';
  }

  if (!oauthGuardMayHardFail(opts.providers)) {
    return 'embedded';
  }

  return statusSupportsNativeFlow(statusBody) ? 'native' : 'embedded';
}

/**
 * Build the gateway `/auth/native/authorize` URL the system browser opens.
 * `provider` is optional — omitted lets the gateway pick when it has
 * exactly one session provider.
 */
export function buildNativeAuthorizeUrl(
  baseUrl: string,
  params: { challenge: string; redirectUri: string; state: string; provider?: string },
): string {
  const parsed = new URL(baseUrl);
  const prefix = parsed.pathname.replace(/\/+$/, '');

  const query = new URLSearchParams({
    code_challenge: params.challenge,
    code_challenge_method: 'S256',
    redirect_uri: params.redirectUri,
    state: params.state,
  });

  if (params.provider) {
    query.set('provider', params.provider);
  }

  return `${parsed.protocol}//${parsed.host}${prefix}/auth/native/authorize?${query.toString()}`;
}

/** The `/auth/native/token` endpoint URL for a gateway base URL. */
export function nativeTokenUrl(baseUrl: string): string {
  const parsed = new URL(baseUrl);
  const prefix = parsed.pathname.replace(/\/+$/, '');

  return `${parsed.protocol}//${parsed.host}${prefix}/auth/native/token`;
}

/** The `/auth/native/refresh` endpoint URL for a gateway base URL. */
export function nativeRefreshUrl(baseUrl: string): string {
  const parsed = new URL(baseUrl);
  const prefix = parsed.pathname.replace(/\/+$/, '');

  return `${parsed.protocol}//${parsed.host}${prefix}/auth/native/refresh`;
}

/**
 * Parse the loopback redirect. Returns the `code`, or throws with the
 * gateway's `error`. `expectedState` MUST match (CSRF defense); a mismatch
 * never redeems the code.
 */
export function parseLoopbackCallback(requestUrl: string, expectedState: string): { code: string } {
  const parsed = new URL(requestUrl, 'http://127.0.0.1');
  const error = parsed.searchParams.get('error');

  if (error) {
    const desc = parsed.searchParams.get('error_description') || '';
    throw new Error(`Gateway rejected native login: ${error}${desc ? ` (${desc})` : ''}`);
  }

  const code = parsed.searchParams.get('code') || '';
  const state = parsed.searchParams.get('state') || '';

  if (!code) {
    throw new Error('Loopback callback missing authorization code');
  }

  if (!expectedState || state !== expectedState) {
    throw new Error('Loopback callback state mismatch (possible CSRF)');
  }

  return { code };
}

function recordOf(body: unknown): Record<string, unknown> {
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

/**
 * Normalize a `/auth/native/token` (or refresh) JSON response into a
 * NativeTokenSet, validating the shape. Throws on a missing access token.
 */
export function parseTokenResponse(body: unknown): NativeTokenSet {
  const record = recordOf(body);
  const accessToken = String(record.access_token || '');

  if (!accessToken) {
    throw new Error('Gateway token response missing access_token');
  }

  const expiresAt = Number(record.expires_at);

  return {
    accessToken,
    refreshToken: String(record.refresh_token || ''),
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : 0,
    provider: String(record.provider || ''),
    userId: String(record.user_id || ''),
  };
}

/**
 * Validate a token set loaded from the encrypted local store. Stored sets
 * are already normalized camelCase; gateway responses are snake_case and
 * stay with parseTokenResponse.
 */
export function parseStoredTokenSet(body: unknown): NativeTokenSet {
  const record = recordOf(body);
  const accessToken = String(record.accessToken || '');

  if (!accessToken) {
    throw new Error('Stored token set missing accessToken');
  }

  const expiresAt = Number(record.expiresAt);

  return {
    accessToken,
    refreshToken: String(record.refreshToken || ''),
    expiresAt: Number.isFinite(expiresAt) ? expiresAt : 0,
    provider: String(record.provider || ''),
    userId: String(record.userId || ''),
  };
}

/**
 * True when a stored token set is at/near expiry and should be refreshed
 * before use. `skewSeconds` refreshes slightly early to avoid a race where
 * the token expires in flight.
 */
export function tokenNeedsRefresh(
  tokens: Pick<NativeTokenSet, 'expiresAt'>,
  nowSeconds: number,
  skewSeconds = 60,
): boolean {
  if (!tokens || !Number.isFinite(tokens.expiresAt) || tokens.expiresAt <= 0) {
    return true;
  }

  return nowSeconds >= tokens.expiresAt - skewSeconds;
}
