import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export type ControlSessionPrincipalKind = 'user' | 'service' | 'device' | 'agent';

export type ControlSessionAuthenticationStrength =
  | 'local-trusted-device'
  | 'managed-identity'
  | 'legacy-scoped-token'
  | 'system';

export interface ControlSessionOpenRequest {
  tenantId: string;
  principalId: string;
  workspaceId: string;
  scope: string;
  authenticationStrength: ControlSessionAuthenticationStrength;
  principalKind?: ControlSessionPrincipalKind;
  scopes?: readonly string[];
}

/** Session identity exposed to boundary compositions. Never includes the secret. */
export type ControlSessionView = {
  id: string;
  tenantId: string;
  principalId: string;
  principalKind: ControlSessionPrincipalKind;
  authenticationStrength: ControlSessionAuthenticationStrength;
  scope: string;
  scopes: readonly string[];
  workspaceId: string;
  issuedAt: string;
  lastRenewedAt: string;
  expiresAt: string;
  revocationVersion: number;
};

/** A freshly issued session plus the one-time credential used to present it. */
export type IssuedControlSession = {
  session: ControlSessionView;
  secret: string;
};

export interface ControlSessionRevocationPort {
  getRevocationVersion(scope: { tenantId: string; sessionId: string; principalId: string }): number;
  getCurrentVersion(): number;
  revoke(request: {
    expectedVersion: number;
    reason?: string;
    tenantId?: string;
    sessionId?: string;
    principalId?: string;
  }): unknown;
}

export interface LocalControlSessionServiceOptions {
  now?: () => Date;
  idleTtlMs?: number;
  absoluteTtlMs?: number;
  revocationAuthority?: ControlSessionRevocationPort;
}

export type LocalControlSessionServiceErrorCode =
  | 'INVALID_CREDENTIAL'
  | 'SESSION_EXPIRED'
  | 'SESSION_NOT_FOUND'
  | 'INVALID_REQUEST';

export class LocalControlSessionServiceError extends Error {
  public readonly code: LocalControlSessionServiceErrorCode;

  public constructor(code: LocalControlSessionServiceErrorCode, message: string) {
    super(`[LocalControlSessionService] ${message}`);
    this.name = 'LocalControlSessionServiceError';
    this.code = code;
  }
}

const DEFAULT_IDLE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_ABSOLUTE_TTL_MS = 12 * 60 * 60 * 1000;
const MIN_TTL_MS = 60 * 1000;
const MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const openRequestSchema = z.object({
  tenantId: z.string().trim().min(1).max(512),
  principalId: z.string().trim().min(1).max(512),
  workspaceId: z.string().trim().min(1).max(512),
  scope: z.string().trim().min(1).max(512),
  authenticationStrength: z.enum(['local-trusted-device', 'managed-identity', 'legacy-scoped-token', 'system']),
  principalKind: z.enum(['user', 'service', 'device', 'agent']).optional(),
  scopes: z.array(z.string().trim().min(1).max(512)).optional(),
}).strict();

type StoredSession = Omit<ControlSessionView, 'scopes'> & {
  scopes: readonly string[];
  secretDigest: string;
};

function hashSessionSecret(secret: string): string {
  return createHash('sha256').update(`zavorth-control-session/v1:${secret}`, 'utf8').digest('hex');
}

function ttlFrom(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(Math.max(Math.trunc(value), MIN_TTL_MS), MAX_TTL_MS);
}

/**
 * Local, renewable control-session authority for operator surfaces.
 *
 * The service owns the only mapping between an opaque session credential and a
 * principal, so browser and API boundaries never learn a reusable secret from a
 * page, global, URL, or log line. Session secrets are stored only as SHA-256
 * digests, sessions expire by idleness and absolute lifetime, and revocation is
 * delegated to the canonical revocation authority so a revoked session,
 * principal, or tenant fails closed on the next authorization request.
 *
 * Revocation of a principal or tenant ends every session already issued to it.
 * A credential that is still accepted by an authentication boundary can open a
 * new session afterwards, which is why operator credentials themselves are
 * replaced by renewable sessions at the browser boundary.
 */
