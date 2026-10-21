/**
 * Curated modality rules for model selection (hardening phase E).
 *
 * The catalog declares what each model can take in and give out. Selection
 * used to guess a model's specialty from its name; phase R replaced the
 * guess with the declaration, and this module curates the declaration into
 * the selection tags the runtime asks for.
 *
 * The rules are curated by hand, one per modality, in the Zavorth style:
 * declarative, auditable and independent of any provider. Adding a modality
 * is one row here plus a test — never a provider-specific branch.
 *
 * Declaration shapes:
 *   - Complete:   input and output both declared.
 *   - Partial:   only the input declared (the provider stops at the input).
 *     A partial declaration qualifies for the modalities whose result is
 *     text (transcription, image, video, pdf): taking audio, an image, a
 *     video or a document in and getting text out is the only useful outcome,
 *     so an undeclared output does not disqualify the model.
 *     A modality that PRODUCES media (voice) never accepts a partial
 *     declaration: without a declared output there is no evidence the model
 *     speaks.
 */

import type { ModelModalities } from '../../catalog/DynamicModelCatalogService.js';

/** Selection tags the runtime can ask for. */
export type CuratedModalityTag =
  | 'transcription'
  | 'voice'
  | 'image'
  | 'video'
  | 'pdf';

type ModalityRule = {
  /** Tag handed to the selection engine. */
  tag: CuratedModalityTag;
  /** Modality the model must accept. */
  requiresInput: string;
  /** Modality the model must produce, when the declaration is complete. */
  requiresOutput: string;
  /** Whether an input-only declaration still qualifies. */
  acceptsPartialOutput: boolean;
};

/**
 * Curated rules, one per modality. The order is the order the tags are
 * emitted, so the selection output stays deterministic.
 */
const CURATION_RULES: readonly ModalityRule[] = [
  {
    tag: 'transcription',
    requiresInput: 'audio',
    requiresOutput: 'text',
    acceptsPartialOutput: true,
  },
  {
    tag: 'voice',
    requiresInput: 'text',
    requiresOutput: 'audio',
    acceptsPartialOutput: false,
  },
  {
    tag: 'image',
    requiresInput: 'image',
    requiresOutput: 'text',
    acceptsPartialOutput: true,
  },
  {
    tag: 'video',
    requiresInput: 'video',
    requiresOutput: 'text',
    acceptsPartialOutput: true,
  },
  {
    tag: 'pdf',
    requiresInput: 'pdf',
    requiresOutput: 'text',
    acceptsPartialOutput: true,
  },
];

/**
 * Curated selection tags for one model, derived from its declared
 * modalities. Returns an empty list when the model declares no modalities:
 * an undeclared capability is never assumed.
 */
export function curatedModalityTags(model: { modalities?: ModelModalities }): CuratedModalityTag[] {
  const input = model.modalities?.input ?? [];
  const output = model.modalities?.output ?? [];
  if (input.length === 0) {
    return [];
  }
  const outputDeclared = output.length > 0;

  const tags: CuratedModalityTag[] = [];
  for (const rule of CURATION_RULES) {
    if (!input.includes(rule.requiresInput)) {
      continue;
    }
    if (outputDeclared && !output.includes(rule.requiresOutput)) {
      continue;
    }
    if (!outputDeclared && !rule.acceptsPartialOutput) {
      continue;
    }
    tags.push(rule.tag);
  }
  return tags;
}

/**
 * Whether the model takes media in (image or video), which is what the
 * selection engine asks for when it resolves a vision or video task.
 */
export function readsMediaInput(model: { modalities?: ModelModalities }): boolean {
  const input = model.modalities?.input ?? [];
  return input.includes('image') || input.includes('video');
}
