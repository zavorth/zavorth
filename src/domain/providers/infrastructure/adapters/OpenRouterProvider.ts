import { logger } from '../../../../logger.js';
import OpenAI from 'openai';
import { config, getModelForProvider } from '../../../../shared/config/index.js';
import { extractFunctionToolCalls } from './openaiToolCalls.js';
import {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolCall,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import { buildOpenAiCompatibleNativeToolPayload } from './ProviderNativeToolPayload.js';
import { buildEnabledOpenAiConstrainedPayload } from '../llm/constrained/OpenAiStructuredOutputsFormatter.js';

import { buildProviderRequestOptions } from './ProviderAbort.js';
import { streamOpenAICompatibleCompletion } from './OpenAICompatibleStreaming.js';
import { convertChatMessagesToOpenAI } from './openaiMessageConversion.js';
import { errorMessage } from '../../../../utils/errorLike.js';
export class OpenRouterProvider implements ILlmProvider {

  public readonly name = 'openrouter';

  private client: OpenAI;

  constructor() {
    if (!config.openRouterApiKey) {
      throw new Error('OPENROUTER_API_KEY not configured in .env');
    }

    logger.info(`[OpenRouter] Initialized with model: ${config.openRouterModel}`);
    this.client = new OpenAI({
      apiKey: config.openRouterApiKey,
      baseURL: 'https://openrouter.ai/api/v1',
      defaultHeaders: {
        'HTTP-Referer': 'https://github.com/zavorth',
        'X-Title': 'Zavorth Bot',
      },
    });
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    const modelName = options?.modelName || config.openRouterModel || getModelForProvider('openrouter');

    try {
      logger.info(`[OpenRouter] Calling model: ${modelName}`);
      const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
        providerName: this.name,
        tools,
        options,
      });
      const constrainedPayload = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
      const response = await this.client.chat.completions.create({
        model: modelName,
        messages: convertChatMessagesToOpenAI(messages),
        max_tokens: config.maxTokens,
        tools: constrainedPayload?.tools ?? nativeToolPayload.tools,
        tool_choice: constrainedPayload?.tool_choice,
        ...(constrainedPayload?.response_format
          ? { response_format: constrainedPayload.response_format }
          : {}),
        ...nativeToolPayload.extraBody,
      } as OpenAI.ChatCompletionCreateParamsNonStreaming, buildProviderRequestOptions(options) as OpenAI.RequestOptions);

      const choice = response.choices[0];
      const toolCalls: ToolCall[] = extractFunctionToolCalls(choice.message.tool_calls);

      return {
        content: choice.message.content,
        toolCalls,
        finishReason: choice.finish_reason as LlmResponse['finishReason'],
        metadata: nativeToolPayload.metadata,
      };
    } catch (error: unknown) {logger.error('[OpenRouter] Request error:', errorMessage(error));
      throw error;
    }
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    const modelName = options?.modelName || config.openRouterModel || getModelForProvider('openrouter');

    try {
      logger.info(`[OpenRouter] Streaming model: ${modelName}`);
      const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
        providerName: this.name,
        tools,
        options,
      });
      const constrainedPayload = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
      const stream = await this.client.chat.completions.create({
        model: modelName,
        messages: convertChatMessagesToOpenAI(messages),
        max_tokens: config.maxTokens,
        tools: constrainedPayload?.tools ?? nativeToolPayload.tools,
        tool_choice: constrainedPayload?.tool_choice,
        ...(constrainedPayload?.response_format
          ? { response_format: constrainedPayload.response_format }
          : {}),
        ...nativeToolPayload.extraBody,
        stream: true,
        stream_options: { include_usage: true },
      } as OpenAI.ChatCompletionCreateParamsStreaming, buildProviderRequestOptions(options) as OpenAI.RequestOptions);

      yield* streamOpenAICompatibleCompletion(stream, nativeToolPayload.metadata);
    } catch (error: unknown) {logger.error('[OpenRouter] Streaming error:', errorMessage(error));
      throw error;
    }
  }
}
