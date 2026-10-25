import { resolvePolicyBundle } from '../domain/governance/policy/policyBundle.js';
import type { IPatchStrategy, PatchAttempt, PatchChunk } from './patchTypes.js';

export type ContextFuzzyOptions = {
  driftRadius?: number;
  similarityThreshold?: number;
};

function normalizeLine(value: string): string {
  return value.replace(/\s+$/u, '').trim();
}

function splitLines(value: string): string[] {
  return String(value ?? '').split(/\r?\n/);
}

function windowSimilarity(actual: string[], expected: string[]): number {
  if (expected.length === 0) return 0;
  let matches = 0;
  for (let index = 0; index < expected.length; index += 1) {
    if (normalizeLine(actual[index] ?? '') === normalizeLine(expected[index] ?? '')) matches += 1;
  }
  return matches / expected.length;
}

/**
 * Drift- and whitespace-tolerant strategy. Anchors on the target signature
 * plus surrounding context instead of exact line numbers, so small shifts or
 * spacing changes still resolve. Ambiguous matches fail closed.
 */
export class ContextFuzzyStrategy implements IPatchStrategy {
  public readonly id = 'context-fuzzy';
  private readonly driftRadius: number;
  private readonly similarityThreshold: number;

  constructor(options: ContextFuzzyOptions = {}) {
    const bundle = resolvePolicyBundle().patch;
    const radius = Number(options.driftRadius ?? bundle.fuzzyDriftRadius);
    this.driftRadius = Number.isFinite(radius) && radius > 0 ? Math.min(200, Math.floor(radius)) : 60;
    const threshold = Number(options.similarityThreshold ?? bundle.fuzzySimilarityThreshold);
    this.similarityThreshold = Number.isFinite(threshold) && threshold > 0 && threshold <= 1 ? threshold : 1;
  }

  public tryApply(content: string, chunks: PatchChunk[]): PatchAttempt {
    let current = content;
    let appliedCount = 0;
    const ordered = [...chunks].sort((left, right) => (right.startLine || 0) - (left.startLine || 0));
    for (const chunk of ordered) {
      const attempt = this.applySingle(current, chunk);
      if (!attempt.applied) {
        return { applied: false, patchedContent: content, appliedCount, note: attempt.note };
      }
      current = attempt.patchedContent;
      appliedCount += 1;
    }
    return { applied: true, patchedContent: current, appliedCount, note: null };
  }

  private applySingle(content: string, chunk: PatchChunk): PatchAttempt {
    const lines = splitLines(content);
    const targetLines = splitLines(chunk.targetContent);
    if (targetLines.length === 0) {
      return { applied: false, patchedContent: content, appliedCount: 0, note: 'empty target' };
    }
    const expectedIndex = Math.max(0, (chunk.startLine || 1) - 1);
    const candidates = this.collectCandidates(lines, targetLines, expectedIndex);
    if (candidates.length === 0) {
      return { applied: false, patchedContent: content, appliedCount: 0, note: 'target not found within drift radius' };
    }
    const exact = candidates.filter((candidate) => candidate.score >= 1);
    if (exact.length !== 1) {
      return {
        applied: false,
        patchedContent: content,
        appliedCount: 0,
        note: exact.length === 0 ? 'target has no exact normalized match' : `target is ambiguous (${exact.length} matches)`,
      };
    }
    const at = exact[0].index;
    const replacementLines = splitLines(chunk.replacementContent);
    const next = [...lines.slice(0, at), ...replacementLines, ...lines.slice(at + targetLines.length)].join('\n');
    return { applied: true, patchedContent: next, appliedCount: 1, note: null };
  }

  private collectCandidates(lines: string[], targetLines: string[], expectedIndex: number): Array<{ index: number; score: number }> {
    const signature = normalizeLine(targetLines[0] ?? '');
    const matches: Array<{ index: number; score: number }> = [];
    const radius = Math.min(this.driftRadius, lines.length);
    const indexes = new Set<number>([expectedIndex]);
    for (let offset = 1; offset <= radius; offset += 1) {
      indexes.add(expectedIndex + offset);
      indexes.add(expectedIndex - offset);
    }
    for (const index of indexes) {
      if (index < 0 || index + targetLines.length > lines.length) continue;
      if (signature && normalizeLine(lines[index] ?? '') !== signature) continue;
      const window = lines.slice(index, index + targetLines.length);
      const score = windowSimilarity(window, targetLines);
      if (score >= this.similarityThreshold) matches.push({ index, score });
    }
    return matches.sort((left, right) => left.index - right.index);
  }
}
