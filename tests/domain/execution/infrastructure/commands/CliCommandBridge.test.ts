import { UniversalCommandRegistry } from '../../../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.js';
import { registerCliCommandsInUniversalRegistry } from '../../../../../src/domain/execution/infrastructure/commands/CliCommandBridge.js';

/**
 * Locks the global command surface: every CLI product command must be
 * reachable through the UniversalCommandRegistry (slash commands, agent
 * chat, desktop, CLI fast path), while aliases already owned by wave or
 * agent commands keep their original owner.
 */
describe('CliCommandBridge (universal command surface)', () => {
  it('registers the full CLI command surface into a fresh registry', async () => {
    const registry = new UniversalCommandRegistry();
    const registered = await registerCliCommandsInUniversalRegistry(registry);
    expect(registered).toBeGreaterThanOrEqual(60);
    expect(registry.hasAlias('connect')).toBe(true);
    expect(registry.hasAlias('channels')).toBe(true);
    expect(registry.hasAlias('providers')).toBe(true);
    expect(registry.hasAlias('setup')).toBe(true);
  });

  it('namespaces ids and toolNames so nothing can collide with wave commands', async () => {
    const registry = new UniversalCommandRegistry();
    await registerCliCommandsInUniversalRegistry(registry);
    expect(registry.getById('cli.connect')).toBeDefined();
    expect(registry.getByToolName('cli_connect')).toBeDefined();
  });

  it('keeps the existing owner when an alias is already claimed', async () => {
    const registry = new UniversalCommandRegistry();
    registry.register({
      id: 'memory.consolidate',
      name: 'Memory Consolidator',
      description: 'Existing owner of the learn alias.',
      toolName: 'memory_consolidate',
      slashAliases: ['learn'],
      group: 'memory',
      riskLevel: 'safe_mutation',
      requiresApproval: false,
      execute: async () => ({ success: true, message: 'consolidated' }),
    });
    await registerCliCommandsInUniversalRegistry(registry);
    const owner = registry.getByAlias('learn');
    expect(owner?.id).toBe('memory.consolidate');
  });

  it('never registers flag-like aliases such as --help', async () => {
    const registry = new UniversalCommandRegistry();
    await registerCliCommandsInUniversalRegistry(registry);
    expect(registry.getByAlias('--help')).toBeUndefined();
    expect(registry.getByAlias('-h')).toBeUndefined();
    // The primary alias itself stays reachable.
    expect(registry.hasAlias('help')).toBe(true);
    expect(registry.hasAlias('version')).toBe(true);
  });

  it('executes a bridged command end to end through the CLI dispatch', async () => {
    const registry = new UniversalCommandRegistry();
    await registerCliCommandsInUniversalRegistry(registry);
    const result = await registry.executeByAlias('commands', {});
    expect(result.success).toBe(true);
    expect(String(result.formattedOutput)).toMatch(/connect/u);
  });
});
