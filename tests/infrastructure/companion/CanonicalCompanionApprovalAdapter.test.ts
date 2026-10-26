import { describe, expect, test, beforeEach } from '@jest/globals';
import { CanonicalCompanionApprovalAdapter } from '../../../src/infrastructure/companion/adapters/CanonicalCompanionApprovalAdapter.js';
import { ZavorthProactivePermissionService } from '../../../src/domain/execution/application/ZavorthProactivePermissionService.js';
import {
  PendingExecutionStoreService,
} from '../../../src/domain/execution/infrastructure/PendingExecutionStoreService.js';
import type { CompanionApprovalRequest } from '../../../src/domain/channels/companion/contracts/CompanionVigilanceContracts.js';

function makeRequest(overrides: Partial<CompanionApprovalRequest> = {}): CompanionApprovalRequest {
  return {
    prompt: '[Companion] Approve calendar hold: conflicting meeting',
    toolName: 'calendar_event',
    args: { action: 'hold' },
    category: 'INTERNAL',
    sessionId: 'companion',
    requestedBy: 'companion-vigilance',
    reason: 'Conflicting meeting requires a decision',
    ...overrides,
  };
}

describe('CanonicalCompanionApprovalAdapter', () => {
  let ledger: ZavorthProactivePermissionService;
  let store: PendingExecutionStoreService;

  beforeEach(() => {
    ledger = new ZavorthProactivePermissionService({ filePath: null });
    store = new PendingExecutionStoreService({ filePath: null });
  });

  test('writes the two canonical records: permission ledger + pending store', async () => {
    const adapter = new CanonicalCompanionApprovalAdapter({ permissionLedger: ledger, pendingExecutions: store });

    const receipt = await adapter.requestApproval(makeRequest());

    // The permission ledger (what the human sees and resolves)
    const pending = ledger.listPending();
    expect(pending).toHaveLength(1);
    expect(pending[0].id).toBe(receipt.permissionId);
    expect(pending[0].action).toBe('calendar_event');
    expect(pending[0].reason).toContain('Conflicting meeting');
    expect(pending[0].metadata?.kind).toBe('intent');
    expect(pending[0].metadata?.origin).toBe('companion_vigilance');

    // The pending execution record (what resolvePermission executes after approval)
    const record = store.get(receipt.permissionId);
    expect(record).not.toBeNull();
    expect(record?.kind).toBe('intent');
    expect(record?.toolName).toBe('calendar_event');
    expect(record?.args).toEqual({ action: 'hold' });
    expect(record?.metadata?.origin).toBe('companion_vigilance');
  });

  test('receipt is born pending and never approved', async () => {
    const adapter = new CanonicalCompanionApprovalAdapter({ permissionLedger: ledger, pendingExecutions: store });
    const receipt = await adapter.requestApproval(makeRequest());
    expect(receipt.status).toBe('pending');
    expect(ledger.check(receipt.permissionId)?.status).toBe('pending');
  });

  test('null toolName degrades to a named companion_intent action', async () => {
    const adapter = new CanonicalCompanionApprovalAdapter({ permissionLedger: ledger, pendingExecutions: store });
    const receipt = await adapter.requestApproval(makeRequest({ toolName: null }));

    expect(ledger.check(receipt.permissionId)?.action).toBe('companion_intent');
    expect(store.get(receipt.permissionId)?.toolName).toBeNull();
  });

  test('the canonical resolve path can consume the record: approve → record leaves the store', async () => {
    const adapter = new CanonicalCompanionApprovalAdapter({ permissionLedger: ledger, pendingExecutions: store });
    const receipt = await adapter.requestApproval(makeRequest());

    // This mirrors ZavorthEchoService.resolvePermission's two checks.
    const request = ledger.check(receipt.permissionId);
    expect(request).toBeDefined();
    expect(request?.status).toBe('pending');

    const resolved = ledger.resolve(receipt.permissionId, true);
    expect(resolved).toBe(true);
    expect(ledger.check(receipt.permissionId)?.status).toBe('approved');

    store.delete(receipt.permissionId);
    expect(store.get(receipt.permissionId)).toBeNull();
  });

  test('ledger failure propagates (fail fast, no orphan pending record)', async () => {
    const failingLedger = {
      request: async () => {
        throw new Error('ledger offline');
      },
    };
    const adapter = new CanonicalCompanionApprovalAdapter({ permissionLedger: failingLedger, pendingExecutions: store });

    await expect(adapter.requestApproval(makeRequest())).rejects.toThrow('ledger offline');
    expect(store.list()).toHaveLength(0);
  });
});
