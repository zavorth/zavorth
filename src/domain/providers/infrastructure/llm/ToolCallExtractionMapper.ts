/**
 * Maps canonical tool-extraction results into adapter ToolCall objects for the
 * legacy opt-in repair path (OpenAICompatibleAdapter + AgentLLMRuntime).
 *
 * New code should consume the canonical pipeline through the runtime broker;
 * this mapper exists so the legacy adapters keep the same repair semantics
 * without a deprecated facade in between.
 */
import type { ToolCall } from '../../../../adapters/llm/LLMAdapterContract.js';
import { CanonicalToolExtractionPipeline } from './emulation/CanonicalToolExtractionPipeline.js';

export interface RepairedToolCallResult {
  cleanedContent: string;
  toolCalls: ToolCall[];
  repaired: boolean;
}

const pipeline = new CanonicalToolExtractionPipeline();

export function repairToolCalls(rawContent: string): RepairedToolCallResult {
  if (!rawContent || typeof rawContent !== 'string') {
    return { cleanedContent: rawContent || '', toolCalls: [], repaired: false };
  }

  const extraction = pipeline.extract(rawContent);
  const timestamp = Date.now();
  const toolCalls: ToolCall[] = extraction.toolCalls.map((call, index) => ({
    id: `repaired_canonical_${timestamp}_${index}`,
    type: 'function',
    function: {
      name: call.name,
      arguments: JSON.stringify(call.parameters ?? {}),
    },
  }));

  return {
    cleanedContent: extraction.cleanConversationalText,
    toolCalls,
    repaired: toolCalls.length > 0,
  };
}
