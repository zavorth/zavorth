import type { ConstrainedDecodingRequest } from '../../../domain/contracts/ConstrainedDecoding.js';

/** Constrained Ollama/vLLM grammar request fragment for a single chat call. */
export interface OllamaConstrainedPayload {
  readonly format?: 'json' | Record<string, unknown>;
  readonly grammar?: string;
  readonly extraBody?: Record<string, unknown>;
}

/**
 * Builds the Ollama/vLLM grammar request fragment for a constrained call.
 *
 * vllm targets receive guided_json/guided_grammar extra body fields; ollama
 * targets (the default) receive format/grammar fields and fall back to
 * format:'json'. Pure: inputs are never mutated and equal inputs yield
 * equal payloads.
 */
export function buildOllamaGrammarConstrainedPayload(
  request: ConstrainedDecodingRequest,
  options?: { guidanceTarget?: 'ollama' | 'vllm'; gbnfGrammar?: string },
): OllamaConstrainedPayload {
  if (!request.enabled) {
    return {};
  }

  if (options?.guidanceTarget === 'vllm') {
    if (request.jsonSchema) {
      return { extraBody: { guided_json: request.jsonSchema } };
    }
    if (options.gbnfGrammar) {
      return { extraBody: { guided_grammar: options.gbnfGrammar } };
    }
    return {};
  }

  if (request.jsonSchema) {
    return { format: request.jsonSchema };
  }
  if (options?.gbnfGrammar) {
    return { grammar: options.gbnfGrammar };
  }
  return { format: 'json' };
}
