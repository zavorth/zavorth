import type { AdapterConfig } from '../protocols/ProtocolAdapter.js';
import { getAuth } from './Registry.js';
import type { CredentialPool } from './CredentialPool.js';
import { logger } from '../../../../logger.js';

export interface ResolvedCallAuth {
  readonly callConfig: AdapterConfig;
  readonly poolEntryId?: string;
}

async function applyRegistryAuth(config: AdapterConfig): Promise<AdapterConfig> {
  let headers: Record<string, string>;
  try {
    const auth = getAuth(config.authType as string);
    if (!auth) {
      return config;
    }
    const credentials = await auth.resolveCredentials(process.env);
    headers = auth.buildHeaders(credentials);
  } catch (error) {
    logger.warn('[Provider] Credential resolution failed; continuing without auth headers.', {
      provider: config.providerId,
      authType: config.authType,
      error: error instanceof Error ? error.message : String(error),
    });
    return config;
  }
  const existing = config.extra?.['headers'];
  const existingHeaders =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? (existing as Record<string, string>)
      : {};
  return {
    ...config,
    extra: { ...config.extra, headers: { ...headers, ...existingHeaders } },
  };
}

/**
 * Resolves per-call authentication for a provider attempt. Without a credential
 * pool this is exactly the legacy behavior (api_key short-circuit + registry
 * auth headers). With a pool entry selected for the provider, the entry's
 * secret overrides `apiKey` and wins over registry-resolved credentials.
 */
export async function resolveCallAuth(
  config: AdapterConfig,
  pool: CredentialPool | null,
  env: Record<string, string | undefined> = process.env,
): Promise<ResolvedCallAuth> {
  const authType = config.authType?.trim().toLowerCase();
  const selection = pool?.select(config.providerId, env);

  if (!authType || authType === 'api_key') {
    if (selection) {
      return {
        callConfig: { ...config, apiKey: selection.value },
        poolEntryId: selection.entry.id,
      };
    }
    return { callConfig: config };
  }

  if (selection) {
    const withPoolKey = { ...config, apiKey: selection.value };
    const resolved = await applyRegistryAuth(withPoolKey);
    return { callConfig: resolved, poolEntryId: selection.entry.id };
  }

  return { callConfig: await applyRegistryAuth(config) };
}
