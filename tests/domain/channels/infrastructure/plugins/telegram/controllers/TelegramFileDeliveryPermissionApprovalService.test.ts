import { TelegramFileDeliveryPermissionApprovalService } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramFileDeliveryPermissionApprovalService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramFileDeliveryPermissionApprovalService', () => {
  function createService(overrides: Record<string, unknown> = {}) {
    return new TelegramFileDeliveryPermissionApprovalService({
      replyWithPermissionDecision: jest.fn(async (ctx) => {
        await ctx.reply('Permission approved');
      }),
      ...overrides,
    });
  }

  it('reports a delivery error without aborting the permission flow', async () => {
    const resumeFileDeliveryPermission = jest
      .fn()
      .mockRejectedValue(new Error('bridge offline'));
    const service = createService({
      resumeFileDeliveryPermission,
    });
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
    });

    const handled = await service.finalizeApproval(
      ctx,
      asPartial({
        permission_id: 'perm-file-1',
        executor: 'file_delivery',
        kind: 'workspace_access',
      }),
    );

    expect(handled).toBe(true);
    expect(resumeFileDeliveryPermission).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        permission_id: 'perm-file-1',
      }),
    );
    expect(ctx.reply).toHaveBeenNthCalledWith(1, 'Permission approved');
    expect(String(ctx.reply.mock.calls[1]?.[0] ?? '')).toMatch(/could not complete|bridge offline|nao consegui/i);
  });

  it('falls back to inspection and reports inspection errors when delivery does not resume', async () => {
    const resumeFileDeliveryPermission = jest.fn().mockResolvedValue(false);
    const resumeFileInspectionPermission = jest
      .fn()
      .mockRejectedValue(new Error('inspection timeout'));
    const service = createService({
      resumeFileDeliveryPermission,
      resumeFileInspectionPermission,
    });
    const ctx = asPartial({
      reply: jest.fn().mockResolvedValue(undefined),
    });

    const handled = await service.finalizeApproval(
      ctx,
      asPartial({
        permission_id: 'perm-file-2',
        executor: 'file_delivery',
        kind: 'workspace_access',
      }),
    );

    expect(handled).toBe(true);
    expect(resumeFileDeliveryPermission).toHaveBeenCalled();
    expect(resumeFileInspectionPermission).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({
        permission_id: 'perm-file-2',
      }),
    );
    expect(ctx.reply).toHaveBeenNthCalledWith(1, 'Permission approved');
    expect(ctx.reply).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('could not complete'),
    );
    expect(ctx.reply).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('inspection timeout'),
    );
  });
});
