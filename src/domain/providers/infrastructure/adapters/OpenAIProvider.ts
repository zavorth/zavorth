import { logger } from '../../../../logger.js';
import OpenAI from 'openai';
import { config, getModelForProvider } from '../../../../shared/config/index.js';
import { extractFunctionToolCalls } from './openaiToolCalls.js';
import { convertChatMessagesToOpenAI } from './openaiMessageConversion.js';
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

import { buildProviderRequestOptions, isProviderAbortError } from './ProviderAbort.js';
import { buildOpenAiReasoningEffortBody } from './reasoningEffortPayload.js';
import { streamOpenAICompatibleCompletion } from './OpenAICompatibleStreaming.js';
import { errorMessage } from '../../../../utils/errorLike.js';
export class OpenAIProvider implements ILlmProvider {

  public readonly name = 'openai';

  private clients: OpenAI[];
  private currentClientIndex = 0;

  constructor() {
    const keys =
      Array.isArray(config.openaiApiKeys) && config.openaiApiKeys.length > 0
        ? config.openaiApiKeys
        : [config.openaiApiKey].filter(Boolean);

    if (keys.length === 0) {
      throw new Error('OPENAI_API_KEY not configured in .env');
    }

    this.clients = keys.map((apiKey: string) => new OpenAI({ apiKey }));
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    let lastError: unknown;
    for (let attempt = 0; attempt < this.clients.length; attempt += 1) {
      const clientIndex = (this.currentClientIndex + attempt) % this.clients.length;
      const client = this.clients[clientIndex];
      try {
        const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
          providerName: this.name,
          tools,
          options,
        });
        const constrainedPayload = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
        const response = await client.chat.completions.create({
          model: options?.modelName || config.openaiModel || getModelForProvider('openai'),
          messages: convertChatMessagesToOpenAI(messages),
          tools: constrainedPayload?.tools ?? nativeToolPayload.tools,
          tool_choice: constrainedPayload?.tool_choice,
          ...(constrainedPayload?.response_format
            ? { response_format: constrainedPayload.response_format }
            : {}),
          ...nativeToolPayload.extraBody,
          ...buildOpenAiReasoningEffortBody(options),
        } as OpenAI.ChatCompletionCreateParamsNonStreaming, buildProviderRequestOptions(options) as OpenAI.RequestOptions);

        if (attempt > 0) {
          logger.info(`[OpenAI Failover] Request succeeded using secondary key (${clientIndex + 1}/${this.clients.length}).`);
        }
        this.currentClientIndex = clientIndex;
        const choice = response.choices[0];
        const toolCalls: ToolCall[] = extractFunctionToolCalls(choice.message.tool_calls);

        return {
          content: choice.message.content,
          toolCalls,
          finishReason: choice.finish_reason as LlmResponse['finishReason'],
          metadata: nativeToolPayload.metadata,
        };
      } catch (error: unknown) {if (isProviderAbortError(error, options?.signal)) {
          throw error;
        }
        lastError = error;
        logger.warn(`[OpenAI] Request failed with key ${clientIndex + 1}: ${errorMessage(error)}`);
      }
    }

    throw lastError || new Error('Unknown OpenAI failure');
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    let lastError: unknown;
    for (let attempt = 0; attempt < this.clients.length; attempt += 1) {
      const clientIndex = (this.currentClientIndex + attempt) % this.clients.length;
      const client = this.clients[clientIndex];
      try {
        const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
          providerName: this.name,
          tools,
          options,
        });
        const constrainedPayload = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
        const stream = await client.chat.completions.create({
          model: options?.modelName || config.openaiModel || getModelForProvider('openai'),
          messages: convertChatMessagesToOpenAI(messages),
          tools: constrainedPayload?.tools ?? nativeToolPayload.tools,
          tool_choice: constrainedPayload?.tool_choice,
          ...(constrainedPayload?.response_format
            ? { response_format: constrainedPayload.response_format }
            : {}),
          ...nativeToolPayload.extraBody,
          ...buildOpenAiReasoningEffortBody(options),
          stream: true,
          stream_options: { include_usage: true },
        } as OpenAI.ChatCompletionCreateParamsStreaming, buildProviderRequestOptions(options) as OpenAI.RequestOptions);

        if (attempt > 0) {
          logger.info(`[OpenAI Failover] Streaming request succeeded using secondary key (${clientIndex + 1}/${this.clients.length}).`);
        }
        this.currentClientIndex = clientIndex;
        yield* streamOpenAICompatibleCompletion(stream, nativeToolPayload.metadata);
        return;
      } catch (error: unknown) {if (isProviderAbortError(error, options?.signal)) {
          throw error;
        }
        lastError = error;
        logger.warn(`[OpenAI] Streaming request failed with key ${clientIndex + 1}: ${errorMessage(error)}`);
      }
    }

    throw lastError || new Error('Unknown OpenAI streaming failure');
  }

  private convertMessages(messages: ChatMessage[]): OpenAI.ChatCompletionMessageParam[] {
    const result: OpenAI.ChatCompletionMessageParam[] = [];
    for (const message of messages) {
      if (message.role === 'tool') {
        const toolMsg: OpenAI.ChatCompletionMessageParam = {
          role: 'tool' as const,
          content: message.content || '',
          tool_call_id: message.toolCallId || 'unknown',
        };
        result.push(toolMsg);
        // ZavorthControl controls: If the tool response includes inlineData (screenshot/vision),
        // emit as a supplementary 'user' message so the model can see the image.
        if (message.inlineData && message.inlineData.length > 0) {
          const visionContent: Array<OpenAI.ChatCompletionContentPartText | OpenAI.ChatCompletionContentPartImage> = [
            { type: 'text', text: '[Image captured by the tool for visual analysis]' },
          ];
          for (const item of message.inlineData) {
            if (item.mimeType.startsWith('image/')) {
              visionContent.push({
                type: 'image_url',
                image_url: { url: `data:${item.mimeType};base64,${item.data}` },
              });
            }
          }
          if (visionContent.length > 1) {
            result.push({ role: 'user' as const, content: visionContent });
          }
        }
        continue;
      }

      if (message.role === 'assistant') {
        result.push({
          role: 'assistant' as const,
          content: message.content || null,
          tool_calls: message.toolCalls?.map((toolCall) => ({
            id: toolCall.id,
            type: 'function' as const,
            function: {
              name: toolCall.name,
              arguments: JSON.stringify(toolCall.arguments),
            },
          })),
        });
        continue;
      }

      if (message.role === 'system') {
        result.push({
          role: 'system' as const,
          content: message.content || '',
        });
        continue;
      }

      result.push({
        role: 'user' as const,
        content: this.buildUserContent(message),
      });
    }
    return result;
  }

  private buildUserContent(
    message: ChatMessage,
  ): string | Array<OpenAI.ChatCompletionContentPartText | OpenAI.ChatCompletionContentPartImage> {
    const textContent = message.content || '';

    if (!message.inlineData || message.inlineData.length === 0) {
      return textContent;
    }

    const content: Array<OpenAI.ChatCompletionContentPartText | OpenAI.ChatCompletionContentPartImage> = [];

    if (textContent) {
      content.push({
        type: 'text',
        text: textContent,
      });
    }

    for (const item of message.inlineData) {
      if (!item.mimeType.startsWith('image/')) {
        continue;
      }

      content.push({
        type: 'image_url',
        image_url: {
          url: `data:${item.mimeType};base64,${item.data}`,
        },
      });
    }

    return content.length > 0 ? content : textContent;
  }
}
