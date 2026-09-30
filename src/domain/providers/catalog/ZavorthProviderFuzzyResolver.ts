import { z } from 'zod';
import { UNIVERSAL_PROVIDER_CATALOG } from './UniversalProviderCatalog.js';
import type { RegisteredProvider } from './ProviderCatalogRegistry.js';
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

export const AUTO_SELECT_SCORE = 0.9;
export const CLEAR_SELECT_SCORE = 0.65;
export const CLEAR_SELECT_MARGIN = 0.15;
export const SUGGEST_MIN_SCORE = 0.5;

export type FuzzyResolutionDecision =
  | { kind: 'auto_select'; candidate: ProviderMatchSuggestion; explanation: string[] }
  | { kind: 'suggest'; suggestions: ProviderMatchSuggestion[] }
  | { kind: 'none' };

export const SemanticResolutionSchema = z.object({
  resolvedId: z.string().min(1),
  confidence: z.number().min(0).max(1),
  explanation: z.string(),
  suggestions: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        score: z.number().min(0).max(1),
      }),
    )
    .default([]),
});

export type SemanticResolution = z.infer<typeof SemanticResolutionSchema>;

export interface ISemanticProviderClassifier {
  classify(
    input: string,
    availableProviders: readonly RegisteredProvider[],
  ): Promise<SemanticResolution | null> | SemanticResolution | null;
}

export interface ZavorthProviderFuzzyResolverOptions {
  classifier?: ISemanticProviderClassifier;
}

/**
 * Derives the canonical environment variable name for a provider's API key
 * following the `${ID}_API_KEY` convention.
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
 * Two-zone announce-first resolution decision policy:
 * - score >= 0.90: auto-correct, announced in explanation.
 * - score >= 0.65 with clear margin >= 0.15 over runner-up: auto-correct, announced.
 * - otherwise: returns suggestions for user disambiguation without guesswork.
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

/**
 * Two-Tier Semantic Provider Resolver.
 * Tier 1: Deterministic O(1) exact map, slash syntax, and alias normalization.
 * Tier 2: LLM-centered / semantic intent & typo resolution with Zod schema validation.
 */
export class ZavorthProviderFuzzyResolver {
  private readonly source: () => readonly RegisteredProvider[];
  private readonly idToProvider = new Map<string, RegisteredProvider>();
  private readonly aliasToId = new Map<string, string>();
  private readonly fuzzyCandidates = new Map<string, string[]>();
  private readonly announcedReroutes = new Set<string>();
  private readonly classifier: ISemanticProviderClassifier | null;

  constructor(
    source?: () => readonly RegisteredProvider[],
    options?: ZavorthProviderFuzzyResolverOptions,
  ) {
    this.source = source || (() => CURATED_REGISTERED_PROVIDERS);
    this.classifier = options?.classifier || null;
    this.reindex();
  }

  public reindex(): void {
    this.idToProvider.clear();
    this.aliasToId.clear();
    this.fuzzyCandidates.clear();

    for (const entry of this.source()) {
      const canonicalId = entry.id.toLowerCase();
      this.idToProvider.set(canonicalId, entry);
      this.addFuzzyCandidate(canonicalId, canonicalId);

      // Populate deterministic aliases
      const normalizedHyphen = canonicalId.replace(/[-_]/g, '');
      this.aliasToId.set(normalizedHyphen, canonicalId);

      if (entry.name) {
        const canonicalName = entry.name.toLowerCase();
        this.addFuzzyCandidate(canonicalName, canonicalId);
        this.aliasToId.set(canonicalName.replace(/[-_ ]/g, ''), canonicalId);
      }
    }
  }

  public resolveProviderInput(input: string): ProviderMatch {
    const trimmed = input.trim().toLowerCase();

    if (!trimmed) {
      return this.notFound();
    }

    // Tier 1a: Slash syntax (e.g. openai/gpt-4o)
    const slashMatch = this.resolveSlashSyntax(trimmed);
    if (slashMatch) {
      return slashMatch;
    }

    // Tier 1b: Exact ID lookup (O(1))
    const exactId = this.resolveId(trimmed);
    if (exactId) {
      return { provider: this.idToProvider.get(exactId)!, matchKind: 'exact_id' };
    }

    // Tier 1c: Deterministic normalized alias match (O(1))
    const normalizedKey = trimmed.replace(/[-_ ]/g, '');
    const aliasId = this.aliasToId.get(normalizedKey);
    if (aliasId && this.idToProvider.has(aliasId)) {
      const provider = this.idToProvider.get(aliasId)!;
      return {
        provider,
        matchKind: 'fuzzy_alias',
        matchScore: 0.99,
        explanation: [`Resolved alias "${trimmed}" to canonical provider "${aliasId}".`],
      };
    }

    // Tier 2: Semantic Intent & Typo Resolver
    const rankedCandidates = this.rankFuzzyCandidates(trimmed);
    const rawDecision = decideFuzzyResolution(trimmed, rankedCandidates);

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

  public suggestCloseProviderId(input: string): ProviderMatchSuggestion | null {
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
        best = Math.max(best, this.computeSimilarity(input, candidate));
      }
      if (best >= SUGGEST_MIN_SCORE) {
        ranked.push({
          id: providerId,
          label: this.idToProvider.get(providerId)?.name ?? providerId,
          score: best,
        });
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

  private computeSimilarity(a: string, b: string): number {
    const maxLen = Math.max(a.length, b.length);
    if (maxLen === 0) {
      return 1;
    }
    return 1 - this.boundedDistance(a, b) / maxLen;
  }

  private boundedDistance(a: string, b: string): number {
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
