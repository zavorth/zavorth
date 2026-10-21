/**
 * Contract of the provider authoring tool.
 *
 * The tool is the agent-facing entry point of the authoring capability: it
 * must be registered in the runtime tool registry (that registry is what the
 * LLM sees), it must carry the dangerous-risk security definition, and it
 * must never publish an artifact by itself.
 */

import { describe, expect, it, jest } from '@jest/globals';
import { ToolRegistry } from '../../../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { registerPluginProviderTools } from '../../../../../../src/bootstrap/bootstrapToolRuntime.Plugins.Providers.js';
import { ProviderAuthorTool } from '../../../../../../src/domain/ecosystem/tool-runtime/tools/providers/ProviderAuthorTool.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../../../../src/domain/security/AgentToolSecurityCatalog.js';
import type { ProviderAuthoringResult } from '../../../../../../src/domain/providers/infrastructure/authoring/ProviderAuthoringService.js';

function makeStubAuthoringService(outcome: Partial<ProviderAuthoringResult>) {
  const authorProvider = jest.fn(async () => ({
    providerId: 'my-api',
    outcome: 'awaiting_approval',
    pluginDir: '/tmp/providers/my-api',
    candidateDir: '/tmp/providers/.authoring/my-api/candidate',
    manifestPath: '/tmp/providers/.authoring/my-api/candidate/manifest.json',
    entrypointPath: '/tmp/providers/.authoring/my-api/candidate/index.cjs',
    registered: false,
    harnessReport: null,
    approvalId: 'approval-1',
    message: 'drafted',
    ...outcome,
  } as ProviderAuthoringResult));

  return {
    authorProvider,
    service: { authorProvider } as unknown as Parameters<typeof ProviderAuthorTool.prototype.execute> extends never
      ? never
      : ConstructorParameters<typeof ProviderAuthorTool>[0]['authoringService'],
  };
}

describe('provider authoring tool', () => {
  it('is registered in the runtime tool registry, so the LLM can call it', () => {
    const registry = new ToolRegistry();
    registerPluginProviderTools(registry);

    const tool = registry.getTool('provider_author');
    expect(tool).toBeDefined();
    const definition = tool?.getDefinition();
    expect(definition?.name).toBe('provider_author');
    expect(definition?.parameters.required).toEqual(expect.arrayContaining(['providerId', 'baseUrl', 'docs']));
  });

  it('carries the dangerous-risk security definition with mandatory confirmation', () => {
    const definition = resolveDefaultAgentToolSecurityDefinition('provider_author');
    expect(definition.defaultRisk).toBe('dangerous');
    expect(definition.requiresConfirmation).toBe(true);
  });

  it('rejects an incomplete request instead of authoring with missing inputs', async () => {
    const stub = makeStubAuthoringService({});
    const tool = new ProviderAuthorTool({ authoringService: stub.service });

    const result = await tool.execute({ providerId: 'my-api' });

    expect(result.success).toBe(false);
    expect(result.error).toBe('INVALID_ARGUMENTS');
    expect(stub.authorProvider).not.toHaveBeenCalled();
  });

  it('drafts the provider and reports the approval decision, without publishing', async () => {
    const stub = makeStubAuthoringService({});
    const tool = new ProviderAuthorTool({ authoringService: stub.service });

    const result = await tool.execute({
      providerId: 'my-api',
      baseUrl: 'https://api.example.com',
      docs: '# Example API',
    });

    expect(result.success).toBe(true);
    expect(stub.authorProvider).toHaveBeenCalledTimes(1);
    const data = result.data as { approvalId: string | null; outcome: string };
    expect(data.outcome).toBe('awaiting_approval');
    expect(data.approvalId).toBe('approval-1');
  });

  it('never accepts a credential: the only credential argument is the env var name', async () => {
    const stub = makeStubAuthoringService({});
    const tool = new ProviderAuthorTool({ authoringService: stub.service });

    const result = await tool.execute({
      providerId: 'my-api',
      baseUrl: 'https://api.example.com',
      docs: '# Example API',
      apiKeyEnv: 'MY_API_KEY',
      apiKey: 'sk-should-not-be-accepted',
    });

    expect(result.success).toBe(true);
    const call = stub.authorProvider.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(call.apiKey).toBeUndefined();
    expect(call.apiKeyEnv).toBe('MY_API_KEY');
  });

  it('reports a failed authoring as a failure, not as a draft', async () => {
    const stub = makeStubAuthoringService({
      outcome: 'failed',
      message: 'harness never went green',
      approvalId: undefined,
    });
    const tool = new ProviderAuthorTool({ authoringService: stub.service });

    const result = await tool.execute({
      providerId: 'my-api',
      baseUrl: 'https://api.example.com',
      docs: '# Example API',
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe('AUTHORING_FAILED');
  });
});
