/**
 * Registration of a provider plugin that runs supervised.
 *
 * A plugin that declares a sandbox profile is never imported by the runtime:
 * the registration hands the seam a factory that answers through the
 * supervised adapter, so the plugin's code only ever runs in its own process.
 */

import type { ILlmProvider } from '../../domain/ports/ILanguageModelProvider.js';
import type { ProviderPluginContext, ProviderPluginMetadata } from '../plugin/ProviderPluginSeam.js';
import { SupervisedProviderSandboxAdapter } from './SupervisedProviderSandboxAdapter.js';
import type { ProviderSandboxPlan } from './ProviderSandboxRuntimePolicy.js';
import type { ProviderSandboxRuntimeDecisionService } from './ProviderSandboxRuntimeDecision.js';
import {
  getProviderSandboxRuntimeDecisionService,
  getProviderSandboxExecutorRegistry,
} from './ProviderSandboxRuntimeDecisionProvider.js';
import type { ProviderSandboxExecutorRegistry } from './ProviderSandboxExecutorRegistry.js';

/**
 * The env var names that carry the credential inside the plugin process.
 *
 * The plugin manifest declares them (`envVars`), and the plugin metadata may
 * name one as well (`credentialEnv`). Both are honoured: the credential is
 * delivered under every name the plugin may read.
 */
export function collectCredentialEnvNames(
  manifestEnvVars: unknown,
  metadata: ProviderPluginMetadata,
): string[] {
  const fromManifest = Array.isArray(manifestEnvVars)
    ? manifestEnvVars.map((value) => String(value || '').trim()).filter((value) => value.length > 0)
    : [];
  const fromMetadata = metadata.credentialEnv ? [metadata.credentialEnv.trim()] : [];
  return Array.from(new Set([...fromManifest, ...fromMetadata])).filter((value) => value.length > 0);
}

export function createSupervisedProviderRegistration(input: {
  providerId: string;
  pluginDir: string;
  pluginPath: string;
  metadata: ProviderPluginMetadata;
  plan: ProviderSandboxPlan;
  manifestEnvVars?: unknown;
  decisionService?: ProviderSandboxRuntimeDecisionService | null;
  executors?: ProviderSandboxExecutorRegistry | null;
  timeoutMs?: number;
}): { metadata: ProviderPluginMetadata; createProvider: (context: ProviderPluginContext) => ILlmProvider } {
  const credentialEnvNames = collectCredentialEnvNames(input.manifestEnvVars, input.metadata);
  const decisionService = input.decisionService ?? getProviderSandboxRuntimeDecisionService();
  const executors = input.executors ?? getProviderSandboxExecutorRegistry();
  return {
    metadata: {
      ...input.metadata,
      sandboxProfile: input.plan.sandboxProfile,
      permissions: input.plan.permissions,
    },
    createProvider: (context) => new SupervisedProviderSandboxAdapter({
      providerId: input.providerId,
      pluginPath: input.pluginPath,
      pluginDir: input.pluginDir,
      baseUrl: context.baseUrl ?? input.metadata.baseUrl,
      defaultModel: input.metadata.defaultModel,
      credentialEnvNames,
      secretRef: input.metadata.secretRef ?? null,
      isolation: input.plan.isolation,
      isolationBasis: input.plan.basis,
      permissions: input.plan.permissions,
      sandboxProfile: input.plan.sandboxProfile,
      decisionService,
      executors,
      ...(input.timeoutMs !== undefined ? { timeoutMs: input.timeoutMs } : {}),
    }),
  };
}
