/**
 * Server-derived request authority for the management surface.
 *
 * Two rules make this module a boundary rather than a convenience helper:
 *
 * 1. Identity is resolved from a credential the server can verify — a signed
 *    session cookie or a stored API key. A body field, a query parameter, a URL
 *    segment, or a header naming an actor is a *claim*, never a proof, so it is
 *    only read to compare it against the resolved principal and reject a
 *    mismatch. This is what stops `{"requestedBy": "someone-else"}` from
 *    acting as that principal.
 * 2. A state change authenticated by an ambient browser credential must also
 *    prove it came from this site. Next.js applies that Origin-versus-Host
 *    comparison to Server Actions, but a Route Handler is a plain endpoint and
 *    receives no such protection for free, so it is enforced here before any
 *    effect runs.
 *
 * The module reads only what a route handler is guaranteed to have (the Web
 * `Request`), so it can be exercised directly in tests without a Next runtime.
 */

import { jwtVerify } from 'jose';
import { logger } from '@/shared/utils/logger';

/**
 * The principal every verified credential on this surface resolves to.
 *
 * The management session signs `{ authenticated: true }` with no subject, so
 * there is exactly one operator identity to resolve. Keeping the value in one
 * place means the web boundary and the native HTTP boundary name the same local
 * operator instead of inventing a second one per surface.
 */
export const MANAGEMENT_OPERATOR_PRINCIPAL_ID = 'local-operator';

export type RequestCredentialKind = 'session-cookie' | 'api-key' | 'local-operator';

export type RequestPrincipal = {
  /** Server-derived identity, never read from a request body or query. */
  principalId: string;
  kind: RequestCredentialKind;
  /**
   * How the credential travels. `cookie` means the browser attaches it
   * automatically, which is what makes a cross-origin state change possible;
   * `bearer` means a client chose to send it, which it cannot be tricked into;
   * `local` means no credential was presented and the deployment itself
   * declared that authentication is not required, so the authority comes from
   * the deployment's configuration rather than from a secret.
   */
  presentation: 'cookie' | 'bearer' | 'local';
};

export type RequestAuthorityDenial = {
  status: 401 | 403;
  message: string;
  type: 'unauthorized' | 'forbidden';
};

export type ResolvedRequestAuthority =
  | { ok: true; principal: RequestPrincipal }
  | { ok: false; denial: RequestAuthorityDenial };

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Field names a client may use to *claim* an actor identity. */
const DECLARED_ACTOR_FIELDS = [
  'requestedBy',
  'userId',
  'actorId',
  'actor',
  'principalId',
  'operatorId',
  'approvedBy',
  'owner',
  'author',
] as const;

function authorizationHeader(request: Request): string {
  return String(request.headers?.get?.('authorization') || '').trim();
}

function cookieValue(request: Request, name: string): string {
  for (const entry of String(request.headers?.get?.('cookie') || '').split(';')) {
    const [cookieName, ...rest] = entry.trim().split('=');
    if (cookieName === name) {
      return decodeURIComponent(rest.join('=').trim());
    }
  }
  return '';
}

export function isStateChangingMethod(method: string): boolean {
  return STATE_CHANGING_METHODS.has(String(method || '').trim().toUpperCase());
}

/**
 * The host this deployment believes it serves, honouring a proxy's forwarded
 * host. Both values are server-visible request facts that a cross-site attacker
 * cannot influence: the browser sends `Host`, and the proxy sets the forward.
 */
export function effectiveRequestHost(request: Request): string {
  const forwarded = String(request.headers?.get?.('x-forwarded-host') || '')
    .split(',')[0]
    .trim();
  return (forwarded || String(request.headers?.get?.('host') || '').trim()).toLowerCase();
}

function effectiveRequestScheme(request: Request): string {
  const forwarded = String(request.headers?.get?.('x-forwarded-proto') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwarded === 'https' || forwarded === 'http') {
    return forwarded;
  }
  try {
    return new URL(request.url).protocol.replace(':', '') || 'http';
  } catch {
    return 'http';
  }
}

function normalizeOrigin(value: string): string {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  try {
    const url = new URL(raw);
    const port = url.port || (url.protocol === 'https:' ? '443' : '80');
    return `${url.protocol.replace(':', '')}://${url.hostname.toLowerCase()}:${port}`;
  } catch {
    return '';
  }
}

/**
 * Rejects a state-changing request that a browser would send on this site's
 * behalf but that did not originate from this site.
 *
 * Only cookie-authenticated and local-operator requests are gated: a bearer
 * credential is not attached automatically, so a cross-site page cannot cause
 * one to be sent and the CSRF premise does not apply. The comparison mirrors
 * what Next.js does internally for Server Actions (Origin against Host /
 * X-Forwarded-Host).
 */
