export interface ProviderRegistryEntry {
  id: string;
  name: string;
  enabled: boolean;
  type: string;
  baseUrl?: string;
  alias?: string;
  authType?: string;
  format?: string;
  models?: Array<{ id: string; name?: string }>;
  testKeyBaseUrl?: string;
  defaultContextLength?: number;
  headers?: Record<string, string>;
  authHeader?: string;
  urlSuffix?: string;
  modelsUrl?: string;
}

export const REGISTRY: Record<string, ProviderRegistryEntry> = {
  openai: { id: "openai", name: "OpenAI", enabled: true, type: "openai", baseUrl: "https://api.openai.com/v1" },
  anthropic: { id: "anthropic", name: "Anthropic", enabled: true, type: "anthropic", baseUrl: "https://api.anthropic.com" },
  claude: { id: "claude", name: "Claude (Anthropic)", enabled: true, type: "anthropic", baseUrl: "https://api.anthropic.com" },
  google: { id: "google", name: "Google AI", enabled: true, type: "google", baseUrl: "https://generativelanguage.googleapis.com" },
  gemini: { id: "gemini", name: "Gemini (Google)", enabled: true, type: "google", baseUrl: "https://generativelanguage.googleapis.com" },
  groq: { id: "groq", name: "Groq", enabled: true, type: "openai", baseUrl: "https://api.groq.com/openai/v1" },
  openrouter: { id: "openrouter", name: "OpenRouter", enabled: true, type: "openai", baseUrl: "https://openrouter.ai/api/v1" },
  ollama: { id: "ollama", name: "Ollama (local)", enabled: true, type: "ollama", baseUrl: "http://localhost:11434" },
  mistral: { id: "mistral", name: "Mistral", enabled: true, type: "openai", baseUrl: "https://api.mistral.ai/v1" },
  deepseek: { id: "deepseek", name: "DeepSeek", enabled: true, type: "openai", baseUrl: "https://api.deepseek.com/v1" },
  cohere: { id: "cohere", name: "Cohere", enabled: true, type: "cohere", baseUrl: "https://api.cohere.ai" },
  together: { id: "together", name: "Together AI", enabled: true, type: "openai", baseUrl: "https://api.together.xyz/v1" },
  cerebras: { id: "cerebras", name: "Cerebras", enabled: true, type: "openai", baseUrl: "https://api.cerebras.ai/v1" },
  sambanova: { id: "sambanova", name: "SambaNova", enabled: true, type: "openai", baseUrl: "https://api.sambanova.ai/v1" },
  huggingface: { id: "huggingface", name: "HuggingFace", enabled: true, type: "huggingface", baseUrl: "https://api-inference.huggingface.co" },
  github: { id: "github", name: "GitHub Models", enabled: true, type: "openai", baseUrl: "https://models.inference.ai.azure.com" },
  xai: { id: "xai", name: "xAI (Grok)", enabled: true, type: "openai", baseUrl: "https://api.x.ai/v1" },
  perplexity: { id: "perplexity", name: "Perplexity AI", enabled: true, type: "openai", baseUrl: "https://api.perplexity.ai" },
  qwen: { id: "qwen", name: "Alibaba Qwen", enabled: true, type: "openai", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  moonshot: { id: "moonshot", name: "Moonshot / Kimi", enabled: true, type: "openai", baseUrl: "https://api.moonshot.cn/v1" },
  zai: { id: "zai", name: "Z.AI / GLM (Zhipu)", enabled: true, type: "openai", baseUrl: "https://api.z.ai/api/coding/paas/v4" },
  deepinfra: { id: "deepinfra", name: "DeepInfra", enabled: true, type: "openai", baseUrl: "https://api.deepinfra.com/v1/openai" },
  fireworks: { id: "fireworks", name: "Fireworks AI", enabled: true, type: "openai", baseUrl: "https://api.fireworks.ai/inference/v1" },
  fal: { id: "fal", name: "Fal.ai", enabled: true, type: "openai", baseUrl: "https://queue.fal.run" },
  runway: { id: "runway", name: "Runway", enabled: true, type: "openai", baseUrl: "https://api.runwayml.com/v1" },
  elevenlabs: { id: "elevenlabs", name: "ElevenLabs", enabled: true, type: "openai", baseUrl: "https://api.elevenlabs.io/v1" },
  chutes: { id: "chutes", name: "Chutes", enabled: true, type: "openai", baseUrl: "https://chutes.ai/v1" },
  nvidia: { id: "nvidia", name: "NVIDIA", enabled: true, type: "openai", baseUrl: "https://integrate.api.nvidia.com/v1" },
};

export function getPassthroughProviders(): Set<string> {
  return new Set(
    Object.values(REGISTRY)
      .filter((entry) => entry.enabled && entry.type === "ollama")
      .map((entry) => entry.id)
  );
}

export function isLocalProvider(providerId: string | undefined): boolean {
  const entry = providerId ? REGISTRY[providerId] : undefined;
  return Boolean(entry?.baseUrl?.includes("localhost") || entry?.baseUrl?.includes("127.0.0.1"));
}

export function getRegistryEntry(
  providerId: string
): ProviderRegistryEntry | undefined {
  return REGISTRY[providerId];
}
