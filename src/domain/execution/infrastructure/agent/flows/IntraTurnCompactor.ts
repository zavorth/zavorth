/**
 * Intra-Turn Context Compactor.
 * Automatically compacts verbose intermediate tool outputs and diffs during multi-step agent loops
 * to preserve model token budgets without losing technical directives or recent results.
 */

import { collapseWhitespace } from '../../../../../i18n/caseInsensitiveReplace.js';

import type { ChatMessage } from '../../../../providers/infrastructure/adapters/LLMAdapterContract.js';
import { logger } from '../../../../../logger.js';

export interface CompactionMetrics {
  originalTokens: number;
  compactedTokens: number;
  savingsRatio: number;
  clearedToolOutputs: number;
  preservedMessages: number;
}

export interface CompactorOptions {
  maxBudgetTokens?: number;
  preservedRecentTurns?: number;
  largeOutputThresholdChars?: number;
}

export class IntraTurnCompactor {
  private static readonly DEFAULT_BUDGET_TOKENS = 64000;
  private static readonly DEFAULT_PRESERVED_TURNS = 2;
  private static readonly DEFAULT_LARGE_OUTPUT_THRESHOLD = 1500;

  /**
   * Fast token estimation (approx 4 chars per token).
   */
  static estimateTokens(text: string): number {
    if (!text) return 0;
    return Math.ceil(text.length / 4);
  }

  static estimateMessagesTokens(messages: ChatMessage[]): number {
    return messages.reduce((acc, m) => acc + this.estimateTokens(m.content), 0);
  }

  /**
   * Compacts a sequence of chat messages if total estimated tokens exceed the budget threshold.
   */
  static compact(
    messages: ChatMessage[],
    options: CompactorOptions = {}
  ): { compactedMessages: ChatMessage[]; metrics: CompactionMetrics } {
    const maxBudget = options.maxBudgetTokens || this.DEFAULT_BUDGET_TOKENS;
    const preservedTurns = options.preservedRecentTurns || this.DEFAULT_PRESERVED_TURNS;
    const largeThreshold = options.largeOutputThresholdChars || this.DEFAULT_LARGE_OUTPUT_THRESHOLD;

    const initialTokens = this.estimateMessagesTokens(messages);
    if (initialTokens <= maxBudget || messages.length <= preservedTurns + 2) {
      return {
        compactedMessages: messages,
        metrics: {
          originalTokens: initialTokens,
          compactedTokens: initialTokens,
          savingsRatio: 0,
          clearedToolOutputs: 0,
          preservedMessages: messages.length,
        },
      };
    }

    let clearedCount = 0;
    const safeBoundaryIdx = Math.max(1, messages.length - preservedTurns);

    const compactedMessages: ChatMessage[] = messages.map((msg, idx) => {
      // Always preserve system messages and recent turns untouched
      if (msg.role === 'system' || idx >= safeBoundaryIdx) {
        return msg;
      }

      // Compact older widget tool responses
      if (
        msg.role === 'tool' &&
        (msg.name === 'zavorth_show_widget' || msg.name === 'show_widget') &&
        msg.content &&
        msg.content.length > 250
      ) {
        clearedCount++;
        try {
          const parsed = JSON.parse(msg.content);
          const compactData = {
            success: parsed.success ?? true,
            widgetId: parsed.widgetId || parsed.data?.widgetId,
            title: parsed.title || parsed.data?.title,
            template: parsed.template || parsed.data?.template,
            summary: '[PrismUI widget rendering complete and state retained in store]',
          };
          return {
            ...msg,
            content: JSON.stringify(compactData),
          };
        } catch (error) { logger.debug('Fall through to general tool output compaction', error); }
      }

      // Compact older assistant tool-calls containing heavy widget_code
      if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
        let modified = false;
        const compactedCalls = msg.toolCalls.map((tc) => {
          const fnName = tc.function?.name;
          const fnArgs = tc.function?.arguments;
          if (
            (fnName === 'zavorth_show_widget' || fnName === 'show_widget') &&
            fnArgs
          ) {
            try {
              const argsObj = JSON.parse(fnArgs);
              if (argsObj.widget_code && String(argsObj.widget_code).length > 200) {
                clearedCount++;
                modified = true;
                argsObj.widget_code = `[COMPACTED_WIDGET_CODE title="${argsObj.title || 'Widget'}" template="${argsObj.template || 'macro'}" length=${String(argsObj.widget_code).length} chars]`;
                return {
                  ...tc,
                  function: {
                    ...tc.function,
                    arguments: JSON.stringify(argsObj),
                  },
                };
              }
            } catch (error) { logger.debug('Ignore parse error', error); }
          }
          return tc;
        });

        if (modified) {
          msg = { ...msg, toolCalls: compactedCalls };
        }
      }

      // Compact older tool output responses that exceed threshold
      if (msg.role === 'tool' && msg.content && msg.content.length > largeThreshold) {
        clearedCount++;
        const preview = collapseWhitespace(msg.content.slice(0, 300)).trim();
        const tail = collapseWhitespace(msg.content.slice(-150)).trim();
        const compactedText = `[COMPACTED_TOOL_OUTPUT tool="${msg.name || 'tool'}"]\n${preview}\n... [${msg.content.length - 450} characters compacted to conserve token budget] ...\n${tail}\n[/COMPACTED_TOOL_OUTPUT]`;

        return {
          ...msg,
          content: compactedText,
        };
      }

      // Compact older assistant tool-call outputs if excessively verbose
      if (msg.role === 'assistant' && msg.content && msg.content.length > largeThreshold && msg.toolCalls) {
        clearedCount++;
        const preview = collapseWhitespace(msg.content.slice(0, 200)).trim();
        return {
          ...msg,
          content: `${preview}... [Reasoning compacted]`,
        };
      }

      return msg;
    });

    const finalTokens = this.estimateMessagesTokens(compactedMessages);
    const savingsRatio = initialTokens > 0 ? Number(((initialTokens - finalTokens) / initialTokens).toFixed(4)) : 0;

    return {
      compactedMessages,
      metrics: {
        originalTokens: initialTokens,
        compactedTokens: finalTokens,
        savingsRatio,
        clearedToolOutputs: clearedCount,
        preservedMessages: compactedMessages.length,
      },
    };
  }
}
