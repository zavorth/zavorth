import { describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { registerBuiltinSlashCommandPluginsOnKernel } from '../../../src/domain/ecosystem/plugins/SlashCommandKernelPlugins.js';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.ts';
import type { UniversalCommandDescriptor } from '../../../src/contracts/commands/UniversalCommandContract.js';

function makeTestCommand(id: string, alias: string, group: UniversalCommandDescriptor['group']): UniversalCommandDescriptor {
  return {
    id,
    name: id,
    toolName: id.replace(/\./g, '_'),
    description: `Test command ${id}`,
    slashAliases: [alias],
    group,
    riskLevel: 'read_only',
    requiresApproval: false,
    execute: async () => ({ success: true, message: `executed:${id}`, formattedOutput: `executed:${id}` }),
  };
}

describe('Frente 3: Slash Command Groups as Reversible Kernel Plugins', () => {
  it('registers command groups on ZavorthPluginKernel and unregisters aliases on disable/enable', () => {
    const kernel = new ZavorthPluginKernel();
    const registry = new UniversalCommandRegistry();

    const dispose = registerBuiltinSlashCommandPluginsOnKernel(kernel, registry, [
      makeTestCommand('cmd.session.clear', 'clear-test', 'general'),
      makeTestCommand('cmd.system.status', 'status-test', 'workspace'),
    ]);

    expect(registry.hasAlias('clear-test')).toBe(true);
    expect(registry.hasAlias('status-test')).toBe(true);
    expect(kernel.getService<readonly string[]>('commands.group.general')).toEqual(['cmd.session.clear']);

    kernel.disable('zavorth.commands.general');
    expect(registry.hasAlias('clear-test')).toBe(false);
    expect(registry.hasAlias('status-test')).toBe(true);
    expect(kernel.getService('commands.group.general')).toBeUndefined();

    kernel.enable('zavorth.commands.general');
    expect(registry.hasAlias('clear-test')).toBe(true);

    dispose();
    expect(registry.hasAlias('clear-test')).toBe(false);
    expect(registry.hasAlias('status-test')).toBe(false);
  });
});
