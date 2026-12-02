import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';
import type { CandidateModel } from './types.js';
import { curatedModalityTags, readsMediaInput } from './modelModalityCurator.js';

export function loadCatalogCandidates(): CandidateModel[] {
  const catalog = DynamicModelCatalogService.tryLoadCatalog();
  const candidates: CandidateModel[] = [];
  if (!catalog) return candidates;

  for (const provider of catalog.values()) {
    const apiKeyEnvs = provider.env ?? [];
    for (const [key, model] of Object.entries(provider.models ?? {})) {
      const modelId = model.id || key;
      const tags = curatedModalityTags(model);
      const outputModalities = model.modalities?.output;
      const outputText = !outputModalities || outputModalities.includes('text');
      const contextLength = typeof model.limit?.context === 'number' ? model.limit.context : undefined;
      candidates.push({
        providerId: provider.id,
        modelId,
        costInput: model.cost?.input ?? null,
        costOutput: model.cost?.output ?? null,
        freshnessDays: null,
        historyRate: null,
        tombstoned: false,
        capabilities: {
          // A model that declares the image or video modality reads media
          // in, even when the provider left the attachment flag unset.
          attachment: model.attachment === true || readsMediaInput(model),
          reasoning: model.reasoning === true,
          toolCall: model.tool_call === true,
          tags,
          outputText,
          ...(contextLength !== undefined ? { contextLength } : {}),
        },
        apiKeyEnvs,
      });
    }
  }

  return candidates;
}
