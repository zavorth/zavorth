/**
 * Zavorth Credential Resolver — Single Source of Truth for Secrets
 *
 * Precedence (highest wins):
 *   1. argv / explicit options passed at call site
 *   2. process.env (runtime override, .env loaded by dotenv)
 *   3. zavorth.yml (providers.settings[].apiKey / keyPool)
 *   4. vault (future: !vault tag resolver)
 *
 * All accessors are lazy: they throw MissingCredentialError at *use* time,
 * not at import time. This allows graceful degradation and clear error messages.
 */

import { getEnv } from './env.js';
import { loadZavorthYaml, ProviderSettings } from './zavorthYaml.js';
import { logger } from '../../logger.js';

/** Opaque reference to a secret — never holds the value. */
export interface SecretRef {
  readonly name: string;
  readonly domain: 'provider' | 'audit' | 'surface' | 'tool' | 'connector' | 'vault';
  readonly description?: string;
}

/** Thrown when a required credential is not configured anywhere. */
export class MissingCredentialError extends Error {
  constructor(
    public readonly ref: SecretRef,
    public readonly sourcesChecked: string[],
  ) {
    super(
      `Missing credential: ${ref.name} (${ref.domain})${ref.description ? ` — ${ref.description}` : ''}\n` +
      `Checked sources: ${sourcesChecked.join(' > ')}`,
    );
    this.name = 'MissingCredentialError';
  }
}

/** Internal: resolves a string value from the precedence chain. */
function resolveString(
  explicit: string | undefined,
  envKey: string,
  yamlPath: string[],
  ref: SecretRef,
): string | undefined {
  const sources: string[] = [];

  if (explicit && explicit.trim()) {
    sources.push('explicit');
    return explicit.trim();
  }

  const envVal = process.env[envKey];
  if (envVal && envVal.trim()) {
    sources.push(`process.env.${envKey}`);
    return envVal.trim();
  }

  const yaml = loadZavorthYaml();
  let yamlVal: unknown = yaml;
  for (const key of yamlPath) {
    if (yamlVal && typeof yamlVal === 'object' && key in yamlVal) {
      yamlVal = (yamlVal as Record<string, unknown>)[key];
    } else {
      yamlVal = undefined;
      break;
    }
  }
  if (typeof yamlVal === 'string' && yamlVal.trim()) {
    sources.push(`zavorth.yml:${yamlPath.join('.')}`);
    return yamlVal.trim();
  }

  // Vault placeholder (future): would read from encrypted store
  // if (vaultVal) { sources.push('vault'); return vaultVal; }

  sources.push('(none)');
  // Don't throw here — caller decides whether missing is an error
  logger.debug('[credentials] unresolved', { ref: ref.name, sourcesChecked: sources });
  return undefined;
}

/** Internal: resolves a string that MUST exist (throws if missing). */
function requireString(
  explicit: string | undefined,
  envKey: string,
  yamlPath: string[],
  ref: SecretRef,
): string {
  const sources: string[] = [];

  if (explicit && explicit.trim()) {
    sources.push('explicit');
    return explicit.trim();
  }

  const envVal = process.env[envKey];
  if (envVal && envVal.trim()) {
    sources.push(`process.env.${envKey}`);
    return envVal.trim();
  }

  const yaml = loadZavorthYaml();
  let yamlVal: unknown = yaml;
  for (const key of yamlPath) {
    if (yamlVal && typeof yamlVal === 'object' && key in yamlVal) {
      yamlVal = (yamlVal as Record<string, unknown>)[key];
    } else {
      yamlVal = undefined;
      break;
    }
  }
  if (typeof yamlVal === 'string' && yamlVal.trim()) {
    sources.push(`zavorth.yml:${yamlPath.join('.')}`);
    return yamlVal.trim();
  }

  // Vault placeholder
  // if (vaultVal) { sources.push('vault'); return vaultVal; }

  throw new MissingCredentialError(ref, sources);
}

