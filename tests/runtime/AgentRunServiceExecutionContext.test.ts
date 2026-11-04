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
    workspace: process.cwd(),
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

    const result = await service.run(runRequest('capture execution context', 'developer'));

    expect(result.ok).toBe(true);
    expect(captured).not.toBeNull();
    expect(captured?.runId).toBe(result.run.id);
    expect(captured?.traceId).toBe(result.run.traceId);
    expect(captured?.sessionId).toBe('session-alpha');
    expect(captured?.surface).toBe('cli');
    expect(captured?.requestedBy).toBe('operator-1');
    expect(captured?.profile).toBe('developer');
    expect(captured?.profileBundle?.id).toBe('developer');
    expect(captured?.profileBundle?.runtimePolicy.sandboxMode).toBe('required');
    expect(executionContextScope.current()).toBeNull();
  });

  it('parks an unprofiled run at the approval gate before dispatch', async () => {
    let called = false;
    const service = new AgentRunService({
      idFactory: (prefix) => `${prefix}-stable`,
      executor: () => {
        called = true;
        return { status: 'completed', summary: 'x', replyText: 'x' };
      },
    });

    const result = await service.run(runRequest('capture execution context'));

    expect(result.ok).toBe(true);
    expect(result.run.status).toBe('waiting_approval');
    expect(called).toBe(false);
    expect(executionContextScope.current()).toBeNull();
  });
});
