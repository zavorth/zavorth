/**
 * Model reasoning effort variants.
 *
 * Computes the reasoning-effort variants a model exposes based on its catalog
 * declaration and provider identity. Catalog data comes from the synced remote
 * model catalog; provider-specific quirks (effort vocabularies that differ per
 * vendor) are resolved from the model's declared reasoning options.
 */

export type ModelReasoningVariant = {
  id: string;
  label: string;
  effort: string | null;
};

type ReasoningOption = {
  type?: 'toggle' | 'effort';
  values?: string[];
};

export type ModelVariantInput = {
  modelId: string;
  reasoning?: boolean | null;
  reasoningOptions?: ReasoningOption[] | null;
};

const DEFAULT_EFFORT_LEVELS = ['low', 'medium', 'high'] as const;

const PROVIDER_EFFORT_OVERRIDES: Array<{ match: RegExp; levels: readonly string[] }> = [
  { match: /^gpt-5/i, levels: ['none', 'minimal', 'low', 'medium', 'high', 'xhigh'] },
  { match: /^o[134]/i, levels: ['low', 'medium', 'high'] },
  { match: /^claude-(opus|sonnet|haiku)/i, levels: ['adaptive', 'low', 'medium', 'high'] },
  { match: /^deepseek-reasoner/i, levels: ['enabled'] },
];

function normalizeEffortLabel(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

export class ModelReasoningVariantService {
  /**
   * Returns the reasoning variants for a model. Models without reasoning
   * support return an empty list. Toggle-style models expose a single
   * on/off variant; effort-style models expose one variant per effort level.
   */
  public computeVariants(input: ModelVariantInput): ModelReasoningVariant[] {
    if (!input.reasoning) {
      return [];
    }

    const options = input.reasoningOptions ?? [];
    const effortOption = options.find((option) => option.type === 'effort');
    const toggleOption = options.find((option) => option.type === 'toggle');

    if (effortOption?.values?.length) {
      return effortOption.values.map((value) => ({
        id: normalizeEffortLabel(value),
        label: value,
        effort: value,
      }));
    }

    if (effortOption && !effortOption.values?.length) {
      const levels = this.resolveDefaultEffortLevels(input.modelId);
      return levels.map((value) => ({
        id: normalizeEffortLabel(value),
        label: value,
        effort: value,
      }));
    }

    if (toggleOption) {
      return [{ id: 'reasoning', label: 'Reasoning', effort: null }];
    }

    if (options.length === 0) {
      return [{ id: 'reasoning', label: 'Reasoning', effort: null }];
    }

    return [];
  }

  private resolveDefaultEffortLevels(modelId: string): readonly string[] {
    const override = PROVIDER_EFFORT_OVERRIDES.find((entry) => entry.match.test(modelId));
    return override?.levels ?? DEFAULT_EFFORT_LEVELS;
  }
}
