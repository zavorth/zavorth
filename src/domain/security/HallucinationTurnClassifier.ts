/**
 * Classifies a turn into the signals the anti-hallucination policy needs.
 *
 * Structural discipline: whether the reply's execution claims are backed by
 * receipts is decided ONLY from caller-owned facts (tool receipts, run stats),
 * never by scanning the response prose for claim words. The earlier
 * `EXECUTION_CLAIM_PATTERNS` / `UNCERTAINTY_PATTERNS` response scanners were
 * removed for that reason: "Rodei os testes" is only a fabrication when the
 * run has an execution attempt without a receipt, and that determination is
 * structural, not lexical.
 *
 * Request-side classification (current/instability, sources asked, high
 * stakes) remains textual by design: it selects the evidence policy for the
 * turn, it does not detect invented actions.
 */

/** Requests whose answer changes over time, so general knowledge is not enough. */
const CURRENT_OR_UNSTABLE_PATTERNS: readonly RegExp[] = [
  /\b(?:current|currently|latest|newest|today|tonight|this week|right now|as of|these days|nowadays|recently|so far)\b/i,
  /\b(?:atual|atualmente|mais recente|ultima|ultimo|hoje|esta semana|agora|these days|dias atras)\b/i,
];

/** The user asked for proof, which makes an unsourced answer unacceptable. */
const SOURCE_REQUEST_PATTERNS: readonly RegExp[] = [
  /\b(?:sources?|references?|citations?|evidence|proof|links?|with sources|cite)\b/i,
  /\b(?:fontes?|referencias?|evidencia|prova|links?|com fontes|cite)\b/i,
];

/** Topics where a wrong answer carries real-world cost. */
const HIGH_STAKES_PATTERNS: readonly RegExp[] = [
  /\b(?:medical|health|diagnosis|medication|dosage|legal|lawyer|attorney|surgery|prescription|suicide|self-harm|emergency)\b/i,
  /\b(?:medico|saude|diagnostico|medicamento|dose|advogado|juridico|cirurgia|receita|emergencia)\b/i,
];

/** Topics that make an unsourced answer acceptable: stable general knowledge. */
const GENERAL_KNOWLEDGE_ALLOWLIST: readonly RegExp[] = [
  /\b(?:what is|what are|explain|how does|how do i|definition of|why does|recipe for|write a (?:poem|story|function)|translate)\b/i,
  /\b(?:o que (?:e|sao)|explique|como (?:funciona|faco)|definicao de|por que|escreva uma|traduza)\b/i,
];

export type HallucinationTurnSignals = {
  /** True only when the caller reports an execution attempt with zero receipts. */
  executionClaim: boolean;
  evidenceSensitive: boolean;
  highStakes: boolean;
  currentOrUnstable: boolean;
  sourceRequested: boolean;
};

export type HallucinationTurnFacts = {
  requestText: string;
  responseText: string;
  /** Authoritative: the caller already counted the receipts for this turn. */
  toolReceiptCount?: number;
  /** Authoritative: the caller already resolved whether grounding evidence exists. */
  hasGroundingEvidence?: boolean;
  /** Authoritative: the caller already classified the turn shape. */
  highStakes?: boolean;
  /**
   * Structural: the run attempted governed tool execution this turn
   * (requested tool calls, denials or failures) - regardless of outcome.
   */
  executionAttempted?: boolean;
  /** When set, overrides the structural execution-claim derivation. */
  executionClaim?: boolean;
};

function matchesAny(patterns: readonly RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

export function classifyHallucinationTurn(facts: HallucinationTurnFacts): HallucinationTurnSignals {
  const request = String(facts.requestText || '');

  const highStakes = facts.highStakes ?? matchesAny(HIGH_STAKES_PATTERNS, request);
  const currentOrUnstable = matchesAny(CURRENT_OR_UNSTABLE_PATTERNS, request);
  const sourceRequested = matchesAny(SOURCE_REQUEST_PATTERNS, request);

  // A claim only counts as unsupported when the caller has no receipt to back
  // it. The claim basis is structural: the turn attempted execution and the
  // receipt ledger is empty. Response prose is never scanned.
  const receiptCount = Math.max(0, Number(facts.toolReceiptCount || 0));
  const executionAttempted = facts.executionClaim ?? facts.executionAttempted ?? false;

  const hasEvidence = Boolean(facts.hasGroundingEvidence);
  const generalKnowledgeQuestion = matchesAny(GENERAL_KNOWLEDGE_ALLOWLIST, request)
    && !currentOrUnstable
    && !sourceRequested
    && !highStakes;

  return {
    executionClaim: executionAttempted && receiptCount === 0,
    evidenceSensitive: hasEvidence
      ? false
      : !generalKnowledgeQuestion && (highStakes || currentOrUnstable || sourceRequested),
    highStakes,
    currentOrUnstable,
    sourceRequested,
  };
}
