import { describe, expect, it, vi } from 'vitest';
import { BaseTool } from '../../../../src/domain/ecosystem/tools/BaseTool.js';
import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { LoadCapabilityToolsTool } from '../../../../src/domain/ecosystem/tools/LoadCapabilityToolsTool.js';
import type { ToolDefinition } from '../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

class DummyTool extends BaseTool {
  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      input: { type: 'string', description: 'Input value' },
    },
    required: ['input'],
  };

  constructor(
    public readonly name: string,
    public readonly description: string,
  ) {
    super();
  }

  public async execute(): Promise<string> {
    return 'ok';
  }
}

describe('ToolRegistry deferred loading and LoadCapabilityToolsTool', () => {
  it('compacts large MCP/plugin/skill groups and expands them on demand', async () => {
    const registry = new ToolRegistry();
    for (let i = 1; i <= 10; i++) {
      registry.register(new DummyTool(`mcp__github__action_${i}`, `GitHub action ${i}`));
    }
    registry.register(new DummyTool('read_file', 'Read a file'));

    const activated: string[] = [];
    const loader = new LoadCapabilityToolsTool(registry, (names) => activated.push(...names));
    registry.register(loader);

    const compactDefs = registry.getDeferredCompactToolDefinitions({ deferGroupAbove: 8 });
    const coreDef = compactDefs.find((d) => d.name === 'read_file');
    const mcpDef = compactDefs.find((d) => d.name === 'mcp__github__action_1');

    expect(Object.keys(coreDef?.parameters?.properties ?? {})).toContain('input');
    expect(Object.keys(mcpDef?.parameters?.properties ?? {})).toHaveLength(0);
    expect(mcpDef?.metadata?.__zavorthLazyCompact).toBe(true);

    const raw = await loader.execute({ names: ['mcp__github__action_1'] });
    const parsed = JSON.parse(raw);
    expect(parsed.ok).toBe(true);
    expect(parsed.count).toBe(1);
    expect(activated).toEqual(['mcp__github__action_1']);

    const expandedDefs = registry.getDeferredCompactToolDefinitions({
      deferGroupAbove: 8,
      activatedToolNames: new Set(activated),
    });
    const expandedMcp = expandedDefs.find((d) => d.name === 'mcp__github__action_1');
    expect(Object.keys(expandedMcp?.parameters?.properties ?? {})).toContain('input');
  });
});
