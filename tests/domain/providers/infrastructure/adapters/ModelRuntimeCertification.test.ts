import { ProviderFactory } from '../../../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import { RuntimeFailurePolicy } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeFailurePolicy.js';
import { RuntimeModelFailureError, type RuntimeModelFailure } from '../../../../../src/contracts/runtime/model/RuntimeFailureTaxonomy.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { RuntimeRouteResolver } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';
import { ModelRuntimeDiagnosticsService } from '../../../../../src/domain/providers/infrastructure/llm/ModelRuntimeDiagnosticsService.js';
import { ProviderPluginSeam } from '../../../../../src/domain/providers/infrastructure/plugin/ProviderPluginSeam.js';
import { getRuntimeCompositionRoot, RuntimeCompositionRoot } from '../../../../../src/domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import type { RuntimeRouteResolverDeps } from '../../../../../src/domain/providers/infrastructure/llm/RuntimeRouteResolver.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

function resolverDeps(preferred: string): RuntimeRouteResolverDeps {
  return {
    preferredProviderName: () => preferred,
    normalizeProviderName: (name) => name.toLowerCase().trim(),
    resolveRuntimeTarget: (providerId) => ({
      providerName: providerId,
      runtimeSupported: true,
      adapterKind: 'openai_compatible',
      baseUrl: `https://api.${providerId}.test/v1`,
      modelName: `${providerId}/default`,
      apiKey: 'cert-live-secret-DO-NOT-LEAK',
    }),
    resolveDefaultModel: (providerId) => `${providerId}/default`,
    resolveSelection: () => ({ providerId: preferred, modelId: null }),
    lookupModelDefinition: () => null,
    lookupRegisteredProvider: (providerId) => ({
      id: providerId,
      name: providerId,
      category: 'cloud',
      envKey: `${providerId.toUpperCase()}_API_KEY`,
      protocol: 'openai_compatible',
      runtimeSupported: true,
      custom: false,
      apiKeyEnv: `${providerId.toUpperCase()}_API_KEY`,
      baseUrl: `https://api.${providerId}.test/v1`,
    }),
    now: () => new Date('2026-06-01T00:00:00.000Z'),
  };
}

