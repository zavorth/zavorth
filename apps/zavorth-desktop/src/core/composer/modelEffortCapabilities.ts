export type EffortLevelId = 'Adaptive' | 'Low' | 'Medium' | 'High' | 'Max' | 'Off';

export interface EffortModelHint {
  readonly id: string;
  readonly name?: string;
  readonly provider?: string;
  readonly capabilities?: readonly string[];
  readonly supportsReasoning?: boolean;
  readonly effortLevels?: readonly string[];
}

export interface ModelEffortProfile {
  readonly supported: boolean;
  readonly levels: readonly EffortLevelId[];
  readonly defaultLevel: EffortLevelId;
}

const ALL_LEVELS: readonly EffortLevelId[] = ['Adaptive', 'Low', 'Medium', 'High', 'Max', 'Off'];
const STANDARD_REASONING_LEVELS: readonly EffortLevelId[] = ['Adaptive', 'Low', 'Medium', 'High'];
const EXTENDED_REASONING_LEVELS: readonly EffortLevelId[] = ['Adaptive', 'Low', 'Medium', 'High', 'Max'];

function normalizeCandidateLevel(raw: string): EffortLevelId | null {
  const key = raw.trim().toLowerCase().replace(/[_-]/g, '');
  if (key === 'adaptive' || key === 'auto') return 'Adaptive';
  if (key === 'low' || key === 'minimal' || key === 'fast' || key === 'light') return 'Low';
  if (key === 'medium' || key === 'standard' || key === 'mid') return 'Medium';
  if (key === 'high' || key === 'deep') return 'High';
  if (key === 'max' || key === 'xhigh' || key === 'ultra' || key === 'ultracode') return 'Max';
  if (key === 'off' || key === 'none') return 'Off';
  return null;
}

export function resolveModelEffortProfile(model: EffortModelHint | null | undefined): ModelEffortProfile {
  if (!model || !model.id || model.id.trim().toLowerCase() === 'auto') {
    return {
      supported: true,
      levels: STANDARD_REASONING_LEVELS,
      defaultLevel: 'Adaptive',
    };
  }

  if (Array.isArray(model.effortLevels)) {
    const normalized = Array.from(
      new Set(
        model.effortLevels
          .map(normalizeCandidateLevel)
          .filter((item): item is EffortLevelId => item !== null),
      ),
    );
    if (normalized.length === 0) {
      return { supported: false, levels: [], defaultLevel: 'Off' };
    }
    return {
      supported: true,
      levels: normalized,
      defaultLevel: normalized.includes('Adaptive') ? 'Adaptive' : normalized[0],
    };
  }

  if (model.supportsReasoning === false) {
    return { supported: false, levels: [], defaultLevel: 'Off' };
  }

  if (model.supportsReasoning === true || model.capabilities?.includes('reasoning')) {
    return {
      supported: true,
      levels: EXTENDED_REASONING_LEVELS,
      defaultLevel: 'Adaptive',
    };
  }

  const signature = `${model.id} ${model.name ?? ''}`.toLowerCase();

  if (
    /\b(o1|o3|o4|gpt-5|claude-3\.7|claude-4|claude-opus-4|claude-sonnet-4|gemini-2\.5|gemini-3|gemini-4|deepseek-r1|deepseek-reasoner|qwq|qwen3|magistral|mistral-large-4|grok-3-mini|grok-4|thinking|reasoner)\b/.test(
      signature,
    )
  ) {
    const supportsMax = /\b(o3|gpt-5|claude-opus-4|claude-4|gemini-2\.5-pro|gemini-3|gemini-4|mistral-large-4)\b/.test(
      signature,
    );
    return {
      supported: true,
      levels: supportsMax ? EXTENDED_REASONING_LEVELS : STANDARD_REASONING_LEVELS,
      defaultLevel: 'Adaptive',
    };
  }

  return {
    supported: false,
    levels: [],
    defaultLevel: 'Off',
  };
}

export function clampEffortToModel(
  currentEffort: string,
  model: EffortModelHint | null | undefined,
): EffortLevelId | null {
  const profile = resolveModelEffortProfile(model);
  if (!profile.supported || profile.levels.length === 0) {
    return null;
  }
  const normalized = normalizeCandidateLevel(currentEffort);
  if (normalized && profile.levels.includes(normalized)) {
    return normalized;
  }
  return profile.defaultLevel;
}

export function isValidEffortLevel(level: string): level is EffortLevelId {
  return ALL_LEVELS.includes(level as EffortLevelId);
}
