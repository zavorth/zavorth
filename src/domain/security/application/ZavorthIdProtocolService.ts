import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

export interface ZavorthInstanceIdentity {
  readonly instanceId: string;
  readonly displayName: string;
  readonly trustTier: 'owner' | 'peer' | 'external';
  readonly createdAtMs: number;
}

export interface ZavorthSignedInvite {
  readonly inviteId: string;
  readonly issuerInstanceId: string;
  readonly targetLabel: string;
  readonly scopes: readonly string[];
  readonly issuedAtMs: number;
  readonly expiresAtMs: number;
  readonly singleUse: boolean;
  readonly signatureHex: string;
}

export interface InviteVerificationResult {
  readonly valid: boolean;
  readonly reason?: string;
  readonly invite?: ZavorthSignedInvite;
}

/**
 * Signed peer-identity and invite protocol (`zavorth-id`) for federated
 * Zavorth instances. Uses HMAC-SHA256 with constant-time signature comparison,
 * expiration enforcement, single-use consumption, and explicit trust allowlists.
 */
export class ZavorthIdProtocolService {
  private readonly instanceId: string;
  private readonly secretKey: Buffer;
  private readonly nowMs: () => number;
  private readonly allowedPeers = new Map<string, ZavorthInstanceIdentity>();
  private readonly issuedInvites = new Map<string, ZavorthSignedInvite>();
  private readonly consumedInviteIds = new Set<string>();
  private readonly revokedInviteIds = new Set<string>();

  constructor(options?: {
    readonly instanceId?: string;
    readonly secretKey?: string | Buffer;
    readonly nowMs?: () => number;
  }) {
    this.instanceId = options?.instanceId?.trim() || `zv_${randomUUID()}`;
    this.secretKey =
      typeof options?.secretKey === 'string'
        ? Buffer.from(options.secretKey, 'utf8')
        : Buffer.isBuffer(options?.secretKey)
          ? options.secretKey
          : randomBytes(32);
    this.nowMs = options?.nowMs ?? (() => Date.now());
  }

  public getInstanceId(): string {
    return this.instanceId;
  }

  public createInvite(input: {
    readonly targetLabel: string;
    readonly scopes?: readonly string[];
    readonly ttlMs?: number;
    readonly singleUse?: boolean;
  }): ZavorthSignedInvite {
    const issuedAtMs = this.nowMs();
    const ttlMs = Math.max(10_000, input.ttlMs ?? 3_600_000);
    const inviteId = `inv_${randomUUID()}`;
    const scopes = (input.scopes ?? ['session:read']).map((s) => s.trim()).filter(Boolean);
    const singleUse = input.singleUse ?? true;
    const expiresAtMs = issuedAtMs + ttlMs;

    const unsignedPayload = this.canonicalInviteString({
      inviteId,
      issuerInstanceId: this.instanceId,
      targetLabel: input.targetLabel.trim(),
      scopes,
      issuedAtMs,
      expiresAtMs,
      singleUse,
    });
    const signatureHex = createHmac('sha256', this.secretKey).update(unsignedPayload).digest('hex');

    const invite: ZavorthSignedInvite = {
      inviteId,
      issuerInstanceId: this.instanceId,
      targetLabel: input.targetLabel.trim(),
      scopes,
      issuedAtMs,
      expiresAtMs,
      singleUse,
      signatureHex,
    };

    this.issuedInvites.set(inviteId, invite);
    return invite;
  }

  public revokeInvite(inviteId: string): boolean {
    if (!this.issuedInvites.has(inviteId)) return false;
    this.revokedInviteIds.add(inviteId);
    return true;
  }

  public verifyAndConsumeInvite(
    invite: ZavorthSignedInvite,
    peerInstance?: { readonly instanceId: string; readonly displayName: string },
  ): InviteVerificationResult {
    if (this.revokedInviteIds.has(invite.inviteId)) {
      return { valid: false, reason: 'invite-revoked' };
    }
    if (invite.singleUse && this.consumedInviteIds.has(invite.inviteId)) {
      return { valid: false, reason: 'invite-already-consumed' };
    }
    if (this.nowMs() > invite.expiresAtMs) {
      return { valid: false, reason: 'invite-expired' };
    }

    const expectedHex = createHmac('sha256', this.secretKey)
      .update(this.canonicalInviteString(invite))
      .digest('hex');

    const providedBuf = Buffer.from(invite.signatureHex, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
      return { valid: false, reason: 'invalid-signature' };
    }

    if (invite.singleUse) {
      this.consumedInviteIds.add(invite.inviteId);
    }

    if (peerInstance) {
      this.allowedPeers.set(peerInstance.instanceId, {
        instanceId: peerInstance.instanceId,
        displayName: peerInstance.displayName,
        trustTier: 'peer',
        createdAtMs: this.nowMs(),
      });
    }

    return { valid: true, invite };
  }

  public listAllowedPeers(): readonly ZavorthInstanceIdentity[] {
    return [...this.allowedPeers.values()];
  }

  public isPeerAllowed(instanceId: string): boolean {
    return this.allowedPeers.has(instanceId);
  }

  private canonicalInviteString(invite: Omit<ZavorthSignedInvite, 'signatureHex'>): string {
    return JSON.stringify({
      inviteId: invite.inviteId,
      issuerInstanceId: invite.issuerInstanceId,
      targetLabel: invite.targetLabel,
      scopes: [...invite.scopes].sort(),
      issuedAtMs: invite.issuedAtMs,
      expiresAtMs: invite.expiresAtMs,
      singleUse: invite.singleUse,
    });
  }
}
