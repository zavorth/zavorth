import {
  CONSTRAINED_DECODING_RECEIPT_METADATA_KEY,
  resolveConstrainedDecodingMode,
  supportsConstrainedDecoding,
  type ConstrainedDecodingInspectionInputs,
  type ConstrainedDecodingReceipt,
  type ConstrainedDecodingRequest,
} from '../../../../../src/domain/providers/domain/contracts/ConstrainedDecoding.js';
import type { ProviderChatOptions } from '../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

describe('ConstrainedDecoding contract (F9)', () => {
  describe('resolveConstrainedDecodingMode', () => {
    it('maps claude_native to json_schema via the forced tool-use vehicle', () => {
      expect(resolveConstrainedDecodingMode({ protocolFamily: 'claude_native' })).toBe('json_schema');
    });

    it('downgrades claude_native to unsupported when native tools are absent', () => {
      expect(
        resolveConstrainedDecodingMode({
          protocolFamily: 'claude_native',
          supportsNativeTools: false,
        }),
      ).toBe('unsupported');
    });

    it('maps gemini_native to json_schema regardless of tool support (responseSchema vehicle)', () => {
      expect(resolveConstrainedDecodingMode({ protocolFamily: 'gemini_native' })).toBe('json_schema');
      expect(
        resolveConstrainedDecodingMode({
          protocolFamily: 'gemini_native',
          supportsNativeTools: false,
        }),
      ).toBe('json_schema');
    });

    it('maps ollama_native to grammar', () => {
      expect(resolveConstrainedDecodingMode({ protocolFamily: 'ollama_native' })).toBe('grammar');
    });

    it('maps openai_compatible with structured output to json_schema', () => {
      expect(
        resolveConstrainedDecodingMode({
          protocolFamily: 'openai_compatible',
          structuredOutput: true,
        }),
      ).toBe('json_schema');
    });

    it('leaves openai_compatible without flags as unsupported (native tools are not constraints)', () => {
      expect(
        resolveConstrainedDecodingMode({
          protocolFamily: 'openai_compatible',
          supportsNativeTools: true,
        }),
      ).toBe('unsupported');
    });

    it('maps grammar-advertising deployments to grammar', () => {
      expect(
        resolveConstrainedDecodingMode({
          protocolFamily: 'openai_compatible',
          deploymentGrammarSupport: true,
        }),
      ).toBe('grammar');
    });

    it('returns unsupported for unknown families', () => {
      expect(resolveConstrainedDecodingMode({ protocolFamily: 'stdio_native' })).toBe('unsupported');
    });

    it('returns unsupported for empty inputs', () => {
      expect(resolveConstrainedDecodingMode()).toBe('unsupported');
      expect(resolveConstrainedDecodingMode({})).toBe('unsupported');
    });

    it('is pure: identical inputs resolve identically without mutating them', () => {
      const inputs: ConstrainedDecodingInspectionInputs = Object.freeze({
        protocolFamily: 'claude_native',
        structuredOutput: true,
      });
      expect(resolveConstrainedDecodingMode(inputs)).toBe('json_schema');
      expect(resolveConstrainedDecodingMode(inputs)).toBe('json_schema');
      expect(inputs).toEqual({ protocolFamily: 'claude_native', structuredOutput: true });
    });
  });

  describe('supportsConstrainedDecoding', () => {
    it('mirrors the resolved mode being different from unsupported', () => {
      expect(supportsConstrainedDecoding({ protocolFamily: 'ollama_native' })).toBe(true);
      expect(supportsConstrainedDecoding({ protocolFamily: 'unknown' })).toBe(false);
      expect(supportsConstrainedDecoding()).toBe(false);
    });
  });

  describe('receipt vocabulary', () => {
    it('records receipts under the constrainedDecoding metadata key', () => {
      expect(CONSTRAINED_DECODING_RECEIPT_METADATA_KEY).toBe('constrainedDecoding');
    });

    it('keeps the two execution receipt literals stable', () => {
      const receipts: ConstrainedDecodingReceipt[] = ['native_constrained', 'dsl_fallback'];
      expect(receipts).toHaveLength(2);
    });
  });

  describe('request plumbing', () => {
    it('accepts a constrained decoding request on ProviderChatOptions', () => {
      const options: ProviderChatOptions = {
        constrainedDecoding: { enabled: true, schemaName: 'structured_output' },
      };
      expect(options.constrainedDecoding?.enabled).toBe(true);
    });

    it('accepts a fully populated request without extra fields', () => {
      const request: ConstrainedDecodingRequest = {
        enabled: true,
        jsonSchema: { type: 'object', properties: { answer: { type: 'string' } } },
        schemaName: 'quiz_answer',
        forcedToolName: 'emit_quiz_answer',
      };
      expect(request.enabled).toBe(true);
      expect(request.schemaName).toBe('quiz_answer');
      expect(request.forcedToolName).toBe('emit_quiz_answer');
    });
  });
});