/** Check if a credential is configured (non-throwing, for status/doctor). */
export function isConfigured(ref: SecretRef): boolean {
  try {
    resolveString(undefined, ref.name, yamlPathForRef(ref), ref);
    return true;
  } catch {
    return false;
  }
}

/** Map SecretRef to zavorth.yml path. */
function yamlPathForRef(ref: SecretRef): string[] {
  switch (ref.domain) {
    case 'provider':
      return ['providers', 'settings', ref.name.replace('_API_KEY', '').replace('_AUTH_TOKEN', '').toLowerCase(), 'apiKey'];
    case 'connector':
      return ['connectors', ref.name.toLowerCase().replace(/_.*$/, ''), 'apiKey'];
    case 'audit':
      return ['governance', 'audit', 'hmacKey'];
    case 'surface':
      return ['web', 'authToken'];
    case 'tool':
      return ['tools', ref.name.toLowerCase().replace(/_.*$/, ''), 'apiKey'];
    case 'vault':
      return ['vault', 'masterKey'];
    default:
      return [];
  }
}

/* ──────────────────────────────────────────────────────────────────────────────
   DOMAIN-GROUPED ACCESSORS
   Each group exposes only the credentials relevant to that domain.
   Consumers import ONE group, never individual keys.
────────────────────────────────────────────────────────────────────────────── */

/** Provider LLM API keys (gemini, openai, anthropic, groq, deepseek, etc.) */
export const providerKeys = {
  /** Resolve a provider API key. Prefers explicit > env > zavorth.yml. */
  resolve(
    provider: 'gemini' | 'openai' | 'anthropic' | 'groq' | 'deepseek' | 'openrouter' | 'huggingface' | 'elevenlabs' | 'puter' | 'minimax' | 'aistudio',
    explicit?: string,
  ): string | undefined {
    const envMap: Record<string, string> = {
      gemini: 'GEMINI_API_KEY',
      openai: 'OPENAI_API_KEY',
      anthropic: 'ANTHROPIC_API_KEY',
      groq: 'GROQ_API_KEY',
      deepseek: 'DEEPSEEK_API_KEY',
      openrouter: 'OPENROUTER_API_KEY',
      huggingface: 'HUGGINGFACE_API_KEY',
      elevenlabs: 'ELEVENLABS_API_KEY',
      puter: 'PUTER_AUTH_TOKEN',
      minimax: 'MINIMAX_API_KEY',
      aistudio: 'AISTUDIO_API_KEY',
    };
    const ref: SecretRef = { name: envMap[provider], domain: 'provider', description: `${provider} LLM API key` };
    return resolveString(explicit, envMap[provider], yamlPathForRef(ref), ref);
  },

  /** Require a provider API key (throws if missing). */
  require(
    provider: 'gemini' | 'openai' | 'anthropic' | 'groq' | 'deepseek' | 'openrouter' | 'huggingface' | 'elevenlabs' | 'puter',
    explicit?: string,
  ): string {
    const envMap: Record<string, string> = {
      gemini: 'GEMINI_API_KEY',
      openai: 'OPENAI_API_KEY',
      anthropic: 'ANTHROPIC_API_KEY',
      groq: 'GROQ_API_KEY',
      deepseek: 'DEEPSEEK_API_KEY',
      openrouter: 'OPENROUTER_API_KEY',
      huggingface: 'HUGGINGFACE_API_KEY',
      elevenlabs: 'ELEVENLABS_API_KEY',
      puter: 'PUTER_AUTH_TOKEN',
    };
    const ref: SecretRef = { name: envMap[provider], domain: 'provider', description: `${provider} LLM API key (required)` };
    return requireString(explicit, envMap[provider], yamlPathForRef(ref), ref);
  },

  /** Check if a provider key is configured (for status/doctor). */
  isConfigured(provider: string): boolean {
    const envMap: Record<string, string> = {
      gemini: 'GEMINI_API_KEY',
      openai: 'OPENAI_API_KEY',
      anthropic: 'ANTHROPIC_API_KEY',
      groq: 'GROQ_API_KEY',
      deepseek: 'DEEPSEEK_API_KEY',
      openrouter: 'OPENROUTER_API_KEY',
      huggingface: 'HUGGINGFACE_API_KEY',
      elevenlabs: 'ELEVENLABS_API_KEY',
      puter: 'PUTER_AUTH_TOKEN',
    };
    const ref: SecretRef = { name: envMap[provider] || provider, domain: 'provider' };
    return isConfigured(ref);
  },

  /** Get all configured provider keys as a map (for router initialization). */
  getAll(): Record<string, string> {
    const providers = ['gemini', 'openai', 'anthropic', 'groq', 'deepseek', 'openrouter', 'huggingface', 'elevenlabs', 'puter'] as const;
    const result: Record<string, string> = {};
    for (const p of providers) {
      const val = this.resolve(p);
      if (val) result[p] = val;
    }
    return result;
  },
};

