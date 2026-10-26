import type {
  ZavorthProviderRouterContextBudgetReceipt,
  ZavorthProviderRouterCompressedContext,
  ZavorthProviderRouterMessage,
} from '../../../contracts/provider/ZavorthProviderRouterContract.js';

const MODEL_TOKEN_FACTORS: Array<{ pattern: RegExp; factor: number }> = [
  { pattern: /claude/i, factor: 3.8 },
  { pattern: /gpt-?4/i, factor: 3.5 },
  { pattern: /gpt-?3\.?5/i, factor: 3.5 },
  { pattern: /o[1-4]/i, factor: 3.5 },
  { pattern: /gemini/i, factor: 3.6 },
  { pattern: /llama/i, factor: 3.2 },
  { pattern: /mistral/i, factor: 3.3 },
  { pattern: /deepseek/i, factor: 3.0 },
  { pattern: /command/i, factor: 3.4 },
  { pattern: /qwen/i, factor: 2.8 },
];

const DEFAULT_ENGLISH_FACTOR = 3.5;
const DEFAULT_MIXED_FACTOR = 2.5;
const MIXED_CONTENT_THRESHOLD = 0.15;

const RECENT_MESSAGES_TO_PRESERVE = 4;
const SUMMARY_PREFIX = '[Resumo de contexto anterior] ';

function detectMixedContentRatio(text: string): number {
  if (text.length === 0) return 0;
  let nonAscii = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 127) nonAscii++;
  }
  return nonAscii / text.length;
}

function resolveTokenFactor(model?: string | null): { english: number; mixed: number } {
  if (model) {
    for (const entry of MODEL_TOKEN_FACTORS) {
      if (entry.pattern.test(model)) {
        return { english: entry.factor, mixed: Math.max(entry.factor - 1.0, 2.0) };
      }
    }
  }
  return { english: DEFAULT_ENGLISH_FACTOR, mixed: DEFAULT_MIXED_FACTOR };
}

export class ZavorthContextBudgetService {
  /**
   * Estimates the number of tokens in text using a character-based heuristic.
   * Does not depend on an external tokenizer.
   */
  public estimateTokens(text: string, model?: string | null): number {
    if (!text || text.length === 0) return 0;
    const factors = resolveTokenFactor(model);
    const mixedRatio = detectMixedContentRatio(text);
    const factor = mixedRatio > MIXED_CONTENT_THRESHOLD ? factors.mixed : factors.english;
    return Math.ceil(text.length / factor);
  }

  /**
   * Estima tokens de um array de mensagens.
   */
  public estimateMessagesTokens(
    messages: ZavorthProviderRouterMessage[],
    model?: string | null,
  ): number {
    let total = 0;
    for (const msg of messages) {
      // ~4 tokens of overhead per message (role, delimiters)
      total += 4 + this.estimateTokens(msg.content, model);
    }
    return total;
  }

