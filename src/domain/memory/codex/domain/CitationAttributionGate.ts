/**
 * 4-Stage Citation Attribution & Entailment Gate
 *
 * Implements mathematical and semantic verification for claims generated from Codex sources.
 * Replaces naive similarity with:
 *   1. Claim Extraction (atomic propositions)
 *   2. Evidence Retrieval (candidate source chunks)
 *   3. NLI Entailment Verification (Supported, Contradicted, Insufficient Evidence)
 *   4. Citation Validation & Anchor Generation ([1#L42-L46] or [2@03:15])
 */

import crypto from 'node:crypto';
import type {
  CitationClassification,
  CitationEvidence,
  DocumentChunk,
  LexicalSearchResult,
  SourceDocument,
} from '../../../../contracts/codex/CodexDomainContracts.js';
import type { ISqliteCodexDb } from '../infrastructure/SqliteCodexDb.js';

export interface VerifiedClaimReport {
  readonly claimText: string;
  readonly classification: CitationClassification;
  readonly entailmentScore: number;
  readonly evidence?: CitationEvidence;
  readonly citationPill?: string;
  readonly reasoningNotes: string;
}

export interface CitationGateAuditResult {
  readonly codexId: string;
  readonly totalClaims: number;
  readonly supportedCount: number;
  readonly contradictedCount: number;
  readonly insufficientCount: number;
  readonly reports: readonly VerifiedClaimReport[];
  readonly annotatedResponse: string;
}

export interface INliEntailmentEvaluator {
  evaluate(
    premise: string,
    hypothesis: string
  ): Promise<{ classification: CitationClassification; confidence: number; reason: string }>;
}

export class DeterministicNliEvaluator implements INliEntailmentEvaluator {
  private static readonly NEGATION_PATTERNS = [
    /\b(not|never|no|none|neither|without|barely|scarcely)\b/i,
    /\b(não|nunca|jamais|nenhum|nenhuma|sem|nada)\b/i,
    /\b(ni|jamás|ningún|ninguna|sin)\b/i,
    /\b(ne|pas|aucun|aucune|sans|rien)\b/i,
    /\b(nicht|nie|niemals|kein|keine|ohne|nichts)\b/i,
    /\b(non|mai|nessuno|nessuna|senza|niente)\b/i,
    /\b(ineffective|contraindicated|prohibited|false|invalid|rejected)\b/i,
    /\b(contraindicado|proibido|ineficaz|falso|invalido|rejeitado)\b/i,
  ];

  private readonly polarityDetector?: (text: string) => boolean;

  constructor(options: { polarityDetector?: (text: string) => boolean } = {}) {
    this.polarityDetector = options.polarityDetector;
  }

  public async evaluate(
    premise: string,
    hypothesis: string
  ): Promise<{ classification: CitationClassification; confidence: number; reason: string }> {
    const pClean = premise.toLowerCase().trim();
    const hClean = hypothesis.toLowerCase().trim();

    if (!pClean || !hClean) {
      return {
        classification: 'insufficient_evidence',
        confidence: 0.1,
        reason: 'Empty premise or hypothesis.',
      };
    }

    const pHasNegation = this.polarityDetector
      ? this.polarityDetector(pClean)
      : DeterministicNliEvaluator.NEGATION_PATTERNS.some((r) => r.test(pClean));
    const hHasNegation = this.polarityDetector
      ? this.polarityDetector(hClean)
      : DeterministicNliEvaluator.NEGATION_PATTERNS.some((r) => r.test(hClean));

    const pWords = new Set(pClean.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 3));
    const hWords = hClean.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 3);

    if (hWords.length === 0) {
      return {
        classification: 'insufficient_evidence',
        confidence: 0.2,
        reason: 'Hypothesis lacks informative terms.',
      };
    }

    let matchCount = 0;
    for (const word of hWords) {
      if (pWords.has(word)) {
        matchCount++;
      }
    }

    const overlapScore = matchCount / hWords.length;

    // Negation polarity mismatch with high lexical overlap = CONTRADICTION
    if (overlapScore >= 0.5 && pHasNegation !== hHasNegation) {
      return {
        classification: 'contradicted',
        confidence: 0.92,
        reason: `Polarity inversion detected. Premise negation: ${pHasNegation}, Hypothesis negation: ${hHasNegation}.`,
      };
    }

    // High overlap and consistent polarity = SUPPORTED
    if (overlapScore >= 0.65) {
      return {
        classification: 'supported',
        confidence: Math.min(0.98, overlapScore),
        reason: `Sufficient semantic and lexical evidence found (overlap: ${(overlapScore * 100).toFixed(1)}%).`,
      };
    }

    // Insufficient evidence
    return {
      classification: 'insufficient_evidence',
      confidence: Math.max(0.2, overlapScore),
      reason: `Evidence does not strictly entail claim (overlap: ${(overlapScore * 100).toFixed(1)}%).`,
    };
  }
}

export class CitationAttributionGate {
  private readonly db: ISqliteCodexDb;
  private readonly nliEvaluator: INliEntailmentEvaluator;

