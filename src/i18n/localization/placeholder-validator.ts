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

/** One ICU MessageFormat skeleton failure located on a dotted catalog path. */
export interface IcuViolation {
  readonly key: string;
  readonly source: string;
  readonly translated: string;
  readonly reason: 'missing-skeleton' | 'malformed-skeleton';
}

/**
 * ICU MessageFormat syntax is locale-invariant. The argument name, the
 * `plural`/`select`/`selectordinal` type, and the `zero|one|two|few|many|other`
 * branch labels are parse keywords: they are matched by category name, never
 * displayed, and must stay ASCII in every locale. Only the branch bodies are
 * human-readable and therefore translatable.
 *
 * Machine translation routinely rewrites those keywords into the target
 * language (`{count, plural, one {# model} other {# models}}` becomes
 * `{عدد, جمع, واحد {...} آخر {...}}`), which no longer parses as ICU and throws
 * at render time. Placeholder parity cannot catch it because the braces still
 * balance, so this module owns the check.
 */
const ICU_HEAD_PATTERN = /\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*,\s*(plural|select|selectordinal)\s*,/;
const ICU_CATEGORIES: ReadonlySet<string> = new Set([
  'zero',
  'one',
  'two',
  'few',
  'many',
  'other',
]);

/** True when `text` contains at least one ICU MessageFormat expression. */
export function hasIcuMessage(text: string): boolean {
  return ICU_HEAD_PATTERN.test(text);
}

/**
 * Validate that `translated` is still parseable ICU whenever `source` is.
 *
 * A locale may legitimately declare more plural categories than English
 * (Russian and Czech need `few`/`many`, Arabic needs `zero`/`two`), so branch
 * labels are not compared against the source. What must hold is that the
 * keywords are still ASCII ICU keywords, the argument and type survive, braces
 * balance, and the mandatory `other` fallback is present.
 */
export function diffIcuSkeleton(
  source: string,
  translated: string,
): { ok: boolean; reason?: IcuViolation['reason'] } {
  if (!hasIcuMessage(source)) return { ok: true };
  if (!hasIcuMessage(translated)) return { ok: false, reason: 'missing-skeleton' };

  const sourceHead = ICU_HEAD_PATTERN.exec(source);
  const translatedHead = ICU_HEAD_PATTERN.exec(translated);
  if (
    sourceHead?.[1] !== translatedHead?.[1] ||
    sourceHead?.[2] !== translatedHead?.[2]
  ) {
    return { ok: false, reason: 'malformed-skeleton' };
  }

  // Only the ICU expression body is scanned for branch keywords. Prose that
  // precedes it ("Successfully imported {count, ...") must not be mistaken for
  // a branch label, so the body is extracted by brace balance first. A
  // translated keyword (Arabic `وحدة`, Hindi `एक`) lands here and fails.
  const body = extractIcuBody(translated);
  if (body === null) return { ok: false, reason: 'malformed-skeleton' };
  for (const match of body.matchAll(/([a-zA-Z]+)\s*\{/g)) {
    const label = match[1];
    if (label === undefined) continue;
    if (!ICU_CATEGORIES.has(label)) return { ok: false, reason: 'malformed-skeleton' };
  }

  if (!hasCategory(body, 'other')) return { ok: false, reason: 'malformed-skeleton' };
  if (!bracesBalanced(translated)) return { ok: false, reason: 'malformed-skeleton' };

  return { ok: true };
}

/**
 * Return the text from the opening `{` of the first ICU expression through its
 * matching `}`, or `null` when the braces never balance.
 */
function extractIcuBody(text: string): string | null {
  const head = ICU_HEAD_PATTERN.exec(text);
  if (!head) return null;
  const start = text.indexOf('{', head.index);
  if (start < 0) return null;
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return null;
}

function hasCategory(text: string, category: string): boolean {
  return new RegExp(`(?:^|[^a-zA-Z])${category}\\s*\\{`).test(text);
}

function bracesBalanced(text: string): boolean {
  let depth = 0;
  for (const char of text) {
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

/**
 * Walk a source catalog tree and report ICU strings that are no longer
 * parseable. Keys absent from the translation are skipped for the same reason
 * as placeholder parity: that is a structural concern owned by i18n:check.
 */
export function collectIcuViolations(
  source: Readonly<Record<string, unknown>>,
  translated: unknown,
): readonly IcuViolation[] {
  const violations: IcuViolation[] = [];
  walkIcuTree(source, translated, '', violations);
  return violations;
}

function walkIcuTree(
  sourceNode: unknown,
  translatedNode: unknown,
  prefix: string,
  violations: IcuViolation[],
): void {
  if (typeof sourceNode === 'string') {
    if (typeof translatedNode !== 'string') return;
    const diff = diffIcuSkeleton(sourceNode, translatedNode);
    if (!diff.ok) {
      violations.push({
        key: prefix,
        source: sourceNode,
        translated: translatedNode,
        reason: diff.reason ?? 'malformed-skeleton',
      });
    }
    return;
  }
  if (!isPlainRecord(sourceNode) || !isPlainRecord(translatedNode)) return;
  for (const [key, sourceValue] of Object.entries(sourceNode)) {
    if (!(key in translatedNode)) continue;
    walkIcuTree(sourceValue, translatedNode[key], prefix ? `${prefix}.${key}` : key, violations);
  }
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
