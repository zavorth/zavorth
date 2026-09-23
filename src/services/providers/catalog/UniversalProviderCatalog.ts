/**
 * Provider catalog entry — describes a single AI provider or service.
 *
 * Categories:
 * - `cloud`: Major cloud AI providers (OpenAI, Anthropic, Azure, etc.)
 * - `silicon`: Specialized AI chip/cloud providers (Cerebras, Groq, etc.)
 * - `asian_global`: Asian-origin AI providers (DeepSeek, Qwen, etc.)
 * - `search_rag`: Embedding/reranking/search providers (Voyage, Jina, etc.)
 * - `local`: Local inference engines (Ollama, LM Studio, etc.)
 * - `aggregator`: Multi-provider routers (OpenRouter, Portkey, etc.)
 *
 * Note: Some entries like Render, Fly.io, Railway are hosting platforms that
 * support AI workloads. They are categorized as `cloud` for convenience but
 * are not AI-native providers.
 */
import { config } from '../../../config/index.js';
import { DynamicModelCatalogService } from './DynamicModelCatalogService.js';
import { createClaudeAgentSdkRuntimeFromEnv } from '../../../adapters/claude/ClaudeAgentSdkRuntimeAdapter.js';
import type { ProviderProtocol } from '../../../contracts/runtime/model/index.js';

export interface ProviderCatalogEntry {
  id: string;
  name: string;
  category: 'cloud' | 'silicon' | 'asian_global' | 'search_rag' | 'local' | 'aggregator';
  envKey: string;
  envKeys?: string[];
  defaultModel?: string;
  protocol: ProviderProtocol;
  runtimeSupported: boolean;
  baseUrl?: string | null;
  openaiCompatible?: boolean;
  authType?: string;
}

