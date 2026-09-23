import { v4 as uuidv4 } from 'uuid';

/**
 * F26.5 — Scoped capability grants: NL-friendly, TTL-enforced, reversibility-aware.
 * Operates on top of the existing ToolApprovalEnvelope semantics (deadline is
 * honored by the envelope's TTL). This service crafts and later verifies scoped
 * grants for capability execution, without coupling to any specific surface.
 */

export type CapabilityGrantInput = {
  capabilityId: string;
  operations: string[];
  ttlMinutes: number;
  scopeNote?: string;
  reversible?: boolean;
  blastRadiusEstimate?: string;
  subjectId?: string;
};

export type CapabilityGrant = {
  grantId: string;
  capabilityId: string;
  operations: string[];
  grantedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  scopeNote: string;
  reversible: boolean;
  blastRadiusEstimate: string;
  subjectId: string;
};

export type CapabilityGrantVerification = {
  ok: boolean;
  reason: string;
};

export class ScopedCapabilityGrantService {
  private readonly grants = new Map<string, CapabilityGrant>();
  private readonly now: () => Date;

  public constructor(options: { now?: () => Date } = {}) {
    this.now = options.now || (() => new Date());
  }

  public issueGrant(input: CapabilityGrantInput): CapabilityGrant {
    const grantedAt = this.now().toISOString();
    const expiresAt = new Date(this.now().getTime() + input.ttlMinutes * 60_000).toISOString();
    const grant: CapabilityGrant = {
      grantId: `cap-grant-${uuidv4()}`,
      capabilityId: input.capabilityId,
      operations: [...input.operations],
      grantedAt,
      expiresAt,
      revokedAt: null,
      scopeNote: input.scopeNote || 'scoped capability execution',
      reversible: input.reversible === true,
      blastRadiusEstimate: input.blastRadiusEstimate || 'local',
      subjectId: input.subjectId || 'anonymous',
    };
    this.grants.set(grant.grantId, grant);
    return { ...grant };
  }

  public revokeGrant(grantId: string): boolean {
    const grant = this.grants.get(grantId);
    if (!grant) return false;
    grant.revokedAt = this.now().toISOString();
    return true;
  }

  public verifyGrant(grantId: string, operation: string): CapabilityGrantVerification {
    const grant = this.grants.get(grantId);
    if (!grant) return { ok: false, reason: 'grant_not_found' };
    if (grant.revokedAt) return { ok: false, reason: 'grant_revoked' };
    if (Date.parse(grant.expiresAt) < this.now().getTime()) {
      return { ok: false, reason: 'grant_expired' };
    }
    if (!grant.operations.includes(operation) && !grant.operations.includes('any')) {
      return { ok: false, reason: 'operation_not_in_scope' };
    }
    return { ok: true, reason: 'grant_active' };
  }

  public listActive(): CapabilityGrant[] {
    return [...this.grants.values()].filter(
      (grant) => !grant.revokedAt && Date.parse(grant.expiresAt) >= this.now().getTime(),
    );
  }

  public toAuditNL(grantId: string, question?: string): string {
    const grant = this.grants.get(grantId);
    if (!grant) return `No grant found for id ${grantId}.`;
    const parts = [
      `Grant ${grant.grantId}`,
      `capability=${grant.capabilityId}`,
      `expires ${grant.expiresAt}`,
      `revoked=${grant.revokedAt ?? 'no'}`,
      `irreversible=${grant.reversible ? 'no' : 'yes'}`,
      `operations=${grant.operations.join(',')}`,
      `blastRadius=${grant.blastRadiusEstimate}`,
    ];
    if (question) parts.push(`question: ${question}`);
    return parts.join(' | ');
  }
}
