import { describe, expect, it } from '@jest/globals';
import { UnifiedToolSearchEngine } from '../../../../src/runtime/agent/tools/UnifiedToolSearchEngine.js';
import { createToolSearchCommandDescriptor } from '../../../../src/domain/execution/infrastructure/commands/builtin/ToolSearchToolDescriptor.js';

describe('UnifiedToolSearchEngine & Canonical tool_search', () => {
  const engine = new UnifiedToolSearchEngine();
  const descriptor = createToolSearchCommandDescriptor(engine);

  describe('Multi-Language Intent Matching', () => {
    it('matches Portuguese intent "crie uma landing page" to Zavorth Studio design tools', () => {
      const results = engine.search('crie uma landing page', { limit: 5 });

      expect(results.length).toBeGreaterThan(0);
      const topResult = results[0];
      expect(topResult.id).toBe('zavorth_design_generate');
      expect(topResult.score).toBeGreaterThanOrEqual(60);
      expect(topResult.group).toBe('workspace');
      expect(['safe', 'attention']).toContain(topResult.risk);

      const toolIds = results.map((r) => r.id);
      expect(toolIds).toContain('zavorth_design_generate');
    });

    it('matches Portuguese intent "analise o container" to Docker/container tools', () => {
      const results = engine.search('analise o container', { limit: 5 });

      expect(results.length).toBeGreaterThan(0);
      const toolIds = results.map((r) => r.id);
      const matchesContainer = toolIds.some((id) => id.includes('docker') || id.includes('container'));
      expect(matchesContainer).toBe(true);

      const topResult = results[0];
      expect(topResult.score).toBeGreaterThanOrEqual(50);
    });

    it('matches English intent "generate website prototype" to Zavorth Studio generate tool', () => {
      const results = engine.search('generate website prototype', { limit: 5 });

      expect(results.length).toBeGreaterThan(0);
      expect(results[0].id).toBe('zavorth_design_generate');
      expect(results[0].score).toBeGreaterThanOrEqual(60);
    });

    it('matches English intent "inspect container logs" to Docker logs tool', () => {
      const results = engine.search('inspect container logs', { limit: 5 });

      expect(results.length).toBeGreaterThan(0);
      const toolIds = results.map((r) => r.id);
      expect(toolIds).toContain('notebook.docker.get_logs');
    });
  });

  describe('Filtering and Scoping', () => {
    it('filters results by group when requested', () => {
      const results = engine.search('prototype', { group: 'workspace' });

      for (const res of results) {
        expect(res.group).toBe('workspace');
      }
    });

    it('returns empty array when query is whitespace or empty', () => {
      expect(engine.search('')).toEqual([]);
      expect(engine.search('   ')).toEqual([]);
    });

    it('respects the limit option', () => {
      const results = engine.search('design', { limit: 2 });
      expect(results.length).toBeLessThanOrEqual(2);
    });
  });

  describe('ToolSearchToolDescriptor Execution', () => {
    it('executes tool_search successfully and returns structured output and formatted summary', async () => {
      const executionResult = await descriptor.execute({
        query: 'crie uma landing page',
        limit: 3,
      });

      expect(executionResult.success).toBe(true);
      expect(executionResult.data).toBeDefined();
      expect(executionResult.data?.query).toBe('crie uma landing page');
      expect(executionResult.data?.count).toBeGreaterThan(0);
      expect(executionResult.data?.tools[0].toolId).toBe('zavorth_design_generate');

      expect(executionResult.formattedOutput).toContain('zavorth_design_generate');
      expect(executionResult.formattedOutput).toContain('Zavorth Studio');
    });

    it('fails gracefully when query argument is missing', async () => {
      const executionResult = await descriptor.execute({});

      expect(executionResult.success).toBe(false);
      expect(executionResult.error).toBe('MISSING_QUERY');
      expect(executionResult.formattedOutput).toContain('Error: Tool search requires a non-empty `query`');
    });
  });
});
