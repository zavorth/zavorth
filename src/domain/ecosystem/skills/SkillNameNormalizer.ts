/**
 * SkillNameNormalizer - canonical name pipeline for skill frontmatter.
 *
 * A declared skill name is human input: spaces, accents, punctuation, emoji,
 * underscores, mixed case. This pipeline derives the stable slug used by
 * identifiers, catalog ids, and matching, while the declared text stays
 * available as the display name. One deterministic path, no special cases:
 * the same declared name always yields the same slug, and an input that is
 * already a slug passes through unchanged.
 */

const SEPARATORS = /[\s_]+/g;
const DIACRITICS = /[\u0300-\u036f]/g;
const DISALLOWED = /[^\p{L}\p{N}-]+/gu;
const HYPHEN_RUNS = /-{2,}/g;

/**
 * Derives the canonical slug of a declared skill name.
 *
 * Unicode-aware: accents fold to base letters, so accented and unaccented spellings normalize identically,
 * any separator run collapses to a single hyphen, disallowed characters
 * (punctuation, emoji, symbols) are removed, and the result is trimmed of
 * hyphens. Returns an empty string when nothing usable remains, which the
 * frontmatter schema reports as a structural validation failure.
 */
export function normalizeSkillName(declaredName: string): string {
  return String(declaredName ?? '')
    .normalize('NFKD')
    .replace(DIACRITICS, '')
    .toLowerCase()
    .replace(SEPARATORS, '-')
    .replace(DISALLOWED, '')
    .replace(HYPHEN_RUNS, '-')
    .replace(/^-+|-+$/g, '');
}
