import {
  abstainVote,
  denyVote,
  type IRiskSignalProvider,
  type RiskSignalInput,
  type RiskSignalVote,
} from './RiskSignalProvider.js';

/** Minimal taint-state surface the provider consumes (real tracker satisfies it structurally). */
export interface TaintStateReader {
  isTainted(sessionId: string): boolean;
  assertActionPermitted(sessionId: string, actionName: string): void;
  getEvidence(sessionId: string): readonly { source: string; origin: string; reason: string }[];
}

/**
 * Dynamic-provenance signal: denies mutating actions issued while the
 * session context is tainted by untrusted ingestion. Delegates the
 * mutating-action decision to the tracker's own rule (no duplicated lists)
 * and reports the evidence sources dynamically — whatever sources exist
 * are reported, in any language, with no hardcoded source enum, no word
 * lists and no regexes.
 */
export class DynamicProvenanceSignalProvider implements IRiskSignalProvider {
  public readonly id = 'dynamic-provenance';

  public constructor(private readonly taint: TaintStateReader) {}

  public vote(input: RiskSignalInput): RiskSignalVote {
    if (!input.sessionId || !this.taint.isTainted(input.sessionId)) {
      return abstainVote(this.id, 'session taint state is clean or unknown');
    }
    try {
      this.taint.assertActionPermitted(input.sessionId, input.toolName);
    } catch (error: unknown) {
      if (isTaintViolation(error)) {
        return denyVote(
          this.id,
          `tainted session attempted a gated action; untrusted sources: ${this.describeSources(input.sessionId)}`,
          { sessionId: input.sessionId, toolName: input.toolName },
        );
      }
      return denyVote(
        this.id,
        'provenance check failed closed on infrastructure error',
        { sessionId: input.sessionId },
      );
    }
    return abstainVote(this.id, 'tainted session but the action is not mutating-gated');
  }

  private describeSources(sessionId: string): string {
    try {
      const sources = this.taint.getEvidence(sessionId).map((evidence) => String(evidence.source || '').trim()).filter(Boolean);
      const unique = [...new Set(sources)];
      return unique.length > 0 ? unique.join(', ') : 'unknown';
    } catch {
      return 'unknown';
    }
  }
}

function isTaintViolation(error: unknown): boolean {
  return Boolean(
    error
    && typeof error === 'object'
    && (error as { code?: unknown }).code === 'ERR_TAINT_VIOLATION',
  );
}
