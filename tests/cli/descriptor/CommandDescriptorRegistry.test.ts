import { describe, it, expect } from '@jest/globals';
import { LazyCommandRegistry } from '../../../src/cli/registry/LazyCommandRegistry.js';

describe('LazyCommandRegistry & CommandDescriptors', () => {
  it('registers and lists all system command descriptors without drops', () => {
    const registry = new LazyCommandRegistry();
    const descriptors = registry.listDescriptors();

    expect(descriptors.length).toBeGreaterThanOrEqual(45);

    const ids = new Set(descriptors.map((d) => d.id));
    // Core namespaces
    expect(ids.has('help')).toBe(true);
    expect(ids.has('version')).toBe(true);
    expect(ids.has('commands')).toBe(true);
    expect(ids.has('status')).toBe(true);
    expect(ids.has('health')).toBe(true);
    expect(ids.has('doctor')).toBe(true);

    // Channel & chat namespaces
    expect(ids.has('chat')).toBe(true);
    expect(ids.has('attach')).toBe(true);
    expect(ids.has('channels')).toBe(true);

    // Extensibility namespaces
    expect(ids.has('plugins')).toBe(true);
    expect(ids.has('skills')).toBe(true);
    expect(ids.has('setup')).toBe(true);

    // Live operational namespaces
    expect(ids.has('actions')).toBe(true);
    expect(ids.has('goals')).toBe(true);
    expect(ids.has('swarm')).toBe(true);
    expect(ids.has('memory')).toBe(true);
    expect(ids.has('satellite')).toBe(true);
    expect(ids.has('tasks')).toBe(true);
    expect(ids.has('workflows')).toBe(true);
  });

  it('exports clean machine-readable schema via exportSchema()', () => {
    const registry = new LazyCommandRegistry();
    const schema = registry.exportSchema();

    expect(Array.isArray(schema)).toBe(true);
    expect(schema.length).toBeGreaterThanOrEqual(45);

    for (const item of schema) {
      expect(typeof item.id).toBe('string');
      expect(item.id.length).toBeGreaterThan(0);
      expect(Array.isArray(item.aliases)).toBe(true);
      expect(typeof item.summary).toBe('string');
      expect(item.summary.length).toBeGreaterThan(0);
      expect(typeof item.category).toBe('string');
      expect(typeof item.jsonCapable).toBe('boolean');
      expect(Array.isArray(item.flags)).toBe(true);
      for (const flag of item.flags) {
        expect(typeof flag.name).toBe('string');
        expect(typeof flag.description).toBe('string');
      }
    }
  });

  it('resolves commands by primary id and aliases', () => {
    const registry = new LazyCommandRegistry();

    const chatDesc = registry.resolve('chat');
    expect(chatDesc).not.toBeNull();
    expect(chatDesc?.id).toBe('chat');

    const pluginsDesc = registry.resolve('plugin');
    expect(pluginsDesc).not.toBeNull();
    expect(pluginsDesc?.id).toBe('plugins');

    const skillsDesc = registry.resolve('skill');
    expect(skillsDesc).not.toBeNull();
    expect(skillsDesc?.id).toBe('skills');

    const unknownDesc = registry.resolve('non-existent-namespace-xyz');
    expect(unknownDesc).toBeNull();
  });

  it('lazy-loads command handlers on demand without pre-importing entire tree', async () => {
    const registry = new LazyCommandRegistry();
    const commandsDesc = registry.resolve('commands');
    expect(commandsDesc).not.toBeNull();

    const handler = await commandsDesc!.load();
    expect(typeof handler).toBe('function');

    let outputText = '';
    const mockWriter = {
      line: (text: string) => { outputText += text; },
      error: () => {},
    };

    const result = await handler({
      rawInput: 'commands --json',
      commandName: 'commands',
      args: [],
      flags: {
        command: 'commands',
        repl: false,
        json: true,
        live: false,
        userId: 'test',
        platform: 'telegram',
        chatId: 'test',
        sessionId: 'test',
        workspaceHint: null,
        commandText: null,
        headless: false,
        approvalMode: null,
      },
      writer: mockWriter,
      resolveRuntime: async () => ({} as never),
    });

    expect(result.ok).toBe(true);
    expect(result.handled).toBe(true);
    const parsed = JSON.parse(outputText);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThanOrEqual(45);
  });
});
