import { resolveAuxModel } from '../../../src/domain/providers/infrastructure/auxiliary/AuxModelResolver.js';
import { type SelectionRequest, type SelectionResult } from '../../../src/domain/providers/infrastructure/selection/types.js';

function engineHit(providerId: string, modelId: string): SelectionResult {
  return {
    task: 'vision',
    strategy: 'cheapest',
    source: 'engine',
    winner: {
      providerId,
      modelId,
      costInput: 1,
      costOutput: 2,
      freshnessDays: null,
      historyRate: null,
      tombstoned: false,
      capabilities: { attachment: true, reasoning: false, toolCall: false, tags: [] },
      apiKeyEnvs: [],
      score: 1,
    },
    ranked: [],
    explanation: [],
    warnings: [],
  };
}

function engineMiss(): SelectionResult {
  return {
    task: 'vision',
    strategy: 'cheapest',
    source: 'none',
    winner: null,
    ranked: [],
    explanation: [],
    warnings: ['no eligible candidates'],
    error: { code: 'NO_CANDIDATES', message: 'no eligible candidates' },
  };
}

describe('resolveAuxModel', () => {
  describe('vision task', () => {
    it('uses the explicit env provider and model', () => {
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'Gemini', ZAVORTH_VISION_MODEL: 'gemini-2.5-flash' },
      });
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'gemini', modelId: 'gemini-2.5-flash' },
        source: 'env',
      });
    });

    it('asks the selection engine with cheapest strategy and attachment requirement', () => {
      const selectModel = jest.fn().mockReturnValue(engineHit('openai', 'cheap-vision'));
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'openai' },
        selectModel,
      });
      expect(selectModel).toHaveBeenCalledWith(
        expect.objectContaining({
          task: 'vision',
          providerId: 'openai',
          strategy: 'cheapest',
          require: { attachment: true },
        }),
      );
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'openai', modelId: 'cheap-vision' },
        source: 'engine',
      });
    });

    it('uses an engine pick when the env provider has no catalog entry shortcut', () => {
      const selectModel = jest.fn().mockReturnValue(engineHit('custom-llm', 'cheap-vision'));
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
        selectModel,
      });
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'custom-llm', modelId: 'cheap-vision' },
        source: 'engine',
      });
    });

    it('fails with env-provider-without-model when the engine finds nothing', () => {
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
        selectModel: () => engineMiss(),
      });
      expect(resolution).toEqual({
        ok: false,
        reason: 'env-provider-without-model',
        providerId: 'custom-llm',
      });
    });

    it('uses the env model with provider discovery when provider env is absent', () => {
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_MODEL: 'custom-vision' },
        findProvider: () => ({ id: 'anthropic' }),
      });
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'anthropic', modelId: 'custom-vision' },
        source: 'env',
      });
    });

    it('discovers the provider and selects via the engine', () => {
      const selectModel = jest.fn().mockReturnValue(engineHit('anthropic', 'claude-cheap'));
      const resolution = resolveAuxModel('vision', {
        env: {},
        findProvider: () => ({ id: 'anthropic' }),
        selectModel,
      });
      expect(selectModel).toHaveBeenCalledWith(
        expect.objectContaining({ providerId: 'anthropic', task: 'vision' }),
      );
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'anthropic', modelId: 'claude-cheap' },
        source: 'engine',
      });
    });

    it('fails with no-provider when discovery returns null', () => {
      const resolution = resolveAuxModel('vision', {
        env: {},
        findProvider: () => null,
      });
      expect(resolution).toEqual({ ok: false, reason: 'no-provider' });
    });

    it('fails with provider-without-model when the engine returns no winner', () => {
      const resolution = resolveAuxModel('vision', {
        env: {},
        findProvider: () => ({ id: 'custom-llm' }),
        selectModel: () => engineMiss(),
      });
      expect(resolution).toEqual({
        ok: false,
        reason: 'provider-without-model',
        providerId: 'custom-llm',
      });
    });
  });

  describe('generic task (title)', () => {
    it('uses the explicit env provider and model', () => {
      const resolution = resolveAuxModel('title', {
        env: { ZAVORTH_TITLE_PROVIDER: 'openai', ZAVORTH_TITLE_MODEL: 'gpt-4o-mini' },
      });
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'openai', modelId: 'gpt-4o-mini' },
        source: 'env',
      });
    });

    it('falls back to the selection engine for the env provider', () => {
      const selectModel = jest.fn().mockReturnValue(engineHit('openai', 'cheap-title'));
      const resolution = resolveAuxModel('title', {
        env: { ZAVORTH_TITLE_PROVIDER: 'openai' },
        selectModel,
      });
      expect(selectModel).toHaveBeenCalledWith(
        expect.objectContaining({
          task: 'title',
          providerId: 'openai',
          strategy: 'cheapest',
        }),
      );
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'openai', modelId: 'cheap-title' },
        source: 'engine',
      });
    });

    it('does not require attachment for generic tasks', () => {
      const selectModel = jest.fn().mockReturnValue(engineHit('openai', 'cheap-title'));
      resolveAuxModel('title', {
        env: { ZAVORTH_TITLE_PROVIDER: 'openai' },
        selectModel,
      });
      const request = selectModel.mock.calls[0]?.[0] as SelectionRequest;
      expect(request.require).toBeUndefined();
    });

    it('fails with no-provider when no env is configured', () => {
      const selectModel = jest.fn();
      const resolution = resolveAuxModel('title', { env: {}, selectModel });
      expect(resolution).toEqual({ ok: false, reason: 'no-provider' });
      expect(selectModel).not.toHaveBeenCalled();
    });
  });

  describe('default engine selection', () => {
    it('maps a catalog-unavailable engine result to env-provider-without-model', () => {
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
        selectModel: () => ({
          ...engineMiss(),
          error: { code: 'CATALOG_UNAVAILABLE', message: 'catalog empty' },
        }),
      });
      expect(resolution).toEqual({
        ok: false,
        reason: 'env-provider-without-model',
        providerId: 'custom-llm',
      });
    });
  });
});
