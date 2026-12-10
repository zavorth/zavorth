/**
 * Static reference catalog for AI providers known to Zavorth Desktop.
 *
 * This file is data, not state. Nothing here is persisted or treated as live:
 * it exists so the UI can name a provider, show its endpoint and offer known
 * model ids *before* the user connects anything. Availability is decided by
 * `ProvidersBus` from credentials and a real probe, never by presence here.
 *
 * The catalog is intentionally local to the desktop app. The renderer must
 * not import backend gateway configuration (`src/ai-gateway/*`) directly.
 */

import type {
  ModelModality,
  ProviderApiType,
  ProviderModelItem,
  ProviderType,
} from './ProviderContracts';

export interface CatalogProviderDescriptor {
  readonly id: string;
  readonly name: string;
  readonly type: ProviderType;
  readonly apiType: ProviderApiType;
  readonly baseUrl: string;
  readonly chatPath?: string;
  readonly modelsPath?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly priority: number;
  /** Known model ids, not a claim that they are installed or reachable. */
  readonly models: readonly ProviderModelItem[];
  readonly local: boolean;
}

const textTools: readonly ModelModality[] = ['text', 'tools'];
const textImageTools: readonly ModelModality[] = ['text', 'image', 'tools'];
const textImageAudioTools: readonly ModelModality[] = ['text', 'image', 'audio', 'tools'];
const textImageAudioVideoTools: readonly ModelModality[] = [
  'text',
  'image',
  'audio',
  'video',
  'tools',
];

