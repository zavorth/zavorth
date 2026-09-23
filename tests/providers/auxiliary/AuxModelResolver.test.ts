import { resolveAuxModel } from '../../../src/providers/auxiliary/AuxModelResolver.js';
import { DynamicModelCatalogService } from '../../../src/services/providers/catalog/DynamicModelCatalogService.js';

describe('resolveAuxModel', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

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

    it('falls back to the typed vision model for the env provider', () => {
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'openai' },
        cheapestModelFor: () => null,
      });
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'openai', modelId: 'gpt-4o' },
        source: 'typed-fallback',
      });
    });

    it('uses the cheapest catalog model when the typed table misses', () => {
      const cheapestModelFor = jest.fn().mockReturnValue('cheap-vision');
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
        cheapestModelFor,
      });
      expect(cheapestModelFor).toHaveBeenCalledWith('custom-llm', 'vision');
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'custom-llm', modelId: 'cheap-vision' },
        source: 'cheapest-catalog',
      });
    });

    it('fails with env-provider-without-model when nothing resolves', () => {
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
        cheapestModelFor: () => null,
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

    it('discovers the provider and uses the typed vision model', () => {
      const resolution = resolveAuxModel('vision', {
        env: {},
        findProvider: () => ({ id: 'anthropic' }),
        cheapestModelFor: () => null,
      });
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'anthropic', modelId: 'claude-3-5-sonnet-latest' },
        source: 'typed-fallback',
      });
    });

    it('fails with no-provider when discovery returns null', () => {
      const resolution = resolveAuxModel('vision', {
        env: {},
        findProvider: () => null,
      });
      expect(resolution).toEqual({ ok: false, reason: 'no-provider' });
    });

    it('fails with provider-without-model when typed and cheapest both miss', () => {
      const resolution = resolveAuxModel('vision', {
        env: {},
        findProvider: () => ({ id: 'custom-llm' }),
        typedFallbackFor: () => null,
        cheapestModelFor: () => null,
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

    it('falls back to the cheapest catalog model for the env provider', () => {
      const cheapestModelFor = jest.fn().mockReturnValue('cheap-title');
      const resolution = resolveAuxModel('title', {
        env: { ZAVORTH_TITLE_PROVIDER: 'openai' },
        cheapestModelFor,
      });
      expect(cheapestModelFor).toHaveBeenCalledWith('openai', 'title');
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'openai', modelId: 'cheap-title' },
        source: 'cheapest-catalog',
      });
    });

    it('does not consult the vision typed table for generic tasks', () => {
      const resolution = resolveAuxModel('title', {
        env: { ZAVORTH_TITLE_PROVIDER: 'openai' },
        cheapestModelFor: () => 'cheap-title',
      });
      expect(resolution).toEqual({
        ok: true,
        target: { providerId: 'openai', modelId: 'cheap-title' },
        source: 'cheapest-catalog',
      });
    });

    it('fails with no-provider when no env is configured', () => {
      const cheapestModelFor = jest.fn();
      const resolution = resolveAuxModel('title', { env: {}, cheapestModelFor });
      expect(resolution).toEqual({ ok: false, reason: 'no-provider' });
      expect(cheapestModelFor).not.toHaveBeenCalled();
    });
  });

  describe('default cheapest fallback', () => {
    it('asks the dynamic catalog with requireVision for vision tasks', () => {
      const spy = jest
        .spyOn(DynamicModelCatalogService, 'resolveAuxModelId')
        .mockReturnValue('cheap-vision');
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
      });
      expect(spy).toHaveBeenCalledWith('custom-llm', { requireVision: true });
      expect(resolution).toMatchObject({
        ok: true,
        target: { modelId: 'cheap-vision' },
        source: 'cheapest-catalog',
      });
    });

    it('treats a throwing catalog (empty cache) as no cheapest model', () => {
      const spy = jest
        .spyOn(DynamicModelCatalogService, 'loadCatalog')
        .mockImplementation(() => {
          throw new Error('catalog empty');
        });
      const resolution = resolveAuxModel('vision', {
        env: { ZAVORTH_VISION_PROVIDER: 'custom-llm' },
      });
      expect(spy).toHaveBeenCalled();
      expect(resolution).toEqual({
        ok: false,
        reason: 'env-provider-without-model',
        providerId: 'custom-llm',
      });
    });
  });
});