  /**
   * Compress context to fit within the token budget.
   *
   * Strategy:
   * 1. System prompt fully preserved
   * 2. Last N user/assistant messages preserved
   * 3. Older messages summarized into a single summary message
   */
  public compress(input: {
    messages: ZavorthProviderRouterMessage[];
    maxTokens: number;
    model?: string | null;
  }): ZavorthProviderRouterCompressedContext {
    const { messages, maxTokens, model } = input;

    if (messages.length === 0) {
      return {
        messages: [],
        receipt: this.buildReceipt(0, 0, false, 0, true, 0, 0),
      };
    }

    const originalTokens = this.estimateMessagesTokens(messages, model);

    // Return immediately when it already fits.
    if (originalTokens <= maxTokens) {
      return {
        messages: [...messages],
        receipt: this.buildReceipt(originalTokens, originalTokens, false, 0, true, messages.length, 0),
      };
    }

    // Seto system prompt das demais mensagens
    const systemMessages: ZavorthProviderRouterMessage[] = [];
    const conversationMessages: ZavorthProviderRouterMessage[] = [];

    for (const msg of messages) {
      if (msg.role === 'system') {
        systemMessages.push(msg);
      } else {
        conversationMessages.push(msg);
      }
    }

    // Calcula tokens do system prompt (sempre preservado)
    const systemTokens = this.estimateMessagesTokens(systemMessages, model);
    const budgetForConversation = maxTokens - systemTokens;

    if (budgetForConversation <= 0) {
      // Only the system prompt fits; truncate everything else.
      return {
        messages: [...systemMessages],
        receipt: this.buildReceipt(
          originalTokens,
          systemTokens,
          true,
          conversationMessages.length,
          true,
          0,
          conversationMessages.length,
        ),
      };
    }

    // Preserve the last N messages.
    const recentCount = Math.min(RECENT_MESSAGES_TO_PRESERVE, conversationMessages.length);
    const recentMessages = conversationMessages.slice(-recentCount);
    const recentTokens = this.estimateMessagesTokens(recentMessages, model);

    // If recent messages exceed the budget, trim from the end of the recent list.
    if (recentTokens > budgetForConversation) {
      const trimmedRecent: ZavorthProviderRouterMessage[] = [];
      let runningTokens = 0;
      for (let i = recentMessages.length - 1; i >= 0; i--) {
        const msgTokens = 4 + this.estimateTokens(recentMessages[i]!.content, model);
        if (runningTokens + msgTokens > budgetForConversation) break;
        runningTokens += msgTokens;
        trimmedRecent.unshift(recentMessages[i]!);
      }
      const compressedTokens = systemTokens + runningTokens;
      return {
        messages: [...systemMessages, ...trimmedRecent],
        receipt: this.buildReceipt(
          originalTokens,
          compressedTokens,
          true,
          conversationMessages.length - trimmedRecent.length,
          true,
          trimmedRecent.length,
          conversationMessages.length - trimmedRecent.length,
        ),
      };
    }

    // Older messages to summarize
    const olderMessages = conversationMessages.slice(0, -recentCount);
    const budgetForSummary = budgetForConversation - recentTokens;

    if (olderMessages.length === 0 || budgetForSummary <= 20) {
      const compressedTokens = systemTokens + recentTokens;
      return {
        messages: [...systemMessages, ...recentMessages],
        receipt: this.buildReceipt(
          originalTokens,
          compressedTokens,
          true,
          olderMessages.length,
          true,
          recentMessages.length,
          olderMessages.length,
        ),
      };
    }

    // Create a summary of old messages without invoking an LLM.
    const summaryText = this.buildHeuristicSummary(olderMessages, budgetForSummary, model);
    const summaryMessage: ZavorthProviderRouterMessage = {
      role: 'assistant',
      content: summaryText,
    };
    const summaryTokens = 4 + this.estimateTokens(summaryText, model);

    const finalMessages = [...systemMessages, summaryMessage, ...recentMessages];
    const compressedTokens = systemTokens + summaryTokens + recentTokens;

    return {
      messages: finalMessages,
      receipt: this.buildReceipt(
        originalTokens,
        compressedTokens,
        true,
        olderMessages.length,
        true,
        recentMessages.length,
        olderMessages.length,
      ),
    };
  }

  /**
   * Gera um receipt de context budget para rastreabilidade.
   */
  public buildReceipt(
    originalTokens: number,
    compressedTokens: number,
    compressionApplied: boolean,
    truncatedMessages: number,
    systemPromptPreserved: boolean,
    recentMessagesPreserved: number,
    summarizedMessages: number,
  ): ZavorthProviderRouterContextBudgetReceipt {
    return {
      originalTokens,
      compressedTokens,
      compressionApplied,
      truncatedMessages,
      systemPromptPreserved,
      recentMessagesPreserved,
      summarizedMessages,
    };
  }

  private buildHeuristicSummary(
    messages: ZavorthProviderRouterMessage[],
    maxTokensBudget: number,
    model?: string | null,
  ): string {
    // Extract key fragments from each message
    const fragments: string[] = [];
    for (const msg of messages) {
      const trimmed = msg.content.trim();
      if (trimmed.length === 0) continue;
      // Take the first sentence or the first 120 characters.
      const firstSentenceEnd = trimmed.search(/[.!?]\s/);
      const fragment =
        firstSentenceEnd > 0 && firstSentenceEnd < 150
          ? trimmed.slice(0, firstSentenceEnd + 1)
          : trimmed.slice(0, 120) + (trimmed.length > 120 ? '...' : '');
      fragments.push(`[${msg.role}] ${fragment}`);
    }

    let summary = SUMMARY_PREFIX + fragments.join(' | ');

    // Truncate when the summary exceeds the budget.
    const estimatedTokens = this.estimateTokens(summary, model);
    if (estimatedTokens > maxTokensBudget) {
      const factors = resolveTokenFactor(model);
      const maxChars = Math.floor(maxTokensBudget * factors.english);
      summary = summary.slice(0, maxChars - 3) + '...';
    }

    return summary;
  }
}
