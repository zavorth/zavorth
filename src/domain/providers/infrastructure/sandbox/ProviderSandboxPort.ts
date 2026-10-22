/**
 * The provider sandbox port.
 *
 * The provider domain talks to a provider through this port and never learns
 * whether the provider answers from a live object inside this process or from
 * a command running in another process. That is the whole point: the
 * isolation is an infrastructure decision, and swapping it must not touch the
 * domain.
 *
 * The port mirrors the provider contract (`ILlmProvider`) and adds the
 * description of how the provider is served, so the surfaces that show the
 * operator what runs can say it without reaching into the adapters.
 */

import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';
import type {
  ChatMessage,
  LlmResponse,
  LlmStreamEvent,
  ProviderChatOptions,
  ToolDefinition,
} from '../../domain/ports/ILanguageModelProvider.js';

/** A typed failure of a provider call, in the sandbox's own vocabulary. */
export class ProviderSandboxExecutionError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ProviderSandboxExecutionError';
    this.code = code;
  }
}

/** Which adapter serves a provider. */
export type ProviderSandboxRuntime = 'in-process' | 'supervised-process';

/** What the platform knows about the execution of a provider. */
export type ProviderSandboxDescription = {
  /** The adapter that serves the provider. */
  runtime: ProviderSandboxRuntime;
  /** The isolation the plugin manifest declared. */
  isolation: ExecutionIsolationRequirement;
  /** The command that runs the plugin, when it runs supervised. */
  command: string | null;
  /** The plugin directory, when it runs supervised. */
  pluginDir: string | null;
};

export interface ProviderSandboxPort {
  readonly name: string;

  chat(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): Promise<LlmResponse>;

  streamChat?(
    messages: ChatMessage[],
    tools?: ToolDefinition[],
    options?: ProviderChatOptions,
  ): AsyncIterable<LlmStreamEvent>;

  /** Describes how the provider is served. */
  describe(): ProviderSandboxDescription;
}
