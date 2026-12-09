import { describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  registerCoreSubsystemPluginsOnKernel,
} from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import { registerCoreCliDomainCommandPlugins } from '../../../src/domain/ecosystem/plugins/CliDomainCommandPlugins.js';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.ts';

describe('Onda 5: Expanded CLI Command Plugins & Tools/MCP Kernel Subsystems', () => {
  it('registers tools and mcp as reversible core subsystems in ZavorthPluginKernel', () => {
    const kernel = new ZavorthPluginKernel();
    const fakeToolRuntime = { kind: 'tool-runtime-live' };
    const fakeMcpRuntime = { kind: 'mcp-runtime-live' };

    const dispose = registerCoreSubsystemPluginsOnKernel(kernel, {
      toolRuntime: fakeToolRuntime,
      mcpRuntime: fakeMcpRuntime,
    });

    expect(kernel.getPluginState(CORE_SUBSYSTEM_PLUGIN_IDS.tools)).toBe('active');
    expect(kernel.getPluginState(CORE_SUBSYSTEM_PLUGIN_IDS.mcp)).toBe('active');
    expect(kernel.getService('tools.runtime')).toBe(fakeToolRuntime);
    expect(kernel.getService('mcp.runtime')).toBe(fakeMcpRuntime);

    kernel.disable(CORE_SUBSYSTEM_PLUGIN_IDS.mcp);
    expect(kernel.getService('mcp.runtime')).toBeUndefined();
    expect(kernel.getService('tools.runtime')).toBe(fakeToolRuntime);

    dispose();
  });

  it('registers session, memory, skills, tools, doctor, compact, and config CLI command plugins', async () => {
    const kernel = new ZavorthPluginKernel();
    const registry = new UniversalCommandRegistry();

    const dispose = registerCoreCliDomainCommandPlugins(kernel, registry, {
      listSessions: () => 'session:ok',
      inspectMemory: () => 'memory:ok',
      listSkills: () => 'skills:ok',
      listTools: () => 'tools:ok',
      runDoctor: () => 'doctor:ok',
      runCompact: () => 'compact:ok',
      inspectConfig: () => 'config:ok',
    });

    for (const alias of ['session', 'memory', 'skills', 'tools', 'doctor', 'compact', 'config']) {
      expect(registry.hasAlias(alias)).toBe(true);
      const res = await registry.executeByAlias(alias, {}, { isCliDirect: true });
      expect(res.success).toBe(true);
      expect(res.formattedOutput).toBe(`${alias}:ok`);
    }

    kernel.disable('zavorth.commands.migrated.plugin.doctor');
    expect(registry.hasAlias('doctor')).toBe(false);
    expect(registry.hasAlias('compact')).toBe(true);

    dispose();
  });
});