export function crossOriginMutationDenial(
  request: Request,
  principal: RequestPrincipal,
): RequestAuthorityDenial | null {
  if (!isStateChangingMethod(request.method)) {
    return null;
  }
  if (principal.presentation !== 'cookie' && principal.presentation !== 'local') {
    return null;
  }

  const origin = normalizeOrigin(String(request.headers?.get?.('origin') || ''));
  if (!origin) {
    return {
      status: 403,
      type: 'forbidden',
      message: 'A state-changing request must declare its origin.',
    };
  }

  const host = effectiveRequestHost(request);
  const scheme = effectiveRequestScheme(request);
  const port = host.includes(':') ? host.slice(host.lastIndexOf(':') + 1) : scheme === 'https' ? '443' : '80';
  const hostname = host.includes(':') ? host.slice(0, host.lastIndexOf(':')) : host;
  const expected = `${scheme}://${hostname.toLowerCase()}:${port}`;

  if (origin !== expected) {
    return {
      status: 403,
      type: 'forbidden',
      message: 'Request origin does not match this deployment.',
    };
  }

  return null;
}

/**
 * Decides whether a credential-less request may act as the local operator.
 *
 * The default denies: a composition that wants the local-no-password posture
 * must inject it, which keeps the decision visible at the call site instead of
 * baked into the module as a bypass nobody opted into.
 */
const defaultLocalOperatorAuthority = (): Promise<boolean> => Promise.resolve(false);

/**
 * Resolves the principal behind a request, or a denial explaining why none
 * could be resolved. An unverifiable credential is a denial, never a fallback
 * to a less-privileged or more-privileged identity.
 */
export async function resolveRequestPrincipal(
  request: Request,
  options: {
    /** Injected in tests; defaults to the stored-key validator. */
    validateApiKey?: (key: string) => Promise<boolean>;
    apiKeyPrincipalId?: (key: string) => Promise<string | null>;
    /**
     * Decides whether a request that presented *no* credential may still act as
     * the local operator because this deployment declared that authentication
     * is not required. Injected rather than imported so this module keeps its
     * promise of being exercisable without a Next runtime, and so the posture
     * is an explicit decision at the composition root instead of a default the
     * module grants itself.
     *
     * It is consulted only when no credential was presented at all: a
     * credential that was presented and failed to verify stays a denial and is
     * never upgraded into the local operator.
     */
    localOperatorAuthority?: () => Promise<boolean>;
  } = {},
): Promise<ResolvedRequestAuthority> {
  /**
   * True once the request presented *something* claiming to be a credential,
   * whether or not it verified. This is what stops the local-operator path from
   * being reached by a request that offered a bad credential and nothing else:
   * an unverifiable credential is a denial, never a reason to fall back to a
   * weaker-but-still-authoritative identity.
   */
  let presentedCredential = false;

  const bearer = /^Bearer\s+(.+)$/i.exec(authorizationHeader(request));
  if (bearer) {
    presentedCredential = true;
    const key = bearer[1].trim();
    const isValid = options.validateApiKey
      ? await options.validateApiKey(key)
      : await defaultValidateApiKey(key);
    if (!isValid) {
      return denial(403, 'forbidden', 'The presented API key is not valid.');
    }
    const ownerId = options.apiKeyPrincipalId
      ? await options.apiKeyPrincipalId(key)
      : await defaultApiKeyPrincipalId(key);
    // A key that authenticates but cannot be attributed to a principal is
    // denied. Two fallbacks were considered and both are worse than a denial.
    //
    // Deriving the name from the secret (`key.slice(-8)`) is a credential leak,
    // not a cosmetic one. The legacy format is `sk-{random8}`, so the last eight
    // characters *are* the whole secret. The current format is
    // `sk-{machineId}-{keyId}-{crc8}`, where the CRC is a PBKDF2 output over
    // `machineId + keyId`; recovering `keyId` is a 24-bit search, and with the
    // public machine id and the observed CRC it yields a complete working key.
    // Either way the fragment lands in canvas comment authorship, lock owners,
    // and sandbox attribution — persisted, operator-readable files.
    //
    // Falling back to the operator principal is a privilege escalation in the
    // opposite direction: an API key may be model-restricted, rate-limited, or
    // bound to one machine, while the operator principal is none of those. A
    // caller holding a weaker credential must not be able to claim a stronger
    // one by presenting it in a state the server cannot name.
    //
    // So the rule stays the one this module states everywhere else: a
    // credential the server cannot fully resolve is a denial, never a fallback.
    if (!ownerId) {
      return denial(
        403,
        'forbidden',
        'The presented API key could not be attributed to a principal.',
      );
    }
    return ok({
      principalId: ownerId,
      kind: 'api-key',
      presentation: 'bearer',
    });
  }

  const sessionSecret = cookieValue(request, 'auth_token');
  if (sessionSecret) {
    presentedCredential = true;
  }
  if (sessionSecret && process.env.JWT_SECRET) {
    try {
      const { payload } = await jwtVerify(
        sessionSecret,
        new TextEncoder().encode(process.env.JWT_SECRET),
        { algorithms: ['HS256'] },
      );
      if (payload.authenticated === true) {
        return ok({
          // The management session is the local operator session; it carries no
          // per-user subject, so the operator principal is resolved here rather
          // than read from a client-supplied field.
          principalId: MANAGEMENT_OPERATOR_PRINCIPAL_ID,
          kind: 'session-cookie',
          presentation: 'cookie',
        });
      }
    } catch (error) { logger.debug('An expired or tampered session token is a denial, not an anonymous pass.', error); }
  }

  // No credential was presented at all. Before denying, ask the composition
  // whether this deployment declared that authentication is not required, in
  // which case a local operator may still act. The default answer is `no`, so
  // a boundary that does not opt in fails closed.
  //
  // The `presentedCredential` guard is the point: a request that offered a
  // credential the server could not verify is denied here rather than quietly
  // re-admitted as the local operator. Without it, presenting garbage would be
  // a strictly better strategy than presenting nothing on a no-password
  // deployment, and an expired session would silently become a configuration
  // grant instead of a session that ended.
  const localOperatorAuthority =
    options.localOperatorAuthority ?? defaultLocalOperatorAuthority;
  if (!presentedCredential && (await localOperatorAuthority())) {
    return ok({
      principalId: MANAGEMENT_OPERATOR_PRINCIPAL_ID,
      kind: 'local-operator',
      presentation: 'local',
    });
  }

  return denial(401, 'unauthorized', 'Authentication required.');
}

