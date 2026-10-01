import { EphemeralBreakpointStrategy } from '../../../src/domain/providers/infrastructure/adapters/cache/EphemeralBreakpointStrategy.js';
import { FrozenPrefixStrategy } from '../../../src/domain/providers/infrastructure/adapters/cache/FrozenPrefixStrategy.js';
import { PassThroughStrategy } from '../../../src/domain/providers/infrastructure/adapters/cache/PassThroughStrategy.js';
import { UniversalPromptCacheOptimizerService } from '../../../src/domain/providers/application/services/UniversalPromptCacheOptimizerService.js';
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
      expect(strategy.supports({ provider: 'anthropic' })).toBe(true);
      expect(strategy.supports({ provider: 'ollama' })).toBe(false);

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
  });

  describe('FrozenPrefixStrategy', () => {
    it('produces byte-stable canonicalized tool schemas and sorted keys for KV cache reuse', () => {
      const strategy = new FrozenPrefixStrategy();
      expect(strategy.supports({ provider: 'ollama' })).toBe(true);
      expect(strategy.supports({ provider: 'openai' })).toBe(true);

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

  describe('UniversalPromptCacheOptimizerService', () => {
    it('selects appropriate strategy and calculates cost savings', () => {
      const service = new UniversalPromptCacheOptimizerService();

      const anthropicResult = service.optimize(
        {
          tierA_systemInstruction: 'Long system instruction'.repeat(50),
          tierB_canonicalTools: sampleTools,
          tierE_ephemeralTurn: { role: 'user', content: 'Next step' },
        },
        { provider: 'anthropic' },
      );

      expect(anthropicResult.strategyKind).toBe('ephemeral-breakpoint');

      const savings = service.calculateSavings(anthropicResult, { provider: 'anthropic' });
      expect(savings.prefixTokens).toBeGreaterThan(0);
      expect(savings.estimatedSavingsUsd).toBeGreaterThan(0);
    });
  });
});
