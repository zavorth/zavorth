import { DynamicModelCatalogService } from '../../catalog/DynamicModelCatalogService.js';
import type { ModelModalities } from '../../catalog/DynamicModelCatalogService.js';
import type { CandidateModel } from './types.js';

function tagsFromDeclaredModalities(model: { modalities?: ModelModalities }): string[] {
  const tags: string[] = [];
  const input = model.modalities?.input ?? [];
  const output = model.modalities?.output ?? [];
  if (input.includes('audio') && output.includes('text')) tags.push('transcription');
  if (input.includes('text') && output.includes('audio')) tags.push('voice');
  return tags;
}

export function loadCatalogCandidates(): CandidateModel[] {
  const catalog = DynamicModelCatalogService.loadCatalog();
  const candidates: CandidateModel[] = [];

  for (const provider of catalog.values()) {
    const apiKeyEnvs = provider.env ?? [];
    for (const [key, model] of Object.entries(provider.models ?? {})) {
      const modelId = model.id || key;
      candidates.push({
        providerId: provider.id,
        modelId,
        costInput: model.cost?.input ?? null,
        costOutput: model.cost?.output ?? null,
        freshnessDays: null,
        historyRate: null,
        tombstoned: false,
        capabilities: {
          attachment: model.attachment === true,
          reasoning: model.reasoning === true,
          toolCall: model.tool_call === true,
          tags: tagsFromDeclaredModalities(model),
        },
        apiKeyEnvs,
      });
    }
  }

  return candidates;
}
