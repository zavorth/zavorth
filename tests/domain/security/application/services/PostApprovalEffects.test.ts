import type { PermissionRequest } from '../../../../../src/contracts/core/PermissionRequest.js';
import { PermissionService, formatPostApprovalEffectReply } from '../../../../../src/domain/security/application/services/PermissionService.js';
import { type PostApprovalEffectResult } from '../../../../../src/domain/security/domain/ports/IPermissionService.js';
import type { SelfModificationCommandService } from '../../../../../src/domain/governance/infrastructure/control-planes/SelfModificationCommandService.js';
import { registerSelfmodPostApprovalEffects } from '../../../../../src/bootstrap/surfaceRuntimeFactories.js';

type SelfmodEffectTarget = Pick<SelfModificationCommandService, 'applyPreview' | 'rollbackChangeSet'>;

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function createRepo() {
  return {
    init: jest.fn().mockResolvedValue(undefined),
    save: jest.fn(),
    getById: jest.fn(),
    list: jest.fn().mockReturnValue([]),
    findPendingMatch: jest.fn().mockReturnValue(undefined),
    findApproved: jest.fn().mockReturnValue(undefined),
    findApprovedMatch: jest.fn().mockReturnValue(undefined),
    listApproved: jest.fn().mockReturnValue([]),
  };
}

function createService(): PermissionService {
  return new PermissionService(asPartial(createRepo()));
}

function selfmodRequest(overrides: Partial<PermissionRequest> = {}): PermissionRequest {
  return {
    permission_id: 'perm-1',
    created_at: '2026-05-10T10:00:00.000Z',
    updated_at: '2026-05-10T10:00:00.000Z',
    task_id: null,
    executor: 'selfmod',
    kind: 'apply',
    status: 'approved',
    scope: 'once',
    workspace: null,
    requested_value: 'preview-1',
    resolved_value: null,
    reason: 'Apply selfmod preview preview-1 after review.',
    requested_by: 'tester',
    decided_by: 'operator',
    decision_note: null,
    metadata: {},
    ...overrides,
  };
}

describe('PermissionService post-approval effects', () => {
  it('dispatches the registered selfmod:apply effect with the approved request', async () => {
    const service = createService();
    const handler = jest.fn(async () => ({ success: true, summary: 'ChangeSet applied.' }));
    service.registerPostApprovalEffect('selfmod', 'apply', handler);

    const request = selfmodRequest();
    const results = await service.runPostApprovalEffects(request);

    expect(handler).toHaveBeenCalledWith(request);
    expect(results).toEqual([{ key: 'selfmod:apply', success: true, summary: 'ChangeSet applied.' }]);
  });

  it('collapses a throwing effect into an honest failed result and never throws', async () => {
    const service = createService();
    service.registerPostApprovalEffect('selfmod', 'apply', async () => {
      throw new Error('apply exploded');
    });

    const results = await service.runPostApprovalEffects(selfmodRequest());

    expect(results).toEqual([
      {
        key: 'selfmod:apply',
        success: false,
        summary: expect.stringContaining('post-approval effect failed: apply exploded'),
      },
    ]);
  });

  it('returns an empty list when no effect is registered for the request', async () => {
    const service = createService();

    const results = await service.runPostApprovalEffects(selfmodRequest());

    expect(results).toEqual([]);
  });

  it('replaces duplicate registrations for the same executor:kind key', async () => {
    const service = createService();
    const first = jest.fn(async () => ({ success: true, summary: 'first' }));
    const second = jest.fn(async () => ({ success: true, summary: 'second' }));
    service.registerPostApprovalEffect('selfmod', 'apply', first);
    service.registerPostApprovalEffect('selfmod', 'apply', second);

    const results = await service.runPostApprovalEffects(selfmodRequest());

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(results).toEqual([{ key: 'selfmod:apply', success: true, summary: 'second' }]);
  });

  it('keeps approveRequest pure: registering a failing effect never breaks the approval', async () => {
    const repo = createRepo();
    repo.getById.mockReturnValue(selfmodRequest({ status: 'pending' }));
    const service = new PermissionService(asPartial(repo));
    service.registerPostApprovalEffect('selfmod', 'apply', async () => {
      throw new Error('effect crash');
    });

    const approved = await service.approveRequest('perm-1', 'operator');

    expect(approved.status).toBe('approved');
    expect(approved.decided_by).toBe('operator');
  });

  it('renders honest reply lines for effect results and stays empty without effects', () => {
    const success: PostApprovalEffectResult[] = [
      { key: 'selfmod:apply', success: true, summary: 'ChangeSet applied.' },
    ];
    const failure: PostApprovalEffectResult[] = [
      { key: 'selfmod:apply', success: false, summary: 'post-approval effect failed: boom' },
    ];

    expect(formatPostApprovalEffectReply(success)).toBe(
      'Approved. selfmod:apply executed: ChangeSet applied.',
    );
    expect(formatPostApprovalEffectReply(failure)).toBe(
      'Approved, but the effect failed: post-approval effect failed: boom',
    );
    expect(formatPostApprovalEffectReply([])).toBe('');
  });
});

