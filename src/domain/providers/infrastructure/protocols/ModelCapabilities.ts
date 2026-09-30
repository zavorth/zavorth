import type { ProviderChatOptions } from '../../domain/ports/ILanguageModelProvider.js';

export type ReasoningEffort = NonNullable<ProviderChatOptions['reasoningEffort']>;

export interface ModelCapabilities {
  readonly vision: boolean;
  readonly visionToolMessages: boolean;
  readonly promptCaching: boolean;
  readonly omitTemperature: boolean;
  readonly reasoningVocabulary: readonly ReasoningEffort[] | null;
}

export interface ModelCapabilitiesInput {
  readonly protocol: string;
  readonly resolvedVision?: boolean;
  readonly pluginVisionToolMessages?: boolean;
  readonly pluginPromptCaching?: boolean;
  readonly pluginOmitTemperature?: boolean;
  readonly modelTemperatureSupported?: boolean;
  readonly modelReasoningSupported?: boolean;
  readonly modelReasoningEfforts?: string[];
}

const EFFORT_ORDER: readonly ReasoningEffort[] = ['none', 'low', 'medium', 'high', 'xhigh'];

function normalizeEffort(value: string): ReasoningEffort | null {
  const normalized = value.trim().toLowerCase();
  return (EFFORT_ORDER as readonly string[]).includes(normalized)
    ? (normalized as ReasoningEffort)
    : null;
}

export function protocolModelCapabilities(protocol: string): ModelCapabilities {
  switch (protocol.toLowerCase().trim()) {
    case 'claude_native':
      return {
        vision: true,
        visionToolMessages: true,
        promptCaching: true,
        omitTemperature: false,
        reasoningVocabulary: null,
      };
    case 'gemini_native':
      return {
        vision: true,
        visionToolMessages: true,
        promptCaching: false,
        omitTemperature: false,
        reasoningVocabulary: null,
      };
    default:
      return {
        vision: false,
        visionToolMessages: true,
        promptCaching: false,
        omitTemperature: false,
        reasoningVocabulary: null,
      };
  }
}

export function clampReasoningEffort(
  requested: ReasoningEffort | undefined,
  vocabulary: readonly ReasoningEffort[] | null,
): ReasoningEffort | undefined {
  if (requested === undefined || requested === 'none') {
    return requested;
  }
  if (vocabulary === null) {
    return requested;
  }
  if (vocabulary.length === 0) {
    return undefined;
  }
  const requestedIndex = EFFORT_ORDER.indexOf(requested);
  let best: ReasoningEffort | null = null;
  for (const level of vocabulary) {
    const index = EFFORT_ORDER.indexOf(level);
    if (index >= 0 && index <= requestedIndex && (best === null || index > EFFORT_ORDER.indexOf(best))) {
      best = level;
    }
  }
  return best ?? 'none';
}

export function resolveModelCapabilities(input: ModelCapabilitiesInput): ModelCapabilities {
  const base = protocolModelCapabilities(input.protocol);
  let reasoningVocabulary: readonly ReasoningEffort[] | null = base.reasoningVocabulary;
  if (input.modelReasoningSupported === false) {
    reasoningVocabulary = [];
  } else if (input.modelReasoningEfforts && input.modelReasoningEfforts.length > 0) {
    const mapped = input.modelReasoningEfforts
      .map(normalizeEffort)
      .filter((level): level is ReasoningEffort => level !== null);
    if (mapped.length > 0) {
      reasoningVocabulary = [...new Set(mapped)];
    }
  }
  return {
    vision: input.resolvedVision ?? base.vision,
    visionToolMessages: input.pluginVisionToolMessages ?? base.visionToolMessages,
    promptCaching: input.pluginPromptCaching ?? base.promptCaching,
    omitTemperature:
      input.pluginOmitTemperature ?? input.modelTemperatureSupported === false,
    reasoningVocabulary,
  };
}
