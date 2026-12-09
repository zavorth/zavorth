import { describe, expect, it } from 'vitest';
import { ZavorthPluginKernel } from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { bootDeclarativePluginKernel } from '../../../src/domain/ecosystem/plugins/DeclarativePluginCatalog.js';
import { registerCoreCliDomainCommandPlugins } from '../../../src/domain/ecosystem/plugins/CliDomainCommandPlugins.js';
import { handleBackendKernelHttpRequest } from '../../../src/domain/ecosystem/plugins/BackendKernelHttpHandler.js';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.ts';

describe('Onda 8: /api/plugins/kernel/health HTTP Endpoint', () => {
  it('returns PluginArchitectureHealthReport via GET /api/plugins/kernel/health', () => {
    const kernel = new ZavorthPluginKernel();
    const registry = new UniversalCommandRegistry();

    const boot = bootDeclarativePluginKernel({ kernel, watch: false });
    const disposeCli = registerCoreCliDomainCommandPlugins(kernel, registry);

    const res = handleBackendKernelHttpRequest('GET', '/api/plugins/kernel/health', undefined, kernel);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const report = res.body as {
      coreSubsystemsActive: number;
      migratedCommandPluginsActive: number;
      failedPlugins: number;
    };
    expect(report.coreSubsystemsActive).toBe(8);
    expect(report.migratedCommandPluginsActive).toBe(22);
    expect(report.failedPlugins).toBe(0);

    disposeCli();
    boot.dispose();
  });
});
