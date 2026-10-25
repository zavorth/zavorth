import { describe, expect, it } from 'vitest';
import { attachReceiptIntegrity, verifyReceiptIntegrity } from '../../src/domain/governance/infrastructure/attestation/ReceiptIntegrityService';

const receipt = {
  schemaVersion: 1 as const,
  surface: 'visual-receipt' as const,
  id: 'receipt-test',
  missionId: 'mission-test',
  generatedAt: '2026-09-09T00:00:00.000Z',
  mode: 'simple' as const,
  summary: { title: 'Test', risk: 'low' as const, outcome: 'done', filesRead: 1, filesChanged: 0, actionsBlocked: 0, networkUsed: 0, networkBlocked: 0, approvals: 0, rollbackAvailable: false },
  simpleText: 'Recorded.',
  advanced: { policyBroker: 'required' as const, trustPlane: 'active' as const, zavorthControlCanExecute: false as const, sandboxMutationMode: 'dry-run' as const, approvalOptions: [], artifacts: [] },
  redaction: { rawSecretsPresent: false as const, policy: 'secretrefs-only' as const },
};

describe('receipt integrity', () => {
  it('attaches and verifies a canonical digest', () => {
    const signed = attachReceiptIntegrity(receipt);
    expect(verifyReceiptIntegrity(signed).state).toBe('verified');
  });

  it('detects payload tampering', () => {
    const signed = attachReceiptIntegrity(receipt);
    const tampered = { ...signed, simpleText: 'Changed.' };
    expect(verifyReceiptIntegrity(tampered).state).toBe('tampered');
  });
});
