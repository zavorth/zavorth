/**
 * Catalog-to-registry provider ingestion.
 *
 * Promotes providers discovered in the remote model catalog into the
 * ProviderCatalogRegistry as official (non-custom) entries. Providers already
 * declared in the curated UniversalProviderCatalog or registered as operator
 * custom providers are never overwritten. Promoted entries are also persisted
 * to `.zavorth/remote-official-providers.json` so later processes load them
 * without re-fetching the remote catalog.
 */

import * as fs from 'fs';
import * as path from 'path';
import { DynamicModelCatalogService, type ProviderDefinition } from './DynamicModelCatalogService.js';
import { providerCatalogRegistry, type RegisteredProvider } from './ProviderCatalogRegistry.js';
import { logger } from '../../../logger.js';

export type CatalogProviderIngestionResult = {
  promoted: number;
  skippedExisting: number;
  providers: string[];
};

function normalizeId(value: string): string {
  return String(value ?? '').trim().toLowerCase();
}

function resolveEnvKey(definition: ProviderDefinition): string {
  const firstEnv = definition.env?.[0];
  if (firstEnv && firstEnv.trim()) {
    return firstEnv.trim().toUpperCase();
  }
  return `${definition.id.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`;
}

type CatalogProtocol = 'openai_compatible' | 'anthropic' | 'gemini_native' | 'claude_native' | 'ollama_native';

function resolveProtocol(definition: ProviderDefinition): CatalogProtocol {
  const npm = definition.npm ?? '';
  if (npm.includes('anthropic')) return 'claude_native';
  if (npm.includes('google') || npm.includes('genai')) return 'gemini_native';
  if (npm.includes('ollama')) return 'ollama_native';
  return 'openai_compatible';
}

export class CatalogProviderIngestionService {
  /**
   * Promotes remote-catalog providers that the curated catalog does not yet
   * declare into the registry as official entries backed by the dynamic model
   * catalog. Returns the summary of what was promoted.
   */
  public ingestFromRemoteCatalog(): CatalogProviderIngestionResult {
    const result: CatalogProviderIngestionResult = {
      promoted: 0,
      skippedExisting: 0,
      providers: [],
    };

    const promotedEntries: RegisteredProvider[] = [];
    const definitions = DynamicModelCatalogService.getAllProviders();
    for (const definition of definitions) {
      const id = normalizeId(definition.id);
      if (!id) continue;

      const entry = providerCatalogRegistry.registerOfficial({
        id,
        name: definition.name || id,
        category: 'cloud',
        envKey: resolveEnvKey(definition),
        defaultModel: this.pickDefaultModel(definition) ?? null,
        protocol: resolveProtocol(definition),
        runtimeSupported: true,
        baseUrl: definition.api ?? null,
        models: Object.keys(definition.models ?? {}),
      });

      if (entry) {
        result.promoted += 1;
        result.providers.push(id);
        promotedEntries.push(entry);
      } else {
        result.skippedExisting += 1;
      }
    }

    if (promotedEntries.length > 0) {
      this.persistPromotedEntries(promotedEntries);
    }

    return result;
  }

  private persistPromotedEntries(entries: RegisteredProvider[]): void {
    const existing = this.readPersistedPromotions();
    const byId = new Map(existing.map((entry) => [entry.id, entry]));
    for (const entry of entries) {
      byId.set(entry.id, {
        id: entry.id,
        name: entry.name,
        category: entry.category,
        envKey: entry.envKey,
        defaultModel: entry.defaultModel,
        models: entry.models,
        protocol: entry.protocol,
        runtimeSupported: entry.runtimeSupported,
        baseUrl: entry.baseUrl,
        apiKeyEnv: entry.apiKeyEnv,
      });
    }
    const providersFile = providerCatalogRegistry.getProvidersFilePath();
    const filePath = path.join(path.dirname(providersFile), 'remote-official-providers.json');
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const payload = {
        schemaVersion: 1 as const,
        providers: Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id)),
      };
      fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`[CatalogProviderIngestion] Failed to persist promoted providers: ${message}`);
    }
  }

  private readPersistedPromotions(): Array<Omit<RegisteredProvider, 'custom'>> {
    const providersFile = providerCatalogRegistry.getProvidersFilePath();
    const filePath = path.join(path.dirname(providersFile), 'remote-official-providers.json');
    if (!fs.existsSync(filePath)) {
      return [];
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        providers?: Array<Omit<RegisteredProvider, 'custom'>>;
      };
      return Array.isArray(parsed.providers) ? parsed.providers : [];
    } catch {
      return [];
    }
  }

  private pickDefaultModel(definition: ProviderDefinition): string | undefined {
    const models = Object.values(definition.models ?? {});
    const chatModel = models.find((model) => {
      const id = model.id.toLowerCase();
      return !id.includes('embed') && !id.includes('whisper') && !id.includes('tts')
        && !id.includes('rerank') && !id.includes('detector');
    });
    return chatModel?.id ?? models[0]?.id ?? undefined;
  }
}