/**
 * Full gate for a state-changing management request: authenticate, then apply
 * the origin rule, then report the actor the request may act as.
 */
export async function resolveMutationAuthority(
  request: Request,
  options: Parameters<typeof resolveRequestPrincipal>[1] = {},
): Promise<
  | { ok: true; principal: RequestPrincipal }
  | { ok: false; denial: RequestAuthorityDenial }
> {
  const resolved = await resolveRequestPrincipal(request, options);
  if (!resolved.ok) {
    return resolved;
  }
  const crossOrigin = crossOriginMutationDenial(request, resolved.principal);
  if (crossOrigin) {
    return { ok: false, denial: crossOrigin };
  }
  return resolved;
}

/**
 * Reports the actor a request may act as, or `null` when the body claims an
 * actor other than the authenticated principal.
 *
 * A declared actor is only honoured when it names the resolved principal: the
 * surface has one operator identity and no delegation proof is presented over
 * this transport, so acting *for* another actor is refused instead of silently
 * rewritten into the caller's own identity (which would make an impersonation
 * attempt indistinguishable from a self-request in the audit trail).
 */
export function resolveDeclaredActorId(
  body: Record<string, unknown> | null | undefined,
  principal: RequestPrincipal,
): string | null {
  const source = body && typeof body === 'object' ? body : {};
  for (const field of DECLARED_ACTOR_FIELDS) {
    const declared = String(source[field] ?? '').trim();
    if (!declared) {
      continue;
    }
    return declared === principal.principalId ? principal.principalId : null;
  }
  return principal.principalId;
}

function ok(principal: RequestPrincipal): ResolvedRequestAuthority {
  return { ok: true, principal };
}

function denial(
  status: 401 | 403,
  type: 'unauthorized' | 'forbidden',
  message: string,
): ResolvedRequestAuthority {
  return { ok: false, denial: { status, type, message } };
}

async function defaultValidateApiKey(key: string): Promise<boolean> {
  try {
    const { validateApiKey } = await import('@/lib/db/apiKeys');
    return (await validateApiKey(key)) === true;
  } catch {
    return false;
  }
}

async function defaultApiKeyPrincipalId(key: string): Promise<string | null> {
  try {
    const { getApiKeyMetadata } = await import('@/lib/db/apiKeys');
    const metadata = await getApiKeyMetadata(key);
    return metadata?.id ? `api-key:${metadata.id}` : null;
  } catch {
    return null;
  }
}