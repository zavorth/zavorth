/**
 * Natural-language directive parsing for the review council.
 *
 * A person asks for a deep review in their own words, in Portuguese or
 * English, optionally naming a model they know. This parser is pure and
 * forgiving: it detects the council request and extracts the model hint the
 * way a person writes it, so the engine never demands technical syntax.
 */

const COUNCIL_PATTERNS = [
  /\bconselho\b/i,
  /\bcouncil\b/i,
  /\bmulti-?reviewers?\b/i,
  /\bv[áa]rios revisores\b/i,
  /\brevis[ãa]o (?:profunda|adversarial|completa|cruzada)\b/i,
  /\bdeep review\b/i,
  /\badversarial review\b/i,
  /\brevisar com (?:o |um )?(?:time|grupo|conselho|modelo)\b/i,
];

const MODEL_HINT_PATTERNS: RegExp[] = [
  /\b(?:usando|usar|com|no|na|via|pelo|pela)\s+(?:o\s+)?(?:modelo|model)\s+([\w.\-/]+)/i,
  /\bmodel(?:o)?\s*[=:]\s*([\w.\-/]+)/i,
  /\busing\s+(?:the\s+)?(?:model\s+)?([\w.\-/]+)/i,
  /\bwith\s+(?:the\s+)?model\s+([\w.\-/]+)/i,
  /\b(?:conselho|council)\s+(?:usando|com|using|with)\s+(?:o\s+)?(?:modelo\s+)?([\w.\-/]+)/i,
];

const MODEL_STOPWORDS = new Set([
  'o', 'a', 'os', 'as', 'um', 'uma', 'modelo', 'model', 'the', 'auto', 'automatico', 'automático',
  'automatic', 'default', 'padrao', 'padrão', 'conselho', 'council', 'revisao', 'revisão', 'review',
]);

export type ReviewCouncilDirective = {
  councilRequested: boolean;
  modelHint: string | null;
};

/**
 * Reads a free-text request and reports whether the council was asked for and
 * which model the person named. Absent a hint, the engine chooses automatically.
 */
export function parseReviewCouncilDirective(text: string): ReviewCouncilDirective {
  const source = String(text ?? '');
  const councilRequested = COUNCIL_PATTERNS.some((pattern) => pattern.test(source));

  let modelHint: string | null = null;
  for (const pattern of MODEL_HINT_PATTERNS) {
    const match = source.match(pattern);
    const candidate = match?.[1]?.trim().replace(/[.,;:!?]+$/, '');
    if (candidate && !MODEL_STOPWORDS.has(candidate.toLowerCase())) {
      modelHint = candidate;
      break;
    }
  }

  return { councilRequested, modelHint };
}
