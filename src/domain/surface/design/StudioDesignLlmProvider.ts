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
  runtime: Pick<LlmRuntimeService, 'chat'>,
  name: string = STUDIO_PROVIDER_NAME,
): ILlmProvider {
  return {
    name,
    chat: (messages, tools, options) =>
      runtime.chat(messages, tools, {
        modelName: options?.modelName,
        temperature: options?.temperature,
        maxTokens: options?.maxTokens,
        reasoningEffort: options?.reasoningEffort,
        signal: options?.signal,
      }),
  };
}