/** Audit HMAC key (ZAVORTH_AUDIT_HASH_KEY) — single source for all approval services. */
export const auditKey = {
  resolve(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_AUDIT_HASH_KEY', domain: 'audit', description: 'HMAC key for audit log integrity' };
    return resolveString(explicit, 'ZAVORTH_AUDIT_HASH_KEY', yamlPathForRef(ref), ref);
  },
  require(explicit?: string): string {
    const ref: SecretRef = { name: 'ZAVORTH_AUDIT_HASH_KEY', domain: 'audit', description: 'HMAC key for audit log integrity (required)' };
    return requireString(explicit, 'ZAVORTH_AUDIT_HASH_KEY', yamlPathForRef(ref), ref);
  },
  isConfigured(): boolean {
    const ref: SecretRef = { name: 'ZAVORTH_AUDIT_HASH_KEY', domain: 'audit' };
    return isConfigured(ref);
  },
};

/** Surface auth tokens (web, control, operator approvals). */
export const surfaceTokens = {
  webAuthToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_WEB_AUTH_TOKEN', domain: 'surface', description: 'Web app authentication token' };
    return resolveString(explicit, 'ZAVORTH_WEB_AUTH_TOKEN', yamlPathForRef(ref), ref);
  },
  platformPublishToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_PLATFORM_PUBLISH_TOKEN', domain: 'surface', description: 'Platform publish token' };
    return resolveString(explicit, 'ZAVORTH_PLATFORM_PUBLISH_TOKEN', yamlPathForRef(ref), ref);
  },
  operatorApprovalToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_OPERATOR_APPROVAL_TOKEN', domain: 'surface', description: 'Operator approval token' };
    return resolveString(explicit, 'ZAVORTH_OPERATOR_APPROVAL_TOKEN', yamlPathForRef(ref), ref);
  },
  externalAgentApprovalToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_EXTERNAL_AGENT_API_APPROVAL_TOKEN', domain: 'surface', description: 'External agent API approval token' };
    return resolveString(explicit, 'ZAVORTH_EXTERNAL_AGENT_API_APPROVAL_TOKEN', yamlPathForRef(ref), ref);
  },
  controlOperatorToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_ZAVORTH_CONTROL_OPERATOR_TOKEN', domain: 'surface', description: 'ZavorthControl operator token' };
    return resolveString(explicit, 'ZAVORTH_ZAVORTH_CONTROL_OPERATOR_TOKEN', yamlPathForRef(ref), ref);
  },
  gatewayToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_GATEWAY_TOKEN', domain: 'surface', description: 'Runtime gateway ingress token' };
    return resolveString(explicit, 'ZAVORTH_GATEWAY_TOKEN', yamlPathForRef(ref), ref);
  },
  runtimeAdapterApprovalToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_RUNTIME_ADAPTER_APPROVAL_TOKEN', domain: 'surface', description: 'Runtime adapter operator approval token' };
    return resolveString(explicit, 'ZAVORTH_RUNTIME_ADAPTER_APPROVAL_TOKEN', yamlPathForRef(ref), ref);
  },
  requireWebAuthToken(explicit?: string): string {
    const ref: SecretRef = { name: 'ZAVORTH_WEB_AUTH_TOKEN', domain: 'surface', description: 'Web app authentication token (required)' };
    return requireString(explicit, 'ZAVORTH_WEB_AUTH_TOKEN', yamlPathForRef(ref), ref);
  },
};

