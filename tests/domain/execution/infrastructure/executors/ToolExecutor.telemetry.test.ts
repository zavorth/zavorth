import { ToolExecutor } from '../../../../../src/domain/execution/infrastructure/executors/ToolExecutor';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('ToolExecutor telemetry', () => {
  it('records tool lifecycle events with the incoming trace id', async () => {
    const telemetryRuntime = asPartial({
      record: jest.fn().mockResolvedValue(undefined),
    });
    const registry = asPartial({
      getTool: jest.fn().mockReturnValue({
        execute: jest.fn().mockResolvedValue('conteudo'),
      }),
    });
    const executor = new ToolExecutor(registry, asPartial({ log: jest.fn() }), telemetryRuntime);

    const result = await executor.executeTool('read_file', {
      path: 'README.md',
      metadata: { traceId: 'trace-tool-123' },
    });

    expect(result).toBe('conteudo');
    expect(telemetryRuntime.record).toHaveBeenCalledWith(
      expect.objectContaining({
        traceId: 'trace-tool-123',
        source: 'tool-executor',
        eventType: 'tool.started',
        status: 'running',
      }),
    );
    expect(telemetryRuntime.record).toHaveBeenCalledWith(
      expect.objectContaining({
        traceId: 'trace-tool-123',
        source: 'tool-executor',
        eventType: 'tool.completed',
        status: 'success',
      }),
    );
  });

  it('records a failure event when the requested tool does not exist', async () => {
    const telemetryRuntime = asPartial({
      record: jest.fn().mockResolvedValue(undefined),
    });
    const registry = asPartial({
      getTool: jest.fn().mockReturnValue(undefined),
    });
    const executor = new ToolExecutor(registry, asPartial({ log: jest.fn() }), telemetryRuntime);

    await expect(executor.executeTool('missing_tool', { taskId: 'task-1' })).rejects.toThrow(
      'Tool "missing_tool" not found in the registry.',
    );

    expect(telemetryRuntime.record).toHaveBeenCalledWith(
      expect.objectContaining({
        traceId: 'task:task-1',
        source: 'tool-executor',
        eventType: 'tool.failed',
        status: 'tool_missing',
      }),
    );
  });
});
