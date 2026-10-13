import { DynamicModelCatalogService } from '../../../../services/providers/catalog/DynamicModelCatalogService.js';
import type { CandidateModel } from './types.js';

const TRANSCRIPTION_TAG_PATTERN = /whisper|nova-?2|parakeet|distil-whisper|speech-to-text|stt/i;
const VOICE_TAG_PATTERN = /^tts-|eleven_|voice/i;

function deriveModelTags(modelId: string): string[] {
  const tags: string[] = [];
  if (TRANSCRIPTION_TAG_PATTERN.test(modelId)) tags.push('transcription');
  if (VOICE_TAG_PATTERN.test(modelId)) tags.push('voice');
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
          tags: deriveModelTags(modelId),
        },
        apiKeyEnvs,
      });
    }
  }

  return candidates;
}
