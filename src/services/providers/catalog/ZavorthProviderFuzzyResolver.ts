import { UNIVERSAL_PROVIDER_CATALOG } from './UniversalProviderCatalog';
import type { RegisteredProvider } from './ProviderCatalogRegistry';
import { logger } from '../../../logger.js';

const CURATED_REGISTERED_PROVIDERS: readonly RegisteredProvider[] = UNIVERSAL_PROVIDER_CATALOG.map((entry) => ({
  ...entry,
  custom: false,
}));

export interface ProviderMatchSuggestion {
  id: string;
  label: string;
  score: number;
}

export interface ProviderMatch {
  provider: RegisteredProvider | null;
  requestedModel?: string;
  matchKind: 'exact_id' | 'slash_syntax' | 'fuzzy_alias' | 'not_found';
  matchScore?: number;
  explanation?: string[];
  suggestions?: ProviderMatchSuggestion[];
}

const AUTO_SELECT_SCORE = 0.9;
const CLEAR_SELECT_SCORE = 0.65;
const CLEAR_SELECT_MARGIN = 0.15;
const SUGGEST_MIN_SCORE = 0.5;

export type FuzzyResolutionDecision =
  | { kind: 'auto_select'; candidate: ProviderMatchSuggestion; explanation: string[] }
  | { kind: 'suggest'; suggestions: ProviderMatchSuggestion[] }
  | { kind: 'none' };

/**
 * Env-var NAME a provider id implies under the registry's `${ID}_API_KEY`
 * convention (the same normalization custom registrations use). Name only —
 * this helper never touches env values.
 */
