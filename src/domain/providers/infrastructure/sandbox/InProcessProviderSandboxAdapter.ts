/**
 * The in-process provider sandbox adapter.
 *
 * It serves a provider that runs inside the runtime process, which is the
 * behaviour of every first-party provider. The adapter exists so the domain
 * has a single port to talk to: swapping this adapter for the supervised one
 * changes nothing for the caller.
 */

import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';
import type {
  ChatMessage,
  ILlmProvider,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';
import type { ProviderSandboxDescription, ProviderSandboxPort } from './ProviderSandboxPort.js';
import { ProviderSandboxExecutionError } from './ProviderSandboxPort.js';

export class InProcessProviderSandboxAdapter implements ProviderSandboxPort {
  private readonly provider: ILlmProvider;
  private readonly isolation: ExecutionIsolationRequirement;

  constructor(provider: ILlmProvider, isolation: ExecutionIsolationRequirement = 'none') {
    this.provider = provider;
    this.isolation = isolation;
  }

  public get name(): string {
    return this.provider.name;
  }

  public async chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse> {
    return this.provider.chat(messages, tools, options);
  }

  public streamChat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent> {
    const streamChat = this.provider.streamChat;
    if (!streamChat) {
      throw new ProviderSandboxExecutionError(
        'streaming_unsupported',
        `The provider "${this.provider.name}" does not support streaming.`,
      );
    }
    return streamChat.call(this.provider, messages, tools, options);
  }

  public describe(): ProviderSandboxDescription {
    return {
      runtime: 'in-process',
      isolation: this.isolation,
      requirementSatisfied: true,
      degradationReason: null,
      command: null,
      pluginDir: null,
    };
  }
}
