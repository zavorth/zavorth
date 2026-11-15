#!/usr/bin/env node
/**
 * Zavorth CLI Modern Main Entry Point.
 * Bootstraps the canonical universal LLM runtime and configuration, then launches the interactive or headless CLI.
 */

import { getRuntimeCompositionRoot } from '../../domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import { ServiceCompositionRoot } from '../../bootstrap/ServiceCompositionRoot.js';
import { ensureProviderPluginsLoaded } from '../../domain/providers/infrastructure/plugin/ProviderPluginDiscovery.js';
import { ZavorthCli } from './ZavorthCli.js';
import { loadConfig } from '../../shared/runtime/core/config/index.js';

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

  const llmRuntime = getRuntimeCompositionRoot('cli').createAgentLLMRuntime();

  const cli = new ZavorthCli({
    config,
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
