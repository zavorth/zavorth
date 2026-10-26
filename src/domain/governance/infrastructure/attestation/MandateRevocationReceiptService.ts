import { createHash, createHmac, randomUUID } from 'node:crypto';
import type { ProofEvent } from '../../../../contracts/proof/ProofLedgerContract.js';
import { ProofLedgerService } from '../../../execution/infrastructure/proof/ProofLedgerService.js';
import { resolveToolApprovalSigningKeyDetails } from '../../../domain/security/ApprovalSigningKeyService.js';

export type MandateRevocationReceiptPayload = {
  eventType: 'workspace_task_mandate_revoked';
  workspaceId: string;
  mandateId: string;
  taskId: string | null;
  revokedAt: string;
  revokedBy: string;
  reason: string | null;
};

export type SignedMandateRevocationReceipt = {
  payload: MandateRevocationReceiptPayload;
  payloadDigest: string;
  signature: string;
  signatureSource: string;
};

export type MandateRevocationLedgerResult = {
  receipt: SignedMandateRevocationReceipt;
  proofEvent: ProofEvent;
};

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(',')}}`;
}

function digestPayload(payload: MandateRevocationReceiptPayload): string {
  return createHash('sha256').update(stableStringify(payload)).digest('hex');
}

function signDigest(digest: string, signingKey: string): string {
  return createHmac('sha256', signingKey).update(digest).digest('hex');
}

/**
 * Builds the signed revocation receipt for a revoked workspace task mandate.
 * The signature is HMAC-SHA256 over the stable SHA-256 digest of the payload,
 * keyed by the central tool-approval signing key — the same signing material
 * the transaction approval ledger already uses.
 */
export function buildSignedMandateRevocationReceipt(input: {
  payload: MandateRevocationReceiptPayload;
  signingKey?: string;
}): SignedMandateRevocationReceipt {
  const signingKey = input.signingKey ?? resolveToolApprovalSigningKeyDetails().key;
  const signatureSource = input.signingKey ? 'injected-test-key' : resolveToolApprovalSigningKeyDetails().source;
  const payloadDigest = digestPayload(input.payload);
  return {
    payload: input.payload,
    payloadDigest,
    signature: signDigest(payloadDigest, signingKey),
    signatureSource,
  };
}

/**
 * Appends the signed revocation receipt to the proof ledger as a durable,
 * tamper-evident operator record. The signature and digest ride in the event
 * metadata so any consumer can re-verify the receipt offline.
 */
export function appendMandateRevocationReceiptToLedger(input: {
  ledger: ProofLedgerService;
  receipt: SignedMandateRevocationReceipt;
}): MandateRevocationLedgerResult {
  const { payload, signature, signatureSource } = input.receipt;
  const proofEvent = input.ledger.append({
    id: `proof-mandate-revoke-${randomUUID()}`,
    runId: null,
    kind: 'action',
    surface: 'cli',
    title: 'Workspace task mandate revoked',
    summary: `Mandate ${payload.mandateId} revoked for workspace ${payload.workspaceId} by ${payload.revokedBy}${payload.reason ? `: ${payload.reason}` : ''}.`,
    status: 'ok',
    riskLevel: 'low',
    approvalId: null,
    artifacts: [
      { id: payload.mandateId, type: 'mandate', label: 'Revoked workspace task mandate' },
    ],
    source: 'mandate-revocation-receipt',
    metadata: {
      mandateId: payload.mandateId,
      workspaceId: payload.workspaceId,
      taskId: payload.taskId,
      revokedAt: payload.revokedAt,
      revokedBy: payload.revokedBy,
      reason: payload.reason,
      payloadDigest: input.receipt.payloadDigest,
      signature,
      signatureSource,
    },
  });
  return { receipt: input.receipt, proofEvent };
}
