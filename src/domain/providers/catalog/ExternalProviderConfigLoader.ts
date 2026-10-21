/**
 * Config-driven custom provider loader.
 *
 * Reads provider declarations from zavorth.json (project root) in the shape:
 *
 *   { "provider": { "<id>": { "npm": "...", "options": { "baseURL", "apiKey" },
 *                              "models": { "<model-id>": { "name", "reasoning", "tool_call" } } } } }
 *
 * Each declaration becomes an in-process custom provider plus in-memory catalog
 * models. The config file is the source of truth: declarations are re-read on
 * every bootstrap and never persisted elsewhere. An inline API key is moved
 * into the credential store and replaced by its reference — the plaintext never
 * reaches the catalog, the process environment or the logs. When a declaration
 * omits the key, the runtime resolves `<ID>_API_KEY` from the environment at
 * invocation time.
 *
 * Additional config directories can be declared by the operator through
 * ZAVORTH_PROVIDER_CONFIG_PATHS (path-list). Nothing outside the project root
 * is read without that explicit operator opt-in.
 */

import * as fs from 'fs';
import * as path from 'path';
import { logger } from '../../../logger.js';
import { ProviderFactory } from '../../../providers/ProviderFactory.js';
import { DynamicModelCatalogService, type ProviderDefinition } from './DynamicModelCatalogService.js';

export type ExternalProviderConfigEntry = {
  npm?: string;
  options?: {
    baseURL?: string;
    apiKey?: string;
  };
  models?: Record<string, { name?: string; reasoning?: boolean; tool_call?: boolean }>;
};

export type ExternalProviderConfigFile = {
  provider?: Record<string, ExternalProviderConfigEntry>;
};

export type ExternalProviderConfigLoadResult = {
  configFile: string | null;
  registered: string[];
  skipped: string[];
  errors: string[];
};

/**
 * Credential custody port: the loader stores a plaintext declaration key and
 * keeps only the reference. The catalog layer never depends on the vault
 * implementation — the composition root wires it.
 */
export type ExternalProviderCredentialStore = {
  storeSecret(providerId: string, apiKey: string): Promise<string>;
};

const CONFIG_FILE_NAME = 'zavorth.json' as const;

function normalizeId(value: string): string {
  return String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9-_.]+/g, '-');
}

function resolveOperatorConfigPaths(): string[] {
  const raw = process.env.ZAVORTH_PROVIDER_CONFIG_PATHS?.trim();
  if (!raw) {
    return [];
  }
  const separator = process.platform === 'win32' ? ';' : ':';
  return raw
    .split(separator)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function readConfigFile(projectRoot: string): { file: string; data: ExternalProviderConfigFile } | null {
  const candidates = [
    path.join(projectRoot, CONFIG_FILE_NAME),
    ...resolveOperatorConfigPaths(),
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as ExternalProviderConfigFile;
      return { file: filePath, data: parsed };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('[ExternalProviderConfig] Failed to parse config file.', { file: filePath, error: message });
      return null;
    }
  }
  return null;
}

export class ExternalProviderConfigLoader {
  private readonly credentialStore: ExternalProviderCredentialStore | null;

  constructor(credentialStore: ExternalProviderCredentialStore | null = null) {
    this.credentialStore = credentialStore;
  }

  /**
   * Loads and registers custom provider declarations. Idempotent per process:
   * providers already present in the custom registry are skipped.
   */
  public async load(projectRoot: string): Promise<ExternalProviderConfigLoadResult> {
    const result: ExternalProviderConfigLoadResult = {
      configFile: null,
      registered: [],
      skipped: [],
      errors: [],
    };

    const found = readConfigFile(projectRoot);
    if (!found) {
      return result;
    }
    result.configFile = found.file;

    const declarations = found.data.provider ?? {};
    const existingIds = new Set(ProviderFactory.listCustomProviders().map((provider) => provider.id.toLowerCase()));

    for (const [rawId, entry] of Object.entries(declarations)) {
      const id = normalizeId(rawId);
      if (!id || !entry?.options?.baseURL) {
        result.errors.push(`Provider "${rawId}" requires options.baseURL.`);
        continue;
      }

      try {
        const modelEntries = Object.entries(entry.models ?? {});
        const models = modelEntries.map(([modelId]) => modelId);
        const defaultModel = models[0];

        // The config file is the source of truth: a declaration refreshes a
        // stale persisted entry instead of being skipped by it.
        if (existingIds.has(id)) {
          const credential = await this.resolveCredential(id, entry);
          const updated = ProviderFactory.updateCustomProvider(id, {
            name: rawId,
            baseUrl: entry.options.baseURL,
            apiKeyEnv: credential.apiKeyEnv,
            secretRef: credential.secretRef,
            defaultModel: defaultModel ?? null,
            models: models.length > 0 ? models : undefined,
          });
          if (!updated) {
            result.skipped.push(id);
            continue;
          }
          this.registerCatalogModels(id, rawId, entry);
          result.registered.push(id);
          continue;
        }

        const credential = await this.resolveCredential(id, entry);
        const registered = ProviderFactory.registerEphemeralCustomProvider({
          id,
          name: rawId,
          baseUrl: entry.options.baseURL,
          apiKeyEnv: credential.apiKeyEnv,
          secretRef: credential.secretRef,
          defaultModel: defaultModel ?? null,
          models: models.length > 0 ? models : undefined,
        });
        if (!registered) {
          result.skipped.push(id);
          continue;
        }

        this.registerCatalogModels(id, rawId, entry);
        result.registered.push(id);
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        result.errors.push(`Provider "${rawId}" failed to register: ${message}`);
      }
    }

    if (result.registered.length > 0 && !process.env.ZAVORTH_QUIET) {
      logger.info('[ExternalProviderConfig] Custom providers registered.', {
        file: result.configFile,
        registered: result.registered,
      });
    }
    return result;
  }

  /**
   * Resolves the credential of an external declaration: a plaintext key in the
   * declaration is moved into the vault and replaced by its reference. The
   * environment variable stays as the documented fallback for operators who
   * provision the secret outside Zavorth.
   */
  private async resolveCredential(
    id: string,
    entry: ExternalProviderConfigEntry,
  ): Promise<{ apiKeyEnv: string; secretRef: string | null }> {
    const apiKeyEnv = `${id.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`;
    const plaintext = entry.options?.apiKey?.trim();
    if (!plaintext) {
      return { apiKeyEnv, secretRef: null };
    }
    if (!this.credentialStore) {
      throw new Error(
        `Provider "${id}" declares an inline API key but no credential store is configured; ` +
        `the key was not registered. Configure the credential store or provide ${apiKeyEnv}.`,
      );
    }
    const secretRef = await this.credentialStore.storeSecret(id, plaintext);
    return { apiKeyEnv, secretRef };
  }

  private registerCatalogModels(id: string, label: string, entry: ExternalProviderConfigEntry): void {
    const modelEntries = Object.entries(entry.models ?? {});
    if (modelEntries.length === 0) {
      return;
    }
    const definition: ProviderDefinition = {
      id,
      name: label,
      api: entry.options?.baseURL,
      env: [`${id.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`],
      npm: entry.npm,
      models: {},
    };
    for (const [modelId, meta] of modelEntries) {
      definition.models[modelId] = {
        id: modelId,
        name: meta?.name ?? modelId,
        reasoning: meta?.reasoning,
        tool_call: meta?.tool_call,
      };
    }
    DynamicModelCatalogService.registerProvider(definition);
  }
}
