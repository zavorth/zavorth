import { describe, expect, it } from '@jest/globals';
import {
  PROVIDER_OPERATIONS,
  ProviderSelectionError,
  isProviderOperation,
  parseProviderSelection,
  resolveOperationSelection,
} from '../../../../../src/domain/providers/application/services/ProviderOperationSelection.js';

describe('ProviderOperationSelection', () => {
  describe('parseProviderSelection', () => {
    it('parses the short provider/model form', () => {
      expect(parseProviderSelection('gemini/gemini-2.5-pro')).toEqual({
        providerId: 'gemini',
        modelId: 'gemini-2.5-pro',
      });
    });

    it('splits on the first slash so slash-bearing model ids survive', () => {
      expect(parseProviderSelection('nvidia2/moonshotai/kimi-k3')).toEqual({
        providerId: 'nvidia2',
        modelId: 'moonshotai/kimi-k3',
      });
    });

    it('accepts a provider-only short form', () => {
      expect(parseProviderSelection('Gemini')).toEqual({
        providerId: 'gemini',
        modelId: null,
      });
    });

    it('accepts the expanded object form', () => {
      expect(parseProviderSelection({ provider: 'gemini', model: 'gemini-2.5-pro' })).toEqual({
        providerId: 'gemini',
        modelId: 'gemini-2.5-pro',
      });
    });

    it('rejects empty selections', () => {
      expect(() => parseProviderSelection('   ')).toThrow(ProviderSelectionError);
      expect(() => parseProviderSelection({})).toThrow(ProviderSelectionError);
      expect(() => parseProviderSelection('gemini/')).toThrow(ProviderSelectionError);
    });
  });

  it('exposes exactly the operation vocabulary', () => {
    expect([...PROVIDER_OPERATIONS]).toEqual([
      'text',
      'image',
      'video',
      'speech',
      'transcription',
      'music',
      'embedding',
      'search',
    ]);
    expect(isProviderOperation('image')).toBe(true);
    expect(isProviderOperation('vision')).toBe(false);
  });

  describe('resolveOperationSelection', () => {
    it('resolves the declared manifest default when the model is omitted', () => {
      const resolved = resolveOperationSelection('text', 'gemini');
      expect(resolved).toEqual({
        operation: 'text',
        providerId: 'gemini',
        modelId: 'gemini-2.5-flash',
        declaredBy: 'manifest',
      });
    });

    it('accepts an explicit model declared by the manifest', () => {
      const resolved = resolveOperationSelection('text', 'gemini/gemini-2.5-pro');
      expect(resolved.modelId).toBe('gemini-2.5-pro');
      expect(resolved.declaredBy).toBe('manifest');
    });

    it('resolves provider aliases to the canonical provider id', () => {
      const resolved = resolveOperationSelection('text', 'claude/claude-3-5-sonnet-latest');
      expect(resolved.providerId).toBe('anthropic');
      expect(resolved.modelId).toBe('claude-3-5-sonnet-latest');
    });

    it('fails with MODEL_REQUIRED when no default is declared', () => {
      expect(() => resolveOperationSelection('text', 'ollama')).toThrow(
        expect.objectContaining<Partial<ProviderSelectionError>>({
          code: 'MODEL_REQUIRED',
        }),
      );
    });

    it('fails with MODEL_NOT_DECLARED and suggestions for an unknown model', () => {
      try {
        resolveOperationSelection('text', 'gemini/not-a-real-model');
        throw new Error('expected resolveOperationSelection to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(ProviderSelectionError);
        const selectionError = error as ProviderSelectionError;
        expect(selectionError.code).toBe('MODEL_NOT_DECLARED');
        expect(selectionError.details.modelId).toBe('not-a-real-model');
        expect(selectionError.details.suggestions?.length).toBeGreaterThan(0);
      }
    });

    it('fails with OPERATION_UNSUPPORTED instead of reusing a text provider', () => {
      expect(() => resolveOperationSelection('image', 'deepseek')).toThrow(
        expect.objectContaining<Partial<ProviderSelectionError>>({
          code: 'OPERATION_UNSUPPORTED',
        }),
      );
    });

    it('fails with PROVIDER_NOT_FOUND and suggestions', () => {
      try {
        resolveOperationSelection('text', 'gem');
        throw new Error('expected resolveOperationSelection to throw');
      } catch (error) {
        expect(error).toBeInstanceOf(ProviderSelectionError);
        const selectionError = error as ProviderSelectionError;
        expect(selectionError.code).toBe('PROVIDER_NOT_FOUND');
        expect(selectionError.details.suggestions).toContain('gemini');
      }
    });
  });
});
