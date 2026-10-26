import { describe, it, expect } from '@jest/globals';

import { orderProviderModelAttempts } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { ZavorthLlmTranslationBridge } from '../../../../../src/i18n/localization/ZavorthLlmTranslationBridge.js';
import {
  ZavorthLlmRuntimeService,
  type ZavorthLlmCallOptions,
  type ZavorthLlmSynthesisResult,
} from '../../../../../src/domain/providers/application/services/ZavorthLlmRuntimeService.js';

/** Deterministic runtime seam: captures the route options the bridge forced. */
class OptionsCapturingRuntime extends ZavorthLlmRuntimeService {
  public lastOptions: ZavorthLlmCallOptions | undefined;

  public constructor(private readonly reportedModelName: string | null) {
    super();
  }

  public override async synthesize(
    _systemPrompt: string,
    _userContent: string,
    options?: ZavorthLlmCallOptions,
  ): Promise<ZavorthLlmSynthesisResult> {
    this.lastOptions = options;
      return {
        content: 'ok',
        providerName: 'kimi',
        modelName: options?.modelName ?? this.reportedModelName,
        inputTokens: 0,
        outputTokens: 0,
      };
  }
}

describe('orderProviderModelAttempts (primary-hop honest precedence)', () => {
  it('attempts the user-stack pin before the provider default on the primary hop', () => {
    const attempts = orderProviderModelAttempts({
      isPrimaryHop: true,
      requestModelName: null,
      resolvedDefaultModelName: 'provider-default',
      secondaryModelId: null,
      hopModels: ['moonshotai/kimi-k3'],
    });
    expect(attempts).toEqual(['moonshotai/kimi-k3', 'provider-default']);
  });

  it('puts the explicit request model first when one is provided', () => {
    const attempts = orderProviderModelAttempts({
      isPrimaryHop: true,
      requestModelName: 'moonshotai/kimi-k3',
      resolvedDefaultModelName: 'provider-default',
      secondaryModelId: null,
      hopModels: ['moonshotai/kimi-k3'],
    });
    expect(attempts[0]).toBe('moonshotai/kimi-k3');
    expect(attempts).not.toContain('provider-default');
  });

  it('falls back to the provider default for an unpinned primary hop', () => {
    const attempts = orderProviderModelAttempts({
      isPrimaryHop: true,
      requestModelName: null,
      resolvedDefaultModelName: 'provider-default',
      secondaryModelId: null,
      hopModels: [null],
    });
    expect(attempts).toEqual(['provider-default']);
  });

  it('queues pin, then default, then the user secondary model on the primary hop', () => {
    const attempts = orderProviderModelAttempts({
      isPrimaryHop: true,
      requestModelName: null,
      resolvedDefaultModelName: 'provider-default',
      secondaryModelId: 'secondary-model',
      hopModels: ['pinned-model'],
    });
    expect(attempts).toEqual(['pinned-model', 'provider-default', 'secondary-model']);
  });

  it('never lets an unpinned fallback hop inherit the primary provider model', () => {
    const attempts = orderProviderModelAttempts({
      isPrimaryHop: false,
      requestModelName: 'explicit-primary-model',
      resolvedDefaultModelName: 'fallback-default',
      secondaryModelId: null,
      hopModels: [null],
    });
    expect(attempts).toEqual(['fallback-default']);
  });

  it('keeps a pinned fallback hop model ahead of that provider default', () => {
    const attempts = orderProviderModelAttempts({
      isPrimaryHop: false,
      requestModelName: 'explicit-primary-model',
      resolvedDefaultModelName: 'fallback-default',
      secondaryModelId: null,
      hopModels: ['fallback-pinned-model'],
    });
    expect(attempts[0]).toBe('fallback-pinned-model');
  });
});

describe('ZavorthLlmTranslationBridge explicit model forcing', () => {
  it('forces the requested model into the route options so no default preempts it', async () => {
    const runtime = new OptionsCapturingRuntime('some-provider-default');
    const bridge = new ZavorthLlmTranslationBridge(undefined, 'moonshotai/kimi-k3', runtime);

    await bridge.completePrompt('translate this');

    expect(runtime.lastOptions?.modelName).toBe('moonshotai/kimi-k3');
    expect(bridge.getLastRoute()).toEqual({
      providerName: 'kimi',
      modelName: 'moonshotai/kimi-k3',
      calls: 1,
    });
  });

  it('leaves the route unpinned when no model was requested (provider default governs)', async () => {
    const runtime = new OptionsCapturingRuntime(null);
    const bridge = new ZavorthLlmTranslationBridge(undefined, undefined, runtime);

    await bridge.completePrompt('translate this');

    expect(runtime.lastOptions?.modelName).toBeUndefined();
    expect(bridge.getLastRoute()).toEqual({ providerName: 'kimi', calls: 1 });
  });
});
