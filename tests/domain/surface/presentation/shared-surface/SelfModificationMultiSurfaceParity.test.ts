import { SharedSurfaceWorkflowGovernanceCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceWorkflowGovernanceCommandPack.js';
import type { IMessageContext } from '../../../../../src/contracts/core/IMessageBroker.js';
import type { SelfModificationCommandService } from '../../../../../src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';

/**
 * P8/S1 multi-surface parity proof (complements SelfModificationUniformity):
 * the SAME /selfmod call must produce IDENTICAL behaviour on EVERY current or
 * future surface — one central plane, zero channel privilege.
 */

type RecordedCall = { method: string; args: unknown[] };

function makeRecordingSelfmodService() {
  const calls: RecordedCall[] = [];
  const service = {
    createPreview: (...args: unknown[]) => {
      calls.push({ method: 'createPreview', args });
      return Promise.resolve({
        success: true,
        mode: 'file' as const,
        previewId: 'prev-12345678',
        approvalId: 'perm-abc123',
        relativePath: 'src/x.ts',
        summary: 'Preview ready.',
        changeCount: 1,
      });
    },
    createGoalPreview: (...args: unknown[]) => {
      calls.push({ method: 'createGoalPreview', args });
      return Promise.resolve({
        success: true,
        mode: 'goal' as const,
        previewId: 'goal-12345678',
        approvalId: 'perm-goal01',
        summary: 'Goal preview ready.',
        changeCount: 2,
      });
    },
    rollbackChangeSet: (...args: unknown[]) => {
      calls.push({ method: 'rollbackChangeSet', args });
      return Promise.resolve({
        success: true,
        changeId: 'chg-123456',
        restoredFiles: 3,
        summary: 'Rollback completed.',
      });
    },
  };
  return { service: service as unknown as SelfModificationCommandService, calls };
}

type SurfaceFixture = {
  platform: string;
  userId: string;
  chatId: string;
  isGroup: boolean;
  policyContextProvider?: () => { buildMode?: boolean; ownerOrTrusted?: boolean };
};

function makeContext(fixture: SurfaceFixture, replies: string[]): IMessageContext {
  return {
    platform: fixture.platform as IMessageContext['platform'],
    userId: fixture.userId,
    chatId: fixture.chatId,
    isGroup: fixture.isGroup,
    rawText: '/selfmod',
    policyContextProvider: fixture.policyContextProvider,
    reply: async (text: string) => {
      replies.push(text);
    },
    editMessage: async () => undefined,
  } as unknown as IMessageContext;
}

const SURFACES: SurfaceFixture[] = [
  { platform: 'telegram', userId: '111', chatId: 'c1', isGroup: false, policyContextProvider: () => ({ buildMode: true, ownerOrTrusted: true }) },
  { platform: 'discord', userId: '222', chatId: 'c2', isGroup: false, policyContextProvider: () => ({ buildMode: true, ownerOrTrusted: true }) },
  { platform: 'whatsapp', userId: '333', chatId: 'c3', isGroup: false, policyContextProvider: () => ({ buildMode: true, ownerOrTrusted: true }) },
  { platform: 'web', userId: '444', chatId: 'c4', isGroup: false, policyContextProvider: () => ({ buildMode: true, ownerOrTrusted: true }) },
];

function makePack(selfmodService: SelfModificationCommandService): SharedSurfaceWorkflowGovernanceCommandPack {
  return new SharedSurfaceWorkflowGovernanceCommandPack({
    permissionService: null,
    selfModificationCommandService: selfmodService,
    workflowController: null,
    taskManager: null,
  });
}

describe('P8/S1 selfmod parity — the SAME call on N surfaces', () => {
  it('invokes the central core identically on every surface', async () => {
    const shapes: Array<{ platform: string; shape: unknown[]; replyCount: number }> = [];

    for (const fixture of SURFACES) {
      const { service, calls } = makeRecordingSelfmodService();
      const pack = makePack(service);
      const replies: string[] = [];
      const handled = await pack.maybeHandleCommand(
        makeContext(fixture, replies),
        '/selfmod',
        'preview src/x.ts -- improve module cohesion',
      );
      expect(handled).toBe(true);
      shapes.push({
        platform: fixture.platform,
        shape: calls.map((call) => ({
          method: call.method,
          filePath: call.args[0],
          instruction: call.args[1],
          policy: call.args[3],
        })),
        replyCount: replies.length,
      });
    }

    const first = shapes[0];
    expect(first.shape).toEqual([
      {
        method: 'createPreview',
        filePath: 'src/x.ts',
        instruction: 'improve module cohesion',
        policy: { buildMode: true, ownerOrTrusted: true },
      },
    ]);
    for (const entry of shapes.slice(1)) {
      expect(entry.shape).toEqual(first.shape);
      expect(entry.replyCount).toBe(first.replyCount);
    }
  });

  it('enforces fail-closed authority identically on every surface', async () => {
    // Rollback without an owner-attesting policy provider is denied EVERYWHERE.
    for (const fixture of SURFACES.map((entry) => ({ ...entry, policyContextProvider: undefined }))) {
      const { service, calls } = makeRecordingSelfmodService();
      const pack = makePack(service);
      const replies: string[] = [];
      await pack.maybeHandleCommand(makeContext(fixture, replies), '/selfmod', 'rollback chg-123456');
      expect(calls).toEqual([]);
      expect(replies.join(' ')).toMatch(/owner\/trusted/i);
    }

    // Group contexts are denied EVERYWHERE (private/direct only).
    for (const fixture of SURFACES) {
      const { service, calls } = makeRecordingSelfmodService();
      const pack = makePack(service);
      const replies: string[] = [];
      await pack.maybeHandleCommand(makeContext({ ...fixture, isGroup: true }, replies), '/selfmod', 'goal -- do things');
      expect(calls).toEqual([]);
      expect(replies.join(' ')).toMatch(/private\/direct/i);
    }
  });
});
