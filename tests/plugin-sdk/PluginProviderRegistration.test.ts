/**
 * Tests dynamic LLM provider registration through the Plugin SDK (Phase 7).
 * Verifies that a plugin with 'llm_provider' capability registers its provider into ProviderPluginSeam,
 * allows clean retrieval via getProviderPlugin, and unregisters on disposal.
 *
 * Adheres strictly to /arquiteto, /clean-code, /ub-mode, /codigo-limpo.
 */

import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import { PluginSdkRegistry } from '../../src/domain/ecosystem/plugin-sdk/registry.js';
import type { ZavorthPlugin, PluginContext } from '../../src/domain/ecosystem/plugin-sdk/types.js';
import { ProviderPluginSeam, getProviderPlugin } from '../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import type { ILlmProvider, ChatMessage, ToolDefinition, ProviderChatOptions, LlmResponse } from '../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

class MockLlmProvider implements ILlmProvider {
  public readonly name = 'custom-mock-ai';

  public async chat(
    messages: ChatMessage[],
    _tools?: ToolDefinition[],
    _options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    return {
      content: `Mock response to ${messages[messages.length - 1]?.content || ''}`,
      toolCalls: [],
      finishReason: 'stop',
    };
  }
}

describe('PluginSdkRegistry - Dynamic LLM Provider Registration (Phase 7)', () => {
  beforeEach(() => {
    ProviderPluginSeam.resetForTests();
  });

  afterEach(() => {
    ProviderPluginSeam.resetForTests();
  });

  it('allows a plugin to register an ILlmProvider directly into the runtime seam', async () => {
    const registry = PluginSdkRegistry.getInstance();
    const mockProvider = new MockLlmProvider();

    const testPlugin: ZavorthPlugin = {
      id: 'plugin-ai-provider',
      manifest: {
        name: 'plugin-ai-provider',
        version: '1.0.0',
        description: 'Exposes custom LLM provider',
        main: 'index.js',
        capabilities: ['llm_provider'],
        permissions: [],
      },
      initialize: (ctx: PluginContext) => {
        ctx.registerProvider(mockProvider, {
          id: 'custom-mock-ai',
          label: 'Custom Mock AI Provider',
          defaultModel: 'mock-v1',
        });
      },
    };

    const record = await registry.registerAndInitialize(testPlugin);
    expect(record.status).toBe('active');

    // Verify registration into ProviderPluginSeam
    const registered = getProviderPlugin('custom-mock-ai');
    expect(registered).not.toBeNull();
    expect(registered?.metadata.id).toBe('custom-mock-ai');
    expect(registered?.metadata.label).toBe('Custom Mock AI Provider');
    expect(registered?.metadata.defaultModel).toBe('mock-v1');

    // Verify the created provider instance responds
    const instance = registered?.createProvider({
      baseUrl: null,
      credentialEnv: null,
      modelName: 'mock-v1',
    });
    expect(instance?.name).toBe('custom-mock-ai');

    const res = await instance?.chat([{ role: 'user', content: 'hello' }]);
    expect(res?.content).toBe('Mock response to hello');
  });

  it('unregisters the LLM provider when the plugin record disposers are invoked', async () => {
    const registry = PluginSdkRegistry.getInstance();
    const mockProvider = new MockLlmProvider();

    const testPlugin: ZavorthPlugin = {
      id: 'plugin-ai-temp',
      manifest: {
        name: 'plugin-ai-temp',
        version: '1.0.0',
        description: 'Temporary LLM plugin',
        main: 'index.js',
        capabilities: ['llm_provider'],
        permissions: [],
      },
      initialize: (ctx: PluginContext) => {
        ctx.registerProvider(mockProvider, {
          id: 'temp-ai',
          label: 'Temporary AI',
          defaultModel: 'temp-v1',
        });
      },
    };

    const record = await registry.registerAndInitialize(testPlugin);
    expect(getProviderPlugin('temp-ai')).not.toBeNull();

    // Trigger disposal (e.g. on plugin unload)
    for (const dispose of record.disposers) {
      dispose();
    }

    expect(getProviderPlugin('temp-ai')).toBeNull();
  });
});
