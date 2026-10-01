import { EphemeralBreakpointStrategy } from '../../../src/domain/providers/infrastructure/adapters/cache/EphemeralBreakpointStrategy.js';
import { FrozenPrefixStrategy } from '../../../src/domain/providers/infrastructure/adapters/cache/FrozenPrefixStrategy.js';
import { PassThroughStrategy } from '../../../src/domain/providers/infrastructure/adapters/cache/PassThroughStrategy.js';
import {
  UniversalPromptCacheOptimizerService,
  DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY,
} from '../../../src/domain/providers/application/services/UniversalPromptCacheOptimizerService.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

describe('Prompt Cache Strategies and Universal Optimizer', () => {
  const sampleTools: ToolDefinition[] = [
    {
      name: 'write_file',
      description: 'Writes code to file',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: 'Content to write' },
          path: { type: 'string', description: 'Target path' },
        },
        required: ['path', 'content'],
      },
    },
    {
      name: 'read_file',
      description: 'Reads code from file',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Target path' },
        },
        required: ['path'],
      },
    },
  ];

  describe('EphemeralBreakpointStrategy', () => {
    it('sorts tools alphabetically and injects cacheBreakpoint on system prompt', () => {
      const strategy = new EphemeralBreakpointStrategy();

      const result = strategy.optimize({
        tierA_systemInstruction: 'You are an AI assistant.',
        tierB_canonicalTools: sampleTools,
        tierD_conversationHistory: [
          { role: 'user', content: 'Hello' },
          { role: 'assistant', content: 'Hi there' },
        ],
        tierE_ephemeralTurn: { role: 'user', content: 'What is 2+2?' },
      });

      expect(result.strategyKind).toBe('ephemeral-breakpoint');
      expect(result.messages[0].role).toBe('system');
      expect(result.messages[0].cacheBreakpoint).toBe(true);
      // Tools must be sorted alphabetically: read_file before write_file
      expect(result.tools?.[0].name).toBe('read_file');
      expect(result.tools?.[1].name).toBe('write_file');
      expect(result.cacheControlPoints).toBeGreaterThanOrEqual(1);
    });

    it('selects ONLY from structured capability data — provider names never match', () => {
      const strategy = new EphemeralBreakpointStrategy();
      // Data-driven match: real cache support + registry-resolved strategy kind.
      expect(strategy.supports({ supportsPromptCache: true, cacheStrategy: 'ephemeral-breakpoint' })).toBe(true);
      // No real cache support: never annotate.
      expect(strategy.supports({ supportsPromptCache: false, cacheStrategy: 'ephemeral-breakpoint' })).toBe(false);
      expect(strategy.supports({})).toBe(false);
      // Provider-name strings are NOT a selection signal (no hardcoded vendor).
      expect(strategy.supports({ provider: 'anthropic' })).toBe(false);
      expect(strategy.supports({ provider: 'some-claude-like-vendor' })).toBe(false);
    });
  });

  describe('FrozenPrefixStrategy', () => {
    it('produces byte-stable canonicalized tool schemas and sorted keys for KV cache reuse', () => {
      const strategy = new FrozenPrefixStrategy();

      const result = strategy.optimize({
        tierA_systemInstruction: 'You are an AI assistant.',
        tierB_canonicalTools: sampleTools,
        tierE_ephemeralTurn: { role: 'user', content: 'Help me' },
      });

      expect(result.strategyKind).toBe('frozen-prefix');
      expect(result.tools?.[0].name).toBe('read_file');
      expect(result.tools?.[1].name).toBe('write_file');
      expect(result.estimatedPrefixTokens).toBeGreaterThan(0);
      expect(result.cacheKeyCandidate).toBeDefined();
    });

    it('selects ONLY from structured capability data — provider names never match', () => {
      const strategy = new FrozenPrefixStrategy();
      expect(strategy.supports({ supportsPromptCache: true, cacheStrategy: 'frozen-prefix' })).toBe(true);
      // Real cache support without a registry-resolved protocol mapping stays pass-through.
      expect(strategy.supports({ supportsPromptCache: true })).toBe(false);
      expect(strategy.supports({ provider: 'openai' })).toBe(false);
      expect(strategy.supports({ provider: 'ollama' })).toBe(false);
    });
  });

  describe('PassThroughStrategy', () => {
    it('acts as fallback without injecting cache metadata', () => {
      const strategy = new PassThroughStrategy();
      expect(strategy.supports({})).toBe(true);

      const result = strategy.optimize({
        tierA_systemInstruction: 'Basic prompt',
        tierE_ephemeralTurn: { role: 'user', content: 'Query' },
      });

      expect(result.strategyKind).toBe('pass-through');
      expect(result.cacheControlPoints).toBe(0);
    });
  });

  describe('UniversalPromptCacheOptimizerService (data-driven protocol registry)', () => {
    it('resolves the strategy from the structured protocol registry, not provider names', () => {
      const service = new UniversalPromptCacheOptimizerService();

      // Structured capability + protocol key drive selection; the provider
      // id is irrelevant to the decision.
      const structuredBreakpoint = service.optimize(
        {
          tierA_systemInstruction: 'Long system instruction'.repeat(50),
          tierB_canonicalTools: sampleTools,
          tierE_ephemeralTurn: { role: 'user', content: 'Next step' },
        },
        { provider: 'acme-vendor', protocol: 'claude_native', supportsPromptCache: true },
      );
      expect(structuredBreakpoint.strategyKind).toBe('ephemeral-breakpoint');
      expect(structuredBreakpoint.cacheControlPoints).toBeGreaterThanOrEqual(1);

      const structuredFrozen = service.optimize(
        {
          tierA_systemInstruction: 'Long system instruction'.repeat(50),
          tierB_canonicalTools: sampleTools,
          tierE_ephemeralTurn: { role: 'user', content: 'Next step' },
        },
        { provider: 'totally-unknown-vendor', protocol: 'openai_compatible', supportsPromptCache: true },
      );
      expect(structuredFrozen.strategyKind).toBe('frozen-prefix');
      expect(structuredFrozen.cacheControlPoints).toBe(0);
    });

    it('passes through when the provider does not report real cache support', () => {
      const service = new UniversalPromptCacheOptimizerService();

      const result = service.optimize(
        {
          tierA_systemInstruction: 'Long system instruction'.repeat(50),
          tierB_canonicalTools: sampleTools,
          tierE_ephemeralTurn: { role: 'user', content: 'Next step' },
        },
        { provider: 'acme-vendor', protocol: 'claude_native', supportsPromptCache: false },
      );
      expect(result.strategyKind).toBe('pass-through');
      expect(result.cacheControlPoints).toBe(0);
    });

    it('passes through for protocols absent from the registry even with cache support', () => {
      const service = new UniversalPromptCacheOptimizerService();
      const result = service.optimize(
        {
          tierA_systemInstruction: 'system prompt',
          tierE_ephemeralTurn: { role: 'user', content: 'hi' },
        },
        { provider: 'acme-vendor', protocol: 'gemini_native', supportsPromptCache: true },
      );
      expect(result.strategyKind).toBe('pass-through');
    });

    it('honors a custom data-driven protocol strategy registry', () => {
      const service = new UniversalPromptCacheOptimizerService({
        protocolStrategyRegistry: new Map([['bespoke', 'frozen-prefix']]),
      });

      const bespoke = service.optimize(
        { tierA_systemInstruction: 'system', tierE_ephemeralTurn: { role: 'user', content: 'hi' } },
        { provider: 'vendor-x', protocol: 'bespoke', supportsPromptCache: true },
      );
      expect(bespoke.strategyKind).toBe('frozen-prefix');

      // Default registry keys are not consulted when overridden.
      const claudeNative = service.optimize(
        { tierA_systemInstruction: 'system', tierE_ephemeralTurn: { role: 'user', content: 'hi' } },
        { provider: 'vendor-x', protocol: 'claude_native', supportsPromptCache: true },
      );
      expect(claudeNative.strategyKind).toBe('pass-through');
    });

    it('exposes the default protocol registry as data (inspectable, swappable)', () => {
      expect(DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY.get('claude_native')).toBe('ephemeral-breakpoint');
      expect(DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY.get('anthropic_compatible')).toBe('ephemeral-breakpoint');
      expect(DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY.get('openai_compatible')).toBe('frozen-prefix');
      expect(DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY.get('gemini_native')).toBeUndefined();
      // Registry keys are wire protocols, never provider names.
      expect(DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY.has('anthropic')).toBe(true);
      expect(DEFAULT_PROMPT_CACHE_PROTOCOL_STRATEGY_REGISTRY.has('openai')).toBe(false);
    });

    it('prioritizes explicitly registered strategies', () => {
      const always = {
        kind: 'pass-through' as const,
        supports: () => true,
        optimize: (partition: { tierA_systemInstruction: string }) => ({
          messages: [{ role: 'system' as const, content: partition.tierA_systemInstruction }],
          strategyKind: 'pass-through' as const,
          cacheControlPoints: 0,
          estimatedPrefixTokens: 0,
          estimatedDynamicTokens: 1,
        }),
      };
      const service = new UniversalPromptCacheOptimizerService();
      service.registerStrategy(always);
      const result = service.optimize(
        { tierA_systemInstruction: 'system', tierE_ephemeralTurn: { role: 'user', content: 'hi' } },
        { provider: 'acme-vendor', protocol: 'claude_native', supportsPromptCache: true },
      );
      expect(result.strategyKind).toBe('pass-through');
    });

    it('calculates cost savings from the optimized result', () => {
      const service = new UniversalPromptCacheOptimizerService();
      const result = service.optimize(
        {
          tierA_systemInstruction: 'Long system instruction '.repeat(50),
          tierB_canonicalTools: sampleTools,
          tierE_ephemeralTurn: { role: 'user', content: 'Next step' },
        },
        { provider: 'acme-vendor', protocol: 'claude_native', supportsPromptCache: true },
      );

      const savings = service.calculateSavings(result, { provider: 'acme-vendor' });
      expect(savings.prefixTokens).toBeGreaterThan(0);
      expect(savings.estimatedSavingsUsd).toBeGreaterThan(0);
      expect(savings.cacheStrategy).toBe('ephemeral-breakpoint');
    });
  });
});
