import type Anthropic from '@anthropic-ai/sdk';
import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
  ToolCall,
} from '../../domain/ports/ILanguageModelProvider.js';
import type { TransportAdapter } from './TransportAdapter.js';
import {
  extractSystemPrompt,
  toAnthropicMessages,
  toAnthropicSystemBlocks,
  toAnthropicTool,
  withAnthropicToolCacheBreakpoint,
  asRecord,
} from '../utils/anthropicConversion.js';
import { buildAnthropicThinkingHint } from '../adapters/reasoningEffortPayload.js';
import { RotatingKeyClient, type StreamingKeyOperation } from './RotatingKeyClient.js';
import { logger } from '../../../../logger.js';
import { errorMessage } from '../../../../utils/errorLike.js';

type AnthropicStreamEvent = {
  type: string;
  delta?: { text?: string; thinking?: string; type?: string; stop_reason?: string | null; partial_json?: string };
  content_block?: { type?: string; name?: string; id?: string; input?: unknown };
  index?: number;
};

export class AnthropicTransport implements TransportAdapter {
  public readonly name = 'anthropic';

  private readonly keyRotation: RotatingKeyClient<Anthropic>;

  constructor(apiKeys: string[], private defaultModel: string) {
    if (apiKeys.length === 0) {
      throw new Error('At least one Anthropic API key is required');
    }
    this.keyRotation = new RotatingKeyClient<Anthropic>(apiKeys.map((key) => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const AnthropicSdk = require('@anthropic-ai/sdk').default;
      return new AnthropicSdk({ apiKey: key }) as Anthropic;
    }));
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    return this.keyRotation.run(async (client) => {
      const systemPrompt = extractSystemPrompt(messages);
      const thinkingHint = buildAnthropicThinkingHint(options);
      const enableCache = options?.enablePromptCache !== false;
      const convertedTools = tools && tools.length > 0 ? tools.map(toAnthropicTool) : [];

      const requestParams: Record<string, unknown> = {
        model: options?.modelName || this.defaultModel,
        max_tokens: 8192,
        messages: toAnthropicMessages(messages),
        ...(systemPrompt
          ? { system: enableCache ? toAnthropicSystemBlocks(messages, true) : systemPrompt }
          : {}),
        ...(convertedTools.length > 0
          ? { tools: enableCache ? withAnthropicToolCacheBreakpoint(convertedTools) : convertedTools }
          : {}),
      };

      if (thinkingHint) {
        requestParams.thinking = thinkingHint;
        const thinkingBudget = thinkingHint.type === 'enabled' ? thinkingHint.budget_tokens : 4096;
        requestParams.max_tokens = Math.max(8192, thinkingBudget + 1024);
      }

      const response = await client.messages.create(
        requestParams as never,
        options?.signal ? { signal: options.signal } : undefined,
      );

      return parseAnthropicResponse(response);
    }, {
      signal: options?.signal,
      onKeyFailure: (keyNumber, _totalKeys, error) => {
        logger.warn(`[Anthropic Transport] Request failed with key ${keyNumber}: ${errorMessage(error)}`);
      },
      onFailoverSuccess: (keyNumber, totalKeys) => {
        logger.info(`[Anthropic Transport] Failover succeeded with key ${keyNumber}/${totalKeys}`);
      },
      exhaustionError: (lastError) => lastError || new Error('Anthropic transport: all keys exhausted'),
    });
  }

  public async *streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    const systemPrompt = extractSystemPrompt(messages);
    const thinkingHint = buildAnthropicThinkingHint(options);
    const enableCache = options?.enablePromptCache !== false;
    const convertedTools = tools && tools.length > 0 ? tools.map(toAnthropicTool) : [];

    const requestParams: Record<string, unknown> = {
      model: options?.modelName || this.defaultModel,
      max_tokens: 8192,
      messages: toAnthropicMessages(messages),
      stream: true,
      ...(systemPrompt
        ? { system: enableCache ? toAnthropicSystemBlocks(messages, true) : systemPrompt }
        : {}),
      ...(convertedTools.length > 0
        ? { tools: enableCache ? withAnthropicToolCacheBreakpoint(convertedTools) : convertedTools }
        : {}),
    };

    if (thinkingHint) {
      requestParams.thinking = thinkingHint;
      const thinkingBudget = thinkingHint.type === 'enabled' ? thinkingHint.budget_tokens : 4096;
      requestParams.max_tokens = Math.max(8192, thinkingBudget + 1024);
    }

    const operation: StreamingKeyOperation<Anthropic, AnthropicStreamEvent, AnthropicStreamEvent> = {
      open: async (client) => (await client.messages.stream(
        requestParams as never,
        options?.signal ? { signal: options.signal } : undefined,
      )) as AsyncIterable<AnthropicStreamEvent>,
      project: (event) => [event],
    };
    yield* this.processStream(this.keyRotation.stream(operation, {
      signal: options?.signal,
      onKeyFailure: (keyNumber, _totalKeys, error) => {
        logger.warn(`[Anthropic Transport] Stream failed with key ${keyNumber}: ${errorMessage(error)}`);
      },
      onFailoverSuccess: (keyNumber, totalKeys) => {
        logger.info(`[Anthropic Transport] Stream failover succeeded with key ${keyNumber}/${totalKeys}`);
      },
      exhaustionError: (lastError) => lastError || new Error('Anthropic transport: all keys exhausted (stream)'),
    }));
  }

  private async *processStream(stream: AsyncIterable<AnthropicStreamEvent>): AsyncIterable<LlmStreamEvent> {
    let accumulated = '';
    let chunkIndex = 0;
    let finishReason = 'stop';
    const toolCalls: Array<{ id: string; name: string; inputJson: string }> = [];
    let activeToolIndex = -1;

    yield { type: 'start', accumulated: '', done: false };

    for await (const event of stream) {
      if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use') {
        activeToolIndex = toolCalls.length;
        toolCalls.push({
          id: event.content_block.id || `tool_${Date.now()}`,
          name: event.content_block.name || 'unknown',
          inputJson: '',
        });
        yield {
          type: 'tool_call_delta',
          toolCallDelta: {
            index: activeToolIndex,
            id: toolCalls[activeToolIndex].id,
            name: toolCalls[activeToolIndex].name,
          },
          accumulated,
          done: false,
        };
      }

      if (event.type === 'content_block_delta') {
        if (event.delta?.type === 'text_delta' && event.delta.text) {
          accumulated += event.delta.text;
          chunkIndex += 1;
          yield { type: 'delta', delta: event.delta.text, accumulated, chunkIndex, done: false };
        }
        if (event.delta?.type === 'input_json_delta' && event.delta.partial_json && activeToolIndex >= 0) {
          toolCalls[activeToolIndex].inputJson += event.delta.partial_json;
          yield {
            type: 'tool_call_delta',
            toolCallDelta: {
              index: activeToolIndex,
              id: toolCalls[activeToolIndex].id,
              argumentsDelta: event.delta.partial_json,
              arguments: toolCalls[activeToolIndex].inputJson,
            },
            accumulated,
            done: false,
          };
        }
      }

      if (event.type === 'message_delta' && event.delta?.stop_reason) {
        finishReason = event.delta.stop_reason;
      }
    }

    const response: LlmResponse = {
      content: accumulated || null,
      toolCalls: toolCalls
        .filter((tc) => tc.name)
        .map((tc) => ({
          id: tc.id,
          name: tc.name,
          arguments: parseJsonSafe(tc.inputJson),
        })),
      finishReason,
    };
    yield { type: 'done', accumulated, response, done: true };
  }
}

function parseAnthropicResponse(response: unknown): LlmResponse {
  const responseRecord = asRecord(response) || {};
  const contentBlocks = Array.isArray(responseRecord.content) ? responseRecord.content : [];
  const text = contentBlocks
    .map((block) => {
      const rec = asRecord(block);
      return rec?.type === 'text' ? String(rec.text || '') : '';
    })
    .filter(Boolean)
    .join('\n');

  const toolCalls: ToolCall[] = contentBlocks.flatMap((block) => {
    const rec = asRecord(block);
    if (rec?.type !== 'tool_use') return [];
    return [{
      id: String(rec.id || `tool_${Date.now()}`),
      name: String(rec.name || 'unknown_tool'),
      arguments: asRecord(rec.input) || {},
    }];
  });

  return {
    content: text || null,
    toolCalls,
    finishReason: String(responseRecord.stop_reason || 'stop'),
  };
}

function parseJsonSafe(raw: string): Record<string, unknown> {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return {};
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    return { value: parsed };
  } catch {
    return { raw: trimmed };
  }
}
