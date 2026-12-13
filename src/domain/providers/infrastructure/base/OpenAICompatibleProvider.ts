import OpenAI from 'openai';
import { logger } from '../../../../logger.js';
import { extractFunctionToolCalls } from '../adapters/openaiToolCalls.js';
import { convertChatMessagesToOpenAI } from '../utils/openaiConversion.js';
import {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolCall,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import { buildOpenAiCompatibleNativeToolPayload } from '../adapters/ProviderNativeToolPayload.js';
import type { OpenAiFunctionTool, ProviderSpecificNativeTool } from '../adapters/ProviderNativeToolPayload.js';
import { abortableDelay, buildProviderRequestOptions, isProviderAbortError, resolveRateLimitDelayMs } from '../adapters/ProviderAbort.js';
import { buildOpenAiReasoningEffortBody } from '../adapters/reasoningEffortPayload.js';
import { buildEnabledOpenAiConstrainedPayload } from '../llm/constrained/OpenAiStructuredOutputsFormatter.js';
import { streamOpenAICompatibleCompletion } from '../adapters/OpenAICompatibleStreaming.js';
import { errorMessage } from '../../../../utils/errorLike.js';

export interface OpenAICompatibleProviderConfig {
  name: string;
  apiKey: string;
  baseURL: string;
  defaultModel: string;
  defaultHeaders?: Record<string, string>;
  maxTokens?: number;
}

export abstract class OpenAICompatibleProvider implements ILlmProvider {
  public readonly name: string;
  protected readonly client: OpenAI;
  protected readonly defaultModel: string;
  protected readonly maxTokens: number;

  constructor(config: OpenAICompatibleProviderConfig) {
    this.name = config.name;
    this.defaultModel = config.defaultModel;
    this.maxTokens = config.maxTokens ?? 8000;
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      defaultHeaders: config.defaultHeaders,
      // Retries are owned by this class so 429 waits follow Retry-After
      // instead of the SDK's blind immediate replays of a huge prompt.
      maxRetries: 0,
    });
  }

  protected get extraBody(): Record<string, unknown> {
    return {};
  }

  protected get providerMetadata(): Record<string, unknown> {
    return {};
  }

  protected buildNativeTools(
    _tools?: ToolDefinition[],
    _options?: ProviderChatOptions,
  ): OpenAI.ChatCompletionTool[] | undefined {
    return undefined;
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
          providerName: this.name,
          tools,
          options,
        });
        const mergedTools = this.mergeTools(nativeToolPayload.tools, options);
        const constrainedPayload = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
        const requestTools = constrainedPayload?.tools ?? mergedTools;
        const response = await this.client.chat.completions.create({
          model: options?.modelName || this.defaultModel,
          messages: convertChatMessagesToOpenAI(messages),
          max_tokens: options?.maxTokens ?? this.maxTokens,
          temperature: options?.temperature,
          tools: requestTools,
          tool_choice: constrainedPayload?.tool_choice ?? (requestTools ? 'auto' : undefined),
          ...(constrainedPayload?.response_format
            ? { response_format: constrainedPayload.response_format }
            : {}),
          ...nativeToolPayload.extraBody,
          ...this.extraBody,
          ...buildOpenAiReasoningEffortBody(options),
        } as unknown as OpenAI.ChatCompletionCreateParamsNonStreaming, buildProviderRequestOptions(options) as unknown as OpenAI.RequestOptions | undefined);

        const choice = response.choices[0];
        if (!choice) {
          throw new Error(`${this.name} returned an empty completion response (no choices).`);
        }

        const toolCalls: ToolCall[] = extractFunctionToolCalls(choice.message.tool_calls);
        const reasoningContent = (choice.message as unknown as { reasoning_content?: string })?.reasoning_content;
        const tokens = response.usage
          ? {
              input: response.usage.prompt_tokens,
              output: response.usage.completion_tokens,
              ...(response.usage.prompt_tokens_details?.cached_tokens !== undefined
                ? { cacheRead: response.usage.prompt_tokens_details.cached_tokens }
                : {}),
              ...(response.usage.completion_tokens_details?.reasoning_tokens !== undefined
                ? { reasoning: response.usage.completion_tokens_details.reasoning_tokens }
                : {}),
            }
          : undefined;

        return {
          // Never promote reasoning_content into visible content: reasoning
          // models (e.g. NVIDIA VL) return it separately, and leaking the
          // chain-of-thought as the answer is a correctness bug (ADR-058).
          content: choice.message.content ?? null,
          toolCalls,
          finishReason: choice.finish_reason || 'stop',
          metadata: {
            ...nativeToolPayload.metadata,
            ...this.providerMetadata,
            ...(reasoningContent ? { reasoningContent } : {}),
          },
          tokens,
        };
      } catch (error: unknown) {
        const status = (error as { status?: number })?.status;
        if (
          isProviderAbortError(error, options?.signal) ||
          status === 400 ||
          status === 401 ||
          status === 402 ||
          status === 403 ||
          status === 404 ||
          status === 422
        ) {
          throw error;
        }
        lastError = error;
        const rateLimitDelayMs = resolveRateLimitDelayMs(error, attempt);
        const canRetry = attempt === 0 || (rateLimitDelayMs !== null && attempt < 3);
        if (!canRetry) throw error;
        if (rateLimitDelayMs !== null) {
          await abortableDelay(rateLimitDelayMs, options?.signal);
        }
        if (attempt === 0) {
          logger.warn(`[${this.name}] Request failed, retrying${rateLimitDelayMs !== null ? ` after ${rateLimitDelayMs}ms` : ''}: ${errorMessage(error)}`);
        }
      }
    }
    throw lastError || new Error(`${this.name} request failed`);
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
          providerName: this.name,
          tools,
          options,
        });
        const mergedTools = this.mergeTools(nativeToolPayload.tools, options);
        const constrainedPayload = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
        const requestTools = constrainedPayload?.tools ?? mergedTools;
        const stream = await this.client.chat.completions.create({
          model: options?.modelName || this.defaultModel,
          messages: convertChatMessagesToOpenAI(messages),
          max_tokens: options?.maxTokens ?? this.maxTokens,
          temperature: options?.temperature,
          tools: requestTools,
          tool_choice: constrainedPayload?.tool_choice ?? (requestTools ? 'auto' : undefined),
          ...(constrainedPayload?.response_format
            ? { response_format: constrainedPayload.response_format }
            : {}),
          ...nativeToolPayload.extraBody,
          ...this.extraBody,
          ...buildOpenAiReasoningEffortBody(options),
          stream: true,
          stream_options: { include_usage: true },
        } as unknown as OpenAI.ChatCompletionCreateParamsStreaming, buildProviderRequestOptions(options) as unknown as OpenAI.RequestOptions | undefined);

        yield* streamOpenAICompatibleCompletion(stream, {
          ...nativeToolPayload.metadata,
          ...this.providerMetadata,
        });
        return;
      } catch (error: unknown) {
        const status = (error as { status?: number })?.status;
        if (
          isProviderAbortError(error, options?.signal) ||
          status === 400 ||
          status === 401 ||
          status === 402 ||
          status === 403 ||
          status === 404 ||
          status === 422
        ) {
          throw error;
        }
        lastError = error;
        const rateLimitDelayMs = resolveRateLimitDelayMs(error, attempt);
        const canRetry = attempt === 0 || (rateLimitDelayMs !== null && attempt < 3);
        if (!canRetry) throw error;
        if (rateLimitDelayMs !== null) {
          await abortableDelay(rateLimitDelayMs, options?.signal);
        }
        if (attempt === 0) {
          logger.warn(`[${this.name}] Streaming failed, retrying${rateLimitDelayMs !== null ? ` after ${rateLimitDelayMs}ms` : ''}: ${errorMessage(error)}`);
        }
      }
    }
    throw lastError || new Error(`${this.name} streaming failed`);
  }

  private mergeTools(
    functionTools: Array<OpenAiFunctionTool | ProviderSpecificNativeTool> | undefined,
    options?: ProviderChatOptions,
  ): OpenAI.ChatCompletionTool[] | undefined {
    const nativeTools = this.buildNativeTools(undefined, options);
    if (!functionTools && !nativeTools) return undefined;
    // Compatible providers tolerate provider-specific tool shapes beyond the strict OpenAI schema.
    return [...(functionTools || []), ...(nativeTools || [])] as unknown as OpenAI.ChatCompletionTool[];
  }
}
