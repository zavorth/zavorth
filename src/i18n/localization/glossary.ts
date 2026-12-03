import { createHash } from 'node:crypto';

/**
 * Unified translation glossary.
 *
 * Entries marked neverTranslate are sacred (i18n plan rule §6.2.7): machine
 * translation must carry them across verbatim — they are product names,
 * subsystem names, or protocol identifiers, never prose. Human curation may
 * deliberately adapt them, but AI translation never does.
 *
 * Enforcement happens in two places:
 * - ZavorthOnDemandTranslationService validates every synthesis and every
 *   persisted-cache load: a translated string that lost a glossary term is
 *   rejected and the English source is served instead.
 * - scripts/i18n-glossary-check.mjs gates every catalog-backed locale across
 *   the canonical catalogs, legacy namespaces, and the gateway surface, and
 *   suggests candidate terms seen in the sources.
 *
 * Invariants:
 * - Matching is case-sensitive: "Zavorth", "zavorth" (CLI binary), and
 *   "ZAVORTH_INSTANCE" (environment variable) are distinct entries.
 * - No entry may be a case-sensitive substring of another entry.
 */

/** One glossary term with its policy and optional rationale. */
export interface GlossaryEntry {
  readonly term: string;
  readonly description?: string;
  /** Sacred terms are never machine-translated; advisory terms are informational only. */
  readonly neverTranslate: boolean;
}

/** Initial glossary identified from the catalogs and the product vocabulary. */
export const GLOSSARY: readonly GlossaryEntry[] = [
  { term: 'Zavorth', description: 'Product name', neverTranslate: true },
  { term: 'zavorth', description: 'CLI binary name used in command examples', neverTranslate: true },
  { term: 'ZAVORTH_INSTANCE', description: 'Runtime instance environment variable', neverTranslate: true },
  { term: 'MCP', description: 'Model Context Protocol', neverTranslate: true },
  { term: 'Mnemos', description: 'Zavorth memory subsystem', neverTranslate: true },
  { term: 'OAuth', description: 'Authorization standard', neverTranslate: true },
  { term: 'Verdict', description: 'Planned typed-decision feature (final name)', neverTranslate: true },
  { term: 'Plugin OS', description: 'Plugin operating subsystem', neverTranslate: true },
];

/** Result of comparing glossary terms between source and translated text. */
export interface GlossaryDiff {
  readonly ok: boolean;
  /** neverTranslate terms lost or reduced by translation (source has more copies). */
  readonly missingTerms: readonly string[];
}

/** One string-level glossary failure located on a dotted catalog path. */
export interface GlossaryViolation {
  readonly key: string;
  readonly source: string;
  readonly translated: string;
  readonly missingTerms: readonly string[];
}

/** All neverTranslate terms, in declaration order. */
export function getNeverTranslateTerms(): readonly string[] {
  return GLOSSARY.filter((entry) => entry.neverTranslate).map((entry) => entry.term);
}

/** Stable version for invalidating translation memory when terminology changes. */
export function getGlossaryVersion(): string {
  return createHash('sha256')
    .update(getNeverTranslateTerms().join('\u0000'))
    .digest('hex');
}

/** Prompt invariant sentence listing every sacred term. */
export function formatGlossaryInvariant(): string {
  const terms = getNeverTranslateTerms();
  if (terms.length === 0) return 'Preserve technical product terms verbatim.';
  return `Never translate these terms; keep them verbatim: ${terms.join(', ')}.`;
}

/** Compare the glossary terms of `source` against `translated` (case-sensitive). */
export function diffGlossaryTerms(source: string, translated: string): GlossaryDiff {
  const missingTerms: string[] = [];
  for (const entry of GLOSSARY) {
    if (!entry.neverTranslate) continue;
    if (countOccurrences(source, entry.term) > countOccurrences(translated, entry.term)) {
      missingTerms.push(entry.term);
    }
  }
  return { ok: missingTerms.length === 0, missingTerms };
}

/**
 * Walk a source catalog tree against its translation and report every shared
 * string entry that lost a neverTranslate term. Keys missing on the
 * translated side are a structural-parity concern (owned by i18n:check) and
 * are intentionally skipped.
 */
export function collectGlossaryViolations(
  source: Readonly<Record<string, unknown>>,
  translated: unknown,
): readonly GlossaryViolation[] {
  const violations: GlossaryViolation[] = [];
  walkGlossaryTree(source, translated, '', violations);
  return violations;
}

function countOccurrences(text: string, term: string): number {
  if (term.length === 0) return 0;
  let count = 0;
  let index = text.indexOf(term);
  while (index !== -1) {
    count += 1;
    index = text.indexOf(term, index + term.length);
  }
  return count;
}

function walkGlossaryTree(
  sourceNode: unknown,
  translatedNode: unknown,
  prefix: string,
  violations: GlossaryViolation[],
): void {
  if (typeof sourceNode === 'string') {
    if (typeof translatedNode === 'string') {
      const diff = diffGlossaryTerms(sourceNode, translatedNode);
      if (!diff.ok) {
        violations.push({
          key: prefix,
          source: sourceNode,
          translated: translatedNode,
          missingTerms: diff.missingTerms,
        });
      }
    }
    return;
  }
  if (!isPlainRecord(sourceNode) || !isPlainRecord(translatedNode)) return;
  for (const [key, sourceValue] of Object.entries(sourceNode)) {
    if (!(key in translatedNode)) continue;
    walkGlossaryTree(sourceValue, translatedNode[key], prefix ? `${prefix}.${key}` : key, violations);
  }
}

function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
