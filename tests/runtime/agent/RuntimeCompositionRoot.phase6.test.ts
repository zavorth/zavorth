import { ProviderFactory } from '../../../src/domain/providers/infrastructure/adapters/ProviderFactory.js';
import { getRuntimeCompositionRoot, RuntimeCompositionRoot } from '../../../src/domain/execution/infrastructure/agent/RuntimeCompositionRoot.js';
import type { LlmRuntimeService } from '../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { resolveSessionForkService } from '../../../src/domain/execution/infrastructure/sessions/SessionForkRuntime.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('RuntimeCompositionRoot (Phase 6)', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    RuntimeCompositionRoot.resetForTests();
    delete process.env.LLM_PROVIDER;
    delete process.env.ZAVORTH_PROVIDER;
    delete process.env.ZAVORTH_LLM_PROVIDER;
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...envBackup };
    RuntimeCompositionRoot.resetForTests();
  });

  it('returns the same composition instance process-wide (single root)', () => {
    const first = getRuntimeCompositionRoot('cli');
    const second = getRuntimeCompositionRoot('web-app');
    expect(second).toBe(first);
    expect(first.describeRuntime().surface).toBe('cli');
  });

  it('uses the process-wide session fork owner without replacing it', () => {
    const root = getRuntimeCompositionRoot('test');
    expect(root.getSessionForkService()).toBe(resolveSessionForkService());
  });

  it('exposes one engine behind both the canonical contract and the compatibility facade', () => {
    const root = getRuntimeCompositionRoot('test');
    const engine = root.getLlmRuntimeService();
    const canonical = root.getCanonicalModelRuntime();
    expect(canonical).toBe(engine);
    expect(root.getAgentLLMRuntime().describeEngine().engineInstanceId).toBe(engine.instanceId);
    expect(root.describeRuntime()).toEqual(expect.objectContaining({
      engineInstanceId: engine.instanceId,
      facadeEngineInstanceId: engine.instanceId,
      canonicalContractVersion: 'canonical-model-runtime/v1',
      facadeLegacyAdaptersEnabled: false,
    }));
  });

  it('createAgentLLMRuntime keeps variants on the shared engine (never a second runtime)', () => {
    const root = getRuntimeCompositionRoot('test');
    const variant = root.createAgentLLMRuntime({ fallbackAdapters: [] });
    expect(variant.describeEngine().engineInstanceId).toBe(root.getLlmRuntimeService().instanceId);
    expect(variant).not.toBe(root.getAgentLLMRuntime());
  });

  it('serves the same request through the facade and the canonical engine with the same provider', async () => {
    const chat = jest.fn().mockResolvedValue({ content: 'unified answer', toolCalls: [], finishReason: 'stop' });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    process.env.LLM_PROVIDER = 'openrouter';
    process.env.OPENROUTER_API_KEY = 'test-key-1234567890';

    const root = getRuntimeCompositionRoot('surface-parity');
    const viaFacade = await root.getAgentLLMRuntime().complete([{ role: 'user', content: 'hi' }], { model: 'gpt-4o' });
    const viaEngine = await root.getLlmRuntimeService().chatDetailed([{ role: 'user', content: 'hi' }], undefined, {
      providerName: 'openrouter',
    });

    expect(viaFacade.provider).toBe('openrouter');
    expect(viaEngine.providerName).toBe('openrouter');
    expect(viaFacade.content).toBe('unified answer');
    expect(viaEngine.response.content).toBe('unified answer');
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it('resolves the route late on every entrypoint (no provider frozen at composition)', () => {
    process.env.LLM_PROVIDER = 'openrouter';
    const root = getRuntimeCompositionRoot('late-binding');
    const before = root.getLlmRuntimeService().resolveRoute();
    expect(before.providerId).toBe('openrouter');

    process.env.LLM_PROVIDER = 'groq';
    const after = root.getLlmRuntimeService().resolveRoute();
    expect(after.providerId).toBe('groq');
    expect(after.providerId).not.toBe(before.providerId);
  });

  it('never exposes credential material in diagnostics', () => {
    process.env.OPENROUTER_API_KEY = 'test-key-1234567890';
    const root = getRuntimeCompositionRoot('diagnostics');
    const diagnostics = JSON.stringify(root.describeRuntime());
    expect(diagnostics).not.toContain('test-key-1234567890');
    expect(diagnostics).toContain('engineInstanceId');
  });

  it('keeps gateway and agent-run wiring on the shared engine through bootstrap-shaped deps', async () => {
    const chat = jest.fn().mockResolvedValue({ content: 'gateway answer', toolCalls: [], finishReason: 'stop' });
    jest.spyOn(ProviderFactory, 'create').mockReturnValue(asPartial({ chat }));
    process.env.LLM_PROVIDER = 'openrouter';
    process.env.OPENROUTER_API_KEY = 'test-key-1234567890';

    const root = getRuntimeCompositionRoot('bootstrap');
    const gatewayRuntime = root.getLlmRuntimeService();
    const agentRuntime: LlmRuntimeService = root.getLlmRuntimeService();
    expect(gatewayRuntime.instanceId).toBe(agentRuntime.instanceId);

    const result = await gatewayRuntime.chatDetailed([{ role: 'user', content: 'hi' }], undefined, {
      providerName: 'openrouter',
    });
    expect(result.providerName).toBe('openrouter');
  });
});
