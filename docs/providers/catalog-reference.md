# Zavorth Universal AI Provider Catalog

> **Living Documentation**: Automatically generated from `UniversalProviderCatalog.ts`. Do not edit directly.

Total supported provider entries: **77**

## Architecture Principles

- **Zero Vendor Lock-in**: Zavorth uses pluggable provider adapters (SOLID Inversion of Control).
- **Automatic Multimodal Negotiation**: Vision tokens and file attachments are preserved or dynamically adapted per provider support.
- **Local-First Ready**: Native support for offline inference (Ollama, LM Studio) without cloud dependency.

## Provider Categories

- [Global Cloud AI Providers](#global-cloud-ai-providers)
- [Asian Global AI Providers](#asian-global-ai-providers)
- [Multi-Model Aggregators & Gateways](#multi-model-aggregators-gateways)
- [Silicon & Hardware Acceleration Providers](#silicon-hardware-acceleration-providers)
- [Local Offline Inference Providers](#local-offline-inference-providers)
- [Search, Embeddings & RAG Providers](#search-embeddings-rag-providers)

## Global Cloud AI Providers

| Provider | Identifier | Protocol | Primary Env Key | Multimodal / Vision |
| :--- | :--- | :--- | :--- | :---: |
| **AI21 Labs** | `ai21` | `openai_compatible` | `AI21_API_KEY` | Text-Only |
| **Aleph Alpha** | `aleph_alpha` | `openai_compatible` | `ALEPH_ALPHA_API_KEY` | Text-Only |
| **Amazon Titan** | `titan` | `openai_compatible` | `TITAN_API_KEY` | Text-Only |
| **Anthropic** | `anthropic` | `claude_native` | `ANTHROPIC_API_KEY` | Yes (Multimodal) |
| **Anthropic Direct** | `anthropic-direct` | `claude_native` | `ANTHROPIC_API_KEY` | Yes (Multimodal) |
| **Anthropic Vertex** | `anthropic-vertex` | `claude_native` | `ANTHROPIC_VERTEX_PROJECT_ID` | Yes (Multimodal) |
| **AWS** | `aws` | `openai_compatible` | `AWS_API_KEY` | Text-Only |
| **AWS SageMaker** | `sagemaker` | `openai_compatible` | `SAGEMAKER_API_KEY` | Text-Only |
| **Azure OpenAI** | `azure` | `openai_compatible` | `AZURE_API_KEY` | Text-Only |
| **Bedrock Claude** | `bedrock-claude` | `claude_native` | `AWS_REGION` | Yes (Multimodal) |
| **Cloudflare** | `cloudflare` | `openai_compatible` | `CLOUDFLARE_API_KEY` | Text-Only |
| **Cohere** | `cohere` | `openai_compatible` | `COHERE_API_KEY` | Text-Only |
| **Cohere Command** | `command` | `openai_compatible` | `COMMAND_API_KEY` | Text-Only |
| **Databricks** | `databricks` | `openai_compatible` | `DATABRICKS_API_KEY` | Text-Only |
| **Falcon** | `falcon` | `openai_compatible` | `FALCON_API_KEY` | Text-Only |
| **Fireworks AI** | `fireworks` | `openai_compatible` | `FIREWORKS_API_KEY` | Text-Only |
| **Fly.io** | `fly` | `openai_compatible` | `FLY_API_KEY` | Text-Only |
| **Gemini** | `gemini` | `gemini_native` | `GEMINI_API_KEY` | Yes (Multimodal) |
| **Google Gemma** | `gemma` | `openai_compatible` | `GEMMA_API_KEY` | Text-Only |
| **Google GenAI** | `google-genai` | `gemini_native` | `GOOGLE_GENAI_API_KEY` | Yes (Multimodal) |
| **Google PaLM** | `palm` | `openai_compatible` | `PALM_API_KEY` | Text-Only |
| **Google Vertex AI** | `vertex` | `gemini_native` | `GOOGLE_API_KEY` | Text-Only |
| **Hugging Face** | `huggingface` | `openai_compatible` | `HUGGINGFACE_API_KEY` | Text-Only |
| **IBM** | `ibm` | `openai_compatible` | `IBM_API_KEY` | Text-Only |
| **IBM watsonx** | `watsonx` | `openai_compatible` | `WATSONX_API_KEY` | Text-Only |
| **Jais** | `jais` | `openai_compatible` | `JAIS_API_KEY` | Text-Only |
| **Microsoft Phi** | `phi` | `openai_compatible` | `PHI_API_KEY` | Text-Only |
| **Mistral AI** | `mistral` | `openai_compatible` | `MISTRAL_API_KEY` | Text-Only |
| **NVIDIA** | `nvidia` | `openai_compatible` | `NVIDIA_API_KEY` | Text-Only |
| **OpenAI** | `openai` | `openai_compatible` | `OPENAI_API_KEY` | Yes (Multimodal) |
| **OpenAI TTS** | `tts` | `openai_compatible` | `OPENAI_API_KEY` | Text-Only |
| **OpenCode** | `opencode` | `openai_compatible` | `OPENCODE_API_KEY` | Text-Only |
| **Oracle** | `oracle` | `openai_compatible` | `ORACLE_API_KEY` | Text-Only |
| **OVHcloud** | `ovhcloud` | `openai_compatible` | `OVHCLOUD_API_KEY` | Text-Only |
| **Perplexity** | `perplexity` | `openai_compatible` | `PERPLEXITY_API_KEY` | Text-Only |
| **Railway** | `railway` | `openai_compatible` | `RAILWAY_API_KEY` | Text-Only |
| **Render** | `render` | `openai_compatible` | `RENDER_API_KEY` | Text-Only |
| **Replicate** | `replicate` | `openai_compatible` | `REPLICATE_API_KEY` | Text-Only |
| **Scaleway** | `scaleway` | `openai_compatible` | `SCALEWAY_API_KEY` | Text-Only |
| **Together AI** | `together` | `openai_compatible` | `TOGETHER_API_KEY` | Text-Only |
| **Vercel** | `vercel` | `openai_compatible` | `VERCEL_API_KEY` | Text-Only |
| **Whisper** | `whisper` | `openai_compatible` | `OPENAI_API_KEY` | Text-Only |
| **xAI** | `xai` | `openai_compatible` | `XAI_API_KEY` | Text-Only |

## Asian Global AI Providers

| Provider | Identifier | Protocol | Primary Env Key | Multimodal / Vision |
| :--- | :--- | :--- | :--- | :---: |
| **Baichuan** | `baichuan` | `openai_compatible` | `BAICHUAN_API_KEY` | Text-Only |
| **DeepSeek** | `deepseek` | `openai_compatible` | `DEEPSEEK_API_KEY` | Text-Only |
| **Kimi** | `kimi` | `openai_compatible` | `KIMI_API_KEY` | Text-Only |
| **MiniMax** | `minimax` | `openai_compatible` | `MINIMAX_API_KEY` | Text-Only |
| **Puter.js** | `puter` | `openai_compatible` | `PUTER_AUTH_TOKEN` | Text-Only |
| **Qwen** | `qwen` | `openai_compatible` | `QWEN_API_KEY` | Text-Only |
| **Zhipu AI** | `zhipu` | `openai_compatible` | `ZHIPU_API_KEY` | Text-Only |

## Multi-Model Aggregators & Gateways

| Provider | Identifier | Protocol | Primary Env Key | Multimodal / Vision |
| :--- | :--- | :--- | :--- | :---: |
| **GitHub Models** | `github-models` | `openai_compatible` | `GITHUB_MODELS_TOKEN` | Text-Only |
| **liteLLM** | `liteLLM` | `openai_compatible` | `LITELLM_API_KEY` | Text-Only |
| **OpenRouter** | `openrouter` | `openai_compatible` | `OPENROUTER_API_KEY` | Text-Only |
| **Portkey** | `portkey` | `openai_compatible` | `PORTKEY_API_KEY` | Text-Only |
| **Vercel AI Gateway** | `vercel-ai-gateway` | `openai_compatible` | `VERCEL_AI_GATEWAY_API_KEY` | Text-Only |

## Silicon & Hardware Acceleration Providers

| Provider | Identifier | Protocol | Primary Env Key | Multimodal / Vision |
| :--- | :--- | :--- | :--- | :---: |
| **Cerebras** | `cerebras` | `openai_compatible` | `CEREBRAS_API_KEY` | Text-Only |
| **Groq** | `groq` | `openai_compatible` | `GROQ_API_KEY` | Text-Only |
| **SambaNova** | `sambanova` | `openai_compatible` | `SAMBANOVA_API_KEY` | Text-Only |

## Local Offline Inference Providers

| Provider | Identifier | Protocol | Primary Env Key | Multimodal / Vision |
| :--- | :--- | :--- | :--- | :---: |
| **AIGateway** | `aigateway` | `openai_compatible` | `AIGATEWAY_API_KEY` | Text-Only |
| **GPT4All** | `gpt4all` | `openai_compatible` | `GPT4ALL_API_KEY` | Text-Only |
| **Jan** | `jan` | `openai_compatible` | `JAN_API_KEY` | Text-Only |
| **llama.cpp** | `llama.cpp` | `openai_compatible` | `LLAMACPP_API_KEY` | Text-Only |
| **LM Studio** | `lmstudio` | `openai_compatible` | `LMSTUDIO_API_KEY` | Text-Only |
| **Ollama** | `ollama` | `ollama_native` | `OLLAMA_API_KEY` | Text-Only |
| **vLLM** | `vllm` | `openai_compatible` | `VLLM_API_KEY` | Text-Only |

## Search, Embeddings & RAG Providers

| Provider | Identifier | Protocol | Primary Env Key | Multimodal / Vision |
| :--- | :--- | :--- | :--- | :---: |
| **BGE** | `bge` | `openai_compatible` | `BGE_API_KEY` | Text-Only |
| **Cohere Embedding** | `cohere_embedding` | `openai_compatible` | `COHERE_API_KEY` | Text-Only |
| **Cohere Rerank** | `cohere_rerank` | `openai_compatible` | `COHERE_API_KEY` | Text-Only |
| **Cross Encoder** | `cross_encoder` | `openai_compatible` | `CROSS_ENCODER_API_KEY` | Text-Only |
| **E5** | `e5` | `openai_compatible` | `E5_API_KEY` | Text-Only |
| **Google Embedding** | `google_embedding` | `openai_compatible` | `GOOGLE_API_KEY` | Text-Only |
| **Instructor** | `instructor` | `openai_compatible` | `INSTRUCTOR_API_KEY` | Text-Only |
| **Jina AI** | `jina` | `openai_compatible` | `JINA_API_KEY` | Text-Only |
| **Jina Reranker** | `jina_reranker` | `openai_compatible` | `JINA_API_KEY` | Text-Only |
| **Mixedbread AI** | `mixedbread` | `openai_compatible` | `MIXEDBREAD_API_KEY` | Text-Only |
| **OpenAI Embedding 3** | `embedding3` | `openai_compatible` | `OPENAI_API_KEY` | Text-Only |
| **Voyage AI** | `voyage` | `openai_compatible` | `VOYAGE_API_KEY` | Text-Only |

