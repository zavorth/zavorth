/**
 * Safety-tier classification for on-demand translation.
 *
 * Policy (docs/i18n.md; i18n plan rule §6.2.6):
 * - Tier 1 — catalog-backed locales (every registry locale with a builtin
 *   catalog): the repository catalog is served first, and validated AI may
 *   fill sections the catalog does not carry. This is capability-based, not
 *   a hardcoded pair.
 * - Tier 2 — registry locales without a builtin catalog but covered by
 *   translation memory: TM-first with validated AI fallback.
 * - Tier 3 — registry locales without catalog or TM plus undeclared locales:
 *   best-effort validated AI with low-confidence tracking. Undeclared locales
 *   follow the configured policy ("translate-best-effort" or "refuse").
 *
 * The tier policy data lives in config/i18n-safety.json (bundled here via a
 * JSON import so packaged CLIs carry it); the locale registry itself remains
 * the single declarer of which languages exist (localeContracts.ts).
 */

import { resolveLocaleTag, type SupportedLocale } from './localeContracts.js';
import { BUILTIN_CATALOGS } from '../catalogs/index.js';
import safetyPolicyJson from '../../../config/i18n-safety.json';

export type TranslationSafetyTier = 1 | 2 | 3;

export type TranslationSource = 'catalog' | 'translation-memory' | 'ai-validated';

export type TranslationOutcomeKind =
  | 'catalog-served'
  | 'ai-validated'
  | 'tm-served'
  | 'invariant-served'
  | 'fallback-english'
  | 'refused'
  | 'user-improved';

export type UndeclaredLocalePolicy = 'translate-best-effort' | 'refuse';

/** Tier policy resolved for one input tag. */
export interface SafetyTierPolicy {
  readonly tier: TranslationSafetyTier;
  /** Canonical registry tag, or null when the input tag is undeclared. */
  readonly canonical: SupportedLocale | null;
  readonly declared: boolean;
  readonly catalogBackedLocale: boolean;
  /** Whether the on-demand pipeline may call the provider for catalog text. */
  readonly allowsAiSynthesis: boolean;
  /** Best-effort machine translation without catalog or TM backing. */
  readonly lowConfidence: boolean;
  readonly allowedSources: readonly TranslationSource[];
}

/** Declarative tier policy mirrored from config/i18n-safety.json. */
export interface SafetyPolicyConfig {
  readonly undeclaredLocalePolicy: UndeclaredLocalePolicy;
  readonly tiers: {
    readonly tier1: { readonly allowedSources: readonly TranslationSource[] };
    readonly tier2: { readonly allowedSources: readonly TranslationSource[] };
    readonly tier3: { readonly allowedSources: readonly TranslationSource[] };
  };
}

/** Confidence counters for one locale, recorded per translation event. */
export interface TierConfidenceCounters {
  readonly tier: TranslationSafetyTier;
  readonly declared: boolean;
  catalogServed: number;
  aiValidated: number;
  tmServed: number;
  invariantServed: number;
  fallbackEnglish: number;
  refused: number;
  userImproved: number;
}

export type TranslationConfidenceStats = Readonly<Record<string, TierConfidenceCounters>>;

export interface SafetyTierManagerOptions {
  /** Overrides the bundled policy (config/i18n-safety.json) — mainly for tests. */
  readonly safetyPolicy?: SafetyPolicyConfig;
  /** Overrides the catalog-backed set; defaults to every locale with a builtin catalog. */
  readonly catalogBackedLocales?: ReadonlySet<SupportedLocale>;
  /** Reports whether a locale has translation-memory coverage (Tier 2 probe). */
  readonly translationMemoryAvailable?: (locale: SupportedLocale) => boolean;
  /** Observes every recorded translation event (coverage-metrics sink). */
  readonly onOutcome?: (locale: string, kind: TranslationOutcomeKind, bucket: 'catalog' | 'dynamic') => void;
}

const VALID_SOURCES: readonly string[] = ['catalog', 'translation-memory', 'ai-validated'];

function isAllowedSourceArray(value: unknown): value is readonly TranslationSource[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((entry) => typeof entry === 'string' && (VALID_SOURCES as readonly string[]).includes(entry))
  );
}

function isSafetyPolicyConfig(value: unknown): value is SafetyPolicyConfig {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  if (
    record.undeclaredLocalePolicy !== 'translate-best-effort' &&
    record.undeclaredLocalePolicy !== 'refuse'
  ) {
    return false;
  }
  const tiers = record.tiers;
  if (tiers === null || typeof tiers !== 'object') return false;
  const tierRecord = tiers as Record<string, unknown>;
  for (const tierName of ['tier1', 'tier2', 'tier3']) {
    const tier = tierRecord[tierName];
    if (tier === null || typeof tier !== 'object') return false;
    if (!isAllowedSourceArray((tier as Record<string, unknown>).allowedSources)) return false;
  }
  return true;
}

function sourcePermitsAi(sources: readonly TranslationSource[]): boolean {
  return sources.includes('ai-validated');
}

