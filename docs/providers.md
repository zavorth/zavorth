# Zavorth — AI Providers (Reference)

> **Living Documentation**: Automatically generated from `UniversalProviderCatalog.ts`. Do not edit manually — edit the catalog in code and run `npm run docs:generate`.

Zavorth is **provider-agnostic**: you choose which AI provider to use, and can switch at any time without reinstalling or reconfiguring the rest of the system.

## How to configure a provider

### Interactive assistant (recommended)

```bash
zavorth setup
```

The assistant detects available providers, asks for the API key, validates it on the spot, and saves it to `.env` + `zavorth.yml`.

### Directly via environment variable

```bash
export OPENAI_API_KEY=sk-...
zavorth setup --provider openai --quick
```

### Via `zavorth.yml` file

```yaml
providers:
  settings:
    openai:
      apiKey: '${OPENAI_API_KEY}'
      baseUrl: 'https://api.openai.com/v1'
```

> Never commit files with real keys. Use `.env` (not versioned) or `secretRef` references to the locally encrypted vault.

## Supported providers table

The table below is generated automatically from the source code (`src/domain/providers/catalog/UniversalProviderCatalog.ts`) via `npm run docs:generate`.

### Global Cloud AI Providers

| Provider | Identifier | Environment variable | Base URL | Runtime |
| :--- | :--- | :--- | :--- | :---: |
| AI21 Labs | `ai21` | `AI21_API_KEY` | — | ✅ |
| Aleph Alpha | `aleph_alpha` | `ALEPH_ALPHA_API_KEY` | — | ✅ |
| Amazon Titan | `titan` | `TITAN_API_KEY` | — | ✅ |
| Anthropic | `anthropic` | `ANTHROPIC_API_KEY` | https://api.anthropic.com/v1 | ✅ |
| Anthropic Direct | `anthropic-direct` | `ANTHROPIC_API_KEY` | — | ✅ |
| Anthropic Vertex | `anthropic-vertex` | `ANTHROPIC_VERTEX_PROJECT_ID` | — | ✅ |
| AWS | `aws` | `AWS_API_KEY` | — | ✅ |
| AWS SageMaker | `sagemaker` | `SAGEMAKER_API_KEY` | — | ✅ |
| Azure OpenAI | `azure` | `AZURE_API_KEY` | — | ✅ |
| Bedrock Claude | `bedrock-claude` | `AWS_REGION` | — | ✅ |
| Cloudflare | `cloudflare` | `CLOUDFLARE_API_KEY` | — | ✅ |
| Cohere | `cohere` | `COHERE_API_KEY` | https://api.cohere.ai/compatibility/v1 | ✅ |
| Cohere Command | `command` | `COMMAND_API_KEY` | — | ✅ |
| Databricks | `databricks` | `DATABRICKS_API_KEY` | — | ✅ |
| Falcon | `falcon` | `FALCON_API_KEY` | https://router.huggingface.co/v1 | ✅ |
| Fireworks AI | `fireworks` | `FIREWORKS_API_KEY` | https://api.fireworks.ai/inference/v1 | ✅ |
| Fly.io | `fly` | `FLY_API_KEY` | — | ✅ |
| Gemini | `gemini` | `GEMINI_API_KEY` | https://generativelanguage.googleapis.com/v1beta | ✅ |
| Google Gemma | `gemma` | `GEMMA_API_KEY` | — | ✅ |
| Google GenAI | `google-genai` | `GOOGLE_GENAI_API_KEY` | — | ✅ |
| Google PaLM | `palm` | `PALM_API_KEY` | — | ✅ |
| Google Vertex AI | `vertex` | `GOOGLE_API_KEY` | — | ✅ |
| Hugging Face | `huggingface` | `HUGGINGFACE_API_KEY` | — | ✅ |
| IBM | `ibm` | `IBM_API_KEY` | — | ✅ |
| IBM watsonx | `watsonx` | `WATSONX_API_KEY` | — | ✅ |
| Jais | `jais` | `JAIS_API_KEY` | https://router.huggingface.co/v1 | ✅ |
| Microsoft Phi | `phi` | `PHI_API_KEY` | — | ✅ |
| Mistral AI | `mistral` | `MISTRAL_API_KEY` | https://api.mistral.ai/v1 | ✅ |
| NVIDIA | `nvidia` | `NVIDIA_API_KEY` | https://integrate.api.nvidia.com/v1 | ✅ |
| OpenAI | `openai` | `OPENAI_API_KEY` | https://api.openai.com/v1 | ✅ |
| OpenAI TTS | `tts` | `OPENAI_API_KEY` | — | ❌ |
| OpenCode | `opencode` | `OPENCODE_API_KEY` | — | ✅ |
| Oracle | `oracle` | `ORACLE_API_KEY` | — | ✅ |
| OVHcloud | `ovhcloud` | `OVHCLOUD_API_KEY` | — | ✅ |
| Perplexity | `perplexity` | `PERPLEXITY_API_KEY` | https://api.perplexity.ai | ✅ |
| Railway | `railway` | `RAILWAY_API_KEY` | — | ✅ |
| Render | `render` | `RENDER_API_KEY` | — | ✅ |
| Replicate | `replicate` | `REPLICATE_API_KEY` | — | ✅ |
| Scaleway | `scaleway` | `SCALEWAY_API_KEY` | — | ✅ |
| Together AI | `together` | `TOGETHER_API_KEY` | https://api.together.xyz/v1 | ✅ |
| Vercel | `vercel` | `VERCEL_API_KEY` | — | ✅ |
| Whisper | `whisper` | `OPENAI_API_KEY` | — | ❌ |
| xAI | `xai` | `XAI_API_KEY` | https://api.x.ai/v1 | ✅ |

