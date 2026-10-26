import { DynamicHierarchySwarmService } from '../../../../src/domain/execution/infrastructure/DynamicHierarchySwarmService.js';
import { getSentinelHarness } from '../../../../src/domain/security/sentinel/SentinelHarnessComposition.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('DynamicHierarchySwarmService', () => {
  it('expands a high-complexity swarm into leaf roles and launches through the swarm boundary', () => {
    const launchSwarm = jest.fn(() => ({
      swarmId: 'hierarchy-1',
      status: 'running',
      objective: 'Close runtime cycle',
      roles: [],
      startedAt: '2026-04-18T10:00:00.000Z',
      finishedAt: null,
      synthesizedOutput: null,
    }));

    const service = new DynamicHierarchySwarmService({
      swarmLauncher: asPartial({ launchSwarm }),
    });

    const result = service.launchHierarchy({
      hierarchyId: 'hierarchy-1',
      objective: 'Fechar a runtime cycle com refactor, sandbox profundo, cross-surface QA e housekeeping supervisionado.',
      roles: [
        {
          id: 'planner',
          label: 'Planner',
          systemPrompt: 'Quebre a missao em trilhas.',
        },
        {
          id: 'implementer',
          label: 'Implementer',
          systemPrompt: 'Implemente a parte principal.',
        },
        {
          id: 'verifier',
          label: 'Verifier',
          systemPrompt: 'Valide riscos e testes.',
        },
      ],
      complexity: 'high',
      maxDepth: 2,
      maxLeafRoles: 6,
      requestedBy: 'tester',
    });

    expect(result.plan.complexity).toBe('high');
    expect(result.plan.totalNodes).toBeGreaterThan(3);
    expect(result.plan.leafRoles.length).toBeGreaterThan(3);
    expect(result.plan.subagentReceipts).toHaveLength(result.plan.leafRoles.length);
    expect(result.plan.subagentReceipts).toEqual(expect.arrayContaining([
      expect.objectContaining({
        status: 'planned',
        approvalBoundary: expect.objectContaining({
          requiresApproval: true,
        }),
        scope: expect.objectContaining({
          mode: 'tool_limited',
          allowedPaths: [],
        }),
      }),
    ]));
    expect(result.plan.execution_lifecycle).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: 'plan',
        status: 'planned',
        source: 'swarm',
        metadata: expect.objectContaining({
          subagentReceiptCount: result.plan.subagentReceipts.length,
        }),
      }),
    ]));
    expect(launchSwarm).toHaveBeenCalledWith(expect.objectContaining({
      swarmId: 'hierarchy-1',
      subagentReceipts: result.plan.subagentReceipts,
      roles: expect.arrayContaining([
        expect.objectContaining({ label: expect.stringContaining('Scope Scout') }),
        expect.objectContaining({ label: expect.stringContaining('Patch Worker') }),
      ]),
    }));
  });

  it('waits for the existing swarm launcher final snapshot when available', async () => {
    const launchSwarm = jest.fn((input: unknown) => ({
      swarmId: input.swarmId,
      status: 'running',
      objective: input.objective,
      roles: [],
      startedAt: '2026-04-18T10:00:00.000Z',
      finishedAt: null,
      synthesizedOutput: null,
    }));
    const waitForSwarm = jest.fn((swarmId: string) => Promise.resolve({
      swarmId,
      status: 'completed',
      objective: 'Close runtime cycle',
      roles: [],
      startedAt: '2026-04-18T10:00:00.000Z',
      finishedAt: '2026-04-18T10:00:02.000Z',
      synthesizedOutput: 'Governance closed by final swarm synthesis.',
      subagentReceipts: [
        { roleId: 'planner', status: 'completed' },
      ],
    }));

    const service = new DynamicHierarchySwarmService({
      swarmLauncher: asPartial({ launchSwarm, waitForSwarm }),
    });

    const result = await service.launchHierarchyAndWait({
      hierarchyId: 'hierarchy-2',
      objective: 'Fechar a runtime cycle com revisao final.',
      requestedBy: 'tester',
    });

    expect(launchSwarm).toHaveBeenCalledWith(expect.objectContaining({
      swarmId: 'hierarchy-2',
      subagentReceipts: result.plan.subagentReceipts,
    }));
    expect(waitForSwarm).toHaveBeenCalledWith('hierarchy-2');
    expect(result.snapshot).toEqual(expect.objectContaining({
      swarmId: 'hierarchy-2',
      status: 'completed',
      synthesizedOutput: 'Governance closed by final swarm synthesis.',
    }));
  });

  it('(c) consumes the supervisor rescued event on swarm failure and aggregates rescue receipts into the returned plan artifacts', async () => {
    const launchSwarm = jest.fn((input: unknown) => ({
      swarmId: input.swarmId,
      status: 'running',
      objective: input.objective,
      roles: [],
      startedAt: '2026-04-18T10:00:00.000Z',
      finishedAt: null,
      synthesizedOutput: null,
    }));
    const waitForSwarm = jest.fn((swarmId: string) => Promise.resolve({
      swarmId,
      status: 'failed',
      objective: 'Close runtime cycle',
      roles: [],
      startedAt: '2026-04-18T10:00:00.000Z',
      finishedAt: '2026-04-18T10:00:02.000Z',
      synthesizedOutput: null,
    }));

    const service = new DynamicHierarchySwarmService({
      swarmLauncher: asPartial({ launchSwarm, waitForSwarm }),
    });

    const result = await service.launchHierarchyAndWait({
      hierarchyId: 'hierarchy-3',
      objective: 'Revisao objetiva da arquitetura.',
      complexity: 'low',
      roles: [
        { id: 'planner', label: 'Planner', systemPrompt: 'Planeje.' },
        { id: 'verifier', label: 'Verifier', systemPrompt: 'Valide.' },
      ],
      requestedBy: 'tester',
    });

    expect(result.plan.leafRoles).toHaveLength(2);
    const plannedReceipts = result.plan.subagentReceipts.filter((receipt) => receipt.status === 'planned');
    // Rescued receipts aggregated by the swarm failure handler: one per leaf
    // role, emitted by the supervisor's 'rescued' event and consumed into the
    // returned plan artifacts (the caller sees what was rescued before cancel).
    const rescuedReceipts = result.plan.subagentReceipts.filter((receipt) =>
      receipt.policyTags.includes('subagent-evidentiary-rescue'),
    );

    expect(plannedReceipts).toHaveLength(2);
    expect(rescuedReceipts).toHaveLength(2);
    expect(result.plan.subagentReceipts).toHaveLength(4);
    for (const receipt of rescuedReceipts) {
      expect(receipt.status).toBe('failed');
      expect(receipt.risks.join(' ')).toContain('swarm failed');
      expect(receipt.metadata.parentId).toBe('hierarchy-3');
    }

    // Terminal role records are released after their evidence is aggregated.
    expect(() =>
      getSentinelHarness().getSubagentSupervisor().getStatus('hierarchy-3:planner'),
    ).toThrow('not registered');
  });
});