const bundledSafetyPolicy: SafetyPolicyConfig = (() => {
  const parsed: unknown = safetyPolicyJson;
  if (!isSafetyPolicyConfig(parsed)) {
    throw new Error('config/i18n-safety.json: invalid safety policy payload');
  }
  return parsed;
})();

/** Classifies locales into safety tiers and records confidence outcomes. */
export class SafetyTierManager {
  private readonly undeclaredPolicy: UndeclaredLocalePolicy;
  private readonly tier1Sources: readonly TranslationSource[];
  private readonly tier2Sources: readonly TranslationSource[];
  private readonly tier3Sources: readonly TranslationSource[];
  private readonly catalogBackedLocales: ReadonlySet<SupportedLocale>;
  private readonly translationMemoryAvailable?: (locale: SupportedLocale) => boolean;
  private readonly onOutcome?: SafetyTierManagerOptions['onOutcome'];
  private readonly counters: Map<string, TierConfidenceCounters>;

  public constructor(options: SafetyTierManagerOptions = {}) {
    const policy = options.safetyPolicy ?? bundledSafetyPolicy;
    if (!isSafetyPolicyConfig(policy)) {
      throw new Error('SafetyTierManager: invalid safety policy payload');
    }
    this.undeclaredPolicy = policy.undeclaredLocalePolicy;
    this.tier1Sources = [...policy.tiers.tier1.allowedSources];
    this.tier2Sources = [...policy.tiers.tier2.allowedSources];
    this.tier3Sources = [...policy.tiers.tier3.allowedSources];
    this.catalogBackedLocales =
      options.catalogBackedLocales ??
      (new Set(Object.keys(BUILTIN_CATALOGS)) as ReadonlySet<SupportedLocale>);
    this.translationMemoryAvailable = options.translationMemoryAvailable;
    this.onOutcome = options.onOutcome;
    this.counters = new Map();
  }

  /** Resolve the safety policy for any input tag (canonical, alias, or raw). */
  public resolveSafetyTier(inputTag: string): SafetyTierPolicy {
    const canonical = resolveLocaleTag(inputTag);

    if (canonical !== null && this.catalogBackedLocales.has(canonical)) {
      return {
        tier: 1,
        canonical,
        declared: true,
        catalogBackedLocale: true,
        allowsAiSynthesis: sourcePermitsAi(this.tier1Sources),
        lowConfidence: false,
        allowedSources: this.tier1Sources,
      };
    }

    if (canonical !== null) {
      const hasTranslationMemory = this.translationMemoryAvailable?.(canonical) ?? false;
      if (hasTranslationMemory) {
        return {
          tier: 2,
          canonical,
          declared: true,
          catalogBackedLocale: false,
          allowsAiSynthesis: sourcePermitsAi(this.tier2Sources),
          lowConfidence: false,
          allowedSources: this.tier2Sources,
        };
      }
      return {
        tier: 3,
        canonical,
        declared: true,
        catalogBackedLocale: false,
        allowsAiSynthesis: sourcePermitsAi(this.tier3Sources),
        lowConfidence: true,
        allowedSources: this.tier3Sources,
      };
    }

    return {
      tier: 3,
      canonical: null,
      declared: false,
      catalogBackedLocale: false,
      allowsAiSynthesis:
        this.undeclaredPolicy === 'translate-best-effort' && sourcePermitsAi(this.tier3Sources),
      lowConfidence: true,
      allowedSources: this.tier3Sources,
    };
  }

  /**
   * Record one translation event outcome for an input tag. Counters key on
   * the canonical registry tag when the input resolves, so alias forms roll
   * into the same locale entry. `bucket` distinguishes catalog-side flows
   * from ephemeral dynamic text for coverage metrics; it defaults to catalog.
   */
  public recordTranslationOutcome(
    inputTag: string,
    kind: TranslationOutcomeKind,
    bucket: 'catalog' | 'dynamic' = 'catalog',
  ): void {
    const policy = this.resolveSafetyTier(inputTag);
    const key = policy.canonical ?? inputTag.trim().toLowerCase();
    const existing = this.counters.get(key) ?? {
      tier: policy.tier,
      declared: policy.declared,
      catalogServed: 0,
      aiValidated: 0,
      tmServed: 0,
      invariantServed: 0,
      fallbackEnglish: 0,
      refused: 0,
      userImproved: 0,
    };
    switch (kind) {
      case 'catalog-served':
        existing.catalogServed += 1;
        break;
      case 'ai-validated':
        existing.aiValidated += 1;
        break;
      case 'tm-served':
        existing.tmServed += 1;
        break;
      case 'invariant-served':
        existing.invariantServed += 1;
        break;
      case 'fallback-english':
        existing.fallbackEnglish += 1;
        break;
      case 'refused':
        existing.refused += 1;
        break;
      case 'user-improved':
        existing.userImproved += 1;
        break;
    }
    this.counters.set(key, existing);
    this.onOutcome?.(key, kind, bucket);
  }

  /** Point-in-time snapshot of per-locale confidence counters. */
  public getConfidenceStats(): TranslationConfidenceStats {
    const snapshot: Record<string, TierConfidenceCounters> = {};
    for (const [key, value] of this.counters) {
      snapshot[key] = { ...value };
    }
    return snapshot;
  }
}
