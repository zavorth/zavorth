import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { DynamicModelCatalogService } from '../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import type { ProviderDefinition } from '../../../src/domain/providers/catalog/DynamicModelCatalogService.js';
import { loadCatalogCandidates } from '../../../src/domain/providers/infrastructure/selection/catalogAdapter.js';

const proofProvider: ProviderDefinition = {
  id: 'proof-provider',
  name: 'Proof',
  env: ['PROOF_API_KEY'],
  models: {
    'stt-model': {
      id: 'stt-model',
      name: 'STT Model',
      modalities: { input: ['audio'], output: ['text'] },
    },
    'tts-model': {
      id: 'tts-model',
      name: 'TTS Model',
      modalities: { input: ['text'], output: ['audio'] },
    },
    'whisper-legacy-named': {
      id: 'whisper-legacy-named',
      name: 'Whisper Legacy Named',
    },
    'chat-model': {
      id: 'chat-model',
      name: 'Chat Model',
      modalities: { input: ['text', 'image'], output: ['text'] },
    },
    'text-chat-model': {
      id: 'text-chat-model',
      name: 'Text Chat Model',
      modalities: { input: ['text'], output: ['text'] },
    },
  },
};

function installProofCatalog(): void {
  jest
    .spyOn(DynamicModelCatalogService, 'loadCatalog')
    .mockReturnValue(new Map([[proofProvider.id, proofProvider]]));
}

function candidateFor(modelId: string) {
  return loadCatalogCandidates().find((c) => c.modelId === modelId);
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('loadCatalogCandidates tags from declared modalities', () => {
  it("derives 'transcription' tag from declared audio-to-text modalities", () => {
    installProofCatalog();
    expect(candidateFor('stt-model')?.capabilities.tags).toEqual(['transcription']);
  });

  it("derives 'voice' tag from declared text-to-audio modalities", () => {
    installProofCatalog();
    expect(candidateFor('tts-model')?.capabilities.tags).toEqual(['voice']);
  });

  it('derives no tags from a whisper-named model without declared modalities (regex removed)', () => {
    installProofCatalog();
    expect(candidateFor('whisper-legacy-named')?.capabilities.tags).toEqual([]);
  });

  it('derives no tags from a chat model whose modalities are not audio mappings', () => {
    installProofCatalog();
    // Phase E, batch E2: a chat model that declares the image modality is
    // curated as image; the tag set reflects every declared modality.
    expect(candidateFor('chat-model')?.capabilities.tags).toEqual(['image']);
  });

  it('derives no tags from a text-only chat model', () => {
    installProofCatalog();
    expect(candidateFor('text-chat-model')?.capabilities.tags).toEqual([]);
  });
});
