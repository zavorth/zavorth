import { config } from '../../../../../../../src/shared/config/index';
import { TelegramAiStudioPermissionApprovalService } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramAiStudioPermissionApprovalService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramAiStudioPermissionApprovalService', () => {
  function createService(overrides: Record<string, unknown> = {}) {
    const permissionPolicy = {
      extractAiStudioPermissionValues: jest.fn().mockReturnValue(['google_search', 'code_execution']),
      mergeNormalizedValues: jest
        .fn()
        .mockImplementation((existing: Array<Record<string, unknown>>, incoming: Array<Record<string, unknown>>) =>
          Array.from(new Set([...(existing || []), ...(incoming || [])])),
        ),
    };
    const taskApprovalSupport = {
      appendApprovalDecision: jest.fn().mockReturnValue({
        approval_history: ['decision'],
      }),
      completeTaskApproval: jest.fn().mockResolvedValue(true),
    };

    return {
      permissionPolicy,
      taskApprovalSupport,
      service: new TelegramAiStudioPermissionApprovalService({
        permissionPolicy: asPartial(permissionPolicy),
        taskApprovalSupport: asPartial(taskApprovalSupport),
        ...overrides,
      }),
    };
  }

  it('fills the approval patch when AI Studio values are still unresolved', () => {
    const { service } = createService();
    const patch: Record<string, unknown> = {};

    service.prepareApprovalPatch(
      asPartial({
        kind: 'builtin_tool_access',
        requested_value: 'google_search',
        resolved_value: null,
      }),
      asPartial(patch),
    );

    expect(patch).toEqual({
      requested_value: 'google_search',
      resolved_value: 'google_search',
    });
  });

  it('merges approved tools and preferred model before delegating completion', async () => {
    const { service, taskApprovalSupport } = createService();
    const task = {
      metadata: {
        aistudio_allowed_tools: ['google_search'],
        aistudio_model: 'gemini-old',
      },
    };
    const approved = {
      metadata: {
        suggested_model: 'gemini-2.5-pro',
      },
    };

    const handled = await service.finalizeApproval(
      asPartial({}),
      asPartial({
        kind: 'builtin_tool_access',
      }),
      asPartial(approved),
      '42',
      asPartial(task),
    );

    expect(handled).toBe(true);
    expect(taskApprovalSupport.completeTaskApproval).toHaveBeenCalledWith(
      {},
      task,
      approved,
      expect.objectContaining({
        aistudio_allowed_tools: ['google_search', 'code_execution'],
        aistudio_model: 'gemini-2.5-pro',
        pendingPermissionId: null,
        pendingPermissionNotifiedAt: null,
        pendingPermissionNotificationError: null,
      }),
    );
  });

  it('falls back to the configured model for service access approvals', async () => {
    const permissionPolicy = {
      extractAiStudioPermissionValues: jest.fn().mockReturnValue(['drive']),
      mergeNormalizedValues: jest.fn().mockReturnValue(['drive']),
    };
    const taskApprovalSupport = {
      appendApprovalDecision: jest.fn().mockReturnValue({
        approval_history: ['decision'],
      }),
      completeTaskApproval: jest.fn().mockResolvedValue(true),
    };
    const service = new TelegramAiStudioPermissionApprovalService({
      permissionPolicy: asPartial(permissionPolicy),
      taskApprovalSupport: asPartial(taskApprovalSupport),
    });
    const task = {
      metadata: {},
    };
    const approved = {
      metadata: {},
    };

    await service.finalizeApproval(
      asPartial({}),
      asPartial({
        kind: 'service_access',
      }),
      asPartial(approved),
      '42',
      asPartial(task),
    );

    expect(permissionPolicy.mergeNormalizedValues).toHaveBeenCalledWith([], ['drive']);
    expect(taskApprovalSupport.completeTaskApproval).toHaveBeenCalledWith(
      {},
      task,
      approved,
      expect.objectContaining({
        aistudio_allowed_services: ['drive'],
        aistudio_model: config.aiStudioModel,
      }),
    );
  });
});
