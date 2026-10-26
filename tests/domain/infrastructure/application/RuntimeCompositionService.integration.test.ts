import { ToolExecutor } from '../../../../src/domain/execution/infrastructure/executors/ToolExecutor';
import { RuntimeCompositionService } from '../../../../src/domain/infrastructure/application/RuntimeCompositionService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('RuntimeCompositionService integration', () => {
  it('wires graph, tool execution and telemetry through a shared trace id', async () => {
    const telemetryRuntime = asPartial({
      record: jest.fn().mockResolvedValue(undefined),
    });
    const toolRegistry = asPartial({
      getToolDefinitions: jest.fn().mockReturnValue([
        {
          name: 'read_file',
          description: 'Le um arquivo local.',
          parameters: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
              },
            },
            required: ['path'],
          },
        },
      ]),
      getTool: jest.fn().mockReturnValue({
        execute: jest.fn().mockResolvedValue('conteudo integrado'),
      }),
    });
    const toolExecutor = new ToolExecutor(toolRegistry, asPartial({ log: jest.fn() }), telemetryRuntime);
    const composition = new RuntimeCompositionService({
      toolRegistry,
      toolExecutor,
      telemetryRuntime,
      llmRuntime: asPartial({
        getPreferredProviderName: jest.fn().mockReturnValue('AIGateway'),
        chat: jest
          .fn()
          .mockResolvedValueOnce({
            content: null,
            toolCalls: [
              {
                id: 'tool-1',
                name: 'read_file',
                arguments: { path: 'README.md' },
              },
            ],
            finishReason: 'tool_calls',
          })
          .mockResolvedValueOnce({
            content: 'Tudo analisado.',
            toolCalls: [],
            finishReason: 'stop',
          })
          .mockResolvedValueOnce({
            content: 'APPROVED',
            toolCalls: [],
            finishReason: 'stop',
          }),
      }),
    });

    const graphRuntime = composition.getGraphRuntime();
    const result = await graphRuntime.runAutonomousTask('analisar o README');
    const graphStartedEvent = telemetryRuntime.record.mock.calls.find(
      ([event]: [Record<string, unknown>]) => event.eventType === 'graph.started',
    )?.[0];
    const toolStartedEvent = telemetryRuntime.record.mock.calls.find(
      ([event]: [Record<string, unknown>]) => event.eventType === 'tool.started',
    )?.[0];

    expect(result.ok).toBe(true);
    expect(result.traceId).toBeTruthy();
    expect(graphStartedEvent.traceId).toBe(result.traceId);
    expect(toolStartedEvent.traceId).toBe(result.traceId);
    expect(composition.getGraphRuntime()).toBe(graphRuntime);
    expect(composition.getTelemetryRuntime()).toBe(telemetryRuntime);
    expect(composition.getToolRuntime().isAvailable()).toBe(true);
    expect(composition.getSandboxRuntime()).toBe(composition.getSandboxRuntime());
  });
});
