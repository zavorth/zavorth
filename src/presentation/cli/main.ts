#!/usr/bin/env node
/**
 * Zavorth CLI Modern Main Entry Point.
 * Bootstraps the full universal LLM runtime, adapter registry, configuration, and launches the interactive or headless CLI.
 */

import { AdapterRegistry } from '../../domain/providers/infrastructure/adapters/AdapterRegistry.js';
import { LlmAdapterBridge, type AdapterConfig } from '../../domain/providers/infrastructure/adapters/LlmAdapterBridge.js';
import { OpenAICompatibleAdapter } from '../../domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
import { AnthropicAdapter } from '../../domain/providers/infrastructure/adapters/AnthropicAdapter.js';
import { GoogleGenAiAdapter } from '../../domain/providers/infrastructure/adapters/GoogleGenAiAdapter.js';
import { getRuntimeCompositionRoot } from '../../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { ServiceCompositionRoot } from '../../bootstrap/ServiceCompositionRoot.js';
import { ensureProviderPluginsLoaded } from '../../domain/providers/infrastructure/plugin/ProviderPluginDiscovery.js';
import { ZavorthCli } from './ZavorthCli.js';
import { loadConfig } from '../../shared/runtime/core/config/index.js';
import { PROVIDER_IDS } from '../../domain/providers/catalog/ProviderIdentifiers.js';

export async function bootstrapZavorthCli(argv: string[] = process.argv.slice(2)): Promise<number> {
  // Same composition root as the daemon: defaults applied once, core
  // singletons registered for lifecycle ownership.
  ServiceCompositionRoot.bootstrap();

  try {
    await ensureProviderPluginsLoaded();
  } catch (error: unknown) {
    console.warn('[Bootstrap] Provider plugin discovery failed; continuing with built-in providers.');
  }

  const config = loadConfig();

  const registry = new AdapterRegistry();
  const defaultConfig: AdapterConfig = {
    providerId: 'default',
    protocol: 'openai_compatible',
    baseUrl: '',
    apiKey: '',
    defaultModel: '',
    extra: undefined,
    stdioCommand: undefined,
    stdioArgs: undefined,
    stdioEnv: undefined,
    cwd: undefined,
    hooks: undefined,
    onMetrics: undefined,
    modelCapabilities: undefined,
    pluginVision: false,
    unitPrices: undefined,
    authType: 'bearer',
    imageInputMode: 'auto',
  };
  registry.register(
    new LlmAdapterBridge(new AnthropicAdapter(), { id: PROVIDER_IDS.anthropic, name: 'Anthropic Engine', config: defaultConfig }),
    false
  );
  registry.register(
    new LlmAdapterBridge(new OpenAICompatibleAdapter(), { id: PROVIDER_IDS.openai, name: 'OpenAI Engine', config: defaultConfig }),
    false
  );
  registry.register(new GoogleGenAiAdapter(), false);
  registry.register(
    new LlmAdapterBridge(new OpenAICompatibleAdapter(), { id: 'openai-compatible', name: 'Generic OpenAI-Compatible', config: defaultConfig }),
    true
  );

  const defaultAdapter = registry.getDefault();
  const llmRuntime = getRuntimeCompositionRoot('cli').createAgentLLMRuntime({ registry });

  const cli = new ZavorthCli({
    config,
    llmAdapter: defaultAdapter || undefined,
    llmRuntime,
  });

  return cli.run(argv);
}

// Direct execution guard
if (process.argv[1] && (process.argv[1].endsWith('main.js') || process.argv[1].endsWith('main.ts'))) {
  bootstrapZavorthCli()
    .then((code) => {
      process.exit(code);
    })
    .catch((err) => {
      console.error('Fatal CLI Error:', err);
      process.exit(1);
    });
}
