/**
 * LLM runtime provider streaming.
 *
 * Provider-facing chat dispatch: prefers provider-native token streaming
 * when the caller requested events and the adapter supports it, collects the
 * stream into a final response and re-emits every event through the caller's
 * onEvent callback with provider/model/fallback attribution.
 */

import type {
  LlmResponse,
  LlmRuntimeProviderChatInput,
  LlmRuntimeStreamEvent,
} from './LlmRuntimeContracts.js';
import { mergeLlmRuntimeMetadata } from './LlmRuntimeAttemptTelemetry.js';

export async function chatViaProvider(input: LlmRuntimeProviderChatInput): Promise<LlmResponse> {
  if (
    input.options?.stream?.mode !== 'off'
    && input.options?.stream?.onEvent
    && input.provider.streamChat
  ) {
    return collectLlmProviderStream(input);
  }

  return input.provider.chat(input.messages, input.tools, input.providerOptions);
}

async function collectLlmProviderStream(input: LlmRuntimeProviderChatInput): Promise<LlmResponse> {
  let finalResponse: LlmResponse | null = null;
  let accumulated = '';
  let chunkIndex = 0;
  const fallback = input.providerName !== input.primaryProviderName;
  const stream = input.provider.streamChat!(
    input.messages,
    input.tools,
    input.providerOptions,
  );

  for await (const event of stream) {
    if (typeof event.accumulated === 'string') {
      accumulated = event.accumulated;
    }
    if (event.type === 'delta') {
      chunkIndex = event.chunkIndex || chunkIndex + 1;
    }
    if (event.response) {
      finalResponse = event.response;
    }
    await emitLlmStreamEvent(input.options, {
      ...event,
      chunkIndex: event.chunkIndex || chunkIndex,
      providerName: input.providerName,
      modelName: input.modelName,
      fallback,
      native: true,
      metadata: {
        ...(event.metadata || {}),
        providerNativeTokenStreaming: true,
        providerNativeStreamProvider: input.providerName,
        providerNativeStreamModel: input.modelName,
      },
    });
  }

  if (finalResponse) {
    return {
      ...finalResponse,
      metadata: mergeLlmRuntimeMetadata(finalResponse.metadata, {
        providerNativeTokenStreaming: true,
        providerNativeStreamProvider: input.providerName,
        providerNativeStreamModel: input.modelName,
      }),
    };
  }

  return {
    content: accumulated || null,
    toolCalls: [],
    finishReason: 'stop',
    metadata: {
      providerNativeTokenStreaming: true,
      providerNativeStreamProvider: input.providerName,
      providerNativeStreamModel: input.modelName,
    },
  };
}

async function emitLlmStreamEvent(
  options: LlmRuntimeProviderChatInput['options'],
  event: LlmRuntimeStreamEvent,
): Promise<void> {
  await options?.stream?.onEvent?.(event);
}
