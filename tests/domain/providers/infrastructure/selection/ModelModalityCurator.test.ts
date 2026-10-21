import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { curatedModalityTags, readsMediaInput } from '../../../../../src/domain/providers/infrastructure/selection/modelModalityCurator.js';
import { loadCatalogCandidates } from '../../../../../src/domain/providers/infrastructure/selection/catalogAdapter.js';
import { DynamicModelCatalogService } from '../../../../../src/domain/providers/catalog/DynamicModelCatalogService.js';

/**
 * Phase E, batch E1 (transcription): the curated modality rules turn a
 * declared capability into a selection tag. The rules are declared once, so
 * the runtime never guesses a specialty from a model name.
 */
describe('curatedModalityTags — phase E batch E1 (transcription)', () => {
  it('curates a complete audio-to-text declaration as transcription', () => {
    expect(curatedModalityTags({
      modalities: { input: ['audio'], output: ['text'] },
    })).toEqual(['transcription']);
  });

  it('curates a partial audio declaration as transcription', () => {
    // The provider declared only the input; taking audio in and getting text
    // out is the only useful outcome, so the model still qualifies.
    expect(curatedModalityTags({
      modalities: { input: ['audio'] },
    })).toEqual(['transcription']);
  });

  it('curates a partial audio declaration with an empty output as transcription', () => {
    expect(curatedModalityTags({
      modalities: { input: ['audio'], output: [] },
    })).toEqual(['transcription']);
  });

  it('does not curate a model that produces audio without declaring text', () => {
    expect(curatedModalityTags({
      modalities: { input: ['audio'], output: ['audio'] },
    })).toEqual([]);
  });

  it('curates a complete text-to-audio declaration as voice', () => {
    expect(curatedModalityTags({
      modalities: { input: ['text'], output: ['audio'] },
    })).toEqual(['voice']);
  });

  it('does not curate a partial text declaration as voice', () => {
    // Without a declared output there is no evidence the model speaks.
    expect(curatedModalityTags({
      modalities: { input: ['text'] },
    })).toEqual([]);
  });

  it('does not curate a text-only model as transcription', () => {
    expect(curatedModalityTags({
      modalities: { input: ['text'], output: ['text'] },
    })).toEqual([]);
  });

  it('does not curate a model that declares no modalities', () => {
    expect(curatedModalityTags({})).toEqual([]);
    expect(curatedModalityTags({ modalities: {} })).toEqual([]);
  });

  it('keeps the tag deterministic for a model declaring several modalities', () => {
    expect(curatedModalityTags({
      modalities: { input: ['audio', 'text'], output: ['text'] },
    })).toEqual(['transcription']);
  });
});

describe('curatedModalityTags — phase E batch E2 (image)', () => {
  it('curates a complete image-to-text declaration as image', () => {
    expect(curatedModalityTags({
      modalities: { input: ['text', 'image'], output: ['text'] },
    })).toEqual(['image']);
  });

  it('curates a partial image declaration as image', () => {
    expect(curatedModalityTags({
      modalities: { input: ['image'] },
    })).toEqual(['image']);
  });

  it('does not curate a text-only model as image', () => {
    expect(curatedModalityTags({
      modalities: { input: ['text'], output: ['text'] },
    })).toEqual([]);
  });

  it('curates a multimodal model under every modality it declares', () => {
    expect(curatedModalityTags({
      modalities: { input: ['text', 'image', 'audio'], output: ['text', 'audio'] },
    })).toEqual(['transcription', 'voice', 'image']);
  });
});

describe('curatedModalityTags — phase E batch E3 (video and pdf)', () => {
  it('curates a complete video-to-text declaration as video', () => {
    expect(curatedModalityTags({
      modalities: { input: ['text', 'video'], output: ['text'] },
    })).toEqual(['video']);
  });

  it('curates a partial video declaration as video', () => {
    expect(curatedModalityTags({
      modalities: { input: ['video'] },
    })).toEqual(['video']);
  });

  it('curates a pdf-to-text declaration as pdf', () => {
    expect(curatedModalityTags({
      modalities: { input: ['pdf'], output: ['text'] },
    })).toEqual(['pdf']);
  });

  it('does not curate a text-only model as video or pdf', () => {
    expect(curatedModalityTags({
      modalities: { input: ['text'], output: ['text'] },
    })).toEqual([]);
  });
});

describe('readsMediaInput — phase E batch E3', () => {
  it('accepts a model that declares image or video media in', () => {
    expect(readsMediaInput({ modalities: { input: ['image'], output: ['text'] } })).toBe(true);
    expect(readsMediaInput({ modalities: { input: ['video'], output: ['text'] } })).toBe(true);
  });

  it('rejects a model that declares no media in', () => {
    expect(readsMediaInput({ modalities: { input: ['text'], output: ['text'] } })).toBe(false);
    expect(readsMediaInput({})).toBe(false);
  });
});

describe('loadCatalogCandidates — phase E batch E1', () => {
  it('exposes the curated tags on the selection candidates', () => {
    const candidates = loadCatalogCandidates();

    for (const candidate of candidates) {
      expect(Array.isArray(candidate.capabilities.tags)).toBe(true);
      for (const tag of candidate.capabilities.tags) {
        expect(['transcription', 'voice', 'image', 'video', 'pdf']).toContain(tag);
      }
    }
  });
});

describe('loadCatalogCandidates — phase E batch E2 (image)', () => {
  const imageProvider = {
    id: 'proof-image-provider',
    name: 'Proof Image',
    env: ['PROOF_IMAGE_API_KEY'],
    models: {
      'declares-image': {
        id: 'declares-image',
        name: 'Declares Image',
        modalities: { input: ['text', 'image'], output: ['text'] },
      },
      'text-only': {
        id: 'text-only',
        name: 'Text Only',
        modalities: { input: ['text'], output: ['text'] },
      },
    },
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads images when the model declares the image modality, even without the attachment flag', () => {
    jest
      .spyOn(DynamicModelCatalogService, 'loadCatalog')
      .mockReturnValue(new Map([[imageProvider.id, imageProvider]]));

    const candidates = loadCatalogCandidates();
    const imageModel = candidates.find((c) => c.modelId === 'declares-image');
    const textModel = candidates.find((c) => c.modelId === 'text-only');

    expect(imageModel?.capabilities.attachment).toBe(true);
    expect(imageModel?.capabilities.tags).toEqual(['image']);
    expect(textModel?.capabilities.attachment).toBe(false);
    expect(textModel?.capabilities.tags).toEqual([]);
  });
});
