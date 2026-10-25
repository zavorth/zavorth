import type {
  ReviewCouncilConfig,
  ReviewCouncilLens,
  ReviewCouncilModelAssignment,
  ReviewCouncilModelCatalog,
  ReviewCouncilModelPreference,
  ReviewCouncilModelPreferenceInput,
  ReviewCouncilUnavailablePin,
} from './ReviewCouncilTypes.js';

export const REVIEW_COUNCIL_LENSES: ReviewCouncilLens[] = [
  'correctness',
  'security',
  'regression',
  'policy',
  'robustness',
];

const AUTO_KEYWORDS = new Set(['auto', 'automatic', 'automatico', 'automático', 'default', 'padrao', 'padrão']);

export type ReviewCouncilModelResolutionResult = {
  assignments: Record<ReviewCouncilLens, ReviewCouncilModelAssignment>;
  unavailablePins: ReviewCouncilUnavailablePin[];
};

type CatalogEntry = {
  providerId: string;
  modelId: string;
  modelName: string;
  reasoning: boolean;
};

function flattenCatalog(catalog: ReviewCouncilModelCatalog): CatalogEntry[] {
  const entries: CatalogEntry[] = [];
  for (const provider of catalog.listProviders()) {
    for (const model of provider.models) {
      entries.push({
        providerId: provider.id,
        modelId: model.id,
        modelName: model.name ?? model.id,
        reasoning: model.reasoning,
      });
    }
  }
  return entries;
}

/**
 * Reads a preference the way a person writes it: "auto" (any language we
 * ship), a bare model ("opus"), a qualified model ("openai/gpt"), or an
 * object form. Anything unrecognized is treated as a model hint, never as an
 * error: resolution decides what it means.
 */
export function parseModelPreference(input: ReviewCouncilModelPreferenceInput): ReviewCouncilModelPreference {
  if (input && typeof input === 'object') {
    return input.kind === 'auto' ? { kind: 'auto' } : { kind: 'model', model: input.model };
  }
  const text = String(input ?? '').trim();
  if (!text || AUTO_KEYWORDS.has(text.toLowerCase())) {
    return { kind: 'auto' };
  }
  return { kind: 'model', model: text };
}

function matchesHint(entry: CatalogEntry, hint: string): boolean {
  const needle = hint.trim().toLowerCase();
  if (!needle) {
    return false;
  }
  const separator = needle.indexOf('/');
  if (separator > 0 && separator < needle.length - 1) {
    return entry.providerId.toLowerCase() === needle.slice(0, separator)
      && entry.modelId.toLowerCase() === needle.slice(separator + 1);
  }
  return entry.modelId.toLowerCase() === needle
    || entry.modelName.toLowerCase() === needle
    || entry.modelId.toLowerCase().includes(needle)
    || entry.modelName.toLowerCase().includes(needle);
}

function findHintEntry(entries: CatalogEntry[], hint: string): CatalogEntry | null {
  const exact = entries.find((entry) => matchesHint(entry, hint));
  return exact ?? null;
}

function assignmentFrom(
  entry: CatalogEntry | null,
  resolution: ReviewCouncilModelAssignment['resolution'],
  authorModel: string | null,
): ReviewCouncilModelAssignment {
  return {
    providerId: entry?.providerId ?? '',
    modelId: entry?.modelId ?? '',
    modelName: entry?.modelName ?? '',
    resolution,
    reasoningCapable: entry?.reasoning ?? false,
    reducedIndependence: Boolean(authorModel && entry && `${entry.providerId}/${entry.modelId}` === authorModel),
  };
}

/**
 * Automatic selection is intelligent about the catalog it has: reasoning-capable
 * models win, and lenses spread across distinct models when the catalog offers
 * more than one (independent reviewers see more), collapsing to whatever single
 * model exists otherwise. It never demands a second provider.
 */
function pickAutomatic(entries: CatalogEntry[], used: Set<string>): CatalogEntry | null {
  if (entries.length === 0) {
    return null;
  }
  const unused = entries.filter((entry) => !used.has(`${entry.providerId}/${entry.modelId}`));
  const pool = unused.length > 0 ? unused : entries;
  return pool.find((entry) => entry.reasoning) ?? pool[0];
}

/**
 * Resolves one model per council lens. Resolution order per lens: explicit lens
 * preference, then council preference, then automatic selection. A hint the
 * catalog cannot satisfy degrades to automatic selection and is reported.
 */
export function resolveCouncilModels(input: {
  catalog: ReviewCouncilModelCatalog;
  config: ReviewCouncilConfig;
}): ReviewCouncilModelResolutionResult {
  const entries = flattenCatalog(input.catalog);
  const authorModel = (input.config.author ?? input.config.authorModel ?? '').trim() || null;
  const councilPreference = parseModelPreference(input.config.council);
  const unavailablePins: ReviewCouncilUnavailablePin[] = [];
  const assignments = {} as Record<ReviewCouncilLens, ReviewCouncilModelAssignment>;
  const used = new Set<string>();

  for (const lens of REVIEW_COUNCIL_LENSES) {
    const lensPreference = parseModelPreference(input.config.roles?.[lens]);
    const preference = lensPreference.kind === 'model' ? lensPreference : councilPreference;
    const resolutionKind = lensPreference.kind === 'model' ? 'role-pin' : 'council-pin';

    if (preference.kind === 'model') {
      const pinned = findHintEntry(entries, preference.model);
      if (pinned) {
        used.add(`${pinned.providerId}/${pinned.modelId}`);
        assignments[lens] = assignmentFrom(pinned, resolutionKind, authorModel);
        continue;
      }
      unavailablePins.push({
        scope: lens,
        pin: preference.model,
        reason: 'model hint is not present in the provider catalog; using automatic selection',
      });
    }

    const automatic = pickAutomatic(entries, used);
    if (automatic) {
      used.add(`${automatic.providerId}/${automatic.modelId}`);
    }
    assignments[lens] = assignmentFrom(automatic, 'automatic', authorModel);
  }

  return { assignments, unavailablePins };
}
