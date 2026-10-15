import { runMandateCli, type MandateCliDeps } from '../../../src/presentation/cli/MandateCli.js';
import { ProofLedgerService } from '../../../src/domain/execution/infrastructure/proof/ProofLedgerService.js';
import { buildSignedMandateRevocationReceipt } from '../../../src/domain/governance/infrastructure/attestation/MandateRevocationReceiptService.js';

describe('zavorth mandate revoke CLI', () => {
  const fixedNow = () => new Date('2026-10-15T12:00:00.000Z');

  function createIO(answers: string[]): { io: NonNullable<MandateCliDeps['io']>; lines: string[] } {
    const lines: string[] = [];
    let promptIndex = 0;
    return {
      lines,
      io: {
        write: (line: string) => { lines.push(line); },
        ask: async () => {
          const answer = answers[promptIndex] ?? '';
          promptIndex += 1;
          return answer;
        },
      },
    };
  }

  function createMandateServiceMock(active: boolean, proposed: boolean) {
    const mandate = {
      mandateId: 'mandate-test-1',
      taskId: 'task-9',
      description: 'Test mandate',
    };
    return {
      getActiveMandate: jest.fn(() => (active ? mandate : null)),
      getProposedMandate: jest.fn(() => (proposed ? mandate : null)),
      revokeMandate: jest.fn(),
    };
  }

  it('prints usage for bare zavorth mandate and exits 0', async () => {
    const { io, lines } = createIO([]);
    const exitCode = await runMandateCli([], { io, now: fixedNow });
    expect(exitCode).toBe(0);
    expect(lines[0]).toContain('Zavorth workspace task mandate CLI');
  });

  it('requires --workspace and exits 1', async () => {
    const { io, lines } = createIO([]);
    const exitCode = await runMandateCli(['revoke'], { io, now: fixedNow });
    expect(exitCode).toBe(1);
    expect(lines.some((l) => l.includes('--workspace <id> is required'))).toBe(true);
  });

  it('is idempotent when there is no active or proposed mandate', async () => {
    const { io, lines } = createIO([]);
    const service = createMandateServiceMock(false, false);
    const exitCode = await runMandateCli(
      ['revoke', '--workspace', 'ws-a', '--json'],
      { io, now: fixedNow, mandateService: service },
    );
    expect(exitCode).toBe(0);
    expect(service.revokeMandate).not.toHaveBeenCalled();
    const jsonLine = lines.find((l) => l.startsWith('{'));
    expect(JSON.parse(jsonLine ?? '{}').revoked).toBe(false);
  });

  it('declines the revoke when the confirmation answer is not "revoke"', async () => {
    const { io, lines } = createIO(['nope']);
    const service = createMandateServiceMock(true, false);
    const exitCode = await runMandateCli(
      ['revoke', '--workspace', 'ws-a'],
      { io, now: fixedNow, mandateService: service },
    );
    expect(exitCode).toBe(1);
    expect(service.revokeMandate).not.toHaveBeenCalled();
    expect(lines.some((l) => l.includes('Confirmation declined'))).toBe(true);
  });

  it('revokes with confirmation and records a signed receipt in the ledger', async () => {
    const { io, lines } = createIO(['revoke']);
    const service = createMandateServiceMock(true, false);
    const ledger = new ProofLedgerService();
    const exitCode = await runMandateCli(
      ['revoke', '--workspace', 'ws-a', '--reason', 'operator requested stop', '--json'],
      { io, now: fixedNow, mandateService: service, ledger },
    );

    expect(exitCode).toBe(0);
    expect(service.revokeMandate).toHaveBeenCalledWith('ws-a');

    const jsonLine = lines.find((l) => l.startsWith('{'));
    const payload = JSON.parse(jsonLine ?? '{}');
    expect(payload.ok).toBe(true);
    expect(payload.revoked).toBe(true);
    expect(payload.mandateId).toBe('mandate-test-1');
    expect(payload.receipt.payloadDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(payload.receipt.signature).toMatch(/^[a-f0-9]{64}$/);
    expect(payload.receipt.revokedAt).toBe('2026-10-15T12:00:00.000Z');

    const events = ledger.list({});
    expect(events).toHaveLength(1);
    expect(events[0]?.kind).toBe('action');
    expect(events[0]?.title).toBe('Workspace task mandate revoked');
    expect(events[0]?.metadata?.mandateId).toBe('mandate-test-1');
    expect(events[0]?.metadata?.payloadDigest).toBe(payload.receipt.payloadDigest);
    expect(events[0]?.metadata?.signature).toBe(payload.receipt.signature);
  });

  it('skips the interactive prompt with --yes for non-interactive pipelines', async () => {
    const { io, lines } = createIO([]);
    const service = createMandateServiceMock(false, true);
    const ledger = new ProofLedgerService();
    const exitCode = await runMandateCli(
      ['revoke', '--workspace', 'ws-b', '--yes'],
      { io, now: fixedNow, mandateService: service, ledger },
    );
    expect(exitCode).toBe(0);
    expect(service.revokeMandate).toHaveBeenCalledWith('ws-b');
    expect(lines.some((l) => l.includes('Mandate mandate-test-1 revoked'))).toBe(true);
  });

  it('uses the real singleton service when none is injected', async () => {
    const { io } = createIO([]);
    const exitCode = await runMandateCli(['revoke', '--workspace', 'ws-none', '--yes', '--json'], {
      io,
      now: fixedNow,
      ledger: new ProofLedgerService(),
    });
    expect(exitCode).toBe(0);
  });

  it('signature is deterministic for identical payloads and signing keys', async () => {
    const payload = {
      eventType: 'workspace_task_mandate_revoked' as const,
      workspaceId: 'ws-a',
      mandateId: 'mandate-test-1',
      taskId: 'task-9',
      revokedAt: '2026-10-15T12:00:00.000Z',
      revokedBy: 'cli-operator',
      reason: null,
    };
    const first = buildSignedMandateRevocationReceipt({ payload, signingKey: 'unit-test-signing-key-0000000000' });
    const second = buildSignedMandateRevocationReceipt({ payload, signingKey: 'unit-test-signing-key-0000000000' });
    expect(first.signature).toBe(second.signature);
    expect(first.signatureSource).toBe('injected-test-key');
    const tampered = buildSignedMandateRevocationReceipt({
      payload: { ...payload, mandateId: 'mandate-other' },
      signingKey: 'unit-test-signing-key-0000000000',
    });
    expect(tampered.signature).not.toBe(first.signature);
  });
});
