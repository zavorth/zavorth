import { applyPatch, parsePatch } from 'diff';
import { ContextFuzzyStrategy } from './contextFuzzyStrategy.js';
import type { IPatchStrategy, PatchAttempt, PatchChunk } from './patchTypes.js';

function normalizeLineEndings(value: string): string {
  return String(value ?? '').replace(/\r\n/g, '\n');
}

/**
 * Unified-diff strategy with graceful degradation: exact apply first, then a
 * line-ending normalized retry, then hunk-wise fuzzy location. Never writes
 * partially: fuzzy hunks apply atomically or not at all.
 */
export class UnifiedDiffStrategy implements IPatchStrategy {
  public readonly id = 'unified-diff';
  private readonly fuzzy: ContextFuzzyStrategy;

  constructor(fuzzy?: ContextFuzzyStrategy) {
    this.fuzzy = fuzzy || new ContextFuzzyStrategy();
  }

  public tryApply(content: string, _chunks: PatchChunk[]): PatchAttempt {
    return { applied: false, patchedContent: content, appliedCount: 0, note: 'unified-diff strategy requires raw patch text; use applyUnifiedDiff' };
  }

  public applyUnifiedDiff(content: string, patchText: string): { applied: boolean; patchedContent: string; strategy: string; note: string | null } {
    const exact = this.safeApply(content, patchText);
    if (exact !== false) return { applied: true, patchedContent: exact, strategy: 'unified-diff-exact', note: null };
    const normalized = this.safeApply(normalizeLineEndings(content), normalizeLineEndings(patchText));
    if (normalized !== false) return { applied: true, patchedContent: normalized, strategy: 'unified-diff-normalized', note: null };
    const fuzzy = this.applyFuzzyHunks(content, patchText);
    if (fuzzy.applied) return { applied: true, patchedContent: fuzzy.patchedContent, strategy: 'unified-diff-fuzzy', note: null };
    return { applied: false, patchedContent: content, strategy: 'unified-diff', note: fuzzy.note };
  }

  private safeApply(content: string, patchText: string): string | false {
    try {
      return applyPatch(content, patchText);
    } catch {
      return false;
    }
  }

  private applyFuzzyHunks(content: string, patchText: string): PatchAttempt {
    let parsed: Array<{ hunks?: Array<{ oldStart: number; oldLines: number; lines: string[] }> }>;
    try {
      parsed = parsePatch(patchText) as Array<{ hunks?: Array<{ oldStart: number; oldLines: number; lines: string[] }> }>;
    } catch {
      return { applied: false, patchedContent: content, appliedCount: 0, note: 'unparseable unified diff' };
    }
    const chunks: PatchChunk[] = [];
    for (const file of parsed) {
      for (const hunk of file.hunks || []) {
        const search: string[] = [];
        const replace: string[] = [];
        for (const line of hunk.lines || []) {
          const marker = line.charAt(0);
          const body = line.slice(1);
          if (marker === '-' || marker === ' ') search.push(body);
          if (marker === '+' || marker === ' ') replace.push(body);
        }
        const changed = (hunk.lines || []).some((line) => line.charAt(0) === '-' || line.charAt(0) === '+');
        if (!changed || search.length === 0) continue;
        chunks.push({
          targetContent: search.join('\n'),
          replacementContent: replace.join('\n'),
          startLine: hunk.oldStart || 1,
        });
      }
    }
    if (chunks.length === 0) {
      return { applied: false, patchedContent: content, appliedCount: 0, note: 'no change hunks found in diff' };
    }
    return this.fuzzy.tryApply(content, chunks);
  }
}
