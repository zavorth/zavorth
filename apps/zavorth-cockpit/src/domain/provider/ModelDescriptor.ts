export type ModelTierCategory = 'reasoning_flagship' | 'fast_stream' | 'coding_specialist' | 'embedding';

export interface ModelDescriptor {
  readonly id: string;
  readonly name: string;
  readonly provider: string;
  readonly category: ModelTierCategory;
  readonly contextWindowTokens: number;
  readonly maxOutputTokens: number;
  readonly supportsReasoning: boolean;
  readonly supportsVision: boolean;
  readonly supportsAudio: boolean;
  readonly inputPricePerMillion: number;
  readonly outputPricePerMillion: number;
  readonly isPrimaryChoice: boolean;
}

export const SOVEREIGN_MODEL_CATALOG: readonly ModelDescriptor[] = [
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro (Ultra Reasoning)',
    provider: 'Google Vertex / AI Studio',
    category: 'reasoning_flagship',
    contextWindowTokens: 2_000_000,
    maxOutputTokens: 65_536,
    supportsReasoning: true,
    supportsVision: true,
    supportsAudio: true,
    inputPricePerMillion: 1.25,
    outputPricePerMillion: 5.0,
    isPrimaryChoice: true,
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash (Ultra Fast)',
    provider: 'Google Vertex / AI Studio',
    category: 'fast_stream',
    contextWindowTokens: 1_000_000,
    maxOutputTokens: 16_384,
    supportsReasoning: false,
    supportsVision: true,
    supportsAudio: true,
    inputPricePerMillion: 0.1,
    outputPricePerMillion: 0.4,
    isPrimaryChoice: false,
  },
  {
    id: 'claude-3-7-sonnet',
    name: 'Claude 3.7 Sonnet (Hybrid Thinking)',
    provider: 'Anthropic Sovereign Bridge',
    category: 'reasoning_flagship',
    contextWindowTokens: 200_000,
    maxOutputTokens: 64_000,
    supportsReasoning: true,
    supportsVision: true,
    supportsAudio: false,
    inputPricePerMillion: 3.0,
    outputPricePerMillion: 15.0,
    isPrimaryChoice: false,
  },
  {
    id: 'gpt-4o',
    name: 'GPT-4o Omnimodal',
    provider: 'OpenAI Sovereign Bridge',
    category: 'fast_stream',
    contextWindowTokens: 128_000,
    maxOutputTokens: 16_384,
    supportsReasoning: false,
    supportsVision: true,
    supportsAudio: true,
    inputPricePerMillion: 2.5,
    outputPricePerMillion: 10.0,
    isPrimaryChoice: false,
  },
  {
    id: 'ollama-deepseek-r1-70b',
    name: 'DeepSeek R1 70B (Local Sovereign)',
    provider: 'Local Ollama Mesh',
    category: 'reasoning_flagship',
    contextWindowTokens: 64_000,
    maxOutputTokens: 16_384,
    supportsReasoning: true,
    supportsVision: false,
    supportsAudio: false,
    inputPricePerMillion: 0.0,
    outputPricePerMillion: 0.0,
    isPrimaryChoice: false,
  },
];
