import type { ToolCall } from '../../../../adapters/llm/LLMAdapterContract.js';
import { CanonicalToolExtractionPipeline } from './emulation/CanonicalToolExtractionPipeline.js';

export interface RepairedToolCallResult {
  cleanedContent: string;
  toolCalls: ToolCall[];
  repaired: boolean;
}

const canonicalPipeline = new CanonicalToolExtractionPipeline();

export class ToolCallRepairService {
  /**
   * Scans content for tool invocations through the canonical pipeline and
   * maps the extraction result into strictly-typed ToolCall objects.
   */
  static repair(rawContent: string): RepairedToolCallResult {
    if (!rawContent || typeof rawContent !== 'string') {
      return { cleanedContent: rawContent || '', toolCalls: [], repaired: false };
    }

    const extraction = canonicalPipeline.extract(rawContent);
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
}