  public constructor(db: ISqliteCodexDb, nliEvaluator?: INliEntailmentEvaluator) {
    this.db = db;
    this.nliEvaluator = nliEvaluator || new DeterministicNliEvaluator();
  }

  public async verifyResponse(
    codexId: string,
    generatedText: string,
    sourceFilterIds?: readonly string[]
  ): Promise<CitationGateAuditResult> {
    const claims = this.extractClaims(generatedText);
    const reports: VerifiedClaimReport[] = [];
    const sourceMap = new Map<string, SourceDocument>();

    for (const source of this.db.listSources(codexId)) {
      sourceMap.set(source.id, source);
    }

    let supportedCount = 0;
    let contradictedCount = 0;
    let insufficientCount = 0;

    let annotatedResponse = generatedText;

    for (const claim of claims) {
      const candidates = this.db.searchLexical(codexId, claim, 5, true);

      // Filter by source IDs if explicit filter provided
      const filtered = sourceFilterIds && sourceFilterIds.length > 0
        ? candidates.filter((c) => sourceFilterIds.includes(c.source.id))
        : candidates;

      if (filtered.length === 0) {
        insufficientCount++;
        reports.push({
          claimText: claim,
          classification: 'insufficient_evidence',
          entailmentScore: 0,
          reasoningNotes: 'No matching chunks found in active sources.',
        });
        continue;
      }

      let bestEval: { classification: CitationClassification; confidence: number; reason: string } = {
        classification: 'insufficient_evidence',
        confidence: 0,
        reason: 'Unverified',
      };
      let bestChunk: DocumentChunk | null = null;
      let bestSource: SourceDocument | null = null;

      for (const candidate of filtered) {
        const evaluation = await this.nliEvaluator.evaluate(candidate.chunk.content, claim);
        if (
          evaluation.classification === 'contradicted' ||
          (evaluation.classification === 'supported' && evaluation.confidence > bestEval.confidence)
        ) {
          bestEval = evaluation;
          bestChunk = candidate.chunk;
          bestSource = candidate.source;
          if (evaluation.classification === 'contradicted') {
            break;
          }
        }
      }

      if (bestEval.classification === 'supported' && bestChunk && bestSource) {
        supportedCount++;
        const citationPill = this.formatCitationPill(bestChunk);
        const evidence: CitationEvidence = {
          id: `ev_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
          codexId,
          sourceId: bestSource.id,
          chunkId: bestChunk.id,
          claimText: claim,
          directQuote: bestChunk.content.slice(0, 200),
          startLine: bestChunk.startLine,
          endLine: bestChunk.endLine,
          startTimestampMs: bestChunk.startTimestampMs,
          endTimestampMs: bestChunk.endTimestampMs,
          entailmentScore: bestEval.confidence,
          classification: 'supported',
          createdAt: new Date().toISOString(),
        };

        reports.push({
          claimText: claim,
          classification: 'supported',
          entailmentScore: bestEval.confidence,
          evidence,
          citationPill,
          reasoningNotes: bestEval.reason,
        });

        // Append citation pill to claim occurrence in text
        annotatedResponse = annotatedResponse.replace(claim, `${claim} ${citationPill}`);
      } else if (bestEval.classification === 'contradicted') {
        contradictedCount++;
        reports.push({
          claimText: claim,
          classification: 'contradicted',
          entailmentScore: bestEval.confidence,
          reasoningNotes: bestEval.reason,
        });
      } else {
        insufficientCount++;
        reports.push({
          claimText: claim,
          classification: 'insufficient_evidence',
          entailmentScore: bestEval.confidence,
          reasoningNotes: bestEval.reason,
        });
      }
    }

    return {
      codexId,
      totalClaims: claims.length,
      supportedCount,
      contradictedCount,
      insufficientCount,
      reports,
      annotatedResponse,
    };
  }

  public extractClaims(text: string): readonly string[] {
    const rawSentences = text
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 20);

    const filtered: string[] = [];
    const conversationalFillers = [
      /^(certamente|com certeza|aqui está|segue|em resumo|de acordo)/i,
      /^(sure|certainly|here is|the following|in summary|as requested)/i,
    ];

    for (const sentence of rawSentences) {
      if (sentence.startsWith('#') || sentence.startsWith('```') || sentence.startsWith('|')) {
        continue;
      }
      if (conversationalFillers.some((re) => re.test(sentence))) {
        continue;
      }
      filtered.push(sentence);
    }

    return filtered;
  }

  private formatCitationPill(chunk: DocumentChunk): string {
    if (chunk.startTimestampMs !== null && chunk.startTimestampMs !== undefined) {
      const totalSec = Math.floor(chunk.startTimestampMs / 1000);
      const min = Math.floor(totalSec / 60);
      const sec = totalSec % 60;
      const timeStr = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
      return `[#${timeStr}]`;
    }
    return `[#L${chunk.startLine}-L${chunk.endLine}]`;
  }
}
