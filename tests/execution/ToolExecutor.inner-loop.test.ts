import { GovernanceMetricsLedger } from '../../src/domain/observability/governanceMetrics';
import { ToolExecutor } from '../../src/domain/execution/infrastructure/executors/ToolExecutor';
import { resolveDefaultAgentToolSecurityDefinition } from '../../src/domain/security/AgentToolSecurityCatalog';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function buildExecutor(tool: { execute: jest.Mock }): ToolExecutor {
  const registry = asPartial({
    getTool: jest.fn().mockReturnValue(tool),
    getAllToolSecurityDefinitions: jest.fn().mockReturnValue([
      resolveDefaultAgentToolSecurityDefinition('create_file'),
    ]),
  });
  return new ToolExecutor(registry, asPartial({ log: jest.fn() }));
}

describe('ToolExecutor inner loop gate', () => {
  it('rejects syntactically broken code before security review and execution', async () => {
    const tool = { execute: jest.fn().mockResolvedValue('ok') };
    const executor = buildExecutor(tool);

    await expect(executor.executeTool('create_file', {
      filepath: 'output/broken.ts',
      content: 'const x = ;\n',
    })).rejects.toThrow('inner loop gate');

    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('rejects invalid JSON before execution', async () => {
    const tool = { execute: jest.fn().mockResolvedValue('ok') };
    const executor = buildExecutor(tool);

    await expect(executor.executeTool('workspace.write', {
      filepath: 'output/config.json',
      content: '{"key": }',
    })).rejects.toThrow('inner-loop/syntax-reject');

    expect(tool.execute).not.toHaveBeenCalled();
  });

  it('records gate and kernel outcomes into an isolated ledger', async () => {
    const metrics = new GovernanceMetricsLedger();
    const registry = asPartial({
      getTool: jest.fn().mockReturnValue({ execute: jest.fn().mockResolvedValue('ok') }),
      getAllToolSecurityDefinitions: jest.fn().mockReturnValue([
        resolveDefaultAgentToolSecurityDefinition('create_file'),
      ]),
    });
    const executor = new ToolExecutor(registry, asPartial({ log: jest.fn() }), null, { metrics });

    await expect(executor.executeTool('create_file', {
      filepath: 'output/broken.ts',
      content: 'const x = ;\n',
    })).rejects.toThrow('inner loop gate');

    const snapshot = metrics.snapshot();
    expect(snapshot.policy.fastReject).toBe(1);
    expect(snapshot.policy.total).toBe(0);
  });
});