### Asian Global AI Providers

| Provider | Identifier | Environment variable | Base URL | Runtime |
| :--- | :--- | :--- | :--- | :---: |
| Baichuan | `baichuan` | `BAICHUAN_API_KEY` | https://api.baichuan-ai.com/v1 | ✅ |
| DeepSeek | `deepseek` | `DEEPSEEK_API_KEY` | https://api.deepseek.com/v1 | ✅ |
| Kimi | `kimi` | `KIMI_API_KEY` | https://api.moonshot.cn/v1 | ✅ |
| MiniMax | `minimax` | `MINIMAX_API_KEY` | https://api.minimax.chat/v1 | ✅ |
| Puter.js | `puter` | `PUTER_AUTH_TOKEN` | — | ✅ |
| Qwen | `qwen` | `QWEN_API_KEY` | https://dashscope.aliyuncs.com/compatible-mode/v1 | ✅ |
| Zhipu AI | `zhipu` | `ZHIPU_API_KEY` | https://open.bigmodel.cn/api/paas/v4 | ✅ |

### Multi-Model Aggregators & Gateways

| Provider | Identifier | Environment variable | Base URL | Runtime |
| :--- | :--- | :--- | :--- | :---: |
| GitHub Models | `github-models` | `GITHUB_MODELS_TOKEN` | https://models.github.ai/inference | ✅ |
| liteLLM | `liteLLM` | `LITELLM_API_KEY` | http://localhost:4000/v1 | ✅ |
| OpenRouter | `openrouter` | `OPENROUTER_API_KEY` | https://openrouter.ai/api/v1 | ✅ |
| Portkey | `portkey` | `PORTKEY_API_KEY` | https://api.portkey.ai/v1 | ✅ |
| Vercel AI Gateway | `vercel-ai-gateway` | `VERCEL_AI_GATEWAY_API_KEY` | https://zavorth-control.vercel.sh/v1 | ✅ |

### Silicon & Hardware Acceleration Providers

| Provider | Identifier | Environment variable | Base URL | Runtime |
| :--- | :--- | :--- | :--- | :---: |
| Cerebras | `cerebras` | `CEREBRAS_API_KEY` | https://api.cerebras.ai/v1 | ✅ |
| Groq | `groq` | `GROQ_API_KEY` | https://api.groq.com/openai/v1 | ✅ |
| SambaNova | `sambanova` | `SAMBANOVA_API_KEY` | https://api.sambanova.ai/v1 | ✅ |

### Local Offline Inference Providers

