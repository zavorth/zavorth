import { LLMRouterService, type ModelProfile } from '../../../../../src/domain/providers/infrastructure/adapters/LLMRouterService';

function makeProfile(overrides: Partial<ModelProfile> & { id: string }): ModelProfile {
  return {
    provider: 'test-provider',
    model: overrides.id,
    capabilities: ['chat'],
    cost_per_1k_input: 0.001,
    cost_per_1k_output: 0.002,
    max_context_tokens: 128000,
    supports_streaming: true,
    supports_vision: false,
    supports_function_calling: true,
    reasoning_effort: 'medium',
    latency_tier: 'medium',
    quality_tier: 'standard',
    ...overrides,
  };
}

const FRONTIER_CODER: ModelProfile = makeProfile({
  id: 'test-frontier-coder',
  provider: 'prov-alpha',
  capabilities: ['chat', 'code', 'reasoning', 'vision'],
  quality_tier: 'frontier',
  latency_tier: 'medium',
});

const PREMIUM_CODER: ModelProfile = makeProfile({
  id: 'test-premium-coder',
  provider: 'prov-beta',
  capabilities: ['chat', 'code', 'reasoning'],
  quality_tier: 'premium',
  latency_tier: 'fast',
});

const STANDARD_CHAT: ModelProfile = makeProfile({
  id: 'test-standard-chat',
  provider: 'prov-gamma',
  capabilities: ['chat'],
  quality_tier: 'standard',
  latency_tier: 'fast',
});

const BASIC_FAST: ModelProfile = makeProfile({
  id: 'test-basic-fast',
  provider: 'prov-delta',
  capabilities: ['chat'],
  quality_tier: 'basic',
  latency_tier: 'fast',
});

const VISION_MODEL: ModelProfile = makeProfile({
  id: 'test-vision-model',
  provider: 'prov-epsilon',
  capabilities: ['chat', 'vision'],
  quality_tier: 'frontier',
});

const AUDIO_MODEL: ModelProfile = makeProfile({
  id: 'test-audio-model',
  provider: 'prov-zeta',
  capabilities: ['chat', 'audio'],
  quality_tier: 'premium',
});

function routerWithFixtures(): LLMRouterService {
  const service = new LLMRouterService();
  for (const profile of [FRONTIER_CODER, PREMIUM_CODER, STANDARD_CHAT, BASIC_FAST, VISION_MODEL, AUDIO_MODEL]) {
    service.addModelProfile(profile);
  }
  return service;
}