/** Tool-specific credentials (EXA, Firecrawl, ElevenLabs, Spotify, Home Assistant, Mailgun, FAL, Runway). */
export const toolKeys = {
  exa(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'EXA_API_KEY', domain: 'tool', description: 'EXA search API key' };
    return resolveString(explicit, 'EXA_API_KEY', yamlPathForRef(ref), ref);
  },
  firecrawl(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'FIRECRAWL_API_KEY', domain: 'tool', description: 'Firecrawl API key' };
    return resolveString(explicit, 'FIRECRAWL_API_KEY', yamlPathForRef(ref), ref);
  },
  elevenlabs(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ELEVENLABS_API_KEY', domain: 'tool', description: 'ElevenLabs TTS API key' };
    return resolveString(explicit, 'ELEVENLABS_API_KEY', yamlPathForRef(ref), ref);
  },
  spotify(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'SPOTIFY_ACCESS_TOKEN', domain: 'tool', description: 'Spotify access token' };
    return resolveString(explicit, 'SPOTIFY_ACCESS_TOKEN', yamlPathForRef(ref), ref);
  },
  homeAssistant(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'HOME_ASSISTANT_TOKEN', domain: 'tool', description: 'Home Assistant long-lived token' };
    return resolveString(explicit, 'HOME_ASSISTANT_TOKEN', yamlPathForRef(ref), ref);
  },
  mailgun(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'MAILGUN_API_KEY', domain: 'tool', description: 'Mailgun API key' };
    return resolveString(explicit, 'MAILGUN_API_KEY', yamlPathForRef(ref), ref);
  },
  fal(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'FAL_KEY', domain: 'tool', description: 'FAL.ai API key' };
    return resolveString(explicit, 'FAL_KEY', yamlPathForRef(ref), ref);
  },
  runway(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'RUNWAY_API_KEY', domain: 'tool', description: 'RunwayML API key' };
    return resolveString(explicit, 'RUNWAY_API_KEY', yamlPathForRef(ref), ref);
  },
  // Generic getter for tools not yet explicitly listed
  get(name: string, explicit?: string): string | undefined {
    const ref: SecretRef = { name, domain: 'tool', description: `${name} tool credential` };
    return resolveString(explicit, name, yamlPathForRef(ref), ref);
  },
  require(name: string, explicit?: string): string {
    const ref: SecretRef = { name, domain: 'tool', description: `${name} tool credential (required)` };
    return requireString(explicit, name, yamlPathForRef(ref), ref);
  },
};