| Provider | Identifier | Environment variable | Base URL | Runtime |
| :--- | :--- | :--- | :--- | :---: |
| AIGateway | `aigateway` | `AIGATEWAY_API_KEY` | — | ✅ |
| GPT4All | `gpt4all` | `GPT4ALL_API_KEY` | http://localhost:4891/v1 | ✅ |
| Jan | `jan` | `JAN_API_KEY` | http://localhost:1337/v1 | ✅ |
| llama.cpp | `llama.cpp` | `LLAMACPP_API_KEY` | http://localhost:8080/v1 | ✅ |
| LM Studio | `lmstudio` | `LMSTUDIO_API_KEY` | http://localhost:1234/v1 | ✅ |
| Ollama | `ollama` | `OLLAMA_API_KEY` | http://localhost:11434/v1 | ✅ |
| vLLM | `vllm` | `VLLM_API_KEY` | — | ✅ |

### Search, Embeddings & RAG Providers

| Provider | Identifier | Environment variable | Base URL | Runtime |
| :--- | :--- | :--- | :--- | :---: |
| BGE | `bge` | `BGE_API_KEY` | — | ❌ |
| Cohere Embedding | `cohere_embedding` | `COHERE_API_KEY` | — | ❌ |
| Cohere Rerank | `cohere_rerank` | `COHERE_API_KEY` | — | ❌ |
| Cross Encoder | `cross_encoder` | `CROSS_ENCODER_API_KEY` | — | ❌ |
| E5 | `e5` | `E5_API_KEY` | — | ❌ |
| Google Embedding | `google_embedding` | `GOOGLE_API_KEY` | — | ❌ |
| Instructor | `instructor` | `INSTRUCTOR_API_KEY` | — | ❌ |
| Jina AI | `jina` | `JINA_API_KEY` | — | ❌ |
| Jina Reranker | `jina_reranker` | `JINA_API_KEY` | — | ❌ |
| Mixedbread AI | `mixedbread` | `MIXEDBREAD_API_KEY` | — | ❌ |
| OpenAI Embedding 3 | `embedding3` | `OPENAI_API_KEY` | — | ❌ |
| Voyage AI | `voyage` | `VOYAGE_API_KEY` | — | ❌ |

> The "Runtime" column indicates whether the provider is ready for use in the Zavorth runtime (`runtimeSupported: true`). Providers marked `❌` are cataloged but not yet integrated into the execution runtime.

## Provider validation

After configuring a key, validate that Zavorth can communicate with the provider:

```bash
# Validate all configured providers
zavorth provider doctor

# Validate a specific provider
zavorth provider doctor openai
```

Expected output (success):

```
Provider Mesh
─────────────
OpenAI        ready     Credentials valid, endpoint reachable
Anthropic     missing_auth  Add ANTHROPIC_API_KEY, then run provider test
```

If a provider shows `missing_auth`, the key was not configured or is invalid. Zavorth **does not pretend** a provider is ready without valid credentials.

## Switching providers (switching at the core)

Thanks to the agnostic architecture, switching providers changes nothing in Zavorth core:

```bash
# Using OpenAI? Switch to Anthropic in seconds:
zavorth setup --provider anthropic --quick
```

The runtime detects the new key and starts using the new provider immediately, without reinstalling.

## Common environment variables

| Variable | Provider | Required? |
| :--- | :--- | :--- |
| `OPENAI_API_KEY` | OpenAI | Yes (if using OpenAI) |
| `ANTHROPIC_API_KEY` | Anthropic | Yes (if using Anthropic) |
| `GEMINI_API_KEY` | Gemini | Yes (if using Gemini) |
| `DEEPSEEK_API_KEY` | DeepSeek | Yes (if using DeepSeek) |
| `GROQ_API_KEY` | Groq | Yes (if using Groq) |
| `OPENROUTER_API_KEY` | OpenRouter | Yes (if using OpenRouter) |
| `OLLAMA_API_KEY` | Ollama | No (local, optional) |
| `AZURE_API_KEY` | Azure OpenAI | Yes (if using Azure) |
| `AWS_REGION` | Bedrock Claude | Yes (if using Bedrock) |

All variables follow the `[PROVIDER]_API_KEY` pattern (uppercase, underscores).