describe('selfmod post-approval effect wiring', () => {
  it('registers apply and rollback effects that re-enter the selfmod service with the approval id', async () => {
    const applyPreview = jest.fn(async () => ({ success: true, summary: 'ChangeSet applied.' }));
    const rollbackChangeSet = jest.fn(async () => ({ success: true, summary: 'Rollback completed.' }));
    const registry = {
      registerPostApprovalEffect: jest.fn(),
    };
    const selfmod: SelfmodEffectTarget = asPartial({ applyPreview, rollbackChangeSet });

    registerSelfmodPostApprovalEffects(asPartial(registry), selfmod);

    const registeredKeys = registry.registerPostApprovalEffect.mock.calls.map((call) => `${call[0]}:${call[1]}`);
    expect(registeredKeys).toEqual(['selfmod:apply', 'selfmod:rollback']);

    const applyHandler = registry.registerPostApprovalEffect.mock.calls[0][2];
    const applyOutcome = await applyHandler(selfmodRequest());
    expect(applyPreview).toHaveBeenCalledWith('preview-1', 'tester', undefined, { approvalId: 'perm-1' });
    expect(applyOutcome).toEqual({ success: true, summary: 'ChangeSet applied.' });

    const rollbackHandler = registry.registerPostApprovalEffect.mock.calls[1][2];
    const rollbackOutcome = await rollbackHandler(
      selfmodRequest({ kind: 'rollback', requested_value: 'change-9' }),
    );
    expect(rollbackChangeSet).toHaveBeenCalledWith('change-9', 'tester', {}, undefined, { approvalId: 'perm-1' });
    expect(rollbackOutcome).toEqual({ success: true, summary: 'Rollback completed.' });
  });

  it('fails honestly when the approved request carries no target value', async () => {
    const applyPreview = jest.fn();
    const rollbackChangeSet = jest.fn();
    const registry = {
      registerPostApprovalEffect: jest.fn(),
    };

    registerSelfmodPostApprovalEffects(asPartial(registry), asPartial({ applyPreview, rollbackChangeSet }));

    const applyHandler = registry.registerPostApprovalEffect.mock.calls[0][2];
    const applyOutcome = await applyHandler(selfmodRequest({ requested_value: null }));

    expect(applyOutcome).toEqual({
      success: false,
      summary: 'the approved request has no preview id to apply',
    });
    expect(applyPreview).not.toHaveBeenCalled();

    const rollbackHandler = registry.registerPostApprovalEffect.mock.calls[1][2];
    const rollbackOutcome = await rollbackHandler(
      selfmodRequest({ kind: 'rollback', requested_value: null }),
    );

    expect(rollbackOutcome).toEqual({
      success: false,
      summary: 'the approved request has no change id to roll back',
    });
    expect(rollbackChangeSet).not.toHaveBeenCalled();
  });
});
