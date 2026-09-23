/**
 * Placeholder preservation validation for on-demand translation.
 *
 * Placeholders are inert tokens inside UI strings that the runtime swaps for
 * live values: `{count}`, doubled mustache tokens such as `{{baseUrl}}`,
 * paired markup tags such as `<endpoint>`/`</endpoint>`, and printf tokens
 * `%s`/`%d`. Machine translation must carry every token across verbatim.
 *
 * This module extracts tokens from source and translated text, diffs the
 * token multisets, and reports loss, gain, or count drift so callers can
 * fall back to the English source instead of shipping corrupted strings.
 * Malformed tokens (unclosed braces, numeric ICU slots, spaced placeholders)
 * are intentionally not recognized: only well-formed tokens are enforceable.
 */

/**
 * All placeholder token shapes recognized inside catalog strings, ordered so
 * doubled mustache tokens win over single-brace tokens.
 */
const PLACEHOLDER_TOKEN_PATTERN =
  /\{\{[a-zA-Z][a-zA-Z0-9_.-]*\}\}|\{[a-zA-Z][a-zA-Z0-9_.-]*\}|<\/?[a-zA-Z][a-zA-Z0-9_-]*>|%[sd]/g;

/** Result of comparing source and translated token multisets. */
export interface PlaceholderDiff {
  readonly ok: boolean;
  /** Tokens lost or reduced by translation (source has more copies). */
  readonly missing: readonly string[];
  /** Tokens invented or duplicated by translation (translated has more). */
  readonly added: readonly string[];
}

/** One string-level placeholder failure located on a dotted catalog path. */
export interface PlaceholderViolation {
  /** Dotted path of the offending entry inside the catalog tree. */
  readonly key: string;
  readonly source: string;
  readonly translated: string;
  readonly missing: readonly string[];
  readonly added: readonly string[];
}

/** Extract every placeholder token from `text`, duplicates included, in order. */
export function extractPlaceholders(text: string): readonly string[] {
  return text.match(PLACEHOLDER_TOKEN_PATTERN) ?? [];
}

/** Compare the placeholder tokens of `source` against `translated`. */
export function diffPlaceholders(source: string, translated: string): PlaceholderDiff {
  const sourceCounts = countTokens(source);
  const translatedCounts = countTokens(translated);

  const missing: string[] = [];
  for (const [token, sourceCount] of sourceCounts) {
    if ((translatedCounts.get(token) ?? 0) < sourceCount) missing.push(token);
  }

  const added: string[] = [];
  for (const [token, translatedCount] of translatedCounts) {
    if ((sourceCounts.get(token) ?? 0) < translatedCount) added.push(token);
  }

  return { ok: missing.length === 0 && added.length === 0, missing, added };
}

/**
 * Walk a source catalog tree against its translation and report every shared
 * string entry whose placeholder tokens did not survive translation. Keys
 * missing on the translated side are a structural-parity concern (owned by
 * i18n:check), not a placeholder concern, and are intentionally skipped.
 */
export function collectPlaceholderViolations(
  source: Readonly<Record<string, unknown>>,
  translated: unknown,
): readonly PlaceholderViolation[] {
  const violations: PlaceholderViolation[] = [];
  walkTree(source, translated, '', violations);
  return violations;
}

function countTokens(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of extractPlaceholders(text)) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  return counts;
}

function walkTree(
  sourceNode: unknown,
  translatedNode: unknown,
  prefix: string,
  violations: PlaceholderViolation[],
): void {
  if (typeof sourceNode === 'string') {
    if (typeof translatedNode === 'string') {
      const diff = diffPlaceholders(sourceNode, translatedNode);
      if (!diff.ok) {
        violations.push({
          key: prefix,
          source: sourceNode,
          translated: translatedNode,
          missing: diff.missing,
          added: diff.added,
        });
      }
    }
    return;
  }
  if (!isPlainRecord(sourceNode) || !isPlainRecord(translatedNode)) return;
  for (const [key, sourceValue] of Object.entries(sourceNode)) {
    if (!(key in translatedNode)) continue;
    walkTree(sourceValue, translatedNode[key], prefix ? `${prefix}.${key}` : key, violations);
  }
}

function isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
