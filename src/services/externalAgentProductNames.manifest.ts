/**
 * Third-party product marketing terms. Labels matching these are neutralized so
 * operator-facing surfaces stay brand-agnostic (denylist data, not behavior).
 */
export const THIRD_PARTY_PRODUCT_MARKETING_TERMS: readonly string[] = [
  'claude',
  'cursor',
  'openclaw',
  'hermes',
];

export function looksLikeThirdPartyProductLabel(label: string): boolean {
  const normalized = String(label || '').toLowerCase();
  return THIRD_PARTY_PRODUCT_MARKETING_TERMS.some((term) => normalized.includes(term));
}
