import { effortRouteHandler } from '../../../src/domain/execution/infrastructure/actions/ZavorthActionHandlersEffortRouter.js';
import type { EffortRouteCandidate } from '../../../src/domain/execution/execution/EffortRouterService.js';
import type { ZavorthActionHandlerInput } from '../../../src/domain/execution/infrastructure/actions/ZavorthActionContracts.js';

function candidate(overrides: Partial<EffortRouteCandidate> = {}): EffortRouteCandidate {
  return {
    id: 'manual-fallback',
    kind: 'manual',
    label: 'Manual fallback',
    available: true,
    confidence: 0.5,
    estimatedLatencyMs: 1000,
    estimatedCost: 0,
    mutation: false,
    ...overrides,
  };
}

function actionInput(operation: ZavorthActionHandlerInput['operation'], args: Record<string, unknown>): ZavorthActionHandlerInput {
  return {
    actionId: 'execution.effort-route',
    operation,
    args,
    root: process.cwd(),
    actorId: 'tester',
    sourceSurface: 'cli',
    approvalId: null,
  };
}

describe('execution.effort-route action', () => {
  it('previews the selected route without executing', async () => {
    const result = await effortRouteHandler(actionInput('action.preview', {
      candidates: [candidate()],
    }));
    expect(result.ok).toBe(true);
    expect(result.status).toBe('preview');
    expect(result.receipt?.status).toBe('previewed');
  });

  it('applies through the route executor and records an execution receipt', async () => {
    const result = await effortRouteHandler(actionInput('action.apply', {
      candidates: [candidate()],
    }));
    // 'manual' has no live executor: the executor still owns the decision and
    // answers with a visible, receipted failure (never a silent success).
    expect(result.ok).toBe(false);
    expect(result.status).toBe('blocked');
    expect(result.summary).toMatch(/does not have a live executor/i);
    expect(result.receipt?.status).toBe('failed');
    expect(result.receipt?.data).toMatchObject({ routeKind: 'manual' });
  });

  it('fails closed when every candidate is structurally invalid', async () => {
    const result = await effortRouteHandler(actionInput('action.apply', {
      candidates: [{ id: 'broken' }],
    }));
    expect(result.ok).toBe(false);
    expect(result.status).toBe('blocked');
  });
});