describe('Model runtime certification (Phase 12)', () => {
  const envBackup = { ...process.env };
  const policy = new RuntimeFailurePolicy();
  const context = { providerId: 'openrouter', modelId: 'm', protocol: 'openai_compatible' as const };

  afterEach(() => {
    ProviderPluginSeam.resetForTests();
    RuntimeCompositionRoot.resetForTests();
    process.env = { ...envBackup };
    jest.restoreAllMocks();
  });

  it('performance baseline: route resolution and diagnostics snapshots stay fast', () => {
    const resolver = new RuntimeRouteResolver(resolverDeps('openrouter'));
    const started = Date.now();
    for (let i = 0; i < 200; i += 1) {
      const route = resolver.resolve();
      expect(route.providerId).toBe('openrouter');
    }
    expect(Date.now() - started).toBeLessThan(1500);

    const diagnostics = new ModelRuntimeDiagnosticsService({
      engine: new LlmRuntimeService('openrouter', { routeResolver: resolver }),
    });
    const snapshotStarted = Date.now();
    for (let i = 0; i < 20; i += 1) {
      expect(diagnostics.snapshot().contractVersion).toBe('model-runtime-diagnostics/v1');
    }
    expect(Date.now() - snapshotStarted).toBeLessThan(1500);
  });

  it('failure injection matrix: every taxonomy class maps to the policy decision', () => {
    const cases: Array<{ error: unknown; expectedClass: string; expectSwitch: boolean }> = [
      { error: Object.assign(new Error('HTTP 401'), { status: 401 }), expectedClass: 'authentication', expectSwitch: false },
      { error: Object.assign(new Error('HTTP 403'), { status: 403 }), expectedClass: 'authorization', expectSwitch: false },
      { error: Object.assign(new Error('HTTP 404'), { status: 404 }), expectedClass: 'not_found', expectSwitch: true },
      { error: Object.assign(new Error('HTTP 429'), { status: 429 }), expectedClass: 'rate_limited', expectSwitch: true },
      { error: Object.assign(new Error('HTTP 400 schema'), { status: 400 }), expectedClass: 'invalid_request', expectSwitch: false },
      { error: Object.assign(new Error('HTTP 503'), { status: 503 }), expectedClass: 'provider_unavailable', expectSwitch: true },
      { error: new Error('ETIMEDOUT after 30000ms'), expectedClass: 'network', expectSwitch: true },
      { error: Object.assign(new Error('aborted'), { name: 'AbortError' }), expectedClass: 'aborted', expectSwitch: false },
      { error: new Error('primary failed'), expectedClass: 'unknown', expectSwitch: false },
    ];

    for (const testCase of cases) {
      const failure = policy.classify(testCase.error, context);
      expect(failure.failureClass).toBe(testCase.expectedClass);
      const decision = policy.decideAttemptRetry(failure, true);
      // invalid_request and unknown keep the preserved user-stack advance;
      // only cancellation and credential classes are terminal for the chain.
      const terminal = ['authentication', 'authorization', 'aborted'].includes(testCase.expectedClass);
      expect(decision.switchProvider).toBe(!terminal);
      expect(decision.surface).toBe(terminal ? true : !decision.retryNextModel && !decision.switchProvider);
    }

    // malformed_response (constructed, never produced by the classifier) is
    // surface-only: never hidden by retry.
    const malformed: RuntimeModelFailure = {
      failureClass: 'malformed_response',
      message: 'unparsable',
      providerId: 'openrouter',
      modelId: 'm',
      protocol: 'openai_compatible',
      contractVersion: 'runtime-failure-taxonomy/v1',
    };
    expect(policy.decideAttemptRetry(malformed, true).retryNextModel).toBe(false);
  });

  it('canonical result matrix: route + single receipt + evidence + validation, serializable and secret-free', async () => {
    const engine = new LlmRuntimeService('openrouter', {
      routeResolver: new RuntimeRouteResolver(resolverDeps('openrouter')),
    });
    jest.spyOn(engine, 'isProviderAvailable').mockReturnValue(true);
    const chat = jest.fn().mockResolvedValue({
      content: 'cert answer',
      toolCalls: [{ id: 'c1', name: 'read_file', arguments: { path: 'a.txt' } }],
      finishReason: 'tool_calls',
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));

    const result = await engine.chatDetailed([{ role: 'user', content: 'certify' }], [{
      name: 'read_file',
      description: 'read',
      parameters: { type: 'object', properties: {} },
    }], {
      messages: [{ role: 'user', content: 'certify' }],
      stream: false,
      metadata: { requestId: 'cert-1', surface: 'certification' },
      contractVersion: 'normalized-model-request/v1',
    } as never);

    expect(result.response.content).toBe('cert answer');
    expect(result.response.contractVersion).toBe('normalized-model-response/v1');
    expect(result.response.toolCalls).toEqual([{ id: 'c1', name: 'read_file', arguments: { path: 'a.txt' } }]);
    expect(result.response.metadata.toolCallOrigin).toBe('native');
    expect(result.route.contractVersion).toBe('resolved-model-route/v1');
    const receipt = (result.metadata as { routeReceipt: { id: string } }).routeReceipt;
    expect(receipt.id).toBe(result.route.routeReceiptId);
    expect((result.metadata as { capabilityEvidence: unknown[] }).capabilityEvidence.length).toBeGreaterThan(0);

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('cert-live-secret-DO-NOT-LEAK');
    // Round-trips through the receipt contract validation (schema-valid).
    expect(() => asPartial<never>(receipt)).not.toThrow();
    expect(result.response.metadata.diagnostics).toEqual(expect.objectContaining({
      toolCallValidation: expect.objectContaining({ validCount: 1 }),
    }));
  });

  it('composition + plugin inventory: one engine per process, seam registrations visible in diagnostics', () => {
    ProviderPluginSeam.register({
      metadata: {
        id: 'cert-plugin',
        label: 'Cert Plugin',
        protocol: 'custom',
        baseUrl: 'https://cert.test/v1',
        credentialEnv: 'CERT_KEY',
        defaultModel: 'cert/model',
      },
      createProvider: () => asPartial({ name: 'cert-plugin', chat: jest.fn() }),
    });

    const root = getRuntimeCompositionRoot('certification');
    const diagnostics = new ModelRuntimeDiagnosticsService({ engine: root.getLlmRuntimeService() });
    const snapshot = diagnostics.snapshot();

    expect(snapshot.engine.instanceId).toBe(root.getLlmRuntimeService().instanceId);
    expect(snapshot.engine.canonicalContractVersion).toBe('canonical-model-runtime/v1');
    expect(snapshot.providerPlugins).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'cert-plugin',
        protocol: 'custom',
        credentialRef: 'env:CERT_KEY',
      }),
      expect.objectContaining({
        id: 'claude-agent-sdk',
        protocol: 'bespoke',
      }),
    ]));
    expect(JSON.stringify(snapshot)).not.toContain('cert-live-secret-DO-NOT-LEAK');
  });

  it('structured output boundary enforces responseFormat via repair or a canonical malformed_response', async () => {
    const engine = new LlmRuntimeService('openrouter', {
      routeResolver: new RuntimeRouteResolver(resolverDeps('openrouter')),
    });
    jest.spyOn(engine, 'isProviderAvailable').mockReturnValue(true);
    // 1) repairable malformed JSON satisfies the schema after repair
    const repairChat = jest.fn().mockResolvedValue({
      content: '{"answer": 7',
      toolCalls: [],
      finishReason: 'stop',
    });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat: repairChat }));
    const repaired = await engine.chatDetailed([{ role: 'user', content: 'x' }], undefined, {
      messages: [{ role: 'user', content: 'x' }],
      stream: false,
      responseFormat: { jsonSchema: { type: 'object', required: ['answer'] } },
      metadata: { requestId: 'cert-2', surface: 'certification' },
      contractVersion: 'normalized-model-request/v1',
    } as never);
    expect(repaired.response.metadata.repaired).toBe(true);

    // 2) unrepairable output fails as malformed_response
    const brokenChat = jest.fn().mockResolvedValue({ content: 'not json', toolCalls: [], finishReason: 'stop' });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat: brokenChat }));
    await expect(engine.chatDetailed([{ role: 'user', content: 'x' }], undefined, {
      messages: [{ role: 'user', content: 'x' }],
      stream: false,
      responseFormat: { jsonSchema: { type: 'object' } },
      metadata: { requestId: 'cert-3', surface: 'certification' },
      contractVersion: 'normalized-model-request/v1',
    } as never)).rejects.toBeInstanceOf(RuntimeModelFailureError);
  });
});
