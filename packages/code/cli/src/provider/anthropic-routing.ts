/**
 * Anthropic provider identity helpers.
 *
 * Vendor literals live in the provider boundary so the host runtime stays
 * provider-agnostic.
 */

export const ANTHROPIC_PROVIDER_ID = "anthropic"

export function isAnthropicProviderId(providerID: string): boolean {
  return providerID === ANTHROPIC_PROVIDER_ID || providerID.startsWith(ANTHROPIC_PROVIDER_ID)
}