/** Connector credentials (Stripe, SendGrid, Auth0, Keycloak, MercadoPago, AWS SES, etc.). */
export const connectorCredentials = {
  stripe(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'STRIPE_SECRET_KEY', domain: 'connector', description: 'Stripe secret key' };
    return resolveString(explicit, 'STRIPE_SECRET_KEY', yamlPathForRef(ref), ref);
  },
  sendgrid(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'SENDGRID_API_KEY', domain: 'connector', description: 'SendGrid API key' };
    return resolveString(explicit, 'SENDGRID_API_KEY', yamlPathForRef(ref), ref);
  },
  auth0ClientSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'AUTH0_CLIENT_SECRET', domain: 'connector', description: 'Auth0 client secret' };
    return resolveString(explicit, 'AUTH0_CLIENT_SECRET', yamlPathForRef(ref), ref);
  },
  auth0Domain(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'AUTH0_DOMAIN', domain: 'connector', description: 'Auth0 domain' };
    return resolveString(explicit, 'AUTH0_DOMAIN', yamlPathForRef(ref), ref);
  },
  keycloakUrl(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'KEYCLOAK_URL', domain: 'connector', description: 'Keycloak server URL' };
    return resolveString(explicit, 'KEYCLOAK_URL', yamlPathForRef(ref), ref);
  },
  keycloakRealm(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'KEYCLOAK_REALM', domain: 'connector', description: 'Keycloak realm' };
    return resolveString(explicit, 'KEYCLOAK_REALM', yamlPathForRef(ref), ref);
  },
  keycloakClientId(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'KEYCLOAK_CLIENT_ID', domain: 'connector', description: 'Keycloak client ID' };
    return resolveString(explicit, 'KEYCLOAK_CLIENT_ID', yamlPathForRef(ref), ref);
  },
  keycloakClientSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'KEYCLOAK_CLIENT_SECRET', domain: 'connector', description: 'Keycloak client secret' };
    return resolveString(explicit, 'KEYCLOAK_CLIENT_SECRET', yamlPathForRef(ref), ref);
  },
  mercadopago(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'MERCADOPAGO_ACCESS_TOKEN', domain: 'connector', description: 'MercadoPago access token' };
    return resolveString(explicit, 'MERCADOPAGO_ACCESS_TOKEN', yamlPathForRef(ref), ref);
  },
  awsAccessKeyId(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'AWS_ACCESS_KEY_ID', domain: 'connector', description: 'AWS access key ID' };
    return resolveString(explicit, 'AWS_ACCESS_KEY_ID', yamlPathForRef(ref), ref);
  },
  awsSecretAccessKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'AWS_SECRET_ACCESS_KEY', domain: 'connector', description: 'AWS secret access key' };
    return resolveString(explicit, 'AWS_SECRET_ACCESS_KEY', yamlPathForRef(ref), ref);
  },
  pixApiKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'PIX_API_KEY', domain: 'connector', description: 'PIX API key' };
    return resolveString(explicit, 'PIX_API_KEY', yamlPathForRef(ref), ref);
  },
  codiCertificate(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'CODI_CERTIFICATE', domain: 'connector', description: 'CoDi certificate' };
    return resolveString(explicit, 'CODI_CERTIFICATE', yamlPathForRef(ref), ref);
  },
  fednowCertificate(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'FEDNOW_CERTIFICATE', domain: 'connector', description: 'FedNow certificate' };
    return resolveString(explicit, 'FEDNOW_CERTIFICATE', yamlPathForRef(ref), ref);
  },
  sepaCertificate(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'SEPA_CERTIFICATE', domain: 'connector', description: 'SEPA Instant certificate' };
    return resolveString(explicit, 'SEPA_CERTIFICATE', yamlPathForRef(ref), ref);
  },
  upiMerchantKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'UPI_MERCHANT_KEY', domain: 'connector', description: 'UPI merchant key' };
    return resolveString(explicit, 'UPI_MERCHANT_KEY', yamlPathForRef(ref), ref);
  },
  openbankingClientId(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'OPEN_BANKING_CLIENT_ID', domain: 'connector', description: 'Open Banking client ID' };
    return resolveString(explicit, 'OPEN_BANKING_CLIENT_ID', yamlPathForRef(ref), ref);
  },
  openbankingClientSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'OPEN_BANKING_CLIENT_SECRET', domain: 'connector', description: 'Open Banking client secret' };
    return resolveString(explicit, 'OPEN_BANKING_CLIENT_SECRET', yamlPathForRef(ref), ref);
  },
  openbankingCertificate(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'OPEN_BANKING_CERTIFICATE', domain: 'connector', description: 'Open Banking certificate' };
    return resolveString(explicit, 'OPEN_BANKING_CERTIFICATE', yamlPathForRef(ref), ref);
  },
  openbankingKeyId(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'OPEN_BANKING_KEY_ID', domain: 'connector', description: 'Open Banking key ID' };
    return resolveString(explicit, 'OPEN_BANKING_KEY_ID', yamlPathForRef(ref), ref);
  },
  zulip(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZULIP_API_KEY', domain: 'connector', description: 'Zulip API key' };
    return resolveString(explicit, 'ZULIP_API_KEY', yamlPathForRef(ref), ref);
  },
  telegram(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'TELEGRAM_BOT_TOKEN', domain: 'connector', description: 'Telegram bot token' };
    return resolveString(explicit, 'TELEGRAM_BOT_TOKEN', yamlPathForRef(ref), ref);
  },
  slack(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'SLACK_BOT_TOKEN', domain: 'connector', description: 'Slack bot token' };
    return resolveString(explicit, 'SLACK_BOT_TOKEN', yamlPathForRef(ref), ref);
  },
  discordBotToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'DISCORD_BOT_TOKEN', domain: 'connector', description: 'Discord bot token' };
    return resolveString(explicit, 'DISCORD_BOT_TOKEN', yamlPathForRef(ref), ref);
  },
  discordBridgeSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'DISCORD_BRIDGE_SECRET', domain: 'connector', description: 'Discord bridge secret' };
    return resolveString(explicit, 'DISCORD_BRIDGE_SECRET', yamlPathForRef(ref), ref);
  },
  discordBridgeSecretFile(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'DISCORD_BRIDGE_SECRET_FILE', domain: 'connector', description: 'Discord bridge secret file path' };
    return resolveString(explicit, 'DISCORD_BRIDGE_SECRET_FILE', yamlPathForRef(ref), ref);
  },
  whatsappAccessToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'WHATSAPP_ACCESS_TOKEN', domain: 'connector', description: 'WhatsApp access token' };
    return resolveString(explicit, 'WHATSAPP_ACCESS_TOKEN', yamlPathForRef(ref), ref);
  },
  whatsappToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'WHATSAPP_TOKEN', domain: 'connector', description: 'WhatsApp token' };
    return resolveString(explicit, 'WHATSAPP_TOKEN', yamlPathForRef(ref), ref);
  },
  /**
   * GitHub API token (GITHUB_TOKEN, or GH_TOKEN for the shorter name).
   *
   * The updater reads a release feed from GitHub; the token is optional —
   * a public repository answers without one.
   */
  githubToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'GITHUB_TOKEN', domain: 'connector', description: 'GitHub API token' };
    return (
      resolveString(explicit, 'GITHUB_TOKEN', yamlPathForRef(ref), ref) ??
      resolveString(undefined, 'GH_TOKEN', yamlPathForRef(ref), ref)
    );
  },
  /** Generic accessor for connector credentials without a dedicated method. */
  get(name: string, explicit?: string): string | undefined {
    const ref: SecretRef = { name, domain: 'connector', description: `${name} connector credential` };
    return resolveString(explicit, name, yamlPathForRef(ref), ref);
  },
  require(name: string, explicit?: string): string {
    const ref: SecretRef = { name, domain: 'connector', description: `${name} connector credential (required)` };
    return requireString(explicit, name, yamlPathForRef(ref), ref);
  },
};

