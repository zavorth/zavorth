import {
  ZavorthMetaToolsEngine,
  ZavorthZeroDowntimeSupervisor,
} from '@zavorth/domain/execution/application/ZavorthMetaToolsEngine.js';

describe('Phase 3 — Meta-Tools Engine and Zero-Downtime Supervisor', () => {
  describe('ZavorthMetaToolsEngine', () => {
    it('creates, modifies, deletes, and lists resources with deterministic receipts', () => {
      const engine = new ZavorthMetaToolsEngine({ now: () => new Date('2026-10-30T20:00:00.000Z') });

      // 1. Create a dynamic block
      const createResult = engine.create({
        kind: 'block',
        name: 'Daily Activity Heatmap',
        properties: { layout: 'grid', columns: 12 },
      });

      expect(createResult.success).toBe(true);
      expect(createResult.resource?.id).toBe('meta:block:daily-activity-heatmap');
      expect(createResult.receiptId).toContain('receipt:meta:create:');

      // 2. Modify properties
      const modifyResult = engine.modify({
        id: createResult.resource!.id,
        properties: { columns: 24, theme: 'gradient' },
      });

      expect(modifyResult.success).toBe(true);
      expect(modifyResult.resource?.version).toBe(2);
      expect(modifyResult.resource?.properties.columns).toBe(24);

      // 3. List resources
      const listResult = engine.list('block');
      expect(listResult.resources).toHaveLength(1);
      expect(listResult.resources?.[0]?.name).toBe('Daily Activity Heatmap');

      // 4. Delete resource
      const deleteResult = engine.delete(createResult.resource!.id);
      expect(deleteResult.success).toBe(true);

      // 5. Verify empty list
      expect(engine.list('block').resources).toHaveLength(0);
    });
  });

  describe('ZavorthZeroDowntimeSupervisor', () => {
    it('migrates from active worker to target worker without dropping buffered messages', async () => {
      const supervisor = new ZavorthZeroDowntimeSupervisor({ initialVersion: '2.0.0' });

      expect(supervisor.getState().activeWorkerId).toBe('worker:2.0.0');

      // Buffer message arriving during migration
      supervisor.bufferMessage({ id: 'msg-1', text: 'Hello while updating' });
      expect(supervisor.getState().bufferedMessagesCount).toBe(1);

      const reloadResult = await supervisor.reloadWorker({
        targetVersion: '2.1.0',
        verifyHealth: async () => true, // Health check passes
      });

      expect(reloadResult.success).toBe(true);
      expect(reloadResult.activeVersion).toBe('2.1.0');
      expect(supervisor.getState().activeWorkerId).toBe('worker:2.1.0');

      // Drain messages into newly initialized worker
      const drained = supervisor.drainBufferedMessages();
      expect(drained).toHaveLength(1);
      expect(supervisor.getState().bufferedMessagesCount).toBe(0);
    });

    it('rolls back to previous worker instantly when health check fails', async () => {
      const supervisor = new ZavorthZeroDowntimeSupervisor({ initialVersion: '2.0.0' });

      const reloadResult = await supervisor.reloadWorker({
        targetVersion: '2.2.0-broken',
        verifyHealth: async () => false, // Health check fails!
        rollbackOnFailure: true,
      });

      expect(reloadResult.success).toBe(false);
      expect(reloadResult.activeVersion).toBe('2.0.0');
      expect(supervisor.getState().activeWorkerId).toBe('worker:2.0.0');
      expect(reloadResult.message).toContain('Safely rolled back');
    });
  });
});
