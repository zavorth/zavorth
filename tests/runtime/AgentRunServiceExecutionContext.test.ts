import { AgentRunService } from '../../src/domain/execution/infrastructure/agent/AgentRunService';
import { executionContextScope, type ExecutionContextScopeSnapshot } from '../../src/domain/execution/infrastructure/context/ExecutionContextScope';

function runRequest(text: string, profile?: string) {
  return {
    requestId: 'request-alpha',
    traceId: 'trace-alpha',
    userId: 'operator-1',
    sessionId: 'session-alpha',
    channel: 'cli',
    text,
    workspace: 'C:/workspaces/zavorth',
    metadata: profile ? { profile } : {},
  } as never;
}

describe('AgentRunService execution context isolation', () => {
  it('binds the exact run context while the executor is running', async () => {
    let captured: ExecutionContextScopeSnapshot | null = null;

    const service = new AgentRunService({
      idFactory: (prefix) => `${prefix}-stable`,
      executor: () => {
        captured = executionContextScope.requireCurrent();
        return {
          status: 'completed',
          summary: 'context captured',
          replyText: 'context captured',
        };
      },
    });

    const result = await service.run(runRequest('capture execution context'));

    expect(result.ok).toBe(true);
    expect(captured).not.toBeNull();
    expect(captured?.runId).toBe(result.run.id);
    expect(captured?.traceId).toBe(result.run.traceId);
    expect(captured?.sessionId).toBe('session-alpha');
    expect(captured?.surface).toBe('cli');
    expect(captured?.requestedBy).toBe('operator-1');
    expect(captured?.workspace).toBe('C:/workspaces/zavorth');
    expect(executionContextScope.current()).toBeNull();
  });

  it('carries the developer profile bundle into the governed turn', async () => {
    const service = new AgentRunService({
      idFactory: (prefix) => `${prefix}-stable`,
      executor: () => ({ status: 'completed', summary: 'x', replyText: 'x' }),
    });

    const result = await service.run(runRequest('capture execution context', 'developer'));

    // The developer profile requires sandbox execution, so the governed turn
    // parks at the approval gate before the executor is dispatched. The run
    // must carry the resolved profile bundle for the approval decision.
    expect(result.ok).toBe(true);
    expect(result.run.status).toBe('waiting_approval');
    const profileBundle = result.run.metadata?.profileBundle as Record<string, unknown> | undefined;
    const runtimePolicyBundle = result.run.metadata?.runtimePolicyBundle as Record<string, unknown> | undefined;
    expect(profileBundle?.id).toBe('developer');
    expect(runtimePolicyBundle?.sandboxMode).toBe('required');
    expect(executionContextScope.current()).toBeNull();
  });
});
