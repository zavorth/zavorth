import { afterEach, describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { bootDeclarativePluginKernel } from '../../../src/domain/ecosystem/plugins/DeclarativePluginCatalog.js';
import {
  bindCoreCliCommandHandlers,
  registerCoreCliDomainCommandPlugins,
  resetBoundCoreCliCommandHandlersForTests,
} from '../../../src/domain/ecosystem/plugins/CliDomainCommandPlugins.js';
import { getPluginArchitectureHealthReport } from '../../../src/domain/ecosystem/plugins/BackendPluginGovernanceBridge.js';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.ts';

afterEach(() => {
  resetBoundCoreCliCommandHandlersForTests();
});

describe('Onda 7: Live CLI Handler Binding & Plugin Architecture Health Report', () => {
  it('routes migrated CLI command plugins to live bound handlers without circular coupling', async () => {
    const kernel = new ZavorthPluginKernel();
    const registry = new UniversalCommandRegistry();

    const dispose = registerCoreCliDomainCommandPlugins(kernel, registry);
    bindCoreCliCommandHandlers({
      listModels: (filter) => `live-models:${filter ?? 'all'}`,
      inspectPlugins: () => 'live-plugins-snapshot',
    });

    const modelsRes = await registry.executeByAlias('models', { args: 'opus' }, { isCliDirect: true });
    expect(modelsRes.success).toBe(true);
    expect(modelsRes.formattedOutput).toBe('live-models:opus');

    const pluginsRes = await registry.executeByAlias('plugins', {}, { isCliDirect: true });
    expect(pluginsRes.success).toBe(true);
    expect(pluginsRes.formattedOutput).toBe('live-plugins-snapshot');

    dispose();
  });

  it('produces an accurate PluginArchitectureHealthReport across core, command, and disk plugins', () => {
    const kernel = new ZavorthPluginKernel();
    const registry = new UniversalCommandRegistry();

    const boot = bootDeclarativePluginKernel({ kernel, watch: false });
    const disposeCli = registerCoreCliDomainCommandPlugins(kernel, registry);

    const report1 = getPluginArchitectureHealthReport(kernel);
    expect(report1.ok).toBe(true);
    expect(report1.coreSubsystemsActive).toBe(8);
    expect(report1.migratedCommandPluginsActive).toBe(22);
    expect(report1.failedPlugins).toBe(0);
    expect(report1.totalServices).toBeGreaterThan(10);

    kernel.disable('zavorth.core.mcp');
    const report2 = getPluginArchitectureHealthReport(kernel);
    expect(report2.coreSubsystemsActive).toBe(7);
    expect(report2.disabledPlugins).toBeGreaterThanOrEqual(1);

    disposeCli();
    boot.dispose();
  });
});
