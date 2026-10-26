import {
  ZavorthPromptCacheOptimizer,
  type CacheTierPartition,
} from '../../../src/shared/runtime/llm/ZavorthPromptCacheOptimizer.js';

describe('ZavorthPromptCacheOptimizer', () => {
  let optimizer: ZavorthPromptCacheOptimizer;

  const samplePartition: CacheTierPartition = {
    tierA_systemInstruction: 'You are Zavorth, an autonomous and strictly governed AI engineer.',
    tierB_canonicalTools: [
      {
        name: 'write_file',
        description: 'Writes a file to disk',
        parameters: {
          type: 'object',
          properties: {
            content: { type: 'string' },
            path: { type: 'string' },
          },
          required: ['path', 'content'],
        },
      },
      {
        name: 'execute_command',
        description: 'Runs a shell command',
        parameters: {
          type: 'object',
          properties: {
            command: { type: 'string' },
            cwd: { type: 'string' },
          },
          required: ['command'],
        },
      },
    ],
    tierC_staticKnowledge: 'Architecture Invariant: All code must be strictly typed with zero any.',
    tierD_conversationHistory: [
      { role: 'user', content: 'Please inspect the repository layout.' },
      { role: 'assistant', content: 'I have inspected the repository and found 8 capabilities.' },
    ],
    tierE_ephemeralTurn: {
      role: 'user',
      content: 'Now implement Milestone 2 Prompt Cache Optimizer.',
    },
  };

  beforeEach(() => {
    optimizer = new ZavorthPromptCacheOptimizer();
  });

  describe('Canonical Tool Sorting & Deep Property Stabilization', () => {
    it('should sort tools alphabetically by name', () => {
      const unorderedTools = [
        { name: 'zeta_tool', description: 'Zeta' },
        { name: 'alpha_tool', description: 'Alpha' },
        { name: 'beta_tool', description: 'Beta' },
      ];

      const canonical = ZavorthPromptCacheOptimizer.canonicalizeTools(unorderedTools);
      expect(canonical.map((t) => t.name)).toEqual(['alpha_tool', 'beta_tool', 'zeta_tool']);
    });

    it('should deep-sort parameter properties for byte-level determinism', () => {
      const toolA = {
        name: 'test_tool',
        parameters: {
          z_prop: 'val_z',
          a_prop: 'val_a',
          nested: { y: 2, x: 1 },
        },
      };

      const toolB = {
        name: 'test_tool',
        parameters: {
          nested: { x: 1, y: 2 },
          a_prop: 'val_a',
          z_prop: 'val_z',
        },
      };

      const canonicalA = ZavorthPromptCacheOptimizer.canonicalizeTools([toolA]);
      const canonicalB = ZavorthPromptCacheOptimizer.canonicalizeTools([toolB]);

      expect(JSON.stringify(canonicalA)).toBe(JSON.stringify(canonicalB));
    });
  });

  describe('Anthropic Provider Optimization', () => {
    it('should inject up to 4 cache_control ephemeral breakpoints', () => {
      const payload = optimizer.optimize(samplePartition, 'anthropic');

      expect(payload.provider).toBe('anthropic');
      expect(payload.cacheControlPoints).toBeLessThanOrEqual(4);
      expect(payload.cacheControlPoints).toBeGreaterThan(0);

      // Verify system content blocks
      const systemMsg = payload.messages.find((m) => m.role === 'system');
      expect(systemMsg).toBeDefined();
      expect(Array.isArray(systemMsg?.content)).toBe(true);

      const systemBlocks = systemMsg?.content as Array<{ type: string; text: string; cache_control?: unknown }>;
      expect(systemBlocks[0]?.cache_control).toEqual({ type: 'ephemeral' });

      // Verify last tool has cache_control
      expect(payload.tools).toBeDefined();
      const lastTool = payload.tools![payload.tools!.length - 1];
      expect(lastTool?.cache_control).toEqual({ type: 'ephemeral' });

      // Verify last conversation history turn has cache_control
      const historyTurns = payload.messages.filter((m) => m.role !== 'system' && m !== payload.messages[payload.messages.length - 1]);
      const lastHistoryTurn = historyTurns[historyTurns.length - 1];
      expect(Array.isArray(lastHistoryTurn?.content)).toBe(true);
      const lastHistoryBlocks = lastHistoryTurn?.content as Array<{ type: string; cache_control?: unknown }>;
      expect(lastHistoryBlocks[0]?.cache_control).toEqual({ type: 'ephemeral' });

      // Verify ephemeral turn has no cache_control
      const lastMsg = payload.messages[payload.messages.length - 1];
      expect(lastMsg?.role).toBe('user');
      expect(typeof lastMsg?.content).toBe('string');
      expect(lastMsg?.content).toBe('Now implement Milestone 2 Prompt Cache Optimizer.');
    });
  });

  describe('OpenAI / DeepSeek / Ollama Prefix Stabilization', () => {
    it('should format unified system prefix, canonical tools, and chronological messages', () => {
      const payload = optimizer.optimize(samplePartition, 'openai');

      expect(payload.provider).toBe('openai');
      expect(payload.cacheControlPoints).toBe(1);

      // System message at index 0 combines Tier A and Tier C
      const systemMsg = payload.messages[0];
      expect(systemMsg?.role).toBe('system');
      expect(typeof systemMsg?.content).toBe('string');
      expect((systemMsg?.content as string)).toContain(samplePartition.tierA_systemInstruction);
      expect((systemMsg?.content as string)).toContain(samplePartition.tierC_staticKnowledge);

      // Tools attached in alphabetical order
      expect(payload.tools).toBeDefined();
      expect(payload.tools![0]?.name).toBe('execute_command');
      expect(payload.tools![1]?.name).toBe('write_file');

      // Messages in order: history turns then ephemeral turn
      expect(payload.messages.length).toBe(4); // system + 2 history + 1 ephemeral
      expect(payload.messages[payload.messages.length - 1]?.content).toBe(
        samplePartition.tierE_ephemeralTurn.content
      );
    });

    it('should produce identical cacheKeyCandidate for identical static prefixes', () => {
      const payload1 = optimizer.optimize(samplePartition, 'deepseek');
      const payload2 = optimizer.optimize(samplePartition, 'deepseek');

      expect(payload1.metadata.cacheKeyCandidate).toBeDefined();
      expect(payload1.metadata.cacheKeyCandidate).toBe(payload2.metadata.cacheKeyCandidate);
    });
  });

  describe('Google Gemini Provider Formatting', () => {
    it('should format systemInstruction and functionDeclarations for Gemini', () => {
      const payload = optimizer.optimize(samplePartition, 'gemini');

      expect(payload.provider).toBe('gemini');
      expect(payload.cacheControlPoints).toBe(1);

      const systemMsg = payload.messages.find((m) => m.role === 'system');
      expect(systemMsg).toBeDefined();
      expect(systemMsg?.parts).toBeDefined();

      // Assistant role should map to 'model' for Gemini
      const assistantTurn = payload.messages.find((m) => m.role === 'model');
      expect(assistantTurn).toBeDefined();

      // Function declarations present
      expect(payload.tools).toBeDefined();
      const firstToolWrapper = payload.tools![0] as { functionDeclarations: unknown[] };
      expect(firstToolWrapper.functionDeclarations).toBeDefined();
    });
  });

  describe('Token Estimation and Metrics', () => {
    it('should compute staticPrefixTokens, dynamicSuffixTokens, and total estimatedTokens', () => {
      const payload = optimizer.optimize(samplePartition, 'anthropic');

      expect(payload.estimatedTokens).toBeGreaterThan(0);
      expect(payload.metadata.staticPrefixTokens).toBeGreaterThan(0);
      expect(payload.metadata.dynamicSuffixTokens).toBeGreaterThan(0);
      expect(payload.estimatedTokens).toBe(
        payload.metadata.staticPrefixTokens + payload.metadata.dynamicSuffixTokens
      );
    });

    it('should return 0 tokens for empty string', () => {
      expect(ZavorthPromptCacheOptimizer.estimateTokens('')).toBe(0);
    });

    it('should estimate non-zero token count for text', () => {
      const count = ZavorthPromptCacheOptimizer.estimateTokens('Hello world, this is a test prompt.');
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThan(50);
    });
  });
});
