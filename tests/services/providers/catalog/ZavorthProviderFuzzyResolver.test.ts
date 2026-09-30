import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';

import {
  ZavorthProviderFuzzyResolver,
  deriveApiKeyEnvNameFromId,
} from '../../../../src/services/providers/catalog/ZavorthProviderFuzzyResolver.js';
import type { RegisteredProvider } from '../../../../src/services/providers/catalog/ProviderCatalogRegistry.js';
import { logger } from '../../../../src/logger.js';

/** Real registry entry shape for nvidia (id-derived env key NVIDIA_API_KEY). */
function nvidiaFixture(overrides: Partial<RegisteredProvider> = {}): RegisteredProvider {
  return {
    id: 'nvidia',
    name: 'NVIDIA',
    category: 'cloud',
    envKey: 'NVIDIA_API_KEY',
    protocol: 'openai_compatible',
    runtimeSupported: true,
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    custom: false,
    ...overrides,
  };
}

describe('ZavorthProviderFuzzyResolver resolution-time transparency', () => {
  let warnSpy: jest.Spied<typeof logger.warn>;
  let warnMessages: string[];

  beforeEach(() => {
    warnMessages = [];
    warnSpy = jest.spyOn(logger, 'warn').mockImplementation((message) => {
      warnMessages.push(String(message));
    });
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('warns on a fuzzy auto-select with typed id, routed id, score and credential env name', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    const match = resolver.resolveProviderInput('nvidia2');

    expect(match.matchKind).toBe('fuzzy_alias');
    expect(match.provider?.id).toBe('nvidia');
    expect(match.matchScore).toBeGreaterThan(0.8);
    const reroute = warnMessages.find((m) => m.includes('re-routed'));
    expect(reroute).toBeDefined();
    expect(reroute).toContain('"nvidia2"');
    expect(reroute).toContain('"nvidia"');
    expect(reroute).toContain('0.86');
    expect(reroute).toContain('NVIDIA_API_KEY');
  });

  it('warns that the credential env diverges from the typed id pattern', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    resolver.resolveProviderInput('nvidia2');

    const divergence = warnMessages.find((m) => m.includes('api-key env divergence'));
    expect(divergence).toBeDefined();
    expect(divergence).toContain('expected NVIDIA2_API_KEY');
    expect(divergence).toContain('reads NVIDIA_API_KEY');
  });

  it('does not warn on exact id matches', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    const match = resolver.resolveProviderInput('nvidia');
    expect(match.matchKind).toBe('exact_id');
    expect(warnMessages).toHaveLength(0);
  });

  it('announces one re-route warn per typed/resolved pair, not per resolution', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    resolver.resolveProviderInput('nvidia2');
    const afterFirst = warnMessages.length;
    resolver.resolveProviderInput('nvidia2');
    expect(warnMessages.length).toBe(afterFirst);
    expect(afterFirst).toBeGreaterThanOrEqual(2);
  });

  it('keeps auto-selecting on high confidence (behavior unchanged)', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    const match = resolver.resolveProviderInput('nvidia2');
    expect(match.provider?.id).toBe('nvidia');
    expect(match.provider?.envKey).toBe('NVIDIA_API_KEY');
  });

  it('derives the id-implied credential env name under the registry convention', () => {
    expect(deriveApiKeyEnvNameFromId('nvidia2')).toBe('NVIDIA2_API_KEY');
    expect(deriveApiKeyEnvNameFromId('my-provider')).toBe('MY_PROVIDER_API_KEY');
    expect(deriveApiKeyEnvNameFromId('')).toBe('');
  });
});

describe('ZavorthProviderFuzzyResolver.suggestCloseProviderId (registration-time typo query)', () => {
  beforeEach(() => {
    jest.spyOn(logger, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('flags a near-miss registration id with the clear winner it resembles', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    const close = resolver.suggestCloseProviderId('nivida-2');
    expect(close?.id).toBe('nvidia');
    expect(close?.score).toBeGreaterThan(0.6);
    expect(close?.score).toBeLessThan(1);
  });

  it('returns null for an exact existing id (not a typo)', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    expect(resolver.suggestCloseProviderId('nvidia')).toBeNull();
  });

  it('returns null when no clear winner exists', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    expect(resolver.suggestCloseProviderId('zzqxwv-nonsense')).toBeNull();
  });

  it('is a pure query: no re-route warnings are emitted', () => {
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    resolver.suggestCloseProviderId('nivida-2');
    expect(warnSpy).not.toHaveBeenCalled();
  });
});

describe('Two-Tier Semantic Provider Resolver & Clean Code verification', () => {
  it('resolves deterministic aliases without fragile regex heuristics', () => {
    const customFixture = {
      id: 'openai_compatible',
      name: 'OpenAI Compatible',
      category: 'cloud' as const,
      envKey: 'OPENAI_COMPATIBLE_API_KEY',
      protocol: 'openai_compatible' as const,
      runtimeSupported: true,
      baseUrl: 'https://api.example.com',
      custom: false,
    };
    const resolver = new ZavorthProviderFuzzyResolver(() => [customFixture]);
    const match = resolver.resolveProviderInput('openai-compatible');

    expect(match.matchKind).toBe('fuzzy_alias');
    expect(match.provider?.id).toBe('openai_compatible');
  });

  it('resolves slash syntax directly (provider/model format)', () => {
    const resolver = new ZavorthProviderFuzzyResolver(() => [nvidiaFixture()]);
    const match = resolver.resolveProviderInput('nvidia/deepseek-ai/deepseek-r1');

    expect(match.matchKind).toBe('slash_syntax');
    expect(match.provider?.id).toBe('nvidia');
    expect(match.requestedModel).toBe('deepseek-ai/deepseek-r1');
  });
});
