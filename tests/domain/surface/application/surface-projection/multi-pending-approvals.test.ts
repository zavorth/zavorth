import {
  registerPendingSurfaceApproval,
  resolvePendingSurfaceApproval,
  updatePendingSurfaceApprovalStatus,
  clearPendingSurfaceApproval,
  clearPendingSurfaceApprovalsByApprovalId,
  resetPendingSurfaceApprovalIndexForTests,
} from '../../../../../src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.js';

describe('Unit Test: Multi-Pending Approvals & Idempotency Key Isolation', () => {
  beforeEach(() => {
    resetPendingSurfaceApprovalIndexForTests();
  });

  it('manages multiple independent pending approvals for the same channel chat', () => {
    const entry1 = registerPendingSurfaceApproval({
      approvalId: 'appr-task-1',
      surface: 'slack',
      chatId: 'general-channel',
      messageId: 'msg-101',
      idempotencyKey: 'task-1-idem',
      status: 'pending',
    });

    const entry2 = registerPendingSurfaceApproval({
      approvalId: 'appr-task-2',
      surface: 'slack',
      chatId: 'general-channel',
      messageId: 'msg-102',
      idempotencyKey: 'task-2-idem',
      status: 'pending',
    });

    expect(entry1.approvalId).toBe('appr-task-1');
    expect(entry2.approvalId).toBe('appr-task-2');

    // Resolving by explicit messageId targets the exact pending approval
    const resolved1 = resolvePendingSurfaceApproval({
      surface: 'slack',
      chatId: 'general-channel',
      messageId: 'msg-101',
    });
    expect(resolved1?.approvalId).toBe('appr-task-1');

    const resolved2 = resolvePendingSurfaceApproval({
      surface: 'slack',
      chatId: 'general-channel',
      messageId: 'msg-102',
    });
    expect(resolved2?.approvalId).toBe('appr-task-2');
  });

  it('supports lowercase status transitions (pending -> deferred -> resolved)', () => {
    registerPendingSurfaceApproval({
      approvalId: 'appr-lifecycle',
      surface: 'telegram',
      chatId: 'chat-dev',
      messageId: 'msg-500',
      status: 'pending',
    });

    // Defer
    updatePendingSurfaceApprovalStatus({
      surface: 'telegram',
      chatId: 'chat-dev',
      messageId: 'msg-500',
      status: 'deferred',
    });

    let current = resolvePendingSurfaceApproval({
      surface: 'telegram',
      chatId: 'chat-dev',
      messageId: 'msg-500',
    });
    expect(current?.status).toBe('deferred');

    // Resolve
    updatePendingSurfaceApprovalStatus({
      surface: 'telegram',
      chatId: 'chat-dev',
      messageId: 'msg-500',
      status: 'resolved',
    });

    current = resolvePendingSurfaceApproval({
      surface: 'telegram',
      chatId: 'chat-dev',
      messageId: 'msg-500',
    });
    expect(current?.status).toBe('resolved');
  });

  it('clears matching approvals across different surfaces upon resolution (omnichannel sync)', () => {
    registerPendingSurfaceApproval({
      approvalId: 'shared-approval-999',
      surface: 'web',
      chatId: 'web-session-1',
      messageId: 'm-web-1',
    });

    registerPendingSurfaceApproval({
      approvalId: 'shared-approval-999',
      surface: 'discord',
      chatId: 'dc-ops-room',
      messageId: 'm-dc-1',
    });

    const clearedCount = clearPendingSurfaceApprovalsByApprovalId('shared-approval-999');
    expect(clearedCount).toBe(2);

    expect(resolvePendingSurfaceApproval({ surface: 'web', chatId: 'web-session-1' })).toBeNull();
    expect(resolvePendingSurfaceApproval({ surface: 'discord', chatId: 'dc-ops-room' })).toBeNull();
  });
});
