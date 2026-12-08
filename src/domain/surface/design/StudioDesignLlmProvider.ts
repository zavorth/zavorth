import { randomUUID } from 'node:crypto';
import type { LlmRuntimeService } from '../../providers/infrastructure/llm/LlmRuntimeService.js';
import type { ILlmProvider, LlmResponse, LlmStreamEvent } from '../../providers/domain/ports/ILanguageModelProvider.js';
import {
  NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION,
  type LlmRuntimeStreamEvent as CanonicalStreamEvent,
  type NormalizedModelResponse,
} from '../../../contracts/runtime/model/index.js';

const STUDIO_PROVIDER_NAME = 'zavorth-studio-llm-runtime';

function toLegacyLlmResponse(response: NormalizedModelResponse): LlmResponse {
  return {
    content: response.content,
    toolCalls: response.toolCalls,
    finishReason: response.finishReason,
    ...(response.tokens
      ? {
          tokens: {
            input: response.tokens.input.count,
            output: response.tokens.output.count,
            ...(response.tokens.cacheRead ? { cacheRead: response.tokens.cacheRead.count } : {}),
            ...(response.tokens.cacheWrite ? { cacheWrite: response.tokens.cacheWrite.count } : {}),
            ...(response.tokens.reasoning ? { reasoning: response.tokens.reasoning.count } : {}),
          },
        }
      : {}),
  };
}

async function* adaptCanonicalStream(
  events: AsyncIterable<CanonicalStreamEvent>,
): AsyncIterable<LlmStreamEvent> {
  for await (const event of events) {
    yield {
      type: event.type,
      ...(event.delta !== undefined ? { delta: event.delta } : {}),
      ...(event.accumulated !== undefined ? { accumulated: event.accumulated } : {}),
      ...(event.chunkIndex !== undefined ? { chunkIndex: event.chunkIndex } : {}),
      ...(event.response ? { response: toLegacyLlmResponse(event.response) } : {}),
      ...(event.done !== undefined ? { done: event.done } : {}),
      ...(event.metadata ? { metadata: event.metadata } : {}),
    };
  }
}

/**
 * The one adapter from the canonical LLM runtime to the narrow provider port
 * that the design services consume.
 *
 * Every Studio caller receives this shape: the runtime stays late-bound, and no
 * design service constructs or pins a provider of its own.
 */
export function createStudioLlmProvider(
  runtime: Pick<LlmRuntimeService, 'chat'> & Partial<Pick<LlmRuntimeService, 'streamChat'>>,
  name: string = STUDIO_PROVIDER_NAME,
): ILlmProvider {
  const streamRuntime = runtime.streamChat;
  const provider: ILlmProvider = {
    name,
    chat: (messages, tools, options) =>
      runtime.chat(messages, tools, {
        modelName: options?.modelName,
        temperature: options?.temperature,
        maxTokens: options?.maxTokens,
        reasoningEffort: options?.reasoningEffort,
        signal: options?.signal,
      }),
    ...(typeof streamRuntime === 'function'
      ? {
          streamChat: (messages, tools, options) =>
            adaptCanonicalStream(
              streamRuntime.call(runtime, messages, tools, {
                messages,
                ...(tools ? { tools } : {}),
                stream: true,
                ...(options?.signal ? { signal: options.signal } : {}),
                ...(options?.maxTokens !== undefined ? { maxTokens: options.maxTokens } : {}),
                ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
                metadata: {
                  requestId: randomUUID(),
                  surface: 'studio',
                  ...(options?.sessionId ? { sessionId: options.sessionId } : {}),
                },
                contractVersion: NORMALIZED_MODEL_REQUEST_CONTRACT_VERSION,
              }),
            ),
        }
      : {}),
  };
  return provider;
}
