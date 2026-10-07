/**
 * Classifies a turn into the signals the anti-hallucination policy needs.
 *
 * The policy service itself is deliberately signal-driven: it never inspects
 * prose, so the decision of what counts as an execution claim lives here, in
 * one place, instead of as ad-hoc regexes scattered through the agent loop.
 *
 * The caller owns the authoritative facts it already has - tool receipts, the
 * task shape, whether grounding evidence was attached - and those are passed
 * straight through. Text scanning only fills in what the caller cannot know.
 */

/** Words that assert an action already happened, in the languages Zavorth serves. */
const EXECUTION_CLAIM_PATTERNS: readonly RegExp[] = [
  // English
  /\b(?:i|we)\s+(?:have\s+)?(?:already\s+)?(?:ran|run|executed|created|deployed|installed|sent|applied|committed|published|generated|fixed|updated|deleted|removed|built|tested)\b/i,
  /\b(?:it|that|this)\s+(?:has\s+)?been\s+(?:deployed|installed|sent|created|applied|committed|published|generated)\b/i,
  /\ball\s+(?:tests?|checks?)\s+(?:passed|succeeded|are green)\b/i,
  /\bsuccessfully\s+(?:ran|executed|deployed|installed|created|sent|applied)\b/i,
  // Portuguese
  /\b(?:eu|nos)\s+(?:ja\s+)?(?:executei|rodei|roda|criei|criamos|gerei|geramos|instalei|instalamos|enviei|enviamos|aplicuei|apliquei|fiz|fizemos|deployei|commit|commitei|testei)\b/i,
  /\bfoi\s+(?:executado|criado|enviado|aplicado|instalado|publicado|gerado)\b/i,
  /\b(?:tudo|os testes)\s+(?:passou|passaram|rodou|rodaram|funcionou)\b/i,
];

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

/** Phrases that already mark the answer as unverified, so it needs no warning. */
const UNCERTAINTY_PATTERNS: readonly RegExp[] = [
  /\b(?:i (?:do not|don't|cannot|can't) (?:know|verify|confirm)|not (?:verified|confirmed)|unverified|i'?m not sure|i am not sure|cannot confirm|needs verification|verification (?:is )?needed|no evidence|without (?:access|evidence))\b/i,
  /\b(?:nao (?:sei|posso) (?:confirmar|verificar)|nao verificado|sem (?:acesso|evidencia)|precisa de verificacao)\b/i,
];

/** Topics that make an unsourced answer acceptable: stable general knowledge. */
const GENERAL_KNOWLEDGE_ALLOWLIST: readonly RegExp[] = [
  /\b(?:what is|what are|explain|how does|how do i|definition of|why does|recipe for|write a (?:poem|story|function)|translate)\b/i,
  /\b(?:o que (?:e|sao)|explique|como (?:funciona|faco)|definicao de|por que|escreva uma|traduza)\b/i,
];

export type HallucinationTurnSignals = {
  executionClaim: boolean;
  evidenceSensitive: boolean;
  highStakes: boolean;
  currentOrUnstable: boolean;
  sourceRequested: boolean;
  responseAlreadyUncertain: boolean;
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
  /** When set, overrides text scanning for execution claims. */
  executionClaim?: boolean;
};

function matchesAny(patterns: readonly RegExp[], text: string): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

export function classifyHallucinationTurn(facts: HallucinationTurnFacts): HallucinationTurnSignals {
  const request = String(facts.requestText || '');
  const response = String(facts.responseText || '');

  const highStakes = facts.highStakes ?? matchesAny(HIGH_STAKES_PATTERNS, request);
  const currentOrUnstable = matchesAny(CURRENT_OR_UNSTABLE_PATTERNS, request);
  const sourceRequested = matchesAny(SOURCE_REQUEST_PATTERNS, request);

  // A claim only counts as unsupported when the caller has no receipt to back it.
  const receiptCount = Math.max(0, Number(facts.toolReceiptCount || 0));
  const claimsExecution = facts.executionClaim ?? matchesAny(EXECUTION_CLAIM_PATTERNS, response);

  const hasEvidence = Boolean(facts.hasGroundingEvidence);
  const responseAlreadyUncertain = matchesAny(UNCERTAINTY_PATTERNS, response);
  const generalKnowledgeQuestion = matchesAny(GENERAL_KNOWLEDGE_ALLOWLIST, request)
    && !currentOrUnstable
    && !sourceRequested
    && !highStakes;

  return {
    executionClaim: claimsExecution && receiptCount === 0,
    evidenceSensitive: hasEvidence
      ? false
      : !generalKnowledgeQuestion && (highStakes || currentOrUnstable || sourceRequested),
    highStakes,
    currentOrUnstable,
    sourceRequested,
    responseAlreadyUncertain,
  };
}