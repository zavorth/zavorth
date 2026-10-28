import { ToolExecutor } from '../../src/domain/execution/infrastructure/executors/ToolExecutor';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;



describe('ToolExecutor hooks', () => {
  it('blocks runtime execution when a before hook vetoes the tool run', async () => {
    const run = jest.fn(async ({ event }: unknown) => ({
      ok: event !== 'runtime.before_execute' ? true : false,
      event,
      workspace: __dirname,
      listenerCount: 0,
      workspaceHookCount: 1,
    }));
    const registry = asPartial({
      getTool: jest.fn(),
    });
    const telemetryRuntime = asPartial({
      record: jest.fn().mockResolvedValue(undefined),
    });
    const executor = new ToolExecutor(
      registry,
      asPartial({ log: jest.fn() }),
      telemetryRuntime,
      {
        hookPipelineService: asPartial({
          run,
        }),
      },
    );

    await expect(executor.executeTool('read_file', { path: 'README.md' })).rejects.toThrow(
      'A hook blocked runtime execution for this tool.',
    );

    expect(registry.getTool).not.toHaveBeenCalled();
    expect(run).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        event: 'runtime.before_execute',
        context: expect.objectContaining({
          toolName: 'read_file',
        }),
      }),
    );
    expect(run).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        event: 'runtime.exec_failed',
        context: expect.objectContaining({
          toolName: 'read_file',
          reason: 'blocked_by_hook',
        }),
      }),
    );
  });

  it('runs after_execute after a successful tool execution', async () => {
    const run = jest.fn(async ({ event }: unknown) => ({
      ok: true,
      event,
      workspace: __dirname,
      listenerCount: 0,
      workspaceHookCount: 0,
    }));
    const registry = asPartial({
      getTool: jest.fn().mockReturnValue({
        execute: jest.fn().mockResolvedValue('conteudo'),
      }),
    });
    const executor = new ToolExecutor(
      registry,
      asPartial({ log: jest.fn() }),
      asPartial({ record: jest.fn().mockResolvedValue(undefined) }),
      {
        hookPipelineService: asPartial({
          run,
        }),
      },
    );

    const result = await executor.executeTool('read_file', { path: 'README.md' });

    expect(result).toBe('conteudo');
    // One successful execution fans out into TWO before/after emissions
    // with different scopes and payloads (the pipeline's event-catalog
    // contract kept by commit d95f12412 — distinct events, each emitted
    // exactly once per execution, never the same event twice):
    //  - runtime.before_execute / runtime.after_execute: the coarse
    //    runtime-lifecycle gate; context carries only argKeys /
    //    resultLength — no raw input or result values. The before-gate
    //    fires before the tool is even fetched from the registry.
    //  - tool.before_execute / tool.after_execute: the tool-scoped mod
    //    hooks; context carries the full input / result so listeners can
    //    veto, abort, or rewrite them. They fire after the policy gates
    //    and wrap the actual tool call.
    expect(run).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        event: 'runtime.before_execute',
        context: expect.objectContaining({
          toolName: 'read_file',
        }),
      }),
    );
    expect(run).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        event: 'tool.before_execute',
        context: expect.objectContaining({
          toolName: 'read_file',
          input: { path: 'README.md' },
        }),
      }),
    );
    expect(run).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        event: 'runtime.after_execute',
        context: expect.objectContaining({
          toolName: 'read_file',
          resultLength: 8,
        }),
      }),
    );
    expect(run).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({
        event: 'tool.after_execute',
        context: expect.objectContaining({
          toolName: 'read_file',
          resultLength: 8,
        }),
      }),
    );
    expect(run).toHaveBeenCalledTimes(4);
  });

  it('runs exec_failed when the tool execution throws or the tool is missing', async () => {
    const run = jest.fn(async ({ event }: unknown) => ({
      ok: true,
      event,
      workspace: __dirname,
      listenerCount: 0,
      workspaceHookCount: 0,
    }));
    const telemetryRuntime = asPartial({
      record: jest.fn().mockResolvedValue(undefined),
    });

    const missingExecutor = new ToolExecutor(
      asPartial({
        getTool: jest.fn().mockReturnValue(undefined),
      }),
      asPartial({ log: jest.fn() }),
      telemetryRuntime,
      {
        hookPipelineService: asPartial({
          run,
        }),
      },
    );
    await expect(missingExecutor.executeTool('missing_tool', { taskId: 'task-1' })).rejects.toThrow(
      'Tool "missing_tool" not found in the registry.',
    );

    const failingExecutor = new ToolExecutor(
      asPartial({
        getTool: jest.fn().mockReturnValue({
          execute: jest.fn().mockRejectedValue(new Error('boom')),
        }),
      }),
      asPartial({ log: jest.fn() }),
      telemetryRuntime,
      {
        hookPipelineService: asPartial({
          run,
        }),
      },
    );
    await expect(failingExecutor.executeTool('read_file', { path: 'README.md' })).rejects.toThrow('boom');

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'runtime.exec_failed',
        context: expect.objectContaining({
          toolName: 'missing_tool',
          reason: 'tool_missing',
        }),
      }),
    );
    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'runtime.exec_failed',
        context: expect.objectContaining({
          toolName: 'read_file',
          reason: 'tool_execution_failed',
          errorMessage: 'boom',
        }),
      }),
    );
  });
});
