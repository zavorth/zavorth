import { createHash } from 'node:crypto';
import {
  CANONICAL_OPERATION_PAYLOAD_VERSION,
  canonicalizeValue,
  computeOperationHash,
  registerPendingSurfaceApproval,
  resolvePendingSurfaceApproval,
  updatePendingSurfaceApprovalStatus,
  clearPendingSurfaceApproval,
  clearPendingSurfaceApprovalsByApprovalId,
  resetPendingSurfaceApprovalIndexForTests,
  type CanonicalOperationPayload,
  type IHashFunction,
} from '../../../src/domain/surface/application/surface-projection/PendingSurfaceApprovalIndex.js';

describe('PendingSurfaceApprovalIndex & Anti-TOCTOU Canonical Validation', () => {
  const sha256Hasher: IHashFunction = {
    sha256: (data: string) => createHash('sha256').update(data).digest('hex'),
  };

  beforeEach(() => {
    resetPendingSurfaceApprovalIndexForTests();
  });

  describe('canonicalizeValue & computeOperationHash', () => {
    it('preserves primitive values and arrays in order', () => {
      expect(canonicalizeValue('test')).toBe('test');
      expect(canonicalizeValue(123)).toBe(123);
      expect(canonicalizeValue(true)).toBe(true);
      expect(canonicalizeValue(null)).toBeNull();
      expect(canonicalizeValue([3, 1, 2])).toEqual([3, 1, 2]);
    });

    it('recursively sorts object keys alphabetically regardless of insertion order', () => {
      const objA = { z: 1, a: 2, m: { y: 10, x: 20 } };
      const objB = { a: 2, m: { x: 20, y: 10 }, z: 1 };

      const canonicalA = canonicalizeValue(objA);
      const canonicalB = canonicalizeValue(objB);

      expect(JSON.stringify(canonicalA)).toBe(JSON.stringify(canonicalB));
      expect(Object.keys(canonicalA as object)).toEqual(['a', 'm', 'z']);
      expect(Object.keys((canonicalA as Record<string, unknown>).m as object)).toEqual(['x', 'y']);
    });

    it('produces identical operation hashes for structurally identical payloads with different key orders', () => {
      const payload1: CanonicalOperationPayload = {
        contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
        tool: 'bash',
        args: {
          cmd: 'ls -la',
          timeout: 5000,
          env: { PATH: '/bin', USER: 'test' },
        },
        risk: 'high',
        workspaceId: 'ws-alpha',
      };

      const payload2: CanonicalOperationPayload = {
        workspaceId: 'ws-alpha',
        risk: 'high',
        tool: 'bash',
        args: {
          timeout: 5000,
          env: { USER: 'test', PATH: '/bin' },
          cmd: 'ls -la',
        },
        contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
      };

      const hash1 = computeOperationHash(payload1, sha256Hasher);
      const hash2 = computeOperationHash(payload2, sha256Hasher);

      expect(hash1).toBe(hash2);
      expect(hash1.length).toBe(64);
    });

    it('detects altered arguments (Anti-TOCTOU tamper protection)', () => {
      const originalPayload: CanonicalOperationPayload = {
        contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
        tool: 'bash',
        args: { cmd: 'rm -rf /tmp/test' },
        risk: 'high',
        workspaceId: 'ws-alpha',
      };

      const tamperedPayload: CanonicalOperationPayload = {
        contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
        tool: 'bash',
        args: { cmd: 'rm -rf /' },
        risk: 'high',
        workspaceId: 'ws-alpha',
      };

      const originalHash = computeOperationHash(originalPayload, sha256Hasher);
      const tamperedHash = computeOperationHash(tamperedPayload, sha256Hasher);

      expect(originalHash).not.toBe(tamperedHash);
    });
  });

  describe('PendingSurfaceApprovalIndex lifecycle & defaults', () => {
    it('applies default fallbacks for backwards compatibility', () => {
      const entry = registerPendingSurfaceApproval({
        approvalId: 'appr-001',
        surface: 'telegram',
        chatId: 12345,
        messageId: 67890,
      });

      expect(entry.approvalId).toBe('appr-001');
      expect(entry.status).toBe('pending');
      expect(entry.idempotencyKey).toBe('appr-001');
      expect(entry.operationHash).toBe('');
      expect(entry.surface).toBe('telegram');
      expect(entry.chatId).toBe('12345');
      expect(entry.messageId).toBe('67890');
    });

    it('computes operationHash when payload and hasher are supplied', () => {
      const payload: CanonicalOperationPayload = {
        contractVersion: CANONICAL_OPERATION_PAYLOAD_VERSION,
        tool: 'write_file',
        args: { path: '/tmp/test.txt', content: 'hello' },
        risk: 'medium',
        workspaceId: 'ws-1',
      };

      const entry = registerPendingSurfaceApproval({
        approvalId: 'appr-002',
        surface: 'discord',
        chatId: 'chan-1',
        messageId: 'msg-1',
        payload,
        hasher: sha256Hasher,
        idempotencyKey: 'idem-key-1',
      });

      expect(entry.idempotencyKey).toBe('idem-key-1');
      expect(entry.operationHash).toBe(computeOperationHash(payload, sha256Hasher));
      expect(entry.status).toBe('pending');
    });

    it('resolves pending approval by messageId or by latest chat message', () => {
      registerPendingSurfaceApproval({
        approvalId: 'appr-003',
        surface: 'telegram',
        chatId: 'chat-10',
        messageId: 'msg-100',
      });

      // By explicit messageId
      const byMsg = resolvePendingSurfaceApproval({
        surface: 'telegram',
        chatId: 'chat-10',
        messageId: 'msg-100',
      });
      expect(byMsg?.approvalId).toBe('appr-003');

      // By latest in chat
      const byLatest = resolvePendingSurfaceApproval({
        surface: 'telegram',
        chatId: 'chat-10',
      });
      expect(byLatest?.approvalId).toBe('appr-003');
    });

    it('updates status of pending approval', () => {
      registerPendingSurfaceApproval({
        approvalId: 'appr-004',
        surface: 'telegram',
        chatId: 'chat-20',
        messageId: 'msg-200',
      });

      const updated = updatePendingSurfaceApprovalStatus({
        surface: 'telegram',
        chatId: 'chat-20',
        messageId: 'msg-200',
        status: 'deferred',
      });
      expect(updated).toBe(true);

      const resolved = resolvePendingSurfaceApproval({
        surface: 'telegram',
        chatId: 'chat-20',
        messageId: 'msg-200',
      });
      expect(resolved?.status).toBe('deferred');
    });

    it('clears approvals across all surfaces by approvalId', () => {
      registerPendingSurfaceApproval({
        approvalId: 'appr-shared',
        surface: 'telegram',
        chatId: 'chat-tg',
        messageId: 'msg-tg',
      });
      registerPendingSurfaceApproval({
        approvalId: 'appr-shared',
        surface: 'discord',
        chatId: 'chat-dc',
        messageId: 'msg-dc',
      });

      const removed = clearPendingSurfaceApprovalsByApprovalId('appr-shared');
      expect(removed).toBe(2);

      expect(resolvePendingSurfaceApproval({ surface: 'telegram', chatId: 'chat-tg' })).toBeNull();
      expect(resolvePendingSurfaceApproval({ surface: 'discord', chatId: 'chat-dc' })).toBeNull();
    });
  });
});
