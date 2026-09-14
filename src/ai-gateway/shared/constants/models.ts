import { OAUTH_PROVIDERS, APIKEY_PROVIDERS, FREE_PROVIDERS } from './providerPresentationConstants';
import { PROVIDER_MODELS as MODELS } from "@zavorth/ai-gateway/open-sse/config/providerModels.ts";
// Import directly from file to avoid pulling in server-side dependencies via index.js
export {
  PROVIDER_MODELS,
  getProviderModels,
  getDefaultModel,
  isValidModel as isValidModelCore,
  findModelName,
  getModelTargetFormat,
  PROVIDER_ID_TO_ALIAS,
  getModelsByProviderId,
} from "@zavorth/ai-gateway/open-sse/config/providerModels.ts";



// Providers that accept any model (passthrough)
const PASSTHROUGH_PROVIDERS = new Set(
  Object.entries({ ...OAUTH_PROVIDERS, ...APIKEY_PROVIDERS, ...FREE_PROVIDERS })
    .filter(([, p]) => (p as unknown as Record<string, unknown>).passthroughModels)
    .map(([key]) => key)
);

// Wrap isValidModel with passthrough providers
export function isValidModel(aliasOrId, modelId) {
  if (aliasOrId.startsWith('openai-compatible:')) return true;
  if (aliasOrId.startsWith('anthropic-compatible:')) return true;
  if (PASSTHROUGH_PROVIDERS.has(aliasOrId)) return true;
  const models = MODELS[aliasOrId];
  if (!models) return false;
  return models.some((m) => m.id === modelId);
}

// Legacy AI_MODELS for backward compatibility
export const AI_MODELS = Object.entries(MODELS).flatMap(([alias, models]) =>
  models.map((m) => ({ provider: alias, model: m.id, name: m.name }))
);
