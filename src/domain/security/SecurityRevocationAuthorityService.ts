import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export type SecurityRevocationScope = {
  tenantId: string;
  sessionId: string;
  principalId: string;
};

export type SecurityRevocationRequest = Partial<SecurityRevocationScope> & {
  reason?: string | null;
};

export type SecurityRevocationRecord = {
  id: string;
  /** Revision of this record's own scope; contexts present it until it changes. */
  version: number;
  /** Monotonic revision of the whole authority, used for compare-and-swap. */
  revision: number;
  scopeKey: string;
  revokedAt: string;
  reason: string | null;
  tenantId?: string;
  sessionId?: string;
  principalId?: string;
};

export type SecurityRevocationState = {
  revision: number;
  counters: Record<string, number>;
  records: SecurityRevocationRecord[];
};

export type SecurityRevocationAuthorityServiceErrorCode =
  | 'INVALID_SCOPE'
  | 'INVALID_STATE'
  | 'STALE_REVOCATION';

export class SecurityRevocationAuthorityServiceError extends Error {
  public readonly code: SecurityRevocationAuthorityServiceErrorCode;

  public constructor(code: SecurityRevocationAuthorityServiceErrorCode, message: string) {
    super(`[SecurityRevocationAuthorityService] ${message}`);
    this.name = 'SecurityRevocationAuthorityServiceError';
    this.code = code;
  }
}

export interface SecurityRevocationAuthorityServiceOptions {
  rootDir?: string;
  now?: () => Date;
}

const identifierSchema = z.string().trim().min(1).max(512);

const stateSchema = z.object({
  revision: z.number().int().nonnegative(),
  counters: z.record(z.string().trim().min(1).max(512), z.number().int().nonnegative()).default({}),
  records: z.array(z.object({
    id: z.string().trim().min(1),
    version: z.number().int().positive(),
    revision: z.number().int().positive(),
    scopeKey: z.string().trim().min(1).max(512),
    revokedAt: z.string().datetime({ offset: true }),
    reason: z.string().nullable(),
    tenantId: identifierSchema.optional(),
    sessionId: identifierSchema.optional(),
    principalId: identifierSchema.optional(),
  }).strict()).default([]),
}).strict();

/**
 * Local revocation authority for security contexts.
 *
 * Revocation is versioned per scope. A revocation of a session, a principal, or
 * a tenant advances only that scope's counter, and a security context is valid
 * only while it presents the current counter for its own scope. Revoking one
 * session therefore never denies an unrelated session, and every revoked session,
 * principal, or tenant fails closed on the next authorization request.
 *
 * The state file is the single source of truth, so the authority is fail-closed:
 * unreadable or invalid state denies requests instead of silently reviving
 * authority.
 */
export class SecurityRevocationAuthorityService {
  private readonly statePath: string;
  private readonly now: () => Date;

  public constructor(options: SecurityRevocationAuthorityServiceOptions = {}) {
    this.statePath = path.resolve(
      options.rootDir || path.join(process.cwd(), 'data', 'runtime', 'security', 'revocation'),
    );
    this.now = options.now || (() => new Date());
  }

  /**
   * Returns the current revocation version that applies to a scope: the highest
   * counter among the tenant, session, and principal keys of that scope.
   */
  public getRevocationVersion(scope: SecurityRevocationScope): number {
    const state = this.readState();
    return this.applicableVersion(state, scope);
  }

  /** Returns the monotonic revision of the authority, used for compare-and-swap. */
  public getCurrentVersion(): number {
    return this.readState().revision;
  }

  public revoke(request: SecurityRevocationRequest & { expectedVersion: number }): SecurityRevocationRecord {
    const scope = this.normalizeRevocationScope(request);
    const state = this.readState();
    if (!Number.isInteger(request.expectedVersion) || request.expectedVersion !== state.revision) {
      throw new SecurityRevocationAuthorityServiceError(
        'STALE_REVOCATION',
        'The expected revocation revision does not match the active revision.',
      );
    }

    const scopeKey = this.resolveScopeKey(scope);
    const nextScopeVersion = (state.counters[scopeKey] || 0) + 1;
    const record: SecurityRevocationRecord = {
      id: randomUUID(),
      version: nextScopeVersion,
      revision: state.revision + 1,
      scopeKey,
      revokedAt: this.now().toISOString(),
      reason: this.normalizeReason(request.reason),
      ...scope,
    };

    this.writeState({
      revision: record.revision,
      counters: { ...state.counters, [scopeKey]: nextScopeVersion },
      records: [...state.records, record],
    });

    return record;
  }

