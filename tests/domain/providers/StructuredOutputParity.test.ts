import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { StructuredOutputBoundary } from '../../../src/domain/providers/infrastructure/llm/StructuredOutputBoundary.js';
import { UniversalCapabilityBroker } from '../../../src/domain/providers/application/services/UniversalCapabilityBroker.js';
import { ModelToolCallingCapabilityTracker } from '../../../src/domain/providers/infrastructure/llm/ModelToolCallingCapabilityTracker.js';
import { DialectLearningService } from '../../../src/domain/providers/infrastructure/llm/emulation/DialectLearningService.js';
import type { ILlmProvider, LlmResponse } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

/**
 * Parity contract: the emulated broker route and the canonical runtime route
 * consume the same StructuredOutputBoundary, so identical model content must
 * produce identical validity/repair outcomes on both sides.
 */
describe('Structured output parity (broker ↔ canonical boundary)', () => {
  const boundary = new StructuredOutputBoundary();
  const responseFormat = { jsonSchema: {}, name: 'parity' };

  beforeEach(() => {
    ModelToolCallingCapabilityTracker.resetForTests();
    DialectLearningService.resetForTests();
    ModelToolCallingCapabilityTracker.getInstance({ stateFilePath: null });
    DialectLearningService.getInstance({ stateFilePath: null, learnedDir: null });
  });

  afterEach(() => {
    DialectLearningService.resetForTests();
  });

  const cases: Array<{ label: string; content: string; valid: boolean; repaired: boolean }> = [
    { label: 'plain JSON', content: '{"a": 1}', valid: true, repaired: false },
    { label: 'fenced JSON', content: '```json\n{"a": 1}\n```', valid: true, repaired: true },
    { label: 'single-quoted JSON', content: "{'a': 1}", valid: true, repaired: true },
    { label: 'trailing comma JSON', content: '{"a": 1,}', valid: true, repaired: true },
    { label: 'prose without JSON', content: 'Sorry, I cannot comply.', valid: false, repaired: false },
  ];

  for (const testCase of cases) {
    it(`agrees on ${testCase.label}`, async () => {
      // Canonical side: boundary verdict (the runtime path's single authority).
      let boundaryVerdict: { ok: boolean; repaired?: boolean; value?: unknown };
      try {
        const validation = boundary.validate({
          content: testCase.content,
          responseFormat,
          providerId: 'parity-provider',
          modelId: 'parity-model',
        });
        boundaryVerdict = { ok: true, repaired: validation.repaired, value: validation.value };
      } catch {
        boundaryVerdict = { ok: false };
      }

      // Emulated side: broker outcome with LLM retries disabled (single attempt).
      const mock: ILlmProvider = {
        name: 'parity-provider',
        chat: async (): Promise<LlmResponse> => ({
          content: testCase.content,
          toolCalls: [],
          finishReason: 'stop',
        }),
      };
      const broker = new UniversalCapabilityBroker(mock, { repairRetry: false });
      const result = await broker.chat(
        [{ role: 'user', content: 'json please' }],
        undefined,
        { responseFormat: { type: 'json_object' } } as any,
      );

      expect(boundaryVerdict.ok).toBe(testCase.valid);
      expect(result.metadata?.structuredOutputValid === true).toBe(testCase.valid);
      if (testCase.valid) {
        expect(result.metadata?.structuredOutputRepaired === true).toBe(boundaryVerdict.repaired);
        expect(JSON.parse(result.content || 'null')).toEqual(boundaryVerdict.value);
      }
    });
  }
});
