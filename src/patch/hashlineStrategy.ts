import { HashlineAnchorPatcherService } from '../domain/surface/editor/HashlineAnchorPatcherService.js';
import type { IPatchStrategy, PatchAttempt, PatchChunk } from './patchTypes.js';

/**
 * Adapter over the fingerprint-anchored patcher. Reuses the proven line-hash
 * drift compensation instead of reimplementing it.
 */
export class HashlineStrategy implements IPatchStrategy {
  public readonly id = 'hashline-anchor';
  private readonly patcher: HashlineAnchorPatcherService;

  constructor(patcher?: HashlineAnchorPatcherService) {
    this.patcher = patcher || new HashlineAnchorPatcherService();
  }

  public tryApply(content: string, chunks: PatchChunk[]): PatchAttempt {
    const replacements = chunks.map((chunk) => ({
      startLine: chunk.startLine || 1,
      startHash: chunk.startHash,
      endLine: chunk.endLine || chunk.startLine || 1,
      endHash: undefined,
      targetContent: chunk.targetContent,
      replacementContent: chunk.replacementContent,
    }));
    const result = this.patcher.applyPatchToString(content, replacements);
    if (!result.success) {
      return { applied: false, patchedContent: content, appliedCount: 0, note: result.error || 'hashline anchor mismatch' };
    }
    return { applied: true, patchedContent: result.patchedContent, appliedCount: result.appliedCount, note: null };
  }
}
