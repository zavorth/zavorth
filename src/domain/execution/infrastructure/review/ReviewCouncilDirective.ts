/**
 * Council request detection.
 *
 * The engine only answers one question: was the council asked for? Everything
 * else the person wrote — which model, which provider, how many reviewers —
 * stays in the message for the assistant to interpret, because the assistant
 * has the catalog and the conversation. The engine never parses preferences.
 */

const COUNCIL_PATTERNS = [
  /\bconselho\b/i,
  /\bcouncil\b/i,
  /\bmulti-?reviewers?\b/i,
  /\bv[áa]rios revisores\b/i,
  /\btime de revisores\b/i,
  /\breview team\b/i,
  /\brevis[ç]?[ãa]o\s+(?:\S+\s+)?(?:profunda|adversarial|completa|cruzada|colaborativa)\b/i,
  /\bdeep review\b/i,
  /\badversarial review\b/i,
  /\brevisar com (?:o |um )?(?:time|grupo|conselho)\b/i,
];

export type ReviewCouncilDirective = {
  councilRequested: boolean;
};

export function parseReviewCouncilDirective(text: string): ReviewCouncilDirective {
  const source = String(text ?? '');
  return {
    councilRequested: COUNCIL_PATTERNS.some((pattern) => pattern.test(source)),
  };
}
