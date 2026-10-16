import {
  derivePluginCapabilityDeclarativeMetadata,
  PluginCapabilityTool,
} from '../../../../src/domain/ecosystem/tools/PluginCapabilityTool.js';
import { isToolDeclarativeMetadata } from '../../../../src/domain/ecosystem/tools/ToolDeclarativeMetadata.js';
import { parseSerializedToolFailure } from '../../../../src/domain/ecosystem/tools/ToolExecutionFailure.js';

describe('PluginCapabilityTool declarative metadata derivation', () => {
  it('classifies read-only capabilities by capability verbs, not tool names', () => {
    const declared = derivePluginCapabilityDeclarativeMetadata('plugin.github.list_prs');
    expect(declared.category).toBe('plugin-github');
    expect(declared.requiredTrustLevel).toBe('read_only');
    expect(declared.exposure).toBe('on-demand');
    expect(declared.tags).toContain('plugin');
    expect(declared.tags).toContain('github');
    expect(isToolDeclarativeMetadata(declared)).toBe(true);
  });

  it('requires workspace trust for write-like capability verbs', () => {
    expect(derivePluginCapabilityDeclarativeMetadata('plugin.tasks.add').requiredTrustLevel).toBe('workspace_write');
    expect(derivePluginCapabilityDeclarativeMetadata('plugin.memory.write').requiredTrustLevel).toBe('workspace_write');
    expect(derivePluginCapabilityDeclarativeMetadata('plugin.ci_status').requiredTrustLevel).toBe('read_only');
  });

  it('requires system trust for system-level capability verbs', () => {
    expect(derivePluginCapabilityDeclarativeMetadata('plugin.forge.apply').requiredTrustLevel).toBe('system_admin');
    expect(derivePluginCapabilityDeclarativeMetadata('plugin.ops.shell').requiredTrustLevel).toBe('system_admin');
  });

  it('falls back to the first segment for non plugin-prefixed names', () => {
    const declared = derivePluginCapabilityDeclarativeMetadata('search_query');
    expect(declared.category).toBe('plugin-search');
    expect(declared.tags).toContain('query');
    expect(isToolDeclarativeMetadata(declared)).toBe(true);
  });

  it('honors an explicit trust override over verb derivation', () => {
    expect(derivePluginCapabilityDeclarativeMetadata('plugin.tasks.add', 'system_admin').requiredTrustLevel)
      .toBe('system_admin');
  });

  it('wires the declaration into the tool metadata channel', () => {
    const tool = new PluginCapabilityTool({
      name: 'plugin.github.list_prs',
      description: 'List pull requests.',
      execute: async () => 'ok',
    });
    const declared = tool.getDeclarativeMetadata();
    expect(declared).not.toBeNull();
    expect(declared?.exposure).toBe('on-demand');
    expect(declared?.requiredTrustLevel).toBe('read_only');
  });
});

describe('PluginCapabilityTool execution failure contract', () => {
  it('returns a structured failure payload when the capability emits no output', async () => {
    const tool = new PluginCapabilityTool({
      name: 'plugin.docs.lookup',
      description: 'Lookup docs.',
      execute: async () => undefined,
    });
    const failure = parseSerializedToolFailure(await tool.execute({}));
    expect(failure).not.toBeNull();
    expect(failure?.success).toBe(false);
    expect(failure?.recoverable).toBe(true);
  });

  it('returns a structured failure payload for null results', async () => {
    const tool = new PluginCapabilityTool({
      name: 'plugin.docs.lookup',
      description: 'Lookup docs.',
      execute: async () => null,
    });
    const failure = parseSerializedToolFailure(await tool.execute({}));
    expect(failure?.success).toBe(false);
  });

  it('returns a PARSE_ERROR payload for non-serializable results', async () => {
    const tool = new PluginCapabilityTool({
      name: 'plugin.docs.lookup',
      description: 'Lookup docs.',
      execute: async () => {
        const circular: Record<string, unknown> = {};
        circular.self = circular;
        return circular;
      },
    });
    const failure = parseSerializedToolFailure(await tool.execute({}));
    expect(failure?.code).toBe('PARSE_ERROR');
  });

  it('passes through string results and serializes object results', async () => {
    const stringTool = new PluginCapabilityTool({
      name: 'plugin.a.b',
      description: 'x',
      execute: async () => 'plain output',
    });
    expect(await stringTool.execute({})).toBe('plain output');

    const objectTool = new PluginCapabilityTool({
      name: 'plugin.a.b',
      description: 'x',
      execute: async () => ({ items: [1, 2] }),
    });
    expect(JSON.parse(await objectTool.execute({}))).toEqual({ items: [1, 2] });
  });
});
