import type { ChatMessage } from '../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import type {
  TokenEconomyFilterOptions,
  TokenEconomyFilterResult,
  TokenEconomyTurnCompactionOptions,
  TokenEconomyCompactionResult,
  TokenEconomyCumulativeMetrics,
} from '../../domain/security/domain/TokenEconomyContracts.js';
import { TokenEfficientOutputFilterService } from '../../domain/surface/application/services/terminal/TokenEfficientOutputFilterService.js';
import { ZavorthTokenEconomyCompressor } from '../../domain/providers/infrastructure/llm/ZavorthTokenEconomyCompressor.js';
import { IntraTurnCompactor } from '../../domain/execution/infrastructure/agent/flows/IntraTurnCompactor.js';
import {
  ContextCompactionService,
  type ContextCompactionMessage,
} from '../services/ContextCompactionService.js';
import type { ChatMessage as LLMAdapterChatMessage } from '../../domain/providers/infrastructure/adapters/LLMAdapterContract.js';

export interface TokenEconomyPipelineDependencies {
  readonly outputFilter?: TokenEfficientOutputFilterService;
  readonly compactionService?: ContextCompactionService;
}

export class ZavorthTokenEconomyPipeline {
  private readonly outputFilter: TokenEfficientOutputFilterService;
  private readonly compactionService: ContextCompactionService;

  private totalProcessedChars = 0;
  private totalFilteredChars = 0;
  private totalEstimatedTokensSaved = 0;
  private totalToolOutputsFiltered = 0;
  private totalTurnCompactions = 0;

  public constructor(dependencies: TokenEconomyPipelineDependencies = {}) {
    this.outputFilter = dependencies.outputFilter ?? new TokenEfficientOutputFilterService();
    this.compactionService = dependencies.compactionService ?? new ContextCompactionService();
  }

  public filterToolOutput(
    rawOutput: string,
    options: TokenEconomyFilterOptions = {},
  ): TokenEconomyFilterResult {
    if (!rawOutput) {
      return {
        text: '',
        originalLength: 0,
        filteredLength: 0,
        estimatedTokensSaved: 0,
        savingsPercentage: 0,
      };
    }

    const originalLength = rawOutput.length;
    const filterResult = this.outputFilter.filter(rawOutput, {
      maxLines: options.maxLines,
      condenseTests: options.condenseTests,
      condenseLockfiles: options.condenseLockfiles,
      maxLineLength: options.maxLineLength,
    });

    let processedText = filterResult.text;

    if (options.compressCode !== false && processedText.includes('```')) {
      processedText = ZavorthTokenEconomyCompressor.compressCodeBlocks(
        processedText,
        options.compressionMode ?? 'standard',
      );
    }

    const filteredLength = processedText.length;
    const tokensSaved = Math.max(0, Math.round((originalLength - filteredLength) / 4));
    const savingsPercentage = originalLength > 0
      ? Number((((originalLength - filteredLength) / originalLength) * 100).toFixed(2))
      : 0;

    this.totalProcessedChars += originalLength;
    this.totalFilteredChars += filteredLength;
    this.totalEstimatedTokensSaved += tokensSaved;
    this.totalToolOutputsFiltered += 1;

    return {
      text: processedText,
      originalLength,
      filteredLength,
      estimatedTokensSaved: tokensSaved,
      savingsPercentage,
    };
  }

  public compactTurnMessages(
    messages: ChatMessage[],
    maxBudgetChars: number,
    options: TokenEconomyTurnCompactionOptions = {},
  ): TokenEconomyCompactionResult {
    const originalChars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0);

    if (originalChars <= maxBudgetChars && messages.length <= (options.preservedRecentTurns ?? 2) + 2) {
      return {
        compacted: false,
        originalChars,
        compactedChars: originalChars,
        estimatedTokensSaved: 0,
        savingsPercentage: 0,
        clearedToolOutputs: 0,
        compactedOlderMessages: 0,
        anchorPreserved: false,
      };
    }

