import { TelegramZavorthBridgePermissionAutomationService } from '../../../../../../../src/domain/channels/infrastructure/plugins/telegram/controllers/TelegramZavorthBridgePermissionAutomationService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('TelegramZavorthBridgePermissionAutomationService', () => {
  it('prefers the live companion pid when the bridge instance matches the stored instance', async () => {
    const automator = {
      approveVisibleStep: jest.fn().mockResolvedValue({ ok: true, pid: 778 }),
      rejectVisibleStep: jest.fn(),
      waitForPermissionPromptToClear: jest.fn().mockResolvedValue(true),
    };
    const service = new TelegramZavorthBridgePermissionAutomationService({
      createCompanionBridge: () =>
        asPartial(({
          isOnline: jest.fn().mockResolvedValue(true),
          readStatus: jest.fn().mockResolvedValue({
            instanceId: 'bridge-live',
            processId: 5856,
          }),
        })),
      createWindowAutomator: () => asPartial(automator),
    });

    const result = await service.applyApproval(
      asPartial({
        permission_id: 'perm-1',
        executor: 'zavorthBridge',
        kind: 'ui_permission',
        status: 'pending',
        scope: 'once',
        task_id: 'task-1',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        requested_by: 'user',
        metadata: {
          companion_instance_id: 'bridge-live',
          companion_process_id: 991,
        },
      }),
      asPartial({
        metadata: {
          zavorthBridgeCompanionInstanceId: 'bridge-live',
          zavorthBridgeCompanionProcessId: 991,
        },
      }),
      'once',
    );

    expect(automator.approveVisibleStep).toHaveBeenCalledWith(0, 'once', 5856);
    expect(automator.waitForPermissionPromptToClear).toHaveBeenCalledWith(5856);
    expect(result).toEqual({
      effectiveProcessId: 5856,
      instanceId: 'bridge-live',
    });
  });

  it('falls back to pid 0 when no stored or live target exists', async () => {
    const automator = {
      approveVisibleStep: jest.fn().mockResolvedValue({ ok: true, pid: 0 }),
      rejectVisibleStep: jest.fn(),
      waitForPermissionPromptToClear: jest.fn().mockResolvedValue(true),
    };
    const service = new TelegramZavorthBridgePermissionAutomationService({
      createCompanionBridge: () =>
        asPartial(({
          isOnline: jest.fn().mockResolvedValue(false),
          readStatus: jest.fn().mockResolvedValue(null),
        })),
      createWindowAutomator: () => asPartial(automator),
    });

    const result = await service.applyApproval(
      asPartial({
        permission_id: 'perm-2',
        executor: 'zavorthBridge',
        kind: 'ui_permission',
        status: 'pending',
        scope: 'once',
        task_id: 'task-2',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        requested_by: 'user',
        metadata: {},
      }),
      undefined,
      'once',
    );

    expect(automator.approveVisibleStep).toHaveBeenCalledWith(0, 'once', 0);
    expect(automator.waitForPermissionPromptToClear).toHaveBeenCalledWith(0);
    expect(result).toEqual({
      effectiveProcessId: 0,
      instanceId: null,
    });
  });
});
