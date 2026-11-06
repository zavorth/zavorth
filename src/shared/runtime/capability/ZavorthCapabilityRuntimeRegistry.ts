import { ZavorthCapabilityRuntime, type CapabilityProvider } from './ZavorthCapabilityRuntime.js';
import { GoogleMailCapabilityProvider, MsGraphCapabilityProvider } from './ZavorthCapabilityLiveAdapters.js';
import { ZavorthCapabilityOAuthService } from './ZavorthCapabilityOAuthService.js';
import { SecureStorageService } from '../../../application/services/SecureStorageService.js';
import { providerKeys, auditKey, surfaceTokens, toolKeys, connectorCredentials, vaultKey, secrets } from '@zavorth/config/credentials';

/**
 * Process-wide registry for the universal capability runtime.
 * Points at the single shared ZavorthCapabilityRuntime instance so external
 * surfaces (tools, MCP, ACP, CLI) all hit the same governed plane.
 */
export type CapabilityRuntimeRegistry = {
  get(): ZavorthCapabilityRuntime;
};

class GlobalCapabilityRuntimeRegistry implements CapabilityRuntimeRegistry {
  private runtime: ZavorthCapabilityRuntime | null = null;

  public get(): ZavorthCapabilityRuntime {
    if (!this.runtime) {
      this.runtime = new ZavorthCapabilityRuntime({
        providers: buildDefaultCapabilityProviders(),
      });
    }
    return this.runtime;
  }

  /** Test hook: replace the singleton with a fresh runtime. */
  public set(runtime: ZavorthCapabilityRuntime | null): void {
    this.runtime = runtime;
  }
}

export function buildDefaultCapabilityProviders(): Record<string, CapabilityProvider> {
  const secureStorage = new SecureStorageService();
  const oauth = new ZavorthCapabilityOAuthService();
  const google = new GoogleMailCapabilityProvider({
    secureStorage,
    oauth,
    oauthClientId: process.env.ZAVORTH_GOOGLE_OAUTH_CLIENT_ID || process.env.GOOGLE_OAUTH_CLIENT_ID || null,
    oauthClientSecret: secrets.get('ZAVORTH_GOOGLE_OAUTH_CLIENT_SECRET') || secrets.get('GOOGLE_OAUTH_CLIENT_SECRET') || null,
  });
  const microsoft = new MsGraphCapabilityProvider({
    secureStorage,
    oauth,
    oauthClientId: process.env.ZAVORTH_MICROSOFT_OAUTH_CLIENT_ID || process.env.MICROSOFT_OAUTH_CLIENT_ID || null,
    oauthClientSecret: secrets.get('ZAVORTH_MICROSOFT_OAUTH_CLIENT_SECRET') || secrets.get('MICROSOFT_OAUTH_CLIENT_SECRET') || null,
    tenantId: process.env.ZAVORTH_MICROSOFT_TENANT_ID || process.env.MICROSOFT_TENANT_ID || null,
  });
  const providers: CapabilityProvider[] = [google, microsoft];
  return Object.fromEntries(providers.map((provider) => [provider.id, provider]));
}

export const capabilityRuntimeRegistry = new GlobalCapabilityRuntimeRegistry();