export class LocalControlSessionService {
  private readonly now: () => Date;
  private readonly idleTtlMs: number;
  private readonly absoluteTtlMs: number;
  private readonly revocationAuthority?: ControlSessionRevocationPort;
  private readonly sessions = new Map<string, StoredSession>();

  public constructor(options: LocalControlSessionServiceOptions = {}) {
    this.now = options.now || (() => new Date());
    this.idleTtlMs = ttlFrom(options.idleTtlMs, DEFAULT_IDLE_TTL_MS);
    this.absoluteTtlMs = ttlFrom(options.absoluteTtlMs, DEFAULT_ABSOLUTE_TTL_MS);
    this.revocationAuthority = options.revocationAuthority;
  }

  public openSession(request: ControlSessionOpenRequest): IssuedControlSession {
    const parsed = this.parseOpenRequest(request);
    const issuedAt = this.now();
    const secret = randomUUID();
    const stored: StoredSession = {
      id: randomUUID(),
      tenantId: parsed.tenantId,
      principalId: parsed.principalId,
      principalKind: parsed.principalKind || 'user',
      authenticationStrength: parsed.authenticationStrength,
      scope: parsed.scope,
      scopes: Object.freeze(parsed.scopes ? [...parsed.scopes] : []),
      workspaceId: parsed.workspaceId,
      secretDigest: hashSessionSecret(secret),
      issuedAt: issuedAt.toISOString(),
      lastRenewedAt: issuedAt.toISOString(),
      expiresAt: new Date(issuedAt.getTime() + this.idleTtlMs).toISOString(),
      revocationVersion: this.readRevocationVersion({
        tenantId: parsed.tenantId,
        sessionId: '',
        principalId: parsed.principalId,
      }),
    };

    this.sessions.set(stored.id, stored);
    return { session: this.toView(stored), secret };
  }

  /**
   * Returns the newest live session of a principal, opening one when the
   * principal has none. Legacy token authentication uses this path: the token
   * stays the presenting credential and the session supplies expiry, renewal,
   * and revocation semantics. No session secret is returned, because the caller
   * did not present one and must not receive a reusable one.
   */
  public ensurePrincipalSession(request: ControlSessionOpenRequest): ControlSessionView {
    const parsed = this.parseOpenRequest(request);
    return this.listPrincipalSessions(parsed.principalId)[0] || this.openSession(request).session;
  }

  public resumeSession(secret: string): ControlSessionView {
    return this.toView(this.requireLiveStored(secret));
  }

  /** Renews a live session, extending only the idleness window. */
  public renewSession(secret: string): ControlSessionView {
    const stored = this.requireLiveStored(secret);
    const now = this.now();
    const absoluteLimit = Date.parse(stored.issuedAt) + this.absoluteTtlMs;
    const idleLimit = now.getTime() + this.idleTtlMs;
    const renewed: StoredSession = {
      ...stored,
      lastRenewedAt: now.toISOString(),
      expiresAt: new Date(Math.min(idleLimit, absoluteLimit)).toISOString(),
    };
    this.sessions.set(renewed.id, renewed);
    return this.toView(renewed);
  }

  /** Closes a session and revokes its authority for every later request. */
  public closeSession(secret: string): void {
    const stored = this.findBySecret(String(secret || '').trim());
    if (!stored) {
      return;
    }
    this.sessions.delete(stored.id);
    this.revoke({ sessionId: stored.id }, 'control session closed');
  }

  /**
   * Revokes every session of a principal. Records stay in memory so the denial
   * is reported by the revocation authority itself; expired records are dropped
   * lazily when they are next presented.
   */
  public revokePrincipal(principalId: string, reason?: string): void {
    const normalized = String(principalId || '').trim();
    if (!normalized) {
      throw new LocalControlSessionServiceError('INVALID_REQUEST', 'A principal is required for revocation.');
    }
    this.revoke({ principalId: normalized }, reason || 'principal revoked');
  }