const MODEL_CATALOG: Readonly<Record<string, readonly ProviderModelItem[]>> = {
  deepseek: [
    {
      id: 'deepseek-v4',
      name: 'DeepSeek-V4.1-Flash',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
    {
      id: 'deepseek-r1',
      name: 'DeepSeek-R1',
      contextLength: 128_000,
      reasoning: true,
      modalities: textTools,
    },
  ],
  anthropic: [
    {
      id: 'claude-37-sonnet',
      name: 'Claude 3.7 Sonnet',
      contextLength: 200_000,
      reasoning: true,
      modalities: textImageTools,
    },
    {
      id: 'claude-opus-35',
      name: 'Opus 3.5',
      contextLength: 200_000,
      reasoning: true,
      modalities: textImageTools,
    },
    {
      id: 'claude-35-haiku',
      name: 'Claude 3.5 Haiku',
      contextLength: 200_000,
      reasoning: false,
      modalities: textImageTools,
    },
  ],
  claude: [
    {
      id: 'claude-37-sonnet',
      name: 'Claude 3.7 Sonnet',
      contextLength: 200_000,
      reasoning: true,
      modalities: textImageTools,
    },
    {
      id: 'claude-opus-35',
      name: 'Opus 3.5',
      contextLength: 200_000,
      reasoning: true,
      modalities: textImageTools,
    },
  ],
  openai: [
    {
      id: 'gpt-4o',
      name: 'GPT-4o',
      contextLength: 128_000,
      reasoning: false,
      modalities: textImageAudioTools,
    },
    {
      id: 'o3-mini',
      name: 'o3-mini',
      contextLength: 200_000,
      reasoning: true,
      modalities: textTools,
    },
    {
      id: 'gpt-4.1',
      name: 'GPT-4.1',
      contextLength: 128_000,
      reasoning: false,
      modalities: textImageTools,
    },
  ],
  google: [
    {
      id: 'gemini-25-pro',
      name: 'Gemini 2.5 Pro',
      contextLength: 1_000_000,
      reasoning: true,
      modalities: textImageAudioVideoTools,
    },
    {
      id: 'gemini-25-flash',
      name: 'Gemini 2.5 Flash',
      contextLength: 1_000_000,
      reasoning: false,
      modalities: textImageAudioVideoTools,
    },
  ],
  gemini: [
    {
      id: 'gemini-25-pro',
      name: 'Gemini 2.5 Pro',
      contextLength: 1_000_000,
      reasoning: true,
      modalities: textImageAudioVideoTools,
    },
    {
      id: 'gemini-25-flash',
      name: 'Gemini 2.5 Flash',
      contextLength: 1_000_000,
      reasoning: false,
      modalities: textImageAudioVideoTools,
    },
  ],
  ollama: [
    {
      id: 'ollama-qwen32b',
      name: 'Qwen 2.5 Coder 32B',
      contextLength: 32_000,
      reasoning: false,
      modalities: textTools,
    },
    {
      id: 'ollama-llama33',
      name: 'Llama 3.3 70B',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
    {
      id: 'ollama-deepseek-r1',
      name: 'DeepSeek R1 14B',
      contextLength: 64_000,
      reasoning: true,
      modalities: textTools,
    },
  ],
  groq: [
    {
      id: 'groq-llama33',
      name: 'Llama 3.3 70B Versatile',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
    {
      id: 'groq-deepseek-r1',
      name: 'DeepSeek R1 Distill 70B',
      contextLength: 128_000,
      reasoning: true,
      modalities: textTools,
    },
  ],
  openrouter: [
    {
      id: 'openrouter-auto',
      name: 'OpenRouter Auto',
      contextLength: 128_000,
      reasoning: false,
      modalities: textImageTools,
    },
  ],
  vllm: [
    {
      id: 'vllm-local',
      name: 'vLLM Local Server',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
  ],
  lmstudio: [
    {
      id: 'lmstudio-local',
      name: 'LM Studio Local Server',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
  ],
  xai: [
    {
      id: 'grok-2-latest',
      name: 'Grok 2',
      contextLength: 128_000,
      reasoning: true,
      modalities: textTools,
    },
    {
      id: 'grok-2-vision-latest',
      name: 'Grok 2 Vision',
      contextLength: 128_000,
      reasoning: true,
      modalities: textImageTools,
    },
  ],
  perplexity: [
    {
      id: 'sonar-pro',
      name: 'Sonar Pro Online',
      contextLength: 128_000,
      reasoning: true,
      modalities: textTools,
    },
    {
      id: 'sonar',
      name: 'Sonar Online',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
  ],
  qwen: [
    {
      id: 'qwen-2.5-coder-32b-instruct',
      name: 'Qwen 2.5 Coder 32B',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
    {
      id: 'qwen-max',
      name: 'Qwen Max',
      contextLength: 128_000,
      reasoning: true,
      modalities: textTools,
    },
  ],
  moonshot: [
    {
      id: 'moonshot-v1-auto',
      name: 'Moonshot Kimi Auto',
      contextLength: 128_000,
      reasoning: true,
      modalities: textTools,
    },
  ],
  zai: [
    {
      id: 'glm-4-plus',
      name: 'GLM-4 Plus',
      contextLength: 128_000,
      reasoning: true,
      modalities: textTools,
    },
  ],
  deepinfra: [
    {
      id: 'meta-llama/Llama-3.3-70B-Instruct',
      name: 'Llama 3.3 70B Turbo',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
  ],
  fireworks: [
    {
      id: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
      name: 'Llama 3.3 70B (Fireworks)',
      contextLength: 128_000,
      reasoning: false,
      modalities: textTools,
    },
  ],
  fal: [
    {
      id: 'fal-ai/flux/dev',
      name: 'FLUX.1 [dev]',
      contextLength: 4_000,
      reasoning: false,
      modalities: ['image'],
    },
  ],
  runway: [
    {
      id: 'gen3a_turbo',
      name: 'Gen-3 Alpha Turbo',
      contextLength: 4_000,
      reasoning: false,
      modalities: ['video'],
    },
  ],
  elevenlabs: [
    {
      id: 'eleven_multilingual_v2',
      name: 'Eleven Multilingual V2',
      contextLength: 4_000,
      reasoning: false,
      modalities: ['audio'],
    },
  ],
  chutes: [
    {
      id: 'deepseek-ai/DeepSeek-R1',
      name: 'DeepSeek R1 (Chutes)',
      contextLength: 128_000,
      reasoning: true,
      modalities: textTools,
    },
  ],
  nvidia: [
    {
      id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      name: 'Nemotron 3.5 Super VL 120B',
      contextLength: 1_048_576,
      reasoning: true,
      modalities: ['text', 'image', 'video', 'tools'],
    },
    {
      id: 'minimaxai/minimax-m3.1-flash',
      name: 'MiniMax M3.1 Flash',
      contextLength: 262_144,
      reasoning: true,
      modalities: ['text', 'image', 'video', 'tools'],
    },
  ],
  mistral: [
    { id: 'codestral-latest', name: 'Codestral Latest', contextLength: 256_000, reasoning: false, modalities: textTools },
    { id: 'mistral-large-latest', name: 'Mistral Large Latest', contextLength: 128_000, reasoning: false, modalities: textTools },
    { id: 'mistral-small-latest', name: 'Mistral Small Latest', contextLength: 128_000, reasoning: false, modalities: textTools },
  ],
  cohere: [
    { id: 'command-a-03-2025', name: 'Command A (03-2025)', contextLength: 256_000, reasoning: false, modalities: textTools },
    { id: 'command-r-plus-08-2024', name: 'Command R+ (08-2024)', contextLength: 128_000, reasoning: false, modalities: textTools },
    { id: 'command-r-08-2024', name: 'Command R (08-2024)', contextLength: 128_000, reasoning: false, modalities: textTools },
  ],
  together: [
    { id: 'meta-llama/Llama-3.3-70B-Instruct-Turbo', name: 'Llama 3.3 70B Instruct Turbo', contextLength: 131_072, reasoning: false, modalities: textTools },
    { id: 'deepseek-ai/DeepSeek-V3.1', name: 'DeepSeek V3.1', contextLength: 128_000, reasoning: false, modalities: textTools },
    { id: 'moonshotai/Kimi-K2.5', name: 'Kimi K2.5', contextLength: 262_144, reasoning: true, modalities: textTools },
  ],
  cerebras: [
    { id: 'llama-3.3-70b', name: 'Llama 3.3 70B', contextLength: 131_072, reasoning: false, modalities: textTools },
    { id: 'gpt-oss-120b', name: 'GPT OSS 120B', contextLength: 131_072, reasoning: true, modalities: textTools },
    { id: 'llama3.1-8b', name: 'Llama 3.1 8B', contextLength: 131_072, reasoning: false, modalities: textTools },
  ],
  sambanova: [
    { id: 'Meta-Llama-3.3-70B-Instruct', name: 'Meta Llama 3.3 70B Instruct', contextLength: 131_072, reasoning: false, modalities: textTools },
    { id: 'DeepSeek-V3.2', name: 'DeepSeek V3.2', contextLength: 128_000, reasoning: false, modalities: textTools },
    { id: 'gpt-oss-120b', name: 'GPT OSS 120B', contextLength: 131_072, reasoning: true, modalities: textTools },
  ],
  github: [
    { id: 'openai/gpt-4.1', name: 'GPT-4.1 (GitHub Models)', contextLength: 128_000, reasoning: false, modalities: textTools },
    { id: 'openai/gpt-4o', name: 'GPT-4o (GitHub Models)', contextLength: 128_000, reasoning: false, modalities: textTools },
    { id: 'meta/llama-3.3-70b-instruct', name: 'Llama 3.3 70B Instruct (GitHub Models)', contextLength: 131_072, reasoning: false, modalities: textTools },
  ],
  huggingface: [
    { id: 'meta-llama/Llama-3.1-8B-Instruct', name: 'Llama 3.1 8B Instruct', contextLength: 131_072, reasoning: false, modalities: textTools },
    { id: 'mistralai/Mistral-7B-Instruct-v0.3', name: 'Mistral 7B Instruct v0.3', contextLength: 32_768, reasoning: false, modalities: textTools },
    { id: 'Qwen/Qwen2.5-7B-Instruct', name: 'Qwen 2.5 7B Instruct', contextLength: 131_072, reasoning: false, modalities: textTools },
  ],
};

function apiTypeFor(type: ProviderType): ProviderApiType {
  return type === 'ollama' || type === 'openai' ? 'openai-compatible' : 'custom-rest';
}

function catalogEntry(
  id: string,
  name: string,
  type: ProviderType,
  baseUrl: string,
  priority: number,
  options: {
    readonly local?: boolean;
    readonly chatPath?: string;
    readonly modelsPath?: string;
  } = {},
): CatalogProviderDescriptor {
  return {
    id,
    name,
    type,
    apiType: apiTypeFor(type),
    baseUrl,
    priority,
    chatPath: options.chatPath ?? '/chat/completions',
    modelsPath: options.modelsPath ?? '/models',
    models: MODEL_CATALOG[id] ?? [],
    local: options.local ?? /localhost|127\.0\.0\.1/.test(baseUrl),
  };
}

/**
 * Known providers, in the order the composer should prefer them.
 *
 * `enabled` is deliberately absent. A descriptor says "this integration
 * exists", never "this integration is ready".
 */
export const PROVIDER_CATALOG: readonly CatalogProviderDescriptor[] = [
  catalogEntry('anthropic', 'Anthropic', 'anthropic', 'https://api.anthropic.com', 10),
  catalogEntry('openai', 'OpenAI', 'openai', 'https://api.openai.com/v1', 11),
  catalogEntry('deepseek', 'DeepSeek', 'deepseek', 'https://api.deepseek.com/v1', 12),
  catalogEntry('google', 'Google AI', 'google', 'https://generativelanguage.googleapis.com', 14),
  catalogEntry('gemini', 'Gemini (Google)', 'google', 'https://generativelanguage.googleapis.com', 15),
  catalogEntry('claude', 'Claude (Anthropic)', 'anthropic', 'https://api.anthropic.com', 16),
  catalogEntry('groq', 'Groq', 'groq', 'https://api.groq.com/openai/v1', 18),
  catalogEntry('mistral', 'Mistral', 'mistral', 'https://api.mistral.ai/v1', 20),
  catalogEntry('xai', 'xAI (Grok)', 'xai', 'https://api.x.ai/v1', 22),
  catalogEntry('perplexity', 'Perplexity AI', 'perplexity', 'https://api.perplexity.ai', 24),
  catalogEntry('qwen', 'Alibaba Qwen', 'qwen', 'https://dashscope.aliyuncs.com/compatible-mode/v1', 26),
  catalogEntry('moonshot', 'Moonshot / Kimi', 'moonshot', 'https://api.moonshot.cn/v1', 28),
  catalogEntry('zai', 'Z.AI / GLM (Zhipu)', 'zai', 'https://api.z.ai/api/coding/paas/v4', 30),
  catalogEntry('nvidia', 'NVIDIA', 'openai', 'https://integrate.api.nvidia.com/v1', 32),
  catalogEntry('ollama', 'Ollama (local)', 'ollama', 'http://localhost:11434', 35, {
    local: true,
  }),
  catalogEntry('vllm', 'vLLM', 'vllm', 'http://localhost:8000/v1', 36, { local: true }),
  catalogEntry('lmstudio', 'LM Studio', 'lmstudio', 'http://localhost:1234/v1', 37, {
    local: true,
  }),
  catalogEntry('openrouter', 'OpenRouter', 'openrouter', 'https://openrouter.ai/api/v1', 40),
  catalogEntry('together', 'Together AI', 'together', 'https://api.together.xyz/v1', 42),
  catalogEntry('cerebras', 'Cerebras', 'cerebras', 'https://api.cerebras.ai/v1', 44),
  catalogEntry('sambanova', 'SambaNova', 'sambanova', 'https://api.sambanova.ai/v1', 46),
  catalogEntry('github', 'GitHub Models', 'github', 'https://models.inference.ai.azure.com', 48),
  catalogEntry('cohere', 'Cohere', 'cohere', 'https://api.cohere.ai', 50),
  catalogEntry('huggingface', 'HuggingFace', 'huggingface', 'https://api-inference.huggingface.co', 52),
  catalogEntry('deepinfra', 'DeepInfra', 'deepinfra', 'https://api.deepinfra.com/v1/openai', 54),
  catalogEntry('fireworks', 'Fireworks AI', 'fireworks', 'https://api.fireworks.ai/inference/v1', 56),
  catalogEntry('fal', 'Fal.ai', 'fal', 'https://queue.fal.run', 60),
  catalogEntry('runway', 'Runway', 'runway', 'https://api.runwayml.com/v1', 62),
  catalogEntry('elevenlabs', 'ElevenLabs', 'elevenlabs', 'https://api.elevenlabs.io/v1', 64),
  catalogEntry('chutes', 'Chutes', 'chutes', 'https://chutes.ai/v1', 66),
];

const CATALOG_BY_ID = new Map(PROVIDER_CATALOG.map((entry) => [entry.id, entry]));

export function findCatalogProvider(id: string): CatalogProviderDescriptor | undefined {
  return CATALOG_BY_ID.get(id);
}
