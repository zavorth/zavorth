import { WebAppGatewayControlService } from '../../../../../src/domain/surface/presentation/web-app/WebAppGatewayControlService.js';
import type { WebAppRuntimeRouteDeps } from '../../../../../src/domain/surface/presentation/web-app/WebAppRuntimeRouteService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



describe('WebAppGatewayControlService', () => {
  it('returns a safe fallback when hybrid memory preview is unavailable', async () => {
    const service = new WebAppGatewayControlService();
    const deps: WebAppRuntimeRouteDeps = asPartial({
      runtime: asPartial({
        webUserId: 'telegram-admin',
      }),
      realtime: asPartial({
        getChatId: jest.fn(() => 'web:session-web-1'),
      }),
      hybridMemory: null,
    });

    const result = await service.previewGatewayMemoryRecall(
      {
        sessionId: 'session-web-1',
        query: 'como ficou a ultima task?',
      },
      deps,
    );

    expect(result).toEqual(expect.objectContaining({
      ok: true,
      sessionId: 'session-web-1',
      query: 'como ficou a ultima task?',
      warnings: expect.arrayContaining([
        'Hybrid Memory Service unavailable in this runtime.',
      ]),
    }));
  });

  it('passes memory source listing through the hybrid memory service with canonical web defaults', async () => {
    const service = new WebAppGatewayControlService();
    const listSources = jest.fn(async () => ({
      ok: true,
      contractVersion: 'hybrid-memory-v1',
      generatedAt: '2026-04-16T12:00:00.000Z',
      sessionId: 'session-web-1',
      sources: [{ id: 'ledger-1', label: 'Ledger', summary: 'ok' }],
      warnings: [],
    }));
    const deps: WebAppRuntimeRouteDeps = asPartial({
      runtime: asPartial({
        webUserId: 'telegram-admin',
      }),
      realtime: asPartial({
        getChatId: jest.fn(() => 'web:session-web-1'),
      }),
      hybridMemory: asPartial({
        listSources,
      }),
    });

    const result = await service.listGatewayMemorySources(
      {
        sessionId: 'session-web-1',
      },
      deps,
    );

    expect(listSources).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-web-1',
      chatId: 'web:session-web-1',
      userId: 'telegram-admin',
      platform: 'web',
      workspaceHint: null,
    }));
    expect(result).toEqual(expect.objectContaining({
      ok: true,
      sessionId: 'session-web-1',
      sources: expect.arrayContaining([
        expect.objectContaining({ id: 'ledger-1' }),
      ]),
    }));
  });

  it('cancels the canonical run identified by task metadata without dual-writing task cancellation', async () => {
    const service = new WebAppGatewayControlService();
    const cancelRun = jest.fn(async () => ({
      ok: true,
      outcome: 'cancelled',
      run: { id: 'agent-run-1', status: 'cancelled' },
      abortedExecutions: 1,
      error: null,
    }));
    const saveTask = jest.fn();
    const captureBaseline = jest.fn(async () => undefined);
    const queryRuns = jest.fn();
    const deps: WebAppRuntimeRouteDeps = asPartial({
      runtime: asPartial({
        webUserId: 'web-admin',
        taskManager: {
          getRecentTasksByChat: jest.fn(() => [{
            task_id: 'task-1',
            status: 'running',
            metadata: { agentRunId: 'agent-run-1' },
          }]),
          saveTask,
        },
      }),
      realtime: asPartial({
        getChatId: jest.fn(() => 'web:session-web-1'),
        captureBaseline,
      }),
      agentGateway: asPartial({ cancelRun, queryRuns }),
    });

    const result = await service.abortCanonicalChat({
      sessionId: 'session-web-1',
      requestedBy: 'operator-1',
    }, deps);

    expect(cancelRun).toHaveBeenCalledWith('agent-run-1', {
      reason: 'Operator requested chat.abort for session session-web-1.',
      requestedBy: 'operator-1',
    });
    expect(queryRuns).not.toHaveBeenCalled();
    expect(saveTask).not.toHaveBeenCalled();
    expect(captureBaseline).toHaveBeenCalledWith('session-web-1');
    expect(result).toEqual(expect.objectContaining({
      ok: true,
      sessionId: 'session-web-1',
      runId: 'agent-run-1',
      status: 'cancelled',
      supported: true,
      abortedExecutions: 1,
    }));
  });

  it.each(['already_terminal', 'conflict'])('maps durable chat.abort %s without a legacy task mutation', async (outcome) => {
    const service = new WebAppGatewayControlService();
    const cancelRun = jest.fn(async () => ({
      ok: false,
      outcome,
      run: { id: 'agent-run-2', status: outcome === 'already_terminal' ? 'completed' : 'running' },
      abortedExecutions: 0,
      error: `Durable cancellation returned ${outcome}.`,
    }));
    const saveTask = jest.fn();
    const deps: WebAppRuntimeRouteDeps = asPartial({
      runtime: asPartial({
        webUserId: 'web-admin',
        taskManager: {
          getRecentTasksByChat: jest.fn(() => []),
          saveTask,
        },
      }),
      realtime: asPartial({
        getChatId: jest.fn(() => 'web:session-web-2'),
        captureBaseline: jest.fn(async () => undefined),
      }),
      agentGateway: asPartial({
        queryRuns: jest.fn(() => ({
          runs: [{ run: { id: 'agent-run-2', status: 'running' } }],
        })),
        cancelRun,
      }),
    });

    const result = await service.abortCanonicalChat({ sessionId: 'session-web-2' }, deps);

    expect(cancelRun).toHaveBeenCalledWith('agent-run-2', expect.objectContaining({
      requestedBy: 'web-admin',
    }));
    expect(saveTask).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({
      ok: false,
      runId: 'agent-run-2',
      status: outcome,
      supported: true,
      error: `Durable cancellation returned ${outcome}.`,
    }));
  });

  it('keeps the legacy abort request explicit when durable cancellation is unavailable', async () => {
    const service = new WebAppGatewayControlService();
    const saveTask = jest.fn();
    const activeTask = {
      task_id: 'task-legacy',
      status: 'running',
      metadata: { existing: true },
    };
    const deps: WebAppRuntimeRouteDeps = asPartial({
      runtime: asPartial({
        webUserId: 'web-admin',
        taskManager: {
          getRecentTasksByChat: jest.fn(() => [activeTask]),
          saveTask,
        },
      }),
      realtime: asPartial({
        getChatId: jest.fn(() => 'web:session-legacy'),
        captureBaseline: jest.fn(async () => undefined),
      }),
      agentGateway: null,
    });

    const result = await service.abortCanonicalChat({ sessionId: 'session-legacy' }, deps);

    expect(saveTask).toHaveBeenCalledWith(expect.objectContaining({
      task_id: 'task-legacy',
      metadata: expect.objectContaining({
        existing: true,
        gateway_abort_requested: true,
        gateway_abort_requested_by: 'web-admin',
      }),
    }));
    expect(result).toEqual(expect.objectContaining({
      ok: true,
      taskId: 'task-legacy',
      status: 'abort_requested',
      supported: false,
    }));
  });

  it('does not expose tool-run artifacts when the backend artifact policy blocks them', async () => {
    const service = new WebAppGatewayControlService();
    const deps: WebAppRuntimeRouteDeps = asPartial({
      runtime: asPartial({
        webUserId: 'telegram-admin',
      }),
      realtime: asPartial({
        getResolvedSnapshot: jest.fn(async () => ({
          toolRuns: [
            {
              runId: 'tool-run-chat',
              summary: 'Conversa simples.',
              artifacts: [{ id: 'artifact-chat', title: 'Nao deveria aparecer' }],
              filesTouched: ['chat.md'],
              metadata: {
                artifactPolicy: {
                  shouldCreateArtifact: false,
                  shouldShowArtifactInChat: false,
                  reason: 'conversation-response-does-not-create-artifact',
                },
              },
            },
            {
              runId: 'tool-run-report',
              summary: 'Relatorio real.',
              artifacts: [{ id: 'artifact-report', title: 'Relatorio real' }],
              filesTouched: ['report.pdf'],
              metadata: {
                artifactPolicy: {
                  shouldCreateArtifact: true,
                  shouldShowArtifactInChat: true,
                  reason: 'deliverable-artifact-requested',
                },
              },
            },
          ],
        })),
      }),
    });

    const result = await service.listGatewayArtifacts('session-web-1', deps);

    expect(result.artifacts).toEqual([
      expect.objectContaining({ id: 'artifact-report' }),
    ]);
    expect(result.filesTouched).toEqual(['report.pdf']);
  });
});

