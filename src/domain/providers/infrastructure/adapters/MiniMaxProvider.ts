import { logger } from '../../../../logger.js';
import OpenAI from 'openai';
import { config, getModelForProvider } from '../../../../shared/config/index.js';
import { extractFunctionToolCalls } from './openaiToolCalls.js';
import { convertChatMessagesToOpenAI } from './openaiMessageConversion.js';
import {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  ProviderChatOptions,
  ToolCall,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import { buildOpenAiCompatibleNativeToolPayload } from './ProviderNativeToolPayload.js';
import { buildEnabledOpenAiConstrainedPayload } from '../llm/constrained/OpenAiStructuredOutputsFormatter.js';

import { buildProviderRequestOptions } from './ProviderAbort.js';
import { buildOpenAiReasoningEffortBody } from './reasoningEffortPayload.js';
import { errorMessage } from '../../../../utils/errorLike.js';
export class MiniMaxProvider implements ILlmProvider {

  public readonly name = 'minimax';

  private client: OpenAI;

  constructor() {
    if (!config.minimaxApiKey) {
      throw new Error('MINIMAX_API_KEY not configured in .env');
    }

    this.client = new OpenAI({
      apiKey: config.minimaxApiKey,
      baseURL: config.minimaxBaseUrl,
      defaultHeaders: {
        'X-Title': 'Zavorth Bot',
      },
    });
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    try {
      const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
        providerName: this.name,
        tools,
        options,
      });
      const constrainedPayload = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
      const response = await this.client.chat.completions.create({
        model: options?.modelName || config.minimaxModel || getModelForProvider('minimax'),
        messages: convertChatMessagesToOpenAI(messages),
        max_tokens: config.maxTokens,
        tools: constrainedPayload?.tools ?? nativeToolPayload.tools,
        tool_choice: constrainedPayload?.tool_choice,
        ...(constrainedPayload?.response_format
          ? { response_format: constrainedPayload.response_format }
          : {}),
        ...nativeToolPayload.extraBody,
        ...buildOpenAiReasoningEffortBody(options),
      } as OpenAI.ChatCompletionCreateParamsNonStreaming, buildProviderRequestOptions(options) as OpenAI.RequestOptions);

      const choice = response.choices[0];
      const toolCalls: ToolCall[] = extractFunctionToolCalls(choice.message.tool_calls);

      return {
        content: choice.message.content,
        toolCalls,
        finishReason: choice.finish_reason as LlmResponse['finishReason'],
        metadata: nativeToolPayload.metadata,
      };
    } catch (error: unknown) {logger.error('[MiniMax] Request error:', errorMessage(error));
      throw error;
    }
  }

  private convertMessages(messages: ChatMessage[]): OpenAI.ChatCompletionMessageParam[] {
    const result: OpenAI.ChatCompletionMessageParam[] = [];
    for (const message of messages) {
      if (message.role === 'tool') {
        result.push({
          role: 'tool' as const,
          content: message.content || '',
          tool_call_id: message.toolCallId || 'unknown',
        });
        // ZavorthControl controls: Vision passthrough para tool responses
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
