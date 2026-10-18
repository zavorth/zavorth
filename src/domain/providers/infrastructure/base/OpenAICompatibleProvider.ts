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
import { buildProviderRequestOptions, isProviderAbortError } from '../adapters/ProviderAbort.js';
import { buildOpenAiReasoningEffortBody } from '../adapters/reasoningEffortPayload.js';
import { buildOpenAiStructuredOutputsConstrainedPayload } from '../llm/constrained/OpenAiStructuredOutputsFormatter.js';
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

  private buildConstrainedPayload(
    tools: ToolDefinition[] | undefined,
    options?: ProviderChatOptions,
  ): ReturnType<typeof buildOpenAiStructuredOutputsConstrainedPayload> | undefined {
    const request = options?.constrainedDecoding;
    if (!request?.enabled) {
      return undefined;
    }
    return buildOpenAiStructuredOutputsConstrainedPayload(tools ?? [], request);
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
          providerName: this.name,
          tools,
          options,
        });
        const mergedTools = this.mergeTools(nativeToolPayload.tools, options);
        const constrainedPayload = this.buildConstrainedPayload(tools, options);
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
          return { content: 'No model response.', toolCalls: [], finishReason: 'error' };
        }

        const toolCalls: ToolCall[] = extractFunctionToolCalls(choice.message.tool_calls);
        const reasoningContent = (choice.message as unknown as { reasoning_content?: string })?.reasoning_content;
        const tokens = response.usage
          ? {
              input: response.usage.prompt_tokens,
              output: response.usage.completion_tokens,
            }
          : undefined;

        return {
          content: choice.message.content || reasoningContent || null,
          toolCalls,
          finishReason: choice.finish_reason || 'stop',
          metadata: {
            ...nativeToolPayload.metadata,
            ...this.providerMetadata,
          },
          tokens,
        };
      } catch (error: unknown) {
        if (isProviderAbortError(error, options?.signal)) {
          throw error;
        }
        lastError = error;
        if (attempt === 0) {
          logger.warn(`[${this.name}] Request failed, retrying: ${errorMessage(error)}`);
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
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
          providerName: this.name,
          tools,
          options,
        });
        const mergedTools = this.mergeTools(nativeToolPayload.tools, options);
        const constrainedPayload = this.buildConstrainedPayload(tools, options);
        const requestTools = constrainedPayload?.tools ?? mergedTools;
        const stream = await this.client.chat.completions.create({
          model: options?.modelName || this.defaultModel,
          messages: convertChatMessagesToOpenAI(messages),
          max_tokens: this.maxTokens,
          tools: requestTools,
          tool_choice: constrainedPayload?.tool_choice ?? (requestTools ? 'auto' : undefined),
          ...(constrainedPayload?.response_format
            ? { response_format: constrainedPayload.response_format }
            : {}),
          ...nativeToolPayload.extraBody,
          ...this.extraBody,
          ...buildOpenAiReasoningEffortBody(options),
          stream: true,
        } as unknown as OpenAI.ChatCompletionCreateParamsStreaming, buildProviderRequestOptions(options) as unknown as OpenAI.RequestOptions | undefined);

        yield* streamOpenAICompatibleCompletion(stream, {
          ...nativeToolPayload.metadata,
          ...this.providerMetadata,
        });
        return;
      } catch (error: unknown) {
        if (isProviderAbortError(error, options?.signal)) {
          throw error;
        }
        lastError = error;
        if (attempt === 0) {
          logger.warn(`[${this.name}] Streaming failed, retrying: ${errorMessage(error)}`);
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
