/**
 * Reviewer output → governed findings.
 *
 * A reviewer agent answers in its own words. This boundary turns that answer
 * into the structured findings the governed pipeline verifies, and it is
 * deliberately strict:
 *
 *  - a conforming findings envelope yields findings;
 *  - an explicit "no findings" answer yields none;
 *  - anything unparseable yields none from that reviewer, plus a diagnostic
 *    naming the reviewer, so the council reports a silent reviewer instead of
 *    inventing a finding or dropping the failure without a trace.
 *
 * The extractor never reads the workspace and never mutates: it only parses.
 */

import { z } from 'zod';
import type { GovernedReviewFinding } from './GovernedReviewTypes.js';

export const COUNCIL_REVIEWER_FINDINGS_EXTRACTOR_CONTRACT_VERSION = 'council-reviewer-findings/1' as const;

const severitySchema = z.enum(['critical', 'high', 'medium', 'low', 'info']);

const reviewerFindingSchema = z.object({
  title: z.string().min(1).max(300),
  severity: severitySchema,
  confidence: z.number().min(0).max(100),
  file: z.string().max(400).optional(),
  line: z.number().int().positive().optional(),
  evidence: z.array(z.string().min(1).max(500)).max(8).optional(),
  recommendation: z.string().min(1).max(800).optional(),
});

const reviewerEnvelopeSchema = z.object({
  findings: z.array(reviewerFindingSchema).max(50),
  /** Required when the reviewer reports nothing: an empty answer must state why. */
  reason: z.string().min(1).max(400).optional(),
});

export type CouncilReviewerFinding = Partial<GovernedReviewFinding>;

export type CouncilReviewerExtraction =
  | {
      status: 'findings';
      findings: CouncilReviewerFinding[];
    }
  | {
      status: 'no-findings';
      reason: string;
    }
  | {
      status: 'unparseable';
      reason: string;
    };

export type CouncilFindingsExtractor = (input: {
  reviewerId: string;
  output: string;
}) => CouncilReviewerExtraction;

/** Trims a raw reply to the single JSON object it contains, when present. */
function extractJsonObject(raw: string): string | null {
  const trimmed = raw.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end <= start) {
    return null;
  }
  return trimmed.slice(start, end + 1);
}

/**
 * Parses one reviewer answer. Extraction diagnostics stay single-line and
 * bounded so they can be printed in a tool reply without leaking the whole
 * model answer.
 */
export function parseReviewerFindings(input: { reviewerId: string; output: string }): CouncilReviewerExtraction {
  const candidate = extractJsonObject(String(input.output ?? ''));
  if (!candidate) {
    return {
      status: 'unparseable',
      reason: `reviewer "${input.reviewerId}" returned no JSON findings envelope`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return {
      status: 'unparseable',
      reason: `reviewer "${input.reviewerId}" returned a malformed JSON findings envelope`,
    };
  }

  const envelope = reviewerEnvelopeSchema.safeParse(parsed);
  if (!envelope.success) {
    return {
      status: 'unparseable',
      reason: `reviewer "${input.reviewerId}" returned a findings envelope that does not conform to the council contract`,
    };
  }

  const { findings: rawFindings, reason } = envelope.data;
  if (rawFindings.length === 0) {
    return reason
      ? { status: 'no-findings', reason }
      : {
          status: 'unparseable',
          reason: `reviewer "${input.reviewerId}" reported no findings without stating a reason`,
        };
  }

  const findings: CouncilReviewerFinding[] = rawFindings.map((finding) => ({
    title: finding.title,
    severity: finding.severity,
    confidence: finding.confidence,
    ...(finding.file ? { file: finding.file } : {}),
    ...(finding.line ? { line: finding.line } : {}),
    ...(finding.evidence?.length ? { evidence: finding.evidence } : {}),
    ...(finding.recommendation ? { recommendation: finding.recommendation } : {}),
    sourceAgentId: input.reviewerId,
  }));

  return { status: 'findings', findings };
}

/** Instruction that makes a reviewer answer in the contract this parser accepts. */
export function buildReviewerFindingsInstruction(input: {
  objective: string;
  roleLabel: string;
  diffSummary: string;
  files: string[];
  blind: boolean;
}): string {
  const lines = [
    `You are the ${input.roleLabel} of a governed code review council.`,
    `Review objective: ${input.objective}`,
    `Change under review: ${input.diffSummary}`,
    input.files.length > 0 ? `Files: ${input.files.join(', ')}` : 'Files: none provided; judge only what the objective states.',
    input.blind
      ? 'You are the blind reviewer: do not assume the author intent; judge the change on its own merits.'
      : 'Judge the change against the stated objective.',
    'Answer with ONE JSON object and nothing else: {"findings":[{"title":string,"severity":"critical"|"high"|"medium"|"low"|"info","confidence":number 0-100,"file":string?,"line":number?,"evidence":string[]?,"recommendation":string?}]}',
    'Use {"findings":[],"reason":string} when you find nothing worth reporting.',
    'Never invent a file, a line or evidence you cannot support from the change under review.',
  ];
  return lines.join('\n');
}
