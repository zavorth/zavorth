/**
 * ProviderRuntimeConfigPort
 *
 * Structural mirror of the runtime config fields consumed by the guarded
 * provider domain tier (`src/domain/providers/**\/application`). The concrete
 * config object satisfies this interface, and `src/config/providerRuntimeConfigBinding.ts`
 * asserts that assignment at compile time, so the mirror cannot drift.
 *
 * The domain never imports the config root: it depends on this port and reads
 * it through `readProviderRuntimeConfig()`.
 */

export interface ProviderRuntimeConfigPort {
  /** Workspace roots. */
  readonly projectRoot: string;
  /** Conversational provider pin. */
  readonly llmProvider: string;

  /** AIGateway routing pins. */
  readonly AIGatewayBaseUrl: string;
  readonly AIGatewayApiKey?: string;

  /** Provider credentials surfaced to the readiness probes. */
  readonly deepseekApiKey: string;
  readonly geminiApiKey: string;
  readonly geminiApiKeys: string[];
  readonly minimaxApiKey: string;
  readonly openaiApiKey: string;
  readonly openCodeApiKey: string;
  readonly openRouterApiKey: string;
  readonly puterAuthToken: string;
}

/** Raised when the config root cannot be reached from the current loader. */
export class ProviderRuntimeConfigUnavailableError extends Error {
  public constructor() {
    super('Provider runtime config is unavailable: the config root could not be loaded in this process.');
    this.name = 'ProviderRuntimeConfigUnavailableError';
  }
}

type ConfigRoot = { config: ProviderRuntimeConfigPort };

let cachedRoot: ConfigRoot | null = null;

/**
 * Reads the runtime config through the port. The concrete root is reached
 * lazily so this contract keeps no static dependency on `src/config`, which is
 * what lets the guarded domain tier drop its own.
 */
export function readProviderRuntimeConfig(): ProviderRuntimeConfigPort {
  return loadConfigRoot().config;
}

function loadConfigRoot(): ConfigRoot {
  if (cachedRoot) {
    return cachedRoot;
  }
  const dynamicRequire: NodeRequire | undefined = typeof require !== 'undefined'
    ? require
    : (globalThis as { require?: NodeRequire }).require;
  if (typeof dynamicRequire !== 'function') {
    throw new ProviderRuntimeConfigUnavailableError();
  }
  cachedRoot = dynamicRequire('../../config/index.js') as ConfigRoot;
  return cachedRoot;
}