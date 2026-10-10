/**
 * ApprovalSigner — Ed25519 cryptographic receipts for approval audit trail.
 *
 * Generates an immutable, verifiable signature over the approval decision
 * tuple (approvalId:actionDigest:decision:decidedAt). Receipts persisted in
 * agent_approval_requests carry this signature for tamper-evident auditing.
 */

import crypto from 'node:crypto';

export class ApprovalSigner {
  readonly publicKeyBase64: string;
  private readonly privateKey: crypto.KeyObject;

  constructor() {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
    this.privateKey = privateKey;
    this.publicKeyBase64 = publicKey
      .export({ type: 'spki', format: 'der' })
      .toString('base64');
  }

  sign(approvalId: string, actionDigest: string, decision: string, decidedAt: string): string {
    const data = Buffer.from(`${approvalId}:${actionDigest}:${decision}:${decidedAt}`);
    return crypto.sign(null, data, this.privateKey).toString('base64');
  }

  verify(
    approvalId: string,
    actionDigest: string,
    decision: string,
    decidedAt: string,
    signatureBase64: string,
  ): boolean {
    const keyBuffer = Buffer.from(this.publicKeyBase64, 'base64');
    const publicKey = crypto.createPublicKey({ key: keyBuffer, type: 'spki', format: 'der' });
    const data = Buffer.from(`${approvalId}:${actionDigest}:${decision}:${decidedAt}`);
    return crypto.verify(null, data, publicKey, Buffer.from(signatureBase64, 'base64'));
  }
}
