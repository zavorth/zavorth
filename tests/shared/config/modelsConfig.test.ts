import { afterEach, describe, expect, it } from '@jest/globals';
import {
  ProviderModelRequiredError,
  getLiveProviderDefaults,
  getModelForProvider,
} from '../../../src/shared/config/sections/modelsConfig.js';

describe('modelsConfig provider model resolution', () => {
  const originalGeminiModel = process.env.GEMINI_MODEL;
  const originalLiveGeminiModel = process.env.ZAVORTH_LIVE_GEMINI_MODEL;
  const originalProvider = process.env.ZAVORTH_LLM_PROVIDER;
  const originalModelId = process.env.ZAVORTH_MODEL_ID;

  afterEach(() => {
    if (originalGeminiModel === undefined) {
      delete process.env.GEMINI_MODEL;
    } else {
      process.env.GEMINI_MODEL = originalGeminiModel;
    }
    if (originalLiveGeminiModel === undefined) {
      delete process.env.ZAVORTH_LIVE_GEMINI_MODEL;
    } else {
      process.env.ZAVORTH_LIVE_GEMINI_MODEL = originalLiveGeminiModel;
    }
    if (originalProvider === undefined) {
      delete process.env.ZAVORTH_LLM_PROVIDER;
    } else {
      process.env.ZAVORTH_LLM_PROVIDER = originalProvider;
    }
    if (originalModelId === undefined) {
      delete process.env.ZAVORTH_MODEL_ID;
    } else {
      process.env.ZAVORTH_MODEL_ID = originalModelId;
    }
  });

  it('returns the model declared by the provider manifest', () => {
    delete process.env.GEMINI_MODEL;
    expect(getModelForProvider('gemini')).toBe('gemini-2.5-flash');
  });

  it('keeps an explicit environment pin as the highest-priority source', () => {
    process.env.GEMINI_MODEL = 'gemini-custom-pin';
    expect(getModelForProvider('gemini')).toBe('gemini-custom-pin');
  });

  it('honors the explicit operator provider and model pair for the configured provider', () => {
    process.env.ZAVORTH_LLM_PROVIDER = 'gemini';
    process.env.ZAVORTH_MODEL_ID = 'gemini-2.5-flash';
    expect(getModelForProvider('gemini')).toBe('gemini-2.5-flash');
  });

  it('fails closed instead of inventing a model', () => {
    expect(() => getModelForProvider('definitely-not-a-provider')).toThrow(ProviderModelRequiredError);
    try {
      getModelForProvider('definitely-not-a-provider');
    } catch (error) {
      expect((error as ProviderModelRequiredError).code).toBe('MODEL_REQUIRED');
      expect((error as ProviderModelRequiredError).providerId).toBe('definitely-not-a-provider');
    }
  });

  it('never returns the legacy auto sentinel', () => {
    try {
      const model = getModelForProvider('definitely-not-a-provider');
      expect(model).not.toBe('auto');
    } catch (error) {
      expect(error).toBeInstanceOf(ProviderModelRequiredError);
    }
  });

  it('resolves live provider defaults from the manifest', () => {
    delete process.env.ZAVORTH_LIVE_GEMINI_MODEL;
    expect(getLiveProviderDefaults('gemini')).toEqual({ model: 'gemini-2.5-flash' });
  });
});