  private applicableVersion(state: SecurityRevocationState, scope: SecurityRevocationScope): number {
    const keys = [
      this.tenantKey(scope.tenantId),
      this.sessionKey(scope.sessionId),
      this.principalKey(scope.principalId),
    ].filter((key): key is string => key.length > 0);

    return keys.reduce((current, key) => Math.max(current, state.counters[key] || 0), 0);
  }

  private tenantKey(tenantId: string | undefined): string {
    const value = String(tenantId || '').trim();
    return value ? `tenant:${value}` : '';
  }

  private sessionKey(sessionId: string | undefined): string {
    const value = String(sessionId || '').trim();
    return value ? `session:${value}` : '';
  }

  private principalKey(principalId: string | undefined): string {
    const value = String(principalId || '').trim();
    return value ? `principal:${value}` : '';
  }

  /**
   * A revocation advances exactly one scope: the most specific one provided, so
   * closing one session cannot revoke its whole tenant or principal.
   */
  private resolveScopeKey(scope: Partial<SecurityRevocationScope>): string {
    const sessionKey = this.sessionKey(scope.sessionId);
    if (sessionKey) {
      return sessionKey;
    }
    const principalKey = this.principalKey(scope.principalId);
    if (principalKey) {
      return principalKey;
    }
    return this.tenantKey(scope.tenantId);
  }

  private normalizeRevocationScope(
    request: Omit<SecurityRevocationRequest, 'reason'>,
  ): Partial<SecurityRevocationScope> {
    const parsed = z.object({
      tenantId: identifierSchema.optional(),
      sessionId: identifierSchema.optional(),
      principalId: identifierSchema.optional(),
    }).strict().safeParse({
      tenantId: request.tenantId,
      sessionId: request.sessionId,
      principalId: request.principalId,
    });

    if (!parsed.success) {
      throw new SecurityRevocationAuthorityServiceError('INVALID_SCOPE', 'Revocation scope is invalid.');
    }

    if (!parsed.data.tenantId && !parsed.data.sessionId && !parsed.data.principalId) {
      throw new SecurityRevocationAuthorityServiceError('INVALID_SCOPE', 'Revocation requires tenant, session, or principal scope.');
    }

    return parsed.data;
  }

  private normalizeReason(reason: string | null | undefined): string | null {
    const normalized = String(reason || '').trim();
    return normalized.length > 0 ? normalized : null;
  }

  private readState(): SecurityRevocationState {
    const statePath = path.join(this.statePath, 'revocation.json');
    if (!fs.existsSync(statePath)) {
      return { revision: 0, counters: {}, records: [] };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    } catch (error: unknown) {
      throw new SecurityRevocationAuthorityServiceError(
        'INVALID_STATE',
        `Revocation state is not readable: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const result = stateSchema.safeParse(parsed);
    if (!result.success) {
      throw new SecurityRevocationAuthorityServiceError('INVALID_STATE', 'Revocation state failed validation.');
    }

    /**
     * The parsed records are normalised into the declared record shape before
     * they leave the boundary, because the schema and the declared type do not
     * agree on how an absent reason is represented: the schema keeps it
     * nullable, while the declared record always carries a `reason` — `null`
     * when there is none. Normalising here means every consumer sees one
     * shape regardless of which compiler configuration parsed the file.
     */
    const records: SecurityRevocationRecord[] = result.data.records.map((record) => ({
      ...record,
      reason: record.reason ?? null,
    }));

    return { revision: result.data.revision, counters: result.data.counters, records };
  }

  private writeState(state: SecurityRevocationState): void {
    fs.mkdirSync(this.statePath, { recursive: true });
    const temporaryPath = path.join(this.statePath, `${process.pid}.${state.revision}.tmp`);
    fs.writeFileSync(
      temporaryPath,
      `${JSON.stringify(state, null, 2)}\n`,
      { encoding: 'utf8', flag: 'wx' },
    );
    fs.renameSync(temporaryPath, path.join(this.statePath, 'revocation.json'));
  }
}