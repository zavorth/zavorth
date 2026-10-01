import { createHash } from 'node:crypto';
import type {
  IPromptCacheStrategy,
  PromptCacheStrategyKind,
  PromptCacheTierPartition,
  OptimizedPromptCacheResult,
} from '../../../domain/ports/IPromptCacheStrategy.js';
import type { ChatMessage, ToolDefinition } from '../../../domain/ports/ILanguageModelProvider.js';

/**
 * Frozen Prefix Prompt Cache Strategy.
 * Stabilizes prompt prefixes by sorting and formatting tool definitions and static
 * system rules with byte-identical determinism for KV-cache reuse in engines like
 * Ollama, vLLM, LM Studio, SGLang, and OpenAI.
 */
export class FrozenPrefixStrategy implements IPromptCacheStrategy {
  public readonly kind: PromptCacheStrategyKind = 'frozen-prefix';

  public supports(capabilities?: {
    supportsPromptCache?: boolean;
    cacheStrategy?: string;
    provider?: string;
  }): boolean {
    if (capabilities?.cacheStrategy === 'frozen-prefix') return true;
    const provider = capabilities?.provider?.toLowerCase() || '';
    return (
      capabilities?.supportsPromptCache === true ||
      provider === 'openai' ||
      provider === 'ollama' ||
      provider === 'vllm' ||
      provider === 'deepseek' ||
      provider.includes('gpt')
    );
  }

  public optimize(partition: PromptCacheTierPartition): OptimizedPromptCacheResult {
    const messages: ChatMessage[] = [];

    // 1. Tier A: System instruction normalized (single whitespace sequences)
    let systemContent = partition.tierA_systemInstruction.replace(/\r\n/g, '\n').trim();
    if (partition.tierC_staticKnowledge?.trim()) {
      systemContent += `\n\n[Static Context]\n${partition.tierC_staticKnowledge.replace(/\r\n/g, '\n').trim()}`;
    }

    if (systemContent.length > 0) {
      messages.push({
        role: 'system',
        content: systemContent,
      });
    }

    // 2. Tier B: Canonical tools with recursively sorted schema properties
    const tools: ToolDefinition[] | undefined = partition.tierB_canonicalTools
      ? [...partition.tierB_canonicalTools]
          .map((tool) => FrozenPrefixStrategy.canonicalizeTool(tool))
          .sort((a, b) => a.name.localeCompare(b.name))
      : undefined;

    // 3. Tier D: Conversation history
    if (partition.tierD_conversationHistory) {
      for (const msg of partition.tierD_conversationHistory) {
        messages.push({ ...msg });
      }
    }

    // 4. Tier E: Ephemeral turn
    if (partition.tierE_ephemeralTurn) {
      messages.push({ ...partition.tierE_ephemeralTurn });
    }

    const prefixChars = systemContent.length + (tools ? JSON.stringify(tools).length : 0);
    const dynamicChars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0) - systemContent.length;

    const estimatedPrefixTokens = Math.ceil(prefixChars / 4);
    const estimatedDynamicTokens = Math.ceil(Math.max(0, dynamicChars) / 4);

    const cacheKeyCandidate = createHash('sha256')
      .update(systemContent + (tools ? JSON.stringify(tools) : ''))
      .digest('hex')
      .slice(0, 16);

    return {
      messages,
      tools,
      strategyKind: this.kind,
      cacheControlPoints: 0,
      estimatedPrefixTokens,
      estimatedDynamicTokens,
      cacheKeyCandidate,
    };
  }

  public static canonicalizeTool(tool: ToolDefinition): ToolDefinition {
    const sortedProps: Record<string, typeof tool.parameters.properties[string]> = {};
    if (tool.parameters?.properties) {
      const keys = Object.keys(tool.parameters.properties).sort();
      for (const k of keys) {
        sortedProps[k] = tool.parameters.properties[k];
      }
    }
    return {
      ...tool,
      parameters: {
        ...tool.parameters,
        properties: sortedProps,
        required: tool.parameters?.required ? [...tool.parameters.required].sort() : undefined,
      },
    };
  }
}