  /** Revokes every session of a tenant. */
  public revokeTenant(tenantId: string, reason?: string): void {
    const normalized = String(tenantId || '').trim();
    if (!normalized) {
      throw new LocalControlSessionServiceError('INVALID_REQUEST', 'A tenant is required for revocation.');
    }
    this.revoke({ tenantId: normalized }, reason || 'tenant revoked');
  }

  /** Lists the sessions a principal may still use: live and not revoked. */
  public listPrincipalSessions(principalId: string): ControlSessionView[] {
    return [...this.sessions.values()]
      .filter((stored) => stored.principalId === principalId
        && !this.isExpired(stored)
        && !this.isRevoked(stored))
      .sort((left, right) => Date.parse(right.issuedAt) - Date.parse(left.issuedAt))
      .map((stored) => this.toView(stored));
  }

  private requireLiveStored(secret: string): StoredSession {
    const normalized = String(secret || '').trim();
    if (!normalized) {
      throw new LocalControlSessionServiceError('INVALID_CREDENTIAL', 'A session credential is required.');
    }

    const stored = this.findBySecret(normalized);
    if (!stored) {
      throw new LocalControlSessionServiceError('SESSION_NOT_FOUND', 'The presented session does not exist.');
    }
    if (this.isExpired(stored)) {
      this.sessions.delete(stored.id);
      throw new LocalControlSessionServiceError('SESSION_EXPIRED', 'The presented session has expired.');
    }
    if (this.isRevoked(stored)) {
      this.sessions.delete(stored.id);
      throw new LocalControlSessionServiceError('SESSION_EXPIRED', 'The presented session is no longer valid.');
    }

    return stored;
  }

  private isRevoked(stored: StoredSession): boolean {
    return stored.revocationVersion !== this.readRevocationVersion({
      tenantId: stored.tenantId,
      sessionId: stored.id,
      principalId: stored.principalId,
    });
  }

  private revoke(
    scope: { sessionId?: string; principalId?: string; tenantId?: string },
    reason: string,
  ): void {
    if (!this.revocationAuthority?.revoke || typeof this.revocationAuthority.getCurrentVersion !== 'function') {
      return;
    }

    this.revocationAuthority.revoke({
      ...scope,
      expectedVersion: this.revocationAuthority.getCurrentVersion(),
      reason,
    });
  }

  private readRevocationVersion(scope: { tenantId: string; sessionId: string; principalId: string }): number {
    if (!this.revocationAuthority?.getRevocationVersion) {
      return 0;
    }
    const version = this.revocationAuthority.getRevocationVersion(scope);
    return Number.isInteger(version) && version >= 0 ? version : 0;
  }

  private parseOpenRequest(request: ControlSessionOpenRequest): z.infer<typeof openRequestSchema> {
    const parsed = openRequestSchema.safeParse(request);
    if (!parsed.success) {
      throw new LocalControlSessionServiceError('INVALID_REQUEST', 'Control session request is invalid.');
    }
    return parsed.data;
  }

  private isExpired(stored: StoredSession): boolean {
    const expiresAt = Date.parse(stored.expiresAt);
    return !Number.isFinite(expiresAt) || expiresAt <= this.now().getTime();
  }

  private findBySecret(secret: string): StoredSession | null {
    const digest = hashSessionSecret(secret);
    for (const stored of this.sessions.values()) {
      if (stored.secretDigest.length === digest.length
        && timingSafeEqual(Buffer.from(stored.secretDigest, 'utf8'), Buffer.from(digest, 'utf8'))) {
        return stored;
      }
    }
    return null;
  }

  private toView(stored: StoredSession): ControlSessionView {
    return Object.freeze({
      id: stored.id,
      tenantId: stored.tenantId,
      principalId: stored.principalId,
      principalKind: stored.principalKind,
      authenticationStrength: stored.authenticationStrength,
      scope: stored.scope,
      scopes: stored.scopes,
      workspaceId: stored.workspaceId,
      issuedAt: stored.issuedAt,
      lastRenewedAt: stored.lastRenewedAt,
      expiresAt: stored.expiresAt,
      revocationVersion: stored.revocationVersion,
    });
  }
}