export const UNIVERSAL_PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  { id: 'openai', name: 'OpenAI', category: 'cloud', envKey: 'OPENAI_API_KEY', defaultModel: 'gpt-4o', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.openai.com/v1' },
  { id: 'anthropic', name: 'Anthropic', category: 'cloud', envKey: 'ANTHROPIC_API_KEY', defaultModel: 'claude-3-5-sonnet-latest', protocol: 'claude_native', runtimeSupported: true, baseUrl: 'https://api.anthropic.com/v1' },
  { id: 'anthropic-direct', name: 'Anthropic Direct', category: 'cloud', envKey: 'ANTHROPIC_API_KEY', defaultModel: 'claude-sonnet-4-6', protocol: 'claude_native', runtimeSupported: true },
  { id: 'anthropic-vertex', name: 'Anthropic Vertex', category: 'cloud', envKey: 'ANTHROPIC_VERTEX_PROJECT_ID', envKeys: ['ANTHROPIC_VERTEX_PROJECT_ID', 'GOOGLE_CLOUD_PROJECT'], defaultModel: 'claude-sonnet-4-6', protocol: 'claude_native', runtimeSupported: true, authType: 'vertex' },
  { id: 'bedrock-claude', name: 'Bedrock Claude', category: 'cloud', envKey: 'AWS_REGION', envKeys: ['AWS_REGION', 'AWS_DEFAULT_REGION', 'AWS_ACCESS_KEY_ID'], defaultModel: 'anthropic.claude-3-5-sonnet-latest-20250929-v1:0', protocol: 'claude_native', runtimeSupported: true, authType: 'aws_sdk' },
  { id: 'gemini', name: 'Gemini', category: 'cloud', envKey: 'GEMINI_API_KEY', defaultModel: 'gemini-2.5-flash', protocol: 'gemini_native', runtimeSupported: true, baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
  { id: 'google-genai', name: 'Google GenAI', category: 'cloud', envKey: 'GOOGLE_GENAI_API_KEY', envKeys: ['GOOGLE_GENAI_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_CLOUD_PROJECT'], defaultModel: 'gemini-2.5-flash', protocol: 'gemini_native', runtimeSupported: true },
  { id: 'perplexity', name: 'Perplexity', category: 'cloud', envKey: 'PERPLEXITY_API_KEY', defaultModel: 'sonar-pro', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.perplexity.ai' },
  { id: 'together', name: 'Together AI', category: 'cloud', envKey: 'TOGETHER_API_KEY', defaultModel: 'meta-llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.together.xyz/v1', openaiCompatible: true },
  { id: 'fireworks', name: 'Fireworks AI', category: 'cloud', envKey: 'FIREWORKS_API_KEY', defaultModel: 'accounts/fireworks/models/llama-v3p1-70b', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.fireworks.ai/inference/v1' },
  { id: 'deepseek', name: 'DeepSeek', category: 'asian_global', envKey: 'DEEPSEEK_API_KEY', defaultModel: 'deepseek-chat', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.deepseek.com/v1' },
  { id: 'mistral', name: 'Mistral AI', category: 'cloud', envKey: 'MISTRAL_API_KEY', defaultModel: 'mistral-large-latest', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.mistral.ai/v1', openaiCompatible: true },
  { id: 'cohere', name: 'Cohere', category: 'cloud', envKey: 'COHERE_API_KEY', defaultModel: 'command-r-plus', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.cohere.ai/v1' },
  { id: 'xai', name: 'xAI', category: 'cloud', envKey: 'XAI_API_KEY', defaultModel: 'grok-2-latest', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.x.ai/v1', openaiCompatible: true },
  { id: 'openrouter', name: 'OpenRouter', category: 'aggregator', envKey: 'OPENROUTER_API_KEY', defaultModel: 'auto', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://openrouter.ai/api/v1' },
  { id: 'opencode', name: 'OpenCode', category: 'cloud', envKey: 'OPENCODE_API_KEY', defaultModel: 'opencode-default', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'portkey', name: 'Portkey', category: 'aggregator', envKey: 'PORTKEY_API_KEY', defaultModel: 'gpt-4o', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.portkey.ai/v1' },
  { id: 'liteLLM', name: 'liteLLM', category: 'aggregator', envKey: 'LITELLM_API_KEY', defaultModel: 'gpt-4o', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'http://localhost:4000/v1' },
  { id: 'cerebras', name: 'Cerebras', category: 'silicon', envKey: 'CEREBRAS_API_KEY', defaultModel: 'llama-3.1-8b', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.cerebras.ai/v1', openaiCompatible: true },
  { id: 'sambanova', name: 'SambaNova', category: 'silicon', envKey: 'SAMBANOVA_API_KEY', defaultModel: 'meta-llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.sambanova.ai/v1' },
  { id: 'kimi', name: 'Kimi', category: 'asian_global', envKey: 'KIMI_API_KEY', defaultModel: 'kimi-k2', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.moonshot.cn/v1' },
  { id: 'zhipu', name: 'Zhipu AI', category: 'asian_global', envKey: 'ZHIPU_API_KEY', defaultModel: 'glm-4-plus', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'baichuan', name: 'Baichuan', category: 'asian_global', envKey: 'BAICHUAN_API_KEY', defaultModel: 'baichuan-4', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.baichuan-ai.com/v1' },
  { id: 'minimax', name: 'MiniMax', category: 'asian_global', envKey: 'MINIMAX_API_KEY', defaultModel: 'MiniMax-Text-01', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.minimax.chat/v1' },
  { id: 'qwen', name: 'Qwen', category: 'asian_global', envKey: 'QWEN_API_KEY', envKeys: ['PUTER_AUTH_TOKEN', 'DASHSCOPE_API_KEY', 'QWEN_API_KEY'], defaultModel: 'qwen-max', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'puter', name: 'Puter.js', category: 'asian_global', envKey: 'PUTER_AUTH_TOKEN', defaultModel: 'qwen-max', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'ollama', name: 'Ollama', category: 'local', envKey: 'OLLAMA_API_KEY', defaultModel: 'llama3.2', protocol: 'ollama_native', runtimeSupported: true, baseUrl: 'http://localhost:11434/v1' },
  { id: 'lmstudio', name: 'LM Studio', category: 'local', envKey: 'LMSTUDIO_API_KEY', defaultModel: 'local-model', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'http://localhost:1234/v1' },
  { id: 'vllm', name: 'vLLM', category: 'local', envKey: 'VLLM_API_KEY', defaultModel: 'local-model', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'jan', name: 'Jan', category: 'local', envKey: 'JAN_API_KEY', defaultModel: 'llama3.2', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'http://localhost:1337/v1' },
  { id: 'gpt4all', name: 'GPT4All', category: 'local', envKey: 'GPT4ALL_API_KEY', defaultModel: 'gpt4all-j', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'http://localhost:4891/v1' },
  { id: 'llama.cpp', name: 'llama.cpp', category: 'local', envKey: 'LLAMACPP_API_KEY', defaultModel: 'llama-3.2-1b', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'http://localhost:8080/v1' },
  { id: 'voyage', name: 'Voyage AI', category: 'search_rag', envKey: 'VOYAGE_API_KEY', defaultModel: 'voyage-3', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'jina', name: 'Jina AI', category: 'search_rag', envKey: 'JINA_API_KEY', defaultModel: 'jina-embeddings-v3', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'cohere_embedding', name: 'Cohere Embedding', category: 'search_rag', envKey: 'COHERE_API_KEY', defaultModel: 'embed-english-v3.0', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'google_embedding', name: 'Google Embedding', category: 'search_rag', envKey: 'GOOGLE_API_KEY', defaultModel: 'text-embedding-004', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'mixedbread', name: 'Mixedbread AI', category: 'search_rag', envKey: 'MIXEDBREAD_API_KEY', defaultModel: 'mxbai-embed-large', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'bge', name: 'BGE', category: 'search_rag', envKey: 'BGE_API_KEY', defaultModel: 'bge-m3', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'e5', name: 'E5', category: 'search_rag', envKey: 'E5_API_KEY', defaultModel: 'e5-large', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'instructor', name: 'Instructor', category: 'search_rag', envKey: 'INSTRUCTOR_API_KEY', defaultModel: 'instructor-xl', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'jina_reranker', name: 'Jina Reranker', category: 'search_rag', envKey: 'JINA_API_KEY', defaultModel: 'jina-reranker-v2', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'cohere_rerank', name: 'Cohere Rerank', category: 'search_rag', envKey: 'COHERE_API_KEY', defaultModel: 'rerank-english-v3.0', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'cross_encoder', name: 'Cross Encoder', category: 'search_rag', envKey: 'CROSS_ENCODER_API_KEY', defaultModel: 'cross-encoder-ms-marco', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'ai21', name: 'AI21 Labs', category: 'cloud', envKey: 'AI21_API_KEY', defaultModel: 'jamba-1.5-large', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'aleph_alpha', name: 'Aleph Alpha', category: 'cloud', envKey: 'ALEPH_ALPHA_API_KEY', defaultModel: 'luminous-supreme', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'nvidia', name: 'NVIDIA', category: 'cloud', envKey: 'NVIDIA_API_KEY', defaultModel: 'meta/llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://integrate.api.nvidia.com/v1', openaiCompatible: true },
  { id: 'databricks', name: 'Databricks', category: 'cloud', envKey: 'DATABRICKS_API_KEY', defaultModel: 'databricks-meta-llama-3-70b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'replicate', name: 'Replicate', category: 'cloud', envKey: 'REPLICATE_API_KEY', defaultModel: 'meta/meta-llama-3-70b-instruct', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'huggingface', name: 'Hugging Face', category: 'cloud', envKey: 'HUGGINGFACE_API_KEY', defaultModel: 'meta-llama/Meta-Llama-3-70B-Instruct', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'scaleway', name: 'Scaleway', category: 'cloud', envKey: 'SCALEWAY_API_KEY', defaultModel: 'llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'ovhcloud', name: 'OVHcloud', category: 'cloud', envKey: 'OVHCLOUD_API_KEY', defaultModel: 'llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'azure', name: 'Azure OpenAI', category: 'cloud', envKey: 'AZURE_API_KEY', defaultModel: 'gpt-4o', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'vertex', name: 'Google Vertex AI', category: 'cloud', envKey: 'GOOGLE_API_KEY', defaultModel: 'gemini-2.5-flash', protocol: 'gemini_native', runtimeSupported: true },
  { id: 'aws', name: 'AWS', category: 'cloud', envKey: 'AWS_API_KEY', defaultModel: 'amazon.titan-text-express-v1', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'ibm', name: 'IBM', category: 'cloud', envKey: 'IBM_API_KEY', defaultModel: 'ibm/granite-3-8b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'oracle', name: 'Oracle', category: 'cloud', envKey: 'ORACLE_API_KEY', defaultModel: 'llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'cloudflare', name: 'Cloudflare', category: 'cloud', envKey: 'CLOUDFLARE_API_KEY', defaultModel: '@cf/meta/llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'vercel', name: 'Vercel', category: 'cloud', envKey: 'VERCEL_API_KEY', defaultModel: 'gpt-4o', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'render', name: 'Render', category: 'cloud', envKey: 'RENDER_API_KEY', defaultModel: 'llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'fly', name: 'Fly.io', category: 'cloud', envKey: 'FLY_API_KEY', defaultModel: 'llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'railway', name: 'Railway', category: 'cloud', envKey: 'RAILWAY_API_KEY', defaultModel: 'llama-3.1-70b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'palm', name: 'Google PaLM', category: 'cloud', envKey: 'PALM_API_KEY', defaultModel: 'text-bison-002', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'titan', name: 'Amazon Titan', category: 'cloud', envKey: 'TITAN_API_KEY', defaultModel: 'amazon.titan-text-express-v1', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'sagemaker', name: 'AWS SageMaker', category: 'cloud', envKey: 'SAGEMAKER_API_KEY', defaultModel: 'meta-llama-3-8b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'watsonx', name: 'IBM watsonx', category: 'cloud', envKey: 'WATSONX_API_KEY', defaultModel: 'ibm/granite-3-8b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'phi', name: 'Microsoft Phi', category: 'cloud', envKey: 'PHI_API_KEY', defaultModel: 'phi-3-medium', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'gemma', name: 'Google Gemma', category: 'cloud', envKey: 'GEMMA_API_KEY', defaultModel: 'gemma-2-27b', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'command', name: 'Cohere Command', category: 'cloud', envKey: 'COMMAND_API_KEY', defaultModel: 'command-r-plus', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'groq', name: 'Groq', category: 'silicon', envKey: 'GROQ_API_KEY', defaultModel: 'llama-3.3-70b-versatile', protocol: 'openai_compatible', runtimeSupported: true, baseUrl: 'https://api.groq.com/openai/v1', openaiCompatible: true },
  { id: 'aigateway', name: 'AIGateway', category: 'local', envKey: 'AIGATEWAY_API_KEY', defaultModel: 'gpt-4o', protocol: 'openai_compatible', runtimeSupported: true },
  { id: 'embedding3', name: 'OpenAI Embedding 3', category: 'search_rag', envKey: 'OPENAI_API_KEY', defaultModel: 'text-embedding-3-large', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'tts', name: 'OpenAI TTS', category: 'cloud', envKey: 'OPENAI_API_KEY', defaultModel: 'tts-1', protocol: 'openai_compatible', runtimeSupported: false },
  { id: 'whisper', name: 'Whisper', category: 'cloud', envKey: 'OPENAI_API_KEY', defaultModel: 'whisper-1', protocol: 'openai_compatible', runtimeSupported: false },
];

/** Resolve a provider identifier (id or name) to its canonical catalog entry. */
export function findCatalogProvider(identifier: string): ProviderCatalogEntry | null {
  const id = String(identifier ?? '').trim().toLowerCase();
  if (!id) {
    return null;
  }
  return UNIVERSAL_PROVIDER_CATALOG.find(
    (entry) => entry.id.toLowerCase() === id || entry.name.toLowerCase() === id,
  ) ?? null;
}

/**
 * Data-driven check if a provider is configured and available in runtime.
 */
export function isProviderConfigured(providerIdentifier: string): boolean {
  const normalized = String(providerIdentifier || '').trim().toLowerCase();
  if (!normalized) return false;

  if (normalized === 'aigateway') {
    return Boolean(config.AIGatewayModel || process.env.AIGATEWAY_API_KEY || process.env.AI_GATEWAY_API_KEY);
  }
  if (normalized === 'claude-agent-sdk' || normalized === 'claude_agent_sdk') {
    return createClaudeAgentSdkRuntimeFromEnv().isAvailable();
  }
  if (normalized === 'gemini-interactions') {
    return Boolean(
      (config.geminiInteractionsEnabled || process.env.ZAVORTH_GEMINI_INTERACTIONS_ENABLED === 'true')
      && (config.geminiInteractionsApiKey || config.geminiApiKey || process.env.GEMINI_API_KEY)
    );
  }

  const entry = findCatalogProvider(normalized);
  if (entry?.category === 'local' || normalized === 'lmstudio' || normalized === 'vllm' || normalized === 'ollama') {
    return true;
  }

  if (normalized === 'gemini' && (config.geminiApiKey || (config.geminiApiKeys && config.geminiApiKeys.length > 0))) return true;
  if (normalized === 'openai' && (config.openaiApiKey || (config.openaiApiKeys && config.openaiApiKeys.length > 0))) return true;
  if (normalized === 'deepseek' && Boolean(config.deepseekApiKey)) return true;
  if (normalized === 'minimax' && Boolean(config.minimaxApiKey)) return true;
  if (normalized === 'openrouter' && Boolean(config.openRouterApiKey)) return true;
  if (normalized === 'groq' && Boolean(config.groqApiKey || process.env.GROQ_API_KEY)) return true;
  if ((normalized === 'qwen' || normalized === 'puter') && Boolean(config.puterAuthToken)) return true;
  if (normalized === 'opencode' && Boolean(config.openCodeApiKey)) return true;

  const candidateKeys = [
    ...(entry?.envKeys || []),
    ...(entry?.envKey ? [entry.envKey] : []),
    ...(DynamicModelCatalogService.getProvider(normalized)?.env || []),
    `${normalized.replace(/[^a-z0-9]+/g, '_').toUpperCase()}_API_KEY`,
  ];

  for (const key of candidateKeys) {
    if (key && process.env[key]) {
      return true;
    }
  }

  return false;
}

/**
 * Data-driven resolution of the default model for any given provider.
 */
export function resolveProviderDefaultModel(providerIdentifier: string): string {
  const normalized = String(providerIdentifier || '').trim().toLowerCase();
  if (!normalized) return '';

  if (normalized === 'aigateway' && config.AIGatewayModel) return config.AIGatewayModel;
  if (normalized === 'gemini' && config.geminiModel) return config.geminiModel;
  if (normalized === 'gemini-interactions') return config.geminiInteractionsModel || process.env.GEMINI_INTERACTIONS_MODEL || config.geminiModel;
  if (normalized === 'deepseek' && config.deepseekModel) return config.deepseekModel;
  if (normalized === 'openai' && config.openaiModel) return config.openaiModel;
  if (normalized === 'minimax' && config.minimaxModel) return config.minimaxModel;
  if (normalized === 'openrouter' && config.openRouterModel) return config.openRouterModel;
  if (normalized === 'opencode' && config.openCodeModel) return config.openCodeModel;
  if ((normalized === 'qwen' || normalized === 'puter') && config.qwenModel) return config.qwenModel;

  const envModelKey = `${normalized.replace(/[^a-z0-9]+/g, '_').toUpperCase()}_MODEL`;
  if (process.env[envModelKey]) {
    return process.env[envModelKey]!;
  }

  const entry = findCatalogProvider(normalized);
  if (entry?.defaultModel) {
    return entry.defaultModel;
  }

  const dynamicProvider = DynamicModelCatalogService.getProvider(normalized);
  if (dynamicProvider && dynamicProvider.models) {
    const firstModel = Object.keys(dynamicProvider.models)[0];
    if (firstModel) return firstModel;
  }

  return '';
}
