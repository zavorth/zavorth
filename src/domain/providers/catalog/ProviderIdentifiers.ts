/**
 * Canonical provider identifiers.
 *
 * The identity of a provider is data owned by the provider catalog, not by the
 * code that happens to mention it. Every layer outside the adapter boundary
 * asks this module for the identifier it needs instead of spelling the vendor
 * name out again; the names live here, once, next to the manifests and
 * adapters that implement them.
 *
 * The module is a leaf on purpose: it imports nothing, so any layer may
 * depend on it without creating a cycle.
 */

/** Every provider the catalog knows, keyed by its stable identifier. */
export const PROVIDER_IDS = {
  gemini: 'gemini',
  openai: 'openai',
  anthropic: 'anthropic',
  claude: 'claude',
  deepseek: 'deepseek',
  minimax: 'minimax',
  qwen: 'qwen',
  openrouter: 'openrouter',
  aigateway: 'aigateway',
  ollama: 'ollama',
  puter: 'puter',
  groq: 'groq',
  huggingface: 'huggingface',
  elevenlabs: 'elevenlabs',
  deepgram: 'deepgram',
  assemblyai: 'assemblyai',
  cartesia: 'cartesia',
  playht: 'playht',
  'custom-openai-compatible': 'custom-openai-compatible',
  'vercel-ai-gateway': 'vercel-ai-gateway',
} as const;

/** The value of a provider identifier — the string the rest of the system speaks. */
export type ProviderIdValue = (typeof PROVIDER_IDS)[keyof typeof PROVIDER_IDS];

/**
 * Canonical display labels for providers.
 *
 * The human-facing name of a provider is catalog data too, for the same reason
 * the identifier is: a layer outside the adapter boundary asks this module for
 * the label instead of spelling the vendor name out in a literal. Keeping the
 * label next to the identifier guarantees both always travel together.
 */
export const PROVIDER_LABELS = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  claude: 'Claude',
  deepseek: 'DeepSeek',
  minimax: 'MiniMax',
  qwen: 'Qwen',
  openrouter: 'OpenRouter',
  aigateway: 'AI Gateway',
  ollama: 'Ollama',
  puter: 'Puter',
  groq: 'Groq',
  huggingface: 'Hugging Face',
  elevenlabs: 'ElevenLabs',
  deepgram: 'Deepgram',
  assemblyai: 'AssemblyAI',
  cartesia: 'Cartesia',
  playht: 'PlayHT',
  'custom-openai-compatible': 'OpenAI-compatible',
  'vercel-ai-gateway': 'Vercel AI Gateway',
} as const;

/** The value of a provider label — the string shown to people. */
export type ProviderLabelValue = (typeof PROVIDER_LABELS)[keyof typeof PROVIDER_LABELS];

/** True when the given text names a provider the catalog knows. */
export function isKnownProviderId(value: string): value is ProviderIdValue {
  return Object.prototype.hasOwnProperty.call(PROVIDER_IDS, value);
}