/** Vault / master key credentials. */
export const vaultKey = {
  masterKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_VAULT_KEY', domain: 'vault', description: 'Vault master encryption key' };
    return resolveString(explicit, 'ZAVORTH_VAULT_KEY', yamlPathForRef(ref), ref);
  },
  credentialMasterKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_CREDENTIAL_MASTER_KEY', domain: 'vault', description: 'Credential master key' };
    return resolveString(explicit, 'ZAVORTH_CREDENTIAL_MASTER_KEY', yamlPathForRef(ref), ref);
  },
  memoryAtRestKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_MEMORY_AT_REST_KEY', domain: 'vault', description: 'Memory at-rest encryption key' };
    return resolveString(explicit, 'ZAVORTH_MEMORY_AT_REST_KEY', yamlPathForRef(ref), ref);
  },
  memorySqlcipherKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_MEMORY_SQLCIPHER_KEY', domain: 'vault', description: 'Memory SQLCipher encryption key' }
    return resolveString(explicit, 'ZAVORTH_MEMORY_SQLCIPHER_KEY', yamlPathForRef(ref), ref);
  },
  mailboxSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_MAILBOX_SECRET', domain: 'vault', description: 'Mailbox encryption secret' };
    return resolveString(explicit, 'ZAVORTH_MAILBOX_SECRET', yamlPathForRef(ref), ref);
  },
  sentinelEdgeSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'SENTINEL_EDGE_SECRET', domain: 'vault', description: 'Sentinel edge secret' };
    return resolveString(explicit, 'SENTINEL_EDGE_SECRET', yamlPathForRef(ref), ref);
  },
  credSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZAVORTH_CRED_SECRET', domain: 'vault', description: 'Credential secret' };
    return resolveString(explicit, 'ZAVORTH_CRED_SECRET', yamlPathForRef(ref), ref);
  },
  requireMasterKey(explicit?: string): string {
    const ref: SecretRef = { name: 'ZAVORTH_VAULT_KEY', domain: 'vault', description: 'Vault master encryption key (required)' };
    return requireString(explicit, 'ZAVORTH_VAULT_KEY', yamlPathForRef(ref), ref);
  },
};

