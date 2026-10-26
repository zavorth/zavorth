import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { BaseTool } from '../../../../src/domain/ecosystem/tools/BaseTool.js';

class MockLifecycleTool extends BaseTool {
  readonly name: string;
  readonly description = 'Mock tool for lifecycle tests';
  readonly parameters = { type: 'object' as const, properties: {} };
  public disposed = false;

  constructor(name: string) {
    super();
    this.name = name;
  }

  async execute(): Promise<string> {
    return 'executed';
  }

  override dispose(): void {
    this.disposed = true;
  }
}

describe('ToolRegistryLifecycle', () => {
  let registry: ToolRegistry;

  beforeEach(() => {
    registry = new ToolRegistry();
  });

  it('registers and retrieves tools correctly', () => {
    const tool = new MockLifecycleTool('test_tool');
    registry.register(tool);
    expect(registry.getTool('test_tool')).toBe(tool);
    expect(registry.size).toBe(1);
  });

  it('unregisters tool and executes its dispose method automatically', async () => {
    const tool = new MockLifecycleTool('test_tool');
    registry.register(tool);
    expect(tool.disposed).toBe(false);

    const unregistered = await registry.unregister('test_tool');
    expect(unregistered).toBe(true);
    expect(registry.getTool('test_tool')).toBeUndefined();
    expect(tool.disposed).toBe(true);
    expect(registry.size).toBe(0);
  });

  it('executes custom explicit disposer function on unregister', async () => {
    const tool = new MockLifecycleTool('custom_disposer_tool');
    let customDisposed = false;

    registry.register(tool, undefined, () => {
      customDisposed = true;
    });

    await registry.unregister('custom_disposer_tool');
    expect(customDisposed).toBe(true);
  });

  it('executes disposers for all tools when clear is called', async () => {
    const t1 = new MockLifecycleTool('t1');
    const t2 = new MockLifecycleTool('t2');

    registry.register(t1);
    registry.register(t2);

    expect(registry.size).toBe(2);
    await registry.clear();

    expect(registry.size).toBe(0);
    expect(t1.disposed).toBe(true);
    expect(t2.disposed).toBe(true);
  });

  it('handles errors inside disposers gracefully without throwing', async () => {
    const tool = new MockLifecycleTool('failing_disposer');
    registry.register(tool, undefined, () => {
      throw new Error('Teardown crash');
    });

    const unregistered = await registry.unregister('failing_disposer');
    expect(unregistered).toBe(true);
    expect(registry.size).toBe(0);
  });

  it('returns false when unregistering nonexistent tool', async () => {
    const unregistered = await registry.unregister('nonexistent');
    expect(unregistered).toBe(false);
  });
});
