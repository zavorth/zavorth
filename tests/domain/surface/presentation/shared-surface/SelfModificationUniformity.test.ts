import type { IMessageContext } from '../../../../../src/contracts/core/IMessageBroker.js';
import { SharedSurfaceWorkflowGovernanceCommandPack } from '../../../../../src/domain/surface/presentation/shared-surface/SharedSurfaceWorkflowGovernanceCommandPack.js';

function makeContext(): {
  ctx: IMessageContext;
  reply: jest.Mock;
} {
  const reply = jest.fn().mockResolvedValue(undefined);
  const ctx = {
    platform: 'telegram',
    userId: 'owner-1',
    chatId: 'chat-1',
    isGroup: false,
    reply,
  } as unknown as IMessageContext;
  return { ctx, reply };
}

describe('SelfModificationUniformity', () => {
  it('claims /selfmod in the shared workflow/governance pack', async () => {
    const pack = new SharedSurfaceWorkflowGovernanceCommandPack({
      permissionService: null,
      selfModificationCommandService: {} as never,
      workflowController: null,
      taskManager: null,
    });
    const { ctx, reply } = makeContext();

    await expect(pack.maybeHandleCommand(ctx, '/selfmod', '')).resolves.toBe(true);
    expect(reply).toHaveBeenCalledTimes(1);
    expect(String(reply.mock.calls[0][0])).toContain('selfmod');
  });

  it('does not claim unrelated commands', async () => {
    const pack = new SharedSurfaceWorkflowGovernanceCommandPack({
      permissionService: null,
      selfModificationCommandService: null,
      workflowController: null,
      taskManager: null,
    });
    const { ctx, reply } = makeContext();

    await expect(pack.maybeHandleCommand(ctx, '/not-selfmod', '')).resolves.toBe(false);
    expect(reply).not.toHaveBeenCalled();
  });
});
