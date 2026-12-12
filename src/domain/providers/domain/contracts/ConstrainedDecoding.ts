/**
 * Constrained decoding contract (F9).
 *
 * Strict vocabulary describing the native constrained-decoding mechanism a
 * provider route can honor, the per-call request carried on provider chat
 * options, and the execution receipts recorded once a route completes.
 *
 * This module is deliberately dependency-free: every function is pure so
 * capability inspection stays testable without provider infrastructure.
 */

/** Strict constrained-decoding mechanism supported by a provider route. */
export type ConstrainedDecodingMode = 'json_schema' | 'grammar' | 'unsupported';

/** Execution mode recorded on response metadata once a constrained route completes. */
export type ConstrainedDecodingReceipt = 'native_constrained' | 'dsl_fallback';

/** Response metadata key under which {@link ConstrainedDecodingReceipt} values are recorded. */
export const CONSTRAINED_DECODING_RECEIPT_METADATA_KEY = 'constrainedDecoding';

/**
 * Protocol families recognized by capability inspection. Structurally
 * compatible with the provider catalog protocol field so callers can pass it
 * through without importing catalog infrastructure.
 */
export type ConstrainedDecodingProtocolFamily =
  | 'openai_compatible'
  | 'claude_native'
  | 'gemini_native'
  | 'ollama_native';

/** Per-call constrained-decoding request carried on ProviderChatOptions. */
export interface ConstrainedDecodingRequest {
  /** Ask the route to constrain output natively when the family supports it. */
  readonly enabled: boolean;
  /** JSON Schema constraining the whole response (structured output requests). */
  readonly jsonSchema?: Record<string, unknown>;
  /** Schema name required by some families (OpenAI structured outputs). */
  readonly schemaName?: string;
  /** Force a specific tool when the family supports forced tool choice. */
  readonly forcedToolName?: string;
  /**
   * Emit tool schemas in strict mode (OpenAI structured tool calling).
   * Strict mode requires fully-required parameter schemas, which general
   * product tools do not satisfy; default is off for tool payloads and is
   * only meaningful when the caller owns strict-compliant schemas.
   */
  readonly strict?: boolean;
}

/** Inputs consumed by the pure capability-inspection functions. */
export interface ConstrainedDecodingInspectionInputs {
  /** Provider protocol family from the catalog (e.g. 'openai_compatible'). */
  readonly protocolFamily?: string;
  /** Catalog/deployment flag: model honors native JSON-schema constraints. */
  readonly structuredOutput?: boolean;
  /** Catalog/deployment flag: model accepts native tool definitions. */
  readonly supportsNativeTools?: boolean;
  /** Deployment-level flag: grammar-constrained endpoints (GBNF, guided_*). */
  readonly deploymentGrammarSupport?: boolean;
}

/**
 * Resolves the strict constrained-decoding mechanism for a route.
 *
 * Family mapping:
 * - claude_native -> forced tool use with input_schema ('json_schema');
 *   without native tool support the vehicle is unavailable ('unsupported').
 * - gemini_native -> responseSchema / function-calling config ('json_schema'),
 *   independent of tool support because responseSchema is tool-free.
 * - ollama_native -> format/grammar constraints ('grammar').
 * - openai_compatible -> strict structured outputs when declared, otherwise
 *   grammar endpoints when the deployment advertises them.
 *
 * Anything else is 'unsupported' and routes degrade to the declarative
 * dialect pipeline (receipt 'dsl_fallback').
 */
export function resolveConstrainedDecodingMode(
  inputs: ConstrainedDecodingInspectionInputs = {},
): ConstrainedDecodingMode {
  const family = inputs.protocolFamily;
  if (family === 'claude_native') {
    return inputs.supportsNativeTools === false ? 'unsupported' : 'json_schema';
  }
  if (family === 'gemini_native') {
    return 'json_schema';
  }
  if (family === 'ollama_native') {
    return 'grammar';
  }
  if (inputs.structuredOutput === true) {
    return 'json_schema';
  }
  if (inputs.deploymentGrammarSupport === true) {
    return 'grammar';
  }
  return 'unsupported';
}

/** True when the route can constrain output natively (mode is not 'unsupported'). */
export function supportsConstrainedDecoding(
  inputs: ConstrainedDecodingInspectionInputs = {},
): boolean {
  return resolveConstrainedDecodingMode(inputs) !== 'unsupported';
}
