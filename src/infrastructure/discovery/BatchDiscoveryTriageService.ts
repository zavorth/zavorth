import type { CandidateDiscoveryBatch } from '../../domain/external-agents/discovery/CandidateDiscoveryBatch.js';
import type { DiscoveredAgentCandidate } from '../../domain/external-agents/discovery/DiscoveredAgentCandidate.js';
import type {
  DiscoveryTriageAssessment,
  DiscoveryTriageVerdict,
} from '../../domain/external-agents/discovery/DiscoveryTriage.js';
import { parseDiscoveryTriageResponse } from '../../domain/external-agents/discovery/DiscoveryTriage.js';

/**
 * Minimal chat surface for the triage call — mirror of the house
 * LlmSkillRankChat port. Implementations may throw; the triage treats a
 * throwing chat as a fail-closed pass (nothing is ever approved without
 * a valid triage).
 */
export type DiscoveryTriageChat = {
  complete: (prompt: string) => Promise<string>;
};

export type TriageApproved = {
  readonly candidate: DiscoveredAgentCandidate;
  readonly assessment: DiscoveryTriageAssessment;
};

export type TriageDiscarded = {
  readonly candidate: DiscoveredAgentCandidate;
  readonly verdict: DiscoveryTriageVerdict | null;
  readonly rationale: string;
};

export interface DiscoveryTriageReport {
  readonly usedLlm: boolean;
  readonly approved: readonly TriageApproved[];
  readonly discarded: readonly TriageDiscarded[];
  readonly warnings: readonly string[];
}

export interface BatchDiscoveryTriageRuntime {
  readonly chat?: DiscoveryTriageChat | null;
  /** Bound of the single LLM payload — mirrors the house rank cap. */
  readonly maxCandidatesPerBatch?: number;
}

const DEFAULT_MAX_CANDIDATES_PER_BATCH = 40;
const MAX_MANIFEST_CHARS = 800;

function cappedManifest(manifest: unknown): unknown {
  let serialized: string;
  try {
    serialized = JSON.stringify(manifest ?? null);
  } catch {
    return null;
  }
  if (serialized.length > MAX_MANIFEST_CHARS) {
    return `${serialized.slice(0, MAX_MANIFEST_CHARS)}…(truncated)`;
  }
  return serialized;
}

function discardAll(
  candidates: readonly DiscoveredAgentCandidate[],
  rationale: string,
  verdict: DiscoveryTriageVerdict | null = null,
): DiscoveryTriageReport {
  return {
    usedLlm: false,
    approved: [],
    discarded: candidates.map((candidate) => ({ candidate, verdict, rationale })),
    warnings: [],
  };
}

/**
 * Batch LLM triage (Phase P1.b.3) — the law of the single call.
 *
 * One CandidateDiscoveryBatch goes in; ONE chat call classifies the whole
 * batch; a strict Zod-validated response comes out. The service is a
 * registration GATE: candidates are approved only when a valid triage
 * says "agent" — an unavailable chat, a throwing call, an unparseable or
 * hallucinated response approve NOTHING (fail-closed), while every
 * outcome stays observable through warnings and per-candidate receipts.
 */
export class BatchDiscoveryTriageService {
  private readonly chat: DiscoveryTriageChat | null;
  private readonly maxCandidatesPerBatch: number;

  constructor(runtime: BatchDiscoveryTriageRuntime = {}) {
    this.chat = runtime.chat ?? null;
    this.maxCandidatesPerBatch = Math.max(1, Math.min(200, runtime.maxCandidatesPerBatch ?? DEFAULT_MAX_CANDIDATES_PER_BATCH));
  }

