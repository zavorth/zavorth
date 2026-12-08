import { afterEach, describe, expect, it } from 'vitest';
import {
  ZavorthPluginKernel,
  getSharedZavorthPluginKernel,
} from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  registerCoreSubsystemPluginsOnKernel,
} from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import { KernelSubsystemDisabledError } from '../../../src/domain/ecosystem/plugins/KernelServiceResolver.js';
import { registerCoreCliDomainCommandPlugins } from '../../../src/domain/ecosystem/plugins/CliDomainCommandPlugins.js';
import { UniversalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.ts';
import { RuntimeCompositionRoot } from '../../../src/domain/execution/infrastructure/agent/RuntimeCompositionRoot.ts';

afterEach(() => {
  getSharedZavorthPluginKernel().reset();
  RuntimeCompositionRoot.resetForTests();
});

describe('Onda 2: RuntimeCompositionRoot Kernel IoC & Migrated CLI Command Plugins', () => {
  it('registers core CLI domain command plugins (models, plugins, output-style) and supports toggle/exec', async () => {
    const kernel = new ZavorthPluginKernel();
    const registry = new UniversalCommandRegistry();

    const dispose = registerCoreCliDomainCommandPlugins(kernel, registry, {
      listModels: (filter) => `models:${filter ?? 'all'}`,
      inspectPlugins: () => 'plugins:ok',
      getOutputStyle: (style) => `style:${style ?? 'default'}`,
    });

    expect(registry.hasAlias('models')).toBe(true);
    expect(registry.hasAlias('model')).toBe(true);
    expect(registry.hasAlias('plugins')).toBe(true);
    expect(registry.hasAlias('output-style')).toBe(true);

    const modelsExec = await registry.executeByAlias(
      'models',
      { args: 'gemini' },
      { isCliDirect: true },
    );
    expect(modelsExec.success).toBe(true);
    expect(modelsExec.formattedOutput).toBe('models:gemini');

    kernel.disable('zavorth.commands.migrated.plugin.models');
    expect(registry.hasAlias('models')).toBe(false);
    expect(registry.hasAlias('plugins')).toBe(true);

    kernel.enable('zavorth.commands.migrated.plugin.models');
    expect(registry.hasAlias('models')).toBe(true);

    dispose();
    expect(registry.hasAlias('models')).toBe(false);
    expect(registry.hasAlias('plugins')).toBe(false);
  });

  it('routes RuntimeCompositionRoot.getLlmRuntimeService through ZavorthPluginKernel with hot-swap and fail-closed', () => {
    const sharedKernel = getSharedZavorthPluginKernel();
    const root = RuntimeCompositionRoot.getInstance('cli');
    const kernelLlm = { id: 'kernel-swapped-llm' } as never;

    const dispose = registerCoreSubsystemPluginsOnKernel(sharedKernel, {
      llmRuntime: kernelLlm,
    });

    expect(root.getLlmRuntimeService()).toBe(kernelLlm);
    expect(root.getCanonicalModelRuntime()).toBe(kernelLlm);

    sharedKernel.disable(CORE_SUBSYSTEM_PLUGIN_IDS.providers);
    expect(() => root.getLlmRuntimeService()).toThrow(KernelSubsystemDisabledError);

    sharedKernel.enable(CORE_SUBSYSTEM_PLUGIN_IDS.providers);
    expect(root.getLlmRuntimeService()).toBe(kernelLlm);

    dispose();
  });
});