describe('LLMRouterService', () => {
  let service: LLMRouterService;

  describe('route() by characteristics', () => {
    beforeEach(() => {
      service = routerWithFixtures();
    });

    it('routes code_generation to frontier tier', () => {
      const result = service.route('code_generation');
      expect(result.provider).toBe('prov-alpha');
      expect(result.max_tokens).toBe(8192);
      expect(result.reasoning_effort).toBe('high');
    });

    it('routes chat to standard tier', () => {
      const result = service.route('chat');
      expect(result.provider).toBe('prov-gamma');
      expect(result.max_tokens).toBe(4096);
      expect(result.reasoning_effort).toBe('low');
    });

    it('routes code_review to premium tier', () => {
      const result = service.route('code_review');
      expect(result.provider).toBe('prov-beta');
    });

    it('routes reasoning to frontier tier', () => {
      const result = service.route('reasoning');
      expect(result.provider).toBe('prov-alpha');
      expect(result.reasoning_effort).toBe('high');
    });

    it('routes vision only to models with vision capability', () => {
      const result = service.route('vision');
      expect(['prov-alpha', 'prov-epsilon']).toContain(result.provider);
    });

    it('routes audio only to models with audio capability', () => {
      const result = service.route('audio');
      expect(result.provider).toBe('prov-zeta');
    });

    it('when all vision models are excluded, vision task fails closed', () => {
      expect(() => service.route('vision', { exclude_providers: ['prov-alpha', 'prov-epsilon'] })).toThrow(/No model satisfies/);
    });

    it('routes fast_answer to basic tier', () => {
      const result = service.route('fast_answer');
      expect(result.provider).toBe('prov-delta');
      expect(result.max_tokens).toBe(1024);
    });

    it('falls back to chat rule for unknown task types', () => {
      const result = service.route('unknown_task_xyz');
      expect(result.provider).toBe('prov-gamma');
    });

    it('includes estimated_cost in result', () => {
      const result = service.route('chat');
      expect(result.estimated_cost).toBeGreaterThanOrEqual(0);
    });

    it('includes reason with tier preference order', () => {
      const result = service.route('code_generation');
      expect(result.reason).toContain('code_generation');
      expect(result.reason).toContain('frontier');
    });

    it('includes fallback_chain', () => {
      const result = service.route('code_generation');
      expect(Array.isArray(result.fallback_chain)).toBe(true);
      expect(result.fallback_chain.length).toBeGreaterThan(0);
    });

    it('fallback_chain respects tier preference order', () => {
      const result = service.route('code_generation');
      expect(result.fallback_chain[0]).toBe('test-premium-coder');
    });

    it('routes with prefer_speed option', () => {
      const result = service.route('chat', { prefer_speed: true });
      expect(result).toBeDefined();
      expect(result.provider).toBeDefined();
    });

    it('routes with prefer_quality option', () => {
      const result = service.route('chat', { prefer_quality: true });
      expect(result).toBeDefined();
    });

    it('routes with context_tokens_needed', () => {
      const result = service.route('chat', { context_tokens_needed: 50000 });
      expect(result).toBeDefined();
    });
  });

  describe('route() fail-closed behavior', () => {
    it('throws when no profiles are registered', () => {
      const empty = new LLMRouterService();
      expect(() => empty.route('chat')).toThrow(/No model satisfies/);
    });

    it('throws when required capability matches nothing', () => {
      const svc = routerWithFixtures();
      expect(() => svc.route('chat', { required_capabilities: ['telepathy'] })).toThrow(/No model satisfies/);
    });

    it('throws when all providers are excluded', () => {
      const svc = routerWithFixtures();
      expect(() => svc.route('chat', {
        exclude_providers: ['prov-alpha', 'prov-beta', 'prov-gamma', 'prov-delta', 'prov-epsilon', 'prov-zeta'],
      })).toThrow(/No model satisfies/);
    });

    it('does not silently route vision task to non-vision model', () => {
      const svc = routerWithFixtures();
      expect(() => svc.route('vision', { exclude_providers: ['prov-alpha', 'prov-epsilon'] })).toThrow(/No model satisfies/);
    });

    it('error message lists the constraints', () => {
      const svc = routerWithFixtures();
      try {
        svc.route('chat', { required_capabilities: ['telepathy'] });
        throw new Error('should have thrown');
      } catch (e) {
        expect((e as Error).message).toContain('telepathy');
      }
    });
  });

  describe('route with provider exclusion', () => {
    it('excludes a provider from routing', () => {
      service = routerWithFixtures();
      const result = service.route('code_generation', { exclude_providers: ['prov-alpha'] });
      expect(result.provider).toBe('prov-beta');
    });

    it('excludes multiple providers', () => {
      service = routerWithFixtures();
      const result = service.route('chat', { exclude_providers: ['prov-gamma', 'prov-delta'] });
      expect(result.provider).not.toBe('prov-gamma');
      expect(result.provider).not.toBe('prov-delta');
    });
  });

  describe('routeForTask()', () => {
    beforeEach(() => {
      service = routerWithFixtures();
    });

    it('routes code description to code_generation (frontier)', () => {
      const result = service.routeForTask('Write a function to parse JSON');
      expect(result.provider).toBe('prov-alpha');
    });

    it('routes reasoning description with high effort', () => {
      const result = service.routeForTask('Analyze this logical argument');
      expect(result.reasoning_effort).toBe('high');
    });

    it('routes vision description to a vision-capable model only', () => {
      const result = service.routeForTask('Describe this image for me');
      const visionCapable = ['prov-alpha', 'prov-epsilon'];
      expect(visionCapable).toContain(result.provider);
    });

    it('does not route vision to models without the capability', () => {
      const result = service.routeForTask('Describe this image for me');
      expect(result.provider).not.toBe('prov-beta');
      expect(result.provider).not.toBe('prov-gamma');
      expect(result.provider).not.toBe('prov-delta');
    });

    it('falls back to chat for unmatched descriptions', () => {
      const result = service.routeForTask('random unrelated text');
      expect(result.provider).toBe('prov-gamma');
    });
  });

  describe('strategies', () => {
    it('cost-optimized sorts within tier preference', () => {
      const svc = new LLMRouterService({ strategy: 'cost-optimized' });
      for (const profile of [
        makeProfile({ id: 'cheap-frontier', provider: 'prov-a', quality_tier: 'frontier', capabilities: ['chat', 'code'], cost_per_1k_input: 0.001, cost_per_1k_output: 0.002 }),
        makeProfile({ id: 'expensive-frontier', provider: 'prov-b', quality_tier: 'frontier', capabilities: ['chat', 'code'], cost_per_1k_input: 0.05, cost_per_1k_output: 0.1 }),
      ]) {
        svc.addModelProfile(profile);
      }
      const result = svc.route('code_generation');
      expect(result.model).toBe('cheap-frontier');
    });

    it('round-robin rotates between candidates', () => {
      const svc = new LLMRouterService({ strategy: 'round-robin' });
      for (const profile of [
        makeProfile({ id: 'rr-a', provider: 'prov-a', quality_tier: 'frontier', capabilities: ['chat', 'code'] }),
        makeProfile({ id: 'rr-b', provider: 'prov-b', quality_tier: 'frontier', capabilities: ['chat', 'code'] }),
      ]) {
        svc.addModelProfile(profile);
      }
      const first = svc.route('code_generation');
      const second = svc.route('code_generation');
      expect(new Set([first.model, second.model]).size).toBe(2);
    });
  });

  describe('addModelProfile', () => {
    it('registers a profile that becomes routable', () => {
      service = new LLMRouterService();
      service.addModelProfile(makeProfile({ id: 'solo-model', provider: 'solo-prov', quality_tier: 'frontier', capabilities: ['chat', 'code'] }));
      const result = service.route('code_generation');
      expect(result.model).toBe('solo-model');
    });
  });

  describe('importFromDynamicCatalog', () => {
    it('imports catalog models as routable profiles', () => {
      service = new LLMRouterService();
      const catalog = new Map([
        ['testprov', {
          id: 'testprov',
          name: 'Test Provider',
          models: {
            'model-a': {
              id: 'model-a',
              name: 'Model A',
              reasoning: true,
              tool_call: true,
              attachment: true,
              structured_output: true,
              cost: { input: 0.001, output: 0.002 },
              limit: { context: 200000, output: 8192 },
            },
          },
        }],
      ]);
      const { imported } = service.importFromDynamicCatalog(catalog as never);
      expect(imported).toBe(1);

      const visionResult = service.route('vision');
      expect(visionResult.provider).toBe('testprov');
      expect(visionResult.model).toBe('model-a');
    });

    it('does not overwrite existing profiles', () => {
      service = new LLMRouterService();
      service.addModelProfile(makeProfile({ id: 'testprov:model-a', provider: 'testprov', quality_tier: 'frontier' }));
      const catalog = new Map([
        ['testprov', {
          id: 'testprov',
          name: 'Test Provider',
          models: { 'model-a': { id: 'model-a', name: 'Model A' } },
        }],
      ]);
      const { imported, skipped } = service.importFromDynamicCatalog(catalog as never);
      expect(imported).toBe(0);
      expect(skipped).toBe(1);
    });
  });

  describe('normalizeTaskType', () => {
    it('maps descriptions to known task types', () => {
      service = routerWithFixtures();
      const result = service.routeForTask('please summarize this article');
      expect(result.max_tokens).toBe(2048);
    });
  });
});
