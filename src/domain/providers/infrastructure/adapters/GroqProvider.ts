import OpenAI from 'openai';
import { config, getModelForProvider } from '../../../../shared/config/index.js';
import { extractFunctionToolCalls } from './openaiToolCalls.js';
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

export class GroqProvider implements ILlmProvider {
  public readonly name = 'groq';
  private client: OpenAI;

  constructor() {
    if (!config.groqApiKey) {
      throw new Error('GROQ_API_KEY not configured in .env');
    }

    this.client = new OpenAI({
      apiKey: config.groqApiKey,
      baseURL: 'https://api.groq.com/openai/v1',
    });
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    const openaiMessages = this.convertMessages(messages);
    const nativeToolPayload = buildOpenAiCompatibleNativeToolPayload({
      providerName: this.name,
      tools,
      options,
    });
    const openaiTools = nativeToolPayload.tools;
    const constrainedPayload = buildEnabledOpenAiConstrainedPayload(tools, options?.constrainedDecoding);
    const requestTools = constrainedPayload?.tools ?? openaiTools;

    const response = await this.client.chat.completions.create({
      model: options?.modelName || config.groqModel || getModelForProvider('groq'),
      messages: openaiMessages,
      tools: requestTools,
      tool_choice: constrainedPayload?.tool_choice ?? (requestTools ? 'auto' : undefined),
      ...(constrainedPayload?.response_format
        ? { response_format: constrainedPayload.response_format }
        : {}),
      ...nativeToolPayload.extraBody,
      ...buildOpenAiReasoningEffortBody(options),
    } as never, buildProviderRequestOptions(options) as never);

    const choice = response.choices[0];

    if (!choice) {
      return { content: 'No model response.', toolCalls: [], finishReason: 'error' };
    }

    const toolCalls: ToolCall[] = extractFunctionToolCalls(choice.message.tool_calls);

    return {
      content: choice.message.content || null,
      toolCalls,
      finishReason: choice.finish_reason || 'stop',
      metadata: {
        ...nativeToolPayload.metadata,
        provider: 'groq',
        hardwareOptimized: true,
        speculativeStreaming: true,
      },
    };
  }

  private convertMessages(messages: ChatMessage[]): OpenAI.ChatCompletionMessageParam[] {
    return messages.map((message) => {
      const content = message.content || '';

      if (message.role === 'tool') {
        return {
          role: 'tool' as const,
          content,
          tool_call_id: message.toolCallId || 'unknown',
        };
      }
      if (message.role === 'assistant') {
        return {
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
        };
      }
      if (message.role === 'system') {
        return { role: 'system' as const, content };
      }
      return { role: 'user' as const, content };
    });
  }

  private convertTool(tool: ToolDefinition): OpenAI.ChatCompletionTool {
    return {
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
      },
    };
  }
}
