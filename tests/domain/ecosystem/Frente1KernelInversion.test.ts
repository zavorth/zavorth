import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CORE_SUBSYSTEM_PLUGIN_IDS,
  registerCoreSubsystemPluginsOnKernel,
} from '../../../src/domain/ecosystem/plugins/CoreSubsystemKernelPlugins.js';
import {
  KernelSubsystemDisabledError,
  resolveKernelManagedService,
  resolveOptionalKernelManagedService,
} from '../../../src/domain/ecosystem/plugins/KernelServiceResolver.js';
import {
  ZavorthPluginKernel,
  getSharedZavorthPluginKernel,
} from '../../../src/domain/ecosystem/plugins/ZavorthPluginKernel.js';
import { EchoExecutionLoop } from '../../../src/domain/execution/application/EchoExecutionLoop.ts';

describe('Frente 1: Kernel IoC Inversion for EchoExecutionLoop & Core Consumers', () => {
  afterEach(() => {
    getSharedZavorthPluginKernel().reset();
  });

  it('hot-swaps llm.runtime and fails closed when zavorth.core.providers is disabled', () => {
    const kernel = new ZavorthPluginKernel();
    const fallbackLlm = { id: 'fallback' };
    const kernelLlm = { id: 'kernel-live' };

    expect(
      resolveKernelManagedService({
        pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.providers,
        serviceKey: 'llm.runtime',
        fallback: fallbackLlm,
        kernel,
      }),
    ).toBe(fallbackLlm);

    const dispose = registerCoreSubsystemPluginsOnKernel(kernel, {
      llmRuntime: kernelLlm,
    });

    expect(
      resolveKernelManagedService({
        pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.providers,
        serviceKey: 'llm.runtime',
        fallback: fallbackLlm,
        kernel,
      }),
    ).toBe(kernelLlm);

    kernel.disable(CORE_SUBSYSTEM_PLUGIN_IDS.providers);
    expect(() =>
      resolveKernelManagedService({
        pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.providers,
        serviceKey: 'llm.runtime',
        fallback: fallbackLlm,
        kernel,
      }),
    ).toThrow(KernelSubsystemDisabledError);

    kernel.enable(CORE_SUBSYSTEM_PLUGIN_IDS.providers);
    expect(
      resolveKernelManagedService({
        pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.providers,
        serviceKey: 'llm.runtime',
        fallback: fallbackLlm,
        kernel,
      }),
    ).toBe(kernelLlm);

    dispose();
  });

  it('returns null for optional memory service when zavorth.core.memory is disabled', () => {
    const kernel = new ZavorthPluginKernel();
    const fallbackMemory = { prepareAsync: vi.fn() };
    const kernelMemory = { prepareAsync: vi.fn() };

    const dispose = registerCoreSubsystemPluginsOnKernel(kernel, {
      memoryManager: kernelMemory,
    });

    expect(
      resolveOptionalKernelManagedService({
        pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.memory,
        serviceKey: 'memory.manager',
        fallback: fallbackMemory,
        kernel,
      }),
    ).toBe(kernelMemory);

    kernel.disable(CORE_SUBSYSTEM_PLUGIN_IDS.memory);
    expect(
      resolveOptionalKernelManagedService({
        pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.memory,
        serviceKey: 'memory.manager',
        fallback: fallbackMemory,
        kernel,
      }),
    ).toBeNull();

    kernel.enable(CORE_SUBSYSTEM_PLUGIN_IDS.memory);
    expect(
      resolveOptionalKernelManagedService({
        pluginId: CORE_SUBSYSTEM_PLUGIN_IDS.memory,
        serviceKey: 'memory.manager',
        fallback: fallbackMemory,
        kernel,
      }),
    ).toBe(kernelMemory);

    dispose();
  });

  it('routes EchoExecutionLoop.run through shared ZavorthPluginKernel and halts when providers plugin is disabled', async () => {
    const sharedKernel = getSharedZavorthPluginKernel();
    const fallbackChat = vi.fn().mockResolvedValue({ content: 'from-fallback', toolCalls: [] });
    const kernelChat = vi.fn().mockResolvedValue({ content: 'from-kernel', toolCalls: [] });

    const dispose = registerCoreSubsystemPluginsOnKernel(sharedKernel, {
      llmRuntime: { chat: kernelChat },
    });

    const loop = new EchoExecutionLoop({
      orchestrator: {
        getSchemasForCategory: () => [],
        listAllTools: () => [],
        getToolByName: () => undefined,
        executePipeline: vi.fn(),
      },
      llmRuntime: { chat: fallbackChat },
      permissions: { request: vi.fn() },
      pendingExecutions: { put: vi.fn() },
      executionBoundary: {
        buildToolIntent: vi.fn(),
        decide: vi.fn(),
        execute: vi.fn(),
      },
      decorateToolCall: (tc) => tc,
      buildLlmRunOptions: () => ({}),
    });

    const input = {
      prompt: 'hello',
      options: {
        surface: 'cli',
        sessionId: 'sess-1',
        category: 'all',
        autoApprove: false,
      } as never,
      correlation: {
        correlationId: 'corr-1',
        traceId: 'trace-1',
        surface: 'cli',
      },
      startTime: Date.now(),
    };

    const res1 = await loop.run(input);
    expect(res1.response).toBe('from-kernel');
    expect(kernelChat).toHaveBeenCalledTimes(1);
    expect(fallbackChat).not.toHaveBeenCalled();

    sharedKernel.disable(CORE_SUBSYSTEM_PLUGIN_IDS.providers);
    await expect(loop.run(input)).rejects.toThrow(KernelSubsystemDisabledError);

    sharedKernel.enable(CORE_SUBSYSTEM_PLUGIN_IDS.providers);
    const res2 = await loop.run(input);
    expect(res2.response).toBe('from-kernel');

    dispose();
  });
});
