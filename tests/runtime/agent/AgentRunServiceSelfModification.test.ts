import { AgentRunService, ZavorthAgentGateway } from '../../../src/runtime/agent/index.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createIdFactory() {
  let index = 0;
  return (prefix: string) => `${prefix}-${++index}`;
}

describe('AgentRunService selfmod escalation', () => {
  it('turns natural selfmod.preview requests into preview-first results through the existing service', async () => {
    const executor = jest.fn();
    const createGoalPreview = jest.fn().mockResolvedValue({
      success: true,
      mode: 'goal',
      previewId: 'goal-preview-1',
      traceId: 'trace-selfmod',
      runId: 'run-selfmod',
      sessionId: 'telegram:42',
      artifactId: 'goal-preview-1',
      summary: 'Preview de auto melhoria preparado.',
      changeCount: 2,
      validationPlan: ['npm test'],
      execution_lifecycle: [
        {
          kind: 'plan',
          status: 'planned',
          source: 'selfmod',
        },
      ],
    });
    const service = new AgentRunService({
      now: () => new Date('2026-04-27T11:00:00.000Z'),
      idFactory: createIdFactory(),
      executor,
      selfModificationService: asPartial({ createGoalPreview }),
    });

    const result = await service.run({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'proponha uma auto melhoria segura para o Zavorth',
      requestedTools: ['selfmod.preview'],
    });

    expect(executor).not.toHaveBeenCalled();
    expect(createGoalPreview).toHaveBeenCalledWith('proponha uma auto melhoria segura para o Zavorth', 'operator');
    expect(result.run).toEqual(
      expect.objectContaining({
        status: 'completed',
        summary: 'Preview de auto melhoria preparado.',
        approvals: [],
        artifacts: [
          expect.objectContaining({
            id: 'goal-preview-1',
            kind: 'diff',
            status: 'ready',
          }),
        ],
        toolExposure: expect.objectContaining({
          tools: expect.arrayContaining([
            expect.objectContaining({
              id: 'selfmod.preview',
              group: 'selfmod',
              risk: 'attention',
              requiresApproval: false,
              policyTags: expect.arrayContaining(['preview-first']),
            }),
          ]),
        }),
        metadata: expect.objectContaining({
          selfModificationPreview: expect.objectContaining({
            source: 'SelfModificationCommandService',
            operation: 'preview',
            success: true,
            previewId: 'goal-preview-1',
            changeCount: 2,
            applyServiceCalled: false,
            rollbackServiceCalled: false,
            previewFirst: true,
          }),
        }),
      }),
    );
    expect(result.replies[0].text).toContain('Preview: goal-preview-1');
    expect(result.replies[0].text).toContain('Apply was not executed');
  });

  it('routes discovered selfmod.preview intent before generic capability negotiation', async () => {
    const executor = jest.fn();
    const createGoalPreview = jest.fn().mockResolvedValue({
      success: true,
      mode: 'goal',
      previewId: 'natural-goal-preview-1',
      traceId: 'trace-natural-selfmod',
      runId: 'run-natural-selfmod',
      sessionId: 'telegram:42',
      artifactId: 'natural-goal-preview-1',
      summary: 'Preview natural de selfmod preparado.',
      changeCount: 1,
      validationPlan: ['npm test'],
      execution_lifecycle: [],
    });
    const service = new AgentRunService({
      now: () => new Date('2026-04-27T11:02:00.000Z'),
      idFactory: createIdFactory(),
      executor,
      selfModificationService: asPartial({ createGoalPreview }),
    });

    const result = await service.run({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'proponha uma auto melhoria segura para o Zavorth',
      requestedTools: ['selfmod.preview'],
    });

    expect(executor).not.toHaveBeenCalled();
    expect(createGoalPreview).toHaveBeenCalledTimes(1);
    expect(result.run.status).toBe('completed');
    expect(result.run.metadata.naturalCapabilityDiscovery).toEqual(
      expect.objectContaining({
        recommendedToolNames: expect.arrayContaining(['selfmod.preview']),
      }),
    );
    expect(result.run.metadata.capabilityNegotiation).toBeUndefined();
    expect(result.run.metadata.selfModificationPreview).toEqual(
      expect.objectContaining({
        previewId: 'natural-goal-preview-1',
        previewFirst: true,
      }),
    );
  });

  it('keeps selfmod.apply behind approval instead of generating or applying a preview directly', async () => {
    const executor = jest.fn();
    const createGoalPreview = jest.fn();
    const applyPreview = jest.fn();
    const rollbackChangeSet = jest.fn();
    const service = new AgentRunService({
      now: () => new Date('2026-04-27T11:05:00.000Z'),
      idFactory: createIdFactory(),
      executor,
      selfModificationService: asPartial({ createGoalPreview, applyPreview, rollbackChangeSet }),
    });

    const result = await service.run({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'aplique o preview de selfmod goal-preview-1',
      requestedTools: ['selfmod.apply'],
    });

    expect(executor).not.toHaveBeenCalled();
    expect(createGoalPreview).not.toHaveBeenCalled();
    expect(applyPreview).not.toHaveBeenCalled();
    expect(rollbackChangeSet).not.toHaveBeenCalled();
    expect(result.run).toEqual(
      expect.objectContaining({
        status: 'waiting_approval',
        summary: 'Waiting for approval to execute apply on preview goal-preview-1.',
        toolExposure: expect.objectContaining({
          tools: expect.arrayContaining([
            expect.objectContaining({
              id: 'selfmod.apply',
              group: 'selfmod',
              risk: 'danger',
              requiresApproval: true,
              policyTags: expect.arrayContaining(['preview-required']),
            }),
          ]),
        }),
        metadata: expect.objectContaining({
          selfModificationActionProposal: expect.objectContaining({
            source: 'AgentRunService',
            operation: 'apply',
            toolId: 'selfmod.apply',
            targetId: 'goal-preview-1',
            targetField: 'previewId',
            targetLabel: 'preview',
            previewRequired: true,
            changesetRequired: false,
            directExecution: false,
            applyServiceCalled: false,
            rollbackServiceCalled: false,
            // The approval is created by the gateway and referenced by id; the
            // proposal itself never claims the apply/rollback services ran.
            approvalId: expect.stringMatching(/^approval-/),
          }),
        }),
      }),
    );
    expect(result.run.approvals).toEqual([
      expect.objectContaining({
        title: 'Execute apply on preview goal-preview-1',
        risk: 'attention',
        status: 'pending',
      }),
    ]);
    expect(result.replies[0].text).toContain('Proposal for selfmod.apply prepared.');
    expect(result.replies[0].text).toContain('Apply/rollback was not executed');
  });

  it('turns natural selfmod.rollback into an approval proposal over an existing changeset', async () => {
    const createGoalPreview = jest.fn();
    const applyPreview = jest.fn();
    const rollbackChangeSet = jest.fn();
    const service = new AgentRunService({
      now: () => new Date('2026-04-27T11:10:00.000Z'),
      idFactory: createIdFactory(),
      selfModificationService: asPartial({ createGoalPreview, applyPreview, rollbackChangeSet }),
    });

    const result = await service.run({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'reverta o changeset change-123 com seguranca',
      requestedTools: ['selfmod.rollback'],
    });

    expect(createGoalPreview).not.toHaveBeenCalled();
    expect(applyPreview).not.toHaveBeenCalled();
    expect(rollbackChangeSet).not.toHaveBeenCalled();
    expect(result.run.status).toBe('waiting_approval');
    expect(result.run.metadata.selfModificationActionProposal).toEqual(
      expect.objectContaining({
        operation: 'rollback',
        toolId: 'selfmod.rollback',
        targetId: 'change-123',
        targetField: 'changeId',
        directExecution: false,
        applyServiceCalled: false,
        rollbackServiceCalled: false,
      }),
    );
    expect(result.run.approvals[0]).toEqual(
      expect.objectContaining({
        title: 'Execute rollback on changeset change-123',
        risk: 'attention',
        status: 'pending',
      }),
    );
    expect(result.replies[0].text).toContain('Alvo: changeId change-123');
  });

  it('executes applyPreview through the service once when the selfmod.apply approval is approved', async () => {
    const createGoalPreview = jest.fn();
    const applyPreview = jest.fn().mockResolvedValue({
      success: true,
      mode: 'goal',
      previewId: 'goal-preview-2',
      changeId: 'change-2',
      changeCount: 2,
      summary: 'Preview aplicado com 2 mudancas.',
    });
    const rollbackChangeSet = jest.fn();
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-27T11:15:00.000Z'),
      idFactory: createIdFactory(),
      selfModificationService: asPartial({ createGoalPreview, applyPreview, rollbackChangeSet }),
    });

    const pending = await gateway.handle({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'aplique o preview goal-preview-2',
      requestedTools: ['selfmod.apply'],
    });

    expect(pending.run.status).toBe('waiting_approval');
    expect(applyPreview).not.toHaveBeenCalled();

    const approved = await gateway.approve(pending.run.approvals[0].id);

    expect(applyPreview).toHaveBeenCalledTimes(1);
    expect(applyPreview).toHaveBeenCalledWith(
      'goal-preview-2',
      'operator',
      { surface: 'agent' },
      { approvedBy: 'operator' },
    );
    expect(createGoalPreview).not.toHaveBeenCalled();
    expect(rollbackChangeSet).not.toHaveBeenCalled();
    expect(approved?.run.status).toBe('completed');
    expect(approved?.run.summary).toContain('Preview aplicado com 2 mudancas.');
    expect(approved?.run.metadata.selfModificationActionProposal).toEqual(
      expect.objectContaining({
        operation: 'apply',
        targetId: 'goal-preview-2',
        approvalOnly: false,
        executedViaApproval: true,
        directExecution: false,
        applyServiceCalled: true,
        rollbackServiceCalled: false,
        applyResult: expect.objectContaining({
          source: 'SelfModificationCommandService',
          success: true,
          previewId: 'goal-preview-2',
          changeId: 'change-2',
          changeCount: 2,
        }),
      }),
    );
    expect(approved?.run.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'tool',
          title: 'Selfmod apply executed via approved approval',
          status: 'done',
          metadata: expect.objectContaining({
            executedViaApproval: true,
            directExecution: false,
            applyServiceCalled: true,
          }),
        }),
      ]),
    );
    expect(approved?.run.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'change-2',
          kind: 'diff',
          status: 'ready',
        }),
      ]),
    );
    expect(approved?.replies[0].text).toContain('Preview: goal-preview-2');
    expect(approved?.replies[0].text).toContain('Changeset: change-2');
  });

  it('records the failed apply attempt and lets the durable queue reschedule the run', async () => {
    const createGoalPreview = jest.fn();
    const applyPreview = jest.fn().mockResolvedValue({
      success: false,
      mode: 'goal',
      previewId: 'goal-preview-3',
      summary: 'Preview not found. Generate a new one before applying.',
    });
    const rollbackChangeSet = jest.fn();
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-27T11:20:00.000Z'),
      idFactory: createIdFactory(),
      selfModificationService: asPartial({ createGoalPreview, applyPreview, rollbackChangeSet }),
    });

    const pending = await gateway.handle({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'aplique o preview goal-preview-3',
      requestedTools: ['selfmod.apply'],
    });
    const approved = await gateway.approve(pending.run.approvals[0].id);

    expect(applyPreview).toHaveBeenCalledTimes(1);
    expect(applyPreview).toHaveBeenCalledWith(
      'goal-preview-3',
      'operator',
      { surface: 'agent' },
      { approvedBy: 'operator' },
    );
    // The durable workflow layer reschedules the failed resume instead of duplicating the apply attempt.
    expect(approved?.run.status).toBe('queued');
    expect(approved?.run.summary).toContain('rescheduled');
    expect(approved?.run.summary).toContain('Preview not found');
    expect(String(approved?.workflowJob?.lastError)).toContain('Preview not found');
    expect(approved?.run.metadata.selfModificationActionProposal).toEqual(
      expect.objectContaining({
        operation: 'apply',
        executedViaApproval: true,
        approvalOnly: false,
        applyServiceCalled: true,
        rollbackServiceCalled: false,
        applyResult: expect.objectContaining({
          success: false,
          previewId: 'goal-preview-3',
        }),
      }),
    );
    expect(approved?.run.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'tool',
          title: 'Selfmod apply executed via approved approval',
          status: 'failed',
        }),
      ]),
    );
  });

  it('executes rollbackChangeSet through the service once when the selfmod.rollback approval is approved', async () => {
    const createGoalPreview = jest.fn();
    const applyPreview = jest.fn();
    const rollbackChangeSet = jest.fn().mockResolvedValue({
      success: true,
      changeId: 'change-321',
      restoredFiles: 2,
      skippedConflicts: [],
      summary: 'Rollback completed for change-321.',
      rollbackReceiptPath: 'data/runtime/selfmod-history/rollback-change-321.json',
    });
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-27T11:25:00.000Z'),
      idFactory: createIdFactory(),
      selfModificationService: asPartial({ createGoalPreview, applyPreview, rollbackChangeSet }),
    });

    const pending = await gateway.handle({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'reverta o changeset change-321 com seguranca',
      requestedTools: ['selfmod.rollback'],
    });
    const approved = await gateway.approve(pending.run.approvals[0].id);

    expect(rollbackChangeSet).toHaveBeenCalledTimes(1);
    expect(rollbackChangeSet).toHaveBeenCalledWith(
      'change-321',
      'operator',
      {},
      { surface: 'agent' },
      { approvedBy: 'operator' },
    );
    expect(applyPreview).not.toHaveBeenCalled();
    expect(approved?.run.status).toBe('completed');
    expect(approved?.run.summary).toBe('Rollback completed for change-321.');
    expect(approved?.run.metadata.selfModificationActionProposal).toEqual(
      expect.objectContaining({
        operation: 'rollback',
        executedViaApproval: true,
        approvalOnly: false,
        directExecution: false,
        applyServiceCalled: false,
        rollbackServiceCalled: true,
        rollbackResult: expect.objectContaining({
          success: true,
          changeId: 'change-321',
          restoredFiles: 2,
        }),
      }),
    );
    expect(approved?.run.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'tool',
          title: 'Selfmod rollback executed via approved approval',
          status: 'done',
          metadata: expect.objectContaining({
            executedViaApproval: true,
            rollbackServiceCalled: true,
          }),
        }),
      ]),
    );
    expect(approved?.replies[0].text).toContain('Restored files: 2');
    expect(approved?.replies[0].text).toContain('Rollback receipt: data/runtime/selfmod-history/rollback-change-321.json');
  });

  it('reports drifted-file conflicts from an approved rollback in the run reply', async () => {
    const applyPreview = jest.fn();
    const rollbackChangeSet = jest.fn().mockResolvedValue({
      success: true,
      changeId: 'change-77',
      restoredFiles: 1,
      skippedConflicts: [
        {
          relativePath: 'skills/pack-a/SKILL.md',
          absolutePath: 'C:/workspace/skills/pack-a/SKILL.md',
          reason: 'content drifted since apply',
        },
      ],
      summary: 'Rollback kept 1 drifted file.',
    });
    const gateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-27T11:30:00.000Z'),
      idFactory: createIdFactory(),
      selfModificationService: asPartial({ createGoalPreview: jest.fn(), applyPreview, rollbackChangeSet }),
    });

    const pending = await gateway.handle({
      userId: 'operator',
      channel: 'telegram',
      sessionId: 'telegram:42',
      text: 'reverta o changeset change-77 com seguranca',
      requestedTools: ['selfmod.rollback'],
    });
    const approved = await gateway.approve(pending.run.approvals[0].id);

    expect(approved?.run.status).toBe('completed');
    expect(approved?.run.summary).toBe('Rollback kept 1 drifted file.');
    expect(approved?.replies[0].text).toContain('Preserved (content drifted since apply): skills/pack-a/SKILL.md');
    expect(approved?.run.metadata.selfModificationActionProposal).toEqual(
      expect.objectContaining({
        rollbackResult: expect.objectContaining({
          skippedConflicts: [
            expect.objectContaining({ relativePath: 'skills/pack-a/SKILL.md' }),
          ],
        }),
      }),
    );
  });
});
