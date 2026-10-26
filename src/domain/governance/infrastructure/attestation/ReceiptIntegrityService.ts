import { createHash } from 'node:crypto';
import type { ZavorthVisualReceiptContract } from '../../../../contracts/ui/ZavorthVisualReceiptContract.js';

export type ReceiptIntegrity = {
  algorithm: 'sha256';
  digest: string;
  verified: boolean;
  state: 'verified' | 'unverifiable' | 'tampered';
};

export function receiptIntegrityPayload(receipt: ZavorthVisualReceiptContract): string {
  const { integrity: _integrity, ...payload } = receipt;
  return stableJson(payload);
}

export function computeReceiptDigest(receipt: ZavorthVisualReceiptContract): string {
  return createHash('sha256').update(receiptIntegrityPayload(receipt), 'utf8').digest('hex');
}

export function attachReceiptIntegrity(receipt: ZavorthVisualReceiptContract): ZavorthVisualReceiptContract {
  const digest = computeReceiptDigest(receipt);
  return { ...receipt, integrity: { algorithm: 'sha256', digest } };
}

export function verifyReceiptIntegrity(receipt: ZavorthVisualReceiptContract): ReceiptIntegrity {
  const expected = receipt.integrity?.digest;
  if (!expected) return { algorithm: 'sha256', digest: computeReceiptDigest(receipt), verified: false, state: 'unverifiable' };
  const digest = computeReceiptDigest(receipt);
  return {
    algorithm: 'sha256',
    digest,
    verified: expected === digest,
    state: expected === digest ? 'verified' : 'tampered',
  };
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
}
