/**
 * Pure auth decision helpers for the native-app flow. Each function is a
 * choice that was once a real runtime bug; pinning them here keeps call
 * sites from drifting back to the buggy shapes:
 *
 *  1. resolveJsonBody — token/refresh POST bodies stay raw objects (the
 *     fetch layer owns stringification; pre-stringifying double-encodes).
 *  2. oauthSessionIsLive — signed in when EITHER a native bearer OR a live
 *     cookie session exists; gating on the cookie alone loops the UI.
 *  3. resolveOauthRestAuth — bearer when present, else cookie partition.
 *  4. resolveReadinessProbeAuth — the boot probe authenticates exactly
 *     like the rest of the connection.
 *  5. oauthGuardMayHardFail — a gated gateway is not necessarily an OAuth
 *     gateway; password-only providers must not hard-fail the guard.
 *  6. resolveGatedDownloadAuth — downloads present the SAME credentials
 *     as oauth REST.
 */
import { readStatusCode } from './ConnectionProfile.js';

/**
 * The request body to hand to the JSON fetch layer: returned UNCHANGED.
 * Callers must NOT pre-stringify — that double-encodes into a JSON string
 * the gateway's models reject.
 */
export function resolveJsonBody<T>(body: T): T {
  return body;
}

/** True when an oauth gateway should be treated as signed-in (either credential suffices). */
export function oauthSessionIsLive(hasNativeToken: boolean, hasCookieSession: boolean): boolean {
  return hasNativeToken || hasCookieSession;
}

export type OauthRestAuth = { kind: 'bearer'; token: string } | { kind: 'cookie' };

/** Prefer the native bearer when a non-empty access token exists, else the cookie partition. */
export function resolveOauthRestAuth(nativeAccessToken: string | null | undefined): OauthRestAuth {
  if (nativeAccessToken) {
    return { kind: 'bearer', token: nativeAccessToken };
  }

  return { kind: 'cookie' };
}

export type ReadinessProbeAuth = OauthRestAuth | { kind: 'token'; token: string | null } | { kind: 'public' };

/**
 * Decide how the boot readiness probe authenticates: oauth reuses the REST
 * choice, token presents the connection token, local stays public. Sending
 * credentials is what lets a missing route surface as a real 404 instead
 * of an auth-wall 401 that looks identical to a rejected session.
 */
export function resolveReadinessProbeAuth(
  authMode: string | null | undefined,
  nativeAccessToken?: string | null,
  connectionToken?: string | null,
): ReadinessProbeAuth {
  if (authMode === 'oauth') {
    return resolveOauthRestAuth(nativeAccessToken);
  }

  if (authMode === 'token') {
    return { kind: 'token', token: connectionToken ?? null };
  }

  return { kind: 'public' };
}

export type GatedDownloadAuth = OauthRestAuth | { kind: 'token'; token: string | null };

/** Downloads present the SAME credentials as oauth REST (bearer-first), else the connection token. */
export function resolveGatedDownloadAuth(
  authMode: string | null | undefined,
  nativeAccessToken?: string | null,
  connectionToken?: string | null,
): GatedDownloadAuth {
  if (authMode === 'oauth') {
    return resolveOauthRestAuth(nativeAccessToken);
  }

  return { kind: 'token', token: connectionToken ?? null };
}

export interface AdvertisedAuthProvider {
  name?: string;
  supportsPassword?: boolean;
}

/** Dashboard `basic` auth is username/password; status often lists it as a bare string. */
const PASSWORD_PROVIDER_NAMES = new Set(['basic']);

const OAUTH_NOT_SIGNED_IN_MESSAGE =
  'Remote Zavorth gateway uses OAuth, but you are not signed in. ' +
  'Open Settings → Gateway and click "Sign in", or switch back to Local.';

const OAUTH_SESSION_EXPIRED_MESSAGE =
  'Your remote gateway session has expired. Open Settings → Gateway and click "Sign in" again.';

/** Normalize provider objects *or* bare status names into one shape. */
export function normalizeAdvertisedAuthProviders(providers: unknown): AdvertisedAuthProvider[] {
  if (!Array.isArray(providers)) {
    return [];
  }

  const out: AdvertisedAuthProvider[] = [];

  for (const provider of providers) {
    if (typeof provider === 'string') {
      const name = provider.trim();

      if (!name) {
        continue;
      }

      out.push({ name, supportsPassword: PASSWORD_PROVIDER_NAMES.has(name) });
      continue;
    }

    if (!provider || typeof provider !== 'object') {
      continue;
    }

    const raw = provider as AdvertisedAuthProvider & { supports_password?: boolean };
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';

    if (!name) {
      continue;
    }

    const supportsPassword =
      typeof raw.supportsPassword === 'boolean'
        ? raw.supportsPassword
        : typeof raw.supports_password === 'boolean'
          ? raw.supports_password
          : PASSWORD_PROVIDER_NAMES.has(name);

    out.push({ name, supportsPassword });
  }

  return out;
}

/**
 * A 401/403 on the ticket mint is "session expired" only when a decryptable
 * native token set existed; otherwise it is plain "not signed in".
 */
export function oauthTicketFailureAuthMessage(hasDecryptableNativeSession: boolean): string {
  return hasDecryptableNativeSession ? OAUTH_SESSION_EXPIRED_MESSAGE : OAUTH_NOT_SIGNED_IN_MESSAGE;
}

/**
 * Whether the oauth pre-flight guard may hard-fail "not signed in". False
 * only when EVERY advertised provider is password-based (such a gateway
 * cannot satisfy the native/cookie checks by construction). Unknown or
 * empty lists keep the strict guard for older backends.
 */
export function oauthGuardMayHardFail(providers: unknown): boolean {
  const named = normalizeAdvertisedAuthProviders(providers);

  if (named.length === 0) {
    return true;
  }

  return !named.every((provider) => provider.supportsPassword);
}

/**
 * Whether a rejected native-bearer request earns ONE forced rotation
 * before the rejection counts as confirmed. Only a structured 401
 * qualifies: 403 is a policy refusal rotation cannot change, and
 * transport failures say nothing about the credential.
 */
export function shouldRotateNativeTokenAfterRejection(error: unknown): boolean {
  return readStatusCode(error) === 401;
}
