/**
 * Constrained decoding negotiation (F9).
 *
 * Single pure decision point mapping a per-call constrained-decoding request
 * plus route capability inputs into an executable plan: which payload family
 * builds the native constraint, or a clean fallback receipt when the route
 * cannot honor it (the declarative dialect pipeline owns that execution).
 */

import {
  resolveConstrainedDecodingMode,
  type ConstrainedDecodingInspectionInputs,
  type ConstrainedDecodingMode,
  type ConstrainedDecodingReceipt,
  type ConstrainedDecodingRequest,
} from '../../../domain/contracts/ConstrainedDecoding.js';
import type { ToolDefinition } from '../../../domain/ports/ILanguageModelProvider.js';

/** Payload formatter family selected for native constrained decoding. */
export type ConstrainedPayloadFamily = 'openai' | 'anthropic' | 'gemini' | 'ollama_vllm';

/** Executable constrained-decoding decision for a single route call. */
export interface ConstrainedDecodingPlan {
  readonly mode: ConstrainedDecodingMode;
  readonly receipt: ConstrainedDecodingReceipt;
  readonly family: ConstrainedPayloadFamily | null;
  /** Grammar guidance flavor for the ollama_vllm family (ollama vs vllm endpoints). */
  readonly guidanceTarget?: 'ollama' | 'vllm';
}

/** Inputs consumed by the single constrained-decoding negotiation point. */
export interface ConstrainedDecodingNegotiationInputs {
  readonly request?: ConstrainedDecodingRequest;
  readonly tools?: readonly ToolDefinition[];
  readonly inspection: ConstrainedDecodingInspectionInputs;
}

/**
 * Negotiates the constrained-decoding plan for one call. Returns null when the
 * caller did not request constrained decoding. An unsupported route or a
 * failed strict negotiation (forced tool missing from the offered set with no
 * schema synthesis available) yields a 'dsl_fallback' receipt: the existing
 * declarative dialect pipeline keeps full ownership of that execution.
 */
export function negotiateConstrainedDecoding(
  inputs: ConstrainedDecodingNegotiationInputs,
): ConstrainedDecodingPlan | null {
  const { request, tools, inspection } = inputs;
  if (!request || request.enabled !== true) {
    return null;
  }

  // Tool-only calls (no JSON-schema constraint) ride native function
  // calling whenever the route declares native tool support. Structured
  // output support is a separate capability and must not gate plain tool
  // delivery on OpenAI-compatible routes (ADR-058).
  const isToolOnlyCall = !request.jsonSchema && (tools?.length ?? 0) > 0;
  if (isToolOnlyCall && inspection.supportsNativeTools === true) {
    const family = resolvePayloadFamily(inspection.protocolFamily, 'json_schema');
    return {
      mode: family === 'ollama_vllm' ? 'grammar' : 'json_schema',
      receipt: 'native_constrained',
      family,
      ...(family === 'ollama_vllm'
        ? { guidanceTarget: inspection.protocolFamily === 'ollama_native' ? 'ollama' as const : 'vllm' as const }
        : {}),
    };
  }

  const mode = resolveConstrainedDecodingMode(inspection);
  if (mode === 'unsupported') {
    return { mode, receipt: 'dsl_fallback', family: null };
  }

  if (request.forcedToolName && !request.jsonSchema) {
    const offered = tools?.some((tool) => tool.name === request.forcedToolName) ?? false;
    if (!offered) {
      return { mode, receipt: 'dsl_fallback', family: null };
    }
  }

  const family = resolvePayloadFamily(inspection.protocolFamily, mode);
  const guidanceTarget =
    family === 'ollama_vllm'
      ? inspection.protocolFamily === 'ollama_native'
        ? 'ollama'
        : 'vllm'
      : undefined;
  return {
    mode,
    receipt: 'native_constrained',
    family,
    ...(guidanceTarget ? { guidanceTarget } : {}),
  };
}

function resolvePayloadFamily(
  protocolFamily: string | undefined,
  mode: ConstrainedDecodingMode,
): ConstrainedPayloadFamily {
  if (protocolFamily === 'claude_native') {
    return 'anthropic';
  }
  if (protocolFamily === 'gemini_native') {
    return 'gemini';
  }
  if (protocolFamily === 'ollama_native') {
    return 'ollama_vllm';
  }
  if (mode === 'grammar') {
    return 'ollama_vllm';
  }
  return 'openai';
}
