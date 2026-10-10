/**
 * Unified Unicode Text Normalization.
 * Applies Unicode NFKD canonical decomposition, strips combining diacritical marks,
 * and performs casefold for robust text search, lexical matching, FTS tokenization, and node IDs.
 * Strictly typed (Zero any) and EN-First.
 */

/**
 * Normalizes text via NFKD decomposition, removes combining diacritics,
 * and returns trimmed lowercase text.
 */
export function normalizeText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

/**
 * Tokenizes normalized text into alphanumeric tokens for lexical and FTS operations.
 */
export function tokenizeNormalizedText(text: string | null | undefined): string[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];
  return normalized
    .split(/[\s\-_,.:;!?'"()\[\]{}<>\/\\+=*&^%$#@~`|]+/)
    .filter((token) => token.length > 0);
}
