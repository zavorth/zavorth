/**
 * Credential honesty contract (system-wide).
 *
 * Shared by every install/config surface (MCP marketplace, skill marketplace,
 * provider profiles, plugins, ACP adapters) so the agent behaves the same
 * everywhere. The rule is about honesty with non-technical users:
 *
 * - never invent, guess or placeholder credentials;
 * - ask for the exact value in plain language;
 * - guide the user with official, stable documentation links - never
 *   memorized UI click-paths, which break when a provider redesigns; if the
 *   interface differs, offer to search the current official docs;
 * - say honestly which steps only the user can do (browser logins, 2FA,
 *   account access);
 * - never claim a credential works without a real verification result.
 */
export const CREDENTIAL_HONESTY_INSTRUCTION =
  'Credential honesty: never invent, guess or placeholder any token, key, password or secret. '
  + 'Before an install/config that needs credentials, ask the user for the exact value in plain, non-technical language. '
  + 'Guide them to it with official documentation links (stable URLs only), never memorized UI click-paths; if the interface has changed, offer to search the current official docs. '
  + 'Say honestly which steps only the user can do (browser logins, 2FA, account access). '
  + 'Never claim a credential works without a real verification result.';
