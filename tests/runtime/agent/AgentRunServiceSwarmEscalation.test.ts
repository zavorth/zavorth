import {
  AgentRunService,
} from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-${++index}`;
}

describe('AgentRunService swarm escalation', () => {
  it('turns natural swarm.run requests into an approval-gated proposal through ReplyPipeline', async () => {
    const executor = jest.fn();
    const service = new AgentRunService({
      now: () => new Date('2026-04-27T10:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await service.run({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'monte uma equipe de agentes para revisar esta arquitetura',
      requestedTools: ['swarm.run'],
    });

    expect(executor).not.toHaveBeenCalled();
    expect(result.ok).toBe(true);
    expect(result.run).toEqual(expect.objectContaining({
      status: 'waiting_approval',
      summary: 'Waiting for approval to launch a 3-agent dynamic hierarchy.',
    }));
    expect(result.run.approvals).toEqual([
      expect.objectContaining({
        status: 'pending',
        risk: 'attention',
        title: 'Swarm escalation approval requested',
      }),
    ]);
    expect(result.run.metadata).toEqual(expect.objectContaining({
      executionEscalation: expect.objectContaining({
        target: 'swarm',
        reason: 'complex-objective-swarm',
        subagentReceipts: expect.arrayContaining([
          expect.objectContaining({
            status: 'planned',
            approvalBoundary: expect.objectContaining({
              requiresApproval: true,
            }),
          }),
        ]),
      }),
      swarmEscalationProposal: expect.objectContaining({
        source: 'AgentRunService',
        target: 'swarm',
        kind: 'dynamic-hierarchy',
        approvalId: expect.stringMatching(/^approval-/),
      }),
    }));
    expect(result.replies[0]).toEqual(expect.objectContaining({
      text: expect.stringContaining('Structured swarm proposal prepared.'),
      port: expect.objectContaining({
        kind: 'telegram',
      }),
    }));
  });

  it('routes structured swarm intent before generic capability negotiation', async () => {
    const executor = jest.fn();
    const service = new AgentRunService({
      now: () => new Date('2026-04-27T10:05:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await service.run({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'monte uma equipe de agentes para revisar esta arquitetura',
      requestedTools: ['swarm.run'],
    });

    expect(executor).not.toHaveBeenCalled();
    expect(result.run.status).toBe('waiting_approval');
    expect(result.run.metadata.naturalCapabilityDiscovery).toEqual(expect.objectContaining({
      recommendedToolNames: expect.arrayContaining(['swarm.run']),
    }));
    expect(result.run.metadata.capabilityNegotiation).toBeUndefined();
    expect(result.run.metadata.swarmEscalationProposal).toEqual(expect.objectContaining({
      target: 'swarm',
      kind: 'dynamic-hierarchy',
      approvalId: expect.stringMatching(/^approval-/),
    }));
    expect(result.replies[0].text).toContain('Structured swarm proposal prepared.');
  });

  it('executes an approved swarm proposal through DynamicHierarchySwarmService and returns via ReplyPipeline', async () => {
    const executor = jest.fn();
    const launchHierarchy = jest.fn((input: unknown) => ({
      plan: {
        hierarchyId: input.hierarchyId,
        objective: input.objective,
        complexity: 'medium',
        maxDepth: 2,
        maxLeafRoles: 3,
        rootNodes: [],
        leafRoles: [
          { id: 'planner', label: 'Planner', systemPrompt: 'Plan.' },
        ],
        totalNodes: 1,
        traceId: input.hierarchyId,
        runId: input.hierarchyId,
        sessionId: null,
        execution_lifecycle: [],
        subagentReceipts: [
          { roleId: 'planner', status: 'planned' },
        ],
      },
      snapshot: {
        swarmId: input.hierarchyId,
        traceId: input.hierarchyId,
        runId: input.hierarchyId,
        sessionId: null,
        status: 'completed',
        objective: input.objective,
        roles: [],
        startedAt: '2026-04-27T10:00:00.000Z',
        finishedAt: '2026-04-27T10:00:01.000Z',
        synthesizedOutput: 'Swarm revisou a arquitetura.',
        execution_lifecycle: [],
        subagentReceipts: [
          { roleId: 'planner', status: 'completed' },
        ],
      },
    }));
    const service = new AgentRunService({
      now: () => new Date('2026-04-27T10:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
      swarmHierarchyService: asPartial({ launchHierarchy }),
    });
    const request = {
      userId: 'operator',
      channel: 'telegram' as const,
      sessionId: 'telegram:42',
      text: 'monte uma equipe de agentes para revisar esta arquitetura',
      requestedTools: ['swarm.run'],
    };

    const pending = await service.run(request);
    const result = await service.resumeApprovedRun(pending.run, request);

    expect(executor).not.toHaveBeenCalled();
    expect(launchHierarchy).toHaveBeenCalledWith(expect.objectContaining({
      hierarchyId: pending.run.id,
      objective: request.text,
      requestedBy: 'operator',
      surface: 'telegram',
    }));
    expect(result.run).toEqual(expect.objectContaining({
      status: 'completed',
      summary: 'Swarm approved and completed by the existing runtime.',
    }));
    expect(result.run.metadata).toEqual(expect.objectContaining({
      swarmEscalationProposal: expect.objectContaining({
        launchServiceCalled: true,
      }),
      swarmExecutionResult: expect.objectContaining({
        source: 'DynamicHierarchySwarmService',
        launchServiceCalled: true,
        status: 'completed',
        subagentReceiptCount: 1,
      }),
    }));
    expect(result.replies[0]).toEqual(expect.objectContaining({
      text: expect.stringContaining('Swarm approved and completed by the existing runtime.'),
      port: expect.objectContaining({ kind: 'telegram' }),
    }));
    expect(result.replies[0].text).toContain('Swarm revisou a arquitetura.');
  });

  it('waits for approved swarm completion when the existing hierarchy service exposes a final snapshot', async () => {
    const executor = jest.fn();
    const launchHierarchy = jest.fn();
    const launchHierarchyAndWait = jest.fn((input: unknown) => Promise.resolve({
      plan: {
        hierarchyId: input.hierarchyId,
        objective: input.objective,
        complexity: 'medium',
        maxDepth: 2,
        maxLeafRoles: 3,
        rootNodes: [],
        leafRoles: [
          { id: 'planner', label: 'Planner', systemPrompt: 'Plan.' },
        ],
        totalNodes: 1,
        traceId: input.hierarchyId,
        runId: input.hierarchyId,
        sessionId: null,
        execution_lifecycle: [],
        subagentReceipts: [
          { roleId: 'planner', status: 'planned' },
        ],
      },
      snapshot: {
        swarmId: input.hierarchyId,
        traceId: input.hierarchyId,
        runId: input.hierarchyId,
        sessionId: null,
        status: 'completed',
        objective: input.objective,
        roles: [],
        startedAt: '2026-04-27T10:00:00.000Z',
        finishedAt: '2026-04-27T10:00:02.000Z',
        synthesizedOutput: 'Swarm entregou o resultado final assinado.',
        execution_lifecycle: [],
        subagentReceipts: [
          { roleId: 'planner', status: 'completed' },
        ],
      },
    }));
    const service = new AgentRunService({
      now: () => new Date('2026-04-27T10:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
      swarmHierarchyService: asPartial({ launchHierarchy, launchHierarchyAndWait }),
    });
    const request = {
      userId: 'operator',
      channel: 'telegram' as const,
      sessionId: 'telegram:42',
      text: 'monte uma equipe de agentes para revisar esta arquitetura',
      requestedTools: ['swarm.run'],
    };

    const pending = await service.run(request);
    const result = await service.resumeApprovedRun(pending.run, request);

    expect(executor).not.toHaveBeenCalled();
    expect(launchHierarchyAndWait).toHaveBeenCalledWith(expect.objectContaining({
      hierarchyId: pending.run.id,
      objective: request.text,
      requestedBy: 'operator',
      surface: 'telegram',
    }));
    expect(launchHierarchy).not.toHaveBeenCalled();
    expect(result.run.status).toBe('completed');
    expect(result.run.metadata.swarmEscalationProposal).toEqual(expect.objectContaining({
      launchServiceCalled: true,
      asyncCompletionReturned: true,
    }));
    expect(result.run.metadata.swarmExecutionResult).toEqual(expect.objectContaining({
      status: 'completed',
      asyncCompletionReturned: true,
    }));
    expect(result.replies[0].text).toContain('Swarm entregou o resultado final assinado.');
  });

  it('proposes a Swarm Scale Plane for explicit high-scale subagent requests', async () => {
    const executor = jest.fn();
    const service = new AgentRunService({
      now: () => new Date('2026-06-01T10:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await service.run({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'rode uma auditoria paralela para auditar tudo',
      requestedTools: ['swarm.run'],
      metadata: {
        desiredAgents: 4000,
      },
    });

    expect(executor).not.toHaveBeenCalled();
    expect(result.run.status).toBe('waiting_approval');
    expect(result.run.approvals[0]).toEqual(expect.objectContaining({
      title: 'Swarm escalation approval requested',
      risk: 'attention',
    }));
    expect(result.run.metadata.swarmEscalationProposal).toEqual(expect.objectContaining({
      kind: 'scale-plane',
      approvalId: expect.stringMatching(/^approval-/),
      scalePlan: expect.objectContaining({
        desiredAgents: 4000,
        maxSteps: 4000,
        maxConcurrency: 30,
      }),
    }));
    expect(result.replies[0].text).toContain('Swarm Scale Plane proposal prepared.');
    expect(result.replies[0].text).toContain('Planned scale: 4000 desired agent(s)');
  });

  it('proposes a Swarm Scale Plane from structured workload size without explicit swarm tools', async () => {
    const executor = jest.fn();
    const service = new AgentRunService({
      now: () => new Date('2026-06-01T10:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
    });

    const result = await service.run({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'audite este workspace com profundidade total',
      requestedTools: [],
      metadata: {
        desiredAgents: 40,
      },
    });

    expect(executor).not.toHaveBeenCalled();
    expect(result.run.status).toBe('waiting_approval');
    expect(result.run.metadata.swarmEscalationProposal).toEqual(expect.objectContaining({
      kind: 'scale-plane',
      scalePlan: expect.objectContaining({
        desiredAgents: expect.any(Number),
        assessment: expect.objectContaining({
          shouldUseScalePlane: true,
          band: expect.stringMatching(/large|massive/),
          reasons: expect.arrayContaining([
            expect.stringContaining('agent count'),
          ]),
        }),
      }),
    }));
    expect(result.replies[0].text).toContain('Swarm Scale Plane proposal prepared.');
  });

  it('executes an approved Swarm Scale Plane through the AgentRun approval path', async () => {
    const executor = jest.fn();
    const launch = jest.fn(async (input: unknown) => ({
      contractVersion: '2026-06-01.swarm-scale-plane',
      runId: input.runId,
      objective: input.objective,
      status: 'completed',
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:01.000Z',
      completedAt: '2026-06-01T10:00:01.000Z',
      planner: {
        mode: 'heuristic',
        requestedAgents: input.desiredAgents,
        plannedAgents: input.desiredAgents,
        maxAgents: input.maxAgents,
        rationale: 'test scale plane',
      },
      workerPool: {
        mode: input.executionMode,
        maxConcurrency: input.maxConcurrency,
        actualMaxConcurrency: input.maxConcurrency,
        batchesStarted: 10,
        durable: true,
        pauseReason: null,
      },
      cooperationContract: {
        isolatedContextPerAgent: true,
        noSharedMutableWorkspace: true,
        structuredOutputExpected: true,
        reducerOwnsMerge: true,
        toolCallsGoverned: true,
      },
      metrics: {
        queuedAgents: 0,
        runningAgents: 0,
        completedAgents: input.desiredAgents,
        failedAgents: 0,
        cancelledAgents: 0,
        elapsedMs: 1000,
        throughputAgentsPerSecond: input.desiredAgents,
      },
      ledger: {
        maxSteps: input.maxSteps,
        usedSteps: input.desiredAgents,
        remainingSteps: input.maxSteps - input.desiredAgents,
        steps: [],
      },
      agents: [
        { agentId: 'agent-0001', lane: 'planner', status: 'completed', summary: 'ok' },
      ],
      reducer: {
        status: 'ready',
        completedAgents: input.desiredAgents,
        failedAgents: 0,
        conflictCount: 0,
        conflicts: [],
        synthesis: `Swarm Scale Plane completed ${input.desiredAgents}/${input.desiredAgents} agent(s).`,
        confidence: 1,
      },
    }));
    const service = new AgentRunService({
      now: () => new Date('2026-06-01T10:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
      swarmScalePlaneService: asPartial({
        launch,
        resume: jest.fn(),
        listRuns: jest.fn(() => []),
        getRun: jest.fn(),
      }),
    });
    const request = {
      userId: 'operator',
      channel: 'telegram' as const,
      sessionId: 'telegram:42',
      text: 'rode uma auditoria paralela com 300 subagentes',
      requestedTools: ['swarm.run'],
      metadata: {
        desiredAgents: 300,
      },
    };

    const pending = await service.run(request);
    const result = await service.resumeApprovedRun(pending.run, request);

    expect(executor).not.toHaveBeenCalled();
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({
      runId: `agent-run:${pending.run.id}:scale`,
      objective: request.text,
      desiredAgents: 300,
      // Steps scale with the desired agents (10 per agent), capped at 4000.
      maxSteps: 3000,
      maxConcurrency: 30,
      persistState: true,
    }));
    expect(result.run.status).toBe('completed');
    expect(result.run.summary).toContain('Swarm Scale Plane approved and completed with 300/300 agent(s).');
    expect(result.run.metadata.swarmScaleExecutionResult).toEqual(expect.objectContaining({
      source: 'SwarmScalePlaneService',
      status: 'completed',
      metrics: expect.objectContaining({
        completedAgents: 300,
      }),
    }));
    expect(result.replies[0].text).toContain('Scale run:');
    expect(result.replies[0].text).toContain('Agentes: 300/300');
  });
});