export function deriveApiKeyEnvNameFromId(id: string): string {
  const normalized = String(id ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return normalized ? `${normalized}_API_KEY` : '';
}

/**
 * Two-zone announce-first fuzzy policy:
 * - score >= 0.90: auto-correct, always announced in `explanation`.
 * - score >= 0.65 with a single clear winner (margin >= 0.15 over runner-up): auto-correct, announced.
 * - otherwise: never guess; return up to 3 suggestions so the user can pick.
 */
export function decideFuzzyResolution(
  input: string,
  candidates: readonly ProviderMatchSuggestion[],
): FuzzyResolutionDecision {
  const [top, runnerUp] = candidates;
  if (!top) {
    return { kind: 'none' };
  }
  const uniquelyClear =
    top.score >= CLEAR_SELECT_SCORE && (!runnerUp || top.score - runnerUp.score >= CLEAR_SELECT_MARGIN);
  if (top.score >= AUTO_SELECT_SCORE || uniquelyClear) {
    return {
      kind: 'auto_select',
      candidate: top,
      explanation: [`Auto-corrected "${input}" to "${top.id}" (similarity ${top.score.toFixed(2)}).`],
    };
  }
  return { kind: 'suggest', suggestions: candidates.slice(0, 3) };
}

export class ZavorthProviderFuzzyResolver {
  private readonly source: () => readonly RegisteredProvider[];
  private readonly idToProvider = new Map<string, RegisteredProvider>();
  private readonly fuzzyCandidates = new Map<string, string[]>();
  private readonly announcedReroutes = new Set<string>();

  constructor(source?: () => readonly RegisteredProvider[]) {
    this.source = source || (() => CURATED_REGISTERED_PROVIDERS);
    this.reindex();
  }

  reindex(): void {
    this.idToProvider.clear();
    this.fuzzyCandidates.clear();
    for (const entry of this.source()) {
      this.idToProvider.set(entry.id.toLowerCase(), entry);
      this.addFuzzyCandidate(entry.id, entry.id);
      if (entry.name) {
        this.addFuzzyCandidate(entry.name.toLowerCase(), entry.id);
      }
    }
  }

  resolveProviderInput(input: string): ProviderMatch {
    const trimmed = input.trim().toLowerCase();

    if (!trimmed) {
      return this.notFound();
    }

    const slashMatch = this.resolveSlashSyntax(trimmed);
    if (slashMatch) {
      return slashMatch;
    }

    const exactId = this.resolveId(trimmed);
    if (exactId) {
      return { provider: this.idToProvider.get(exactId)!, matchKind: 'exact_id' };
    }

    const rawDecision = decideFuzzyResolution(trimmed, this.rankFuzzyCandidates(trimmed));
    if (rawDecision.kind === 'auto_select') {
      return this.toFuzzyAliasMatch(trimmed, rawDecision);
    }

    let strippedDecision: FuzzyResolutionDecision | null = null;
    const stripped = this.stripModelSuffix(trimmed);
    if (stripped !== trimmed) {
      const strippedId = this.resolveId(stripped);
      if (strippedId) {
        return { provider: this.idToProvider.get(strippedId)!, matchKind: 'exact_id' };
      }
      strippedDecision = decideFuzzyResolution(stripped, this.rankFuzzyCandidates(stripped));
      if (strippedDecision.kind === 'auto_select') {
        return this.toFuzzyAliasMatch(trimmed, strippedDecision);
      }
    }

    if (rawDecision.kind === 'suggest') {
      return this.notFound(rawDecision.suggestions);
    }
    if (strippedDecision?.kind === 'suggest') {
      return this.notFound(strippedDecision.suggestions);
    }
    return this.notFound();
  }

  /**
   * Registration-time near-match query for `provider add`: returns the single
   * clear-winner provider the resolver's own fuzzy policy would auto-select
   * for this input (similarity at or above 0.90, or at or above 0.65 with a
   * 0.15 margin over the runner-up), with score strictly below 1.0 — a perfect
   * match is an existing provider, not a typo. Pure query — it never re-routes
   * and never emits re-route warnings; callers present the suggestion and the
   * user decides.
   */
  suggestCloseProviderId(input: string): ProviderMatchSuggestion | null {
    const trimmed = input.trim().toLowerCase();
    if (!trimmed || this.resolveId(trimmed)) {
      return null;
    }
    const decisions: FuzzyResolutionDecision[] = [
      decideFuzzyResolution(trimmed, this.rankFuzzyCandidates(trimmed)),
    ];
    const stripped = this.stripModelSuffix(trimmed);
    if (stripped !== trimmed) {
      decisions.push(decideFuzzyResolution(stripped, this.rankFuzzyCandidates(stripped)));
    }
    for (const decision of decisions) {
      if (decision.kind === 'auto_select' && decision.candidate.score < 1) {
        return decision.candidate;
      }
    }
    return null;
  }

  private toFuzzyAliasMatch(
    typedInput: string,
    decision: { candidate: ProviderMatchSuggestion; explanation: string[] },
  ): ProviderMatch {
    const provider = this.idToProvider.get(decision.candidate.id)!;
    this.announceReroute(typedInput, decision.candidate, provider);
    return {
      provider,
      matchKind: 'fuzzy_alias',
      matchScore: decision.candidate.score,
      explanation: decision.explanation,
    };
  }

  /**
   * Resolution-time transparency for the announce-first policy: every
   * non-exact auto-correction is WARNED once per (typed → resolved) pair,
   * naming the typed id, the routed-to id, the similarity, and the credential
   * env NAME the runtime will read — never a value. When the routed provider's
   * env name also diverges from the typed id's `${ID}_API_KEY` convention,
   * a second one-line warn makes the credential mismatch impossible to miss.
   */
  private announceReroute(
    typedInput: string,
    candidate: ProviderMatchSuggestion,
    provider: RegisteredProvider | null,
  ): void {
    if (!provider) {
      return;
    }
    const announceKey = `${typedInput}|${candidate.id}`;
    if (this.announcedReroutes.has(announceKey)) {
      return;
    }
    this.announcedReroutes.add(announceKey);
    const credentialEnvName = provider.apiKeyEnv || provider.envKey || provider.envKeys?.[0] || null;
    logger.warn(
      `[ProviderFuzzyResolver] re-routed "${typedInput}" to provider "${candidate.id}" (similarity ${candidate.score.toFixed(2)})`
      + (credentialEnvName ? `; credentials are read from ${credentialEnvName}` : ''),
    );
    const expectedEnvName = deriveApiKeyEnvNameFromId(typedInput);
    if (credentialEnvName && expectedEnvName && credentialEnvName !== expectedEnvName) {
      logger.warn(
        `[ProviderFuzzyResolver] api-key env divergence: expected ${expectedEnvName} for "${typedInput}" but resolved provider "${candidate.id}" reads ${credentialEnvName}`,
      );
    }
  }

  private notFound(suggestions?: ProviderMatchSuggestion[]): ProviderMatch {
    return {
      provider: null,
      matchKind: 'not_found',
      explanation: [
        'Provider not found.',
        ...(suggestions?.length
          ? [`Did you mean: ${suggestions.map((s) => s.id).join(', ')}?`]
          : []),
      ],
      suggestions,
    };
  }

  private addFuzzyCandidate(candidate: string, providerId: string): void {
    const existing = this.fuzzyCandidates.get(providerId);
    if (existing) {
      if (!existing.includes(candidate)) {
        existing.push(candidate);
      }
    } else {
      this.fuzzyCandidates.set(providerId, [candidate]);
    }
  }

  private resolveSlashSyntax(input: string): ProviderMatch | null {
    if (!input.includes('/')) {
      return null;
    }
    const separator = input.indexOf('/');
    const providerPart = input.slice(0, separator);
    const modelPart = input.slice(separator + 1);
    const providerId = this.resolveId(providerPart);
    if (providerId) {
      return {
        provider: this.idToProvider.get(providerId)!,
        requestedModel: modelPart,
        matchKind: 'slash_syntax',
      };
    }
    return null;
  }

  private resolveId(input: string): string | null {
    if (this.idToProvider.has(input)) {
      return input;
    }
    return null;
  }

  private rankFuzzyCandidates(input: string): ProviderMatchSuggestion[] {
    if (input.includes('-compatible-') || input.includes('-custom-') || input.includes('-gateway-')) {
      return [];
    }
    const ranked: ProviderMatchSuggestion[] = [];
    for (const [providerId, candidates] of this.fuzzyCandidates) {
      let best = 0;
      for (const candidate of candidates) {
        best = Math.max(best, this.similarity(input, candidate));
      }
      if (best >= SUGGEST_MIN_SCORE) {
        ranked.push({ id: providerId, label: this.idToProvider.get(providerId)?.name ?? providerId, score: best });
      }
    }
    return ranked.sort((a, b) => b.score - a.score);
  }

  private stripModelSuffix(input: string): string {
    if (input.includes('-compatible-') || input.includes('-custom-') || input.includes('-gateway-')) {
      return input;
    }
    const separator = input.indexOf('-');
    return separator === -1 ? input : input.slice(0, separator);
  }

  private similarity(a: string, b: string): number {
    const maxLen = Math.max(a.length, b.length);
    if (maxLen === 0) {
      return 1;
    }
    return 1 - this.levenshteinDistance(a, b) / maxLen;
  }

  private levenshteinDistance(a: string, b: string): number {
    const previous = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let current = previous[0] + 1;
      for (let j = 1; j <= b.length; j++) {
        const next = Math.min(
          previous[j] + 1,
          current + 1,
          previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        );
        previous[j - 1] = current;
        current = next;
      }
      previous[b.length] = current;
    }
    return previous[b.length];
  }
}
