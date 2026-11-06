import os from 'os';
import path from 'path';
import fs from 'fs';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver, type RuntimeRouteResolverDeps } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import { ContextPressureTelemetryService } from '../../../../../src/domain/observability/diagnostics/ContextPressureTelemetryService.js';
import { ProviderFactory } from '../../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import { type NormalizedModelRequest } from '../../../../../src/contracts/runtime/model/NormalizedModelRequest.js';

type AnyAsPartial = { <T>(input: unknown): T };
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function resolverDeps(): RuntimeRouteResolverDeps {
  return {
    preferredProviderName: () => 'openrouter',
    normalizeProviderName: (name) => name.toLowerCase().trim(),
    resolveRuntimeTarget: (providerId) => ({
      providerName: providerId,
      runtimeSupported: true,
      adapterKind: 'openai_compatible',
      baseUrl: `https://api.${providerId}.test/v1`,
      modelName: `${providerId}/model`,
      apiKey: '',
    }),
    resolveDefaultModel: (providerId) => `${providerId}/model`,
    resolveSelection: () => ({ providerId: 'openrouter', modelId: null }),
    lookupModelDefinition: () => asPartial({ limit: { context: 1000, output: 100 } }),
    lookupRegisteredProvider: (providerId) => asPartial({
      id: providerId,
      category: 'cloud',
      apiKeyEnv: 'PRESSURE_TESTER_API_KEY',
      protocol: 'openai_compatible',
      baseUrl: `https://api.${providerId}.test/v1`,
    }),
  };
}

function canonicalRequest(sessionId?: string): NormalizedModelRequest {
  return asPartial({
    messages: [{ role: 'user', content: 'hi' }],
    stream: false,
    metadata: {
      requestId: 'req-pressure',
      surface: 'test',
      ...(sessionId ? { sessionId } : {}),
    },
    contractVersion: 'normalized-model-request/v1',
  });
}

describe('canonical runtime context pressure (G10 wiring)', () => {
  let storageDir: string;

  beforeEach(() => {
    storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pressure-'));
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({
      chat: jest.fn().mockResolvedValue({
        content: 'ok',
        toolCalls: [],
        finishReason: 'stop',
        tokens: { input: 800, output: 50 },
      }),
    }));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(storageDir, { recursive: true, force: true });
  });

  it('records turn pressure on the canonical chat path and surfaces it in metadata + diagnostics', async () => {
    const engine = new LlmRuntimeService('openrouter', {
      routeResolver: new RuntimeRouteResolver(resolverDeps()),
      contextPressure: new ContextPressureTelemetryService({ storageDir }),
    });
    jest.spyOn(engine, 'isProviderAvailable').mockReturnValue(true);

    const result = await engine.chatDetailed([{ role: 'user', content: 'hi' }], undefined, canonicalRequest('session-pressure'));

    const pressure = result.metadata?.contextPressure as { pressureTier: string; compactionRecommended: boolean };
    expect(pressure).toBeDefined();
    expect(pressure.pressureTier).toBe('high');
    expect(pressure.compactionRecommended).toBe(true);
    expect(engine.getContextPressureSnapshot('session-pressure')?.cumulativeInputTokens).toBe(800);
    expect(engine.listContextPressureSnapshots()).toHaveLength(1);
  });

  it('records nothing when the request has no session', async () => {
    const engine = new LlmRuntimeService('openrouter', {
      routeResolver: new RuntimeRouteResolver(resolverDeps()),
      contextPressure: new ContextPressureTelemetryService({ storageDir }),
    });
    jest.spyOn(engine, 'isProviderAvailable').mockReturnValue(true);
    const result = await engine.chatDetailed([{ role: 'user', content: 'hi' }], undefined, canonicalRequest());
    expect(result.metadata?.contextPressure).toBeNull();
    expect(engine.listContextPressureSnapshots()).toHaveLength(0);
  });
});
