import { getProviderConnections, getAllCustomModels } from "@/lib/localDb";
import { PROVIDER_MODELS, PROVIDER_ID_TO_ALIAS } from "@/shared/constants/models";
import { getAllEmbeddingModels } from "@zavorth/ai-gateway/open-sse/config/embeddingRegistry.ts";
import { getAllImageModels } from "@zavorth/ai-gateway/open-sse/config/imageRegistry.ts";
import { AI_PROVIDERS, ALIAS_TO_ID } from "@/shared/constants/providers";
import {
  ModelCatalogAggregationService,
  type ModelCatalogProviderInput,
} from "../../../../../services/providers/catalog/ModelCatalogAggregationService.js";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";
import { logger } from '@/shared/utils/logger';

type JsonRecord = Record<string, unknown>;

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" && value ? value : fallback;
}
/**
 * GET /api/models/catalog
 * Returns all models grouped by provider, with metadata (type, custom flag)
 */
export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  try {
    const connections = await getProviderConnections();
    const activeProviders = new Set(connections.map((c) => c.provider));
    const customModelsMap = (await getAllCustomModels().catch(() => ({}))) as JsonRecord;
    const providerCatalogs: ModelCatalogProviderInput[] = Object.entries(PROVIDER_MODELS).map(([alias, models]) => {
      const providerId = ALIAS_TO_ID[alias] || alias;
      return {
        providerId,
        alias,
        label: AI_PROVIDERS[providerId]?.name || alias,
        active: activeProviders.has(providerId),
        source: "provider_catalog",
        models: (models as unknown[]).map((model) => {
          const entry = model as JsonRecord;
          const id = str(entry.id);
          return {
            id,
            name: str(entry.name) || id,
            type: "chat",
            source: "provider_catalog",
          };
        }),
      };
    });

    const localCatalogs: ModelCatalogProviderInput[] = [
      ...getAllEmbeddingModels().map((emb: unknown) => {
        const entry = emb as JsonRecord;
        const id = str(entry.id);
        const provider = str(entry.provider) || "embedding";
        const provAlias = id.split("/")[0] || provider;
        return {
          providerId: provider,
          alias: provAlias,
          label: AI_PROVIDERS[provider]?.name || provAlias,
          active: activeProviders.has(provider),
          source: "local_catalog" as const,
          models: [{
            id: id.includes("/") ? id.split("/").slice(1).join("/") : id,
            name: str(entry.name) || id,
            type: "embedding" as const,
            dimensions: typeof entry.dimensions === "number" ? entry.dimensions : null,
            source: "local_catalog" as const,
          }],
        };
      }),
      ...getAllImageModels().map((img: unknown) => {
        const entry = img as JsonRecord;
        const id = str(entry.id);
        const provider = str(entry.provider);
        return {
          providerId: provider,
          alias: provider,
          label: AI_PROVIDERS[provider]?.name || provider,
          active: activeProviders.has(provider),
          source: "local_catalog" as const,
          models: [{
            id: id.startsWith(`${provider}/`) ? id.slice(provider.length + 1) : id,
            name: str(entry.name) || id,
            type: "image" as const,
            supportedSizes: Array.isArray(entry.supportedSizes)
              ? entry.supportedSizes.filter((size): size is string => typeof size === "string")
              : undefined,
            source: "local_catalog" as const,
          }],
        };
      }),
    ];

    const customCatalogs: ModelCatalogProviderInput[] = Object.entries(customModelsMap).map(([providerId, models]) => {
      const alias = PROVIDER_ID_TO_ALIAS[providerId] || providerId;
      return {
        providerId,
        alias,
        label: AI_PROVIDERS[providerId]?.name || alias,
        active: activeProviders.has(providerId),
        source: "custom_model",
        models: (Array.isArray(models) ? models : []).map((model) => {
          const entry = model as JsonRecord;
          const id = str(entry.id);
          return {
            id,
            name: str(entry.name) || id,
            type: "chat",
            custom: entry.source !== "imported",
            imported: entry.source === "imported",
            source: entry.source === "imported" ? "imported_model" : "custom_model",
          };
        }),
      };
    });

    const aggregationService = new ModelCatalogAggregationService();
    const aggregation = aggregationService.aggregate({
      includeRegistryModels: false,
      activeProviderIds: Array.from(activeProviders).map((id) => String(id)),
      providerCatalogs,
      localCatalogs,
      customCatalogs,
    });
    const catalog = aggregationService.toLegacyModelsCatalog(aggregation);

    return Response.json({ catalog });
  } catch (error: unknown) {logger.warn('[route] operation failed', error);
    return Response.json(
      { error: { message: (error as unknown as Record<string, unknown>).message, type: "server_error" } },
      { status: 500 }
    );
  }
}