/** Channel credentials (delegated to connectorCredentials for most, but explicit for channels). */
export const channelCredentials = {
  telegramBotToken: connectorCredentials.telegram,
  slackBotToken: connectorCredentials.slack,
  discordBotToken: connectorCredentials.discordBotToken,
  discordBridgeSecret: connectorCredentials.discordBridgeSecret,
  discordBridgeSecretFile: connectorCredentials.discordBridgeSecretFile,
  zulipApiKey: connectorCredentials.zulip,
  whatsappAccessToken: connectorCredentials.whatsappAccessToken,
  whatsappToken: connectorCredentials.whatsappToken,
  signalBridgeToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'SIGNAL_BRIDGE_TOKEN', domain: 'connector', description: 'Signal bridge token' };
    return resolveString(explicit, 'SIGNAL_BRIDGE_TOKEN', yamlPathForRef(ref), ref);
  },
  signalToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'SIGNAL_TOKEN', domain: 'connector', description: 'Signal token' };
    return resolveString(explicit, 'SIGNAL_TOKEN', yamlPathForRef(ref), ref);
  },
  matrixAccessToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'MATRIX_ACCESS_TOKEN', domain: 'connector', description: 'Matrix access token' };
    return resolveString(explicit, 'MATRIX_ACCESS_TOKEN', yamlPathForRef(ref), ref);
  },
  instagramAccessToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'INSTAGRAM_ACCESS_TOKEN', domain: 'connector', description: 'Instagram access token' };
    return resolveString(explicit, 'INSTAGRAM_ACCESS_TOKEN', yamlPathForRef(ref), ref);
  },
  teamsBotToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'TEAMS_BOT_TOKEN', domain: 'connector', description: 'Teams bot token' };
    return resolveString(explicit, 'TEAMS_BOT_TOKEN', yamlPathForRef(ref), ref);
  },
  twilioAuthToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'TWILIO_AUTH_TOKEN', domain: 'connector', description: 'Twilio auth token' };
    return resolveString(explicit, 'TWILIO_AUTH_TOKEN', yamlPathForRef(ref), ref);
  },
  emailSmtpPassword(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'EMAIL_SMTP_PASSWORD', domain: 'connector', description: 'Email SMTP password' };
    return resolveString(explicit, 'EMAIL_SMTP_PASSWORD', yamlPathForRef(ref), ref);
  },
  googleChatToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'GOOGLE_CHAT_TOKEN', domain: 'connector', description: 'Google Chat token' };
    return resolveString(explicit, 'GOOGLE_CHAT_TOKEN', yamlPathForRef(ref), ref);
  },
  googleChatServiceAccount(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'GOOGLE_CHAT_SERVICE_ACCOUNT', domain: 'connector', description: 'Google Chat service account' };
    return resolveString(explicit, 'GOOGLE_CHAT_SERVICE_ACCOUNT', yamlPathForRef(ref), ref);
  },
  mattermostToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'MATTERMOST_TOKEN', domain: 'connector', description: 'Mattermost token' };
    return resolveString(explicit, 'MATTERMOST_TOKEN', yamlPathForRef(ref), ref);
  },
  mattermostBotToken(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'MATTERMOST_BOT_TOKEN', domain: 'connector', description: 'Mattermost bot token' };
    return resolveString(explicit, 'MATTERMOST_BOT_TOKEN', yamlPathForRef(ref), ref);
  },
  iMessageEnabled(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'IMESSAGE_ENABLED', domain: 'connector', description: 'iMessage enabled flag' };
    return resolveString(explicit, 'IMESSAGE_ENABLED', yamlPathForRef(ref), ref);
  },
  iMessageCliPath(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'IMESSAGE_CLI_PATH', domain: 'connector', description: 'iMessage CLI path' };
    return resolveString(explicit, 'IMESSAGE_CLI_PATH', yamlPathForRef(ref), ref);
  },
  nostrPrivateKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'NOSTR_PRIVATE_KEY', domain: 'connector', description: 'Nostr private key' };
    return resolveString(explicit, 'NOSTR_PRIVATE_KEY', yamlPathForRef(ref), ref);
  },
  nostrNsec(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'NOSTR_NSEC', domain: 'connector', description: 'Nostr nsec' };
    return resolveString(explicit, 'NOSTR_NSEC', yamlPathForRef(ref), ref);
  },
  googleMeetClientSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'GOOGLE_MEET_CLIENT_SECRET', domain: 'connector', description: 'Google Meet OAuth client secret' };
    return resolveString(explicit, 'GOOGLE_MEET_CLIENT_SECRET', yamlPathForRef(ref), ref);
  },
  teamsMeetingsAppSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'TEAMS_MEETINGS_APP_SECRET', domain: 'connector', description: 'Teams Meetings Azure app secret' };
    return resolveString(explicit, 'TEAMS_MEETINGS_APP_SECRET', yamlPathForRef(ref), ref);
  },
  zoomSdkKey(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZOOM_SDK_KEY', domain: 'connector', description: 'Zoom SDK key' };
    return resolveString(explicit, 'ZOOM_SDK_KEY', yamlPathForRef(ref), ref);
  },
  zoomSdkSecret(explicit?: string): string | undefined {
    const ref: SecretRef = { name: 'ZOOM_SDK_SECRET', domain: 'connector', description: 'Zoom SDK secret' };
    return resolveString(explicit, 'ZOOM_SDK_SECRET', yamlPathForRef(ref), ref);
  },
  /** True when a channel credential is set in any of the accepted sources. */
  isConfigured(name: string): boolean {
    return isConfigured({ name, domain: 'connector' });
  },
};

/** Alias kept for callers that import the error under a generic name. */
export const CredentialError = MissingCredentialError;

/** Generic accessor for secrets without a dedicated domain group. */
export const secrets = {
  get(name: string, explicit?: string): string | undefined {
    const ref: SecretRef = { name, domain: 'connector', description: `${name} secret` };
    return resolveString(explicit, name, yamlPathForRef(ref), ref);
  },
  require(name: string, explicit?: string): string {
    const ref: SecretRef = { name, domain: 'connector', description: `${name} secret (required)` };
    return requireString(explicit, name, yamlPathForRef(ref), ref);
  },
  isConfigured(name: string): boolean {
    const ref: SecretRef = { name, domain: 'connector' };
    return isConfigured(ref);
  },
};

/** Convenience: all credential groups in one object (for DI containers). */
export const credentials = {
  provider: providerKeys,
  audit: auditKey,
  surface: surfaceTokens,
  tool: toolKeys,
  connector: connectorCredentials,
  vault: vaultKey,
  channel: channelCredentials,
  secrets,
} as const;