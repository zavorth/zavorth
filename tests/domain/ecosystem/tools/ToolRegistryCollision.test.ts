import { BaseTool } from '../../../../src/domain/ecosystem/tools/BaseTool.js';
import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';

class DummyTool extends BaseTool {
  readonly name = 'test.toolx';
  readonly description = 'Dummy.';
  readonly parameters = { type: 'object' as const, properties: {} };
  async execute() {
    return 'ok';
  }
}

class AnotherDummyTool extends BaseTool {
  readonly name = 'test.toolx';
  readonly description = 'Secondary dummy tool.';
  readonly parameters = { type: 'object' as const, properties: {} };
  async execute() {
    return 'ok-2';
  }
}

describe('ToolRegistry strict collision (F26.4)', () => {
  it('rejects overwrites when strictCollision is on', () => {
    const registry = new ToolRegistry();
    const first = new DummyTool();
    const second = new AnotherDummyTool();
    registry.register(first);
    const outcome = registry.register(second, undefined, undefined, true);

    expect(outcome).toMatchObject({ ok: false, status: 'collision', toolName: 'test.toolx' });
    expect(registry.getTool('test.toolx')).toBe(first);
  });

  it('still allows silent overwrite when strictCollision is off (backward compatible)', () => {
    const registry = new ToolRegistry();
    const first = new DummyTool();
    const second = new AnotherDummyTool();
    registry.register(first);
    registry.register(second);
    expect(registry.getTool('test.toolx')).toBe(second);
  });

  it('returns the correct tool version and keeps chats stable (no surprises)', () => {
    const registry = new ToolRegistry();
    registry.register(new DummyTool());
    registry.register(new AnotherDummyTool(), undefined, undefined, true);
    expect(registry.getTool('test.toolx')?.description).toBe('Dummy.');
  });
});
