import { BaseTool } from '../../../../src/domain/ecosystem/tools/BaseTool.js';
import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';

class StubTool extends BaseTool {
  readonly name: string;
  readonly description = 'Stub tool for replacement race tests.';
  readonly parameters = { type: 'object' as const, properties: {} };

  constructor(name: string) {
    super();
    this.name = name;
  }

  async execute(): Promise<string> {
    return this.name;
  }
}

class GatedDisposalTool extends BaseTool {
  public disposeStarted = false;
  public disposeCompleted = false;
  readonly name: string;
  readonly description = 'Tool whose async dispose lifecycle is observable.';
  readonly parameters = { type: 'object' as const, properties: {} };

  constructor(
    name: string,
    private readonly onDispose: () => Promise<void> = async () => undefined,
  ) {
    super();
    this.name = name;
  }

  async execute(): Promise<string> {
    return this.name;
  }

  override async dispose(): Promise<void> {
    this.disposeStarted = true;
    await this.onDispose();
    this.disposeCompleted = true;
  }
}

class SyncDisposalTool extends BaseTool {
  public disposed = false;
  readonly name: string;
  readonly description = 'Tool with synchronous dispose.';
  readonly parameters = { type: 'object' as const, properties: {} };

  constructor(name: string) {
    super();
    this.name = name;
  }

  async execute(): Promise<string> {
    return this.name;
  }

  override dispose(): void {
    this.disposed = true;
  }
}

function createDisposalGate(): { release: () => void; waitForRelease: () => Promise<void> } {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, waitForRelease: () => gate };
}

async function settleAsyncSwaps(ticks = 25): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
  }
}

describe('ToolRegistry replacement race safety', () => {
  it('hides the name and stops dispatching to the outgoing instance while its async dispose is pending', async () => {
    const registry = new ToolRegistry();
    const gate = createDisposalGate();
    const outgoing = new GatedDisposalTool('race_tool', gate.waitForRelease);
    const successor = new StubTool('race_tool');

    registry.register(outgoing);
    registry.register(successor);

    expect(outgoing.disposeStarted).toBe(true);
    expect(outgoing.disposeCompleted).toBe(false);
    expect(registry.getTool('race_tool')).toBeUndefined();

    gate.release();
    await settleAsyncSwaps();

    expect(outgoing.disposeCompleted).toBe(true);
    expect(registry.getTool('race_tool')).toBe(successor);
    expect(registry.size).toBe(1);
  });

  it('never leaves A or B alive across a rapid A→B→C replacement chain', async () => {
    const registry = new ToolRegistry();
    const disposalOrder: string[] = [];
    const makeTool = (tag: string): GatedDisposalTool => new GatedDisposalTool('chain_tool', async () => {
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
      disposalOrder.push(`disposed:${tag}`);
    });
    const first = makeTool('A');
    const second = makeTool('B');
    const third = makeTool('C');

    registry.register(first);
    registry.register(second);
    registry.register(third);

    expect(registry.getTool('chain_tool')).toBeUndefined();

    await settleAsyncSwaps();

    expect(registry.getTool('chain_tool')).toBe(third);
    expect(first.disposeCompleted).toBe(true);
    expect(second.disposeCompleted).toBe(true);
    expect(disposalOrder).toEqual(['disposed:A', 'disposed:B']);
  });

  it('completes a replacement synchronously when the outgoing teardown is synchronous', () => {
    const registry = new ToolRegistry();
    const outgoing = new SyncDisposalTool('sync_tool');
    const successor = new StubTool('sync_tool');

    registry.register(outgoing);
    registry.register(successor);

    expect(outgoing.disposed).toBe(true);
    expect(registry.getTool('sync_tool')).toBe(successor);
  });

  it('exposes the successor even when the predecessor teardown rejects', async () => {
    const registry = new ToolRegistry();
    const failing = new GatedDisposalTool('failing_tool', async () => {
      throw new Error('teardown crashed');
    });
    const successor = new StubTool('failing_tool');

    registry.register(failing);
    registry.register(successor);

    expect(registry.getTool('failing_tool')).toBeUndefined();

    await settleAsyncSwaps();

    expect(failing.disposeStarted).toBe(true);
    expect(registry.getTool('failing_tool')).toBe(successor);
  });

  it('drains in-flight replacements on clear so no tool is resurrected afterwards', async () => {
    const registry = new ToolRegistry();
    const gate = createDisposalGate();
    const outgoing = new GatedDisposalTool('cleared_tool', gate.waitForRelease);
    const successor = new StubTool('cleared_tool');

    registry.register(outgoing);
    registry.register(successor);

    const cleared = registry.clear();
    gate.release();
    await cleared;

    expect(registry.size).toBe(0);
    expect(registry.getTool('cleared_tool')).toBeUndefined();
    expect(outgoing.disposeCompleted).toBe(true);
  });

  it('waits for an in-flight replacement on unregister and removes the successor it commits', async () => {
    const registry = new ToolRegistry();
    const gate = createDisposalGate();
    const outgoing = new GatedDisposalTool('unregister_tool', gate.waitForRelease);
    const successor = new StubTool('unregister_tool');

    registry.register(outgoing);
    registry.register(successor);

    const unregistered = registry.unregister('unregister_tool');
    gate.release();
    expect(await unregistered).toBe(true);

    expect(registry.getTool('unregister_tool')).toBeUndefined();
    expect(outgoing.disposeCompleted).toBe(true);
  });

  it('reports a strict collision while a replacement is still draining', async () => {
    const registry = new ToolRegistry();
    const gate = createDisposalGate();
    const outgoing = new GatedDisposalTool('strict_tool', gate.waitForRelease);
    const successor = new StubTool('strict_tool');

    registry.register(outgoing);
    registry.register(successor);

    const outcome = registry.register(new StubTool('strict_tool'), undefined, undefined, true);
    expect(outcome).toMatchObject({ ok: false, status: 'collision', toolName: 'strict_tool' });

    gate.release();
    await settleAsyncSwaps();
    expect(registry.getTool('strict_tool')).toBe(successor);
  });
});
