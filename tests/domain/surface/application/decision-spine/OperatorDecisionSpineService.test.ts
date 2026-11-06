import { OperatorDecisionSpineService, type OperatorDecisionSpineServiceDeps } from '../../../../../src/domain/surface/application/decision-spine/OperatorDecisionSpineService.js';
import { ServiceRegistry } from '../../../../../src/bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../../../src/bootstrap/ServiceTokens.js';
import type { PermissionRequest } from '../../../../../src/contracts/core/PermissionRequest.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function buildPermission(overrides: Partial<PermissionRequest> = {}): PermissionRequest {
  return asPartial<PermissionRequest>({
    permission_id: 'perm-1',
    status: 'pending',
    executor: 'selfmod',
    kind: 'selfmod_apply',
    scope: 'once',
    requested_value: null,
    resolved_value: null,
    requested_by: '42',
    reason: 'apply the approved preview',
    metadata: {},
    ...overrides,
  });
}

describe('OperatorDecisionSpineService', () => {
  afterEach(() => {
    ServiceRegistry.resetForTests();
  });

  function createService(overrides: Partial<OperatorDecisionSpineServiceDeps> = {}) {
    const deps: OperatorDecisionSpineServiceDeps = {
      taskApproval: {
        handleApproval: jest.fn().mockResolvedValue(undefined),
        handleRejection: jest.fn().mockResolvedValue(undefined),
      },
      listPendingTaskApprovalRefs: () => ['task-1'],
      headlessPermissions: {
        decide: jest.fn().mockResolvedValue({
          resolved: true,
          receiptText: 'Permission approved.',
          keyboardSpec: null,
        }),
      },
      listPendingPermissionRefs: () => ['perm-1'],
      resolveUserRoles: () => ({ '42': ['admin'] }),
      hostIdentityStatus: () => null,
      resolvePermissionReference: jest.fn().mockResolvedValue(buildPermission()),
      runPostApprovalEffects: jest.fn().mockResolvedValue([
        { key: 'selfmod:selfmod_apply', success: true, summary: 'applied the approved preview' },
      ]),
      ...overrides,
    };
    return { service: new OperatorDecisionSpineService(deps), deps };
  }

  it('gates decisions with the operator role and host-trust messages', async () => {
    const { service } = createService({
      resolveUserRoles: () => ({ '42': ['vice-owner'] }),
    });

    const nonAdmin = await service.resolve({
      decisionType: 'permission',
      decisionRef: 'perm-1',
      surface: 'telegram',
      chatId: '42',
      userId: '42',
      choice: 'once',
    });
    expect(nonAdmin.resolved).toBe(false);
    expect(nonAdmin.receiptText).toBe('Only administrators can decide on approvals/permissions.');

    const { service: readonlyService } = createService({
      hostIdentityStatus: () => ({ authorized: false }),
    });
    const readOnly = await readonlyService.resolve({
      decisionType: 'permission',
      decisionRef: 'perm-1',
      surface: 'telegram',
      chatId: '42',
      userId: '42',
      choice: 'once',
    });
    expect(readOnly.resolved).toBe(false);
    expect(readOnly.receiptText).toBe(
      'New host detected. Zavorth is in read-only mode until /hostauth trust.',
    );

    const { service: anonService } = createService();
    const anonymous = await anonService.resolve({
      decisionType: 'permission',
      decisionRef: 'perm-1',
      surface: 'telegram',
      chatId: '42',
      userId: null,
      choice: 'once',
    });
    expect(anonymous.resolved).toBe(false);
    expect(anonymous.receiptText).toBe('Invalid user ID.');
  });

  it('resolves task approvals through the injected task engine', async () => {
    const { service, deps } = createService();
    const transportContext = { reply: jest.fn() };

    const receipt = await service.resolve({
      decisionType: 'task',
      decisionRef: 'task-1',
      surface: 'telegram',
      chatId: '42',
      userId: '42',
      choice: 'session',
      transportContext,
    });

    expect(receipt.resolved).toBe(true);
    expect(deps.taskApproval.handleApproval).toHaveBeenCalledWith(transportContext, 'task-1 session');
    expect(deps.taskApproval.handleRejection).not.toHaveBeenCalled();
  });

  it('appends central post-approval effects to permission approve receipts', async () => {
    const { service, deps } = createService();

    const receipt = await service.resolve({
      decisionType: 'permission',
      decisionRef: 'perm-1',
      surface: 'telegram',
      chatId: '42',
      userId: '42',
      choice: 'session',
    });

    expect(receipt.resolved).toBe(true);
    expect(receipt.receiptText).toContain('Permission approved.');
    expect(receipt.receiptText).toContain('applied the approved preview');
    expect(deps.headlessPermissions.decide).toHaveBeenCalledWith(
      expect.objectContaining({
        reference: 'perm-1',
        action: 'approve',
        scopeWord: 'session',
        actorId: '42',
      }),
    );
    expect(deps.resolvePermissionReference).toHaveBeenCalledWith('perm-1');
    expect(deps.runPostApprovalEffects).toHaveBeenCalledWith(
      expect.objectContaining({ permission_id: 'perm-1' }),
    );
  });

  it('keeps deny receipts free of post-approval effects', async () => {
    const { service, deps } = createService();

    const receipt = await service.resolve({
      decisionType: 'permission',
      decisionRef: 'perm-1',
      surface: 'telegram',
      chatId: '42',
      userId: '42',
      choice: 'deny',
    });

    expect(receipt.resolved).toBe(true);
    expect(deps.runPostApprovalEffects).not.toHaveBeenCalled();
  });

  it('reports an honest failed effect when the post-approval dispatch fails', async () => {
    const { service } = createService({
      resolvePermissionReference: jest.fn().mockRejectedValue(new Error('registry offline')),
    });

    const receipt = await service.resolve({
      decisionType: 'permission',
      decisionRef: 'perm-1',
      surface: 'telegram',
      chatId: '42',
      userId: '42',
      choice: 'once',
    });

    expect(receipt.resolved).toBe(true);
    expect(receipt.receiptText).toContain('could not run the approved effect: registry offline');
  });

  it('registers the composed spine under the operator surface token exactly once', () => {
    const { service } = createService();
    expect(ServiceRegistry.has(ServiceTokens.OperatorSurfaceDecisionSpine)).toBe(true);
    expect(ServiceRegistry.get(ServiceTokens.OperatorSurfaceDecisionSpine)).toBe(service.getSpine());

    const { service: second } = createService();
    expect(ServiceRegistry.get(ServiceTokens.OperatorSurfaceDecisionSpine)).toBe(service.getSpine());
    expect(second.getSpine()).not.toBe(service.getSpine());
  });
});
