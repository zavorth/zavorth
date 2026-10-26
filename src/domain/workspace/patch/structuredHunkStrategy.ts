import type { IPatchStrategy, PatchAttempt, PatchChunk } from './patchTypes.js';

function countOccurrences(value: string, search: string): number {
  if (!search) return 0;
  let count = 0;
  let index = value.indexOf(search);
  while (index >= 0) {
    count += 1;
    index = value.indexOf(search, index + search.length);
  }
  return count;
}

/**
 * Exact structured strategy. Requires every hunk to match exactly once.
 * Ambiguity is never auto-resolved: multiple matches fail closed.
 */
export class StructuredHunkStrategy implements IPatchStrategy {
  public readonly id = 'structured-exact';

  public tryApply(content: string, chunks: PatchChunk[]): PatchAttempt {
    let current = content;
    let appliedCount = 0;
    for (let index = 0; index < chunks.length; index += 1) {
      const chunk = chunks[index];
      const occurrences = countOccurrences(current, chunk.targetContent);
      if (occurrences === 0) {
        return { applied: false, patchedContent: content, appliedCount, note: `hunk ${index + 1} not found` };
      }
      if (occurrences > 1) {
        return { applied: false, patchedContent: content, appliedCount, note: `hunk ${index + 1} is ambiguous (${occurrences} matches)` };
      }
      current = current.replace(chunk.targetContent, chunk.replacementContent);
      appliedCount += 1;
    }
    return { applied: true, patchedContent: current, appliedCount, note: null };
  }
}