    const adapterMessages: LLMAdapterChatMessage[] = messages.map((m) => ({
      role: m.role,
      content: m.content || '',
      toolCallId: m.toolCallId,
      name: m.toolName,
      toolCalls: m.toolCalls
        ? m.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function' as const,
            function: {
              name: tc.name,
              arguments: typeof tc.arguments === 'string' ? tc.arguments : JSON.stringify(tc.arguments || {}),
            },
          }))
        : undefined,
    }));

    const intraCompacted = IntraTurnCompactor.compact(adapterMessages, {
      maxBudgetTokens: options.maxBudgetTokens ?? Math.floor(maxBudgetChars / 4),
      preservedRecentTurns: options.preservedRecentTurns ?? 2,
      largeOutputThresholdChars: options.largeOutputThresholdChars ?? 1500,
    });

    for (let i = 0; i < messages.length; i++) {
      const compactedItem = intraCompacted.compactedMessages[i];
      if (compactedItem && messages[i]) {
        messages[i].content = compactedItem.content;
      }
    }

    let clearedToolOutputs = intraCompacted.metrics.clearedToolOutputs;
    let compactedOlderMessages = 0;
    let anchorPreserved = false;

    const currentChars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0);
    if (currentChars > maxBudgetChars) {
      const contextCompactionMessages: ContextCompactionMessage[] = messages.map((m, idx) => ({
        id: `msg-${idx + 1}`,
        role: m.role,
        content: m.content || '',
        toolName: m.toolName ?? null,
        toolCallId: m.toolCallId ?? null,
      }));

      const structural = this.compactionService.compact({
        messages: contextCompactionMessages,
        usableContextTokens: Math.max(1000, Math.floor(maxBudgetChars / 4)),
        reservedTokenBuffer: 0,
        recentVerbatimTurns: options.preservedRecentTurns ?? 4,
      });

      if (structural.triggered && structural.compactedMessages.length > 0) {
        clearedToolOutputs += structural.clearedToolOutputs || 0;
        compactedOlderMessages += structural.compactedOlderMessages || 0;
        anchorPreserved = Boolean(structural.anchorSummary);

        const mapped: ChatMessage[] = structural.compactedMessages.map((entry) => ({
          role: entry.role,
          content: entry.content,
          toolName: entry.toolName ?? undefined,
          toolCallId: entry.toolCallId ?? undefined,
        }));

        messages.length = 0;
        messages.push(...mapped);
      }
    }

    const finalChars = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0);
    const estimatedTokensSaved = Math.max(0, Math.round((originalChars - finalChars) / 4));
    const savingsPercentage = originalChars > 0
      ? Number((((originalChars - finalChars) / originalChars) * 100).toFixed(2))
      : 0;

    this.totalTurnCompactions += 1;
    this.totalEstimatedTokensSaved += estimatedTokensSaved;

    return {
      compacted: finalChars < originalChars,
      originalChars,
      compactedChars: finalChars,
      estimatedTokensSaved,
      savingsPercentage,
      clearedToolOutputs,
      compactedOlderMessages,
      anchorPreserved,
    };
  }

  public getMetrics(): TokenEconomyCumulativeMetrics {
    return {
      totalProcessedChars: this.totalProcessedChars,
      totalFilteredChars: this.totalFilteredChars,
      totalEstimatedTokensSaved: this.totalEstimatedTokensSaved,
      totalToolOutputsFiltered: this.totalToolOutputsFiltered,
      totalTurnCompactions: this.totalTurnCompactions,
    };
  }

  public resetMetrics(): void {
    this.totalProcessedChars = 0;
    this.totalFilteredChars = 0;
    this.totalEstimatedTokensSaved = 0;
    this.totalToolOutputsFiltered = 0;
    this.totalTurnCompactions = 0;
  }
}

export const globalTokenEconomyPipeline = new ZavorthTokenEconomyPipeline();
