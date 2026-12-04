import { CanonicalPublicApiService } from '../../../src/api/public/CanonicalPublicApiService';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function baseRuntime(overrides: Record<string, unknown> = {}) {
  return asPartial({
    getRuntime: () => ({}),
    getGateway: () => null,
    getSessionPlane: () => null,
    getNodeMesh: () => null,
    getPlatformRegistry: () => null,
    getRemoteTransports: () => null,
    getOperationsHealth: () => null,
    getLearningPlane: () => null,
    getLayeredMemory: () => null,
    ...overrides,
  });
}

function permissionFixture(status: 'pending' | 'approved' | 'rejected' = 'pending') {
  return {
    permission_id: 'perm-1',
    created_at: '2026-05-14T00:00:00.000Z',
    updated_at: '2026-05-14T00:00:00.000Z',
    task_id: 'task-1',
    executor: 'runtime',
    kind: 'tool',
    status,
    scope: 'once',
    workspace: null,
    requested_value: 'write src/index.ts',
    resolved_value: null,
    reason: 'Needs a scoped approval.',
    requested_by: 'agent',
    decided_by: status === 'pending' ? null : 'user-1',
    decision_note: null,
    metadata: {},
  };
}

describe('Canonical governed action API', () => {
  it('approves and denies approvals through PermissionService with Policy Broker receipts', async () => {
    const permission = permissionFixture();
    const permissionService = {
      listRequests: jest.fn(),
      getRequest: jest.fn(async () => permission),
      approveRequest: jest.fn(async () => permissionFixture('approved')),
      rejectRequest: jest.fn(async () => permissionFixture('rejected')),
    };
    const service = new CanonicalPublicApiService(baseRuntime({
      getPermissionService: () => permissionService,
    }));

    const approved = await service.approveApproval({
      approvalId: 'perm-1',
      decidedBy: 'user-1',
    });
    const denied = await service.denyApproval({
      approvalId: 'perm-1',
      decidedBy: 'user-1',
    });

    expect(permissionService.approveRequest).toHaveBeenCalledWith('perm-1', 'user-1', expect.any(Object));
    expect(permissionService.rejectRequest).toHaveBeenCalledWith('perm-1', 'user-1', expect.any(String));
    expect(approved).toEqual(expect.objectContaining({
      surface: 'governed-action-v1',
      status: 'applied',
      safety: expect.objectContaining({
        controllerMutatedDirectly: false,
        policyBrokerEvaluated: true,
      }),
      receipt: expect.objectContaining({
        policyReceipt: expect.objectContaining({
          surface: 'tool',
          operation: 'approval.approve',
        }),
        operatorContinuityId: expect.any(String),
        policyBrokerReceiptId: expect.any(String),
      }),
      operatorContinuity: expect.objectContaining({
        continuityId: expect.any(String),
        receiptId: expect.any(String),
        terminal: true,
      }),
    }));
    expect(denied).toEqual(expect.objectContaining({
      status: 'denied',
      receipt: expect.objectContaining({
        policyReceipt: expect.objectContaining({
          operation: 'approval.deny',
        }),
        operatorContinuityId: expect.any(String),
      }),
      operatorContinuity: expect.objectContaining({
        continuityId: expect.any(String),
        terminal: true,
      }),
    }));
  });

  it('blocks sensitive channel actions until the API request is explicitly confirmed', async () => {
    const channelActions = {
      execute: jest.fn(async () => ({
        generatedAt: '2026-05-14T00:00:00.000Z',
        channelId: 'telegram',
        actionId: 'logout',
        status: 'applied',
        ok: true,
        summary: 'done',
        details: [],
        selected: null,
        snapshot: {},
      })),
    };
    const service = new CanonicalPublicApiService(baseRuntime({
      getChannelActions: () => channelActions,
    }));

    const blocked = await service.executeChannelAction({
      channelId: 'telegram',
      actionId: 'logout',
      requestedBy: 'user-1',
    });
    const applied = await service.executeChannelAction({
      channelId: 'telegram',
      actionId: 'logout',
      requestedBy: 'user-1',
      approved: true,
    });

    expect(blocked.status).toBe('needs_approval');
    expect(blocked.ok).toBe(false);
    expect(channelActions.execute).toHaveBeenCalledTimes(1);
    expect(applied).toEqual(expect.objectContaining({
      status: 'applied',
      ok: true,
    }));
  });

  it('runs provider tests through the readiness service and records policy receipts', async () => {
    const providerReadiness = {
      buildLiveSnapshot: jest.fn(async () => ({
        schemaVersion: 1,
        surface: 'provider-readiness-matrix',
        status: 'ready',
        summary: { ready: 1 },
        entries: [{ id: 'openai', status: 'ready' }],
      })),
    };
    const service = new CanonicalPublicApiService(baseRuntime({
      getProviderReadiness: () => providerReadiness,
    }));

    const result = await service.testProvider({
      providerId: 'openai',
    });

    expect(providerReadiness.buildLiveSnapshot).toHaveBeenCalledWith({
      providerId: 'openai',
      probe: true,
      live: false,
    });
    expect(result).toEqual(expect.objectContaining({
      surface: 'governed-action-v1',
      status: 'applied',
      receipt: expect.objectContaining({
        policyReceipt: expect.objectContaining({
          surface: 'provider',
          operation: 'provider.test.preview',
        }),
      }),
    }));
  });

  it('cancels universal runs through the dedicated agent gateway adapter', async () => {
    const agentGateway = {
      cancelRun: jest.fn(async () => ({
        ok: true,
        outcome: 'cancelled',
        run: { id: 'run-1', status: 'cancelled' },
        abortedExecutions: 1,
        error: null,
      })),
    };
    const supervisedGateway = { cancelAction: jest.fn() };
    const service = new CanonicalPublicApiService(baseRuntime({
      getAgentGateway: () => agentGateway,
      getSupervisedExecutionGateway: () => supervisedGateway,
    }));

    const result = await service.cancelRun({
      runId: 'run-1',
      requestedBy: 'user-1',
      reason: 'Stop this turn.',
    });

    expect(agentGateway.cancelRun).toHaveBeenCalledWith('run-1', {
      requestedBy: 'user-1',
      reason: 'Stop this turn.',
    });
    expect(supervisedGateway.cancelAction).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({
      action: 'run.cancel',
      target: 'run-1',
      ok: true,
      status: 'applied',
      result: expect.objectContaining({ outcome: 'cancelled' }),
    }));
  });

  it.each([
    ['already_terminal', 'already_terminal'],
    ['conflict', 'conflict'],
    ['not_found', 'not_found'],
  ])('preserves universal run cancellation outcome %s', async (outcome, status) => {
    const agentGateway = {
      cancelRun: jest.fn(async () => ({
        ok: false,
        outcome,
        run: null,
        abortedExecutions: 0,
        error: `Durable cancellation returned ${outcome}.`,
      })),
    };
    const service = new CanonicalPublicApiService(baseRuntime({
      getAgentGateway: () => agentGateway,
    }));

    const result = await service.cancelRun({ runId: 'run-2' });

    expect(result).toEqual(expect.objectContaining({
      ok: false,
      status,
      result: expect.objectContaining({ outcome, abortedExecutions: 0 }),
    }));
  });

  it('cancels missions only through the supervised execution gateway', async () => {
    const gateway = {
      cancelAction: jest.fn(async () => ({
        actionId: 'mission-1',
        status: 'cancelled',
      })),
    };
    const service = new CanonicalPublicApiService(baseRuntime({
      getSupervisedExecutionGateway: () => gateway,
    }));

    const result = await service.cancelMission({
      missionId: 'mission-1',
      requestedBy: 'user-1',
    });

    expect(gateway.cancelAction).toHaveBeenCalledWith({
      actionId: 'mission-1',
      requestedBy: 'user-1',
      reason: 'Cancelled through public API v1.',
    });
    expect(result).toEqual(expect.objectContaining({
      status: 'applied',
      safety: expect.objectContaining({
        controllerMutatedDirectly: false,
      }),
    }));
  });
});
