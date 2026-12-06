import type { LlmRuntimeService } from '../../providers/infrastructure/llm/LlmRuntimeService.js';
import type { ILlmProvider } from '../../providers/domain/ports/ILanguageModelProvider.js';

const STUDIO_PROVIDER_NAME = 'zavorth-studio-llm-runtime';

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
    ...(typeof runtime.streamChat === 'function'
      ? {
          streamChat: (messages, tools, options) =>
            runtime.streamChat!(messages, tools, {
              modelName: options?.modelName,
              temperature: options?.temperature,
              maxTokens: options?.maxTokens,
              reasoningEffort: options?.reasoningEffort,
              signal: options?.signal,
            }),
        }
      : {}),
  };
  return provider;
}
