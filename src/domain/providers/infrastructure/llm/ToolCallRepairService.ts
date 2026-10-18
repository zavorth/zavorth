/**
 * Tool Call Auto-Repair Service — deprecated facade over the canonical engine.
 *
 * @deprecated The opt-in legacy adapter path (`OpenAICompatibleAdapter` +
 * `AgentLLMRuntime`) still injects this service; new code must call the
 * `CanonicalToolExtractionPipeline` through the runtime broker instead.
 *
 * The bespoke regex extractors that used to live here (JSON-body
 * `<tool_call>{...}</tool_call>`, `<function=name><parameter=...>` tags and
 * ReAct `Action:`/`Action Input:` blocks) were retired: `repair()` now
 * delegates to the canonical pipeline, so this path behaves exactly like the
 * canonical channels — canonical XML, GLM `arg_key`, DeepSeek function
 * blocks, fenced/inline JSON, dialect packs and canonical raw-fragment purge.
 */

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
   *
   * @deprecated Use `CanonicalToolExtractionPipeline.extract()` directly.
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