  public async triage(batch: CandidateDiscoveryBatch): Promise<DiscoveryTriageReport> {
    const candidates = [...batch.candidates];
    if (candidates.length === 0) {
      return { usedLlm: false, approved: [], discarded: [], warnings: [] };
    }
    if (!this.chat) {
      const report = discardAll(candidates, 'not triaged: no LLM chat runtime configured');
      return { ...report, warnings: ['LLM triage unavailable: nothing approved fail-closed'] };
    }

    const warnings: string[] = [];
    let payload = candidates;
    if (candidates.length > this.maxCandidatesPerBatch) {
      payload = candidates.slice(0, this.maxCandidatesPerBatch);
      warnings.push(`triage payload bounded to ${this.maxCandidatesPerBatch} of ${candidates.length} candidates`);
    }

    const catalog = payload.map((candidate) => ({
      fingerprint: candidate.fingerprint,
      sourceKind: candidate.sourceKind,
      evidence: candidate.evidence,
      rawManifest: cappedManifest(candidate.rawManifest),
      declaredCapabilities: candidate.declaredCapabilities ?? [],
    }));
    const prompt = [
      'You are the universal discovery triage for the Zavorth agent ecosystem.',
      'Classify every candidate: "agent" (a real AI agent or agent-capable service), "os-utility" (a plain operating system utility to discard, like git/grep/curl), or "unrelated" (anything else).',
      'For "agent" verdicts also map preferredTransport (one of cli|http|acp|mcp|pty), capabilities (structured tool names) and operationalConstraints (restrictions to respect).',
      'Reply with JSON only: {"assessments":[{"fingerprint":"<candidate sha-256>","verdict":"agent|os-utility|unrelated","preferredTransport":"cli","capabilities":["..."],"operationalConstraints":["..."],"rationale":"one sentence"}]}',
      'Use ONLY fingerprints from the candidate list. Do not invent fingerprints.',
      `Candidates: ${JSON.stringify(catalog)}`,
    ].join('\n');

    let text: string;
    try {
      text = await this.chat.complete(prompt);
    } catch (error: unknown) {
      const failed = discardAll(candidates, 'not triaged: LLM call failed', null);
      return {
        ...failed,
        usedLlm: true,
        warnings: [...warnings, `LLM triage failed: ${error instanceof Error ? error.message : String(error)}`],
      };
    }

    const assessments = this.parseAssessments(text);
    if (!assessments) {
      const failed = discardAll(candidates, 'not triaged: LLM response failed the strict schema', null);
      return {
        ...failed,
        usedLlm: true,
        warnings: [...warnings, 'LLM triage response rejected by the strict schema; nothing approved fail-closed'],
      };
    }

    const knownFingerprints = new Set(candidates.map((candidate) => candidate.fingerprint));
    const byFingerprint = new Map<string, DiscoveredAgentCandidate>();
    for (const candidate of candidates) {
      byFingerprint.set(candidate.fingerprint, candidate);
    }

    const approved: TriageApproved[] = [];
    const discarded: TriageDiscarded[] = [];
    const assessed = new Set<string>();
    let hallucinated = 0;

    for (const assessment of assessments) {
      if (!knownFingerprints.has(assessment.fingerprint)) {
        hallucinated += 1;
        continue;
      }
      if (assessed.has(assessment.fingerprint)) {
        continue;
      }
      assessed.add(assessment.fingerprint);
      const candidate = byFingerprint.get(assessment.fingerprint);
      if (!candidate) {
        continue;
      }
      if (assessment.verdict === 'agent') {
        approved.push({ candidate, assessment });
      } else {
        discarded.push({ candidate, verdict: assessment.verdict, rationale: assessment.rationale });
      }
    }

    for (const candidate of candidates) {
      if (!assessed.has(candidate.fingerprint)) {
        discarded.push({ candidate, verdict: null, rationale: 'not assessed by the LLM response' });
      }
    }

    if (hallucinated > 0) {
      warnings.push(`triage discarded ${hallucinated} hallucinated assessment(s) with unknown fingerprints`);
    }
    return { usedLlm: true, approved, discarded, warnings };
  }

  /** Tolerant JSON extraction (house pattern), then strict fail-closed parse. */
  private parseAssessments(text: string): readonly DiscoveryTriageAssessment[] | null {
    const raw = String(text || '').trim();
    if (!raw) {
      return null;
    }
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(jsonMatch[0] ?? '');
      return parseDiscoveryTriageResponse(parsed);
    } catch {
      return null;
    }
  }
}
