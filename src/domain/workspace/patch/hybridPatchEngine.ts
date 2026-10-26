import { ContextFuzzyStrategy } from './contextFuzzyStrategy.js';
import { HashlineStrategy } from './hashlineStrategy.js';
import { GovernanceMetricsLedger, sharedGovernanceMetrics } from '../../observability/governanceMetrics.js';
import { StructuredHunkStrategy } from './structuredHunkStrategy.js';
import { UnifiedDiffStrategy } from './unifiedDiffStrategy.js';
import { parsePatchChunks, type IPatchStrategy, type PatchChunk, type PatchResult } from './patchTypes.js';

export type HybridPatchEngineOptions = {
  strategies?: IPatchStrategy[];
  unifiedDiffStrategy?: UnifiedDiffStrategy | null;
  metrics?: GovernanceMetricsLedger | null;
};

/**
 * Single patch entry point. Strategies run in order on an in-memory copy and
 * the first full success wins; failures aggregate diagnostics so the model can
 * self-correct instead of guessing line numbers again.
 */
export class HybridPatchEngine {
  private readonly strategies: IPatchStrategy[];
  private readonly unifiedDiffStrategy: UnifiedDiffStrategy;
  private readonly metrics: GovernanceMetricsLedger;

  constructor(options: HybridPatchEngineOptions = {}) {
    const fuzzy = new ContextFuzzyStrategy();
    this.strategies = options.strategies || [
      new HashlineStrategy(),
      new StructuredHunkStrategy(),
      fuzzy,
    ];
    this.unifiedDiffStrategy = options.unifiedDiffStrategy || new UnifiedDiffStrategy(fuzzy);
    this.metrics = options.metrics || sharedGovernanceMetrics();
  }

  public applyChunks(content: string, input: unknown): PatchResult {
    let chunks: PatchChunk[];
    try {
      chunks = parsePatchChunks(input);
    } catch {
      return this.failure(content, 0, 'hybrid-patch', 'Invalid patch chunks: each chunk needs targetContent and replacementContent.', 'Provide targetContent/replacementContent pairs read from the current file.');
    }
    const notes: string[] = [];
    const anchored = chunks.every((chunk) => typeof chunk.startLine === 'number');
    const ordered = anchored ? this.strategies : this.strategies.filter((strategy) => strategy.id !== 'hashline-anchor');
    let attempted = 0;
    for (const strategy of ordered) {
      attempted += 1;
      const attempt = strategy.tryApply(content, chunks);
      if (attempt.applied) {
        this.metrics.recordPatchOutcome({ strategy: strategy.id, success: true, attemptsUsed: attempted });
        return {
          success: true,
          patchedContent: attempt.patchedContent,
          appliedCount: attempt.appliedCount,
          strategy: strategy.id,
        };
      }
      if (attempt.note) notes.push(`${strategy.id}: ${attempt.note}`);
    }
    this.metrics.recordPatchOutcome({ strategy: 'hybrid-patch', success: false, attemptsUsed: attempted });
    return this.failure(content, 0, 'hybrid-patch', `No patch strategy matched (${notes.join('; ') || 'no diagnostics'}).`, 'Re-read the file to refresh line anchors, include more surrounding context, and ensure the target appears exactly once.');
  }

  public applyUnifiedDiff(content: string, patchText: string): PatchResult {
    if (!patchText.trim()) {
      return this.failure(content, 0, 'unified-diff', 'Empty patch text.', 'Provide a unified diff for the target file.');
    }
    const outcome = this.unifiedDiffStrategy.applyUnifiedDiff(content, patchText);
    if (outcome.applied) {
      this.metrics.recordPatchOutcome({
        strategy: outcome.strategy,
        success: true,
        attemptsUsed: outcome.strategy === 'unified-diff-exact' ? 1 : outcome.strategy === 'unified-diff-normalized' ? 2 : 3,
      });
      return { success: true, patchedContent: outcome.patchedContent, appliedCount: 1, strategy: outcome.strategy };
    }
    return this.failure(content, 0, outcome.strategy, `Unified diff did not apply (${outcome.note || 'content mismatch'}).`, 'Re-read the file, regenerate the diff against current content, and keep context lines accurate.');
  }

  public applyToFileContent(content: string, chunks: PatchChunk[]): PatchResult {
    return this.applyChunks(content, chunks);
  }

  private failure(content: string, appliedCount: number, strategy: string, error: string, suggestion: string): PatchResult {
    return {
      success: false,
      patchedContent: content,
      appliedCount,
      strategy,
      error: error.slice(0, 2000),
      suggestion: suggestion.slice(0, 2000),
    };
  }
}
